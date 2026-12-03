# Build progress

> **Founder attention needed:** none yet.

_Updated by the build loop every iteration. Newest entries at the top of each section._

## Status
| Tier | Target | Status |
|---|---|---|
| 1: Core | Fri 4 Dec night | not started |
| 2: Proof | Sun 6 Dec night | not started |
| 3: Reach | Mon 7 Dec night | not started |

## Task queue (Tier 1)
- [ ] Scaffold: Next.js app (Vercel-ready) + API routes + Anchor workspace from `reference/acca-vault-program`
- [ ] Program: community pool (shares, 06:00 CET epoch, 80/10/10, high-water mark, reserve, caps, circuit-breaker) + tests
- [ ] Program: PDA as pm-AMM market authority/LP; suspend (100% withdraw) + reopen; keep acca guards; per-leg margin quotes
- [ ] Live loop: ESPN + Polymarket ingest, fair prices, market manager (pre-match thin markets + rolling in-play windows), suspension + bet delay, Redis lock; cron every minute
- [ ] Auto-create Saturday 5 Dec EPL markets on devnet, funded by the pool
- [ ] App: matchday screen with official club + competition logos; **match-result singles (H/D/A, O/U 2.5)**; in-play bet; acca builder; pool deposit/withdraw; my bets; burner wallets + gas sponsor; logo disclaimer footer
- [ ] Settlement from ESPN results; epoch job
- [ ] Deploy to Vercel; browser smoke test; Tier 1 review + QA → escalate

## Log
_(empty)_

## Open risks
- Devnet SOL balance (check each iteration; escalate below 2 SOL total)
- Vercel: Pro team `kg-d9fb`, token in `~/.config/matchday/rpc.env` (`VERCEL_TOKEN`, `VERCEL_SCOPE`); 2FA on. Neon/Upstash Marketplace installs may need a browser click (escalate if so)
