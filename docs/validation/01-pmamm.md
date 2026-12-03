# 01: Hands-on validation of the PREDICT pm-AMM (`@pm-amm/sdk` 0.2.0)

Date: 2026-12-02. Program `GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y`, devnet mUSDC `3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ`. Everything ran on devnet or on a local validator. Nothing touched mainnet.

Spike code and logs are in `.context/spikes/pmamm/`. That folder is gitignored because `.context/` is in `.git/info/exclude`.

**How the tests were run.** Devnet SOL was not available at first: the faucet's SOL drip was off and the RPC airdrop was closed. So every flow ran first on a **local validator that clones the exact devnet pm-AMM bytecode** (`localnet/start-validator.sh`). The clone also loads the mUSDC mint at its devnet address, with the mint authority patched to our builder key. Once the coordinator funded the wallets (builder 1 SOL, player 0.3 SOL), the core flows were **re-run on real devnet**. Each row below says whether its evidence comes from **devnet** or from the **local fork**. Both run the same program bytecode, so the CU and error behaviour match. Latency does not.

Wallets (devnet only): builder `YtNYd5iswRBHG6uBG4jZmeULJc77xC82LKjSGW7YvG6`, player `DUH8X4Tsgkzmw9EB2Se86m6fvTSG3eje4jxLkJXFtuS8`, burner `CerLsboTdhSuf8LJK86GDa5QgsMVjf5SAUTAfT5FkAGb`. Builder has about 0.765 SOL and 256 mUSDC left. Player has about 0.298 SOL.

## Verdicts

| # | Capability | Verdict | One line |
|---|---|---|---|
| 1 | Quickstart: faucet → create → swap → price | **GREEN** (code) / **AMBER** (env) | It works on devnet. The faucet gives mUSDC but **0 SOL** (`solSkipped:"reserve"`), so a human has to supply SOL. |
| 2 | 3-leg 1X2 group for a real fixture | **AMBER** | It works and starts with Σp = 99.99%. But **group legs are forced to 1/N (3333 bps)**, and each leg is an independent AMM, so **one 20 mUSDC bet moves Σp to 111%**. Workarounds were validated: reprice after launch, a vault-group with custom seeds, or 3 independent binaries. |
| 3 | Short (5 min) market: trade, expiry, resolve, claim | **GREEN** | Min duration **300 s**. Devnet send→confirmed **1.1–1.6 s**, up to 8–10 s when public RPC returns 429. Fee split is exact: **1% creator / 1% DAO**. |
| 4a | Pause swaps before `end_ts` | **RED** (none) / **AMBER** workaround | There is no pause or close instruction. "Hard suspend" means withdrawing 100% of LP: every swap then reverts. Resuming **snaps the price back to the seed**. A partial withdraw is unsafe because the pool can get stuck. |
| 4b | PDA authority via CPI from our program | **GREEN** | Validated with a CPI proxy program on the local fork: `initialize_market`, `deposit_liquidity`, `resolve_market`, `claim_lp_residuals`, `claim_winnings` all work with a PDA signer. The creator fee lands in the PDA's ATA. **SDK caveat:** some `ix.*` builders throw for off-curve signers. |
| 4c | Limits | info | Seed 100–9900 bps. Swap z is clamped at ±5.9. Groups 2–32 legs, vault-groups 2–8. Duration 300 s to 50 y (vault markets ≤30 d). Min deposit 0.001, min commit 1 USDC. **Buys cost 450–650k CU.** |
| 4d | LP after resolution | **GREEN** | `claim_lp_residuals` → `claim_winnings`. LP P&L is the counterparty outcome: −24.4% and +15.9% in our two runs. Fees do not go to LPs. |
| 4e | Event stream / indexer | **AMBER** | The program emits **no trade or price events**, only `msg!("Instruction: Swap")`, and there is no indexer. A websocket `onAccountChange` on the Market account works, and updates arrive at about confirmation time. |
| 5 | Reprice bot (target p → swap) | **GREEN** | Closed form, one tx. **Accuracy ≤0.2 bps** (devnet ≤0.001 bps). Latency is 1.6–2.7 s on devnet and 0.36–0.47 s locally. The catch is that the house builds up a YES/NO inventory. |
| 6 | Burner-wallet kit | **AMBER** | The code works as documented: wallet creation, persistence and 1,000 mUSDC funding. But the faucet now drips **0 SOL**, so the burner's first swap fails. **Relayer-pays-fees workaround validated on devnet.** |

