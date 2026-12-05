//! Accana: the community-owned house for football betting on PREDICT pm-AMM markets.
//!
//! * **Pool** (`["pool"]`): LPs deposit mUSDC and own shares. Deposits and withdrawals queue
//!   and convert at the share price computed in `process_epoch` (daily, 06:00 CET), which only
//!   runs when every market and acca is settled, so pool value is simply the vault balance.
//!   Profit splits 80% LPs / 10% first-loss reserve / 10% protocol (above the high-water mark);
//!   losses hit the reserve first; a big daily drawdown trips the circuit-breaker.
//! * **Authority** (`["authority"]`): a system-owned PDA that owns the pool vault (its mUSDC ATA)
//!   and is the `authority`, LP and resolver of every Accana pm-AMM market. The operator drives
//!   it through `market_cpi`, which forwards a whitelisted pm-AMM instruction signed by the PDA:
//!   create + seed markets from the pool, suspend (withdraw 100%), reprice, resolve, claim.
//! * **Accas**: locked-odds accumulators (2–5 legs) on Accana markets, co-signed by the quoter,
//!   capped as a % of the pool and fully collateralised; settled permissionlessly from the
//!   pm-AMM resolution of each leg.
#![allow(unexpected_cfgs)]

use anchor_lang::prelude::*;
use anchor_lang::solana_program::{instruction::Instruction, program::invoke_signed};
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};

pub mod math;

declare_id!("Arwp3QkifhH8XTBU4HdJ8rgQnSuytncbzZAL15RPRo1R");

pub const MAX_LEGS: usize = 5;
pub const BPS: u64 = 10_000;
/// Per-epoch house cash-out budget, bps of pool capital (see math::cash_out_within_budget).
pub const CASHOUT_BUDGET_BPS: u64 = 1_000;
/** A leg whose match was postponed/abandoned and not played: void (odds 1.0). */
pub const VOID_SIDE: u8 = 0;

/// PREDICT pm-AMM program (devnet + mainnet share the id).
pub const PM_AMM_ID: Pubkey = pubkey!("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");
/// pm-AMM protocol DAO (receives the DAO half of swap fees).
pub const PM_AMM_DAO: Pubkey = pubkey!("4qXyczAr5DuBVaHUwmZT5Xt6hgQ6RwqBYcFGtrv8QEph");
pub const SPL_TOKEN_ID: Pubkey = pubkey!("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");

pub const POOL_SEED: &[u8] = b"pool";
pub const AUTHORITY_SEED: &[u8] = b"authority";
pub const LP_SEED: &[u8] = b"lp";
pub const EPOCH_SEED: &[u8] = b"epoch";
pub const ACCA_SEED: &[u8] = b"acca";
pub const CLOSED_SEED: &[u8] = b"closed";
pub const MARKET_RECORD_SEED: &[u8] = b"mkt";
pub const PROFILE_SEED: &[u8] = b"profile";
pub const HANDLE_SEED: &[u8] = b"handle";
pub const MAX_HANDLE: usize = 20;

/// pm-AMM instruction discriminators the operator may forward (from the pm-AMM IDL).
pub mod pm_ix {
    pub const INITIALIZE_MARKET: [u8; 8] = [35, 35, 189, 193, 155, 48, 170, 203];
    pub const DEPOSIT_LIQUIDITY: [u8; 8] = [245, 99, 59, 25, 151, 71, 233, 249];
    pub const WITHDRAW_LIQUIDITY: [u8; 8] = [149, 158, 33, 185, 47, 243, 253, 31];
    pub const SWAP: [u8; 8] = [248, 198, 158, 145, 225, 117, 135, 200];
    pub const REDEEM_PAIR: [u8; 8] = [157, 102, 125, 192, 31, 48, 165, 114];
    pub const RESOLVE_MARKET: [u8; 8] = [155, 23, 80, 173, 46, 74, 23, 239];
    pub const CLAIM_LP_RESIDUALS: [u8; 8] = [245, 137, 197, 230, 204, 93, 183, 28];
    pub const CLAIM_WINNINGS: [u8; 8] = [161, 215, 24, 59, 14, 236, 242, 221];
    pub const ACCRUE: [u8; 8] = [23, 76, 128, 149, 229, 247, 72, 228];
    pub const ALLOWED: [[u8; 8]; 9] = [
        INITIALIZE_MARKET,
        DEPOSIT_LIQUIDITY,
        WITHDRAW_LIQUIDITY,
        SWAP,
        REDEEM_PAIR,
        RESOLVE_MARKET,
        CLAIM_LP_RESIDUALS,
        CLAIM_WINNINGS,
        ACCRUE,
    ];
}

/// Raw layout of pm_amm::state::Market (Anchor `#[account]`, Borsh, no padding).
pub mod pm_market {
    pub const DISCRIMINATOR: [u8; 8] = [219, 190, 213, 55, 0, 227, 198, 154];
    pub const LEN: usize = 443;
    pub const AUTHORITY: usize = 8;
    pub const END_TS: usize = 184;
    pub const RESOLVED: usize = 312;
    pub const WINNING_SIDE: usize = 313;
    pub const NAME: usize = 315;
    pub const NAME_LEN: usize = 64;
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct LegView {
    pub authority: Pubkey,
    pub end_ts: i64,
    pub resolved: bool,
    pub winning_side: u8,
    pub name: [u8; pm_market::NAME_LEN],
}

/// Owner + discriminator + size checked read of a pm-AMM Market account.
pub fn read_pm_market(ai: &AccountInfo) -> Result<LegView> {
    require_keys_eq!(*ai.owner, PM_AMM_ID, AccanaError::NotPmAmmMarket);
    let data = ai.try_borrow_data()?;
    require!(data.len() >= pm_market::LEN, AccanaError::NotPmAmmMarket);
    require!(data[..8] == pm_market::DISCRIMINATOR, AccanaError::NotPmAmmMarket);
    let authority = Pubkey::try_from(&data[pm_market::AUTHORITY..pm_market::AUTHORITY + 32])
        .map_err(|_| error!(AccanaError::NotPmAmmMarket))?;
    let end_ts = i64::from_le_bytes(data[pm_market::END_TS..pm_market::END_TS + 8].try_into().unwrap());
    let mut name = [0u8; pm_market::NAME_LEN];
    name.copy_from_slice(&data[pm_market::NAME..pm_market::NAME + pm_market::NAME_LEN]);
    Ok(LegView {
        authority,
        end_ts,
        resolved: data[pm_market::RESOLVED] != 0,
        winning_side: data[pm_market::WINNING_SIDE],
        name,
    })
}

fn map_math(e: math::MathError) -> Error {
    match e {
        math::MathError::Overflow => error!(AccanaError::MathOverflow),
        math::MathError::ZeroPrice => error!(AccanaError::ZeroPrice),
    }
}

#[program]
pub mod accana {
    use super::*;

    // ------------------------------------------------------------------ admin

    #[allow(clippy::too_many_arguments)]
    pub fn initialize_pool(
        ctx: Context<InitializePool>,
        operator: Pubkey,
        quoter: Pubkey,
        max_legs: u8,
        ticket_cap_bps: u16,
        total_cap_bps: u16,
        drawdown_bps: u16,
        epoch_interval_secs: i64,
    ) -> Result<()> {
        require!(max_legs >= 2 && max_legs as usize <= MAX_LEGS, AccanaError::BadLegCount);
        let p = &mut ctx.accounts.pool;
        p.admin = ctx.accounts.admin.key();
        p.operator = operator;
        p.quoter = quoter;
        p.mint = ctx.accounts.mint.key();
        p.vault = ctx.accounts.vault.key();
        p.authority = ctx.accounts.authority.key();
        p.max_legs = max_legs;
        p.ticket_cap_bps = ticket_cap_bps;
        p.total_cap_bps = total_cap_bps;
        p.drawdown_bps = drawdown_bps;
        p.epoch_interval_secs = epoch_interval_secs;
        p.hwm_price = math::PRICE_SCALE;
        p.last_epoch_ts = Clock::get()?.unix_timestamp;
        p.bump = ctx.bumps.pool;
        p.authority_bump = ctx.bumps.authority;
        Ok(())
    }

