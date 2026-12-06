# Resume here (handoff from workspace "pretoria", Sun 6 Dec 2026 ~12:15 CET)

**Branch `goodack/accana-solana-hackathon-build`** (pushed; not merged to `main`, no PR yet). Live: https://accana.vercel.app (Vercel cron runs the live loop; nothing on a Mac is needed for the app). Read `docs/PROGRESS.md` (top = status + task queue, log newest first), `docs/RUNBOOK.md` (wallets, alerts, deploys, incidents), `README.md` (judge-facing), `docs/PLAN.md` §A8/§A13.

**State:** Tier 1, 1.5 (accounts), 2 (router + tags, paper hedger, suspension P&L, TxODDS badge) and most of Tier 3 (Blinks/share, ops runbook, polish, README, video script) are done and deployed. Saturday verify: 83 passed / 0 failed / 9 pending (Sunday). TxODDS proofs: 6/7 Saturday EPL results. Founder topped up 10 SOL on Sun (wallets: authority 4.7, operator 3.2, sponsor 3.4, deployer 6.3).

**Running on the pretoria Mac (nohup, survive this session):** Sunday in-play run 14:50–19:30 (`.context/runs/inplay-2026-12-06.log`); verify + TxODDS proofs at 19:45 (`.context/runs/verify-2026-12-06.log`); `caffeinate` (3 days). Their outputs land in `docs/evidence/` uncommitted: commit them after 20:00.

**Next actions:**
1. After 20:00 Sun: check `docs/evidence/weekend/verify.md` + `txodds-verified.md`, commit.
2. Recommended next build: **TxODDS-gated resolution on-chain** (our program CPIs TxODDS `validate_stat_v4` with the `game_finalised` proof, requires `period == 100`, then resolves the PREDICT market): turns "operator settles, TxODDS confirms" into "only a proof can settle". CPI path validated 2 Dec (docs/validation/02-txodds-oracle.md, spike in san-jose `.context/spikes/txodds`). ~1 day.
3. Ask PREDICT (Telegram @mathis_btc): does devnet usage count for the bounty; is a pause/halt instruction coming; are group markets the recommended 1X2 pattern (we use 3 binaries: prices can sum ≠ 100%, 3× seed + rent).
4. Founder-blocked: Phantom developer app ID (in-app wallet create), OK + funded wallet for one real Jupiter order, landing page, optional 2nd Helius RPC key.
5. Mon: polish + record videos (`docs/VIDEO-SCRIPT.md`); Tue 8 Dec 22:00 CET submit (main track + PREDICT bounty).

