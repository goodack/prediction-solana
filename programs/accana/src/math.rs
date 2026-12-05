//! Pure pool + acca maths. No Solana types, so it is unit-tested with plain `cargo test`.
//!
//! Units: collateral amounts are mUSDC base units (6 dp). Share prices are base units per
//! share scaled by `PRICE_SCALE` (1e12), so the first depositor gets 1 share per base unit.

pub const BPS: u64 = 10_000;
pub const PRICE_SCALE: u128 = 1_000_000_000_000;

/// Profit split per epoch (PLAN §A7): 80% LPs, 10% first-loss reserve, 10% protocol
/// (protocol only on profit above the high-water mark).
pub const RESERVE_CUT_BPS: u64 = 1_000;
pub const PROTOCOL_CUT_BPS: u64 = 1_000;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum MathError {
    Overflow,
    ZeroPrice,
}

pub type MResult<T> = core::result::Result<T, MathError>;

/// Share price for `equity` spread over `shares`. Bootstraps at 1 share per base unit.
pub fn share_price(equity: u64, shares: u128) -> u128 {
    if shares == 0 {
        PRICE_SCALE
    } else {
        (equity as u128) * PRICE_SCALE / shares
    }
}

/// Shares minted for a deposit at `price` (floor: rounding favours the pool).
pub fn shares_for_deposit(amount: u64, price: u128) -> MResult<u128> {
    if price == 0 {
        return Err(MathError::ZeroPrice);
    }
    (amount as u128)
        .checked_mul(PRICE_SCALE)
        .map(|v| v / price)
        .ok_or(MathError::Overflow)
}

/// Collateral paid out for burning `shares` at `price` (floor: rounding favours the pool).
pub fn usdc_for_shares(shares: u128, price: u128) -> MResult<u64> {
    let v = shares.checked_mul(price).ok_or(MathError::Overflow)? / PRICE_SCALE;
    u64::try_from(v).map_err(|_| MathError::Overflow)
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub struct EpochIn {
    /// Vault balance minus pending deposits, claimable withdrawals, reserve and protocol fees.
    /// I.e. LP equity right now, before this epoch's split.
    pub equity_now: u64,
    /// LP equity recorded at the end of the previous epoch (after mints/burns).
    pub last_equity: u64,
    pub reserve: u64,
    pub protocol_fees: u64,
    pub total_shares: u128,
    pub hwm_price: u128,
    pub pending_deposits: u64,
    pub pending_withdraw_shares: u128,
    /// Daily drawdown limit as bps of last_equity; a bigger loss trips the circuit-breaker.
    pub drawdown_bps: u64,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Default)]
pub struct EpochOut {
    /// LP equity after the split and after mints/burns.
    pub equity: u64,
    pub reserve: u64,
    pub protocol_fees: u64,
    pub total_shares: u128,
    pub hwm_price: u128,
    /// Price at which this epoch's queued deposits/withdrawals convert.
    pub price: u128,
    pub minted_shares: u128,
    /// Collateral moved to the claimable bucket for this epoch's withdrawals.
    pub withdrawn: u64,
    /// Signed epoch result for LPs before the split (profit > 0, loss < 0).
    pub pnl: i128,
    pub reserve_cut: u64,
    pub protocol_cut: u64,
    pub reserve_used: u64,
    pub breaker_tripped: bool,
}