    #[allow(clippy::too_many_arguments)]
    pub fn set_config(
        ctx: Context<AdminOnly>,
        operator: Pubkey,
        quoter: Pubkey,
        max_legs: u8,
        ticket_cap_bps: u16,
        total_cap_bps: u16,
        drawdown_bps: u16,
        epoch_interval_secs: i64,
        paused: bool,
    ) -> Result<()> {
        require!(max_legs >= 2 && max_legs as usize <= MAX_LEGS, AccanaError::BadLegCount);
        let p = &mut ctx.accounts.pool;
        p.operator = operator;
        p.quoter = quoter;
        p.max_legs = max_legs;
        p.ticket_cap_bps = ticket_cap_bps;
        p.total_cap_bps = total_cap_bps;
        p.drawdown_bps = drawdown_bps;
        p.epoch_interval_secs = epoch_interval_secs;
        p.paused = paused;
        emit!(ConfigChanged { paused });
        Ok(())
    }

    /// Manual kill-switch for the operator (pause only; un-pausing is admin-only).
    pub fn kill_switch(ctx: Context<OperatorOnly>) -> Result<()> {
        ctx.accounts.pool.paused = true;
        emit!(ConfigChanged { paused: true });
        Ok(())
    }

    /// Protocol co-invests a first-loss slice: tops up the reserve (absorbs losses before LPs).
    pub fn fund_reserve(ctx: Context<FundReserve>, amount: u64) -> Result<()> {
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
        )?;
        let p = &mut ctx.accounts.pool;
        p.reserve = p.reserve.checked_add(amount).ok_or(AccanaError::MathOverflow)?;
        Ok(())
    }

    pub fn withdraw_protocol_fees(ctx: Context<WithdrawProtocolFees>, amount: u64) -> Result<()> {
        let p = &mut ctx.accounts.pool;
        require!(amount <= p.protocol_fees, AccanaError::InsufficientFunds);
        p.protocol_fees -= amount;
        let bump = p.authority_bump;
        transfer_from_vault(
            &ctx.accounts.token_program,
            &ctx.accounts.vault,
            &ctx.accounts.dest_token,
            &ctx.accounts.authority,
            bump,
            amount,
        )
    }

    // ---------------------------------------------------------------- LP flow

    /// Queue a deposit. The collateral moves into the vault now and converts to shares at the
    /// next epoch's price (so nobody joins ahead of a known win).
    pub fn lp_deposit(ctx: Context<LpDeposit>, amount: u64) -> Result<()> {
        require!(amount > 0, AccanaError::ZeroStake);
        let epoch = ctx.accounts.pool.epoch;
        let lp = &mut ctx.accounts.lp;
        if lp.owner == Pubkey::default() {
            lp.owner = ctx.accounts.user.key();
            lp.bump = ctx.bumps.lp;
        }
        require!(lp.has_no_stale_pending(epoch), AccanaError::SettleFirst);
        token::transfer(
            CpiContext::new(
                ctx.accounts.token_program.key(),
                Transfer {
                    from: ctx.accounts.user_token.to_account_info(),
                    to: ctx.accounts.vault.to_account_info(),
                    authority: ctx.accounts.user.to_account_info(),
                },
            ),
            amount,
        )?;
        lp.pending_deposit = lp.pending_deposit.checked_add(amount).ok_or(AccanaError::MathOverflow)?;
        lp.pending_epoch = epoch;
        let p = &mut ctx.accounts.pool;
        p.pending_deposits = p.pending_deposits.checked_add(amount).ok_or(AccanaError::MathOverflow)?;
        emit!(LpQueued { owner: lp.owner, epoch, deposit: amount, withdraw_shares: 0 });
        Ok(())
    }

    /// Queue a withdrawal of `shares`; converts to claimable collateral at the next epoch.
    pub fn lp_withdraw(ctx: Context<LpWithdraw>, shares: u128) -> Result<()> {
        require!(shares > 0, AccanaError::ZeroStake);
        let epoch = ctx.accounts.pool.epoch;
        let lp = &mut ctx.accounts.lp;
        require!(lp.has_no_stale_pending(epoch), AccanaError::SettleFirst);
        require!(shares <= lp.shares, AccanaError::InsufficientFunds);
        lp.shares -= shares;
        lp.pending_withdraw_shares += shares;
        lp.pending_epoch = epoch;
        let p = &mut ctx.accounts.pool;
        p.pending_withdraw_shares += shares;
        emit!(LpQueued { owner: lp.owner, epoch, deposit: 0, withdraw_shares: shares as u64 });
        Ok(())
    }

    /// Convert an LP's queued deposit/withdrawal at the price of the epoch it was queued in.
    pub fn lp_settle(ctx: Context<LpSettle>) -> Result<()> {
        let price = ctx.accounts.epoch_record.price;
        let lp = &mut ctx.accounts.lp;
        require!(ctx.accounts.epoch_record.epoch == lp.pending_epoch, AccanaError::SettleFirst);
        let minted = math::shares_for_deposit(lp.pending_deposit, price).map_err(map_math)?;
        let out = math::usdc_for_shares(lp.pending_withdraw_shares, price).map_err(map_math)?;
        lp.shares = lp.shares.checked_add(minted).ok_or(AccanaError::MathOverflow)?;
        lp.claimable = lp.claimable.checked_add(out).ok_or(AccanaError::MathOverflow)?;
        lp.pending_deposit = 0;
        lp.pending_withdraw_shares = 0;
        Ok(())
    }

    pub fn lp_claim(ctx: Context<LpClaim>) -> Result<()> {
        let amount = ctx.accounts.lp.claimable;
        require!(amount > 0, AccanaError::InsufficientFunds);
        ctx.accounts.lp.claimable = 0;
        let p = &mut ctx.accounts.pool;
        p.claimable = p.claimable.saturating_sub(amount);
        let bump = p.authority_bump;
        transfer_from_vault(
            &ctx.accounts.token_program,
            &ctx.accounts.vault,
            &ctx.accounts.user_token,
            &ctx.accounts.authority,
            bump,
            amount,
        )
    }

    /// Daily epoch, cranked by the operator in the 06:00–08:00 CET window, when no match is in
    /// play and every finished match has settled (the operator attests to that; the loop checks
    /// it). Markets that haven't kicked off are valued at cost and open acca stakes are not yet
    /// earned, so nobody can join ahead of a known win or leave ahead of a known loss.
    pub fn process_epoch(ctx: Context<ProcessEpoch>) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let p = &mut ctx.accounts.pool;
        require!(now >= p.last_epoch_ts + p.epoch_interval_secs, AccanaError::EpochNotDue);
        // Gross = what LPs + the reserve own. If losses ate into the reserve's share, the reserve
        // is whatever is left and LP equity is zero (never an error).
        let cash = ctx
            .accounts
            .vault
            .amount
            .checked_sub(p.protocol_fees)
            .and_then(|v| v.checked_sub(p.pending_deposits))
            .and_then(|v| v.checked_sub(p.claimable))
            .ok_or(AccanaError::InsufficientFunds)?;
        let gross_i = cash as i128 + p.deployed_cost as i128 - p.open_stakes as i128;
        let gross = u64::try_from(gross_i.max(0)).map_err(|_| error!(AccanaError::MathOverflow))?;
        let reserve_avail = p.reserve.min(gross);
        let equity_now = gross - reserve_avail;
        let out = math::process_epoch(math::EpochIn {
            equity_now,
            last_equity: p.last_equity,
            reserve: reserve_avail,
            protocol_fees: p.protocol_fees,
            total_shares: p.total_shares,
            hwm_price: p.hwm_price,
            pending_deposits: p.pending_deposits,
            pending_withdraw_shares: p.pending_withdraw_shares,
            drawdown_bps: p.drawdown_bps as u64,
        })
        .map_err(map_math)?;

        let r = &mut ctx.accounts.epoch_record;
        r.epoch = p.epoch;
        r.price = out.price;
        r.ts = now;
        r.pnl = out.pnl as i64;
        r.equity = out.equity;
        r.reserve = out.reserve;
        r.protocol_fees = out.protocol_fees;
        r.total_shares = out.total_shares;
        r.bump = ctx.bumps.epoch_record;