---

## 1. Quickstart (devnet)

`01-quickstart.cjs` (the official example) and `01b-quickstart-local.cjs` (the same flow on our lib; `CLUSTER=devnet`).

```
faucet POST {"wallet":"YtNY…"}            -> 1000 mUSDC, "sol":0   (example then dies: RPC airdrop 410 "faucet is closed")
faucet POST {"wallet":"DUH8…","role":"player"} -> {"ok":true,"amount":1000,"sol":0,"solSkipped":"reserve"}
faucet authority EftrgEw3… balance 0.48 SOL (< 2 SOL reserve) => SOL drip disabled
-- after coordinator funded SOL --
createMarket id=2345232416120 pda=7bdXdPbi… 871ms CU=574308   (initialize 131,813 + deposit 442,345)
price before 50.00%  -> swap 5 mUSDC->YES 1396ms CU=507214 -> 9.512 YES, price 53.03% (SDK estimate 53.03%)
```
- Market `7bdXdPbiXw2575H4XLgcecV7S1SJSP9phpMypopS4T1z`. Create tx: <https://solscan.io/tx/4t3a6vDQ6VPPGYA3QHFm5naYri4SAzPyr7b92WLnKwAhG37gcb76vUhU28vmEMsQ4PuitL9NWkSRQjP38x27mSe3?cluster=devnet>. Swap tx: <https://solscan.io/tx/5C6CuoboySSDuUv34WPMkvs6ZFsU1nechaWhjq5ZQxpsy5ZNeqvCLvnRrSD5NEvjf2FXrc9FKR9vTWTSo9ruh8JQ?cluster=devnet>
- Cost: about **0.025–0.03 SOL per binary market**, including ATAs. That rent is **never reclaimable** because there is no close instruction.
- Depth: a 50 mUSDC pool at 50% moves +3 pp on a 5 mUSDC buy.

## 2. 1X2 multi-outcome group: Chelsea v Liverpool, Sat 5 Dec 2026