**Gotchas from this workspace:** watch SOL (two incidents Sat: authority ran out → no goal windows; operator ran out → a goal didn't suspend for ~3 min; alerts now in logs + `scripts/balances.ts`); goal windows are EPL/UCL/replays only (rent); auto-open for other leagues pauses below 2 SOL authority; Vercel previews are auth-protected → test locally with `next start` + `~/.config/matchday/vercel-secrets.env`; `vercel env pull` returns sensitive vars blank; Playwright `addInitScript` needs a string (tsx injects `__name`).

---

# Resume here (handoff from workspace "honolulu", Fri 4 Dec 2026 ~12:10 CET)

**Update Fri 4 Dec ~14:15 CET (workspace "pretoria", branch `goodack/fbi37` off `main`, which now has all the `build/accana` work via PR #4):** cash out shipped (program upgraded on devnet, app deployed): see the top of `docs/PROGRESS.md`. Weekend commands now include `weekend.ts cashout --day <date>` (run for Sat; Sun after its markets open) and `inplay` also does in-play cash outs.

**Branch `build/accana`** (merged to `main` as PR #4). Read this section, `docs/PROGRESS.md` (log, newest first) and `docs/LOOP.md`.

**Live:** https://accana.vercel.app (Vercel `kg-d9fb/accana`, deploy: `cd web && npx vercel deploy --prod --yes --token $VERCEL_TOKEN --scope $VERCEL_SCOPE` with `~/.config/matchday/rpc.env` sourced). A Vercel cron runs the live loop every minute; nothing on this Mac needs to stay running.

**Program (devnet):** `Arwp3QkifhH8XTBU4HdJ8rgQnSuytncbzZAL15RPRo1R` (upgrade authority = deployer `NTvf…`, key on this Mac only). Build: `anchor build` at repo root (PATH needs `~/.local/share/solana/install/active_release/bin` and `~/.avm/bin`), then `solana program deploy target/deploy/accana.so --program-id ~/.config/matchday/keys/accana-program.json -k ~/.config/matchday/keys/deployer-NTvf.json -u $HELIUS_DEVNET_URL`. Copy `target/idl/accana.json` to `web/src/lib/chain/idl/` after any program change.

## State at handoff
- Pool: epoch 2 collecting; epoch #1 ran Fri morning (pnl −55.93 absorbed by the reserve 300 → 244.1, share price 1.0000). LP equity ~6,065 mUSDC, vault ~2,709 (rest is seeded into ~34 open markets), 17 open accas.
- SOL: deployer ~0.53, authority PDA ~2.03 (pays market rent, ~0.018/market), sponsor ~1.54 (relay fees + bettors' token-account rent), operator ~0.20 (close-market markers). **Ask the founder for a faucet top-up to `NTvf…` before judging week.**
- Saturday 5 Dec: all 7 EPL fixtures have markets; Chelsea v Liverpool kicks off 13:30 CET. Sunday's markets open automatically 48 h before kick-off.
- Synthetic weekend: 26/26 Saturday bets placed from 6 real devnet wallets through the production relay (`docs/evidence/weekend/ledger.json`; keys in `~/.config/matchday/keys/synth/`).

## Next actions (in order)
1. **Sunday synthetic set:** `cd web && CLUSTER=devnet npx tsx scripts/weekend.ts place --day 2026-12-06` then `weekend.ts cashout --day 2026-12-06` (after Sunday's markets open, Fri 15:00–17:30 CET).
2. **Sat during matches:** `CLUSTER=devnet npx tsx scripts/weekend.ts inplay --minutes 150` (goal-window bets through the 5 s bet delay) alongside the founder's testers.
3. **Sat night + Sun night:** `CLUSTER=devnet npx tsx scripts/weekend.ts verify` → `docs/evidence/weekend/verify.md` (results recomputed from ESPN, on-chain resolution + acca status checked, winning singles collected).
4. Watch Saturday's first real live match: goal → suspension → next window; the 2D pitch line-ups appear ~12:30 CET.
5. Tier 1 QA pass on production at both widths, then escalate Tier 1 to the founder (`docs/LOOP.md` triggers).
6. Tier 2 (Sun): TxODDS-verified settlement badge; recorder/replay already works; suspension on/off P&L; paper hedger. Tier 3 (Mon): Solflare connect + acca Blinks (judge fit), optional Jupiter pass-through (real money: needs founder OK).

## Founder decisions made in chat (4 Dec) — honour these
- Accas set in advance: markets open **48 h** before kick-off; the epoch values not-yet-started markets **at cost** and open acca stakes as unearned (operator-cranked, 06:00–08:00 CET, only when nothing is in play).
- Liquidity: pool seeds markets; thin early seed 40 mUSDC, topped up to 120 in the last 6 h; repricer pulls quiet markets back to Polymarket fair.
- **Shop-style slip:** singles + automatic Multiples (Double/Treble/4-fold…) with returns always shown; **Full cover** (Trixie, Patent, Yankee, Lucky 15, Canadian, Lucky 31). If the founder meant acca insurance, that's still open.
- **Scope widened to all major sports:** EPL, UCL, UEL, LaLiga, Serie A, Bundesliga, Ligue 1, MLS, NFL, NBA, NHL, NCAAF, NCAAB. EPL/UCL markets automatic; others on demand ("Open betting", 24/day cap). In-play goal windows only on booked football fixtures.
- **Lossy search** from the first letter (typo-tolerant, ranked).
- **2D pitch** with line-ups + shot map + stats; **no player movement** (founder doesn't want it).
- Odds shown as decimal (sportsbook style) though singles are pm-AMM shares; offered: implied % / "¢" toggle and Cash out (not built, founder hasn't chosen).
- **(4 Dec pm) Cash out: yes.** Singles sell shares back to the pm-AMM (`yesToUsdc`/`noToUsdc` swap, no program change); accas need a new program instruction where the pool buys the ticket back at a quoted fair value.
- **(4 Dec pm) Decimal odds stay the main number;** implied % ("chance of winning") only as an optional secondary toggle.
- **(4 Dec pm) No mainnet real-money presence:** the founder's own money isn't traction; show real testers instead.
- **(4 Dec pm) Deployer `NTvf…` topped up** (10.53 SOL).
- Still open: acca insurance (or did "full cover" cover it?).

## Gotchas learned this session
- **Disk on this Mac is nearly full (~2–3 GB free).** Kill `solana-test-validator` after e2e (`ops/local-validator.sh` caps the ledger); `rm -rf target/debug` after `anchor build`.
- ESPN scoreboard date ranges return 400: fetch per day. `/api/state` cold-starts in ~2 s (≈100 league-day calls), so Playwright scripts use `waitUntil: "load"`, not `networkidle`.
- pm-AMM: re-pricing straight after a 100% withdraw + re-deposit fails intermittently (`InsufficientVault`); production never does it (a goal opens a fresh window market).
- The relay must set `lastValidBlockHeight` on txs rebuilt from bytes (fixed in `chain/tx.ts`).
- Card yellow is reserved for SUSPENDED (bookings are text); goal windows that simply end show "closed", not suspended.
- Tests: `cd web && npx vitest run` (46), `cd programs/accana && cargo test --lib` (12), e2e on a forked validator: `ops/local-validator.sh` then `npx tsx scripts/e2e.ts`. Browser smoke: `scripts/smoke.ts`, `smoke-acca.ts`, `shots.ts`, `shot-slip.ts`.

---

# Handoff: research + validation → build (3 Dec 2026)

Start here in the build workspace. The plan is `docs/PLAN.md` (v2).

## What's in the repo
| Path | What |
|---|---|
| `brand/` | **Accana brand kit v1**: `BRAND.md` (spec), `tokens.css` (design tokens), `logo/` (SVG lockups, stateful symbol, favicon), `accana-brand-board.html` (visual board) |
| `docs/PLAN.md` | Product + technology plan (v2): positioning, pool economics, routing, tiers, day plan |
| `docs/architecture.{mmd,png,svg,excalidraw}` | Architecture diagram |
| `docs/research/01–11` | Market research: ecosystem, competitors (Closer, Vantline, Horagon), judges, prior art for the community pool |
| `docs/validation/00–05` | Technical validation: pm-AMM, TxODDS, sports feeds, odds/liquidity, acca program + plumbing |
| `reference/acca-vault-program/` | **Deployed** Anchor program `acca_vault` (devnet `Hkbng3DpNq2rMUpK8ep4SBLVZv6PQuxr1Uyj9vL7qTPU`): house vault, place/settle accas, reads pm-AMM markets, 7 guards; e2e passed on devnet. **Starting point for the Accana program** (add pool shares/epochs, PDA market authority, suspension, TxODDS CPI) |
| `reference/pmamm-spikes/` | pm-AMM scripts: quickstart, 1X2, short-market lifecycle, suspension (100% withdraw), PDA-authority CPI (`cpi-proxy/`), reprice bot, burner + relayer |
| `reference/txodds-spike/`, `reference/txodds-cpi-probe/` | TxODDS live check, real proof verification (direct + CPI, devnet test program `Wgp3fuJDAUTCzjMBhnLTspJFAqqasZmD18noN7QstYM`) |
| `reference/sportsfeed-poller/` | ESPN poller → normalised match events |
| `reference/odds-pricer/` | Polymarket/Kalshi/Smarkets de-vig → fair probs; acca pricer |
| `reference/latency-race/` | ESPN vs Polymarket score-feed race (ESPN won 9/9) |

Reference code is spike-quality: reuse logic, don't ship as-is. Scripts expect keys in a local `keys/` folder; point them at `~/.config/matchday/keys/` instead.

## Secrets (NOT in git)
`~/.config/matchday/` (chmod 700):
- `rpc.env`: Helius devnet/mainnet URLs, OrbitFlare promo code, Sportradar trial key
- `keys/deployer-NTvf.json`: deployer + upgrade authority of `acca_vault`, the house wallet (devnet SOL; faucet target `NTvfYauFNC5eprcTT2jQbKoeFctqk6Hofs1Ewm9KqSR`)
- `keys/acca_vault-program-Hkbng3.json`: program keypair
- `keys/quoter.json`: acca quote signer
- `keys/pmamm-builder-YtNY.json`, `keys/pmamm-player-DUH8.json`, `keys/txodds-devnet-JCTT.json`, `keys/acca-test-user.json`: test wallets

Devnet only. Never commit; never reuse on mainnet. Rotate Helius/Sportradar keys before the repo goes public (they were pasted in chat).

## Key IDs
| Thing | ID |
|---|---|
| PREDICT pm-AMM program | `GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y` |
| mUSDC (devnet) | `3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ` |
| pm-AMM faucet | `POST https://pm-amm-devnet.vercel.app/api/faucet` |
| acca_vault (ours, devnet) | `Hkbng3DpNq2rMUpK8ep4SBLVZv6PQuxr1Uyj9vL7qTPU` |

## Toolchain on this Mac
Solana CLI 4.4.2 (`~/.local/share/solana/install/active_release/bin`, not on PATH by default), Anchor 1.2.2 via avm (`~/.avm/bin`), Rust 1.89, Node 24, pnpm. Gotcha: `anchor build` may switch the active Solana CLI version.

## Gotchas learned
- Public devnet RPC 429s; use Helius. Public airdrop is closed; faucet.solana.com (GitHub login, 2 per 8 h).
- pm-AMM: no native pause → suspend = withdraw 100% liquidity (never 99%); groups force 33/33/33 → use 3 binaries; min market 300 s; about 0.03 SOL rent per market; 3 SDK builders break for a PDA signer (build those ixs by hand).
- TxODDS: accept only full-time proofs (`period == 100`); CPI tx is 1,519 bytes → v1 transaction via `@solana/kit`; EPL + NFL in the free devnet bundle, not UCL/La Liga.
- Andorra Telecom web filter blocks "Gambling"/"Cryptocurrency" by default (founder has turned it off at home); keep third-party calls server-side.
- ESPN is non-commercial ToS; TxODDS ToS = internal use (OK to display pending by email).

## First build steps (Thu 3 Dec)
1. Scaffold: Next.js app (Vercel) + live-loop API routes + Anchor workspace (start from `reference/acca-vault-program`).
2. Program: pool shares + 06:00 CET epochs + 80/10/10 split; PDA as pm-AMM market authority/LP; suspend/reopen; keep acca guards.
3. Market manager: auto-create Saturday's EPL markets on devnet, funded by the pool.
4. Then Tier 1 per `docs/PLAN.md` §A11.

## Open founder actions
Vercel Pro account; 10–30 testers for Sat 5 Dec; faucet SOL every 8 h; optional TxODDS email; ask PREDICT whether devnet usage counts.

---

## Build state (updated by the build loop, 4 Dec 2026)
| Thing | Value |
|---|---|
| Live app | https://accana.vercel.app (Vercel `kg-d9fb/accana`, deployed from the CLI in `web/`) |
| Accana program (devnet) | `Arwp3QkifhH8XTBU4HdJ8rgQnSuytncbzZAL15RPRo1R` (upgrade authority = deployer `NTvf…`) |
| Pool PDA / authority PDA / vault | `CqhHAptAt4ynrMSDysHCN45PHa2PShfoiMj7FrbRtjR8` / `Dj2gnp2NQcGPrKGZeToJFrPwy8fwz7bQag4pn4UvXJyr` / `3Fcc1at3S7gL7Yn2wp9QUajRfAJqb1ties62tDauUeBk` |
| Operator (market_cpi, kill switch) | `6RxPYTkq1wmguLL2kEVnjQNNHkCbuxPwf863rY4ydRDk` (`keys/operator.json`) |
| Sponsor (relay fee payer, epoch crank, mUSDC fallback drip) | `99k1dMao2Qgrd8wjyfAcScbuRCnqHUfz7TZziJSPvJEC` (`keys/sponsor.json`) |
| Quoter | `CPJ8nPF5mWvsRGUzSNCcrzkdsLy4BJR6EmdG8KV6vEya` (`keys/quoter.json`) |

New secrets (not in git): `keys/accana-program.json`, `keys/operator.json`, `keys/sponsor.json`, `vercel-secrets.env` (RELAY_SECRET, CRON_SECRET, ADMIN_TOKEN). Vercel env vars: `RPC_URL, OPERATOR_KEY, SPONSOR_KEY, QUOTER_KEY, RELAY_SECRET, CRON_SECRET, ADMIN_TOKEN` (production + preview). The admin/upgrade key never leaves this Mac.

### Operating
- `cd web && CLUSTER=devnet npx tsx scripts/<x>.ts`: `ops-init` (pool bootstrap, idempotent), `tick --dry|--loop SECS` (live loop from this Mac), `replay <espnId> [startsInMin] [speed]` (schedule a replay on-chain), `balances`, `smoke [url] [out] [--inplay]` (Playwright 390 + 1440), `shots`.
- Replay via API: `POST /api/admin/replay {espnId, startsInMin, speed}` with `Authorization: Bearer $ADMIN_TOKEN`.
- Local e2e against real pm-AMM: `ops/local-validator.sh` then `npx tsx scripts/e2e.ts`. **Kill the validator afterwards: its ledger fills the disk.**
- Gotchas: ESPN scoreboard no longer accepts date ranges (per-day calls); Polymarket Gamma pages >50 need `accept-encoding: gzip`; pm-AMM `end_ts` must be > chain-now + 300 s (chain clock runs ahead, use ≥330 s); txs rebuilt from bytes need `lastValidBlockHeight` set before confirming.