        p.last_equity = out.equity;
        p.reserve = out.reserve;
        p.protocol_fees = out.protocol_fees;
        p.total_shares = out.total_shares;
        p.hwm_price = out.hwm_price;
        p.claimable = p.claimable.checked_add(out.withdrawn).ok_or(AccanaError::MathOverflow)?;
        p.pending_deposits = 0;
        p.pending_withdraw_shares = 0;
        p.last_epoch_ts = now;
        if out.breaker_tripped {
            p.paused = true;
        }
        emit!(EpochProcessed {
            epoch: p.epoch,
            price: out.price,
            pnl: out.pnl as i64,
            reserve_cut: out.reserve_cut,
            protocol_cut: out.protocol_cut,
            reserve_used: out.reserve_used,
            breaker_tripped: out.breaker_tripped,
        });
        p.epoch += 1;
        Ok(())
    }

    // ------------------------------------------------------- market authority

    /// Forward one whitelisted pm-AMM instruction, signed by the authority PDA.
    /// `remaining_accounts` = the target instruction's accounts in IDL order.
    pub fn market_cpi<'info>(ctx: Context<'info, MarketCpi<'info>>, data: Vec<u8>) -> Result<()> {
        require!(data.len() >= 8, AccanaError::ForbiddenCpi);
        let mut disc = [0u8; 8];
        disc.copy_from_slice(&data[..8]);
        require!(pm_ix::ALLOWED.contains(&disc), AccanaError::ForbiddenCpi);
        let authority_key = ctx.accounts.authority.key();
        {
            let p = &ctx.accounts.pool;
            if p.paused {
                require!(
                    disc != pm_ix::INITIALIZE_MARKET && disc != pm_ix::DEPOSIT_LIQUIDITY && disc != pm_ix::SWAP,
                    AccanaError::Paused
                );
            }
        }
        // The target market (index 0 for accrue, 1 otherwise) must be one of ours. A new market
        // in initialize_market gets the PDA as authority because the PDA is the signer.
        let market_idx = if disc == pm_ix::ACCRUE { 0 } else { 1 };
        let market_ai = ctx.remaining_accounts.get(market_idx).ok_or(AccanaError::ForbiddenCpi)?;
        if disc != pm_ix::INITIALIZE_MARKET {
            let m = read_pm_market(market_ai)?;
            require_keys_eq!(m.authority, authority_key, AccanaError::UntrustedMarket);
        }
        // Every writable SPL token account must belong to the PDA, the market (its vault) or the
        // pm-AMM DAO (fee account): pool money can't be routed anywhere else.
        for a in ctx.remaining_accounts.iter() {
            if a.is_writable && *a.owner == SPL_TOKEN_ID && a.data_len() == 165 {
                let d = a.try_borrow_data()?;
                let owner = Pubkey::try_from(&d[32..64]).map_err(|_| error!(AccanaError::ForbiddenCpi))?;
                require!(
                    owner == authority_key || owner == *market_ai.key || owner == PM_AMM_DAO,
                    AccanaError::ForbiddenCpi
                );
            }
        }
        let pool_vault = ctx.accounts.pool.vault;
        let read_vault = |accs: &[AccountInfo<'info>]| -> Result<Option<u64>> {
            match accs.iter().find(|a| *a.key == pool_vault) {
                Some(v) => {
                    let d = v.try_borrow_data()?;
                    require!(d.len() >= 72, AccanaError::ForbiddenCpi);
                    Ok(Some(u64::from_le_bytes(d[64..72].try_into().unwrap())))
                }
                None => Ok(None),
            }
        };
        let vault_before = read_vault(ctx.remaining_accounts)?;
        if let Some(r) = ctx.accounts.record.as_ref() {
            require_keys_eq!(r.market, *market_ai.key, AccanaError::LegMismatch);
            // a wound-down market's cost basis is final: later cash flows would be booked twice
            require!(!r.closed, AccanaError::LegClosed);
        }
        // Money leaving the pool must be tracked against the market's cost basis.
        if disc == pm_ix::DEPOSIT_LIQUIDITY || disc == pm_ix::SWAP {
            require!(ctx.accounts.record.is_some(), AccanaError::UntrustedMarket);
        }
        let metas: Vec<AccountMeta> = ctx
            .remaining_accounts
            .iter()
            .map(|a| AccountMeta {
                pubkey: *a.key,
                is_signer: a.is_signer || *a.key == authority_key,
                is_writable: a.is_writable,
            })
            .collect();
        let ix = Instruction { program_id: PM_AMM_ID, accounts: metas, data };
        let mut infos: Vec<AccountInfo<'info>> = ctx.remaining_accounts.to_vec();
        infos.push(ctx.accounts.pm_amm_program.to_account_info());
        let bump = ctx.accounts.pool.authority_bump;
        invoke_signed(&ix, &infos, &[&[AUTHORITY_SEED, &[bump]]])?;

        // Seeding/trading must never spend money the pool owes: open acca payouts, queued
        // deposits, LP withdrawals and protocol fees stay covered by the vault. The vault is the
        // PDA's collateral account, present in the forwarded accounts whenever collateral moves.
        let vault_amount = read_vault(ctx.remaining_accounts)?;
        let p = &mut ctx.accounts.pool;
        if let (Some(b), Some(a), Some(r)) = (vault_before, vault_amount, ctx.accounts.record.as_mut()) {
            let out = b as i64 - a as i64; // > 0: cash went into the market
            r.net_out = r.net_out.checked_add(out).ok_or(AccanaError::MathOverflow)?;
            p.deployed_cost = p.deployed_cost.checked_add(out).ok_or(AccanaError::MathOverflow)?;
        }
        let owed = p
            .liability
            .checked_add(p.pending_deposits)
            .and_then(|v| v.checked_add(p.claimable))
            .and_then(|v| v.checked_add(p.protocol_fees))
            .ok_or(AccanaError::MathOverflow)?;
        if disc == pm_ix::DEPOSIT_LIQUIDITY || disc == pm_ix::SWAP {
            let amount = vault_amount.ok_or(AccanaError::ForbiddenCpi)?;
            require!(amount >= owed, AccanaError::ExposureExceeded);
        }
        if disc == pm_ix::INITIALIZE_MARKET {
            p.open_markets += 1;
        }
        Ok(())
    }

    /// Operator marks one of our markets as fully wound down (resolved and claimed), so the
    /// epoch can run. Requires the market to be resolved; the `closed` marker PDA makes it
    /// idempotent (a second call fails because the marker already exists).
    pub fn close_market(ctx: Context<CloseMarket>) -> Result<()> {
        let m = read_pm_market(&ctx.accounts.market)?;
        require_keys_eq!(m.authority, ctx.accounts.pool.authority, AccanaError::UntrustedMarket);
        require!(m.resolved, AccanaError::LegClosed);
        let c = &mut ctx.accounts.closed;
        c.market = ctx.accounts.market.key();
        c.winning_side = m.winning_side;
        c.ts = Clock::get()?.unix_timestamp;
        let p = &mut ctx.accounts.pool;
        p.open_markets = p.open_markets.saturating_sub(1);
        // Whatever cash is still "deployed" against this market is now a realised loss (or, if
        // negative, a realised profit): it leaves the at-cost valuation.
        if let Some(r) = ctx.accounts.record.as_mut() {
            require_keys_eq!(r.market, ctx.accounts.market.key(), AccanaError::LegMismatch);
            p.deployed_cost = p.deployed_cost.checked_sub(r.net_out).ok_or(AccanaError::MathOverflow)?;
            r.closed = true;
        }
        Ok(())
    }

    /// Start tracking a new market's cost basis (call right after initialize_market).
    pub fn track_market(ctx: Context<TrackMarket>) -> Result<()> {
        let m = read_pm_market(&ctx.accounts.market)?;
        require_keys_eq!(m.authority, ctx.accounts.pool.authority, AccanaError::UntrustedMarket);
        let r = &mut ctx.accounts.record;
        r.market = ctx.accounts.market.key();
        r.end_ts = m.end_ts;
        r.net_out = 0;
        r.closed = false;
        r.bump = ctx.bumps.record;
        Ok(())
    }

    /// Grow the pool account for new trailing fields (deployed_cost, open_stakes; cashout_*).
    pub fn migrate_pool(ctx: Context<MigratePool>) -> Result<()> {
        let ai = ctx.accounts.pool.to_account_info();
        {
            let d = ai.try_borrow_data()?;
            require!(d.len() >= 40 && d[..8] == *Pool::DISCRIMINATOR, AccanaError::Unauthorized);
            let admin = Pubkey::try_from(&d[8..40]).map_err(|_| error!(AccanaError::Unauthorized))?;
            require_keys_eq!(admin, ctx.accounts.admin.key(), AccanaError::Unauthorized);
        }
        let new_len = 8 + Pool::INIT_SPACE;
        if ai.data_len() >= new_len {
            return Ok(());
        }
        let need = Rent::get()?.minimum_balance(new_len).saturating_sub(ai.lamports());
        if need > 0 {
            anchor_lang::system_program::transfer(
                CpiContext::new(
                    ctx.accounts.system_program.key(),
                    anchor_lang::system_program::Transfer {
                        from: ctx.accounts.admin.to_account_info(),
                        to: ai.clone(),
                    },
                ),
                need,
            )?;
        }
        ai.resize(new_len)?; // new bytes are zeroed
        Ok(())
    }

    // ------------------------------------------------------------------ accas

    /// Place a locked-odds ticket: a single (1 leg) or an accumulator (2–5 legs). `remaining_accounts` = the N pm-AMM Market accounts, in
    /// the same order as `sides`. `multiplier_bps` = quoted decimal odds × 10_000 (per-leg
    /// margin is applied by the quoter, who must co-sign).
    pub fn place_acca<'info>(
        ctx: Context<'info, PlaceAcca<'info>>,
        nonce: u64,
        stake: u64,
        sides: Vec<u8>,
        multiplier_bps: u64,
        quote_expiry: i64,
    ) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        let pool = &mut ctx.accounts.pool;
        require!(!pool.paused, AccanaError::Paused);
        let n = sides.len();
        // 1 leg = a locked-odds single (priced off Polymarket's order book by the router); 2+ = an acca
        require!(n >= 1 && n <= pool.max_legs as usize, AccanaError::BadLegCount);
        require!(ctx.remaining_accounts.len() == n, AccanaError::BadLegCount);
        require!(now <= quote_expiry, AccanaError::QuoteExpired);
        require!(stake > 0, AccanaError::ZeroStake);
        require!(multiplier_bps > BPS, AccanaError::BadMultiplier);

        let mut legs = [Leg::default(); MAX_LEGS];
        let mut keys: [[u8; pm_market::NAME_LEN]; MAX_LEGS] = [[0u8; pm_market::NAME_LEN]; MAX_LEGS];
        for (i, ai) in ctx.remaining_accounts.iter().enumerate() {
            let side = sides[i];
            require!(side == 1 || side == 2, AccanaError::BadSide);
            let m = read_pm_market(ai)?;
            require_keys_eq!(m.authority, pool.authority, AccanaError::UntrustedMarket);
            require!(!m.resolved && now < m.end_ts, AccanaError::LegClosed);
            let fk = math::fixture_key(&m.name);
            require!(!fk.is_empty(), AccanaError::UntrustedMarket);
            for (j, prev) in legs.iter().take(i).enumerate() {
                require_keys_neq!(prev.market, *ai.key, AccanaError::DuplicateLeg);
                require!(math::fixture_key(&keys[j]) != fk, AccanaError::CorrelatedLegs);
            }
            keys[i] = m.name;
            legs[i] = Leg { market: *ai.key, side };
        }

        let payout = (stake as u128)
            .checked_mul(multiplier_bps as u128)
            .ok_or(AccanaError::MathOverflow)?
            / BPS as u128;
        let payout = u64::try_from(payout).map_err(|_| error!(AccanaError::MathOverflow))?;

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
        let new_liability = pool.liability.checked_add(payout).ok_or(AccanaError::MathOverflow)?;
        // Full collateralisation from the free part of the vault.
        let free = ctx
            .accounts
            .vault
            .amount
            .saturating_sub(pool.pending_deposits)
            .saturating_sub(pool.claimable)
            .saturating_sub(pool.protocol_fees);
        require!(free >= new_liability, AccanaError::ExposureExceeded);
        // Caps as % of pool capital (LP equity + reserve at the last epoch).
        let capital = pool.last_equity.saturating_add(pool.reserve);
        require!(
            math::within_caps(payout, new_liability, capital, pool.ticket_cap_bps as u64, pool.total_cap_bps as u64)
                .map_err(map_math)?,
            AccanaError::ExposureExceeded
        );
        pool.liability = new_liability;
        pool.open_tickets += 1;
        pool.open_stakes = pool.open_stakes.checked_add(stake).ok_or(AccanaError::MathOverflow)?;

        let a = &mut ctx.accounts.acca;
        a.owner = ctx.accounts.user.key();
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
    /// Lost as soon as any leg resolves against the user; won when every leg has resolved for them.
    pub fn settle_acca<'info>(ctx: Context<'info, SettleAcca<'info>>) -> Result<()> {
        let a = &mut ctx.accounts.acca;
        require!(a.status == Status::Open as u8, AccanaError::AlreadySettled);
        let n = a.leg_count as usize;
        require!(ctx.remaining_accounts.len() == n, AccanaError::BadLegCount);

        let mut all_won = true;
        let mut any_lost = false;
        for (i, ai) in ctx.remaining_accounts.iter().enumerate() {
            require_keys_eq!(*ai.key, a.legs[i].market, AccanaError::LegMismatch);
            if a.legs[i].side == VOID_SIDE {
                continue; // void leg (postponed match): it counts as won at odds 1.0
            }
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
        require!(any_lost || all_won, AccanaError::NotSettleable);

        let pool = &mut ctx.accounts.pool;
        pool.liability = pool.liability.saturating_sub(a.payout);
        pool.open_tickets = pool.open_tickets.saturating_sub(1);
        pool.open_stakes = pool.open_stakes.saturating_sub(a.stake);
        a.settled_ts = Clock::get()?.unix_timestamp;

        if any_lost {
            a.status = Status::Lost as u8;
        } else {
            a.status = Status::Won as u8;
            let bump = pool.authority_bump;
            transfer_from_vault(
                &ctx.accounts.token_program,
                &ctx.accounts.vault,
                &ctx.accounts.owner_token,
                &ctx.accounts.authority,
                bump,
                a.payout,
            )?;
        }
        emit!(AccaSettled { acca: a.key(), won: all_won, payout: if all_won { a.payout } else { 0 } });
        Ok(())
    }

    /// Cash out an open acca: the pool buys the ticket back for `value`, which the quoter prices
    /// (payout × live chance that every remaining leg wins, less the cash-out margin) and co-signs,
    /// valid until `quote_expiry`. Refused once any leg has lost, and when every leg has already
    /// won (settle for the full payout instead). `remaining_accounts` = the ticket's markets, in
    /// order. The ticket keeps its record: status CashedOut, `payout` = the amount paid (the
    /// original payout is stake × multiplier_bps).
    pub fn cash_out_acca<'info>(ctx: Context<'info, CashOutAcca<'info>>, value: u64, quote_expiry: i64) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        require!(now <= quote_expiry, AccanaError::QuoteExpired);
        let a = &mut ctx.accounts.acca;
        require!(a.status == Status::Open as u8, AccanaError::AlreadySettled);
        require!(math::cash_out_value_ok(value, a.payout), AccanaError::BadCashOut);
        let n = a.leg_count as usize;
        require!(ctx.remaining_accounts.len() == n, AccanaError::BadLegCount);
        let mut legs = [(false, 0u8, 0u8); MAX_LEGS];
        let mut started = false;
        for (i, ai) in ctx.remaining_accounts.iter().enumerate() {
            require_keys_eq!(*ai.key, a.legs[i].market, AccanaError::LegMismatch);
            let m = read_pm_market(ai)?;
            legs[i] = if a.legs[i].side == VOID_SIDE { (true, VOID_SIDE, VOID_SIDE) } else { (m.resolved, m.winning_side, a.legs[i].side) };
            started |= m.resolved || now >= m.end_ts;
        }
        // Before any leg has kicked off nothing is known yet: a cash-out can't be worth more
        // than the stake (the quoter's fair value is below it by the margins).
        require!(started || value <= a.stake, AccanaError::BadCashOut);
        math::cash_out_allowed(&legs[..n]).map_err(|e| match e {
            math::CashOutBlock::LegLost => error!(AccanaError::LegLost),
            math::CashOutBlock::AllWon => error!(AccanaError::NotSettleable),
        })?;

        let pool = &mut ctx.accounts.pool;
        require!(!pool.paused, AccanaError::Paused);
        require!(
            value <= math::mul_bps(pool.last_equity.saturating_add(pool.reserve), pool.ticket_cap_bps as u64).map_err(map_math)?,
            AccanaError::ExposureExceeded
        );
        pool.charge_cash_out(value.saturating_sub(a.stake))?;
        pool.liability = pool.liability.saturating_sub(a.payout);
        pool.open_tickets = pool.open_tickets.saturating_sub(1);
        pool.open_stakes = pool.open_stakes.saturating_sub(a.stake);
        let bump = pool.authority_bump;
        transfer_from_vault(
            &ctx.accounts.token_program,
            &ctx.accounts.vault,
            &ctx.accounts.owner_token,
            &ctx.accounts.authority,
            bump,
            value,
        )?;
        a.status = Status::CashedOut as u8;
        a.payout = value;
        a.settled_ts = now;
        emit!(AccaCashedOut { acca: a.key(), owner: a.owner, value });
        Ok(())
    }

    /// Cash out a single once its market has stopped trading (in play): the pool buys the
    /// bettor's outcome shares for `value` (quoter-priced from the live chance, less the cash-out
    /// margin, co-signed, valid until `quote_expiry`). The shares go to the authority PDA, which
    /// claims them in the market's wind-down like any other pool holding; the price paid joins the
    /// market's cost basis, so the epoch books the result when the market closes.
    pub fn cash_out_single(ctx: Context<CashOutSingle>, shares: u64, value: u64, quote_expiry: i64) -> Result<()> {
        let now = Clock::get()?.unix_timestamp;
        require!(now <= quote_expiry, AccanaError::QuoteExpired);
        require!(shares > 0 && math::cash_out_value_ok(value, shares), AccanaError::BadCashOut);
        let market = ctx.accounts.market.key();
        let m = read_pm_market(&ctx.accounts.market)?;
        require_keys_eq!(m.authority, ctx.accounts.pool.authority, AccanaError::UntrustedMarket);
        require!(!m.resolved && !ctx.accounts.record.closed, AccanaError::LegClosed);
        require_keys_eq!(ctx.accounts.record.market, market, AccanaError::LegMismatch);
        // Only once the market has stopped trading (in play): before that, the AMM is the exit.
        require!(now >= m.end_ts, AccanaError::MarketStillTrading);
        let p0 = &ctx.accounts.pool;
        require!(
            value <= math::mul_bps(p0.last_equity.saturating_add(p0.reserve), p0.ticket_cap_bps as u64).map_err(map_math)?,
            AccanaError::ExposureExceeded
        );
        let mint = ctx.accounts.owner_outcome.mint;
        let (yes, _) = Pubkey::find_program_address(&[b"yes_mint", market.as_ref()], &PM_AMM_ID);
        let (no, _) = Pubkey::find_program_address(&[b"no_mint", market.as_ref()], &PM_AMM_ID);
        require!(mint == yes || mint == no, AccanaError::LegMismatch);
        require!(!ctx.accounts.pool.paused, AccanaError::Paused);
        ctx.accounts.pool.charge_cash_out(value)?;

        // shares: bettor → house
        token::transfer(
            CpiContext::new(
                ctx.accounts.token_program.key(),
                Transfer {
                    from: ctx.accounts.owner_outcome.to_account_info(),
                    to: ctx.accounts.house_outcome.to_account_info(),
                    authority: ctx.accounts.owner.to_account_info(),
                },
            ),
            shares,
        )?;
        // cash: house → bettor
        transfer_from_vault(
            &ctx.accounts.token_program,
            &ctx.accounts.vault,
            &ctx.accounts.owner_token,
            &ctx.accounts.authority,
            ctx.accounts.pool.authority_bump,
            value,
        )?;
        ctx.accounts.vault.reload()?;
        let p = &mut ctx.accounts.pool;
        let owed = p
            .liability
            .checked_add(p.pending_deposits)
            .and_then(|v| v.checked_add(p.claimable))
            .and_then(|v| v.checked_add(p.protocol_fees))
            .ok_or(AccanaError::MathOverflow)?;
        require!(ctx.accounts.vault.amount >= owed, AccanaError::ExposureExceeded);
        // The price paid joins the market's cost basis (claimed back in the wind-down).
        let r = &mut ctx.accounts.record;
        r.net_out = r.net_out.checked_add(value as i64).ok_or(AccanaError::MathOverflow)?;
        p.deployed_cost = p.deployed_cost.checked_add(value as i64).ok_or(AccanaError::MathOverflow)?;
        emit!(SingleCashedOut { market, owner: ctx.accounts.owner.key(), mint, shares, value });
        Ok(())
    }

    /// Register an account: a unique handle (shown on leaderboards and share cards), an 18+
    /// confirmation and the terms version accepted. One profile per wallet; the handle is reserved
    /// by its own PDA so no two wallets share it. The house (payer) pays the rent. No personal data.
    pub fn register_profile(ctx: Context<RegisterProfile>, handle: String, adult: bool, terms_version: u8) -> Result<()> {
        require!(math::valid_handle(&handle), AccanaError::BadHandle);
        require!(adult, AccanaError::NotAdult);
        require!(terms_version >= 1, AccanaError::BadHandle);
        let now = Clock::get()?.unix_timestamp;
        let c = &mut ctx.accounts.claim;
        c.owner = ctx.accounts.owner.key();
        c.bump = ctx.bumps.claim;
        let p = &mut ctx.accounts.profile;
        p.owner = ctx.accounts.owner.key();
        p.handle = handle.clone();
        p.adult = adult;
        p.terms_version = terms_version;
        p.created_ts = now;
        p.updated_ts = now;
        p.bump = ctx.bumps.profile;
        emit!(ProfileRegistered { owner: p.owner, handle });
        Ok(())
    }

    /// Change handle: the old reservation is released (rent back to the payer), the new one taken.
    pub fn update_handle(ctx: Context<UpdateHandle>, handle: String) -> Result<()> {
        require!(math::valid_handle(&handle), AccanaError::BadHandle);
        let c = &mut ctx.accounts.new_claim;
        c.owner = ctx.accounts.owner.key();
        c.bump = ctx.bumps.new_claim;
        let p = &mut ctx.accounts.profile;
        p.handle = handle.clone();
        p.updated_ts = Clock::get()?.unix_timestamp;
        emit!(ProfileRegistered { owner: p.owner, handle });
        Ok(())
    }

    /// Void one leg of an open acca (its match was postponed/abandoned and not played in time,
    /// bookmaker rule): the leg counts as won at odds 1.0 and the ticket's return is recalculated
    /// to `new_payout` (operator-computed: payout ÷ that leg's odds). It can only go down, and never
    /// below the stake (every leg void = stake back). The leg's market must not have resolved.
    pub fn void_acca_leg(ctx: Context<VoidAccaLeg>, leg_index: u8, new_payout: u64) -> Result<()> {
        let a = &mut ctx.accounts.acca;
        require!(a.status == Status::Open as u8, AccanaError::AlreadySettled);
        let i = leg_index as usize;
        require!(i < a.leg_count as usize, AccanaError::BadLegCount);
        require!(a.legs[i].side != VOID_SIDE, AccanaError::BadVoid);
        require_keys_eq!(ctx.accounts.market.key(), a.legs[i].market, AccanaError::LegMismatch);
        let m = read_pm_market(&ctx.accounts.market)?;
        require!(!m.resolved, AccanaError::LegClosed);
        let all_void = a.legs[..a.leg_count as usize].iter().enumerate().all(|(j, l)| j == i || l.side == VOID_SIDE);
        let new_payout = if all_void { a.stake } else { new_payout };
        require!(new_payout >= a.stake && new_payout <= a.payout, AccanaError::BadVoid);
        let p = &mut ctx.accounts.pool;
        p.liability = p.liability.saturating_sub(a.payout - new_payout);
        a.legs[i].side = VOID_SIDE;
        a.payout = new_payout;
        emit!(AccaLegVoided { acca: a.key(), leg: leg_index, payout: new_payout });
        Ok(())
    }
}

