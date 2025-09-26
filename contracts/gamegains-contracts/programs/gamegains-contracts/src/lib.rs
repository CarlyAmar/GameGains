use anchor_lang::prelude::*;
use anchor_lang::system_program;
use anchor_lang::solana_program::ed25519_program;
use anchor_lang::solana_program::program::invoke;
use anchor_lang::solana_program::system_instruction::transfer;
use anchor_lang::solana_program::sysvar::instructions::{self, load_current_index_checked, load_instruction_at_checked};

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
        game_state.authorized_servers = Vec::new();
        game_state.used_nonces = Vec::new();
        
        msg!("GameGains contract initialized by: {:?}", ctx.accounts.authority.key());
        msg!("Treasury set to: {:?}", treasury);
        
        Ok(())
    }

    pub fn register_server(ctx: Context<RegisterServer>, server_pubkey: Pubkey) -> Result<()> {
        let game_state = &mut ctx.accounts.game_state;
        
        require!(
            ctx.accounts.authority.key() == game_state.authority,
            GameError::UnauthorizedAccess
        );
        
        // Check if server is already registered
        if !game_state.authorized_servers.contains(&server_pubkey) {
            game_state.authorized_servers.push(server_pubkey);
            msg!("Server registered: {:?}", server_pubkey);
        }
        
        Ok(())
    }

    pub fn remove_server(ctx: Context<RemoveServer>, server_pubkey: Pubkey) -> Result<()> {
        let game_state = &mut ctx.accounts.game_state;
        
        require!(
            ctx.accounts.authority.key() == game_state.authority,
            GameError::UnauthorizedAccess
        );
        
        game_state.authorized_servers.retain(|&x| x != server_pubkey);
        msg!("Server removed: {:?}", server_pubkey);
        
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

        // Verify server is authorized
        require!(
            game_state.authorized_servers.contains(&ctx.accounts.server.key()),
            GameError::UnauthorizedServer
        );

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

        // Calculate house liability (max payout - player bet)
        let max_payout = bet_amount
            .checked_mul(max_payout_multiplier)
            .ok_or(GameError::MathOverflow)?
            .checked_div(100)
            .ok_or(GameError::MathOverflow)?;

        let house_liability = max_payout
            .checked_sub(bet_amount)
            .ok_or(GameError::MathOverflow)?;

        // Transfer bet amount from player to game session account (acts as escrow)
        let player_transfer = system_program::Transfer {
            from: ctx.accounts.player.to_account_info(),
            to: ctx.accounts.game_session.to_account_info(),
        };

        let player_cpi_context = CpiContext::new(
            ctx.accounts.system_program.to_account_info(),
            player_transfer,
        );

        system_program::transfer(player_cpi_context, bet_amount)?;

        // Transfer house liability reserve from server to game session account
        if house_liability > 0 {
            let server_transfer = system_program::Transfer {
                from: ctx.accounts.server.to_account_info(),
                to: ctx.accounts.game_session.to_account_info(),
            };

            let server_cpi_context = CpiContext::new(
                ctx.accounts.system_program.to_account_info(),
                server_transfer,
            );

            system_program::transfer(server_cpi_context, house_liability)?;
        }

        msg!("Game created: {} | Player: {} | Bet: {} | House Reserve: {} | Total Escrow: {} lamports | Type: {:?}",
             game_id, ctx.accounts.player.key(), bet_amount, house_liability, bet_amount + house_liability, game_type);

        Ok(())
    }

    pub fn resolve_game(
        ctx: Context<ResolveGame>,
        game_id: String,
        player_won: bool,
        payout_multiplier: u64, // Actual payout multiplier (e.g., 200 = 2.00x)
        nonce: u64,
        timestamp: i64,
        signature: [u8; 64],
        server_pubkey: Pubkey,
    ) -> Result<()> {
        let game_state = &mut ctx.accounts.game_state;
        
        // Verify server is authorized
        require!(
            game_state.authorized_servers.contains(&server_pubkey),
            GameError::UnauthorizedServer
        );
        
        // Prevent replay attacks - check nonce hasn't been used
        require!(
            !game_state.used_nonces.contains(&nonce),
            GameError::NonceAlreadyUsed
        );
        
        // Verify timestamp is recent (within 5 minutes)
        let current_time = Clock::get()?.unix_timestamp;
        require!(
            (current_time - timestamp).abs() <= 300, // 5 minutes
            GameError::SignatureExpired
        );
        
        // Verify signature using ed25519 instruction verification
        let message = format!(
            "resolve_game:{}:{}:{}:{}:{}",
            game_id, player_won, payout_multiplier, nonce, timestamp
        );
        verify_ed25519_signature(&ctx.accounts.instructions, &message.as_bytes(), &signature, &server_pubkey.to_bytes())?;
        
        // Mark nonce as used (with cleanup of old nonces to prevent unbounded growth)
        game_state.used_nonces.push(nonce);
        
        // Cleanup old nonces (keep only recent ones to prevent account size growth)
        if game_state.used_nonces.len() > 1000 {
            // Remove oldest nonces, keeping only the most recent 500
            game_state.used_nonces.sort_unstable();
            game_state.used_nonces.drain(0..500);
        }
        
        // Original security checks
        require!(ctx.accounts.game_session.status == GameStatus::Active, GameError::GameNotActive);
        require!(ctx.accounts.game_session.game_id == game_id, GameError::InvalidGameId);
        require!(payout_multiplier <= ctx.accounts.game_session.max_payout_multiplier, GameError::PayoutTooHigh);
        
        // Check timeout (games must resolve within 24 hours)
        let current_time = Clock::get()?.unix_timestamp;
        require!(
            current_time - ctx.accounts.game_session.created_at <= 86400, // 24 hours
            GameError::GameExpired
        );

        // Get all escrowed funds from game session (player bet + house reserve)
        let total_escrowed_funds = ctx.accounts.game_session.to_account_info().lamports();
        let account_rent_exemption = 0; // We'll empty the account completely
        let transferable_amount = total_escrowed_funds.saturating_sub(account_rent_exemption);

        let payout_amount = if player_won {
            // Player wins: give all escrowed funds to player
            if transferable_amount > 0 {
                **ctx.accounts.game_session.to_account_info().try_borrow_mut_lamports()? -= transferable_amount;
                **ctx.accounts.player.to_account_info().try_borrow_mut_lamports()? += transferable_amount;
            }
            transferable_amount
        } else {
            // House wins: give all escrowed funds to treasury
            if transferable_amount > 0 {
                **ctx.accounts.game_session.to_account_info().try_borrow_mut_lamports()? -= transferable_amount;
                **ctx.accounts.treasury.to_account_info().try_borrow_mut_lamports()? += transferable_amount;
            }
            0 // Player gets nothing
        };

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

    /// Double down on an active blackjack game
    pub fn double_down(
        ctx: Context<DoubleDown>,
        game_id: String,
    ) -> Result<()> {
        // Validation checks
        require!(
            ctx.accounts.game_session.status == GameStatus::Active,
            GameError::GameNotActive
        );
        require!(
            ctx.accounts.game_session.player == ctx.accounts.player.key(),
            GameError::UnauthorizedPlayer
        );
        require!(
            ctx.accounts.game_session.game_type == GameType::Blackjack,
            GameError::InvalidGameType
        );
        
        // Double down is allowed regardless of MAX_BET since it's a standard blackjack mechanic
        // Only check for overflow to prevent arithmetic issues
        let additional_bet_amount = ctx.accounts.game_session.bet_amount;
        let new_total_bet = ctx.accounts.game_session.bet_amount
            .checked_mul(2)
            .ok_or(GameError::BetOverflow)?;
        
        // Transfer additional bet amount from player
        invoke(
            &transfer(
                &ctx.accounts.player.key(),
                &ctx.accounts.game_session.key(),
                additional_bet_amount,
            ),
            &[
                ctx.accounts.player.to_account_info(),
                ctx.accounts.game_session.to_account_info(),
                ctx.accounts.system_program.to_account_info(),
            ],
        )?;

        // Calculate and transfer additional house reserve for the doubled bet
        let max_payout_multiplier = ctx.accounts.game_session.max_payout_multiplier;
        let max_payout_for_additional_bet = additional_bet_amount
            .checked_mul(max_payout_multiplier)
            .ok_or(GameError::MathOverflow)?
            .checked_div(100)
            .ok_or(GameError::MathOverflow)?;

        let additional_house_reserve = max_payout_for_additional_bet
            .checked_sub(additional_bet_amount)
            .ok_or(GameError::MathOverflow)?;

        // Transfer additional house reserve from server to game session
        if additional_house_reserve > 0 {
            invoke(
                &transfer(
                    &ctx.accounts.server.key(),
                    &ctx.accounts.game_session.key(),
                    additional_house_reserve,
                ),
                &[
                    ctx.accounts.server.to_account_info(),
                    ctx.accounts.game_session.to_account_info(),
                    ctx.accounts.system_program.to_account_info(),
                ],
            )?;
        }

        // Update game session with doubled bet
        ctx.accounts.game_session.bet_amount = new_total_bet;
        
        // Emit event for tracking
        emit!(DoubleDownEvent {
            game_id: game_id.clone(),
            player: ctx.accounts.player.key(),
            original_bet: additional_bet_amount,
            new_total_bet,
            additional_house_reserve,
            timestamp: Clock::get()?.unix_timestamp,
        });
        
        msg!("Double down successful for game: {} | New bet: {} lamports", 
             game_id, new_total_bet);
        
        Ok(())
    }
}

