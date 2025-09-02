use anchor_lang::prelude::*;
use anchor_lang::system_program;

declare_id!("3ecQXNfxCfy4uCWA86XTD2hW4A2E4vmr17iT6pMNG2c1");

#[program]
pub mod gamegains_contracts {
    use super::*;

    pub fn initialize(ctx: Context<Initialize>, treasury: Pubkey) -> Result<()> {
        let game_state = &mut ctx.accounts.game_state;
        
        game_state.authority = ctx.accounts.authority.key();
        game_state.treasury = treasury;
        game_state.total_games = 0;
        game_state.is_paused = false;
        
        msg!("GameGains contract initialized by: {:?}", ctx.accounts.authority.key());
        msg!("Treasury set to: {:?}", treasury);
        
        Ok(())
    }

    pub fn create_game(
        ctx: Context<CreateGame>,
        game_id: String,
        bet_amount: u64,
        game_type: GameType,
        max_payout_multiplier: u64, // e.g., 200 = 2.00x payout
    ) -> Result<()> {
        let game_state = &ctx.accounts.game_state;
        
        // Security checks
        require!(!game_state.is_paused, GameError::ContractPaused);
        require!(bet_amount >= MIN_BET, GameError::BetTooSmall);
        require!(bet_amount <= MAX_BET, GameError::BetTooLarge);
        require!(game_id.len() <= 64, GameError::GameIdTooLong);
        require!(max_payout_multiplier >= 100, GameError::InvalidMultiplier); // At least 1.0x
        require!(max_payout_multiplier <= 1000, GameError::InvalidMultiplier); // Max 10.0x

        let game_session = &mut ctx.accounts.game_session;
        let clock = Clock::get()?;
        
        // Initialize game session
        game_session.game_id = game_id.clone();
        game_session.player = ctx.accounts.player.key();
        game_session.bet_amount = bet_amount;
        game_session.game_type = game_type.clone();
        game_session.max_payout_multiplier = max_payout_multiplier;
        game_session.status = GameStatus::Active;
        game_session.created_at = clock.unix_timestamp;
        game_session.resolved_at = 0;
        game_session.payout_amount = 0;

        // Transfer bet amount from player to game session account (acts as escrow)
        let transfer_instruction = system_program::Transfer {
            from: ctx.accounts.player.to_account_info(),
            to: ctx.accounts.game_session.to_account_info(),
        };
        
        let cpi_context = CpiContext::new(
            ctx.accounts.system_program.to_account_info(),
            transfer_instruction,
        );
        
        system_program::transfer(cpi_context, bet_amount)?;

        msg!("Game created: {} | Player: {} | Bet: {} lamports | Type: {:?}", 
             game_id, ctx.accounts.player.key(), bet_amount, game_type);
        
        Ok(())
    }

    pub fn resolve_game(
        ctx: Context<ResolveGame>,
        game_id: String,
        player_won: bool,
        payout_multiplier: u64, // Actual payout multiplier (e.g., 200 = 2.00x)
    ) -> Result<()> {
        // Security checks
        require!(ctx.accounts.game_session.status == GameStatus::Active, GameError::GameNotActive);
        require!(ctx.accounts.game_session.game_id == game_id, GameError::InvalidGameId);
        require!(payout_multiplier <= ctx.accounts.game_session.max_payout_multiplier, GameError::PayoutTooHigh);
        
        // Check timeout (games must resolve within 24 hours)
        let current_time = Clock::get()?.unix_timestamp;
        require!(
            current_time - ctx.accounts.game_session.created_at <= 86400, // 24 hours
            GameError::GameExpired
        );

        let bet_amount = ctx.accounts.game_session.bet_amount;
        let mut payout_amount = 0u64;

        if player_won {
            // Calculate payout: bet_amount * (payout_multiplier / 100)
            payout_amount = bet_amount
                .checked_mul(payout_multiplier)
                .ok_or(GameError::MathOverflow)?
                .checked_div(100)
                .ok_or(GameError::MathOverflow)?;
            
            // Ensure we don't pay more than the escrow contains
            let available_balance = ctx.accounts.game_session.to_account_info().lamports();
            if payout_amount > available_balance {
                payout_amount = available_balance;
            }

            // Transfer winnings to player
            if payout_amount > 0 {
                **ctx.accounts.game_session.to_account_info().try_borrow_mut_lamports()? -= payout_amount;
                **ctx.accounts.player.to_account_info().try_borrow_mut_lamports()? += payout_amount;
            }
        } else {
            // Player lost - transfer funds to treasury
            let available_balance = ctx.accounts.game_session.to_account_info().lamports();
            let treasury_amount = bet_amount.min(available_balance);

            if treasury_amount > 0 {
                **ctx.accounts.game_session.to_account_info().try_borrow_mut_lamports()? -= treasury_amount;
                **ctx.accounts.treasury.to_account_info().try_borrow_mut_lamports()? += treasury_amount;
            }
        }

        // Update game session data after transfers are complete
        let game_session = &mut ctx.accounts.game_session;
        game_session.resolved_at = current_time;
        game_session.status = GameStatus::Resolved;
        game_session.payout_amount = payout_amount;
        
        // Update global stats
        ctx.accounts.game_state.total_games = ctx.accounts.game_state.total_games.checked_add(1).ok_or(GameError::MathOverflow)?;

        msg!("Game resolved: {} | Won: {} | Payout: {} lamports", 
             game_id, player_won, payout_amount);
        
        Ok(())
    }
}