fn transfer_from_vault<'info>(
    token_program: &Program<'info, Token>,
    vault: &Account<'info, TokenAccount>,
    dest: &Account<'info, TokenAccount>,
    authority: &UncheckedAccount<'info>,
    bump: u8,
    amount: u64,
) -> Result<()> {
    let seeds: &[&[&[u8]]] = &[&[AUTHORITY_SEED, &[bump]]];
    token::transfer(
        CpiContext::new_with_signer(
            token_program.key(),
            Transfer {
                from: vault.to_account_info(),
                to: dest.to_account_info(),
                authority: authority.to_account_info(),
            },
            seeds,
        ),
        amount,
    )
}

// ---------------------------------------------------------------------------
// Accounts
// ---------------------------------------------------------------------------

#[derive(Accounts)]
pub struct InitializePool<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(init, payer = admin, space = 8 + Pool::INIT_SPACE, seeds = [POOL_SEED], bump)]
    pub pool: Account<'info, Pool>,
    /// CHECK: system-owned PDA (no data) that signs pm-AMM CPIs and owns the vault.
    #[account(seeds = [AUTHORITY_SEED], bump)]
    pub authority: UncheckedAccount<'info>,
    pub mint: Account<'info, Mint>,
    #[account(
        init_if_needed, payer = admin,
        associated_token::mint = mint, associated_token::authority = authority,
    )]
    pub vault: Account<'info, TokenAccount>,
    pub system_program: Program<'info, System>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
}