// Helper function for ed25519 signature verification
fn verify_ed25519_signature(
    instructions_sysvar: &AccountInfo,
    message: &[u8],
    signature: &[u8; 64],
    pubkey: &[u8; 32]
) -> Result<()> {
    // Get the current instruction index
    let current_index = load_current_index_checked(instructions_sysvar)?;
    
    // The ed25519 verification instruction should be at current_index - 1
    // This assumes the client included an ed25519 verification instruction before calling this function
    if current_index == 0 {
        return Err(GameError::InvalidSignature.into());
    }
    
    let ed25519_ix_index = (current_index as usize).saturating_sub(1);
    let ed25519_ix = load_instruction_at_checked(ed25519_ix_index, instructions_sysvar)?;
    
    // Verify this is an ed25519 instruction
    require!(ed25519_ix.program_id == ed25519_program::id(), GameError::InvalidSignature);
    
    // Parse and validate the ed25519 instruction data
    require!(ed25519_ix.data.len() >= 112, GameError::InvalidSignature); // Minimum size for ed25519 instruction
    
    // Verify the instruction contains our signature and pubkey
    let ix_signature = &ed25519_ix.data[16..80]; // Signature is at offset 16-80
    let ix_pubkey = &ed25519_ix.data[80..112]; // Pubkey is at offset 80-112
    
    require!(ix_signature == signature.as_slice(), GameError::InvalidSignature);
    require!(ix_pubkey == pubkey.as_slice(), GameError::InvalidPublicKey);
    
    // The ed25519 instruction will have already verified the signature is valid
    // If we reach here, the signature verification passed
    
    Ok(())
}

