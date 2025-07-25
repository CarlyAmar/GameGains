use anchor_lang::prelude::*;

declare_id!("3ecQXNfxCfy4uCWA86XTD2hW4A2E4vmr17iT6pMNG2c1");

#[program]
pub mod gamegains_contracts {
    use super::*;

    pub fn initialize(ctx: Context<Initialize>) -> Result<()> {
        msg!("Greetings from: {:?}", ctx.program_id);
        Ok(())
    }
}

#[derive(Accounts)]
pub struct Initialize {}
