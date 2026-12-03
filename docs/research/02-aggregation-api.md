# 02 — Stress test: unified API / aggregation / smart order routing across prediction markets

Research date: 2026-12-02. Angle: the builder's idea #1, a unified API and routing layer across Kalshi, Polymarket, Limitless, Myriad, Opinion, Manifold and Solana-native venues.

> **Caveat on method.** The research ran out of web searches part-way through, because the budget is shared across agents. Most facts below come from secondary sources: press, blogs, GitHub READMEs and vendor docs. Items marked **[unverified]** rest on one source or on a search snippet. The two things worth checking by hand first are (a) which "World" sits on the judging panel and (b) the current state of the Jupiter Prediction API and World's quote endpoints.

---

## 1. TL;DR verdict

- **A generic "unified API for prediction markets" is crowded, and much of it is being bought out or shut down.**
  - The best-funded attempt, Dome (YC, about $5.2M raised), was acquired by Polymarket in Feb 2026. Its APIs were switched off on 28 Apr 2026.
  - Oddpool raised a $3M seed and then joined Kalshi (Sep 2026).
  - Predexon closed its order router and custodial trading (Jun–Jul 2026), then retired its cross-venue matching endpoints (20 Jul 2026).
  - Verso, a "Bloomberg terminal" for these markets, was offline by Aug 2026.
  - pmxt (open-source, MIT, about 2.2k stars) already gives away a "CCXT for prediction markets" across 15 venues, including a cross-venue Router.
- **Cross-venue arbitrage is mostly a mirage.** Independent datasets show that once contracts are properly matched, spreads after fees are small and rare. Most large "spreads" turn out to be contracts that are not actually the same, or bad data from thin venues.
- **The hard, valuable problem is contract equivalence and resolution risk, not plumbing.** Investors are funding this as institutional reference data (Furnace, $3.5M seed, Oct 2026) and institutional tooling (River Markets, $8.5M seed). This is B2B and slow-moving, so it is a poor fit for a 5-day consumer demo.
- **Solana-specific opening.** Solana's own prediction-market venues are fragmented, young and small:
  - World.xyz sits inside Phantom.
  - Closer runs live sports markets.
  - Jupiter Predict routes Polymarket and Kalshi liquidity, and Jupiter Forecast is native.
  - PREDICT's pm-AMM is the hackathon sponsor.
  - DFlow–Kalshi has been dormant since Jul 2026, and Drift BET has been offline since the Apr 2026 exploit.

  No neutral, embeddable layer lets a wallet, publisher or agent quote and route across these venues with one Solana transaction and earn a fee. The gap is distribution, not data.
- **Recommendation.** Drop the "API for everything" framing. Build a **Solana-native distribution and routing product aimed at a specific surface.** The best fit for an ex-DAZN monetisation lead is sports and media embeds: one-tap trading on the match, best price across Solana venues, a resolution-risk badge, and revenue share for the host. A canonical event registry can sit on-chain as the "why Solana" infrastructure.

---

## 2. Prior art and competitors (status as of late 2026)

### 2a. Unified data and trading APIs and SDKs