/// One epoch: split profit 80/10/10 (protocol only above the high-water mark), cover
/// losses from the reserve first, then convert queued deposits and withdrawals at the
/// resulting share price.
pub fn process_epoch(i: EpochIn) -> MResult<EpochOut> {
    let mut equity = i.equity_now;
    let mut reserve = i.reserve;
    let mut protocol = i.protocol_fees;
    let pnl = i.equity_now as i128 - i.last_equity as i128;
    let mut reserve_cut = 0u64;
    let mut protocol_cut = 0u64;
    let mut reserve_used = 0u64;
    let mut breaker = false;

    if pnl > 0 {
        let profit = pnl as u64;
        reserve_cut = mul_bps(profit, RESERVE_CUT_BPS)?;
        // Profit above the high-water mark only: the part of equity that lifts the share
        // price past its previous best.
        if i.total_shares > 0 {
            let hwm_equity = usdc_for_shares(i.total_shares, i.hwm_price)?;
            let above = i.equity_now.saturating_sub(hwm_equity).min(profit);
            protocol_cut = mul_bps(above, PROTOCOL_CUT_BPS)?;
        }
        equity = equity
            .checked_sub(reserve_cut + protocol_cut)
            .ok_or(MathError::Overflow)?;
        reserve = reserve.checked_add(reserve_cut).ok_or(MathError::Overflow)?;
        protocol = protocol.checked_add(protocol_cut).ok_or(MathError::Overflow)?;
    } else if pnl < 0 {
        let loss = (-pnl) as u64;
        reserve_used = loss.min(reserve);
        reserve -= reserve_used;
        equity = equity.checked_add(reserve_used).ok_or(MathError::Overflow)?;
        let limit = mul_bps(i.last_equity, i.drawdown_bps)?;
        if i.last_equity > 0 && loss > limit {
            breaker = true;
        }
    }

    let price = share_price(equity, i.total_shares);
    if price == 0 {
        return Err(MathError::ZeroPrice);
    }

    // Withdrawals first (at the price), then deposits (at the same price).
    let withdrawn = usdc_for_shares(i.pending_withdraw_shares, price)?;
    let mut shares = i
        .total_shares
        .checked_sub(i.pending_withdraw_shares)
        .ok_or(MathError::Overflow)?;
    equity = equity.checked_sub(withdrawn).ok_or(MathError::Overflow)?;

    let minted = shares_for_deposit(i.pending_deposits, price)?;
    shares = shares.checked_add(minted).ok_or(MathError::Overflow)?;
    equity = equity
        .checked_add(i.pending_deposits)
        .ok_or(MathError::Overflow)?;

    let hwm = if i.total_shares == 0 { price } else { i.hwm_price.max(price) };

    Ok(EpochOut {
        equity,
        reserve,
        protocol_fees: protocol,
        total_shares: shares,
        hwm_price: hwm,
        price,
        minted_shares: minted,
        withdrawn,
        pnl,
        reserve_cut,
        protocol_cut,
        reserve_used,
        breaker_tripped: breaker,
    })
}

pub fn mul_bps(v: u64, bps: u64) -> MResult<u64> {
    let r = (v as u128) * (bps as u128) / (BPS as u128);
    u64::try_from(r).map_err(|_| MathError::Overflow)
}

/// Exposure caps as % of pool (B6 #3). `capital` = LP equity + reserve at the last epoch.
pub fn within_caps(
    payout: u64,
    new_total_liability: u64,
    capital: u64,
    ticket_cap_bps: u64,
    total_cap_bps: u64,
) -> MResult<bool> {
    Ok(payout <= mul_bps(capital, ticket_cap_bps)?
        && new_total_liability <= mul_bps(capital, total_cap_bps)?)
}

/// Fixture key of a pm-AMM market name: the bytes before the first '|'
/// (names are "<espnEventId>|<market>|<label>"). Used to block same-match legs.
pub fn fixture_key(name: &[u8]) -> &[u8] {
    let end = name
        .iter()
        .position(|&b| b == b'|' || b == 0)
        .unwrap_or(name.len());
    &name[..end]
}

/// Leg state seen by `cash_out_acca`: (resolved, winning_side, our side).
#[derive(Debug, PartialEq, Eq)]
pub enum CashOutBlock {
    /// A leg resolved against the ticket: it has lost, nothing to cash out.
    LegLost,
    /// Every leg has won: settle for the full payout instead.
    AllWon,
}

/// A ticket can be cashed out while no leg has lost and at least one is still unresolved.
pub fn cash_out_allowed(legs: &[(bool, u8, u8)]) -> Result<(), CashOutBlock> {
    let mut open = false;
    for &(resolved, winning, side) in legs {
        if resolved {
            if winning != side {
                return Err(CashOutBlock::LegLost);
            }
        } else {
            open = true;
        }
    }
    if open {
        Ok(())
    } else {
        Err(CashOutBlock::AllWon)
    }
}

/// Daily house cash-out budget: what the pool may pay above the stakes it gets back (accas) or in
/// total (single buy-backs), per epoch, as bps of pool capital. Bounds the damage of a leaked
/// quoter key (place a long-odds ticket, cash it out at once) to one day's budget.
pub fn cash_out_within_budget(spent: u64, add: u64, capital: u64, budget_bps: u64) -> MResult<bool> {
    let cap = mul_bps(capital, budget_bps)?;
    Ok(spent.checked_add(add).ok_or(MathError::Overflow)? <= cap)
}

/// Handles: 3–20 characters, lowercase letters, digits and underscores (unique, case-free).
pub fn valid_handle(h: &str) -> bool {
    (3..=20).contains(&h.len()) && h.bytes().all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'_')
}

/// Cash-out value must be positive and strictly below the locked payout.
pub fn cash_out_value_ok(value: u64, payout: u64) -> bool {
    value > 0 && value < payout
}

