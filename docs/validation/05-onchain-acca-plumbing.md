# 05 — On-chain validation: acca program, pm-AMM state reads, plumbing

Date: 2026-12-02. Scope: toolchain, a house-backed accumulator ("acca") program spike against PREDICT pm-AMM, cross-program reads of pm-AMM state, and plumbing (Blinks, RPC, Vercel). Devnet only.
Spike code: `.context/spikes/acca/`. It is gitignored because `.context/` is listed in `.git/info/exclude`, and keys are in `keys/`. Evidence logs are in `.context/spikes/acca/evidence/`.

## Verdicts

| # | Item | Verdict | One-liner |
|---|---|---|---|
| 1a | Toolchain (Agave CLI, Anchor via avm, SBF build) | **GREEN** | Installs and builds work. Most of the friction is first-run platform-tools corruption and Anchor version pinning. |
| 1b | Devnet SOL for agents/CI | **RED** | The public RPC airdrop is **closed** (HTTP 410), the PoW faucet is dry, and the pm-AMM faucet SOL drip is off. **A human must use faucet.solana.com (GitHub sign-in).** |
| 2 | `acca_vault` program (place + settle against pm-AMM) | **AMBER → GREEN once funded** | It builds and the **full e2e passes against the real pm-AMM bytecode** on a devnet-forked validator. The devnet deploy is one command away but needs about 1 SOL. |
| 3 | Reading pm-AMM `Market` cross-program | **GREEN** | Owner check, 8-byte discriminator and fixed Borsh offsets. Validated against **3,023 live devnet markets** with 0 mismatches against the IDL decoder. |
| 4a | Solana Actions / Blinks distribution | **RED (X/dial.to) / AMBER (spec)** | Dialect was acquired by Solana Labs, and dial.to/docs are paused or offline since about 10 Nov 2026. The Actions spec still works server-to-server. |
| 4b | RPC | **AMBER** | Public devnet is fine for reads and sends but has no airdrops. Helius free tier is 1M credits at 10 rps (devnet on the free tier is unclear). OrbitFlare free tier is 10 rps, plus the hackathon week perk. |
| 4c | Next.js + wallet-adapter on Vercel | **GREEN** | pm-AMM's own front (Next 16.2 + wallet-adapter 0.15.x) runs on Vercel (HTTP 200). Packages were maintained as of Sep/Oct 2026. |

---

## 1. Toolchain: install notes and friction

| Step | Command | Result |
|---|---|---|
| Agave CLI | `sh -c "$(curl -sSfL https://release.anza.xyz/stable/install)"` | `solana-cli 4.4.2 (client:Agave)`, 2m19s. Adds PATH lines to `.profile/.zprofile/.bash_profile`. |
| avm | `cargo install --git https://github.com/solana-foundation/anchor avm --force --locked` | `avm v1.2.2`, about 4 min compile. The repo moved from coral-xyz to **solana-foundation/anchor**. |
| Anchor | `avm install 1.2.2 && avm use 1.2.2` | Downloaded a **prebuilt binary in 9 s**. `anchor-cli 1.2.2` is the latest. pm-AMM pins 1.0.1, and its crates resolve fine with 1.2.2. |
| SBF build | `cargo-build-sbf` | Platform-tools v1.57 (rustc 1.95-sbpf). |

Friction log:
1. **First SBF build failed with "only metadata stub found for rlib core" and then "toolchain is corrupted".** Fix: `cargo-build-sbf --force-tools-install`, about 5 min. The likely cause was a platform-tools download interrupted by the network blip.
2. **anchor-spl 1.2.x with `default-features = false`** gives a compile error telling you to pick `solana-v3`/`solana-v4`. Fix: keep the default features.
3. **`anchor build` refuses to run if `Anchor.toml [toolchain] anchor_version` is not installed.** It also **silently switched the active Solana release to 4.1.2** (`✨ 4.1.2 initialized`), because no `solana_version` was pinned. Pin both in Anchor.toml.
4. The `cargo-build-sbf` bundled with the CLI prints a "install latest via cargo" warning every run. It is harmless.
5. `cargo install devnet-pow --locked` fails on modern rustc (old wasm-bindgen). It builds without `--locked`.
6. `solana-test-validator` panicked on port 8000 in use (another process). Use `--rpc-port 18899 --gossip-port 18000 --dynamic-port-range 18001-18040 --faucet-port 19900`.
7. TS: in `@anchor-lang/core` 1.2 under ESM/tsx, `anchor.BN`/`anchor.Wallet` are undefined. Load via `createRequire(import.meta.url)("@anchor-lang/core")`. The npm package is now **`@anchor-lang/core`** (not `@coral-xyz/anchor`). In 1.x the IDL accounts decode with **snake_case** field names (`end_ts`, `winning_side`).
8. Global side effects on this machine: `~/.config/solana/cli/config.yml` is now set to devnet with keypair `.context/spikes/acca/keys/deployer.json`. The active Solana release is 4.1.2, set by anchor. 4.4.2 is still installed.

