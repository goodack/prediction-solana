//! acca_vault — house-backed accumulator (parlay) betting on PREDICT pm-AMM markets.
//!
//! Spike scope (devnet only):
//!   * A single `House` PDA owns an SPL vault of the collateral mint (mUSDC on devnet).
//!   * `place_acca`: user stakes collateral on N legs (pm-AMM market + side). Odds are
//!     a multiplier quoted off-chain; the trusted `quoter` key must CO-SIGN the tx
//!     (simplest form of a signed quote — no ed25519 sysvar introspection needed).
//!     Exposure check: the vault must stay fully collateralised for every open ticket.
//!   * `settle_acca`: permissionless crank. Reads each leg's pm-AMM `Market` account
//!     directly (owner + discriminator + raw Borsh offsets), so settlement is
//!     trustless relative to pm-AMM resolution. Lost as soon as ANY leg resolves
//!     against the user; won only when ALL legs resolved in the user's favour.
#![allow(unexpected_cfgs)]

use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};

declare_id!("Hkbng3DpNq2rMUpK8ep4SBLVZv6PQuxr1Uyj9vL7qTPU");

pub const MAX_LEGS: usize = 8;
pub const BPS: u64 = 10_000;

/// PREDICT pm-AMM program (devnet + mainnet share the id).
pub const PM_AMM_ID: Pubkey = pubkey!("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");

/// Raw layout of pm_amm::state::Market (Anchor `#[account]`, Borsh, no padding between
/// fields). Offsets verified against anchor/programs/pm_amm/src/state.rs and the IDL.
pub mod pm_market {
    /// sha256("account:Market")[..8]
    pub const DISCRIMINATOR: [u8; 8] = [219, 190, 213, 55, 0, 227, 198, 154];
    pub const LEN: usize = 443;
    pub const AUTHORITY: usize = 8; // Pubkey
    pub const END_TS: usize = 184; // i64
    pub const RESOLVED: usize = 312; // bool
    pub const WINNING_SIDE: usize = 313; // u8: 0 unresolved, 1 Yes, 2 No
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct LegView {
    pub authority: Pubkey,
    pub end_ts: i64,
    pub resolved: bool,
    pub winning_side: u8,
}

/// Owner + discriminator + size checked read of a pm-AMM Market account.
pub fn read_pm_market(ai: &AccountInfo) -> Result<LegView> {
    require_keys_eq!(*ai.owner, PM_AMM_ID, AccaError::NotPmAmmMarket);
    let data = ai.try_borrow_data()?;
    require!(data.len() >= pm_market::LEN, AccaError::NotPmAmmMarket);
    require!(data[..8] == pm_market::DISCRIMINATOR, AccaError::NotPmAmmMarket);
    let authority = Pubkey::try_from(&data[pm_market::AUTHORITY..pm_market::AUTHORITY + 32])
        .map_err(|_| error!(AccaError::NotPmAmmMarket))?;
    let end_ts = i64::from_le_bytes(
        data[pm_market::END_TS..pm_market::END_TS + 8].try_into().unwrap(),
    );
    Ok(LegView {
        authority,
        end_ts,
        resolved: data[pm_market::RESOLVED] != 0,
        winning_side: data[pm_market::WINNING_SIDE],
    })
}

#[program]
pub mod acca_vault {
    use super::*;

    pub fn initialize_house(
        ctx: Context<InitializeHouse>,
        quoter: Pubkey,
        market_authority: Pubkey,
        max_payout: u64,
        max_legs: u8,
    ) -> Result<()> {
        require!(max_legs as usize <= MAX_LEGS && max_legs >= 2, AccaError::BadLegCount);
        let h = &mut ctx.accounts.house;
        h.admin = ctx.accounts.admin.key();
        h.quoter = quoter;
        h.market_authority = market_authority;
        h.mint = ctx.accounts.mint.key();
        h.vault = ctx.accounts.vault.key();
        h.max_payout = max_payout;
        h.max_legs = max_legs;
        h.liability = 0;
        h.open_tickets = 0;
        h.bump = ctx.bumps.house;
        h.vault_bump = ctx.bumps.vault;
        Ok(())
    }

    /// Anyone (in practice the house LP / admin) can top up the bankroll.
    pub fn fund_house(ctx: Context<FundHouse>, amount: u64) -> Result<()> {
        token::transfer(
            CpiContext::new(
                ctx.accounts.token_program.key(),
                Transfer {
                    from: ctx.accounts.funder_token.to_account_info(),
                    to: ctx.accounts.vault.to_account_info(),
                    authority: ctx.accounts.funder.to_account_info(),
                },
            ),
            amount,
        )
    }