// Constants
const MIN_BET: u64 = 10_000; // 0.00001 SOL in lamports
const MAX_BET: u64 = 1_000_000_000; // 1 SOL in lamports

// Data Structures
#[account]
pub struct GameState {
    pub authority: Pubkey,       // Contract authority (32 bytes)
    pub treasury: Pubkey,        // Treasury wallet (32 bytes)
    pub total_games: u64,        // Total number of games (8 bytes)
    pub is_paused: bool,         // Emergency pause flag (1 byte)
}

#[account]
pub struct GameSession {
    pub game_id: String,                // Unique game identifier (4 + 64 bytes)
    pub player: Pubkey,                 // Player's wallet (32 bytes)
    pub bet_amount: u64,                // Bet amount in lamports (8 bytes)
    pub payout_amount: u64,             // Final payout amount (8 bytes)
    pub game_type: GameType,            // Type of game (1 byte)
    pub max_payout_multiplier: u64,     // Maximum allowed payout multiplier (8 bytes)
    pub status: GameStatus,             // Current game status (1 byte)
    pub created_at: i64,                // Creation timestamp (8 bytes)
    pub resolved_at: i64,               // Resolution timestamp (8 bytes)
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, PartialEq, Eq, Debug)]
pub enum GameType {
    Blackjack,
    Dice,
    Mines,
    Crash,
    Plinko,
    HiLo,
    Roulette,
    Limbo,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, PartialEq, Eq)]
pub enum GameStatus {
    Active,
    Resolved,
    EmergencyWithdrawn,
}

// Account validation structs
#[derive(Accounts)]
pub struct Initialize<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    
    #[account(
        init,
        payer = authority,
        space = 8 + 32 + 32 + 8 + 1, // discriminator + authority + treasury + total_games + is_paused
        seeds = [b"game_state"],
        bump,
    )]
    pub game_state: Account<'info, GameState>,
    
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(game_id: String)]
pub struct CreateGame<'info> {
    #[account(mut)]
    pub player: Signer<'info>,
    
    #[account(
        seeds = [b"game_state"],
        bump,
    )]
    pub game_state: Account<'info, GameState>,
    
    #[account(
        init,
        payer = player,
        space = 8 + 4 + 64 + 32 + 8 + 8 + 1 + 8 + 1 + 8 + 8, // discriminator + game_id + player + amounts + game_type + status + timestamps
        seeds = [b"game_session", game_id.as_bytes()],
        bump,
    )]
    pub game_session: Account<'info, GameSession>,
    
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(game_id: String)]
pub struct ResolveGame<'info> {
    #[account(
        has_one = authority,
        seeds = [b"game_state"],
        bump,
    )]
    pub game_state: Account<'info, GameState>,
    
    pub authority: Signer<'info>,
    
    #[account(
        mut,
        seeds = [b"game_session", game_id.as_bytes()],
        bump,
    )]
    pub game_session: Account<'info, GameSession>,
    
    /// CHECK: This is the player's wallet that will receive payouts
    #[account(mut)]
    pub player: AccountInfo<'info>,
    
    /// CHECK: This is the treasury wallet that will receive house funds
    #[account(mut)]
    pub treasury: AccountInfo<'info>,
    
    pub system_program: Program<'info, System>,
}

// Error handling
#[error_code]
pub enum GameError {
    #[msg("Contract is currently paused")]
    ContractPaused,
    
    #[msg("Bet amount is too small")]
    BetTooSmall,
    
    #[msg("Bet amount is too large")]
    BetTooLarge,
    
    #[msg("Game ID is too long")]
    GameIdTooLong,
    
    #[msg("Invalid payout multiplier")]
    InvalidMultiplier,
    
    #[msg("Game is not active")]
    GameNotActive,
    
    #[msg("Invalid game ID")]
    InvalidGameId,
    
    #[msg("Payout multiplier exceeds maximum allowed")]
    PayoutTooHigh,
    
    #[msg("Game has expired")]
    GameExpired,
    
    #[msg("Mathematical overflow")]
    MathOverflow,
}
