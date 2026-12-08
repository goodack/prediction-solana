# Accana web app

The Next.js app, API, relay and live loop behind [accana.vercel.app](https://accana.vercel.app). The project overview is in the [root README](../README.md).

## Layout

| Path | What |
|---|---|
| `src/app/` | Pages (landing at `/`, app at `/play`, suspension log at `/proof`) and API routes (`api/state`, `api/tx/{build,send}`, `api/acca/quote`, `api/replay/start`, `api/cron/tick`, `api/agent/*`, `api/mcp`) |
| `src/components/` | UI: fixtures rail, match centre, slip, My picks, Own the house, landing |
| `src/lib/chain/` | Accana program and pm-AMM clients, PDAs, house actions (create, seed, suspend, reprice, resolve) |
| `src/lib/live/` | Live loop: the pure planner (`plan.ts`, `inplay.ts`) and the executor (`tick.ts`) |
| `src/lib/feeds/` | ESPN scores and play-by-play, Polymarket fair prices, replays |
| `src/lib/pricing/` | Acca pricing and full-cover systems |
| `src/lib/server/` | Relay (HMAC-bound txs, in-play delay), state, suspension log |
| `scripts/` | Ops (`ops-init`, `tick`, `replay`, `balances`), e2e and browser smoke tests, demo recorder |

## Develop

```bash
pnpm install
pnpm dev            # http://localhost:3000
npx vitest run      # unit tests
pnpm lint
```

Server config (devnet only; a mainnet RPC is refused):

| Env var | Local fallback |
|---|---|
| `RPC_URL` | `HELIUS_DEVNET_URL` in `~/.config/matchday/rpc.env` |
| `OPERATOR_KEY`, `SPONSOR_KEY`, `QUOTER_KEY` | `~/.config/matchday/keys/{operator,sponsor,quoter}.json` |
| `RELAY_SECRET` | `dev-relay-secret` under `next dev` only |
| `CRON_SECRET`, `ADMIN_TOKEN` | needed for `api/cron/tick` and `api/admin/*` |

Keys are base58 or a JSON byte array. Never commit them: `.gitignore` excludes `*.env`, `keys/` and keypair files.

## Scripts

Run with `CLUSTER=devnet npx tsx scripts/<name>.ts`:
- `ops-init`: bootstrap the pool (idempotent).
- `tick --dry | --loop SECS`: run the live loop from your machine.
- `replay <espnId> [startsInMin] [speed]`: schedule a replay.
- `balances`: check SOL and mUSDC on the house wallets.
- `e2e`: run against a forked validator (`../ops/local-validator.sh` first).
- `smoke*`, `shots`, `demo-video`: Playwright checks and captures at 390 and 1440 px.

## Deploy

Vercel project in region `fra1`, with a cron hitting `/api/cron/tick` every minute (`vercel.json`). Deploys run from the CLI in this folder:

```bash
npx vercel deploy --prod
```
