# Accana — the house is open

**A decentralised sportsbook on Solana.** In-play markets that suspend on every goal, locked-odds accas and cash out, Polymarket's depth for standard bets, results proven on-chain with TxODDS, and a community pool that *is* the bookmaker: anyone can own a share of the house.

**Live:** https://accana.vercel.app · Solana **devnet**, test money only · program [`Arwp3QkifhH8XTBU4HdJ8rgQnSuytncbzZAL15RPRo1R`](https://solscan.io/account/Arwp3QkifhH8XTBU4HdJ8rgQnSuytncbzZAL15RPRo1R?cluster=devnet)

## Try it in two minutes
1. Open the site (phone or laptop). You get a guest wallet with 1,000 test mUSDC; the house pays every network fee. Or connect **Solflare** / Phantom / Backpack and pick a handle (18+, stored on-chain).
2. Tap a price on any Premier League match → set a stake → **Place bet**. The slip shows where the price comes from: **Accana** (our market) or **Polymarket depth** (Polymarket's live order book, for your exact stake).
3. Add picks from two or three matches: Double / Treble / Full cover (Trixie, Yankee…) appear with returns, as in a betting shop. Odds lock when you place.
4. During a live EPL match: back **"Goal in the next 10 minutes"**. When a goal goes in, the window **suspends on-chain** within seconds and the next one opens.
5. **My bets** → **Cash out** (about 90% of stake straight after placing, live value in play) or **Share** the bet: the link unfurls as a card and as a **Blink** anyone can back from their wallet.
6. **Own the house** → deposit for pool shares; see the share price, the first-loss reserve and the **Lay-off desk** (the bets the house would lay off on Polymarket).

## What's new on Solana
| | |
|---|---|
| **The pool is the bookmaker** | LPs own the house: daily epoch at a fair share price (markets not yet started valued at cost, open stakes unearned), 80/10/10 split above a high-water mark, losses hit a first-loss reserve first, drawdown circuit-breaker. Caps per ticket and a daily cash-out budget on-chain; per-match exposure limits in the quoter. |
| **In-play that's safe to offer** | 10-minute goal windows on PREDICT's pm-AMM; a goal **suspends** the window on-chain (100% liquidity withdrawn) and a fresh one opens at the new fair price; relay bets wait 5 s and are re-checked against the score. Measured over real goals: suspension is worth a **7,650 mUSDC swing** for the pool over 25 goals ([report](docs/evidence/suspension-pnl.md)). |
| **Accas, cash out, postponements, like a real bookie** | Locked-odds accumulators (quoter co-signed, per-leg margin, same-match legs blocked on-chain), full cover, cash out (quoter-priced, ≤ fair value, daily on-chain budget), void legs for postponed matches (bookmaker 48 h rule). |
| **Polymarket depth, Accana markets** | A liquidity router prices every single for its stake against our pm-AMM market **and** Polymarket's live order book (the book Jupiter Predict fills), offers the better one with a source tag, and books Polymarket-priced singles as locked-odds tickets; a paper hedger shows the lay-offs. Example: Spurs to win, 25 stake: Accana 2.19 vs Polymarket **4.08** ($24k of depth). |
| **Provable settlement** | Full-time results proven on Solana with **TxODDS** score proofs (`validate_stat_v4`, full-time record) and recorded on-chain; the match page shows **Verified by TxODDS** ([evidence](docs/evidence/txodds-verified.md)). |
| **Distribution** | Share cards + **Solana Actions/Blinks** for every bet; Solflare-first wallet connect; walletless guest mode with gas sponsorship. |

## How it fits together
- `programs/accana`: Anchor program: pool (shares, epochs, reserve, caps), market authority over PREDICT pm-AMM markets (whitelisted CPIs), accas, cash out, voids, on-chain profiles.
- `web/`: Next.js on Vercel: the app, a gas-sponsoring relay (server-built txs, HMAC-bound; wallets only sign), the live loop (Vercel cron every minute: ESPN scores + Polymarket prices → open / suspend / reprice / resolve / settle / epoch), the liquidity router, hedger, Blinks.
- Settlement data: ESPN (scores), TxODDS (proofs), Polymarket (fair prices + depth).
- Architecture diagram: [docs/architecture.png](docs/architecture.png). Plan: [docs/PLAN.md](docs/PLAN.md). Operations: [docs/RUNBOOK.md](docs/RUNBOOK.md).

## Evidence
- End-to-end on a devnet-forked validator with the real pm-AMM bytecode, every bet type and guard: [log](docs/evidence/e2e-local-fork-cashout.log). Unit tests: 70 TypeScript (vitest) + 15 Rust.
- Live weekend (5–6 Dec): synthetic bettors through the production relay, verified against ESPN and the chain: [ledger](docs/evidence/weekend/), `verify.md` after each matchday.
- Security and QA review with fixes: [report](docs/evidence/qa-security-review-2026-12-04.md).
- Progress log, newest first: [docs/PROGRESS.md](docs/PROGRESS.md).

## Honest limits
Devnet and test money (real-money routing via Jupiter Predict is built for, not enabled). The score feed (ESPN) lags the stadium by 40–100 s: suspension removes the risk for everyone at feed speed, but a trader faster than our feed can still snipe a window in that gap (bounded by the window's seed; production uses an official low-latency feed). Hot keys (operator, quoter) live on the server; the admin key doesn't, and the [runbook](docs/RUNBOOK.md) covers rotation and the kill switch.

## Run it
```bash
cd web && pnpm install
npx vitest run                     # unit tests
(cd ../programs/accana && cargo test --lib)
../ops/local-validator.sh & npx tsx scripts/e2e.ts   # e2e on a devnet fork
pnpm dev                           # needs ~/.config/matchday keys (devnet)
```

*Unofficial demo. Not affiliated with or endorsed by the Premier League, UEFA or any club. Logos are trademarks of their owners.*