### Devnet SOL: the real blocker

```
$ solana airdrop 1            -> Error: airdrop request failed ... rate limit
$ curl requestAirdrop (raw)   -> {"error":{"code":410,"message":"The RPC faucet is closed on this cluster. Request test SOL at https://faucet.solana.com"}}
$ curl POST faucet.solana.com/api/request -> "GitHub authentication is required."
$ devnet-pow mine            -> "No faucets found" (and --no-infer needs an airdrop for fees -> fails)
$ POST https://pm-amm-devnet.vercel.app/api/faucet {"wallet":...}
  -> {"ok":true,"amount":1000,"sol":0,"solSkipped":"reserve"}   (x2 wallets)
```
- The pm-AMM faucet **does mint 1,000 mUSDC** (tx `2WrQ95ao…JzJ` to the deployer, `61G2z1V5…2v7Q` to the user) but **does not drip SOL**. Its mint authority `EftrgEw3…` holds 0.476 SOL, which is below its 2-SOL reserve. **Risk:** each new-wallet claim costs it about 0.002 SOL of ATA rent. As every hackathon team drains it, the mUSDC faucet itself could stop. Ask the PREDICT team to top it up, or plan for this.
- faucet.solana.com tells AI agents not to use it and needs GitHub sign-in. **Action for the human (about 2 min):** request devnet SOL for `NTvfYauFNC5eprcTT2jQbKoeFctqk6Hofs1Ewm9KqSR` (the deployer). Then run `.context/spikes/acca/scripts/deploy-devnet.sh`, which deploys, funds the user and runs the same e2e on real devnet.
- Cost: the rent for the 233 KB program on devnet is now **0.603 SOL** (`solana rent 233949`). The whole spike needs about **1 SOL**.
- Other agents' wallets (`spikes/pmamm/*-wallet.json`, `spikes/txodds/run/_keys`) are also at 0 SOL, so this blocks the whole team.

Keys (devnet only, in `.context/spikes/acca/keys/`):
- deployer: `NTvfYauFNC5eprcTT2jQbKoeFctqk6Hofs1Ewm9KqSR`. It is the house admin and the pm-AMM market authority/resolver, and holds 1,000 mUSDC on devnet.
- user: `G4C3TVEDahKHdi4WBqU14hudYAsYEasWyPvPBmB1nbCb`, with 1,000 mUSDC on devnet.
- quoter: `CPJ8nPF5mWvsRGUzSNCcrzkdsLy4BJR6EmdG8KV6vEya`.
- **acca_vault program ID (reserved): `Hkbng3DpNq2rMUpK8ep4SBLVZv6PQuxr1Uyj9vL7qTPU`**. It is not yet on devnet because of the lack of SOL.

## 2. `acca_vault` spike

File: `.context/spikes/acca/programs/acca_vault/src/lib.rs` (about 330 lines, Anchor 1.2.2, 233 KB .so).

