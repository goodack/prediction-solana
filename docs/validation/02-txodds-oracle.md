# 02 — TxODDS (TxLINE) as live-score source and on-chain settlement oracle

Validated 2026-12-02. Devnet only for anything that sends transactions. Mainnet was only read.
Spike code: `.context/spikes/txodds/` (`run/spike/*.js|ts` + `*.out`, `cpi-probe/` Rust program, `localnet/` harness). `.context/` is git-excluded.

## UPDATE 3 — LIVE RESULTS (2 Dec ~21:00–21:45 UTC, filter off, devnet only, unpatched program)

**Headline: TxODDS settlement works end to end on devnet with real proofs, both directly and via CPI from our own program signing as a PDA.**

| What | Result | Evidence (`spikes/txodds/run/spike/*.out`) |
|---|---|---|
| Free-tier subscribe + API token (devnet) | OK. Subscribe tx `51UmrWZj…`, token cached in `_keys/txline-auth.json` | `10_live_check.out` |
| Coverage 2–15 Dec (`/fixtures-schedule`) | **108 bookable fixtures: EPL 50, NFL 58. No UCL, La Liga or MLS** in the devnet free bundle (UCL = comp 10, La Liga = comp 7 need a paid tier or per-fixture booking; not offered). All have `IsOddsAvailable=true`, `IsScoresAvailable=true`. | `10_live_check.out` |
| This weekend | **EPL Sat 5 Dec:** Chelsea v Liverpool 12:30, Aston Villa v Crystal Palace, Bournemouth v Hull, Leeds v Ipswich, Man Utd v Coventry (15:00), Nott'm Forest v Brighton 17:30, Brentford v Man City 20:00. **Sun 6:** Newcastle v Sunderland, Everton v Fulham (14:00), Tottenham v Arsenal 16:30. **NFL Sun 6 / Mon 7:** 13 games (18:00, 21:05, 21:25, 01:20 UTC), plus SEA v DAL Tue 8 01:15. Next weekend (12–15 Dec): 9 EPL + 14 NFL. | `10_live_check.out` |
| Booking price | **0 TxL** for EPL and NFL (quotes for 4 fixtures). Bought 50 devnet TxL for 0.05 mock USDT anyway. | `13_quotes.out` |
| Live feed granularity (Man City v Leeds, Chelsea v Palace snapshots) | Per-event records: goal, corner, yellow_card, shot, free_kick, throw_in, substitution, injury, VAR, additional_time, halftime_finalised, game_finalised. **Match clock** (seconds) on each record. **Possession team plus safe/attack/danger/high-danger possession states.** Full `Stats` map (keys 1–8, ×1000 per period). Coventry v Ipswich: **1 075 records, 38 action types**. | `12_snapshot.out`, `14_hist.out` |
| Feed lag | The latest record trailed wall-clock by about 2 min. This matches the 120 s devnet delay (`ScoresDelay` reports 0, but the observed lag is about 120 s). | `12_snapshot.out` |
| **Real proof → `true`, direct** (unpatched devnet program) | **Coventry 2–0 Ipswich** (18146921, `game_finalised` seq 1073): HOME `true`, DRAW `false`, AWAY `false`, "HOME && goal before HT" `true`. **Man City 2–0 Leeds** (18147069, tonight, seq 968): same pattern. E.g. tx `3wxbbqE3…` (home win = true). | `15_validate_real_*.out` |
| **Real proof → `true`, via CPI** (our `cpi-probe` deployed on devnet as `Wgp3fuJDAUTCzjMBhnLTspJFAqqasZmD18noN7QstYM`, PDA `8rR5mey2…` as `user`/`payer`) | `book_fixture`, `validate_fixture_for_tree`, `validate_stat_v4` and `close_worker_ticket` **all via CPI**. The probe logs `CPI ok, return data from txoracle = [1]` for home win and `[0]` for draw/away, on both fixtures. E.g. tx `9seDyEJf…` (Man City home win via CPI): `returnData` is `AQ==` (true) from our program. | `16_validate_cpi_*.out`, `19_checks.out` |
| Settlement latency | Man City v Leeds `game_finalised` Ts 21:21:59. The proof was served **and its 5-minute root was on-chain at 21:27:18 (+5 min 19 s)**. Expect about 5–8 min after the whistle (plus the 2 min devnet feed delay). | `18_poll_18147069.out` |
| Validations per booking | **Not limited.** 7 validations ran per fixture per wallet; `validations_remaining` stays 1 (not decremented). | `19_checks.out` |
| Cost / size | `validate_stat_v4` via CPI: **344k CU** (direct 337k), fee 10 000 lamports. Tx is **1 519 bytes** (V2 payload has a 512-byte zero-mask), so it **needs the "version 1" large tx format** (`@solana/kit` `createTransactionMessage({version: 1})`). Legacy/v0 (1 232 B) can't carry it. That leaves about 1M CU headroom in the same tx. | `19_checks.out` |
| **Security finding: phase must be checked** | Proofs are also served for **in-running** records. Seq 412 (goal, H1) leaves carry `period: 2`, seq 479 (HT) `period: 3`, final seq 968 `period: 100`. The predicate passes on any of them. **Our resolver must require `leaf.stat.period == 100`** for full-time markets (2 = H1, 3 = HT, for in-play markets). Otherwise someone could settle "home win" with a mid-match proof. | `19_checks.out` |
| Devnet SOL used | 0.5 → 0.354 SOL: probe deploy ~0.09, PDA funding 0.05, plus fees. No mainnet spend. | |

