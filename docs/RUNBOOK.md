# Accana runbook (judging week, 9–15 Dec)

The app runs itself on Vercel: a cron calls `/api/cron/tick` every minute, which runs the live loop for ~50 s (markets, suspensions, settlement, accas, epoch). Nothing on the Mac has to run, except the jobs below that need keys kept only here. All money is **devnet test money**.

## 1. Wallets and keys

| Role | Key | Lives | Pays for | Alert when |
|---|---|---|---|---|
| Admin / deployer | `deployer-NTvf.json` (`NTvf…qSR`) | this Mac only | program upgrades, top-ups, `set_config` | < 2 SOL |
| Operator | `operator.json` | Vercel env `OPERATOR_KEY` + Mac | every suspend / resolve / settle / epoch tx | < 0.5 SOL → **suspensions stop at 0** |
| Authority PDA | program-derived | on-chain | rent for every new market (goal windows!) | < 1 SOL (auto-open stops < 2) |
| Sponsor | `sponsor.json` | Vercel env `SPONSOR_KEY` + Mac | relayed bet fees, bettors' token-account rent | < 0.5 SOL |
| Quoter | `quoter.json` | Vercel env `QUOTER_KEY` + Mac | signs locked-odds quotes and cash-outs | — |
| Relay secret | `RELAY_SECRET` | Vercel env + `~/.config/matchday/vercel-secrets.env` | HMAC on built txs (as sensitive as the quoter) | — |
| TxODDS verifier | `txodds-devnet-JCTT.json` | this Mac | TxODDS proofs + result memos | < 0.05 SOL |

Check everything: `cd web && npx tsx scripts/balances.ts`. The loop logs `ALERT … SOL low` (Vercel logs) for operator, sponsor and authority.

**Top up** (deployer → others): `solana transfer <to> <SOL> -k ~/.config/matchday/keys/deployer-NTvf.json -u $HELIUS_DEVNET_URL --allow-unfunded-recipient`. Refill the deployer from https://faucet.solana.com (founder). Today's burn: ~2–3 SOL/day (market rent + fees).
**Pool capital** (test mUSDC → first-loss reserve, counts immediately): `CLUSTER=devnet npx tsx scripts/topup-reserve.ts --claims 5` (faucet: 5 × 1,000 per day per IP).

## 2. Emergency controls

- **Pause the house** (no new markets, no seeding/trading; settlement continues): operator `kill_switch` (`A.ixKillSwitch`), or admin `set_config(... paused: true)`. Unpause with `set_config(... paused: false)` (admin only).
- **Rotate a leaked hot key** (operator / quoter): generate a new keypair → admin `set_config(operator, quoter, …)` (see `scripts/ops-init.ts` for the call) → update the Vercel env var → redeploy. The admin key is not on Vercel, so a Vercel leak can't change config. Bounds while you rotate: quoter = 10%/day cash-out budget on-chain; operator can resolve markets (free capital at risk, not acca collateral).
- **Rotate the relay secret**: change `RELAY_SECRET` in Vercel + `vercel-secrets.env`, redeploy (in-flight builds fail once).

## 3. Deploying

- **App**: `cd web && npx vercel deploy --prod --yes --token $VERCEL_TOKEN --scope $VERCEL_SCOPE` (env from `~/.config/matchday/rpc.env`).
- **Program**: `anchor build` (PATH needs `~/.local/share/solana/install/active_release/bin`, `~/.avm/bin`) → run the e2e on a fork (`ops/local-validator.sh`, then `npx tsx scripts/e2e.ts`) → if `target/deploy/accana.so` grew past the on-chain size: `solana program extend Arwp3… <bytes>` → `solana program deploy target/deploy/accana.so --program-id ~/.config/matchday/keys/accana-program.json -k …deployer… -u $HELIUS_DEVNET_URL` → copy `target/idl/accana.json` to `web/src/lib/chain/idl/` → if Pool gained fields: `npx tsx scripts/migrate-pool.ts` **straight after** the upgrade → redeploy the app. `rm -rf target/debug` (disk).

## 4. Daily checks

| When | What | Command |
|---|---|---|
| After each matchday | every bet vs ESPN + chain, collect winnings | `CLUSTER=devnet npx tsx scripts/weekend.ts verify` → `docs/evidence/weekend/verify.md` |
| After EPL games | TxODDS proofs → "Verified by TxODDS" | `CLUSTER=devnet npx tsx scripts/txodds-verify.ts --day YYYY-MM-DD` (TxODDS client in `TXODDS_DIR`) |
| Weekly | suspension value over recent goals | `npx tsx scripts/suspension-report.ts --days 7` |
| Anytime | wallet balances | `npx tsx scripts/balances.ts` |
| 06:00–08:00 CET | epoch ran? | Own the house → share price chart; logs `EPOCH` / `EPOCH waiting: …` |

## 5. Incidents (seen on 5 Dec)

| Symptom | Cause | Fix |
|---|---|---|
| No goal windows on a live EPL match | authority PDA out of SOL (market rent) | top up the authority PDA; check `SKIP auto-open … authority SOL` in logs |
| A goal didn't suspend its window; logs `insufficient funds for rent` on suspend/resolve | operator out of SOL (fee payer) | top up the operator; bets through the app are still refused by the score check |
| Bets fail for everyone | sponsor out of SOL | top up the sponsor |
| On-demand / other-league markets not opening | budget: free capital < 2,500 or authority < 2 SOL or 16/day | top up reserve / authority, or wait for the next day |
| Postponed match | not played within 48 h → legs voided automatically, singles refundable | nothing; check `VOID leg` in logs |
| Epoch not running | `EPOCH waiting: …` (decided acca leg / market not wound down / match in play) | expected; it runs the next morning once clear |
| ESPN down | no orphan resolution on real fixtures; markets wait | nothing; settlement resumes when the feed returns |

Logs: `npx vercel logs accana.vercel.app --token $VERCEL_TOKEN --scope $VERCEL_SCOPE | grep -E "ALERT|ERR|EPOCH|VOID"`.