#[derive(Accounts)]
pub struct AdminOnly<'info> {
    pub admin: Signer<'info>,
    #[account(mut, seeds = [POOL_SEED], bump = pool.bump, has_one = admin @ AccanaError::Unauthorized)]
    pub pool: Account<'info, Pool>,
}

#[derive(Accounts)]
pub struct OperatorOnly<'info> {
    pub operator: Signer<'info>,
    #[account(mut, seeds = [POOL_SEED], bump = pool.bump, has_one = operator @ AccanaError::Unauthorized)]
    pub pool: Account<'info, Pool>,
}

#[derive(Accounts)]
pub struct FundReserve<'info> {
    pub funder: Signer<'info>,
    #[account(mut, seeds = [POOL_SEED], bump = pool.bump, has_one = vault)]
    pub pool: Account<'info, Pool>,
    #[account(mut)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, token::mint = pool.mint)]
    pub funder_token: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct WithdrawProtocolFees<'info> {
    pub admin: Signer<'info>,
    #[account(mut, seeds = [POOL_SEED], bump = pool.bump, has_one = admin @ AccanaError::Unauthorized, has_one = vault, has_one = authority)]
    pub pool: Account<'info, Pool>,
    /// CHECK: authority PDA (checked by has_one + seeds).
    #[account(seeds = [AUTHORITY_SEED], bump = pool.authority_bump)]
    pub authority: UncheckedAccount<'info>,
    #[account(mut)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, token::mint = pool.mint)]
    pub dest_token: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct LpDeposit<'info> {
    pub user: Signer<'info>,
    /// Pays rent for the LP account (the gas sponsor for burner wallets).
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(mut, seeds = [POOL_SEED], bump = pool.bump, has_one = vault)]
    pub pool: Account<'info, Pool>,
    #[account(
        init_if_needed, payer = payer, space = 8 + LpPosition::INIT_SPACE,
        seeds = [LP_SEED, user.key().as_ref()], bump,
    )]
    pub lp: Account<'info, LpPosition>,
    #[account(mut)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, token::mint = pool.mint, token::authority = user)]
    pub user_token: Account<'info, TokenAccount>,
    pub system_program: Program<'info, System>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct LpWithdraw<'info> {
    pub user: Signer<'info>,
    #[account(mut, seeds = [POOL_SEED], bump = pool.bump)]
    pub pool: Account<'info, Pool>,
    #[account(mut, seeds = [LP_SEED, user.key().as_ref()], bump = lp.bump, constraint = lp.owner == user.key() @ AccanaError::Unauthorized)]
    pub lp: Account<'info, LpPosition>,
}

