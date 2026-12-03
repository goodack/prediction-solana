# 06 — Perps × Prediction Markets convergence, hedging, Phoenix, AI agents, vaults

Research date: 2026-12-02. Hackathon closes 8 Dec 2026 (21:00 UTC). Angle: what exists where perps and prediction markets (PMs) meet, what is missing on Solana, what Phoenix (a judge) wants, and whether "AI agents trade PMs" is worth building.

> **How reliable this is:** Most 2026 coverage comes from crypto media and marketing blogs. I note conflicts as I go. I also used up the WebSearch budget near the end, so a few threads were not followed up (Jupiter Forecast details, HIP-4 volume, Phoenix's exact geo list). I checked the competitor field only through public GitHub repos created since mid-November 2026. Private entries are not visible.

---

## 1. TL;DR

1. **Perps and PMs are converging at the account and distribution level, not at the instrument level.** Polymarket (Perps, 3 Sep 2026), Kalshi (CFTC perps, 29 May 2026), Hyperliquid (HIP-3 perps plus HIP-4 outcome markets, live 2 May 2026), Decrypt (one Solana "Money Account" for PMs and Phoenix perps) and Solflare (Phoenix perps plus Kalshi-via-DFlow PMs) all put both products behind **one balance**. Nobody ships a real **perp on an event's probability**. Polymarket's Perps lead said it is out of scope, and academic work shows it breaks structurally.
2. **On-chain Solana PM liquidity is thin and fragile.** DFlow's tokenised Kalshi markets have been close to dormant since July 2026. Drift's BET died in the $280–285M Drift exploit (1 Apr 2026). The live Solana-signed route to real PM liquidity is **Jupiter's Prediction API (beta)**, which routes to Polymarket and Kalshi. PREDICT's pm-AMM is **devnet-only** and resolved by an admin.
3. **Phoenix is a perps venue with a distribution strategy.** It has 100+ markets (crypto, ~29+ equities, pre-IPO including Anthropic, commodities), up to 40x leverage, SOL collateral and $5B+ cumulative volume. Its **Rise SDK** (TS/Rust, CPI-capable) and **Flight builder codes** let outside apps earn a fee on order flow they route. Its BD moves (Solflare in-wallet, Decrypt "read the news, trade it") show what it values: **new surfaces that bring order flow**. It does not run PMs.
4. **The hackathon field is already crowded in three lanes.** I found **40+ public repos** built for this hackathon:
   - (a) short-duration SOL/BTC up/down markets on pm-AMM (~15 repos)
   - (b) "hedge your perp with a PM" or "liquidation shield" terminals (~10 repos: AEGIS, ShieldPerp, DeltaShield, GaussPerp, PerpPulse ×2, SolEdge, PulseOdds, Cadence, PerpShield, Ballastline)
   - (c) AI agents that create or trade markets (~6 repos: Khaan, Prophet, Sentinel, Agen Bukti, Mandate, CapMarkets)

   Almost all are **devnet-only**, with mocked perps and admin resolution.
5. **The gap a judge will reward** (given the question "could this be a real product people will actually use?") is **mainnet integration with real liquidity (Phoenix + Jupiter Prediction) plus a real distribution or monetisation wedge**. That plays straight to a DAZN monetisation/growth background.

---

## 2. Landscape: where perps and PMs meet (late 2026)

### 2.1 Venue-level convergence (same account, separate instruments)

| Venue | What shipped | Event-probability perps? | Notes |
|---|---|---|---|
| **Polymarket Perps** | Launched 3 Sep 2026 (beta from May/July). Up to 20x. Crypto, single stocks, RWAs. CLOB, pUSD collateral. Hourly funding | **No.** The Perps Lead was "not sure" about leveraged event contracts and said that belongs to the PM side | One balance covers perps and PMs. The stated end goal is **cross-selling perps and event contracts**, but she has "not yet seen this crossover" in user behaviour. Geo-blocks US/CA plus sanctioned regions. UK not listed for perps. [Oracle interview](https://news.polymarket.com/p/inside-polymarket-perps), [Blockhead](https://www.blockhead.co/2026/09/07/polymarket-launches-perpetual-futures-with-up-to-20x-leverage-across-crypto-stocks-commodities/), [geo](https://docs.polymarket.com/api-reference/perps/geographic-restrictions) |
| **Kalshi Perps** | CFTC approved BTCPERP on 29 May 2026. Crypto, then metals and a US 500 index. 8-hour funding | No | The first US-regulated perps. [Kalshi](https://news.kalshi.com/p/kalshi-launches-perpetual-futures-america), [CoinDesk](https://www.coindesk.com/policy/2026/05/28/u-s-cftc-opens-crypto-perp-door-with-approval-of-first-regulated-firm), [The Block](https://www.theblock.co/news/regulation/2026-05-29-cftc-opens-door-for-crypto-perpetual-future-contracts-in-us-as-coinbase-kalshi-move-forward-403040) |
| **Hyperliquid HIP-3 / HIP-4** | HIP-3 builder perps (since Oct 2025) carry >40% of HL perp volume. HIP-4 **outcome markets** live since 2 May 2026: fully collateralised 0/1 contracts on the same HyperCore engine, validator-resolved, no dispute window | HIP-4 is binary, not perps. An "Event Perpetuals" proposal is mentioned by Jsquare but unconfirmed | The permissionless HIP-4 stake is reported as **1M HYPE** (Sygnum) **or 500K** (coinarticle). [crypto.news](https://crypto.news/hyperliquid-hip-3-and-hip-4-explained/), [Sygnum](https://www.sygnum.com/research/digital-nuggets/digital-nugget-hyperliquid-enters-prediction-markets/), [Jsquare](https://medium.com/@Jsquare_co/jsquare-research-why-exotic-hip-3-markets-dont-work-87c268309db1) |
| **Decrypt (Solana)** | 11 Nov 2026: Phoenix perps embedded in a news site. One self-custodial "Decrypt Money Account" for PMs (Decrypt Predict), swaps, Earn and perps | n/a | Phoenix BD quote: "closes the gap between reading the news and acting on it." [Decrypt](https://decrypt.co/382992/decrypt-becomes-first-news-publisher-to-offer-perps-trading-powered-by-solanas-phoenix), [Solana Compass](https://solanacompass.com/news/decrypt-launches-perps-trading-on-its-news-site-powered-by-solanas-phoenix) |
| **Solflare** | Native Phoenix perps (Aug 2026, 65+ markets). PMs via the DFlow API with Kalshi liquidity | n/a | Solflare is also a hackathon judge. [Solana Compass](https://solanacompass.com/news/solflare-adds-native-phoenixtrade-perps-giving-users-65-leveraged-markets-inside-the-wallet), [DeFi Rate](https://defirate.com/news/prediction-markets-launch-in-solflare-wallet-via-kalshi/) |

**Takeaway:** "One balance, both products" is now table stakes for venues and wallets. Building that as a hackathon project is not novel on its own. What venues have *not* done is the **intelligence and routing layer between the two**: which PM relates to which perp, why it matters to *this* position, and one tap to act.

### 2.2 Perps on probabilities ("event perps"): mostly theory, and hard

- An arXiv paper ([2605.10400](https://arxiv.org/abs/2605.10400), Nechepurenko, May/Jul 2026) replays Polymarket paths and shows that **any leverage >1 on a 0/1 claim produces an account shortfall** when the claim resolves against the holder. It also finds a **funding trilemma** near the 0 and 1 boundaries. Dynamic margin cut drawdowns by only ~5%. A companion taxonomy paper is [2605.10428](https://arxiv.org/pdf/2605.10428), and an SSRN paper models funding tied to a probability index ([Majumdar](https://papers.ssrn.com/sol3/papers.cfm?abstract_id=7646159)).
- Another arXiv paper ([2609.15368](https://arxiv.org/pdf/2609.15368)) confirms that Polymarket Perps have **no** event-probability perp.
- [prediction.perps.com](https://prediction.perps.com/) markets "prediction perps" as a category but is a promotional hub with no verifiable markets.
- **For the hackathon:** a "leveraged perp on election odds" demo will look naive to Phoenix judges, who know liquidation engines. The defensible versions are capped-loss, fully collateralised products, which are really **binary options**. Several entries already do this (PerpPulse "liquidation-free perp options", GaussPerp, StrikePulse).

### 2.3 Solana PM rails: what actually works today

| Rail | Status (Dec 2026) | Composability | Use in a 5-day build |
|---|---|---|---|
| **Jupiter Prediction API** `api.jup.ag/prediction/v1` | **Beta**, live. Routes to Polymarket (default) and Kalshi. Returns an unsigned Solana tx the user signs. JupUSD/USDC deposits, $5 minimum. Has endpoints for events, orderbook, positions, claims, leaderboards, `/forecast`, `/events/scores` | Positions are **PDAs, not SPL tokens**. Jupiter Forecast markets are Token-2022 mints | **Best real-liquidity PM leg on Solana mainnet.** Needs an API key (keyless is 0.5 rps). Blocks US and South Korean IPs. No builder-fee programme documented. [Docs](https://developers.jup.ag/docs/prediction), [build guide](https://developers.jup.ag/docs/guides/how-to-build-a-prediction-market-app-on-solana) |
| **DFlow / Kalshi tokenised** | Volume fell from ~$6.1M (Feb 2026) to **zero daily from Aug 2026**. No PM docs in DFlow's developer index. DefiLlama TVL ~$56 (1 Dec) | SPL tokens | **Avoid**: likely dead or unsupported. [uwuu analysis](https://uwuu.ai/blog/dflow), [DefiLlama](https://defillama.com/protocol/dflow-prediction-market) |
| **PREDICT pm-AMM** (Paradigm pm-AMM) | **Devnet only.** Admin resolution, single-key upgrade authority ("not mainnet-grade") | SPL YES/NO plus LP | Needed for the $1k Spark bounty, but **~25+ entries already use it**. [Repo](https://github.com/sparkfun-labs/pm-amm) |
| **Drift BET** | **Dead.** Drift was exploited for ~$280–285M on 1 Apr 2026 (social engineering, durable-nonce admin takeover). One aggregator reports a rebrand to "Velocity DEX" as a perps-only relaunch, unverified | — | Avoid. [The Block](https://www.theblock.co/news/regulation/2026-04-01-solana-trading-platform-drift-exploited-at-least-200-million-396107), [Bloomberg Law](https://news.bloomberglaw.com/financial-accounting/solana-based-defi-project-drift-hit-by-285-million-exploit), [agentbets (unverified)](https://agentbets.ai/marketplace/drift-bet/) |

Macro context from [Robin Markets Q3 2026](https://robinmarkets.substack.com/p/the-state-of-prediction-market-defi-f42), an interested party:
- PM open interest across the sector is ~$2.1B, but **on-chain OI is only ~$370M and shrinking**.
- Polymarket's international share of OI fell from 56% to ~16%.
- Kalshi's Solana tokens hold negligible balances.
- **No Solana PM-DeFi project is listed.**
- Venues are absorbing DeFi's value propositions: Kalshi pays 3.5% and Polymarket 3.25% yield on positions.
- Its directory has **no third-party entries** for "perps on PMs", aggregators, agents or indices.

---

## 3. Phoenix (judge): product, SDK, and what they would like to see

**Product.** Phoenix Perpetuals by Ellipsis Labs (CEO Eugene Chen) was unveiled at Breakpoint 2025. The original spot CLOB continues as "Phoenix Legacy".
- **Timeline:**
  - Jun 2026: mobile browser access and equity perps
  - Aug 2026: ~29 equity perps; Solflare integration
  - Sep 2026: SOL accepted as collateral at 80% weight
  - mid-Oct 2026: pre-IPO perps, including Anthropic
  - 11 Nov 2026: Decrypt integration
  - Nov 2026: 100+ markets and $5B+ cumulative volume
- **Up to 40x leverage.** Taker fee 3.5 bps, maker fee 0.5 bps.
- **Planned:** a native mobile app and tokenised equities as collateral.
- **Not available in the US or sanctioned jurisdictions**, per the docs. The UK appears to be allowed (moderate confidence).

Sources: [Solana Compass project page](https://solanacompass.com/projects/phoenix), [SOL collateral](https://solanacompass.com/news/phoenix-trade-enables-sol-as-native-collateral-for-perpetual-positions), [Crypto Briefing roadmap](https://cryptobriefing.com/phoenixtrade-mobile-app-tokenized-equity-perps/), [docs](https://docs.phoenix.trade).

**Architecture.** [devrels.xyz](https://devrels.xyz/articles/phoenix-perpetuals)
- FIFO CLOB plus **"spline" liquidity**: market makers publish curves (~600 CU per update versus ~300k CU for a full ladder refresh).
- Crankless settlement.
- Mark price blends the oracle, the Phoenix book and external perps.
- Liquidation runs book, then backstop, then ADL.

**Developer surface.**
- **Rise SDK:** `@ellipsis-labs/rise` (TS) and `phoenix-rise` (Rust). [Docs](https://docs.phoenix.trade/sdk/rise), [repo](https://github.com/Ellipsis-Labs/rise-public)
  - REST `https://perp-api.phoenix.trade` and WS `wss://perp-api.phoenix.trade/v1/ws`
  - Market data, trader-state stores, margin calculator, instruction builders
  - **On-chain CPI support** via Pinocchio examples: `close-position-and-withdraw`, `trader-onboarder`
- **Flight builder codes:**
  - Register a builder trader account, then the builder-registration instruction, and set a fee in bps.
  - Fees accrue as collateral on the builder account and can be withdrawn.
  - **Taker-side only for now.**
  - Embedded wallets are recommended.
  - **Builder onboarding needs no referral code.** Trader activation otherwise needs a referral code (invite codes are retired).
- **No devnet is documented.** Every example points at mainnet. Plan a **mainnet demo with small real USDC**. This is a feature, not a bug, because it differentiates from the devnet-only field.

**What Phoenix would likely love (my inference from their moves and docs):**
1. **New distribution surfaces that route flow with Flight builder codes.** Wallets, news sites, apps and "agent frontends" are explicitly named in builder material. Solflare and Decrypt are the template.
2. **Context-to-trade.** "Read the news → trade it" is their own pitch. A product that connects *events* (which is what PMs price) to Phoenix perps extends that thesis.
3. **Things that make their 29+ equity and pre-IPO perps more usable**, for example earnings and macro event awareness. Equity perps are where Phoenix differs from Jupiter Perps.
4. **Real mainnet usage.** A judge from a live exchange will discount devnet mocks of their own product.

Probably low appeal to Phoenix: yet another perps trading terminal that copies their UI; leveraged event perps that ignore the known failure modes; agents with no distribution.

Existing Phoenix-based entries I found: `itsolaph/ratiofill` (atomic pair fills), `millw14/receipts` (trade calls stamped at Phoenix mark, one-tap copy, scorecards), `ace-coderr/ballastline` (capped-loss commodity hedges, live Phoenix prices).

---

## 4. Hedging: PMs ⇄ perps

**The thesis.** A perp trader carries **scheduled event risk**: FOMC, CPI, NFP, earnings for equity perps, ETF decisions, token unlocks, elections. A PM leg pays out if the event goes badly, so it can cap tail loss or replace stop-losses that slip through gaps. In reverse, a market maker in short-dated binaries can delta-hedge with perps. A Springer paper (2026) formalises **delta-hedging short-term binary PMs with perps**, with Greeks and rebalancing rules ([link](https://link.springer.com/article/10.1186/s40854-026-00992-z)).

**Reality check:**
- **Basis risk is large.** "Fed cuts" being true does not map cleanly to a BTC or SOL move. Earnings beat/miss to an equity move is tighter. PM settlement criteria must be unambiguous ([River Markets](https://www.rivermarkets.com/insights/trading-the-economic-calendar-with-prediction-markets.html)), and monthly CPI/NFP contracts need manual rolls.
- **There is no hard evidence of demand yet.** Polymarket, which has both products on one balance, has *not* seen crossover behaviour. I found no venue offering "event-risk insurance" for perp traders.
- **Liquidation-risk and funding-rate markets** exist only as hackathon toys: PerpPulse funding-flip markets, "liquidation shields" on devnet pm-AMM. No funding-rate swap market exists on Solana.
- **This is crowded in this hackathon.** About ten repos are variations of "event-hedged perps terminal", for example:
  - AEGIS: Velocity perps + pm-AMM. Perp fills fail on devnet because the oracle is stale. The perp and hedge are separate, non-atomic txs.
  - ShieldPerp: "one-click crash insurance… Phoenix + Solflare + World ID", devnet only.
  - Others: DeltaShield, GaussPerp, Cadence, PerpShield, SolEdge, PulseOdds, Basis Terminal, PerpPulse.

  Shared weaknesses: synthetic markets, admin resolution, mocked or paper perps.
- **What would differentiate:** real Phoenix positions read via Rise, **real PM liquidity via Jupiter Prediction** (Polymarket/Kalshi FOMC, CPI, earnings and crypto-price markets), honest hedge sizing that shows basis risk, and a calendar-first UX ("you have 12x NVDA-PERP into earnings in 31h").

---

## 5. AI agents: useful versus hype

**What exists:**
- **Bot share of PM activity:** ~30% of Polymarket wallets reportedly use agents or bots (LayerHub). Automated strategies make up ~15–40% of volume depending on market. Evidence suggests **most bot profit is classic arbitrage or market making, not LLM forecasting** (~$40M arbitrage extracted per an 86M-bet study). Sources: [BlockEden](https://blockeden.xyz/blog/2026/01/25/prediction-markets-polymarket-kalshi-ai-agents/), [PredictReport](https://predictreport.io/blog/The-AI-Trading-Bots-Eating-Prediction-Markets-Alive). Marketing-grade numbers.
- **MCP servers are commoditised:**
  - [shaanmajid/prediction-mcp](https://github.com/shaanmajid/prediction-mcp), archived May 2026
  - [PMXT](https://www.pmxt.dev/mcp), trading-capable
  - [Predictefy](https://blog.predictefy.com/prediction-market-mcp-server), 15+ venues including Hyperliquid
  - [PredictionMarketsPicks](https://predictionmarketspicks.com/mcp), 45 Kalshi tools, EV/Kelly
- **On Solana specifically:**
  - The **Solana Compass "Sol CLI" skill** already gives Claude Code and OpenClaw agents `sol predict` buy/sell/claim through Jupiter ([page](https://solanacompass.com/skills/prediction-markets), May 2026). Solana Compass is the outlet that framed this hackathon's judging question.
  - DFlow ships an agent stack: CLI wallet, hosted MCP, skills, guardrails ([uwuu](https://uwuu.ai/blog/dflow)).
- **x402 on Solana is real and growing.** Solana carries ~49–65% of x402 activity; the Solana Foundation claims 400M+ payments and $100M+ volume. Allium estimates genuine agent-to-agent commerce at only **~$1.6M/month** ([CryptoTimes](https://www.cryptotimes.io/insights/solana-ai-agent-economy-2026-inside-the-31b-race-to-build-cryptos-machine-payment-layer/), [COINOTAG](https://en.coinotag.com/solana-sol-foundation-ai-agents-76-percent-openrouter-token-use)). The only PM-related x402 use found is a promotional game.
- **Hackathon saturation:**
  - The Colosseum Agent Hackathon (Feb 2026) was dedicated to agents.
  - Frontier (Apr–May 2026) winners include Clawpump (agents for swaps, perp arbitrage and PMs) and Peaks (agent-managed portfolios) ([Colosseum](https://blog.colosseum.com/announcing-the-winners-of-the-solana-frontier-hackathon/)).
  - This hackathon already has Khaan Predict, Prophet and Sentinel (agents create and trade pm-AMM markets), Agen Bukti (evidence-trail MM agent), Mandate (on-chain guardrails for PM agents) and CapMarkets (loss caps for agents). The known competitor flashmarkets is machine-created 5-minute markets.

**Verdict.** "AI agent trades/creates PMs" is **oversaturated** and weak against "real product people will use". The edge is unproven, and judges will have seen a dozen.

The parts that *are* useful:
- **Agent as a distribution surface**, i.e. a chat or Telegram front-end that routes flow and earns Flight fees. Phoenix's builder material names "agent frontends".
- **LLM-assisted mapping** of free text (news, a match commentary line, a user's position) to the right market. This is invisible plumbing, not "an agent".
- **Guardrails and limits.** This is a responsible-gambling analogue, but Mandate and CapMarkets already cover it.

Use AI as a feature, not the headline.

---

## 6. Vaults, yield, indices, basis

- **PM DeFi on other chains** ([Robin Markets Q3](https://robinmarkets.substack.com/p/the-state-of-prediction-market-defi-f42)):
  - Lending and leverage against Polymarket positions: Gondor (closed beta), PredMart (TVL ~$26k), Lattica (waitlist), Varla, Positions Finance.
  - Several are discontinued: PolyLend, PolyMargin, Ultramarkets. PolyFund (indices) is winding down.
  - Median annualised volatility across the top 1,000 markets is ~1400%, which makes position-backed credit hard.
- **MM vaults:** XO Market plans "XO Vaults" with a target of 8–10% ([CoinDesk](https://www.coindesk.com/business/2026/04/30/xo-market-bets-on-user-generated-prediction-markets-to-rival-polymarket-and-kalshi)). Vendor claims of 20–50% APY are unverified. Venue yield of 3.25–3.5% sets a hurdle.
- **On Solana**, a vault needs composable PM positions. Jupiter Prediction positions are PDAs and the pm-AMM is devnet-only, so a **real** mainnet PM vault is not buildable in 5 days. A devnet pm-AMM LP vault delta-hedged on Phoenix mainnet cannot be atomic, so it is a simulation.
- **Basis trades** (PM "BTC > $X on date" versus a perp/options-implied probability): `Shijas786/basis-terminal`, SolEdge and PulseOdds already do this on devnet. It is a useful analytics feature, but a crowded headline.
- **PM index products** ("macro basket", "AI-risk basket"): Cesto (Frontier winner) already does thematic baskets of RWAs, PMs and perps.

**Verdict:** Vaults and indices are the right long-term DeFi primitive but the wrong 5-day hackathon bet on Solana. The composable on-chain liquidity is not there, and judges will see a simulation.

---

## 7. What is missing on Solana (opportunity map)

| Gap | Evidence | Buildable in 5 days? |
|---|---|---|
| A **context layer linking events (PMs) to tradable instruments (Phoenix perps)** that any surface can embed | Decrypt built it bespoke. Polymarket wants cross-sell but sees no crossover. No third-party product exists | **Yes**: Jupiter Prediction API + Rise + LLM mapping |
| **Flight-powered distribution for the long tail** (creators, publishers, Telegram, sports and finance media) | Phoenix's BD is 1:1 deals (Solflare, Decrypt). Flight exists, but there is no turnkey embed or revenue-share kit | **Yes** |
| **Event-calendar risk for equity and pre-IPO perps** | Phoenix has 29+ equity perps. Polymarket runs an earnings calendar. No product joins them | **Yes**, with honest basis-risk UX |
| Real on-chain PM liquidity on Solana | DFlow dormant, pm-AMM devnet, Jupiter PDAs | No (structural) |
| Safe event-probability perps | Structural shortfall (arXiv) | No (research-grade) |
| Composable PM vaults and indices | Positions not composable on Solana | No |

---

## 8. Top 3 opportunities

Scoring is 1–5 on four criteria: **Judge appeal** ("real product people will use"), **Buildable in 5 days**, **Novelty** relative to the current field, and **Fit** to a DAZN monetisation/growth + betting product leader.

### #1 "Trade the Story": an embeddable event-to-trade widget with Flight revenue share

**What it is.** A drop-in widget (script tag, React component or Telegram/World mini-app) for publishers, creators and communities:
1. Give it an article URL, a headline or a live-event tag.
2. An LLM extracts entities and events.
3. It shows the **matching PM** (live Polymarket/Kalshi odds via the Jupiter Prediction API) next to the **related Phoenix perp** (e.g. "Fed cuts in Dec? 62%" next to BTC-PERP and US-index perps; "NVDA beats?" next to NVDA-PERP).
4. One embedded wallet and a one-tap trade.
5. Every Phoenix order carries the **publisher's Flight builder code**, and a dashboard shows the publisher's earned fees.

It is the Decrypt model, productised for the long tail: "Stripe for monetising your audience with markets."

**Why it wins:**
- It is Phoenix's own distribution thesis, turned self-serve.
- The demo can run on **mainnet with real trades**.
- It is a clear revenue story: publishers earn per trade instead of per ad impression.

**Risks:**
- The Jupiter API is beta and needs an API key, and it geo-blocks US/KR.
- I did not confirm a Jupiter integrator-fee programme, so PM-side revenue may be zero.
- Flight fees are taker-only.
- It needs mainnet USDC for the demo.
- LLM mapping quality needs curated fallbacks.

| Judge appeal | Buildable | Novelty | Fit |
|---|---|---|---|
| **5** | **4** | **3.5** | **5** |

### #2 "Event Radar": an event-risk guard for Phoenix traders (macro and earnings)

**What it is:**
1. Connect a wallet. It reads open Phoenix positions via Rise (leverage, liquidation price).
2. It overlays the **event calendar**: FOMC, CPI, NFP, earnings for equity perps, pre-IPO news.
3. It pulls the **market-implied probability** for each event from Polymarket/Kalshi via Jupiter.
4. It shows the "event-day liquidation odds" and a sized, honest hedge menu: buy the opposing PM outcome, cut leverage, or set a pre-event reduce-only/conditional order on Phoenix.
5. It sends alerts, e.g. via Telegram.

It enters the crowded "hedge" lane but differentiates on **real positions, real PM liquidity, equity and earnings focus, and explicit basis risk**, where competitors use devnet pm-AMM toys.

| Judge appeal | Buildable | Novelty | Fit |
|---|---|---|---|
| **4** | **3.5** | **3** | **3.5** |

### #3 "Tipster Receipts": verified market calls across PMs and perps, with copy-trade revenue share

**What it is.** Tipsters, creators and analysts post a call: "NO on Fed hike @ 0.18" or "Long SOL-PERP 5x".
- Each call is stamped on-chain at the live Jupiter PM price or Phoenix mark.
- Followers copy in one tap.
- Each copy routes through the tipster's Flight builder code (perps) and any Jupiter referral (PMs, if available).
- Public, tamper-proof scorecards: hit rate, PnL, calibration (Brier score on PM calls).

This is the UK betting tipster/affiliate economy, rebuilt with verifiable track records and on-chain revenue share.

**Overlap:** `millw14/receipts` already does Phoenix-only calls with copy-trade, and MirrorMarkets does social PM on devnet pm-AMM. Novelty comes from spanning PM + perp with calibration scoring.

| Judge appeal | Buildable | Novelty | Fit |
|---|---|---|---|
| **4** | **4** | **2.5** | **5** |

**Recommendation:** #1 and #3 merge naturally. Build the **creator/publisher widget (#1)** and include **verified calls and scorecards (#3)** as the creator's content. Use #2's calendar logic as the event-matching engine. Avoid leading with "AI agent", "event perps" or "vault" headlines.

### Explicitly not recommended (crowded or structurally weak)
- Short-duration up/down markets on pm-AMM (~15 entries plus flashmarkets).
- "AI agent creates/trades markets" (~6 entries plus prior Colosseum winners).
- Devnet "hedge/shield your perp" terminals (~10 entries).
- Leveraged perps on event probabilities (structurally broken per arXiv 2605.10400).
- PM vaults and indices on Solana (no composable liquidity).
- Anything on DFlow-Kalshi tokens (dormant) or Drift BET (dead).

---

## 9. Open questions to verify before committing (Day 1)
1. Phoenix: is mainnet trader onboarding open without a referral code for the builder's own users (builder onboarding with an onboarder signer)? Confirm Flight registration works end-to-end and check UK availability on the live app.
2. Jupiter Prediction API: get an API key; confirm UK access for Polymarket-sourced markets; check whether any integrator or referral fee exists.
3. Is there a Jupiter (or Polymarket) market for each target event type (FOMC, CPI, NVDA earnings) in the demo week? Check the calendar for 2–8 Dec 2026.
4. The Spark $PREDICT bounty ($1k) needs pm-AMM integration. It could be bolted on as a "creator-launched community market" for long-tail events, but the field there is crowded and it is devnet-only.