| Player | What | Venues | Money / status | Pricing | Notes |
|---|---|---|---|---|---|
| **Dome** (YC) | Unified Kalshi and Polymarket data API | Kalshi, Polymarket | Raised $0.5M (YC) plus $4.7M seed. **Acquired by Polymarket on 19 Feb 2026.** Standalone APIs shut down on 28 Apr 2026. | n/a | Polymarket's first infrastructure acquisition ([crypto.news](https://crypto.news/polymarket-acquires-prediction-market-api-startup-dome/), [cryptonomist](https://en.cryptonomist.ch/2026/02/20/polymarket-acquisition-dome-api/), [docs](https://docs.domeapi.io/)) |
| **Oddpool** (YC) | Search, compare and arbitrage dashboards (normalises Kalshi and Polymarket) | Kalshi, Polymarket (Opinion in the arbitrage scanner) | **$3M seed, then "joins Kalshi" (Sep 2026)** to build institutional data tooling; deal terms undisclosed | Freemium web | Arbitrage table labelled "Demo Data" ([dealroom](https://dealroom.co/news/149005-oddpool-raises-3m-seed-then-joins-kalshi/), [oddpool](https://www.oddpool.com/arb-dashboard)) |
| **PolyRouter** | Unified read-only REST | Polymarket, Kalshi, Manifold, Limitless, ProphetX, Novig, SX.bet | Open beta, no SLA | Free; 100 req/min per docs (10 per a third party) | Standard IDs for sports leagues ([docs](https://docs.polyrouter.io/), [interexy](https://interexy.com/how-to-integrate-prediction-market-aggregators)) |
| **Predexon** | Data API, tick history, MCP server (40 tools), x402 pay-per-call | Polymarket, Kalshi, Opinion, Limitless, Predict.fun (Hyperliquid HIP-4 trading added May 2026) | Custodial trading and Order Router **wound down Jun–Jul 2026**. **Matching endpoints retired 20 Jul 2026 (410 Gone).** DFlow endpoints removed 20 Jun 2026. | Free REST tier; WebSocket from the Dev plan; x402 from $0.001/call in USDC on Base or **Solana** via BlockRun | It built canonical markets, an order router and matching, then removed all three within two months. That is a strong warning signal ([changelog](https://docs.predexon.com/changelog), [pay-per-call](https://predexon.com/pay-per-call)) |
| **pmxt** | Open-source "CCXT for prediction markets" (Python and TypeScript), hosted mode, MCP server | 15+: Polymarket, Polymarket US, Kalshi, Limitless, Probable, Baozi, Myriad, Opinion, Metaculus, Smarkets, Hyperliquid, Gemini Titan, SuiBets, Rain, Hunch | OSS (MIT), about 2.2k GitHub stars, actively updated (Dec 2026) | Free OSS; hosted keys at pmxt.dev, fees not published | `pmxt.Router` offers `fetch_matched_market_clusters`, `compare_market_prices`, `fetch_arbitrage`, `fetch_hedges`. Hosted trading covers only Polymarket, Opinion and Limitless, using a "PreFundedEscrow" ([agentbets tutorial](https://agentbets.ai/guides/pmxt-python-library-tutorial/), [GitHub](https://github.com/pmxt-dev/pmxt)) |
| **River Markets** | Institutional unified API plus trading tools | Kalshi, Polymarket, Polymarket US | **$8.5M seed led by Haun (Aug 2026)**; YC and Coinbase Ventures also in | Enterprise | ([Fortune](https://fortune.com/2026/08/11/exclusive-river-markets-seed-round-prediction-market-trading-tools-institutions/), [rivermarkets](https://www.rivermarkets.com/insights/unified-prediction-market-api.html)) |
| **Furnace** | **Canonical reference data**: a persistent identity per economic exposure, with venue instruments mapped beneath it and kept distinct | Polymarket (US and intl) plus one major operator | **$3.5M seed led by North Island (Oct 2026)**; VanEck backs it; DTCC and Public.com angels | Enterprise | Equivalence as a product, sold to hedge funds and prime brokers ([SCCG](https://sccgmanagement.com/sccg-articles/2026/10/16/furnace-raises-35-million-to-standardize-reference-data-for-institutional-prediction-markets/), [furnaceinfra.com](https://furnaceinfra.com/)) |
| **Adjacent** | Prediction-market **indices** (pivoted from the "Adjacent News" aggregation API) | Multi-venue | $2.5M pre-seed (Jun 2026): VanEck, Night Capital, DCG, Maven11 | n/a | ([press.adj.news](https://press.adj.news/p/adjacent-raises-pre-seed-to-build), [cryptorank](https://cryptorank.io/insights/deals/adjacent-raises-2-5m-pre-seed)) |
| **OpticOdds** | Sports odds vendor offering a `/prediction-markets/canonical-events` endpoint | Kalshi, Polymarket | Commercial | Enterprise | Per-match confidence score; recommends gating at ≥0.95 for real money ([docs](https://developer.opticodds.com/reference/get_prediction-markets-canonical-events)) |
| Others (data-only) | FinFeedAPI (CoinAPI), Tatum, Prediction Hunt, Predictefy, Coin Metrics event reference data, Gerra, Dune curated tables | various | various | various | Commodity layer ([coinmetrics](https://docs.coinmetrics.io/market-data/market-data-overview/prediction-market-event-reference-data), [dune](https://docs.dune.com/data-catalog/curated/prediction-markets/prediction_markets/markets)) |

### 2b. Terminals and consumer aggregators ("Bloomberg" or "1inch for prediction markets")

| Player | What | Money / status |
|---|---|---|
| **Kairos** | Cross-venue terminal that merges order books and routes to the best price (Kalshi, Polymarket, Predict.fun) | **$2.5M led by a16z crypto (Feb 2026)**; invite-only, $0 platform fee ([Fortune](https://fortune.com/2026/02/03/kairos-which-is-building-a-cross-platform-tool-for-prediction-markets-traders-raises-2-5-million-from-a16z-crypto/), [kairos blog](https://kairos.trade/blog/verso-alternatives)) |
| **Verso** (YC) | Bloomberg-style terminal | **Offline by 27 Aug 2026**; domain expired; no posts since Sep 2025 ([kairos](https://kairos.trade/blog/verso-alternatives)) |
| **agg.market** | Consumer aggregator with its own aggregated order book and split routing (Polymarket, Kalshi, Myriad, Limitless, Opinion) | Seed led by Gradient (Apr 2026), amount undisclosed; zero fees; distributed through a Telegram wallet ([Decrypt, sponsored](https://decrypt.co/365820/agg-market-launch-and-seed-announcement)) |
| **Fireplace** | Aggregation layer plus institutional tooling | $1.5M pre-seed (Feb 2026, Frachtis and White Star) ([cryip](https://cryip.co/fireplace-raises-1-5m-pre-seed-prediction-market-aggregation-platform/)) |
| Stand, Converge, Synthesis, TradeFox, Sharpe, Predictions Terminal ($49/mo), FORS, ClutchComet, LinkHash, Synpath (OSS smart order routing) | Long tail of terminals and routers | Mostly beta, zero fees or small take rates (0.5–0.95%) ([kairos list](https://kairos.trade/blog/verso-alternatives), [Synpath](https://github.com/Synpath-ai/synpath), [FORS](https://fors.market/)) |
| **Capitola** (Solana) | "Prediction markets meta-aggregator on Solana" | **Won 1st place, Consumer track, Colosseum Cypherpunk (Dec 2025, $25k)**; Messari records only a grant; no 2026 traction found **[status unverified]** ([Colosseum](https://blog.colosseum.com/announcing-the-winners-of-the-solana-cypherpunk-hackathon/), [Messari](https://messari.io/project/capitola/fundraising)) |
| **Jupiter Predict** | Jupiter's own app and API that routes into Polymarket (default) and Kalshi liquidity from Solana | Live; about $17M lifetime volume before Forecast launched (Jun 2026) ([Solana Compass](https://solanacompass.com/news/jupiter-launches-forecast-solanas-first-native-prediction-market-with-multi-market-maker-quoting)) |

**Pattern.** Three things are happening at once:
1. Venues are absorbing the infrastructure: Polymarket bought Dome and Kalshi took Oddpool.
2. Standalone data APIs are becoming free.
3. Standalone matching and routing is struggling: Predexon removed it and Verso died.

Venture money in late 2026 is going to **institutional reference data** (Furnace, River) and **pro terminals** (Kairos). An "aggregator" already won a Solana hackathon a year ago (Capitola), so judges have seen the pitch.

---

## 3. The hard technical problem: are two contracts the same?

### 3a. How much true overlap exists

- **arXiv 2601.01706 ("Semantic Non-Fungibility…", Jan 2026).**
  - Dataset: 102,275 events across 10 venues. Only **about 6%** have any cross-platform semantic relation.
  - About **8% of Polymarket** markets have an equivalent elsewhere; for **Kalshi it is about 2%**.
  - Method: embeddings (text-embedding-3-large, top-20) followed by LLM logical verification, with a reported false-positive rate below 2% and human-validated samples.
  - Among the most liquid equivalent pairs, median prices sit 2–4% from execution-adjusted parity, and some gaps persist ([arXiv](https://arxiv.org/html/2601.01706)).
- **nanare-sudo scan (Aug 2026).** 800 markets per venue gave 312 candidates but only **17 verified pairs**. **47% of spreads were negative** after fees and depth at $100. The median executable spread was $0.0006 ([GitHub](https://github.com/nanare-sudo/kalshi-polymarket-spreads)).
- **sryantrabot (Nov 2026).** In a 7-day window, 16 candidate Polymarket and Kalshi pairs produced **0 verified**. Every failure was a real difference in resolution definition, resolution source or cutoff ([GitHub](https://github.com/sryantrabot/pmkalshi-spread-methodology)).
- **arb-monitor (Jun–Oct 2026, 43k observations, built on pmxt).**
  - Between Polymarket, Kalshi and Limitless, the median spread was 0.5 points and 91% were 2 points or less.
  - **99% of spreads above 5 points involved Myriad or Opinion**, and the largest "arbitrages" were data artefacts such as empty order books.
  - **pmxt's matcher labelled every pair with confidence 1, so the score carried no information.** Equivalence still had to be checked by hand ([GitHub](https://github.com/fakharhussain1305/arb-monitor)).

### 3b. Resolution divergence is a live risk, not a theoretical one

The same event has settled differently on different venues:
- Cardi B Super Bowl prop (Feb 2026): Kalshi called it ambiguous while Polymarket paid out, and a CFTC complaint followed.
- Khamenei market (Feb 2026): Kalshi halted while Polymarket resolved YES.
- FAA ground-stop cause: legs settled at different times on each venue.
- Kalshi misgraded NFL win totals and then reversed them.

Sources: [OddsShopper](https://www.oddsshopper.com/articles/prediction-markets/kalshi-vs-polymarket-settlement-rules), [Fortune](https://www.fortune.com/2026/02/11/did-cardi-b-perform-at-super-bowl-prop-bet-kalshi-polymarket), [marketintellabs](https://marketintellabs.com/research/faa-ground-stop-cause-kalshi-polymarket), [pmcrypto](https://pmcrypto.blog/oracle-problem-2026/).

The structural cause is that rules and oracles differ. Kalshi uses sources named in its CFTC-filed terms plus discretion. Polymarket uses "consensus of credible reporting" with disputes decided by UMA votes. Fed-cut contracts differ on 25bp rounding and on how emergency cuts are treated ([Predictive Labs](https://predictivelabs.io/research/framework)). A WSJ figure of more than 1,150 disputed Polymarket markets in 2026 by May is cited secondhand **[unverified]**.

### 3c. How existing players handle matching

| Approach | Who | Notes |
|---|---|---|
| Canonical ID with instruments kept distinct; no merging | Furnace | Avoids claiming that two contracts are fungible |
| Canonical ID plus a confidence score per match | OpticOdds, Gerra, CoinRithm | Advises gating at ≥0.95 for real money |
| Embeddings plus LLM verification plus a human-validated sample | arXiv 2601.01706 | Reports <2% false positives |
| Blocking, then IDF token overlap, then rule checks (numbers, dates, entities), with an optional LLM | nanare-sudo | Each pair carries `resolution_diff_notes` |
| Oracle-compatibility gate, then a Fellegi–Sunter probabilistic match with a manual-review band | Predictive Labs | Illustrative only; no production data |
| Black-box `find_same_market` / clusters | pmxt | Confidence uninformative in practice |
| Gave up | Predexon | Matching endpoints retired Jul 2026 |

**Implication for smart order routing.** Splitting one order across two venues is only safe when the contracts are **verified equivalent**, which is a small set. Everything else is basis risk: two different bets that happen to look alike. A credible router therefore has to show **resolution-risk tiers** to the user, not just a best price. No consumer product in the list above appears to do that.

### 3d. Execution across custody and KYC boundaries

- **Kalshi** requires KYC. Its Developer Agreement limits API use to facilitating a member's *own* trading **[secondary source]**. The permissionless route on Solana was builder codes through DFlow or Jupiter ([Kalshi on X](https://x.com/Kalshi/status/1995585560157864117)).
- **DFlow–Kalshi on Solana is effectively dormant.** DefiLlama shows zero volume every day since 2 Jul 2026, and on-chain transactions fell from about 250/day in June to about 3/day in October ([uwuu.ai, 1 Nov 2026](https://uwuu.ai/blog/dflow)). Phantom replaced DFlow/Kalshi with **World** for new positions from 1 Jun 2026 ([Solana Compass](https://solanacompass.com/news/phantoms-disclosure-page-reveals-world-prediction-markets-as-its-solana-infrastructure-provider)). MoonPay bought DFlow for about $100M in stock (May 2026) and DFlow has since focused on equities ([MoonPay](https://www.moonpay.com/newsroom/dflow)).
- **Polymarket** international is not available to US users; Polymarket US is a separate venue.
- **The Jupiter Prediction API blocks US and South Korean IPs.** It is in beta, every call needs a key, and keyless calls are limited to 0.5 req/s ([Jupiter docs](https://developers.jup.ag/docs/prediction)).
- **Custody kills startups.** Predexon's custodial trading lasted about 2 months. pmxt's hosted mode uses a pre-funded escrow. On Solana the clean answer is for the user to sign one transaction per venue leg in their own wallet.

---

## 4. Solana-native venue map (Dec 2026)

| Venue | Mechanism | Settlement | Integrable? | Scale |
|---|---|---|---|---|
| **World.xyz** (the default in Phantom) | `prediCt` program mints and burns Token-2022 YES/NO pairs. Request-for-quote makers (JanusFI, BisonFI) quote prices; DFlow does the routing. | CASH (issued by Bridge; Bridge can freeze and claw back) | Market catalog and quote/transaction builder endpoints are open but **unofficial and undocumented**. `split`/`merge` can be called directly. Official API is gated. ([Chainstack dossier](https://github.com/chainstacklabs/world-xyz-research)) | Claims 150k markets created; about 4,000 in the catalog; about $5.3M 7-day volume (30 Nov) **[snippet]**. Resolution relies on a single operator key ([Genfinity](https://genfinity.io/2026/09/10/world-xyz-solana-prediction-market-1-million-waitlist-chainlink/), [CMC](https://coinmarketcap.com/academy/article/world-solana-prediction-market-phantom-wallet-launch)) |
| **Closer** | Live in-game sports strikes | USDC; 1.5% fee | Unknown | **About $7.66M 7-day volume, roughly 59% of Solana prediction-market volume** (DefiLlama, 30 Nov) **[snippet]** ([DefiLlama PR](https://github.com/DefiLlama/dimension-adapters/pull/10106)) |
| **Jupiter Predict / Prediction API** | Keeper network fills orders against Polymarket (default) and Kalshi liquidity | USDC or JupUSD | Documented REST API that returns unsigned transactions; beta; key required; US and KR blocked; integrator fee **not documented** | Small (about $5.3M in Apr 2026) |
| **Jupiter Forecast** | Competing proprietary AMM quotes, routed to the best one | USDC / JupUSD | Developer API in beta | 15-minute BTC up/down rounds only |
| **PREDICT pm-AMM** (hackathon sponsor) | Paradigm pm-AMM; open-source program | USDC; 2% fee on the USDC leg, **50% to the market creator** **[third-party repo]** | Permissionless market creation | Early; centralised resolution, single upgrade key, no audit |
| DFlow–Kalshi | Tokenised Kalshi positions | USDC | Key-gated | **Dormant since Jul 2026** |
| Drift BET | — | — | — | **Offline after the $285M exploit on 1 Apr 2026** ([tradebotatlas](https://tradebotatlas.com/drift)) |

**Solana prediction volume overall is small:** about $13M over 7 days across 16 protocols (DefiLlama, 30 Nov 2026, from a search snippet). That makes a Solana-only aggregator a **distribution** play, not a liquidity play.

**Judging panel.** The panel includes "World" and Phoenix ([Crypto Briefing](https://cryptobriefing.com/solana-hackathon-perps-prediction-markets/)). Given the theme, "World" is very likely **world.xyz, the Solana prediction market, and not World App / World ID**. The brief should be corrected **[unconfirmed]**. World's stated growth strategy is front-end distribution partnerships with fintech and crypto platforms, and a product that pushes routed flow into World is directly relevant to that judge.

**Precedent for embedded trading.** On 11 Nov 2026 Decrypt embedded Phoenix perps on its news site, alongside "Decrypt Predict" (provider not found) ([Crypto Briefing](https://cryptobriefing.com/decrypt-perpetual-futures-phoenix-solana/)). Phoenix is a judge, and media-embedded trading on Solana is clearly on its agenda.

---

## 5. What would make this a *Solana* product rather than a generic API

1. **One-signature execution from the user's own wallet.** No custody, no escrow; the user signs every leg. Solana's fees and speed make splitting an order across 2–3 venues practical. This is the core difference from Kalshi/Polymarket aggregators, which must either take custody (and die, like Predexon) or ask users to keep several funded accounts.
2. **On-chain canonical event registry.** A Solana program (PDA per canonical event) that maps venue markets (World mints, Jupiter event IDs, pm-AMM pools, Polymarket and Kalshi IDs) to a shared ID. Each mapping carries an **equivalence tier** (identical / near-identical with known differences / correlated only) and a hash of the resolution-difference notes. Curators attest to mappings, optionally with a stake. Routers, wallets and agents read the registry trustlessly. No open standard exists today; every vendor scheme is proprietary.
3. **Blinks / Actions.** A "Trade this match at the best price" link that unfurls in X, Discord or a publisher page and settles on Solana. This is the media-distribution mechanic.
4. **Agent endpoints paid in USDC on Solana (x402) plus MCP.** Useful as a feature, but no longer novel: Predexon already sells x402 per call on Solana through BlockRun ($0.001+), and many Base x402 prediction-market data services exist ([list](https://github.com/Br0ski777/prediction-markets-x402)). The differentiator would be **verified-equivalence and resolution-risk data**, not raw odds.
5. **Fallback market creation.** If no Solana venue lists the market a host needs (for example a long-tail match prop), spin one up on PREDICT's pm-AMM, which pays the creator 50% of fees. This turns an aggregator into a supply generator and also qualifies for the $1k sponsor bounty.

---

## 6. Monetisation (with the builder's DAZN lens)

| Lever | Mechanics | Evidence | Risk |
|---|---|---|---|
| **Builder fees / builder codes** | Polymarket: builder fee up to about 1% taker and 0.5% maker on top of platform fees, plus weekly USDC leaderboard rewards. Kalshi builder codes: up to 30% of user fees via DFlow/Jupiter. | [Polymarket builder docs](https://docs.polymarket.com/developers/builders/builder-intro), [botforkalshi guide](https://www.botforkalshi.com/blog/polymarket-builder-program-guide), [Superteam/Kalshi](https://superteam.fun/earn/grants/kalshi-grants/) | Polymarket fee caps come from secondary sources. The Kalshi route through DFlow is dormant. Jupiter's integrator fee is undocumented. |
| **Router spread or platform fee** | Add 10–50 bps on routed notional, Jupiter-style. Terminals show 0.5–0.95% is tolerated (Stand, TradeFox). | [kairos list](https://kairos.trade/blog/verso-alternatives) | Zero-fee competitors (agg.market, Kairos) |
| **Market-creator rev share** | pm-AMM pays 50% of its 2% fee to the creator | [capmarkets repo](https://github.com/georgeonweb3/capmarkets) **[third-party]** | Low volume early on |
| **B2B2C publisher / streamer revenue share** | Host (publisher, creator, sports streamer) receives a share of builder/router fees from embeds. This is the DAZN Bet / affiliate model on-chain. | Decrypt + Phoenix embed (Nov 2026); World's partner strategy | Gambling-ad rules; US geo-blocks on Jupiter |
| **Data / API subscriptions** | Free tier → $49/mo pro → enterprise reference data | Predictions Terminal $49/mo; Furnace and OpticOdds enterprise | Being commoditised; venues give data away |
| **x402 per-call for agents** | $0.001–$0.25 per call | Predexon/BlockRun, PredictingAPI ($0.25 on Solana) | Small revenue; demo value higher than business value |
| **Affiliate / referral** | Kalshi refer-a-friend pays $25 + $25 | rotogrinders / defirate | Consumer-only; not programmatic |

**Fit with the DAZN background.** The builder's edge is **distribution and conversion on live sport**: second-screen engagement, free-to-play converting to paid, and rights-holder or publisher revenue share. Live in-game sports is the largest Solana prediction venue category today (Closer), so that edge applies directly. Neither a pure "API" nor arbitrage uses it.

---

## 7. Honest verdict

- **Generic unified API (data):** red. It is commoditised: pmxt is free and open source, PolyRouter is free, Predexon's REST is free. Venues are acquiring the category (Dome, Oddpool).
- **Cross-venue smart order routing across Kalshi and Polymarket:** red to amber. Equivalent contracts are rare (2–8% of markets), real spreads are about 0.5 points, and KYC, custody and geo-blocks apply. Kairos (a16z) and agg.market already do it. A 5-day build cannot execute on Kalshi from Solana now that DFlow–Kalshi is dormant; only Jupiter's Polymarket/Kalshi route works, and it is non-US and in beta.
- **Arbitrage scanner:** red. Repeatedly shown to be mostly artefacts, and dozens of GitHub repos already exist.
- **Still open and demoable in 5 days:**
  1. A **Solana-native, wallet-signed router and embed** across Solana venues, with honest equivalence tiers.
  2. An **open on-chain equivalence registry** with resolution-difference notes, served to agents and routers.
  3. A **media/sports distribution layer** with host revenue share.

  In all three, the novelty is in *trust* (resolution risk shown) and *distribution* (embeds and Blinks), not plumbing.
- **Hackathon field check.** A GitHub scan of current entries shows the field is dominated by **pm-AMM short-duration price markets** (StrikePulse, FlashMarkets, PriceCall, Strike, YesNo and others). No routing or aggregation entry was visible, which makes this lane less crowded *inside the hackathon* even though the wider market is crowded.

---

## 8. Top 3 opportunities

Scores are 1–5 on four criteria:
- **Judge** (judge appeal: "real product people will use")
- **Build** (buildable in 5 days)
- **Novelty**
- **Fit** (fit to a DAZN monetisation/growth and betting product leader)

### #1 — "Matchday": embeddable predict-on-the-match widget and Blink for sports media, best price across Solana venues
- **What it is.**
  - A publisher, creator or streamer drops in a widget or posts a Blink for a fixture.
  - Fans see one price ladder that combines World.xyz, Jupiter Predict (Polymarket liquidity) and a pm-AMM fallback market.
  - Each venue's line carries an **equivalence and resolution badge**: "same contract", "different rules: read the difference", or "correlated only".
  - The fan taps once and signs in Solflare or Phantom. The host earns a revenue share from a router or builder fee.
  - If no venue lists the prop, the widget spins up a pm-AMM market, and the host becomes the creator and earns 50% of fees.
- **Why Solana.** The user signs one transaction with no custody; Blinks; fast settlement on live sport; makes use of World (a judge) and PREDICT (the sponsor bounty).
- **5-day demo.**
  - Day 1–2: catalog ingest (World catalog endpoint, Jupiter events API), plus LLM-assisted matching for one competition with manual verification of the top 20 fixtures.
  - Day 3: quote and route, then sign (World `/order` transaction builder, Jupiter `POST /orders`, pm-AMM swap).
  - Day 4: widget, Blink and host dashboard (revenue share accrued).
  - Day 5: polish and a mainnet video with small real trades.
- **Risks.** World's endpoints are unofficial. Jupiter blocks US IPs. Little market overlap between venues, which you can turn into a story: "the badge tells you when it's *not* the same bet". Gambling-ad compliance for publishers.
- **Scores.** Judge **4** · Build **3** · Novelty **4** · Fit **5**

### #2 — Solana prediction-market router SDK ("Jupiter-style quote API across Solana prediction venues") for wallets and apps
- **What it is.**
  - A neutral `GET /quote?event=…&side=YES&size=…` that returns the best route across World, Jupiter Predict / Forecast and pm-AMM pools as an unsigned versioned transaction (or a bundle).
  - Includes a `feeBps` and `feeAccount` for integrators.
  - Targets Solflare (a judge) and other wallets that have no Phantom/World-style prediction tab, plus Telegram bots.
- **Why Solana.** Composable SPL / Token-2022 outcome tokens; one-signature routing; integrator fee paid on-chain.
- **5-day demo.** SDK plus a minimal "Predict tab" demo app, mainnet quotes and fills on 2–3 venues, and a fee-account dashboard.
- **Risks.**
  - Capitola already won with "meta-aggregator" a year ago, and Jupiter itself already routes between market makers.
  - Total Solana prediction volume is small (about $13M/week).
  - Thin overlap between venues limits real best-execution gains.
  - Less use of the builder's consumer and media edge.
- **Scores.** Judge **4** · Build **3** · Novelty **3** · Fit **3**

### #3 — Open on-chain "Event Equivalence Registry" plus resolution-risk API (x402 / MCP)
- **What it is.**
  - A Solana program storing canonical events, venue mappings across World, Jupiter/Polymarket, Kalshi tickers and pm-AMM, and **tiered equivalence attestations** with hashes of the resolution-difference notes.
  - An LLM proposes mappings; curators attest, optionally with a stake.
  - An API and MCP server expose "is this the same bet, and how could it resolve differently?", paid per call in USDC through x402.
  - Uses the evidence in §3: Predexon quit this problem, pmxt's confidence scores carry no information, and Furnace raised $3.5M on the closed, institutional version.
- **Why Solana.** A neutral, public, composable registry that any router, wallet or agent can read; per-call payments in USDC on Solana.
- **5-day demo.** Anchor program, an ingest and matching pipeline for about 200 markets, a curator UI, and an x402 endpoint plus an MCP tool that an agent calls live.
- **Risks.** Infrastructure is less legible to "will people use it" judges. Thin monetisation. Needs a consumer front end (it could be #1's badge engine) to land.
- **Scores.** Judge **3** · Build **4** · Novelty **4** · Fit **2**

**Suggested combination.** Build #1 as the product and #3 as its engine. The registry becomes the "why Solana" infrastructure slide, and the Matchday embed is the "real users" demo. This aligns with three judges or sponsors at once: World (routed flow), Phoenix (embedded-trading precedent) and PREDICT (pm-AMM fallback markets).

---

## 9. Open questions / to verify before committing
1. Which "World" is on the judging panel? Probably world.xyz.
2. Are World's `markets-api-proxy` and `aggregator-api-proxy` endpoints still live, and is there a partner API we could request access to this week?
3. Does the Jupiter Prediction API still route Kalshi, and does it support an integrator fee? The docs are ambiguous.
4. What is the current state of Capitola (the Cypherpunk Consumer winner)? Is it live, and does it route to World?
5. Does Closer have an API? It is the largest Solana prediction venue by volume.
6. Which pm-AMM program ID is correct on mainnet versus devnet? Third-party repos conflict.
7. What are the gambling and advertising rules for publisher embeds (UK and US), and are geo-fences needed?
