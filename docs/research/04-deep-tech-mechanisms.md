# 04 — Deep-tech mechanisms and infrastructure for Solana prediction markets

Research date: 2026-12-02. Submissions close Tue 8 Dec 2026, 21:00 UTC (~6 days).
Angle: market-maker design, the PREDICT Spark pm-AMM, resolution and oracles, advanced market types, and what is specific to Solana. For each one: can it be a working demo in 5 days?

> **Note on method.** The web-search budget ran out partway through. Later sections (LMSR vs CLOB theory, Token-2022, Blinks) use well-known background plus the sources fetched earlier, and are marked where unverified. Every pm-AMM fact below was checked against the PREDICT docs, the GitHub repo/IDL, or direct RPC queries.

---

## 0. TL;DR

1. **The PREDICT Spark bounty is not judged like the main track.** The official hackathon page ranks its criteria in this order: **Traction (highest weight, "based on on-chain results")**, then *why the pm-AMM*, narrative, depth of pm-AMM integration, product today, and standalone potential. The prize is a $1k *investment* (paid from the $PREDICT treasury, approved by futarchy proposal #002) plus help raising up to $25k on MetaDAO's Backable. No winner is chosen if nothing clears the bar. ([hackathons.solana.com](https://hackathons.solana.com/hackathons/perps-and-prediction-markets))
2. **The bounty is crowded.** About 50 public GitHub repos already target the PREDICT pm-AMM for this hackathon (Section 1.6). Almost all of them are **crypto-price up/down or strike markets resolved by Pyth**, perp-hedge "risk terminals", autonomous agents, or coherence keepers. **None of the repos I found are about sports.**
3. **Real traction on the pm-AMM is close to zero.** A direct `getProgramAccounts` query (2 Dec 2026) found **10 markets on mainnet**, most created by one authority, and **2,922 on devnet** (mostly hackathon noise). Any real, repeated on-chain usage would stand out on the top-weighted criterion.
4. **The pm-AMM was designed for live sports scores.** Paradigm's paper uses a *live basketball game* (the random walk is the score difference) as its main example. It says basketball fits better than soccer because scoring is more frequent. ([Paradigm](https://www.paradigm.xyz/2024/11/pm-amm))
5. **Trustless sports resolution exists on Solana right now.** TxODDS **TxLINE** anchors Merkle roots of sports score data on Solana and exposes an on-chain `validateStatV4` instruction. It has **free tiers covering NFL, Premier League, and MLS** (scores and StablePrice odds; mainnet real-time tier ID 12; devnet tier with a 120 s delay). ([TxLINE tiers](https://txline.txodds.com/documentation/subscription-tiers), [on-chain validation](https://txline.txodds.com/documentation/examples/onchain-validation))
6. **Switchboard shut down** (deprecated 19 Sep 2026, support ended 25 Sep 2026). It told users to migrate to Pyth or RedStone. Do **not** build on Switchboard, even though PREDICT's own ideas list still mentions it. ([Solana Compass](https://solanacompass.com/news/switchboard-oracle-protocol-shuts-down-giving-solana-defi-six-days-to-migrate), [Crypto Briefing](https://cryptobriefing.com/switchboard-oracle-shuts-down-migration/))
7. **Best opportunity:** live sports markets (NFL and EPL this weekend; NBA with a paid tier) on the PREDICT pm-AMM, with **opening odds seeded from TxODDS StablePrice odds** and **resolution proven by TxLINE**. A small resolver program would become `market.authority` through CPI. This gives the strongest "why pm-AMM" story, it is novel within the bounty field, and it fits a former DAZN product leader best.

---

## 1. PREDICT Spark and its pm-AMM

### 1.1 The math (Paradigm, Moallemi and Robinson, Nov 2024)
Source: [paradigm.xyz/2024/11/pm-amm](https://www.paradigm.xyz/2024/11/pm-amm).

- **Model ("Gaussian score dynamics").** A hidden score follows Brownian motion. The YES token pays $1 if the score is above 0 at expiry T, so its price is P = Φ(score / σ√(T−t)), which is a martingale. Price volatility depends only on price and time remaining, not on σ.
- **Uniform AMM.** An AMM is uniform if its **LVR (loss-versus-rebalancing) is a constant fraction of pool value at every price**. CPMM and LMSR both lose a large *fraction* of pool value to arbitrage near 0 or 1, because pool value falls faster than volatility does. The pm-AMM concentrates liquidity around 0.5.
- **Static pm-AMM.** The invariant uses the normal PDF and CDF (φ, Φ) and a fixed liquidity L. LVR per dollar rises as expiry approaches, and the pool bleeds to zero.
- **Dynamic pm-AMM.** Liquidity shrinks on a schedule, **L_eff = L₀·√(T−t)**, so *expected LVR per unit time is constant*. Expected pool value falls linearly, and **expected LP wealth at expiry is about W₀/2** (the rest goes to arbitrageurs, or is released to LPs as tokens during the market's life).
- **Stated limitations.** No invariant removes LVR without fees or MEV recapture. The dynamic schedule may be suboptimal because fee flow tends to rise near expiry. The model fits **basketball better than soccer** and does not fit one-off shocks such as earthquakes. Risk preferences are ignored. The authors' view: such AMMs "may be useful for **bootstrapping passive liquidity** on onchain prediction markets". In other words, the pm-AMM solves cold start and does not replace order books.
- **2026 follow-up.** "Uniform-Loss Automated Market Making for Prediction Markets" (Moallemi, Robinson, Brian Zhu; AFT 2026; [arXiv 2607.17428](https://arxiv.org/pdf/2607.17428), [Dagstuhl](https://drops.dagstuhl.de/entities/document/10.4230/LIPIcs.AFT.2026.14)). It generalises the result to a broad class of win-martingales, proves a **minimax property** (the uniform AMM minimises worst-case relative LVR across prices), and covers dynamic liquidity schedules that hit a target cumulative loss. Useful for the narrative: "provably minimax LP loss".

### 1.2 The on-chain implementation PREDICT ships
Sources: [predict-pm-amm.dev/llms.txt](https://predict-pm-amm.dev/llms.txt), [predict-pm-amm.dev/hackathon.md](https://predict-pm-amm.dev/hackathon.md), [github.com/sparkfun-labs/pm-amm](https://github.com/sparkfun-labs/pm-amm) (MIT), upstream [github.com/Mattdgn/pm-amm](https://github.com/Mattdgn/pm-amm) (47 stars, its own devnet ID `8V87…MZNj`, so do not use that one).

| Item | Fact |
|---|---|
| Program ID (devnet **and** mainnet-beta) | `GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y` |
| Mainnet upgrade authority | `2TBg1fasPKnBczbtJpvD6LmEUxNnCoigTDQHB3VnUpv7` (single key, no multisig; from MAINNET.md) |
| SDK | `@pm-amm/sdk` (0.2.0 in use; 0.3.0 PR open with `quoteSwap` for all 6 directions). Peer deps: web3.js ^1.98, `@anchor-lang/core` ^1.0, spl-token ^0.4. Browsers need a Buffer polyfill. |
| Collateral | Any SPL mint. Devnet mock USDC `3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ`; mainnet Circle USDC. Faucet: `POST https://pm-amm-devnet.vercel.app/api/faucet` gives 1,000 mUSDC per wallet per hour. |
| Invariant | `(y−x)·Φ((y−x)/L_eff) + L_eff·φ((y−x)/L_eff) − y = 0`, with `L_eff = L₀√(T−t)`; price `P = Φ((y−x)/L_eff)` |
| LP model | Reserves shrink over time and release YES+NO to LPs through per-share accumulators (`accrue`, which is permissionless and run by keepers, and `claim_lp_residuals`). Expected LP wealth at expiry is about W₀/2 (simulated 0.518). The program enforces `vault.usdc ≥ max(yes_supply, no_supply)`. |
| Fees | **2% on USDC legs of swaps**, split 50/50 between the **protocol DAO** (`4qXy…8QEph`) and the **market creator**. YES↔NO swaps are free. **LPs get no fee**: their return is curve spread plus released tokens. |
| Instructions (34 in IDL) | Binary: `initialize_market`, `deposit_liquidity`, `swap` (6 directions), `withdraw_liquidity`, `accrue`, `claim_lp_residuals`, `redeem_pair`, `resolve_market`, `claim_winnings`, `suggest_l_zero` (view; CPI-able, which suits auto-LP vaults). Groups (2–32 legs): `initialize_group_market`, `attach_leg_to_group`, `resolve_group`, `resolve_group_leg`, `cancel_group_market`. Commitment vaults (binary, and groups of 2–8 legs). **Bet Vault v2** (`initialize_bet_vault`, `bet_commit`, `launch_bet_vault`, `resolve_bet_vault`, `settle_bet_vault`, `void_bet_vault`, `claim_bet`, `refund_bet`). |
| Resolution | **Admin only.** `resolve_market(signer, market, winning_side)`; the signer must be `market.authority`. **No oracle, no timelock, no dispute.** The only permissionless fallback is `void_bet_vault` (bet vaults only; refunds after a grace period). |
| Limits | Minimum market duration 300 s; `initial_price_bps` 100–9900; minimum commit 1 USDC; names up to 64 bytes. CU budget 400k by default, 1.4M for heavy instructions. |
| Gotchas | Stored reserves are stale, so rescale to `now` before quoting or you get `SlippageExceeded (6007)`. `ix.swap` needs both YES and NO token accounts to exist (error 3012). Public devnet RPC rate-limits, so poll no faster than every 15 s. The protocol DAO address is compiled in (npm 0.1.0 is stale). |
| Known risks (stated in MAINNET.md) | Centralised resolution, single-key upgrade authority, **no third-party audit**, multi-outcome Σp=1 enforced only at seed and resolution (between trades it relies on arbitrage). |
| Mainnet history | Bet Vault v2 and the "entry-side surplus" fix shipped 23 Sep 2026; the vault launch-authority fix shipped 15 Oct 2026. A mainnet scan on 22 Sep found **10 markets**, one of them **"Will France Score First?"**, so the team already thinks in terms of sports. |
| Team and contacts | Mathis (Telegram [@mathis_btc](https://t.me/mathis_btc), GitHub MathisSpark); "Ewan" (EwanSpark) appears as an owner. Issues: [sparkfun-labs/pm-amm/issues](https://github.com/sparkfun-labs/pm-amm/issues). Reference app: [pm-amm-devnet.vercel.app](https://pm-amm-devnet.vercel.app). |

**Composability finding (from the IDL).** In `initialize_market`, `authority` is a writable signer (the payer), and `resolve_market` only needs `signer == market.authority`. So **a program PDA can be the market authority** by CPI-calling `initialize_market` with `invoke_signed`. The PDA must be system-owned and funded for rent; this is standard. That one pattern makes it possible to build **trust-minimised resolution on top of PREDICT without changing their program**: your program owns the market and will only call `resolve_market` once it has verified a proof. It is the "depth of integration" the bounty rewards. Verify it on devnet on day 1.

### 1.3 Who PREDICT is
- $PREDICT raised on **Backable** (MetaDAO's permissionless raise platform, renamed from Futardio on 5 Oct 2026). Spending above the monthly budget is decided by **futarchy decision markets**. The bounty money came from futarchy proposal #002. ([Solana Compass on Backable](https://solanacompass.com/news/metadao-renames-futardio-as-backable-its-permissionless-fundraising-platform-on-solana), [backable.biz](https://backable.biz))
- In practice the bounty is a small seed investment and a route to a Backable raise. The judges want a project that could **become a business built on their AMM**, with **real on-chain usage**. A devnet toy with 2,900 siblings will not stand out.

### 1.4 Their own ideas list (hackathon.md §7)
- Resolution: an oracle adapter (Pyth / ~~Switchboard~~), a dispute window, an AI or multisig resolver. They say resolution "is a great hackathon project".
- Apps: friend bets using a bet vault with a Telegram or mini-app front end, **live sports or event markets**, a market for every GitHub issue or tweet.
- Agents: a market-making or arbitrage bot, news-to-market creation, an LLM trader.
- A multi-outcome coherence keeper. Tooling: indexer, LP dashboards, Python/Rust client.
- Submission: a working devnet URL that anyone can open, ideally with **burner wallets so the jury can trade in one tap**, plus the repo. A video is a bonus.

### 1.5 What "best integration" means, given the criteria
| Criterion (official order) | What wins it |
|---|---|
| **Traction (highest weight, on-chain)** | Real wallets, real trades, repeated sessions, ideally **mainnet USDC volume** (mainnet currently has about 10 markets in total). A cohort of *non-crypto* users (sports fans) is the strongest story. |
| Why the pm-AMM | Use the paper's own fit: **live score-difference markets** (NFL, NBA) that need passive liquidity on many long-tail fixtures where no CLOB market maker will quote. |
| Narrative | "Every game gets a market at kick-off. Odds come from a regulated-grade odds feed and settle on a cryptographic proof of the final score." |
| Depth of integration | A PDA-owned market authority via CPI, `suggest_l_zero` via CPI for sizing, groups for 1X2 (home/draw/away), bet vaults for friend pools, keeper-run `accrue`, and LP residual claims. |
| Product today | A one-tap burner trading UI, live score, a fair-odds badge, and claim on settlement. |
| Standalone potential | A B2B "markets-as-a-widget" for broadcasters and creators. Revenue comes from the 1% creator-fee half. |

### 1.6 Competitive field for the bounty (GitHub, 2 Dec 2026)
Run with `gh search repos "pm-amm"` and similar queries. This is not exhaustive and only covers names and descriptions.
- **Crypto price up/down and strike ladders (about 12+):** flashmarkets (5-min SOL, already a known competitor), StrikePulse, PriceCall, Strike ×3, sol-15min-up-down, ODDSAY, strikebook, cadence, predict-pulse, pulse.
- **Perp-hedge / risk terminals (about 10):** AEGIS, PerpShield, SolEdge ×2, ShieldPerp, GaussPerp, perppulse ×2, DeltaShield, basis-terminal, pm-amm-risk-desk.
- **Agents (about 6):** PulseMarkets, PredictPilot, Prophet, Sentinel, Agen Bukti, hitcap.
- **Resolution / trust (about 4):** **verdict** (bonded disputes judged by World ID jurors), **referee** (re-derive results from 5 exchanges), maxxexee/pulse-markets ("resolution layer, attention index"), Strike (public verifier).
- **Consumer / social (about 8):** Clique (commitment vaults), PartyMarkets (friend markets), MirrorMarkets (copy trading), Meme Market, YesNo ×2, SolOdds, Hackathon Odds, capmarkets (loss caps).
- **Coherence / tooling:** solana-pmamm-keeper, exitplan.
- **Sports: none found** among pm-AMM repos. The only Solana sports-proof project found was XaidenLabs/WC-2026-HACKATHON (P2P escrow and TxODDS proofs from an earlier World Cup hackathon, **not** on the pm-AMM). ([repo](https://github.com/XaidenLabs/WC-2026-HACKATHON))

---

## 2. The market-maker liquidity problem

*Background synthesis; the theory is standard and the pm-AMM specifics are sourced above.*

| Mechanism | How it prices | LP / house economics | Good for | Bad for |
|---|---|---|---|---|
| **LMSR** (Hanson) | Cost function `C(q)=b·ln Σ e^{q_i/b}` | Sponsor's worst-case loss is bounded at `b·ln n`; it is a **subsidy**, not an investment | Many outcomes, guaranteed quotes, thin markets | Fixed `b` means too deep early and too shallow late. Needs a subsidiser; no third-party LPs. |
| **CPMM / FPMM** (Gnosis, early Polymarket) | x·y=k over outcome tokens | LP loss explodes near 0/1 and at resolution, which is near-certain loss | Simple and permissionless | Liquidity is uneven; LPs reliably lose |
| **pm-AMM (dynamic)** | Gaussian invariant, `L₀√(T−t)` | **Uniform, time-constant expected LVR**; about W₀/2 at expiry under the model; on Solana LPs get no swap fee | **Cold start and passive liquidity for many long-tail, score-driven markets**; LP cost can be **forecast in closed form** | Jumpy events (soccer goals, red cards, injury news); one-off shocks; informed in-play flow |
| **CLOB** (Polymarket, Kalshi, Phoenix) | Limit orders | Professional market makers; tight on head markets | Head markets and large size | **Long tail is empty**; needs MMs and incentives per market |
| **Prop-AMM aggregation** (Jupiter Forecast, 4 Jun 2026) | Several proprietary AMMs quote; Jup routes to the best | MM inventory risk stays private | Retail UX | Launched with only 15-minute crypto windows; closed MM set ([Solana Compass](https://solanacompass.com/news/jupiter-launches-forecast-solanas-first-native-prediction-market-with-multi-market-maker-quoting)) |

**Takeaways for the team**
- **Phoenix is a judge and runs a CLOB.** The pitch should be "the pm-AMM is the *liquidity floor* for the long tail; order books win the head". That agrees with Paradigm's own view and avoids a fight with Phoenix.
- **LP economics as a marketing budget (DAZN angle).** With a dynamic pm-AMM, a sponsor seeding W₀ expects to lose about W₀/2 to arbitrage and informed flow by expiry. As market creator it earns **1% of USDC volume**. Break-even volume is roughly **50×W₀**, so $100 of seed needs about $5k of volume. That makes the pm-AMM a **predictable cost-per-engagement tool**: a broadcaster or creator can buy "a live market on every game" with a known expected cost. LMSR offers the same bounded-subsidy framing, but third parties cannot LP into it, and the pm-AMM's loss rate is flat over time, which is better for budgeting.
- **Cold start, done the PREDICT way.** *Commitment vaults* let a crowd fund the seed liquidity, and the YES/NO split of commitments sets the opening price. *Bet Vault v2* lets friends' stakes become the pot, with part of the pot becoming an AMM that outsiders can trade. For sports, the better opening price is the **TxODDS StablePrice implied probability**. That reduces the LVR the first arbitrageur captures, because the market opens near fair value.
- **In-play risk.** A pm-AMM market **cannot be paused** (there is no pause instruction) and has no dynamic fee. Feed latency invites "courtsiding": traders who watch faster than the feed pick off the AMM. Mitigations a wrapper can control: open markets *pre-match and at breaks only* (create a new short-dated market per quarter or half), keep in-play L₀ small, and prefer high-frequency-scoring sports (NBA, NFL) as the paper recommends. *Unverified: Polymarket reportedly delays marketable sports orders in-play; I could not confirm this after the search budget ran out.*

---

## 3. Resolution and oracles: what exists on Solana and what is missing

| Option | Status (Dec 2026) | Notes |
|---|---|---|
| **Switchboard** | **Dead.** Deprecated 19 Sep 2026, support ended 25 Sep | Told users to move to Pyth or RedStone ([Solana Compass](https://solanacompass.com/news/switchboard-oracle-protocol-shuts-down-giving-solana-defi-six-days-to-migrate)). Its PM tutorial (sports-outcome feeds) is now only a reference. |
| **Pyth** | Live | Crypto, FX, and equities prices. The obvious adapter for price markets, which is the crowded part of the bounty field. |
| **TxODDS TxLINE** | Live on Solana mainnet and devnet | Merkle roots of score batches anchored on chain. `validateFixtureForTree` → `validateStatV4(workerId, statInput, strategy)` (preceded by an Ed25519 backend-signature instruction) → `closeWorkerTicket`. Strategy predicates such as "P1 goals > P2 goals" return true or false as return data. The wallet must `book_fixture` once per fixture. Final whistle is `action=game_finalised`, status/period 100. **Free tiers: NFL, MLS, Premier League, World Cup** (scores and StablePrice odds; mainnet ID 1 has a 60 s delay, mainnet ID 12 is real-time, devnet has a 120 s delay). NBA and NCAA stat keys are documented; NBA access probably needs a paid tier or per-fixture TxL booking (1 USD = 1,000 TxL). ([overview](https://txline.txodds.com/documentation/scores/overview), [tiers](https://txline.txodds.com/documentation/subscription-tiers), [basketball feed](https://txline.txodds.com/documentation/scores/basketball-feed), [GitHub txodds/tx-on-chain](https://github.com/txodds/tx-on-chain)) |
| **UMA-style optimistic oracle** | **No native Solana equivalent found** | On Polymarket, UMA disputes passed 1,150 in the first five months of 2026, with a lawsuit and voter-conflict criticism ([pmcrypto.blog](https://pmcrypto.blog/oracle-problem-2026/), [crypto.news](https://crypto.news/how-prediction-markets-resolve-uma-optimistic-oracle/)). One secondary source says Hedgehog uses UMA; that is unverified. |
| **LLM / AI resolvers** | Hackathon-grade only | They need a bonded dispute layer to be credible. The "verdict" entry already does World-ID juror disputes. |
| **Kalshi via DFlow** | Live (Dec 2025) | Kalshi outcomes as SPL tokens. Matching happens off-chain at Kalshi; resolution is Kalshi's (CFTC-regulated) ([QuickNode guide](https://www.quicknode.com/guides/solana-development/3rd-party-integrations/kalshi-prediction-markets-with-dflow)). Relevant to the "bridge" seed idea, covered in file 03. |

**What is missing on Solana:**
1. A **generic, permissionless resolver program** that owns markets on someone else's AMM (here the pm-AMM) and resolves only on a proof: Pyth price, TxLINE stat, or an optimistic bond with challenge. It also needs a **permissionless void fallback** for plain markets (today only bet vaults have one).
2. **Optimistic oracle infrastructure** with bonds, a challenge window, and escalation. It is buildable in 5 days as a minimal version (a bond, a window, and escalation to a multisig), but the reputational and juror layer is not.
3. **Resolution risk as a product**: insurance or "dispute-protected" badges. Interesting, but there is no time to build it.

**TxLINE CPI caveat (important, unverified).** The docs only show *client-side* transactions. Validation needs an Ed25519 signature instruction *immediately before* the validate instruction, which it reads through the instructions sysvar, and it returns its result as return data. Whether *your* program can CPI into `validateStatV4` and read the result is **not documented**. Day-1 spike. Fallbacks, from most to least trustless:
- (a) Your resolver instruction sits in the same transaction and uses instruction introspection to check that the previous top-level instruction was a TxLINE `validateStatV4` with the right fixture, stat keys, and strategy. The catch: it cannot read the return value, so you would encode the outcome in the strategy and rely on the call reverting or the result being checkable. Shaky.
- (b) **Optimistic plus proof**: the keeper proposes an outcome, posting a bond and the TxLINE validation tx signature. Anyone can challenge in a window of N minutes by submitting a contradicting proof. If unchallenged, the PDA resolves.
- (c) A keeper multisig resolves and links the public validation transaction ("verifiable", not trustless).

---

## 4. Advanced market types: feasibility in 5 days

| Type | State of the art | 5-day feasibility | Verdict |
|---|---|---|---|
| **Multi-outcome (1X2, tournament winner)** | pm-AMM groups of 2–32 binary legs. Σp is enforced only at seed and resolution. Coherence keepers already exist in the field. | **High.** It is native to the SDK (`flows.createGroup`, `flows.resolveGroup`). | Use it for soccer 1X2. Show a coherence-drift readout. |
| **Scalar / range ("total points")** | Strike ladders as groups of binary legs (cadence and strikebook do this for crypto) | **High** as a ladder of binaries | A sports "total points / winning-margin ladder" is a good fit for score dynamics |
| **Continuous distribution markets** | Paradigm "Distribution Markets" (Dave White, Dec 2024). Traders move a whole distribution; a market-scoring-rule generalisation ([Paradigm](https://www.paradigm.xyz/2024/12/distribution-markets)). An independent MVP targets Gnosis Chain ([Fior](https://gabrielfior.github.io/projects/distribution-markets/)). | **Low to medium.** It needs a custom program (Gaussian-only parametrisation), and the solvency math is subtle. Not on the pm-AMM, so it does not help the bounty. | High novelty, high risk. Skip, or only demo it off chain. |
| **Conditional / decision markets (futarchy)** | MetaDAO `conditional_vault` and `futarchy` programs (programs repo, **BUSL-1.1**). PREDICT itself is futarchy-governed. | Medium (CPI to MetaDAO's vault), but weak consumer appeal | A "fan futarchy" idea is cute but not a product fans will use this week |
| **Perpetual prediction markets (no expiry)** | Polymarket and Kalshi perps launched in 2026 (secondary sources disagree on dates and leverage) ([Marketplace](https://www.marketplace.org/story/2026/04/22/kalshi-polymarket-to-start-offering-perpetual-futures-markets)); Drift is "exploring" | **Low.** Needs a funding, mark-price, and liquidation engine plus an oracle for "probability" | Too much work for 5 days, and many perp-hedge entries already crowd this space |
| **Leveraged PM positions / lending against outcome tokens** | Gondor (borrowing against Polymarket portfolios, 2026) ([The Block](https://www.theblock.co/news/deals/2026-07-13-gondor-v1-let-users-borrow-against-entire-polymarket-portfolio-408129)). On Solana, early and press-release grade. | **Low.** Liquidating binary tokens near resolution is unsolved, and pm-AMM TWAPs are manipulable | Skip |
| **Micro / in-play markets** (next drive, next quarter) | Solana's 400 ms blocks and sub-cent fees make per-quarter markets viable. pm-AMM minimum duration is 300 s. | **Medium.** Limited by feed latency (free mainnet real-time tier) and by courtsiding risk | Do per-quarter or per-half markets, not per-play |

---

## 5. What is specific to Solana

- **Speed and fees.** Creating a market costs rent for a few accounts (market PDA, 2 mints and metadata, vault), and a swap costs well under a cent, so **"a market on every fixture, every quarter" is economic**. On Ethereum L1 it would not be. This is the clearest answer to "why Solana".
- **Token-2022 hooks.** **Not applicable to the pm-AMM**: its YES/NO mints are created under the classic `Tokenkeg…` program (IDL). Transfer hooks (KYC, geofencing, responsible-gambling limits) would need your own mint wrapper, so they cannot be enforced on PREDICT's outcome tokens.
- **Compressed state.** Not needed at hackathon scale. Market accounts are 443 bytes.
- **MEV / Jito.** Real for in-play: latency arbitrage against the AMM is the main LP cost. Jito bundles let a keeper run `accrue` and resolve atomically. There is no protocol-level protection, which is a reason for short-dated in-play markets.
- **Blinks / Actions.** These would let a market be traded straight from an X post or a chat. *Unverified for Dec 2026*: the search budget ran out before I could confirm current X unfurl support. Treat this as a nice-to-have share link, not a core feature.
- **Burner wallets.** PREDICT explicitly asks for one-tap burner trading, and the SDK kit ships a burner ([predict-pm-amm.dev/burner/](https://predict-pm-amm.dev/burner/)). Solflare (a judge) can be the "graduate to a real wallet" path.
- **Ecosystem context.** Jupiter Predict aggregates Kalshi and Polymarket; Forecast is Jupiter's native prop-AMM PM. DFlow tokenises Kalshi. Phantom has Kalshi-powered markets. The *distribution* layer is crowded; the **long-tail, permissionless, provably resolved** layer is not.

---

## 6. Regulatory flag (important for a former betting executive)

Real-money sports markets on mainnet open to UK or US users are **gambling or swaps activity under most regimes**, whether or not they are on chain. For the hackathon:
- The public demo should be **devnet and play money** (mUSDC through burner wallets). That is what PREDICT asks for anyway.
- Any mainnet "traction" should be a **small, closed, consenting pilot** (team and testers, capped stakes), or a **free-to-play** format where a sponsor-funded LP gives everyone free credits (the "Super 6" model). Ask PREDICT whether devnet usage counts as "on-chain traction". *Their criterion says "on-chain results" and does not say mainnet; this is uncertain.*
- In the pitch, position it as **B2B infrastructure for licensed operators and broadcasters**: "markets-as-a-widget with provable settlement". That turns the DAZN background into credibility and away from a regulatory liability.

---

## 7. Opportunities with a 5-day build plan

### Opportunity A: "Final Whistle": provably settled live sports markets on the pm-AMM
**What it is.** A market for every NFL and Premier League fixture this weekend (NBA if the TxLINE tier allows), opened before the game and per half or quarter:
- **Opening odds** come from the TxODDS StablePrice feed, via `initial_price_bps`.
- **Liquidity** is the PREDICT dynamic pm-AMM. Its size comes from a "sponsor budget" through `suggest_l_zero`, and the UI shows expected LP cost from the closed-form LVR.
- **Settlement** happens when a resolver program (a PDA that is `market.authority`) calls `resolve_market` once a TxLINE `validateStatV4` proof of `game_finalised` is shown.
- **Market types:** soccer 1X2 uses pm-AMM **groups**, NFL uses **binary moneyline** plus a **winning-margin ladder**, and **Bet Vault** gives friends' pools that outsiders can trade.
- **UX:** a one-tap burner, a live score panel (TxLINE SSE), a "fair odds vs market" badge, claim winnings, and a share link.

**Why it wins.**
- Main track: a real user (sports fans) and a real problem (no long-tail liquidity, opaque settlement).
- Why Solana: per-fixture and per-quarter markets are only viable at sub-cent fees.
- PREDICT: the strongest possible "why the pm-AMM" (the paper's own basketball example), deep CPI integration, a sports wedge nobody else in the field is using, and a credible B2B story for a Backable raise.

**Five-day plan.**
- **D1 (Thu 3 Dec):** Get TxLINE devnet credentials. Run `validateStatV4` on a finished EPL or NFL fixture. Spike whether a PDA can call `initialize_market` through CPI, and whether TxLINE validation can be called through CPI. Pick the fallback (Section 3: optimistic plus proof).
- **D2:** Build the Anchor resolver program:
  - `create_fixture_market(fixture_id, stat_strategy, end_ts, price_bps)` calls the pm-AMM init and deposit.
  - `propose_resolution` / `challenge` / `finalize`, or a direct proof check.
  - `void_after_grace`.
- **D3:** Next.js app (burner wallets, SDK `quoteSwap`/`minOutput` helpers, live scores) and a keeper (`accrue`, market creation from the fixture schedule, resolution).
- **D4 (Sat 5 Dec):** Seed EPL Saturday fixtures and invite a real cohort of fans and betting contacts.
- **D5 (Sun 6 / Mon 7 Dec):** NFL Sunday and Monday Night Football markets. Settle on chain. Build a metrics page (wallets, trades, volume, proofs).
- **D6 (Tue 8 Dec):** Video and submission before 21:00 UTC.

**Risks.** The TxLINE CPI pattern is unproven. The NBA tier may not be free. The soccer model fit is weak (mitigate with pre-match-only or small-L₀ in-play markets). Mainnet traction raises regulatory questions (Section 6). TxLINE devnet may lack this weekend's fixtures; check D1. If it does, fall back to the mainnet free tier for data and keep markets on devnet.

### Opportunity B: "Settle": a permissionless resolution layer for the pm-AMM
A generic resolver program and SDK that any pm-AMM app can adopt:
- The PDA owns the market.
- Pluggable adapters: **Pyth price**, **TxLINE sports stat**, and **optimistic bond with challenge window** (escalating to a multisig).
- A **permissionless void and refund fallback** for plain markets.
- An explorer showing each market's resolution proof.

It answers PREDICT's own top "great project" item and their listed #1 risk (centralised resolution). It is weaker on traction and consumer appeal, and resolution entries already exist (verdict, referee, Strike). The best play is to **build B as the engine inside A** and present it as reusable infrastructure.

### Opportunity C: "Sponsored Liquidity": a vault that turns marketing budget into markets
A vault where a sponsor (broadcaster, club, creator, or brand) deposits a budget:
- The vault auto-seeds pm-AMM markets on a schedule. It sizes L₀ with CPI `suggest_l_zero` and sets prices from a fair-odds feed.
- It collects the 1% creator fee and claims LP residuals.
- It reports **expected cost per market (closed-form LVR), realised cost, fees recaptured, unique traders, and cost per engaged user**.

This is the monetisation layer a DAZN-type operator would buy: "a live market on every game for a fixed, predictable budget". It is buildable, because the vault is your PDA acting as LP and creator, and the dashboard is mostly off-chain maths from `@pm-amm/sdk/math` (`expectedDailyLvr`, `simulateLpDeposit`). It pairs naturally with A; alone it lacks a consumer hook.

### Lower-ranked
- Gaussian distribution markets for total points: novel, but off-pm-AMM and risky.
- An LLM resolver with bonded disputes: crowded, and weak on trust.
- Leveraged or perpetual prediction markets: not buildable in time.
- Futarchy for fans: low appeal.
- More crypto 5-minute markets: saturated.

---

## Top 3 opportunities (scored 1–5)

| # | Opportunity | Judge appeal ("real product people will use") | Buildable in 5 days | Novelty | Fit to a DAZN monetisation/growth + betting product leader | Notes |
|---|---|---|---|---|---|---|
| 1 | **Final Whistle**: live sports markets on the PREDICT pm-AMM, StablePrice-seeded and settled by TxLINE proof | **5** | **3** (TxLINE CPI unknown; there is a fallback) | **4** (no sports entries among about 50 pm-AMM repos; the fit comes straight from the paper) | **5** | Strongest main-track and bounty combination. Traction this weekend: EPL Sat 5 Dec, NFL Sun 6 / Mon 7 Dec. |
| 2 | **Sponsored Liquidity vault**: marketing budget into pm-AMM markets, with closed-form cost-per-engagement | 3 | **4** | **4** | **5** (monetisation) | Best as A's business model and B2B story ("markets-as-a-widget"). |
| 3 | **Settle**: a permissionless resolver layer (PDA-owned markets, Pyth / TxLINE / optimistic adapters, void fallback) | 3 | **4** | 3 (some resolution entries exist; sports-proof plus PDA-authority is new) | 2 | Build it as A's engine; it gets "depth of integration" credit. |

**Recommendation:** ship **1**, with **3** as its on-chain core and **2** as the B2B and monetisation narrative and dashboard. Cut 2's on-chain vault first if time runs short.

---

## Uncertainties and things to verify on day 1
- TxLINE: whether `validateStatV4` can be CPI'd (undocumented); whether devnet carries this weekend's EPL and NFL fixtures; NBA access cost; how fresh the StablePrice odds are.
- The pm-AMM PDA-authority pattern: `initialize_market` through `invoke_signed` with a funded system-owned PDA as payer. It should work; test it.
- Whether PREDICT counts **devnet** activity as "on-chain traction". Ask Mathis on Telegram.
- Mainnet market count (10) comes from a dataSize-443 filter on 2 Dec. Older-layout markets, if any, would not be counted.
- Blinks and X unfurl status in Dec 2026, and Polymarket's in-play delay policy: not verified (search budget exhausted).
- Hackathon prize table: the brief says 4th+5th combined is $15.5k; the official page lists 4th $8.0k and 5th $7.5k, which is consistent.

## Key sources
- Hackathon and bounty criteria: https://hackathons.solana.com/hackathons/perps-and-prediction-markets
- PREDICT SDK reference: https://predict-pm-amm.dev/llms.txt · Hackathon kit: https://predict-pm-amm.dev/hackathon.md
- Program repo (MIT): https://github.com/sparkfun-labs/pm-amm (MAINNET.md, doc/bet-vault-v2.md, idl/pm_amm.json) · upstream: https://github.com/Mattdgn/pm-amm
- Paradigm pm-AMM: https://www.paradigm.xyz/2024/11/pm-amm · AFT 2026 follow-up: https://arxiv.org/pdf/2607.17428
- Paradigm Distribution Markets: https://www.paradigm.xyz/2024/12/distribution-markets
- TxODDS TxLINE: https://txline.txodds.com/documentation/scores/overview · https://txline.txodds.com/documentation/subscription-tiers · https://txline.txodds.com/documentation/examples/onchain-validation · https://github.com/txodds/tx-on-chain
- Switchboard shutdown: https://solanacompass.com/news/switchboard-oracle-protocol-shuts-down-giving-solana-defi-six-days-to-migrate
- Backable / MetaDAO: https://solanacompass.com/news/metadao-renames-futardio-as-backable-its-permissionless-fundraising-platform-on-solana · https://github.com/metaDAOproject/programs
- Jupiter Forecast: https://solanacompass.com/news/jupiter-launches-forecast-solanas-first-native-prediction-market-with-multi-market-maker-quoting
- DFlow/Kalshi: https://www.quicknode.com/guides/solana-development/3rd-party-integrations/kalshi-prediction-markets-with-dflow
- Phoenix: https://solanacompass.com/projects/phoenix
- UMA dispute data: https://pmcrypto.blog/oracle-problem-2026/
- Gondor: https://www.theblock.co/news/deals/2026-07-13-gondor-v1-let-users-borrow-against-entire-polymarket-portfolio-408129