Instructions:
- `initialize_house(quoter, market_authority, max_payout, max_legs)` creates the `House` PDA `["house"]` and the SPL vault PDA `["house_vault"]` (mint = mUSDC, authority = House).
- `fund_house(amount)` lets anyone top up the bankroll.
- `place_acca(nonce, stake, sides: bytes, multiplier_bps, quote_expiry)`. `remaining_accounts` holds the N pm-AMM Market accounts.
  - **Quote auth:** the trusted `quoter` key must **co-sign the transaction**. The backend builds the tx, partially signs it as the quoter, and the user's wallet signs. Because the quoter signs the whole message, stake, legs and multiplier are all bound, and the blockhash lifetime plus `quote_expiry` bounds staleness. This is simpler than ed25519-sysvar introspection and is enough for a hackathon.
  - Per-leg checks: the account is a pm-AMM Market (owner + discriminator), **`market.authority == house.market_authority`**, it is not resolved, `now < end_ts`, there are no duplicates, and the side is 1 or 2.
  - **Exposure:** `payout = stake × multiplier_bps / 10_000`, with `payout ≤ max_payout`. **After taking the stake, `vault.amount ≥ Σ open liabilities`**, so the house is always fully collateralised.
  - Creates `Acca` PDA `["acca", user, nonce]`.
- `settle_acca()` is a **permissionless crank**, with `remaining_accounts` = legs in order. It reads each Market. If **any** leg resolved against the user, the ticket is LOST and the stake stays in the vault. If **all** legs resolved for the user, it is WON and the payout goes to the owner's token account (checked `token::authority = acca.owner`). Otherwise it fails with `NotSettleable`. It releases liability either way.
- CU usage: place (2 legs) **17,756 CU**, settle won **13,112 CU**, settle lost **11,292 CU**. There is lots of headroom for 8 legs.

### E2E result: PASS (devnet-forked local validator running the real pm-AMM program)

Setup: `scripts/local-fork.sh` starts `solana-test-validator` with **`--clone-upgradeable-program GV1FMGHRY…` (the real deployed pm-AMM bytecode)**. It also clones Metaplex, the mUSDC mint, our two real devnet mUSDC ATAs (1,000 each) and one foreign devnet market. Then `solana program deploy` of acca_vault and `RPC=http://127.0.0.1:18899 npx tsx scripts/e2e.ts`. Full log: `evidence/e2e-local.log`.

```
pm-AMM market "Acca spike: Home scores next?" 46fux8Na…YX2g  (initialize_market via real pm-AMM)
pm-AMM market "Acca spike: Goal before HT?"   95VX69SP…V5QUB
initialize_house AWFkogKg…ntHA vault HcR1oZF8…gYTjF ; fund_house +300 mUSDC
  OK rejected: wrong quoter co-signer -> BadQuoter
  OK rejected: leg = market from another authority (real devnet market 1a5271tn…) -> UntrustedMarket
  OK rejected: leg = non-pm-AMM account -> NotPmAmmMarket
  OK rejected: duplicate leg -> DuplicateLeg
  OK rejected: payout > max_payout -> ExposureExceeded
  OK rejected: stale quote -> QuoteExpired
place_acca #1 (A=YES, B=NO, 50 @ 3.5x)   place_acca #2 (A=YES, B=YES, 20 @ 4x)
house vault=370 liability=255 open=2 user=930
  OK rejected: settle before any leg resolved -> NotSettleable
(wait > 300 s: pm-AMM minimum market duration)
resolve A=YES ; resolve B=NO   (real pm-AMM resolve_market)
settle_acca #1 -> Won ; settle_acca #2 -> Lost ; double settle -> AlreadySettled
user mUSDC 930 -> 1105 (+175, expected +175) ; house vault=195 liability=0 open=0
E2E PASS
```

**What is proven:** pm-AMM market creation and resolution through the real program. The acca program reads real pm-AMM state cross-program. Quote co-signing, the market-authority whitelist, the exposure cap with full collateralisation, early LOSS settlement and WIN payout from the house vault all work, with correct balances.
**What is not proven yet:** running the same flow on devnet itself (blocked on SOL; `scripts/deploy-devnet.sh` is ready), and the real-wallet signing UX for a quoter-co-signed tx (Phantom/Solflare `signTransaction` on a partially-signed tx). That is standard but untested here.

## 3. Reading pm-AMM `Market` cross-program: GREEN