#[derive(Accounts)]
pub struct LpSettle<'info> {
    #[account(mut, seeds = [LP_SEED, lp.owner.as_ref()], bump = lp.bump)]
    pub lp: Account<'info, LpPosition>,
    #[account(seeds = [EPOCH_SEED, &lp.pending_epoch.to_le_bytes()], bump = epoch_record.bump)]
    pub epoch_record: Account<'info, EpochRecord>,
}

#[derive(Accounts)]
pub struct LpClaim<'info> {
    pub user: Signer<'info>,
    #[account(mut, seeds = [POOL_SEED], bump = pool.bump, has_one = vault, has_one = authority)]
    pub pool: Account<'info, Pool>,
    /// CHECK: authority PDA (checked by has_one + seeds).
    #[account(seeds = [AUTHORITY_SEED], bump = pool.authority_bump)]
    pub authority: UncheckedAccount<'info>,
    #[account(mut, seeds = [LP_SEED, user.key().as_ref()], bump = lp.bump, constraint = lp.owner == user.key() @ AccanaError::Unauthorized)]
    pub lp: Account<'info, LpPosition>,
    #[account(mut)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, token::mint = pool.mint, token::authority = user)]
    pub user_token: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct ProcessEpoch<'info> {
    #[account(mut)]
    pub operator: Signer<'info>,
    #[account(mut, seeds = [POOL_SEED], bump = pool.bump, has_one = vault, has_one = operator @ AccanaError::Unauthorized)]
    pub pool: Account<'info, Pool>,
    pub vault: Account<'info, TokenAccount>,
    #[account(
        init, payer = operator, space = 8 + EpochRecord::INIT_SPACE,
        seeds = [EPOCH_SEED, &pool.epoch.to_le_bytes()], bump,
    )]
    pub epoch_record: Account<'info, EpochRecord>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct MarketCpi<'info> {
    pub operator: Signer<'info>,
    #[account(mut, seeds = [POOL_SEED], bump = pool.bump, has_one = operator @ AccanaError::Unauthorized, has_one = authority)]
    pub pool: Account<'info, Pool>,
    /// CHECK: authority PDA (checked by has_one + seeds); signs the forwarded instruction.
    #[account(mut, seeds = [AUTHORITY_SEED], bump = pool.authority_bump)]
    pub authority: UncheckedAccount<'info>,
    /// CHECK: must be the pm-AMM program.
    #[account(address = PM_AMM_ID @ AccanaError::ForbiddenCpi)]
    pub pm_amm_program: UncheckedAccount<'info>,
    /// Cost-basis record of the target market (required when pool money goes in).
    #[account(mut, seeds = [MARKET_RECORD_SEED, record.market.as_ref()], bump = record.bump)]
    pub record: Option<Account<'info, MarketRecord>>,
}