The fixture comes from the 5 Dec PL programme (all 10 matches listed at 15:00 UK, which is provisional; TV picks may move it). Sources: [footballwebpages](https://www.footballwebpages.co.uk/premier-league/20261205), [LBC](https://www.lbc.co.uk/news/sport/premier-league-fixtures-2026-27-revealed-full-list/). Market `end_ts` is 17:00 UTC (KO + 2 h). Scripts: `02-group-1x2.cjs` and `02b-vault-group-custom-seed.cjs`.

**Devnet run** (`CLUSTER=devnet SKIP_A=1 LEG_USDC=100 BET=20`, log `logs-02-group-devnet.txt`):
```
(b) createGroup 4015ms group=DrEWqZyQ7Sitv9GbbWqJqJMcVqvDmxdrPww3e3QYPVTZ   (4 txs: group + 3x[init+deposit+attach])
    legs: Chelsea AFnZSkad…  Draw 8aC4bQ5a…  Liverpool DDnNVB5X…   totalSeededBps=9999
    prices after create: 33.33% / 33.33% / 33.33%  sum=99.99%
(c) reprice to 40/27/33: leg0 usdcToYes 10.193 -> 40.000% | leg1 usdcToNo 19.941 -> 27.000% | leg2 usdcToNo 0.953 -> 33.000%
    prices after reprice: 40.00% / 27.00% / 33.00%  sum=100.00%
(d) after 20 mUSDC on Chelsea YES: 51.08% / 27.00% / 33.00%  sum=111.08%   <- legs are independent AMMs
(e) 3 independent binaries seeded 4000/2700/3300 bps: PE8KK32y… EzGaWC69… 8excUAe4…  sum=100.00%
```
Explorer: group <https://solscan.io/account/DrEWqZyQ7Sitv9GbbWqJqJMcVqvDmxdrPww3e3QYPVTZ?cluster=devnet>. Reprice tx: <https://solscan.io/tx/43QQYWVSUUoPnwcdEcBMfddcSyFoBZXu8y73ZazU7ovmWHNqSPdznCcnAPZ4xvwRVkQrFYFvVL1DHrr4QGcTJTqS?cluster=devnet>. Independent binary: <https://solscan.io/tx/5EKkAEWUpKStxGcvV6AzQATzaXrMhgvbdQpi5W4V69UFF2AY91CJWGeqMPMkSMJjhTa1PcTWt7H4kPgF3wMMfTKb?cluster=devnet>

**Local fork (`logs-02-group.txt`):** attaching a leg seeded at a custom price fails with `{"code":6009,"name":"InvalidPrice"}`. The cause is `attach_leg_to_group`, which requires `|seed − 10000/N| ≤ 1`. With 200 mUSDC per leg, a 50 mUSDC bet moved the sum to 113.5%.

**Custom-seed group via a multi-outcome commitment vault (local, `logs-02b-vault-group.txt`).** Commit 40/27/33, wait the 60 s minimum commit window, then launch the group and its 3 legs. The legs come out with `initialPriceBps = 4000/2700/3300` and `lZero = 0`. We then `depositLiquidity` 200 per leg, which gives **40.00 / 27.00 / 33.00, sum 100%, totalSeededBps 10000**. Total wall time was 67 s. Committers receive their leg's YES 1:1, so commit the minimum (≥1 USDC per leg; only the ratio matters).

**How group resolution works (local, `logs-03-lifecycle.txt`)**
- `resolve_market` on a leg fails with `LegMustCascadeResolve`. The authority calls `resolve_group(winningLeg)` after `end_ts`. Anyone can then call `resolve_group_leg` for each leg: the winner resolves YES and the others NO. `flows.resolveGroup` packs the header and cascade into one tx (506 ms).
- Holders then call `flows.claimAllGroupWinnings`. The player received 24.83 for their YES on the winning leg.
- `cancel_group_market` resolves every leg NO.
- The group is only a resolution-coherence wrapper. **Nothing on-chain keeps Σp = 1.** The "multi-outcome coherence keeper" is listed in HACKATHON.md as an open idea.

## 3. Short in-play market lifecycle (devnet)

`03-short-market-lifecycle.cjs`, log `logs-03-lifecycle-devnet.txt`. The local run with a short group is in `logs-03-lifecycle.txt`.

```
duration 299s -> InvalidDuration (6012)        (local: 120/299 fail, 300/302 OK; rule is end_ts > now+300 on-chain)
market DQ95sKVzY3Ahk2oCsCA2hfAePQ51zdXdCKrq14d8gydK "CHE v LIV: goal 60-65 min?" seed 25%, 100 mUSDC, 305 s
player buy YES 10 (creates YES/NO ATAs): 1585ms CU=626155   (pm-AMM ix 599,253)
player buy YES 10:                       1322ms CU=558204   (pm-AMM ix 558,054)
player sell 14.66 YES -> USDC:           1393ms CU=436201
player buy NO 5:                         7901ms (429 retries) CU=557223
player YES->NO 1 (fee-free):             3504ms CU=554500
fees: creator +0.308790  dao +0.308790 | expected each 0.308790   <- 2% fee split 50/50, exact to the micro-unit
early resolve  -> MarketNotExpired (6003);  player resolve -> Unauthorized (6008)
post-expiry swap -> MarketExpired (6002)   (swaps stop exactly at end_ts; nothing earlier)
resolve YES: 1115ms CU=9066 ; player claimWinnings 1248ms CU=21936 -> 42.981227 mUSDC for 42.981227 YES
LP: claimLpResiduals (75.64 YES / 110.36 NO) + claimWinnings -> 75.64 back of 100 deposited; vault dust 0.000003
```
Explorer links:
- Market: <https://solscan.io/account/DQ95sKVzY3Ahk2oCsCA2hfAePQ51zdXdCKrq14d8gydK?cluster=devnet>
- Create: <https://solscan.io/tx/29sdz3NDgnHxtnnDKzcdWTFYrmDdkiBeJue3b8Wk1roCDXXQjCCjCrSq7coVueRXDky5fZw7Fd6KNM1CgxMSve1v?cluster=devnet>
- Swap: <https://solscan.io/tx/4NX3CoS5m2b7EQf7fRRNz89o92MeKDWJ3mov5wSdYSFNbsG8eN7tucfbogqFJWVoNkDpYgaLm8RLmyxhQSsWYPwH?cluster=devnet>
- Resolve: <https://solscan.io/tx/2hZ3bKZxJxJesvaXQePUi3Ce3P1shFTaFs3vLTj1LCCc5VeEBUrG6bADJ6Wi3LstCsSeYSXqWGE3ycfnXk5cBjme?cluster=devnet>
- Claim: <https://solscan.io/tx/LFw9XAmJj4EgcJuS3zY12skJYMW7TpXv2Z1gBPRv5BZwrkwA6MVUH41E1pa2TRtmCBjB66t7paAVBYYNjobZ4y6?cluster=devnet>

Measurements:
- **Latency** (SDK `send.*` wall time, send → `confirmed`): devnet is typically **1.1–1.6 s**. Public RPC 429 back-off stretches that to 3.5–10 s, so **use a dedicated RPC** (OrbitFlare perk or Helius). The local fork took about 0.4–0.5 s.
- **CU (devnet, pm-AMM instruction only):**

  | Instruction | CU |
  |---|---|
  | Buys (USDC→YES/NO) | **480k–608k** |
  | YES→NO | 554k |
  | Sells (YES→USDC) | 80k–436k |
  | `initialize_market` | 132k |
  | First deposit | 442k |
  | Resolve | 9k |
  | Claim | 22k |
  | `claim_lp_residuals` | 47k |

  In practice that means **at most 2 buys per 1.4M-CU tx**, and you need to request about 800k CU per swap. The SDK always asks for 1.4M, which inflates priority fees.
- **Fees:** 2% of the USDC leg. On a sell it is taken from the gross curve output. Exactly half goes to `market.authority`'s ATA and half to the DAO ATA. YES↔NO swaps are fee-free. Claims and redeems pay exactly 1:1.

## 4. Confirm / deny

### 4a. No pause before `end_ts`: confirmed, with workarounds tested
`04a-suspension.cjs`, local, log `logs-04a-suspension.txt`.

- The program has **no pause, suspend, close or early-resolve**. Swaps run until `end_ts`, and resolution is only possible after `end_ts`. Anyone can call swap directly against the program, so an app-level gate in our UI or wrapper program **can be bypassed**.
- **Hard suspend (works).** The LP withdraws 100% of shares in one tx (about 0.5 s locally, about 1.5 s on devnet). That sets `lZero` to 0. Every swap then reverts with `InsufficientLiquidity (6004)`, both buys and sells. The LP receives YES and NO tokens (173 YES / 229 NO) and can `redeem_pair` the overlap.
- **Resume after a hard suspend snaps the price back to `initial_price_bps`.** We saw 54.47% → 50.00%. Getting back to the new fair price then costs a reprice trade (283 mUSDC to move a 200-mUSDC pool from 50% to 80%). **It is cheaper to open a new market seeded at the new fair price.**
- **Soft suspend (withdraw 99%) is unsafe.** A 50 mUSDC "sniper" took the thin pool to the z clamp (price 100.00%). He got 50.73 YES, against 84.83 YES at full depth. After that, `deposit_liquidity` reverts `InvalidPrice`, and some swap directions revert `InsufficientVault` (6015, the solvency guard). In one run (market `J5nUkLqG…`), **all five directions we tried reverted**, so the market was stuck until expiry. Thin liquidity near expiry has the same failure mode, because L_eff = L0·√(T−t).
- A whale on a healthy 100-mUSDC pool pushed it to 97.5% with 300 mUSDC. Counter-trades still worked (93.4% after buying 5 NO).

### 4b. PDA authority via CPI: confirmed (GREEN)
`cpi-proxy/` is a 25-line native program that forwards a pm-AMM instruction and signs as PDA `["house"]` with `invoke_signed`. It is deployed on the local fork as `iHfYu9zmxKBsq2REajC633T85qtjTmPNJZAmyJ2jLqE`. The test is `04b-pda-authority-cpi.cjs`, log `logs-04b-pda-cpi.txt`.

```
CPI initialize_market (authority=PDA): OK CU=143598   market.authority == PDA
CPI deposit_liquidity 100 (LP=PDA):    OK CU=623634
player swap 20 -> creator(PDA) fee received 0.200000 (expect 0.2)
composed tx [CU budget, system transfer, ix.swap] OK CU=175226
CPI resolve_market NO (signer=PDA):     OK CU=12809
CPI claim_lp_residuals + claim_winnings (PDA): OK  -> PDA LP recovered 115.90 of 100
```
- `initialize_market` takes `authority: Signer` and uses it as the payer for `init` and for Metaplex. So the PDA must be **System-owned (no data) and funded with SOL**. That is the standard "sol vault" PDA. A PDA that holds program data cannot be the authority.
- `resolve_market` only checks `market.authority == signer`, and a PDA signature via `invoke_signed` satisfies it. The bet-vault code in the program already uses a PDA as `market.authority`.
- **The SDK exposes instruction builders.** There are 34 under `client.ix.*`; they return a `TransactionInstruction` with no CU or ATA instructions added, which is what you want for composing transactions. Raw Anchor `client.program.methods.*` is also available. **Gotcha:** `ix.depositLiquidity`, `ix.claimLpResiduals` and `ix.claimWinnings` (and likely `withdrawLiquidity` and `redeemPair`) call `getAssociatedTokenAddress(mint, signer)` without `allowOwnerOffCurve`. They throw `TokenOwnerOffCurveError` for a PDA. `ix.swap` handles off-curve creators correctly. In Rust CPI this doesn't matter. From TS, build those calls with `client.program.methods…accountsPartial` (see `pdaIx` in the script).
- `docs/api-reference.md` is stale: it uses `buildX` names, an object-style `send.swap({…})` and `{yes:{}}` sides. `packages/sdk/llms.txt` matches the real 0.2.0 API.

### 4c. Limits (from source and confirmed by runs)

| Limit | Value |
|---|---|
| Seed price | `initial_price_bps` 100–9900, or 0 for 50/50. Not mutable. |
| Swap clamp | z = (y−x)/L_eff is clamped at ±5.9 on sells. Buys can push the price to about 100%, where the pool can get stuck (4a). |
| Duration | `end_ts ∈ (now+300 s, now+50 y]`. Vault markets are 5 min to 30 days. Vault commit windows are 60 s to 7 days. |
| Liquidity | Min deposit 0.001 USDC. No maximum. Min commit 1 USDC. Depth scales with L0·√(T−t), so **depth falls toward expiry** (√(30/300) = 32% of the starting depth with 30 s left in a 5-min market). |
| Outcomes | Groups 2–32 legs, forced to 1/N seeds. Vault-groups 2–8 legs with custom seeds. Bet vault allowlist up to 8 keys. |
| Names | Market 1–64 bytes. Leg names 1–32 bytes. |
| Cost | About 0.025–0.03 SOL rent per market, not reclaimable. About 0.04 SOL per group leg including its deposit. |

### 4d. LP residuals after resolution
- `withdraw_liquidity` is rejected once a market is resolved. The LP path is `claim_lp_residuals`, which mints the pending YES and NO from the dC_t accumulators plus the final accrual, then `claim_winnings`, which burns them and pays 1 USDC per winning token.
- In both runs the market vault was left with dust of 3 micro-units.
- Fees never reach LPs. The 1% creator fee goes to `market.authority`. So if we are both the authority and the LP, house revenue is 1% of volume plus the LP's counterparty P&L.
- Our runs: −24.4 when the punter won and +15.9 when the punter lost. LP equity is a bet against the flow.

### 4e. Events and indexer
- The only `emit!` in the program is `LZeroSuggestion`. A swap tx log contains only `Program log: Instruction: Swap`, with no amounts or price.
- The reference app's `/api/price-history` is a Redis cache of client-pushed snapshots, not an indexer. It returned `{"points":[]}` for our market.
- What works: `connection.onAccountChange(marketPda)`, decoding with `client.program.coder.accounts.decode("market", data)`, then computing the price. In `05-reprice-bot.cjs` the websocket update arrived at the same time as the confirmed refetch (+1.6–2.7 s from send on devnet). The public devnet websocket also returns 429 (`ws error: Unexpected server response: 429`).
- For trades: use `getSignaturesForAddress(market)` plus pre/post token balances, or Helius webhooks. Plan for **our own indexer**: a keeper that writes to a DB.

## 5. Reprice bot (`lib.cjs` `quoteReprice`/`reprice`, `05-reprice-bot.cjs`)

The math is closed form; no search is needed. On the curve, x(P) = L·(uP + φ(u) − u) and y(P) = L·(uP + φ(u)), where u = Φ⁻¹(P). To push the price up, buy YES with net = y(p\*) − y_now. To push it down, buy NO with net = x(p\*) − x_now. The gross amount is net/0.98. Stored reserves are as of `last_accrual_ts`, so rescale them by L_eff(now)/L_eff(last); this is also robust at p ≈ 0 or 1.

```
devnet PE8KK32y… (100 mUSDC pool):
 40.00->43.0% usdcToYes 6.049  -> 43.000% err -0.00bps 1645ms
 43.00->38.0% usdcToNo 14.550  -> 38.000% err  0.00bps 2728ms
 38.00->41.0% usdcToYes 5.829  -> 41.000% err  0.00bps 1716ms
 41.00->45.0% usdcToYes 8.295  -> 45.000% err -0.00bps 2126ms
local (200 mUSDC pool, 6 moves 38–62%): max |err| 0.198 bps, 360–465 ms each
```
- Accuracy is effectively exact. Latency is one RPC read plus one swap tx.
- Cost: repricing by trading leaves inventory with the house (47.7 YES / 24.0 NO after 4 devnet moves). It can redeem pairs of YES/NO 1:1, and the rest is a directional position. The 2% fee costs 1% net when we are also the creator.
- A move of a few points on a 100–200 mUSDC pool costs 5–40 mUSDC. Large moves are expensive (50% → 80% on a 200 pool cost 283).

## 6. Burner-wallet kit (`06-burner-test.cts`, `06b-relayer-swap.cjs`)

- The hosted `https://predict-pm-amm.dev/burner/burner.ts` is byte-identical to the repo copy.
- Run in Node with a `localStorage` shim: `ensureFunded` returned `{"funded":true,"usdc":1000,"sol":0}` in 2.3 s. The **swap then failed** ("Simulation failed") because the burner has 0 SOL.
- The README's promise of "1,000 mUSDC + 0.02 SOL" is not true today: the faucet authority is below its SOL reserve.
- **Workaround validated on devnet.** Our backend is the tx `feePayer` and pays the YES/NO ATA rent. The burner only signs as the swap `signer` (that account is `mut` but needs no lamports). Result: `relayed burner swap OK 687ms CU=625923`, burner still at 0 SOL, 4.31 YES received. Tx: <https://solscan.io/tx/2zE5CLxAjrWJUaYD89C3kaF8zbrm6DN1NRcVfEfyVVEHY4mZ3VguYtHnW6bDujWDGayweHUMG3Rbmf8fHwUMDurT?cluster=devnet>
- Faucet limits: 1 claim per wallet per hour, **5 per IP per day**. That is fine from visitors' browsers but not for server-side funding. We used 3 claims from this IP today.

---

## Gotchas (short list)
1. **There is no SOL on devnet without a human.** The faucet drip is off, the RPC airdrop returns 410, and faucet.solana.com needs a GitHub login. Budget about 0.03 SOL per market. Pre-fund a treasury.
2. Group legs must be 1/N. Use a vault-group or independent binaries for real odds.
3. No pause. Swaps run until `end_ts`. Resolution waits until `end_ts`.
4. Full withdraw then re-deposit resets the price to the seed. A partial withdraw can leave the pool stuck.
5. Buys are very CU-heavy (≈0.5–0.6M).
6. No events and no indexer.
7. `ix.*` builders throw for off-curve (PDA) signers, except `ix.swap`.
8. `api-reference.md` is stale; trust `llms.txt`.
9. `flows.createGroup` and `send.createMarket` compute `endTs` from the client clock.
10. Depth decays with √(T−t). Late-window prices get jumpy.
11. The public RPC returns 429 on both HTTP and websockets during multi-tx flows.
12. On the local test validator, new programs must be built with `cargo build-sbf --arch v3` (v0–v2 are rejected).

## How our architecture should use pm-AMM

**Ownership.** Our Anchor "resolver/house" program owns a System-owned SOL PDA. That PDA is `market.authority` for every market:
- It creates markets with `initialize_market` via CPI.
- It is the LP with `deposit_liquidity` via CPI.
- It resolves after `end_ts` from TxODDS proofs.
- It collects the 1% creator fee in its ATA, which is house revenue.

The keeper (off-chain) holds no market authority. It only calls our program's instructions. This also satisfies agent 05's acca check, `market.authority == house.market_authority`.

**Pre-match 1X2.** Open **3 independent binaries** seeded at de-vigged TxODDS prices with `initial_price_bps`. Run the reprice bot to keep them at fair value. In the UI, show normalized odds (p_i/Σp) if Σp drifts.
- Use a vault-group instead only if we want the on-chain group object and the cascade resolution. It costs 60 s+ of setup and needs ≥1 USDC committed per leg.
- Avoid `flows.createGroup` for real odds: it forces 33/33/33, and repricing it costs about 30 mUSDC of inventory per 100 of liquidity per leg.
- Set `end_ts` to scheduled full time plus a buffer. Have the keeper **hard-suspend at the final whistle** by withdrawing the PDA's LP, so nobody trades on a known result before `end_ts`.

**In-play.** Use rolling short windows ("goal 60–65'", "goal before HT"):
- Each window is a new market, seeded at the current fair price, at least 300 s long. It costs about 0.03 SOL rent, so a match with about 15 windows needs about 0.45 SOL on devnet.
- On a TxODDS event (goal or red card), the keeper calls our program to **withdraw 100% of LP** from every affected live market. That makes them untradeable within one slot (~1.5 s on devnet).
- Do not try to resume a suspended market. Open a fresh one at the new price.
- Keep LP per window small (100–300 mUSDC) to cap sniper exposure if the feed is slow. Accept that depth fades toward window end.
- Never use a partial withdraw as a suspend.

**Accas.** Legs are pm-AMM markets with our PDA as authority. Price acca odds as the product of live leg prices, minus margin and minus a correlation haircut for same-match legs.
- The acca vault holds the liability. It settles from leg `winning_side` after each leg resolves; agent 05 validated the cross-program Market read.
- Don't execute pm-AMM swaps inside the acca tx. At about 0.55M CU per buy, only 2 fit in 1.4M. The acca is house-backed and only reads leg state.
- Optional: hedge acca liability by having the keeper buy the leg YES on pm-AMM.

**Users and onboarding.** Use the burner kit for keys and mUSDC. **Our relayer pays fees and ATA rent** (validated), so judges never need SOL. Keep a treasury of pre-claimed mUSDC for top-ups beyond the faucet's per-IP limit.

**Data.** The keeper subscribes with `onAccountChange` to every live market and writes prices and trades (from tx token-balance deltas) to our DB. The UI reads the DB plus websocket. Use a dedicated RPC; public devnet returns 429 within minutes.

**Bounty angle.** Every bet, LP move and resolution is a real pm-AMM tx on devnet. So on-chain traction (which the bounty ranks highest) accrues automatically during the 5–7 Dec live sessions.

## Files
- `localnet/start-validator.sh` starts the devnet-cloned local fork (`--reset`). `localnet/musdc-local.json` is the patched mint.
- `lib.cjs` holds the shared helpers: cluster switch, funding on the local fork, exact price, `quoteReprice`/`reprice`.
- `01-quickstart.cjs` is the official example. `01b-quickstart-local.cjs` is the same flow (`CLUSTER=devnet` for devnet).
- `02-group-1x2.cjs` covers the seed-constraint proof, the group, reprice, drift and independent binaries. `02b-vault-group-custom-seed.cjs` covers the custom-seed group.
- `03-short-market-lifecycle.cjs` covers duration limits, trades, fees, expiry, resolve, claims, LP and the group cascade.
- `04a-suspension.cjs` tests soft/hard suspend and the whale. `04b-pda-authority-cpi.cjs` with `cpi-proxy/` tests the PDA authority over CPI.
- `05-reprice-bot.cjs` is the reprice bot plus the websocket price stream.
- `06-burner-test.cts` exercises the burner kit (`burner.ts` is copied from the repo). `06b-relayer-swap.cjs` is the relayer-paid burner swap.
- `util-cu.cjs` prints per-instruction CU. Logs are in `logs-*.txt`. Group state is in `state-02-group-*.json`.