- `Market` is a plain Anchor `#[account]` (Borsh, not zero-copy), size **443 bytes**, and the PDA is `["market", market_id u64 LE]`.
- Discriminator `sha256("account:Market")[..8]` = `[219,190,213,55,0,227,198,154]` (confirmed in the IDL).
- Offsets used on-chain: `authority` 8..40, `end_ts` i64 at 184, **`resolved` bool at 312, `winning_side` u8 at 313** (0 = unresolved, 1 = YES, 2 = NO), and `name` at 315..379. `group` (GroupMarket attach) is at 381..413.
- Owner check: `account.owner == GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y`. The program ID is the same on devnet and mainnet.
- Evidence (`evidence/read-markets.log`): `getProgramAccounts(dataSize=443, memcmp disc)` on public devnet returned **3,023 markets (2,262 resolved)**. The raw offsets match `BorshAccountsCoder(pm_amm IDL)` for authority, end_ts, resolved and winning_side on **all 3,023 (0 mismatches)**.
- Alternative: `declare_program!(pm_amm)` with `idls/pm_amm.json` gives a typed `Account<Market>`. Raw offsets were chosen because they avoid any IDL/codegen coupling and cost about 0 CU. The layout is append-only by design (the extensions consumed tail padding and `LEN` is unchanged).
- Group legs: `resolve_group_leg` sets the same `resolved`/`winning_side` fields, so acca settlement works unchanged for legs of a multi-outcome GroupMarket.
- **Security caveat (critical):** `initialize_market` is **permissionless** and `resolve_market` is **authority-only**. Anyone can create a market and resolve it themselves. An acca program that trusts any pm-AMM market can be drained. **The program must whitelist `market.authority`** (done here). In production that should be our resolver key or our wrapper-program PDA.
- Resolution timing: `resolve_market` requires `now ≥ end_ts`, and markets need a duration of more than 300 s. An in-play "goal before HT" leg can't settle at the moment of the goal; it settles at `end_ts`. Set `end_ts` to the latest possible decision time and resolve right after. There is **no void path for standalone markets**, so acca needs its own void/refund after `end_ts + grace` (see below).

## 4. Plumbing

### 4a. Solana Actions / Blinks: RED for X distribution, AMBER for the spec
- **Dialect (the Blinks registry, dial.to and the X unfurl path) was acquired by Solana Labs in 2026.** The team now builds Leap. Per Solana Compass (checked 10 Nov 2026), dialect.to and dial.to show "deployment paused by the owner" and docs.dialect.to no longer resolves. My checks today: `docs.dialect.to`, `api.dial.to` and `actions-registry.dial.to` **do not resolve in DNS**, and `dial.to` returns a Cloudflare 403 to curl. The blinks.xyz inspector is a for-sale page.
- The Solana docs still name Dialect's registry as the gate for blinks rendering on X. With the registry gone, **don't plan the growth loop around Blinks unfurling on X**.
- The Actions spec still works as plain HTTP: `https://jup.ag/actions.json` → 200 `{"rules":[{"pathPattern":"/swap/**","apiPath":"https://worker.jup.ag/blinks/swap/**"}]}`, and `GET worker.jup.ag/blinks/swap/SOL-USDC` → 200 with `access-control-allow-origin: *` and a spec-shaped `{icon,label,title,description,disabled,error}` body. Even Jupiter's endpoint now returns `"disabled":true, "Token metadata not found"`, so it is poorly maintained.
- **Recommendation:** make the share link a normal URL (`/m/<match>?slip=…`) with a rich OG image card, plus a wallet deep link (Phantom/Solflare `browse/` universal links). Optionally expose an Actions GET/POST endpoint with `actions.json` (about 1 h of work in Next.js route handlers) as a bonus for Actions-aware clients, but don't depend on it. I could not verify current Phantom/Solflare in-wallet blink rendering from this machine. Test manually if you want it.

### 4b. RPC
- **Public devnet** (`api.devnet.solana.com`): reads, sends and a full `getProgramAccounts` over 3k accounts all worked, but **airdrops are gone (410)**. Fine for development, too flaky for a live demo under load.
- **Helius free tier:** 1M credits/month, 10 req/s (docs effective Apr 2026). Docs conflict on whether devnet is on the Free plan ("Devnet available on Developer and above"). Sign up and verify before relying on it.
- **OrbitFlare:** the public free tier is 10 rps, 1 tx/s, with devnet gRPC. Developer is $49/mo. The hackathon perk ("free Developer RPC for a week") is in the brief and not publicly documented, so claim it through the hackathon page. Use it for the live demo weekend (Sat 5 to Mon 7 Dec).
- Recommendation: use public devnet for development and OrbitFlare/Helius for the demo frontend, behind an env var. Use websockets (`onAccountChange` on the Market PDAs) for live odds instead of polling.