#[derive(Accounts)]
pub struct CloseMarket<'info> {
    #[account(mut)]
    pub operator: Signer<'info>,
    #[account(mut, seeds = [POOL_SEED], bump = pool.bump, has_one = operator @ AccanaError::Unauthorized)]
    pub pool: Account<'info, Pool>,
    /// CHECK: parsed + validated by read_pm_market.
    pub market: UncheckedAccount<'info>,
    #[account(
        init, payer = operator, space = 8 + ClosedMarket::INIT_SPACE,
        seeds = [CLOSED_SEED, market.key().as_ref()], bump,
    )]
    pub closed: Account<'info, ClosedMarket>,
    #[account(mut, seeds = [MARKET_RECORD_SEED, market.key().as_ref()], bump = record.bump)]
    pub record: Option<Account<'info, MarketRecord>>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct TrackMarket<'info> {
    #[account(mut)]
    pub operator: Signer<'info>,
    #[account(seeds = [POOL_SEED], bump = pool.bump, has_one = operator @ AccanaError::Unauthorized)]
    pub pool: Account<'info, Pool>,
    /// CHECK: parsed + validated by read_pm_market.
    pub market: UncheckedAccount<'info>,
    #[account(
        init, payer = operator, space = 8 + MarketRecord::INIT_SPACE,
        seeds = [MARKET_RECORD_SEED, market.key().as_ref()], bump,
    )]
    pub record: Account<'info, MarketRecord>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct MigratePool<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    /// CHECK: the pool PDA, read raw because its old layout is shorter (admin checked in code).
    #[account(mut, seeds = [POOL_SEED], bump)]
    pub pool: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(nonce: u64)]
pub struct PlaceAcca<'info> {
    pub user: Signer<'info>,
    /// Pays rent for the ticket (the gas sponsor for burner wallets).
    #[account(mut)]
    pub payer: Signer<'info>,
    /// Trusted off-chain quoter co-signs the exact (legs, stake, multiplier) tx.
    #[account(address = pool.quoter @ AccanaError::BadQuoter)]
    pub quoter: Signer<'info>,
    #[account(mut, seeds = [POOL_SEED], bump = pool.bump, has_one = vault)]
    pub pool: Account<'info, Pool>,
    #[account(mut)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, token::mint = pool.mint, token::authority = user)]
    pub user_token: Account<'info, TokenAccount>,
    #[account(
        init, payer = payer, space = 8 + Acca::INIT_SPACE,
        seeds = [ACCA_SEED, user.key().as_ref(), &nonce.to_le_bytes()], bump,
    )]
    pub acca: Account<'info, Acca>,
    pub system_program: Program<'info, System>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct SettleAcca<'info> {
    #[account(mut, seeds = [POOL_SEED], bump = pool.bump, has_one = vault, has_one = authority)]
    pub pool: Account<'info, Pool>,
    /// CHECK: authority PDA (checked by has_one + seeds).
    #[account(seeds = [AUTHORITY_SEED], bump = pool.authority_bump)]
    pub authority: UncheckedAccount<'info>,
    #[account(mut)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, seeds = [ACCA_SEED, acca.owner.as_ref(), &acca.nonce.to_le_bytes()], bump = acca.bump)]
    pub acca: Account<'info, Acca>,
    /// Payout destination must belong to the ticket owner.
    #[account(mut, token::mint = pool.mint, token::authority = acca.owner)]
    pub owner_token: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct CashOutAcca<'info> {
    pub owner: Signer<'info>,
    /// Trusted off-chain quoter co-signs the exact (ticket, value, expiry) tx.
    #[account(address = pool.quoter @ AccanaError::BadQuoter)]
    pub quoter: Signer<'info>,
    #[account(mut, seeds = [POOL_SEED], bump = pool.bump, has_one = vault, has_one = authority)]
    pub pool: Account<'info, Pool>,
    /// CHECK: authority PDA (checked by has_one + seeds).
    #[account(seeds = [AUTHORITY_SEED], bump = pool.authority_bump)]
    pub authority: UncheckedAccount<'info>,
    #[account(mut)]
    pub vault: Account<'info, TokenAccount>,
    #[account(
        mut,
        seeds = [ACCA_SEED, owner.key().as_ref(), &acca.nonce.to_le_bytes()], bump = acca.bump,
        constraint = acca.owner == owner.key() @ AccanaError::Unauthorized,
    )]
    pub acca: Account<'info, Acca>,
    #[account(mut, token::mint = pool.mint, token::authority = owner)]
    pub owner_token: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
#[instruction(handle: String)]
pub struct RegisterProfile<'info> {
    pub owner: Signer<'info>,
    /// Pays rent (the gas sponsor for every wallet).
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(init, payer = payer, space = 8 + Profile::INIT_SPACE, seeds = [PROFILE_SEED, owner.key().as_ref()], bump)]
    pub profile: Account<'info, Profile>,
    /// Handle reservation: `init` fails if anyone already holds it.
    #[account(init, payer = payer, space = 8 + HandleClaim::INIT_SPACE, seeds = [HANDLE_SEED, handle.as_bytes()], bump)]
    pub claim: Account<'info, HandleClaim>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(handle: String)]