    /// Place an accumulator. `remaining_accounts` = the N pm-AMM Market accounts, in the
    /// same order as `sides`. `multiplier_bps` is the quoted decimal odds * 10_000
    /// (e.g. 3.5x = 35_000). The quoter must co-sign; `quote_expiry` bounds staleness.
    pub fn place_acca<'info>(
        ctx: Context<'info, PlaceAcca<'info>>,
        nonce: u64,
        stake: u64,
        sides: Vec<u8>,
        multiplier_bps: u64,
        quote_expiry: i64,
    ) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let house = &mut ctx.accounts.house;
        let n = sides.len();
        require!(n >= 2 && n <= house.max_legs as usize, AccaError::BadLegCount);
        require!(ctx.remaining_accounts.len() == n, AccaError::BadLegCount);
        require!(now <= quote_expiry, AccaError::QuoteExpired);
        require!(stake > 0, AccaError::ZeroStake);
        require!(multiplier_bps > BPS, AccaError::BadMultiplier);

        let mut legs = [Leg::default(); MAX_LEGS];
        for (i, ai) in ctx.remaining_accounts.iter().enumerate() {
            let side = sides[i];
            require!(side == 1 || side == 2, AccaError::BadSide);
            let m = read_pm_market(ai)?;
            require_keys_eq!(m.authority, house.market_authority, AccaError::UntrustedMarket);
            require!(!m.resolved && now < m.end_ts, AccaError::LegClosed);
            for prev in legs.iter().take(i) {
                require_keys_neq!(prev.market, *ai.key, AccaError::DuplicateLeg);
            }
            legs[i] = Leg { market: *ai.key, side };
        }

        let payout = (stake as u128)
            .checked_mul(multiplier_bps as u128)
            .ok_or(AccaError::MathOverflow)?
            / BPS as u128;
        let payout = u64::try_from(payout).map_err(|_| error!(AccaError::MathOverflow))?;
        require!(payout <= house.max_payout, AccaError::ExposureExceeded);

        // Move the stake into the vault first, then require full collateralisation:
        // vault balance >= liability of every open ticket incl. this one.
        token::transfer(
            CpiContext::new(
                ctx.accounts.token_program.key(),
                Transfer {
                    from: ctx.accounts.user_token.to_account_info(),
                    to: ctx.accounts.vault.to_account_info(),
                    authority: ctx.accounts.user.to_account_info(),
                },
            ),
            stake,
        )?;
        ctx.accounts.vault.reload()?;
        let new_liability = house.liability.checked_add(payout).ok_or(AccaError::MathOverflow)?;
        require!(ctx.accounts.vault.amount >= new_liability, AccaError::ExposureExceeded);
        house.liability = new_liability;
        house.open_tickets += 1;

        let a = &mut ctx.accounts.acca;
        a.owner = ctx.accounts.user.key();
        a.house = house.key();
        a.nonce = nonce;
        a.stake = stake;
        a.multiplier_bps = multiplier_bps;
        a.payout = payout;
        a.leg_count = n as u8;
        a.legs = legs;
        a.status = Status::Open as u8;
        a.placed_ts = now;
        a.bump = ctx.bumps.acca;
        emit!(AccaPlaced { acca: a.key(), owner: a.owner, stake, payout, legs: n as u8 });
        Ok(())
    }

    /// Permissionless settlement. `remaining_accounts` = the ticket's pm-AMM markets, in order.
    pub fn settle_acca<'info>(ctx: Context<'info, SettleAcca<'info>>) -> Result<()> {
        let a = &mut ctx.accounts.acca;
        require!(a.status == Status::Open as u8, AccaError::AlreadySettled);
        let n = a.leg_count as usize;
        require!(ctx.remaining_accounts.len() == n, AccaError::BadLegCount);

        let mut all_won = true;
        let mut any_lost = false;
        for (i, ai) in ctx.remaining_accounts.iter().enumerate() {
            require_keys_eq!(*ai.key, a.legs[i].market, AccaError::LegMismatch);
            let m = read_pm_market(ai)?;
            if !m.resolved {
                all_won = false;
                continue;
            }
            if m.winning_side != a.legs[i].side {
                any_lost = true;
                all_won = false;
            }
        }
        require!(any_lost || all_won, AccaError::NotSettleable);

        let house = &mut ctx.accounts.house;
        house.liability = house.liability.saturating_sub(a.payout);
        house.open_tickets = house.open_tickets.saturating_sub(1);

        if any_lost {
            a.status = Status::Lost as u8;
        } else {
            a.status = Status::Won as u8;
            let seeds: &[&[&[u8]]] = &[&[b"house", &[house.bump]]];
            token::transfer(
                CpiContext::new_with_signer(
                    ctx.accounts.token_program.key(),
                    Transfer {
                        from: ctx.accounts.vault.to_account_info(),
                        to: ctx.accounts.owner_token.to_account_info(),
                        authority: house.to_account_info(),
                    },
                    seeds,
                ),
                a.payout,
            )?;
        }
        emit!(AccaSettled { acca: a.key(), won: all_won, payout: if all_won { a.payout } else { 0 } });
        Ok(())
    }
}

