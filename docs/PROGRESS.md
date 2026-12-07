# Build progress

> **Founder attention needed (non-blocking):**
> 1. **Devnet SOL:** ~6.4 SOL across our wallets (deployer ~1.6, authority PDA ~1.6, sponsor ~1.6, operator 0.24, test wallets ~1.4). Each pm-AMM market costs ~0.018 SOL of unrecoverable rent; the weekend needs ~2.5 SOL, the evening replays ~0.5 SOL/day. Please faucet `NTvfYauFNC5eprcTT2jQbKoeFctqk6Hofs1Ewm9KqSR` (faucet.solana.com) when you can, so the judging week (9–15 Dec) is covered.
> 2. **Vercel ↔ GitHub:** the project deploys from the CLI. Connecting the repo for auto-deploys needs the Vercel GitHub app installed on `goodack/prediction-solana` (browser click). Optional.

_Updated by the build loop every iteration. Newest entries at the top of each section._

**Live app:** https://accana.vercel.app (Vercel Pro `kg-d9fb/accana`, cron every minute runs the live loop)
**Program (devnet):** `Arwp3QkifhH8XTBU4HdJ8rgQnSuytncbzZAL15RPRo1R` (new; `acca_vault` untouched)

## Status
| Tier | Target | Status |
|---|---|---|
| 1: Core | Fri 4 Dec night | **in progress (feature-complete)**: all three bet types + pool deposit work end to end through the deployed UI at both widths; remaining: settlement check, first epoch, real Saturday markets, review + QA |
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
- [x] Replay through goal suspension + settlement on production; suspended-state screenshots
- [x] UI acca smoke test (2 fixtures) + LP deposit smoke test (on replays)
- [x] Vercel region → fra1; motion-design pass; repricer
- [x] Acca settled WON on-chain; replay markets wound down
- [x] Independent code review → fixes (see log); e2e re-run; devnet upgraded
- [x] Scheduled replay pairs (19:00 / 21:00 CET) for days without football
- [ ] **Next:** Fri 06:00–08:00 CET first daily epoch (tonight's P&L via reserve, queued test deposit converts, LP auto-settle) → verify
- [ ] Fri 19:00 CET first scheduled replay pair → re-run UI smoke (single, in-play, acca) on it at both widths
- [x] Real EPL markets open (48 h horizon) with Polymarket prices; design review done
- [ ] On-demand budget/SOL watch (each opened fixture ≈ 0.05 SOL + 120–360 mUSDC seeds)
- [ ] QA pass on production at both widths (full-cover placement, on-demand open, NBA settlement tonight) → escalate Tier 1

## Log
### Mon 7 Dec ~14:15–14:45 CET: always something to bet in play (founder request)
- A visitor who lands with nothing live to bet on is taken to a replay automatically: the app starts (or joins) a Premier League replay at 3× ("Nothing's live right now") with a goal window from the first minute. Once per browser session, only from the default landing; one replay per sport is shared by everyone; per-sport daily cap 12 (`REPLAY_DAILY_CAP`).
- `/api/replay/start` now covers football (EPL/UCL) as well as NFL/NBA/NHL; "already running" means actually in progress (was: any unresolved market, which could hand out a finished replay). Launcher: Football · NFL · NBA · NHL (● = one is on, tap to join).
- Fix: a goal window opened seconds before kick-off was closed at once (the pre-match phase counted as "window over").
- `scripts/smoke-autoreplay.ts` (fakes "nothing live" on the first state load) passes at 1440 and 390.
### Mon 7 Dec ~13:45–15:30 CET: Monday plan (proof, QA, video, testers)
- **Overnight results:** 53 in-play markets across SNF (Texans @ Steelers), 6 NBA games and an NFL replay; all settled, all 9 real games checked against ESPN finals. 5 team-wallet in-play bets verified + winnings collected (`weekend.ts verify`, now replay-aware); the Cardinals bet at ~7.3 from 17–28 down won (39–38).
- **Suspension log** at `/proof` (+ `/api/proof`): every in-play suspension matched to the ESPN play that caused it (ESPN wall clock) and the house's on-chain `WithdrawLiquidity` (block time). First read: live median 44 s play→chain (almost all ESPN feed delay), replays median 3 s (our loop + Solana), **0 bets landed between a play and its suspension** (100 in-play bets, 168 markets).
- **In-play fixes:** a segment's liquidity is withdrawn as soon as it expires (was left until the next event); bet-delay price check now refuses only when the odds shortened > 3 pts (bookmaker price-change rule; a 3× replay moved too fast for a symmetric check).
- **QA (both widths, production):** new `scripts/smoke-us.ts` (start a replay from the launcher, bet in play through the delay, My bets, Live tab) passes; `smoke.ts` + `smoke-acca.ts` pass. Fixed: replay line score showed the rest of the quarter (spoiler); Live tab cards now show live To win odds; LP deposit default fits the balance; replay lead-in 5 s.
- **Faucet outage found:** the public pm-AMM faucet hit its daily cap and the house fallback treasury (sponsor) had 0 mUSDC, so new visitors got nothing. Moved 6,150 test mUSDC from our synth team wallets to the sponsor (~60 visitors at 100 each).
- **Tester brief:** `docs/TESTERS.md` (copy-paste message + tonight's schedule). Opened betting on NHL Avalanche @ Islanders (19:00 CET) so European testers get live odds suspended on every goal.
- **Devnet SOL:** ~1.4 SOL of rent per busy night; the RPC airdrop is closed (410), top-ups need faucet.solana.com in a browser.
- **Demo video:** `docs/evidence/video/inplay-demo.mp4` (57 s, captioned, silent): NHL replay → in-play bet through the 5 s delay → goal suspends the market on-chain → reopens at the new price → suspension log (that goal: 3 s). Re-record with `scripts/demo-video.ts [base] [out] nfl|nba|nhl`.
- Replays now pick close, high-scoring games (the first NFL pick, Texans @ Steelers 13–10, went 6+ minutes without a score).
- **Not built: NFL "score on this drive?"** (the stretch). ~22 drives per game ≈ 0.4 SOL of rent per game with devnet SOL already the constraint, and its settlement is the riskiest piece a day before the deadline.
### Sun 6 Dec ~23:30–00:10 CET: in-play betting on US sports (founder request)
- **In-play "To win"** for NFL and NBA (automatic, max 6 live games) and any US game with markets (NHL, college via Open betting). pm-AMM segments `LW:<minute>` (YES = home wins, label `<h>-<a>@<period>`); suspend on-chain on every score (NFL, college football, NHL) or at period ends (basketball), reprice on drift > 3.5 pts, reopen after a 30 s cool-down; no odds outside 4–96%; NFL tie settles NO (away). Logic in `web/src/lib/live/inplay.ts` (+10 tests).
- **Live price:** Polymarket's in-play moneyline mid (spread ≤ 6¢), else ESPN's per-play win probability (scoreboard, NFL/NBA), else a score/clock model. Bet delay re-checks the score (or the price, for basketball).
- **US replays at any hour:** `POST /api/replay/start {league}` (public; one per league, 16/day) rebuilds a recent close game from ESPN play-by-play and runs it at 3–4× with live odds from the recorded win probability; "Bet in play any time" launcher in the rail and Live tab. Dry-run tool: `scripts/sim-us-replay.ts`.
- **Verified on production:** markets opened on live Eagles@Cardinals, Bills@Patriots, Bucks@Jazz; field goals suspended and reopened segments; Jazz repriced 53.5% → 43.5% from Polymarket; NFL replay (Commanders@Titans) suspended on a TD and a FG and reopened; 5 in-play bets through the relay with the 5 s delay (`docs/evidence/weekend/ledger.json`, team wallet `inplay`).
- Moved 3 devnet SOL deployer → authority PDA (now ~4.6 SOL, ~250 markets of rent). A US game uses ~5–15 markets.
- Fix: league-prefixed fixture ids were treated as orphans by the planner.
### Fri 4 Dec ~08:00 CET: 2D pitch + match stats (founder request), design review
- Match centre now has a **chalk-on-night 2D pitch**: both XIs in their real formations from ESPN (formation string + role depth/flank, tested on 4-2-3-1, 3-4-2-1, 4-4-2, 4-3-3), horizontal on desktop, vertical on phone; **shot map** (located shots; goals as Flare balls); substitutes; **match stats** for every sport (possession, shots, corners…; NHL/NBA team stats; "Season form" before the start). No player movement (founder preference). Replays reveal shots only up to the replayed minute and stats at full time.
- Design review ([report](evidence/design-review-pitch-2026-12-04.md)): 3 findings fixed incl. odds buttons that were invisible on panels.
- Also today: lossy type-ahead search (results from the first letter, typo-tolerant); in-play windows limited to booked fixtures.

### Fri 4 Dec ~06:30 CET: synthetic weekend bets placed (founder request)
- `scripts/weekend.ts`: 6 real devnet wallets with personas place bets through the **production relay** (same path as a browser); a ledger records stake, shares/locked odds and expected payout; `verify` recomputes every result from ESPN final scores, checks on-chain resolution and acca status, and collects winning singles to confirm the money arrives.
- **Saturday 5 Dec placed: 26/26 OK** ([ledger](evidence/weekend/ledger.json)): 9 singles (favourites, draws, unders, over), 4-fold + double accas, a full Yankee (11 accas at 1 each), multi-sport (opened Islanders v Sharks on demand: moneyline + Over 6.5 + a cross-sport double with Liverpool), and an LP deposit of 50.
- Next: Sunday set (`place --day 2026-12-06`, after its markets open Fri 15:00–17:30 CET); `inplay` during Saturday's matches (goal-window bets through the bet delay); `verify` Saturday night and Sunday night → `evidence/weekend/verify.md`.

### Fri 4 Dec ~05:40 CET: all major sports, live scores, search, full cover (founder request) + design review
- **Scope (founder decision, logged in PLAN):** 13 competitions with official logos: EPL, UCL, UEL, LaLiga, Serie A, Bundesliga, Ligue 1, MLS, NFL, NBA, NHL, NCAAF, NCAAB. Live scores + line scores for all (ESPN).
- **Markets:** football = match result + O/U 2.5 (+ in-play goal windows on flagship leagues); other sports = moneyline + total (Polymarket line closest to 50/50). EPL/UCL open automatically 48 h ahead; any other fixture opens **on demand** ("Open betting", house-budgeted: 24 fixtures/day, free-capital check, rate limit). Verified in production: Hawks v 76ers opened at 49.5/50.5 and total 226.5 from Polymarket.
- **Live scores** tab (in play / starting soon / results across sports, each linked to its markets), **search** (teams, leagues, market words like "over", "draw", "goal window"), league chips with a default **Top** view (bettable now).
- **Full cover** on the slip ("still win if a leg loses"): Doubles, Trebles, Trixie, Patent, Yankee, Lucky 15, Canadian, Lucky 31, with per-bet stake, bet count and returns; each combination is its own on-chain acca (singles inside Patent/Lucky go to the AMM).
- **Design review** ([report](evidence/design-review-2026-12-04.md)): 7 findings fixed (phone home 15,671 → 1,860 px via Top view; default match is bettable; 44 px touch targets; nav label; h1; caption sizes; display weight 800). Design B− → B+, AI slop A−.
- Tests: 33 vitest (+ multi-sport planner, full-cover counts); tsc/eslint/build clean.

### Fri 4 Dec ~04:15 CET: shop-style bet slip (founder feedback)
- Founder: "Always provide the acca winnings as a betting shop would." The slip no longer has Singles/Acca tabs: singles are listed first, then **Multiples**, which appears automatically once there are picks from 2+ matches (Double, Treble, 4-fold, 5-fold) with the odds, a default 5 mUSDC stake and **potential returns always shown**; odds are indicative until the house quote locks them (30 s, auto-refreshed). Total stake + accumulator returns + one "Place bets" button stay pinned at the bottom (phone sheet too); the phone slip bar shows e.g. "4-fold at 106.85". Singles stakes start empty when there are several picks, as on a shop slip.
- Smoke test (localhost against devnet, both widths): Double on two real Saturday fixtures placed at locked 4.11 (5 → 20.55) + LP deposit. Screens: [desktop](evidence/desktop-slip-multiples.png), [phone](evidence/phone-slip-multiples.png).

### Fri 4 Dec ~03:45 CET: founder feedback → accas can be set in advance
- Founder: "Shouldn't I be able to set the acca in advance?" Yes. Replaced the 08:00-on-matchday rule: **markets open 48 h before kick-off** (a weekend acca can be built on Friday evening). All 7 Saturday fixtures are live now with Polymarket prices.
- To keep the daily epoch possible with markets open, the program now tracks each market's **cost basis** and the epoch (operator-cranked, 06:00–08:00 CET, only when nothing is in play or awaiting a result) values **not-yet-started markets at cost** and **open acca stakes as unearned**. No information exists before kick-off, so nobody can join ahead of a known win. E2E proves it: an epoch with 4 open markets + an open acca moved the share price only by the 0.30 creator fees.
- Founder: "How is liquidity achieved this far in advance?" The pool seeds every market. New markets open thin (40 mUSDC) and are **topped up to 120 in the last 6 h**; the repricer keeps them on the Polymarket price; acca odds come from the fair price and are backed by the pool vault, not by market depth. Saturday's markets were opened before this change at 120 each (3,360 mUSDC deployed); evening replays are skipped if free capital drops under 1,500.

### Fri 4 Dec 02:20 CET: independent review → 10 findings, 8 fixed; scheduled replays
- **Acca settled WON on-chain** (both replay home wins) and every replay market wound down: pool back to 0 open markets / 0 open accas. Tonight's house P&L ≈ −56 mUSDC (two winning test accas + seed decay); the reserve absorbs it at the first daily epoch (06:00–08:00 CET).
- **Independent code review** (separate agent, read-only) found 10 issues. Fixed: (1) pre-match markets now **end on-chain at kick-off**, so nobody can trade them in play even directly on the pm-AMM; (2) matchday markets open at **08:00 CET on the day** (after the epoch) so the daily epoch can actually run on matchdays; (3) `market_cpi` now enforces **vault ≥ open acca payouts + queued deposits + claimable + fees** after seeding/trading; (4) acca odds priced off the **fair opening price** (shorter of fair/spot), pushed legs refused; (6) epoch can't lock after a big loss (reserve applied inside the maths); (7) `market_cpi` only targets **our markets** and only touches **our / market / DAO token accounts**; (9) no goal windows in first-half added time; (10) relay secret + cron auth fail closed. Partly/not fixed (documented risks): (5) postponed fixtures need a manual void; (8) sponsor rent griefing (min stake 1 added; no shared rate limiter yet).
- **E2E on a clean forked validator: PASSED** again with the hardened program, now incl. `market_cpi` guard negatives (foreign market → `UntrustedMarket`; pool money to a foreign token account → `ForbiddenCpi`), production-style reopen (fresh window market at new fair) and the live repricer ([log](evidence/e2e-local-fork.log)). Devnet program upgraded; devnet sanity (create+seed, reprice 50→60%, suspend) OK.
- Found while debugging: re-pricing a pm-AMM market straight after a 100% withdraw + re-deposit fails intermittently (`InsufficientVault`, old and new program alike). Production never does that (a goal opens a fresh window market), so the e2e now tests the production path.
- **Scheduled replays**: when no real EPL/UCL football is within 2 h, the loop replays two recent finished EPL matches side by side at **19:00 and 21:00 CET** (3×, ~35 min), so there's always something to bet on, including a two-leg acca. Deterministic ids → no double scheduling.
- Tests: 12 Rust + 25 vitest; tsc/eslint/build clean.

### Fri 4 Dec 01:30 CET: all three bet types through the UI on production
- **Full replay on production, driven only by the Vercel cron:** Newcastle 2–1 Man United (3×). Kick-off closed the 4 pre-match markets on-chain; 10 rolling goal windows; **each goal (30', 85', 88') suspended the open window on-chain within ~3 s** (30' goal at 23:57:18 → suspended by 23:57:21), the next window reopened after the cool-down; every window resolved correctly (3 YES, 7 NO) and was wound down. Screenshots: [suspended desktop](evidence/suspended-desktop.png), [suspended phone](evidence/suspended-phone.png), [in-play desktop](evidence/desktop-mR401879217401796341638x3.png), [in-play phone](evidence/phone-mR401879217401796341638x3.png).
- **UI smoke tests on https://accana.vercel.app (Playwright, 1440 + 390):** match-result single ✅, in-play goal-window single through the 5 s bet delay ✅, **2-leg acca at locked odds 4.66 ✅ (both widths)**, LP deposit queued ✅. Screens: [acca slip](evidence/desktop-acca-slip.png), [phone acca slip](evidence/phone-acca-slip.png), [my bets](evidence/desktop-mybets.png), [own the house](evidence/desktop-house.png).
- Two more replays (Liverpool 2–1 Sunderland, Chelsea 2–1 C Palace, 6×) carry the two acca legs; both home wins, settling ~01:45 CET.
- Fixes found by watching it live: relay confirmation for rebuilt txs; Card yellow only for goal suspensions (a window that runs out shows "closed"); duplicate window when two loop invocations overlapped during redeploys → re-read chain before opening + close the older of two open windows (test added); chain clock skew → windows live ≥ 330 s.
- Added: repricer (pre-match markets drift with bets; quiet markets > 5 points off the live Polymarket price are pulled back), motion pass (one signature curve; odds tick nudge + flash, scoreboard-card flip on suspension, Proof wash + pop on settled legs, sheet rise; all off under reduced motion), Frankfurt region, daily epoch window 06:00–08:00 CET (on-chain min interval 6 h).
- Tests: 12 Rust + 19 vitest; tsc/eslint/next build clean.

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
- Epoch runs daily 06:00–08:00 CET when nothing is in play; not-yet-started markets valued at cost, open acca stakes unearned (founder-requested accas-in-advance, 4 Dec).
- Bet delay enforced by the relay (burners have no SOL, so they can't bypass it).
- `cacheComponents` off (live polling app).

## Open risks
- Postponed/abandoned fixture: markets never resolve and block the epoch → resolve manually (operator) for now; on-chain void/refund for acca legs is a Tier 2 candidate.
- Goal-window sniping by someone trading the pm-AMM directly ahead of the ESPN feed (lags 20–46 s): bounded by the 100 mUSDC window seed; relay bettors get the 5 s delay. Tier 2 measures the P&L gap with suspension on vs off.
- Sponsor rent griefing (each first bet on a market creates 2 token accounts ≈ 0.004 SOL): min stake 1; add a shared rate limiter if abused.
- **Thin markets:** pm-AMM seeds (pre-match 120, windows 100 mUSDC) move a lot on 5–25 mUSDC bets. Max single stake 25. A repricer pulling prices back to fair is the fix (pool trades via `market_cpi`).
- Devnet SOL (see top). Faucet per-IP limits for mUSDC (5/day): testers' browsers claim their own; house fallback drip of 100 from the sponsor.
- ESPN date-range queries now 400 → per-day polling (handled). Feed latency still applies (bet delay + suspension mitigate).
- Vercel region is sfo1 by default; moving to fra1 for EU latency.
- Local disk on the build Mac is nearly full (5 GB free): avoid long local validator runs.