pub struct UpdateHandle<'info> {
    pub owner: Signer<'info>,
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(mut, seeds = [PROFILE_SEED, owner.key().as_ref()], bump = profile.bump, has_one = owner @ AccanaError::Unauthorized)]
    pub profile: Account<'info, Profile>,
    #[account(
        mut, close = payer,
        seeds = [HANDLE_SEED, profile.handle.as_bytes()], bump = old_claim.bump,
        constraint = old_claim.owner == owner.key() @ AccanaError::Unauthorized,
    )]
    pub old_claim: Account<'info, HandleClaim>,
    #[account(init, payer = payer, space = 8 + HandleClaim::INIT_SPACE, seeds = [HANDLE_SEED, handle.as_bytes()], bump)]
    pub new_claim: Account<'info, HandleClaim>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct VoidAccaLeg<'info> {
    pub operator: Signer<'info>,
    #[account(mut, seeds = [POOL_SEED], bump = pool.bump, has_one = operator @ AccanaError::Unauthorized)]
    pub pool: Account<'info, Pool>,
    #[account(mut, seeds = [ACCA_SEED, acca.owner.as_ref(), &acca.nonce.to_le_bytes()], bump = acca.bump)]
    pub acca: Account<'info, Acca>,
    /// CHECK: the voided leg's pm-AMM market (matched against the ticket, parsed by read_pm_market).
    pub market: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct CashOutSingle<'info> {
    pub owner: Signer<'info>,
    /// Trusted off-chain quoter co-signs the exact (market, shares, value, expiry) tx.
    #[account(address = pool.quoter @ AccanaError::BadQuoter)]
    pub quoter: Signer<'info>,
    #[account(mut, seeds = [POOL_SEED], bump = pool.bump, has_one = vault, has_one = authority)]
    pub pool: Account<'info, Pool>,
    /// CHECK: authority PDA (checked by has_one + seeds).
    #[account(seeds = [AUTHORITY_SEED], bump = pool.authority_bump)]
    pub authority: UncheckedAccount<'info>,
    #[account(mut)]
    pub vault: Account<'info, TokenAccount>,
    /// CHECK: parsed + validated by read_pm_market.
    pub market: UncheckedAccount<'info>,
    #[account(mut, seeds = [MARKET_RECORD_SEED, market.key().as_ref()], bump = record.bump)]
    pub record: Account<'info, MarketRecord>,
    /// The bettor's YES or NO shares of `market` (mint checked in the handler).
    #[account(mut, token::authority = owner)]
    pub owner_outcome: Account<'info, TokenAccount>,
    /// The authority's associated account for that mint (the one the wind-down claims from).
    #[account(mut, associated_token::mint = owner_outcome.mint, associated_token::authority = authority)]
    pub house_outcome: Account<'info, TokenAccount>,
    #[account(mut, token::mint = pool.mint, token::authority = owner)]
    pub owner_token: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

#[account]
#[derive(InitSpace)]
pub struct Pool {
    pub admin: Pubkey,
    pub operator: Pubkey,
    pub quoter: Pubkey,
    pub mint: Pubkey,
    pub vault: Pubkey,
    pub authority: Pubkey,
    /// Index of the epoch currently collecting deposit/withdraw requests.
    pub epoch: u64,
    pub last_epoch_ts: i64,
    pub epoch_interval_secs: i64,
    pub total_shares: u128,
    /// LP equity at the end of the last epoch.
    pub last_equity: u64,
    pub reserve: u64,
    pub protocol_fees: u64,
    pub pending_deposits: u64,
    pub pending_withdraw_shares: u128,
    pub claimable: u64,
    pub hwm_price: u128,
    pub liability: u64,
    pub open_tickets: u64,
    pub open_markets: u32,
    pub max_legs: u8,
    pub ticket_cap_bps: u16,
    pub total_cap_bps: u16,
    pub drawdown_bps: u16,
    pub paused: bool,
    pub bump: u8,
    pub authority_bump: u8,
    /// Net collateral sitting in markets that haven't been wound down, at cost (seeds + the
    /// pool's own trades − cash already returned). Pre-kick-off markets carry no information,
    /// so the epoch values them at cost instead of waiting for them to settle.
    pub deployed_cost: i64,
    /// Stakes of open accas: not earned until the ticket settles (neutral valuation).
    pub open_stakes: u64,
    /// Epoch the cash-out budget below belongs to (reset when the epoch moves on).
    pub cashout_epoch: u64,
    /// House cash-out spend this epoch: acca value above its stake + single buy-back value.
    pub cashout_spent: u64,
}

impl Pool {
    /// Charge `add` to this epoch's cash-out budget, or fail.
    fn charge_cash_out(&mut self, add: u64) -> Result<()> {
        if self.cashout_epoch != self.epoch {
            self.cashout_epoch = self.epoch;
            self.cashout_spent = 0;
        }
        let capital = self.last_equity.saturating_add(self.reserve);
        require!(
            math::cash_out_within_budget(self.cashout_spent, add, capital, CASHOUT_BUDGET_BPS).map_err(map_math)?,
            AccanaError::CashOutBudget
        );
        self.cashout_spent = self.cashout_spent.saturating_add(add);
        Ok(())
    }
}

#[account]
#[derive(InitSpace)]
pub struct LpPosition {
    pub owner: Pubkey,
    pub shares: u128,
    pub pending_deposit: u64,
    pub pending_withdraw_shares: u128,
    pub pending_epoch: u64,
    pub claimable: u64,
    pub bump: u8,
}

impl LpPosition {
    fn has_no_stale_pending(&self, current_epoch: u64) -> bool {
        (self.pending_deposit == 0 && self.pending_withdraw_shares == 0) || self.pending_epoch == current_epoch
    }
}

#[account]
#[derive(InitSpace)]
pub struct EpochRecord {
    pub epoch: u64,
    pub price: u128,
    pub ts: i64,
    pub pnl: i64,
    pub equity: u64,
    pub reserve: u64,
    pub protocol_fees: u64,
    pub total_shares: u128,
    pub bump: u8,
}

/// A registered account (one per wallet). No personal data: the handle is public by design.
#[account]
#[derive(InitSpace)]
pub struct Profile {
    pub owner: Pubkey,
    #[max_len(20)]
    pub handle: String,
    /// Confirmed 18 or over at registration.
    pub adult: bool,
    pub terms_version: u8,
    pub created_ts: i64,
    pub updated_ts: i64,
    pub bump: u8,
}

/// Reservation of a handle (PDA `["handle", handle]`), so handles are unique.
#[account]
#[derive(InitSpace)]
pub struct HandleClaim {
    pub owner: Pubkey,
    pub bump: u8,
}

/// Cost basis of one Accana market (for at-cost valuation at the epoch).
#[account]
#[derive(InitSpace)]
pub struct MarketRecord {
    pub market: Pubkey,
    pub end_ts: i64,
    /// Collateral the pool put in minus what came back (> 0 = still deployed).
    pub net_out: i64,
    pub closed: bool,
    pub bump: u8,
}

/// Marker: this market has been wound down and removed from `open_markets`.
#[account]
#[derive(InitSpace)]
pub struct ClosedMarket {
    pub market: Pubkey,
    pub winning_side: u8,
    pub ts: i64,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Default, InitSpace, PartialEq, Eq)]
pub struct Leg {
    pub market: Pubkey,
    /// 1 = YES, 2 = NO (matches pm-AMM `winning_side` encoding); 0 = void (postponed match)
    pub side: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Acca {
    pub owner: Pubkey,
    pub nonce: u64,
    pub stake: u64,
    pub multiplier_bps: u64,
    pub payout: u64,
    pub leg_count: u8,
    pub legs: [Leg; MAX_LEGS],
    pub status: u8,
    pub placed_ts: i64,
    pub settled_ts: i64,
    pub bump: u8,
}

#[repr(u8)]
pub enum Status {
    Open = 0,
    Won = 1,
    Lost = 2,
    /// Bought back by the pool before it settled (`payout` then holds the amount paid).
    CashedOut = 3,
}

#[event]
pub struct ConfigChanged {
    pub paused: bool,
}

#[event]
pub struct LpQueued {
    pub owner: Pubkey,
    pub epoch: u64,
    pub deposit: u64,
    pub withdraw_shares: u64,
}

#[event]
pub struct EpochProcessed {
    pub epoch: u64,
    pub price: u128,
    pub pnl: i64,
    pub reserve_cut: u64,
    pub protocol_cut: u64,
    pub reserve_used: u64,
    pub breaker_tripped: bool,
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

#[event]
pub struct AccaCashedOut {
    pub acca: Pubkey,
    pub owner: Pubkey,
    pub value: u64,
}

#[event]
pub struct ProfileRegistered {
    pub owner: Pubkey,
    pub handle: String,
}

#[event]
pub struct AccaLegVoided {
    pub acca: Pubkey,
    pub leg: u8,
    pub payout: u64,
}

#[event]
pub struct SingleCashedOut {
    pub market: Pubkey,
    pub owner: Pubkey,
    pub mint: Pubkey,
    pub shares: u64,
    pub value: u64,
}

#[error_code]
pub enum AccanaError {
    #[msg("Account is not a pm-AMM Market")]
    NotPmAmmMarket,
    #[msg("Leg count out of range or remaining_accounts mismatch")]
    BadLegCount,
    #[msg("Quote expired")]
    QuoteExpired,
    #[msg("Amount must be > 0")]
    ZeroStake,
    #[msg("Multiplier must be > 1x")]
    BadMultiplier,
    #[msg("Side must be 1 (YES) or 2 (NO)")]
    BadSide,
    #[msg("Market not created by the Accana authority")]
    UntrustedMarket,
    #[msg("Leg market already resolved or expired")]
    LegClosed,
    #[msg("Duplicate leg")]
    DuplicateLeg,
    #[msg("Two legs on the same match")]
    CorrelatedLegs,
    #[msg("Math overflow")]
    MathOverflow,
    #[msg("Share price is zero")]
    ZeroPrice,
    #[msg("Pool exposure limit exceeded")]
    ExposureExceeded,
    #[msg("Quoter signer mismatch")]
    BadQuoter,
    #[msg("Ticket already settled")]
    AlreadySettled,
    #[msg("Leg account does not match ticket")]
    LegMismatch,
    #[msg("Not settleable yet: legs still open and none lost")]
    NotSettleable,
    #[msg("Unauthorized")]
    Unauthorized,
    #[msg("Pool is paused")]
    Paused,
    #[msg("pm-AMM instruction not allowed")]
    ForbiddenCpi,
    #[msg("Epoch not due yet")]
    EpochNotDue,
    #[msg("Open markets or accas: settle before the epoch")]
    OpenExposure,
    #[msg("Insufficient funds")]
    InsufficientFunds,
    #[msg("Settle the previous epoch's request first")]
    SettleFirst,
    #[msg("Cash-out value must be above 0 and below the payout")]
    BadCashOut,
    #[msg("A leg has lost: nothing to cash out")]
    LegLost,
    #[msg("Market still trading: sell to the AMM instead")]
    MarketStillTrading,
    #[msg("Today's cash-out budget is used up")]
    CashOutBudget,
    #[msg("Void: leg already void, or return outside stake..payout")]
    BadVoid,
    #[msg("Handle must be 3-20 characters: lowercase letters, digits, underscores")]
    BadHandle,
    #[msg("You must be 18 or over to register")]
    NotAdult,
}
