# QA + security architecture review (Fri 4 Dec 2026, afternoon)

Three independent read-only reviewers (on-chain program; server + architecture; hands-on QA of production at 390 / 1440 / 320 px), then fixes by the build loop. Earlier the same day a focused review of the new cash-out instructions led to the hardening in `3d3483b`.

**Verdict:** no Critical findings. No path for a bettor, LP or outsider to take another user's money, cash out a lost/settled bet, or replay a cash-out. Relay signing (HMAC over message + meta, sponsor/quoter only co-sign server-built txs) holds. No secrets in git history. The serious risks were (a) settlement correctness when the feed blips, (b) the blast radius of hot keys on Vercel, (c) economic leaks on replays and in play, (d) sponsor SOL / capital griefing.

## Fixed today

| # | Finding | Severity | Fix | Where |
|---|---|---|---|---|
| S-H1 | A short ESPN outage would resolve every market on an on-demand fixture (`nba:…`, `nhl:…`) as NO ("orphan"), losing accas | High | orphan rule recognises `<league>:<id>` fixtures; a real fixture is never resolved for a missing feed; test added | `live/plan.ts`, `plan.test.ts` |
| S-M3 | Abandoned/cancelled matches mapped to full time → settled on a partial score | Medium | mapped to `postponed` (stay unresolved; manual void) | `feeds/espn.ts` |
| C-H1 | A leaked quoter key could drain the pool in minutes: place a long-odds acca, cash it out at once, repeat | High | on-chain: before any leg kicks off a cash-out can't exceed the stake; **per-epoch house cash-out budget** = 10% of pool capital (acca value above stake + single buy-backs); new Pool fields, pool migrated on devnet | `lib.rs`, `math.rs` (+1 Rust test), e2e guard |
| C-M1 | The epoch could run while an open acca already had a decided leg, or a settled market wasn't wound down → LPs enter/exit at a stale price | Medium | the loop's epoch gate waits for both | `live/tick.ts` |
| C-M2 | `market_cpi` accepted a closed cost-basis record (double booking) | Medium | rejected on-chain | `lib.rs` |
| S-H2 | Replays re-run matches with public results: accas and cash outs on them are near-free money | High (economic) | replay legs refused in accas; no cash out on replays (singles still allowed, bounded by seeds) | `relay.ts`, `server/cashout.ts` |
| S-H3 | Sponsor SOL griefing (rent per build, no rate limit, 1-unit LP deposits) | High (availability) | per-wallet build rate limit (20/min/instance), min LP deposit 1 mUSDC, **sponsor low-SOL alert** in the loop log | `relay.ts`, `tx/build`, `tick.ts` |
| S-M1 | `/api/markets/open`: limits counted after the work; parallel bursts; capital ring-fence low | Medium | count first, one opening at a time per instance, free-capital floor 600 → 1,500 mUSDC | `markets/open/route.ts` |
| S-L1 | 500s echoed internal error text | Low | generic messages | `server/http.ts` |
| S-L3 | Goal-window bet built after the feed already showed a goal | Low | refused at build time | `relay.ts` |
| S-L4 | No anti-framing headers (burner key in localStorage) | Low | `X-Frame-Options: DENY`, `frame-ancestors 'none'`, nosniff, referrer + permissions policy (verified live) | `next.config.ts` |
| Q-H1 | A refused bet wiped the slip | High (UX) | picks behind a failed bet stay on the slip | `bet-slip.tsx` |
| Q-H2 | Single stake limit (1–25) only shown after submit | High (UX) | inline hint + button disabled "Singles: 1 to 25 mUSDC" (re-tested live) | `bet-slip.tsx` |
| Q-H3 | A cashed-out single vanished from My bets | High (UX) | remembered per wallet and shown under Settled as "Cashed out X" | `my-bets.tsx` |
| Q-M7 | Double-click skipped the cash-out confirm | Medium | confirm ignores a second press within 450 ms | `my-bets.tsx` |
| Q-M6 | 320 px: balance pill clipped | Medium | "mUSDC" label hidden under 360 px | `app-shell.tsx` |

Verification: 14 Rust + 53 vitest; tsc/eslint/next build clean; e2e on a devnet fork PASSED with the new guards ([log](e2e-local-fork-cashout.log)); devnet program upgraded and pool migrated (epoch 2, equity 6,064.81 decodes); production redeployed; headers and generic errors checked live.

## Open (needs a founder call or more time)

**Product / economics**
- **Cash-out generosity** (QA M2): a double cashed out straight after placing returns ~75–84% of stake (pricing margins 3%/leg pre-match on top of the 5%/leg acca margin, and min(spot, opening price)). Sportsbooks are usually ~90%+. Lowering the cash-out margin is a one-line change.
- **Thin markets** (QA M1): 2 mUSDC bets move a 3.98 draw to 3.66; returns shown for a 2 stake at 3.98 were 7.65 (price impact). Bigger seeds = more pool capital at risk; the repricer pulls back to fair.
- **Replays** (S-H2, partly fixed): singles on replays are still bets on public results (bounded by 120 mUSDC seeds per market). Options: seed replays thinly, or show them as demo-only with no pool P&L.
- **Acca void path** (C-L, S-M3): postponed fixtures leave acca stakes and the epoch blocked; there's no on-chain refund. A manual operator void needs a program instruction (Tier 2 candidate).

**Security / ops (before judging week)**
- **Hot keys on Vercel** (architecture): operator can resolve markets either way (drains free capital, not acca collateral); quoter is now bounded by the daily cash-out budget; the relay secret is as sensitive as the quoter. Write a key-rotation runbook (`set_config` by the admin key, which isn't on Vercel); the operator has `kill_switch`.
- **In-play sniping** (C-H2 / S-M2, known): anyone can call pm-AMM `swap` directly on in-play windows (no delay); the score feed lags TV 20–46 s. Bounded by 100 mUSDC window seeds and the 50 mUSDC in-play cash-out cap; Tier 2 measures it.
- **Cron overlap** (S-M5): no distributed lock; reprice/top-up could double up when a tick overruns. Settlement is idempotent. Needs a shared lock (Vercel KV / Upstash = a Marketplace click).
- **One RPC key** shared by the loop and public `/api/me` (S-M4): split keys + firewall rate rules.
- **Rate limits are per instance** (in memory): a shared store would make them real.
- **Acca accounts are never closed** (sponsor rent not recovered): add a close-on-settle later.
- **Upgrade authority** = deployer key on this Mac (single key can replace the program).

**UX (QA, lower)**
- Search ranking for "nba" / "over" (league and market entries should outrank team matches).
- No pre-game stats/pitch for EPL before line-ups (NBA has "Season form").
- Wallet menu doesn't close on Esc/outside tap; receipt toast covers chips on phone.
- Full cover shows as N separate accas in My bets (no grouping); slip empties on reload; small touch targets (× 28 px, slip Close 36 px).
- Nits: disabled Flare button looks brown; duplicate "46'–56'" chip on a replay; desktop default match is an NBA game.

QA evidence: `.context/qa/` (scripts q1–q8, `findings.md`, screenshots), not committed.