// Constants
const MIN_BET: u64 = 10_000; // 0.00001 SOL in lamports
const MAX_BET: u64 = 1_000_000_000; // 1 SOL in lamports

// Data Structures
#[account]
pub struct GameState {
    pub authority: Pubkey,                // Contract authority (32 bytes)
    pub treasury: Pubkey,                 // Treasury wallet (32 bytes)
    pub total_games: u64,                 // Total number of games (8 bytes)
    pub is_paused: bool,                  // Emergency pause flag (1 byte)
    pub authorized_servers: Vec<Pubkey>,  // Authorized server public keys (4 + 32*n bytes)
    pub used_nonces: Vec<u64>,            // Used nonces for replay protection (4 + 8*n bytes)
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
pub struct RegisterServer<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    
    #[account(
        mut,
        seeds = [b"game_state"],
        bump,
    )]
    pub game_state: Account<'info, GameState>,
}

#[derive(Accounts)]
pub struct RemoveServer<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    
    #[account(
        mut,
        seeds = [b"game_state"],
        bump,
    )]
    pub game_state: Account<'info, GameState>,
}

#[derive(Accounts)]
pub struct Initialize<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    
    #[account(
        init,
        payer = authority,
        space = 8 + 32 + 32 + 8 + 1 + 4 + (10 * 32) + 4 + (100 * 8), // discriminator + authority + treasury + total_games + is_paused + Vec<Pubkey> + BTreeSet<u64>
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

    #[account(mut)]
    pub server: Signer<'info>,

    #[account(
        seeds = [b"game_state"],
        bump,
    )]
    pub game_state: Account<'info, GameState>,

    #[account(
        init,
        payer = server,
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
        mut,
        seeds = [b"game_state"],
        bump,
    )]
    pub game_state: Account<'info, GameState>,
    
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
    
    /// CHECK: Instructions sysvar for ed25519 signature verification
    #[account(address = instructions::ID)]
    pub instructions: AccountInfo<'info>,
    
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(game_id: String)]
pub struct DoubleDown<'info> {
    #[account(mut)]
    pub player: Signer<'info>,

    /// CHECK: Server wallet that provides house reserves
    #[account(mut)]
    pub server: Signer<'info>,

    /// CHECK: The game state PDA
    #[account(
        seeds = [b"game_state"],
        bump,
    )]
    pub game_state: Account<'info, GameState>,

    #[account(
        mut,
        seeds = [b"game_session", game_id.as_bytes()],
        bump,
    )]
    pub game_session: Account<'info, GameSession>,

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
    
    #[msg("Unauthorized access")]
    UnauthorizedAccess,
    
    #[msg("Unauthorized server")]
    UnauthorizedServer,
    
    #[msg("Nonce already used")]
    NonceAlreadyUsed,
    
    #[msg("Signature expired")]
    SignatureExpired,
    
    #[msg("Invalid signature")]
    InvalidSignature,
    
    #[msg("Invalid public key")]
    InvalidPublicKey,
    
    #[msg("Unauthorized player")]
    UnauthorizedPlayer,
    
    #[msg("Invalid game type for this operation")]
    InvalidGameType,
    
    #[msg("Bet amount overflow")]
    BetOverflow,
}

// Events
#[event]
pub struct DoubleDownEvent {
    pub game_id: String,
    pub player: Pubkey,
    pub original_bet: u64,
    pub new_total_bet: u64,
    pub additional_house_reserve: u64,
    pub timestamp: i64,
}