// ---------------------------------------------------------------------------
// Accounts
// ---------------------------------------------------------------------------

#[derive(Accounts)]
pub struct InitializeHouse<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(init, payer = admin, space = 8 + House::INIT_SPACE, seeds = [b"house"], bump)]
    pub house: Account<'info, House>,
    pub mint: Account<'info, Mint>,
    #[account(
        init, payer = admin, seeds = [b"house_vault"], bump,
        token::mint = mint, token::authority = house,
    )]
    pub vault: Account<'info, TokenAccount>,
    pub system_program: Program<'info, System>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct FundHouse<'info> {
    pub funder: Signer<'info>,
    #[account(seeds = [b"house"], bump = house.bump, has_one = vault)]
    pub house: Account<'info, House>,
    #[account(mut)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, token::mint = house.mint)]
    pub funder_token: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
#[instruction(nonce: u64)]
pub struct PlaceAcca<'info> {
    #[account(mut)]
    pub user: Signer<'info>,
    /// Trusted off-chain quoter co-signs the exact (legs, stake, multiplier) tx.
    #[account(address = house.quoter @ AccaError::BadQuoter)]
    pub quoter: Signer<'info>,
    #[account(mut, seeds = [b"house"], bump = house.bump, has_one = vault)]
    pub house: Account<'info, House>,
    #[account(mut)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, token::mint = house.mint, token::authority = user)]
    pub user_token: Account<'info, TokenAccount>,
    #[account(
        init, payer = user, space = 8 + Acca::INIT_SPACE,
        seeds = [b"acca", user.key().as_ref(), &nonce.to_le_bytes()], bump,
    )]
    pub acca: Account<'info, Acca>,
    pub system_program: Program<'info, System>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct SettleAcca<'info> {
    #[account(mut, seeds = [b"house"], bump = house.bump, has_one = vault)]
    pub house: Account<'info, House>,
    #[account(mut)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, has_one = house)]
    pub acca: Account<'info, Acca>,
    /// Payout destination must belong to the ticket owner.
    #[account(mut, token::mint = house.mint, token::authority = acca.owner)]
    pub owner_token: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

#[account]
#[derive(InitSpace)]
pub struct House {
    pub admin: Pubkey,
    pub quoter: Pubkey,
    /// Only pm-AMM markets created (and therefore resolved) by this key are accepted.
    /// Without this, anyone could create + self-resolve a market and drain the house.
    pub market_authority: Pubkey,
    pub mint: Pubkey,
    pub vault: Pubkey,
    pub max_payout: u64,
    pub liability: u64,
    pub open_tickets: u64,
    pub max_legs: u8,
    pub bump: u8,
    pub vault_bump: u8,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Default, InitSpace, PartialEq, Eq)]
pub struct Leg {
    pub market: Pubkey,
    /// 1 = YES, 2 = NO (matches pm-AMM `winning_side` encoding)
    pub side: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Acca {
    pub owner: Pubkey,
    pub house: Pubkey,
    pub nonce: u64,
    pub stake: u64,
    pub multiplier_bps: u64,
    pub payout: u64,
    pub leg_count: u8,
    pub legs: [Leg; MAX_LEGS],
    pub status: u8,
    pub placed_ts: i64,
    pub bump: u8,
}

#[repr(u8)]
pub enum Status {
    Open = 0,
    Won = 1,
    Lost = 2,
}

#[event]
pub struct AccaPlaced {
    pub acca: Pubkey,
    pub owner: Pubkey,
    pub stake: u64,
    pub payout: u64,
    pub legs: u8,
}

#[event]
pub struct AccaSettled {
    pub acca: Pubkey,
    pub won: bool,
    pub payout: u64,
}

#[error_code]
pub enum AccaError {
    #[msg("Account is not a pm-AMM Market")]
    NotPmAmmMarket,
    #[msg("Leg count out of range or remaining_accounts mismatch")]
    BadLegCount,
    #[msg("Quote expired")]
    QuoteExpired,
    #[msg("Stake must be > 0")]
    ZeroStake,
    #[msg("Multiplier must be > 1x")]
    BadMultiplier,
    #[msg("Side must be 1 (YES) or 2 (NO)")]
    BadSide,
    #[msg("Market not created by the house's trusted market authority")]
    UntrustedMarket,
    #[msg("Leg market already resolved or expired")]
    LegClosed,
    #[msg("Duplicate leg")]
    DuplicateLeg,
    #[msg("Math overflow")]
    MathOverflow,
    #[msg("House exposure limit exceeded")]
    ExposureExceeded,
    #[msg("Quoter signer mismatch")]
    BadQuoter,
    #[msg("Ticket already settled")]
    AlreadySettled,
    #[msg("Leg account does not match ticket")]
    LegMismatch,
    #[msg("Not settleable yet: legs still open and none lost")]
    NotSettleable,
}