### 4c. Next.js + wallet-adapter on Vercel: GREEN (feasibility only, not deployed)
- pm-AMM's own front `pm-amm-devnet.vercel.app` (HTTP 200) uses **next 16.2.4, react 19.2.4, @solana/wallet-adapter-react ^0.15.39, -react-ui, -wallets, web3.js 1.98**, so this exact stack is proven on Vercel by the protocol we integrate with.
- npm today: wallet-adapter-react 0.15.40 (modified Sep 2026), -wallets 0.19.40 (Oct 2026), next 16.4.6. Peer dependencies are only `@solana/web3.js ^1.99` and `react`.
- The faucet route pattern (server-side key in a Vercel env var) is reusable for our quoter co-signer: a `/api/quote` route builds and partially signs the place_acca tx with `QUOTER_KEY`, and the browser wallet adds the user signature.

## 5. Acca program design recommendation (for the real build)

Keep this spike's shape. It is small, cheap in CU and already tested. Add the following:
1. **Market authority = our in-play wrapper/resolver.** Set `house.market_authority` to the key or PDA that creates and resolves our pm-AMM in-play markets (the TxODDS-backed resolver in the synthesis). This single check is what makes settlement trustless against third-party markets.
2. **Quoter = the backend co-signer** (the Vercel API route). It prices correlation (same-match legs such as "next goal" and "goal before HT" are correlated) and applies the margin. Optional upgrade: an ed25519-signed quote message verified via the Instructions sysvar, so quotes can be cached client-side. This is not needed for the demo.
3. **Risk controls already in place:** `max_payout` per ticket, full collateralisation (`vault ≥ Σ liabilities`) and `max_legs`. Add a per-market liability cap (a `MarketExposure` PDA per leg market) if the demo gets real traffic.
4. **Add `void_acca`:** if any leg is still unresolved at `end_ts + grace` (for example 24 h), refund the stake and release liability. pm-AMM has no void for standalone markets.
5. **Add `withdraw_house(amount)`** (admin) limited to `vault.amount − liability`. Also consider LP shares for a "be the house" vault (the stretch item in the synthesis). The vault math is already in place.
6. **Cash-out (stretch):** the quoter co-signs a `cash_out(acca, amount)` at a price derived from live pm-AMM leg prices. It is the same quote pattern.
7. **Settlement crank:** settle is permissionless, so a tiny cron (Vercel cron or a client on match end) settles tickets. Early-loss settlement frees house liability immediately.
8. Effort estimate: the program is about 0.5 day to productionise (void, withdraw, per-market cap, tests). The TS client and API quote route are about 0.5 day. Devnet deploy is 5 min once SOL exists.

## Reproduce

```
cd .context/spikes/acca
export PATH="$HOME/.cargo/bin:$HOME/.local/share/solana/install/active_release/bin:$PATH"
anchor build                                  # -> target/deploy/acca_vault.so, target/idl/acca_vault.json
npx tsx scripts/read-markets.ts               # task 3 evidence against public devnet
scripts/local-fork.sh &                       # devnet-forked validator with the real pm-AMM
#  airdrop + deploy + RPC=http://127.0.0.1:18899 npx tsx scripts/e2e.ts   (see script footer)
scripts/deploy-devnet.sh                      # once the deployer has ~1 devnet SOL
```

Sources: [Solana Compass: Dialect](https://solanacompass.com/projects/dialect), [Solana cookbook: airdrops & faucets](https://solana.com/developers/cookbook/development/airdrops-and-faucets), [Helius plans](https://www.helius.dev/docs/billing/plans), [OrbitFlare pricing](https://orbitflare.com/pricing), [Blockworks: blinks on X](https://blockworks.co/news/lightspeed-newsletter-solana-blinks-twitter).
