# Build progress

> **Founder attention needed (non-blocking):**
> 1. **Devnet SOL:** ~7.0 SOL across our wallets (deployer 4.1, authority PDA ~1.3, sponsor 0.6, operator 0.3, others ~1.4). Each pm-AMM market costs ~0.03 SOL of unrecoverable rent; Saturday + Sunday need ~3 SOL. Please faucet `NTvfYauFNC5eprcTT2jQbKoeFctqk6Hofs1Ewm9KqSR` (faucet.solana.com) when you can, so the judging week (9–15 Dec) is covered.
> 2. **Vercel ↔ GitHub:** the project deploys from the CLI. Connecting the repo for auto-deploys needs the Vercel GitHub app installed on `goodack/prediction-solana` (browser click). Optional.

_Updated by the build loop every iteration. Newest entries at the top of each section._

**Live app:** https://accana.vercel.app (Vercel Pro `kg-d9fb/accana`, cron every minute runs the live loop)
**Program (devnet):** `Arwp3QkifhH8XTBU4HdJ8rgQnSuytncbzZAL15RPRo1R` (new; `acca_vault` untouched)

## Status
| Tier | Target | Status |
|---|---|---|
| 1: Core | Fri 4 Dec night | **in progress**: program, pool, live loop, relay, UI deployed; singles + in-play verified on devnet through the UI; acca verified on-chain (e2e), UI acca test pending a second fixture with markets (Sat markets open Fri 07:30 CET) |
| 2: Proof | Sun 6 Dec night | not started (replay mode already works: see below) |
| 3: Reach | Mon 7 Dec night | not started |

## Task queue (Tier 1)
- [x] Scaffold: Next.js 16 app (`web/`, Vercel) + API routes + Anchor workspace (`programs/accana`)
- [x] Program: community pool (queued deposits/withdrawals, epoch, 80/10/10 above HWM, reserve-first losses, drawdown breaker, caps as % of pool) + 12 Rust unit tests
- [x] Program: authority PDA as pm-AMM market authority/LP via whitelisted `market_cpi`; suspend (100% withdraw) + reopen + reprice; acca guards (quoter co-sign, expiry, only our markets, no same-match legs on-chain, caps, full collateral); idempotent `close_market`
- [x] Live loop: ESPN (per-day scoreboard) + Polymarket fair prices; pure planner (pre-match open/close, rolling 10' goal windows, suspend on goal / window end / HT / FT, cool-down reopen, resolution, wind-down) + executor; acca / LP / epoch cranks; Vercel cron each minute (55 s loop, 3 s ticks)
- [x] Relay: stateless HMAC build/send, sponsor pays fees + rent (burners hold 0 SOL), quoter co-signs accas, **5 s in-play bet delay with market + score re-check**
- [x] App: matchday rail with official crests + PL/UCL logos, match centre (scoreboard, minute track, goal window live/suspended/reopened), bet slip (singles + acca builder), my bets (collect winnings), Own the house (deposit/withdraw/collect), burner wallet funded from the faucet, one-line footer disclaimer
- [x] Deploy to Vercel; browser smoke test at 390 + 1440 (singles + in-play placed on devnet)
- [ ] **Next:** watch the replay through goal suspension + settlement on production; screenshots of suspended state → `docs/evidence/`
- [ ] Auto-created Saturday 5 Dec EPL markets (planner opens them 30 h before kick-off: from Fri 07:30 CET) → verify, then UI acca smoke test (2 fixtures) + LP deposit smoke test
- [ ] Vercel region → fra1 (EU testers); motion-design pass; design-review + qa pass at both widths
- [ ] Repricer after bets (keep thin markets near fair) — risk item, see below
- [ ] Tier 1 code review + QA on the preview → escalate

## Log
### Fri 4 Dec 00:50 CET: first full vertical slice live
- **Program** `accana` deployed to devnet (`Arwp3…Ro1R`), upgraded once (idempotent close). Pool bootstrapped: 5,764.8 mUSDC LP equity (protocol as first LP) + 300 first-loss reserve, epoch #0 done ([bootstrap log](evidence/devnet-pool-bootstrap.log)).
- **E2E on a devnet-forked validator with the real pm-AMM bytecode: PASSED** ([log](evidence/e2e-local-fork.log)): burner singles with 0 SOL; acca with 6 rejected attacks (same-match legs, expired quote, wrong quoter, ticket cap, 1 leg, foreign market) then placed + won 33.70; in-play window bet → goal → suspend (swaps revert) → reopen + reprice to 18.02%; resolution, pool wind-down, epoch with loss absorbed by the reserve (share price held at 1.000), LP withdrawal, vault == equity + reserve + protocol + pending + claimable.
- **Unit tests:** 12 Rust (pool maths) + 16 vitest (acca pricing/quotes/caps; planner incl. a full replayed match: 3 goals → 3 suspensions → reopen, no overlapping windows, every window resolved correctly) ([summary](evidence/unit-tests.txt)).
- **Gates:** `tsc` clean, `eslint` clean (set-state-in-effect rule off: polling/localStorage sync), `next build` clean.
- **Smoke test (Playwright, real devnet):** desktop 1440 + phone 390 each placed a match-result single and an in-play goal-window single (through the 5 s bet delay) via the UI.
- **Replay running on production:** Newcastle 2–1 Man United (2 Dec) at 3× as `R401879217@1796341638x3`; the Vercel cron closed pre-match markets at kick-off and is rolling goal windows.

## Decisions (autonomous, within PLAN)
- New program id instead of upgrading `acca_vault` (hard limit: don't touch its authority).
- The chain is the database: market names `"<fixtureId>|<kind>|<label>"`, windows carry `<start>-<end>@<score at open>`, replays carry their schedule in the fixture id. No Postgres/Redis needed for Tier 1 (no Marketplace clicks).
- Tier 1 match-result + O/U markets are pre-match only (closed at kick-off, settled at FT); in-play = goal windows. In-play match odds can reuse the same suspend/reopen machinery later.
- Epoch runs at/after 06:00 CET only when every market and acca has settled (as PLAN §A7). With markets opening 30 h ahead, epochs land on quieter days; LP deposits show "queued" until then.
- Bet delay enforced by the relay (burners have no SOL, so they can't bypass it).
- `cacheComponents` off (live polling app).

## Open risks
- **Thin markets:** pm-AMM seeds (pre-match 120, windows 100 mUSDC) move a lot on 5–25 mUSDC bets. Max single stake 25. A repricer pulling prices back to fair is the fix (pool trades via `market_cpi`).
- Devnet SOL (see top). Faucet per-IP limits for mUSDC (5/day): testers' browsers claim their own; house fallback drip of 100 from the sponsor.
- ESPN date-range queries now 400 → per-day polling (handled). Feed latency still applies (bet delay + suspension mitigate).
- Vercel region is sfo1 by default; moving to fra1 for EU latency.
- Local disk on the build Mac is nearly full (5 GB free): avoid long local validator runs.