#[cfg(test)]
mod tests {
    use super::*;

    const U: u64 = 1_000_000; // 1 mUSDC

    fn base() -> EpochIn {
        EpochIn {
            equity_now: 1_000 * U,
            last_equity: 1_000 * U,
            reserve: 0,
            protocol_fees: 0,
            total_shares: (1_000 * U) as u128,
            hwm_price: PRICE_SCALE,
            pending_deposits: 0,
            pending_withdraw_shares: 0,
            drawdown_bps: 2_000,
        }
    }

    #[test]
    fn bootstrap_first_deposit_mints_one_share_per_unit() {
        let out = process_epoch(EpochIn {
            equity_now: 0,
            last_equity: 0,
            total_shares: 0,
            hwm_price: 0,
            pending_deposits: 500 * U,
            ..base()
        })
        .unwrap();
        assert_eq!(out.price, PRICE_SCALE);
        assert_eq!(out.minted_shares, (500 * U) as u128);
        assert_eq!(out.equity, 500 * U);
        assert_eq!(out.hwm_price, PRICE_SCALE);
        assert_eq!(out.pnl, 0);
    }

    #[test]
    fn profit_split_80_10_10_above_hwm() {
        // +100 profit, starting exactly at the HWM.
        let out = process_epoch(EpochIn { equity_now: 1_100 * U, ..base() }).unwrap();
        assert_eq!(out.reserve_cut, 10 * U);
        assert_eq!(out.protocol_cut, 10 * U);
        assert_eq!(out.equity, 1_080 * U); // LPs keep 80
        assert_eq!(out.reserve, 10 * U);
        assert_eq!(out.protocol_fees, 10 * U);
        assert_eq!(out.price, PRICE_SCALE * 108 / 100);
        assert_eq!(out.hwm_price, out.price);
    }

    #[test]
    fn no_protocol_fee_below_high_water_mark() {
        // Price was 1.20 (HWM), dropped to 1.00, and today's +50 profit only recovers to 1.05.
        let out = process_epoch(EpochIn {
            equity_now: 1_050 * U,
            hwm_price: PRICE_SCALE * 12 / 10,
            ..base()
        })
        .unwrap();
        assert_eq!(out.protocol_cut, 0);
        assert_eq!(out.reserve_cut, 5 * U);
        assert_eq!(out.equity, 1_045 * U); // LPs keep 90% while recovering
        assert_eq!(out.hwm_price, PRICE_SCALE * 12 / 10); // HWM unchanged
    }

    #[test]
    fn protocol_fee_only_on_the_part_above_hwm() {
        // HWM 1.05; equity goes 1000 -> 1100 (price 1.10). Above-HWM part = 50.
        let out = process_epoch(EpochIn {
            equity_now: 1_100 * U,
            hwm_price: PRICE_SCALE * 105 / 100,
            ..base()
        })
        .unwrap();
        assert_eq!(out.protocol_cut, 5 * U);
        assert_eq!(out.reserve_cut, 10 * U);
        assert_eq!(out.equity, 1_085 * U);
    }

    #[test]
    fn losses_hit_reserve_first() {
        let out = process_epoch(EpochIn { equity_now: 970 * U, reserve: 50 * U, ..base() }).unwrap();
        assert_eq!(out.reserve_used, 30 * U);
        assert_eq!(out.reserve, 20 * U);
        assert_eq!(out.equity, 1_000 * U); // share price untouched
        assert_eq!(out.price, PRICE_SCALE);
        assert!(!out.breaker_tripped);
    }

    #[test]
    fn losses_beyond_reserve_reduce_share_price() {
        let out = process_epoch(EpochIn { equity_now: 900 * U, reserve: 40 * U, ..base() }).unwrap();
        assert_eq!(out.reserve, 0);
        assert_eq!(out.equity, 940 * U);
        assert_eq!(out.price, PRICE_SCALE * 94 / 100);
    }

    #[test]
    fn circuit_breaker_trips_on_big_drawdown() {
        // 20% limit; lose 25%.
        let out = process_epoch(EpochIn { equity_now: 750 * U, ..base() }).unwrap();
        assert!(out.breaker_tripped);
        let ok = process_epoch(EpochIn { equity_now: 850 * U, ..base() }).unwrap();
        assert!(!ok.breaker_tripped);
    }

