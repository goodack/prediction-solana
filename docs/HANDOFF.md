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