**Updated verdicts:** coverage of EPL and NFL is **GREEN**. UCL and La Liga are **RED** on the free devnet bundle. Settlement via CPI (#7) is **GREEN**. Access (#5) is **GREEN** (free, 0 TxL booking). Latency (#4) stays AMBER for in-play (2-min feed delay), but full-time settlement is about 5–8 min.

### Earlier blocker, now resolved: the Andorra Telecom gambling filter
Earlier the same day, Andorra Telecom's FortiGate "Gambling" web filter blocked every `*.txodds.com` host, as well as `polymarket.com`, `gamma-api.polymarket.com` and `www.betfair.com`. The block page said "Categoria: Gambling … Pots anular aquesta protecció des de l'espai client del portal d'Andorra Telecom". The account holder turned it off.
**Live-test risk remains:** testers on Andorra Telecom with the default filter will be blocked from gambling-categorised domains, which may come to include our app. Test from an Andorra Telecom phone before Saturday; otherwise use mobile data or another carrier. The user is in **Andorra, not the UK**.

## Verdicts

| # | Capability | Verdict | One-line reason |
|---|---|---|---|
| 1 | Product exists on Solana, programs live, layouts known | **GREEN** | Both programs are executable. The pricing matrix and daily Merkle-root PDAs were decoded on devnet and mainnet. |
| 2 | Coverage: EPL Sat 5 Dec and NFL Sun 6 / Mon 7 Dec | **GREEN (EPL, NFL) / RED (UCL, La Liga)** | Live `fixtures-schedule`: EPL 50 and NFL 58 bookable fixtures for 2–15 Dec, including all of this weekend. UCL and La Liga are not in the free devnet bundle. ~~Docs and pricing put NFL, Premier League (comp 8) and MLS in the free bundle. The live `fixtures-schedule` call for this weekend could **not** be run: the ISP filter blocks the API (see UPDATE).~~ |
| 3 | Granularity (live events) | **GREEN** | Live data confirmed: match clock, possession and danger states, goals, cards, corners, shots, VAR. Docs-based notes follow: ~~Soccer: goals, yellow cards, red cards, corners per participant, split by H1, HT, H2, ET1, ET2 and penalties (keys 1–8 + period×1000). Typed events include Goal, Penalty, RedCard and CornerKick. NFL: score per quarter, phases Q1–OT. **No xG** (possession *is* in the live feed) `game_finalised` record (status and period 100) is the settlement marker.~~ |
| 4 | Latency / update frequency | **AMBER** | The devnet free tier has a **120 s data delay**. Mainnet tier 1 has a 60 s delay. The "real-time tier 12" in the docs is **not** in the on-chain mainnet pricing matrix (only rows 1–6). Proof roots are anchored **per 5-minute UTC slot**, so a settlement proof is available about 5–10 min after the final whistle. |
| 5 | Access & cost | **GREEN** | Free tier activated on devnet. Booking quotes are 0 TxL for EPL and NFL. ~~Free (service level 1, `price_per_week_token = 0` on both networks), with no rate limits per the FAQ. It still needs an on-chain `subscribe` tx (devnet SOL), then a wallet-signed token activation. On-chain validation also needs a per-fixture `book_fixture` paid in TxL. Devnet TxL comes from TxODDS's mock-USDT faucet. Devnet SOL is now funded. **Blocker: Andorra Telecom's ISP "Gambling" filter blocks `*.txodds.com` from this network.**~~ |
| 6 | ToS for our use | **AMBER** | Licence is for "internal business purposes" only. 6.1(b) forbids "publish or disseminate Data publicly", and 6.1(a) forbids redistribution. The FAQ says commercial use of the free tier is fine. Get a written OK for a public hackathon demo. |
| 7 | **Our Anchor program can verify a TxODDS score proof via CPI** | **GREEN (proven on devnet with real proofs)** | Real `true`/`false` via CPI from our deployed probe (PDA signer) on Coventry v Ipswich and Man City v Leeds. See UPDATE 3. Earlier localnet notes: ~~Our own program CPI'd into the **actual devnet txoracle binary**, with a PDA as `user` and `payer`. The PDA signer, the PDA-keyed `fixture_ticket`, and the Ed25519 co-signature introspection all worked. A forged signature was rejected (6083). A missing sig ix was rejected (6081). The program has no `sol_get_stack_height` CPI guard. Not yet shown: a `true` return with a real proof.~~ |
| 8 | Interface stability | **AMBER** | The devnet program was **redeployed today** (slot 528 632 550, about 1 h before testing). The binary has undocumented "intentbook" instructions. Legacy `validate_stat` was removed, which broke the only public CPI integration (XaidenLabs). Pin IDL v1.5.17. |
| 9 | Trust model | AMBER (acceptable) | One TxODDS key (`7z4Le9…` on mainnet) posts the roots and is the program upgrade authority. A backend key co-signs every proof. This is "verifiably from TxODDS", not decentralised. Fine for a demo; say so in the pitch. |
| 10 | Alternatives | see §6 | Switchboard is dead (confirmed). Pyth has no sports feeds. Chainlink on Solana is enterprise only (it powers world.xyz, one of the judges). No UMA-style oracle on Solana. |

## 1. What TxODDS offers on Solana

- **Product:** TxLINE, a hybrid sports-data API plus an on-chain Merkle-root oracle (Anchor program `txoracle`, IDL v1.5.17). Docs: https://txline.txodds.com/documentation/quickstart. Repo: https://github.com/txodds/tx-on-chain (last push 27 Nov 2026).

| | Devnet | Mainnet |
|---|---|---|
| Program | `6pW64gN1s2uqjHkn1unFeEjAwJkPGHoppGvS715wyP2J` | `9ExbZjAapQww1vfcisDmrngPinHTEfpjYRWMunJgcKaA` |
| TxL mint (Token-2022) | `4Zao8ocPhmMgq7PdsYWyxvqySMGx7xb9cMftPMkEokRG` | `Zhw9TVKp68a1QrftncMSd6ELXKDtpVMNuMGr1jNwdeL` |
| Backend co-sign key | `Ah5xwzHxRYBBV3BWHDCHdfzQJfBehzGQcc7A9QX1DLUB` | `54Wot8oX53yKTtfoJwMc8RHrsqL1p6WC71devAoB1GGT` |
| API / guest JWT | `https://txline-dev.txodds.com/api/`, `/auth/guest/start` | `https://txline.txodds.com/api/` |
| Upgrade authority | `4oFJ329D…` | `7z4Le9er…` (also signs `InsertScoresRoot`) |

- **How data is published:** TxODDS computes Merkle trees over score, odds and fixture batches. It posts **one 32-byte root per 5-minute UTC slot** into daily PDAs (`daily_scores_roots` / `daily_batch_roots` with seed + epochDay u16 LE). Fixtures use `ten_daily_fixtures_roots`. Each account is 9 232 B: an 8 B discriminator, an 8 B header, and 288×32 B slots. The data itself is delivered off-chain over REST and SSE (`/api/scores/stream`, `/api/odds/stream`). Proofs are fetched from the API and come back **signed by the backend key**.
- **On-chain verify flow (V4):** first `book_fixture` (once per wallet per fixture, paid in TxL, creating a `fixture_ticket`). Then three separate txs:
  1. `validate_fixture_for_tree` stages a `worker_ticket` holding the verified sub-root.
  2. `[Ed25519 verify(backendKey, sha256(borsh(payload)))]` + `validate_stat_v4(workerId, payload, strategy)` returns a `bool` in return data.
  3. `close_worker_ticket`.

  The strategy is a predicate DSL over the requested stat keys, e.g. `Binary{idxA, idxB, Subtract, >0}` = "home won".
- **Granularity:** see the soccer, NFL and basketball feed docs. Every stat is keyed as base key + period×1000 (soccer) or quarter×10000 (NFL). "Goal before HT" = keys 1001+1002 > 0 on the HT record; "home win" = key1 − key2 > 0 on the `game_finalised` record.

## 2. Raw evidence

### 2.1 On-chain reads (`run/spike/01_read_onchain.js` → `01_read_onchain.out`)
```
=== devnet program 6pW64gN1… (idl v1.5.17)   executable: true
pricing_matrix B4hHn1Fp…  row {"row_id":"1","price_per_week_token":"0",...,"league_bundle_id":"1"}
daily_scores_roots day=20789 5TqtBDE2… -> exists, 9232 bytes, owner ok=true
=== mainnet program 9ExbZjAa…   executable: true
pricing_matrix HPjtXsXR…
  row 1 price 0 (free bundle) | row 2 125000/wk (-10 leagues) | row 3 187500 | row 4 250000 | row 5 312500 | row 6 625000 (all)
last writes to today's scores root: 06:45:10 06:40:10 06:35:11 06:30:09 ...   <- every 5 min
```
Mainnet scores-root slot fill (`08_root_slots.out`) tracks match windows:
```
2026-11-29 filled 240/288 slots: 00:00-07:30, 11:20-11:30, 11:35-12:50, 12:55-24:00
2026-11-30 filled  89/288 slots: 00:00-04:35, 21:05-21:40, 21:45-24:00
2026-12-01 filled 174/288 slots: 00:00-06:00, 15:05-19:20, 19:35-19:45, 19:50-20:50, 20:55-24:00
write tx 2026-12-02T06:45:11Z Instruction: InsertScoresRoot signer 7z4Le9errcNrwBqVMJaSHdadMHRV5YTvXpFZKcmeKrCf
```

### 2.2 API without a token
```
$ curl -X POST https://txline-dev.txodds.com/auth/guest/start      -> 200, guest JWT (role=guest)
$ curl -H "Authorization: Bearer $JWT" .../api/fixtures-schedule  -> 403 Missing API token
  (same 403 for fixtures/snapshot, scores/snapshot/{id}, odds/snapshot on both hosts)
```
An API token needs an on-chain `subscribe` tx:
```
requestAirdrop (api.devnet.solana.com) -> {"code":410,"message":"The RPC faucet is closed on this cluster. Request test SOL at https://faucet.solana.com"}
```
The acca and pmamm spike wallets are also at 0 SOL.

### 2.3 CPI test against the real devnet binary (localnet) — `run/spike/04_cpi_tests.out`, `06_cpi_true.out`
Method:
1. Ran `solana program dump` on the devnet program.
2. Replaced the backend co-sign pubkey (compiled in as `lddw` immediates at 5 sites) with a local test key.
3. Loaded the patched binary at the **same program ID** on `solana-test-validator`.
4. Injected `FixtureTicket` / `WorkerTicket` accounts for our PDA.
5. Called it via `cpi-probe`. This is a 30-line native program that `invoke_signed`s as PDA `["resolver"]` and reads `get_return_data()`.
```
T2 CPI via probe (PDA user), Ed25519 by backend key immediately before probe ix
  Program Wgp3…(probe) invoke [1]
  Program 6pW64…(txoracle) invoke [2]
  Program log: Instruction: ValidateStatV4
  AnchorError ... validate_stat_v4.rs:159 InvalidFixtureSubTreeProof (6022)    <- got past signer, fixture_ticket, Ed25519 checks
T4 CPI via probe, Ed25519 signed by an imposter key
  AnchorError ... utils.rs:540 InvalidOracleSignature (6083)                   <- co-sign enforced under CPI
T5 CPI via probe, no Ed25519 instruction
  AnchorError ... utils.rs:518 InvalidSignatureProgram (6081) Left: ComputeBudget111…  <- reads the top-level ix *before ours*
T6 CPI validate_fixture_for_tree with PDA payer
  Program 1111…(system) invoke [3] success                                     <- PDA paid for the worker_ticket
  ConstraintOwner on daily_merkle_roots (root acct not cloned locally — expected)
06: empty fixture_proof with event_stat_root == cached_root passes 6022; then InvalidProofPath (6078)
```
Static scan of the binary (murmur3 syscall hashes): `sol_set_return_data`=1, `sol_invoke_signed_rust`=1, **`sol_get_stack_height`=0** (no CPI guard), `sol_get_processed_sibling_instruction`=0.

What remains unproven: a `true`/`false` return through CPI with a **real** TxODDS proof. I could not build a valid stat-tree proof locally because the leaf and multiproof layout is undocumented, and real proofs need an API token. Reading return data after a CPI is standard runtime behaviour, and our probe already logs it.

### 2.4 Doc and implementation discrepancies to watch
- The docs say a bad proof "returns false, does not fail the tx". In practice a bad proof **errors** (6022/6078). Only a predicate that fails returns `false`.
- The docs say validations per booking are unlimited. Against that: `FixtureTicket.validations_remaining: u32`, the IDL const `VALIDATIONS_PER_BOOKING = 1`, and the commit "Update validation credit handling to single units" (24 Aug). **RESOLVED on devnet:** 7 validations per booking worked, and `validations_remaining` is not decremented.
- Real-time tier 12: in the docs, but not in the mainnet on-chain pricing matrix.
- FAQ says "free = World Cup only"; tier docs and pricing say NFL + EPL + MLS are free. The FAQ looks stale.
- The `.mdx` schedule lists fixtures only through September. December availability is only discoverable through `GET /api/fixtures-schedule` (EPL CompetitionId **8**, NFL **500001**).
- The only public CPI integration (XaidenLabs WC-2026 "whistl") CPIs into the **removed** legacy `validate_stat` (no booking or co-sign). It never ran a `settle_pact` on devnet (10 txs, none settle). Don't copy it.

## 3. Access steps (do today)
0. **HUMAN (new blocker): unblock `*.txodds.com`.** Turn off Andorra Telecom's "Gambling" protection (client portal or app, or phone 115), or run step 2 from another network. See the UPDATE section at the top.
1. ~~HUMAN: get devnet SOL.~~ **Done.** `JCTTb17t4QK1qmwFoftSnmkWHPvjCw8ZDyFfSCt4W42y` holds 0.5 devnet SOL (keypair: `spikes/txodds/run/_keys/devnet-wallet.json`).
2. Then run the live check (about 2 min). It subscribes to the free tier, caches the token, lists this weekend's EPL and NFL fixtures with their `ScoresDelay`, pulls historical scores and a `stat-validation-v4` proof for the latest finished match, and gets a booking quote:
   ```
   cd .context/spikes/txodds/run && TOKEN_MINT_ADDRESS=4Zao8ocPhmMgq7PdsYWyxvqySMGx7xb9cMftPMkEokRG \
   ANCHOR_PROVIDER_URL=https://api.devnet.solana.com ANCHOR_WALLET=_keys/devnet-wallet.json npx ts-node spike/10_live_check.ts
   ```
3. Run `examples/devnet/scripts/request_devnet_usdt.ts`, then `purchase_tokens_usdt.ts`, for devnet TxL. Then run `V1_stat_validation_v4.ts` on a finished EPL fixture to get a real top-level `true`. Repeat through `cpi-probe` deployed on devnet. This closes the last AMBER on #7 and tests `validations_remaining`.
4. **HUMAN: email hello@txodds.com or join https://discord.com/invite/txodds.** Ask three things:
   - (a) written OK to show TxLINE scores publicly in a hackathon demo (ToS 6.1(b));
   - (b) whether CPI into `validate_stat_v4` and `book_fixture` from a PDA is supported, and what `validations_remaining` means;
   - (c) whether real-time or lower-delay devnet access is possible for Sat 5 Dec. They ran a $50k Solana World Cup hackathon with fees waived, so they are likely to help.
5. Decision for the human: reading the **mainnet** feed (60 s delay instead of 120 s) needs one tiny mainnet `subscribe` tx (about 0.003 SOL). That conflicts with "devnet only", so it's your call.

## 4. Recommended settlement design

**Resolver program** (Anchor; our PDA `resolver` = pm-AMM `market.authority`):

1. `create_market(fixture_id, market_kind, params)` stores `{fixture_id, kind, threshold/baseline}` and CPIs pm-AMM `initialize_market` with the authority set to our PDA. Opening price comes from TxODDS StablePrice odds; the off-chain keeper supplies it.
2. `book(fixture_id)` is run by the keeper once per fixture. It is `[Ed25519(backend, quote)]` + our ix, which CPIs `book_fixture` with `user = PDA`. The quote must be requested with `pubkey=<PDA>`. Our PDA holds a TxL Token-2022 ATA.
3. `stage(fixture_id, payload)` CPIs `validate_fixture_for_tree` with `payer = PDA`. This is tx 1.
4. `settle(market, claimed_outcome, stat_payload)` is permissionless (tx 2): `[ComputeBudget(1.4M)] [Ed25519(backend, sha256(borsh(payload)))] [settle]`. Inside `settle`:
   - **Our program builds the strategy itself** from `market.kind` + `claimed_outcome`. For 1X2: home = k1−k2 > 0, draw = k1−k2 == 0, away = k1−k2 < 0. In-play: "goal before HT" = k1001+k1002 > 0; "over N" = k1+k2 > N. The settler cannot choose the predicate.
   - It checks `payload.leaves[*].stat.key` equals the expected keys and **`stat.period == 100` for full-time markets**. This is a hard requirement: devnet test showed proofs for in-running records (period 2/3) validate too. and that the `fixture_ticket` PDA was derived from `market.fixture_id`.
   - It CPIs `validate_stat_v4`, then `get_return_data()`, requires `program_id == txoracle` and `data == [1]`, and writes `market.outcome`.
5. `finalize(market)` CPIs pm-AMM `resolve_market` (tx 3). *Measured on devnet: CPI validate = 344k CU, so resolve could fit in the same tx with about 1M CU spare. Keep it separate anyway for simplicity. All txs carrying the V2 payload must use the **version 1** tx format (1.5 KB). Build them with `@solana/kit`; web3.js v1 can't.* It is kept separate so we don't blow the CU budget next to a 1.4M-CU validation. `close_worker_ticket` is folded into the same tx.
6. **Safety valves:** a permissionless `void(market)` refund if not settled within T+24 h. An admin multisig `override` after a dispute window, logged on-chain.

**Fallback if the devnet CPI breaks** (for example a program redeploy, or one validation per booking blocks us):

- **Optimistic + proof.** The keeper proposes an outcome with a bond and a link to a public top-level `validate_stat_v4` tx signature that returned `true`. A 10-minute challenge window follows, then the PDA resolves.
- Instruction introspection alone is **not** enough. A sibling `validate_stat_v4` ix whose predicate fails returns `false` without failing, and our program can't read a sibling's return data.

**Live UI feed:**
- TxODDS SSE (`/api/scores/stream`) is fine for the demo but runs **2 min behind TV on devnet**. In-play micro-markets will be courtsided by anyone watching live.
- Mitigation: open in-play markets only at breaks (HT, quarter breaks), and close them on the event via the keeper (the pm-AMM can't pause).
- Alternatively, pair TxODDS for *settlement* with a lower-latency display feed (see `03-sports-feeds.md`).

**Settlement timing:** the root for a 5-minute slot lands about 5 min after the slot ends, plus the 120 s devnet delay. Expect to settle full-time markets **about 7–12 min after the final whistle**.

## 5. Notes
- My local test dumped and patched TxODDS's public on-chain binary. This was before we accepted the ToS, which forbid reverse engineering (6.1(d)) once you are a User. Keep the patched `.so` local; it is git-excluded. Don't publish it, and don't repeat it after we sign up. Do the real check on devnet with real proofs (step 3).
- The devnet binary has the TxODDS "intentbook" (binary-option trading) instructions, which are not in the public IDL. They are a possible future competitor or partner, not something we depend on.

## 6. Alternatives
| Option | Status | Use for us |
|---|---|---|
| Switchboard | **Dead.** Wind-down announced 19 Sep 2026, support ended 25 Sep. Staff laid off. ([Solana Compass](https://solanacompass.com/news/switchboard-oracle-protocol-shuts-down-giving-solana-defi-six-days-to-migrate), [Crypto Briefing](https://cryptobriefing.com/switchboard-oracle-shuts-down-migration/), [TechFlow](https://www.techflowpost.com/en-US/newsletter/136910)) | None |
| Pyth | Live. Crypto, FX, equities (NYSE/Nasdaq), commodities. **No sports feeds found.** ([The Block](https://theblock.co/news/web3/2026-11-11-pyth-network-nyse-data-437928)) | None for sports |
| Chainlink on Solana | Data Streams + CRE. Powers **world.xyz** (the Phantom PM, a judge) and ADI Predictstreet / Myriad World Cup markets. Enterprise onboarding. ([The Defiant](https://thedefiant.io/news/defi/world-launches-onchain-prediction-market-on-solana-through-phantom), [Chainlink](https://chain.link/article/results-data-sports-prediction-markets)) | Pitch-deck mention ("same pattern as world.xyz, but permissionless"). Not buildable by 8 Dec. |
| UMA-style optimistic oracle on Solana | None found | Build a minimal one ourselves as the fallback above |
| Off-chain APIs (SportMonks, API-Football, etc.) | Covered in `03-sports-feeds.md` | Display feed only. Settlement would be admin-signed. |
| TxODDS/Solana World Cup hackathon (Jun–Jul 2026) | Fees and token payment were waived for it ([AGB](https://agbrief.com/news/world/25/06/2026/txodds-and-solana-introduce-world-cup-hackathon-to-reshape-sports-data-ecosystems/)) | Evidence that TxODDS supports hackathon builders. Ask for the same treatment. |