    #[test]
    fn deposits_and_withdrawals_convert_at_epoch_price() {
        // Profit +100 -> price 1.08. Withdraw 100 shares, deposit 216.
        let out = process_epoch(EpochIn {
            equity_now: 1_100 * U,
            pending_withdraw_shares: (100 * U) as u128,
            pending_deposits: 216 * U,
            ..base()
        })
        .unwrap();
        assert_eq!(out.price, PRICE_SCALE * 108 / 100);
        assert_eq!(out.withdrawn, 108 * U);
        assert_eq!(out.minted_shares, (200 * U) as u128);
        assert_eq!(out.total_shares, (1_100 * U) as u128);
        assert_eq!(out.equity, (1_080 - 108 + 216) * U);
        // price is unchanged by the conversions
        assert_eq!(share_price(out.equity, out.total_shares), out.price);
    }

    #[test]
    fn late_depositor_cannot_capture_prior_profit() {
        // Alice is in; Bob queues a deposit while the pool is up 100. Bob mints at the
        // post-profit price, so the 100 stays with Alice (minus reserve/protocol).
        let out = process_epoch(EpochIn {
            equity_now: 1_100 * U,
            pending_deposits: 1_080 * U,
            ..base()
        })
        .unwrap();
        let alice = usdc_for_shares((1_000 * U) as u128, out.price).unwrap();
        let bob = usdc_for_shares(out.minted_shares, out.price).unwrap();
        assert_eq!(alice, 1_080 * U);
        assert_eq!(bob, 1_080 * U);
    }

    #[test]
    fn rounding_never_creates_value() {
        let price = PRICE_SCALE * 3 / 7; // awkward price
        let s = shares_for_deposit(1_000_003, price).unwrap();
        assert!(usdc_for_shares(s, price).unwrap() <= 1_000_003);
    }

    #[test]
    fn caps_are_a_percentage_of_pool() {
        // capital 10,000: ticket cap 5% = 500, total cap 50% = 5,000
        assert!(within_caps(500 * U, 4_000 * U, 10_000 * U, 500, 5_000).unwrap());
        assert!(!within_caps(501 * U, 4_000 * U, 10_000 * U, 500, 5_000).unwrap());
        assert!(!within_caps(100 * U, 5_001 * U, 10_000 * U, 500, 5_000).unwrap());
        // caps scale as the pool grows
        assert!(within_caps(1_000 * U, 4_000 * U, 20_000 * U, 500, 5_000).unwrap());
    }

    #[test]
    fn fixture_key_parses_market_names() {
        let mut name = [0u8; 64];
        name[..21].copy_from_slice(b"740921|1X2:H|Chelsea ");
        assert_eq!(fixture_key(&name), b"740921");
        assert_eq!(fixture_key(b"abc"), b"abc");
        assert_eq!(fixture_key(&[0u8; 8]), b"");
    }

    #[test]
    fn cash_out_only_while_alive_and_unfinished() {
        // all open, or some won + some open: allowed
        assert_eq!(cash_out_allowed(&[(false, 0, 1), (false, 0, 2)]), Ok(()));
        assert_eq!(cash_out_allowed(&[(true, 1, 1), (false, 0, 2)]), Ok(()));
        // any leg lost: refused, even if others are still open
        assert_eq!(cash_out_allowed(&[(true, 2, 1), (false, 0, 1)]), Err(CashOutBlock::LegLost));
        assert_eq!(cash_out_allowed(&[(false, 0, 1), (true, 1, 2)]), Err(CashOutBlock::LegLost));
        // every leg won: settle instead
        assert_eq!(cash_out_allowed(&[(true, 1, 1), (true, 2, 2)]), Err(CashOutBlock::AllWon));
        // value bounds
        assert!(cash_out_value_ok(1, 2));
        assert!(!cash_out_value_ok(0, 2));
        assert!(!cash_out_value_ok(2, 2));
        assert!(!cash_out_value_ok(3, 2));
    }

    #[test]
    fn cash_out_budget() {
        // 10% of 6,000 = 600
        assert_eq!(cash_out_within_budget(500 * U, 100 * U, 6_000 * U, 1_000), Ok(true));
        assert_eq!(cash_out_within_budget(500 * U, 101 * U, 6_000 * U, 1_000), Ok(false));
        assert_eq!(cash_out_within_budget(0, 0, 0, 1_000), Ok(true));
    }

    #[test]
    fn handles() {
        assert!(valid_handle("kieran_14"));
        assert!(valid_handle("abc"));
        assert!(!valid_handle("ab"));
        assert!(!valid_handle("Kieran"));
        assert!(!valid_handle("a b c"));
        assert!(!valid_handle("abcdefghijklmnopqrstu"));
        assert!(!valid_handle("émile"));
    }
}
