# 01: Solana prediction-market ecosystem and gaps (as of 2026-12-02)

Research angle: who is live on Solana in prediction markets (PMs), what has won before, what is now overdone, and what is still missing. It ends with the top 3 opportunities for a 5-6 day build.

Method: web search and fetch, GitHub search of competitor repos, and live probes of the public APIs and on-chain program IDs (done today). **[UNVERIFIED]** marks a claim from a single secondary source or one I could not confirm. Note: the shared web-search budget ran out near the end, so a few threads are thinner than I wanted (DAZN-specific PM news, UK legal status, the March 2026 hack winners). They are flagged below.

---

## 0. TL;DR

1. **The Solana PM market has consolidated around three distribution surfaces:**
   - **Jupiter:** Jup Predict routes to Polymarket and Kalshi, and Jupiter Forecast is its own 15-minute BTC up/down market.
   - **World (world.xyz):** an anonymous-team on-chain PM, live inside Phantom since 1 Jul 2026.
   - **Phantom's direct Kalshi integration:** live for US users since 28 Oct 2026. Kalshi handles the account and settlement off-chain.

   The original "tokenized Kalshi on Solana via DFlow" path is **close to dormant**: DefiLlama shows $56 TVL on 1 Dec 2026 and no on-chain volume since July 2026, and the DFlow dev metadata API timed out when I probed it today.
2. **Bridging Kalshi or Polymarket into Solana is already done.** DFlow tokenized Kalshi; Jupiter routes both Polymarket and Kalshi. Off-chain, a cross-venue "unified API" is crowded: pmxt, PolyRouter, Predictefy, Tatum and River Markets all exist, and Polymarket acquired Dome. **Both seed ideas as stated score low on novelty.**
3. **The competing hackathon entries are heavily clustered.** About 45 GitHub repos are visibly tagged for this hackathon. Almost all of them are:
   - devnet PREDICT pm-AMM apps doing 5/15/60-minute SOL/BTC up/down markets,
   - AI agents that trade PMs,
   - generic YES/NO or "markets with friends" apps, or
   - risk terminals.

   **I found no visible entry building on real liquidity** (the Jupiter Prediction API, Kalshi or Polymarket). Only one visible entry (Horagon, devnet and play-money) does live sports.
4. **The strongest signal is a named Solana Foundation Request for Startups, published 9 Nov 2026:** #11, "Game-day mode for prediction markets" from Kyle Samani, filed under Consumer. It asks for one live screen of a fan's open positions across several games, built on existing trading and settlement layers. The Jupiter Prediction API already exposes almost every building block: live scores, positions with P&L, suggested events, leaderboards, and close-position. I tested it keyless from here and it returns live sports events.
5. **Judges.** Phoenix is a perps venue, World is very likely the world.xyz prediction market [UNVERIFIED that it isn't World App], and Solflare is a wallet. Their question is "could this be a real product people will actually use?" That favours a consumer product on **real markets and real liquidity**, not another devnet AMM.

---

## 1. Who is live on Solana in PMs right now

### 1.1 Market context
- Industry-wide PM notional volume reached about **$43.7B/month by June 2026**, up from $4.5B in Sept 2025 (CoinShares via Solana Compass). The same piece puts **Solana PM protocol revenue at about $1.4M/month**. https://solanacompass.com/news/prediction-market-monthly-volume-surged-to-437b-by-june-as-solana-earns-14mmonth
- Kalshi: **$10.8B crypto-contract volume in the 30 days to 27 Oct 2026** (DeFi Rate via FinanceFeeds), and **more than $11B notional over Thanksgiving weekend 2026**. https://financefeeds.com/phantom-adds-kalshi-prediction-markets-as-us-event-contract-fight-widens/ and https://predictionnews.com/story/kalshi-tops-11b-notional-volume-over-record-thanksgiving-weekend
- Q2 2026 split by vertical: Kalshi led crypto and World Cup volume, while Polymarket held about 96% of politics. https://x.com/LisaFlorentina8/status/2076183585963602170 [single social source]
- **On-chain open interest has fallen to about a sixth of the total.** "Off-chain growth can only reach DeFi through tokenization, and that has not happened." Robin Markets measured Kalshi's Solana tokenized markets at about $0.9M TVL in Q1 2026 with "negligible balances". https://robinmarkets.substack.com/p/the-state-of-prediction-market-defi-f42

### 1.2 Venue-by-venue

| Venue | What it is | Status and traction | Builder surface |
|---|---|---|---|
| **Jupiter Predict (Jup Prediction API)** | Aggregates **Polymarket** (added Feb 2026) and **Kalshi** (beta from Oct 2025) liquidity. Keepers fill orders; positions are on-chain. Funded in USDC or JupUSD. | Live. Polymarket integration announced 2 Feb 2026 alongside a $35M ParaFi investment in JUP. https://www.coindesk.com/markets/2026/02/02/jupiter-brings-polymarket-to-solana-and-lands-usd35-million-investment-deal I found no PM-only volume figure. | REST `https://api.jup.ag/prediction/v1` (beta, 27 endpoints, OpenAPI). See §1.3. **US and South Korea IPs are blocked.** Orders run $5-$250 on the Prediction path. Keyless use is limited to 0.5 req/s. https://developers.jup.ag/docs/prediction |
| **Jupiter Forecast** | Jupiter's own native PM, launched 4 Jun 2026. **Prop AMMs:** several market makers quote, and orders route to the best price. BisonFi is a maker. Currently 15-minute BTC up/down rounds settled on Chainlink. Each side is a Token-2022 mint, and rounds settle atomically with no claim step. | Live. Plan to expand market types, with no timeline given. https://solanacompass.com/news/jupiter-launches-forecast-solanas-first-native-prediction-market-with-multi-market-maker-quoting | Same API (`provider=bisonfi`, `/forecast`). Also tradable through the Swap API as token swaps, which have no size cap. https://developers.jup.ag/docs/prediction/forecast |
| **World (world.xyz)** | On-chain PM inside **Phantom** (about 20M users), live since **1 Jul 2026**. Design: a complete-set vault (1 CASH mints 1 YES + 1 NO, Token-2022), plus an RFQ maker network (JanusFI in-house, BisonFI) routed through the DFlow RFQ router. Settles in CASH. Chainlink Data Streams and CRE handle resolution. The maker spread of about 2-3% is the fee. | More than $1M daily notional and 3,000+ daily traders in week one (devrels.xyz). Standalone launch around 10 Sep 2026 with a "1M waitlist", every NFL game, 7 soccer leagues, F1, midterms and Fed markets. **Anonymous team, not CFTC-registered, no token.** Believed to be Moongate [UNVERIFIED]. https://devrels.xyz/articles/world-prediction-market-solana and https://financefeeds.com/world-opened-its-solana-prediction-market-to-1-million-waitlisted-users-and-it-settles-in-phantoms-stablecoin/ and https://blog.colosseum.com/world-stride-findings-solana-governance-proposals/ | **No public API, SDK or IDL.** docs.world.xyz is gated and api.world.xyz returns 403. Core program `prediCtPZCttYMvm2W3PtxmMxLmT1dtN7riU6Cxh6tM` (I confirmed it is executable on mainnet **and devnet** today). Chainstack published research tooling at `chainstacklabs/world-xyz-research`. **Likely one of the judges.** |
| **Phantom ↔ Kalshi (direct)** | Phantom first integrated Kalshi through DFlow tokens (Dec 2025) and stopped taking new positions on 1 Jun 2026. On **28 Oct 2026** it relaunched a **"Predict" tab for eligible US users**. Kalshi handles KYC, accounts, execution and settlement under CFTC no-action relief (Staff Letter 26-09). Fees are $0.01/contract to Phantom plus $0.01 to Kalshi, funded in CASH. | Live in the US, rolling out state by state. | Not a Solana-native integration surface: positions are off-chain Kalshi accounts. https://financefeeds.com/phantom-adds-kalshi-prediction-markets-as-us-event-contract-fight-widens/ |
| **DFlow Prediction Markets API (tokenized Kalshi)** | All Kalshi markets as SPL YES/NO mints, minted through Concurrent Liquidity Programs. Buying needs **DFlow Proof KYC**. MoonPay acquired DFlow for about $100M in stock (May 2026). | **Close to dormant.** DefiLlama shows $17.3M cumulative volume, $0 in the last 30 days and **$56 TVL on 1 Dec 2026**. More than 98% of its historical volume came through Phantom, which switched away. https://defillama.com/protocol/dflow-prediction-market and https://uwuu.ai/blog/dflow [secondary] | Dev endpoints: `dev-prediction-markets-api.dflow.net` (metadata) and `dev-quote-api.dflow.net` (trade). **Today the metadata endpoint timed out twice and the quote endpoint returned 200.** Production needs an approved API key. https://www.quicknode.com/guides/solana-development/3rd-party-integrations/kalshi-prediction-markets-with-dflow |
| **Kalshi (ecosystem)** | Promotes "Builder Codes", which pay builders a share of trading fees, and a "$2M Builder Grant Program" from late 2025. | Terms are not public; this comes from a third-party article [UNVERIFIED]. https://markets.financialcontent.com/stocks/article/predictstreet-2026-1-23-the-great-convergence-how-kalshis-solana-pivot-and-builder-codes-are-rewiring-prediction-markets | Mostly off-chain Kalshi API. |
| **Polymarket** | No native Solana deployment. It reaches Solana **only through Jupiter's routing**. Share (iOS) and other front-ends wrap it. | Polymarket did about $7.7-12B/month in Jan 2026. | Use it through the Jupiter Prediction API (`provider=polymarket`, the default). |
| **PREDICT / PREDICT Spark (pm-AMM)** | Open-source (MIT) implementation of Paradigm's pm-AMM (Moallemi & Robinson). Binary and multi-outcome, any SPL collateral, in the `sparkfun-labs/pm-amm` repo (created Sep 2026). **Hackathon sponsor:** a $1k bounty plus help raising up to $25k on Backable. | Program `GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y`, which I confirmed is executable on **devnet and mainnet**. SDK `@pm-amm/sdk@0.2.0`. 2% fee on the USDC leg, with 1% going to the market creator. **Caveats from its own docs, as quoted by entrants: creator-controlled resolution, single-key upgrade authority, no audit.** | Easiest permissionless market creation on Solana right now. One repo cites a different ID (`EvWE8L…`), so check the official docs before relying on either. https://github.com/hoymick/clique and https://github.com/georgeonweb3/capmarkets |
| **Drift BET** | Was Drift's PM product. | **Offline.** Drift lost about $285M in an exploit on 1 Apr 2026 (attributed to DPRK) and relaunched as Velocity (USDT perps). BET is not in the relaunch scope [secondary]. https://agentbets.ai/marketplace/drift-bet/ and https://solbotrank.com/reviews/drift-review | None. |
| **Hedgehog Markets** | Permissionless YES/NO AMM and no-loss pools; V1 Jan 2026. Fee is 2% per one review, while another says 0% on no-loss pools. | Thin liquidity and team-resolved markets. https://predictionmarketsreviews.com/reviews/hedgehog-markets | Small. |
| **Triad** | Binary markets, including 15-minute crypto rounds settled on Pyth. | $2.6M cumulative volume and 5,000+ traders (early-2025 data). I found no 2026 news. https://solanacompass.com/projects/category/rwa/prediction-markets | Small. |
| **Others (long tail)** | Melee (viral, parimutuel; one market did $15.9M volume), Trepa (accuracy-weighted numeric forecasts, mainnet since Dec 2025), Space (leveraged PM on a CLOB), Path Protocol (LMSR plus commit-reveal oracle), FactCheck, Cleopetra (thesis baskets), BetDEX and Monaco Protocol (sports exchange infra), Hxro (parimutuel), Synthesis and Ares Pro (Kalshi/Polymarket terminals). | Mostly small or opaque. https://solanacompass.com/projects/category/rwa/prediction-markets and https://thegrid.id/discovery/productType/prediction-markets/on/solana | |

### 1.3 The most buildable real-liquidity surface: Jupiter Prediction API
I fetched the OpenAPI spec (`developers.jup.ag/docs/openapi-spec/prediction/prediction.yaml`) and probed the API live today.

- **Discovery:** `/events` (filters for category sports/crypto/politics/esports/culture/economics/tech, `filter=live`, and `provider=polymarket|kalshi|bisonfi`), `/events/search`, `/events/{id}/markets`, and `/orderbook/{marketId}`. Sports markets carry `sportsMarketType` (moneyline, spread or totals) and `sportsLine`.
- **Live sport data:** `/events/scores?eventIds=` (up to 100 at once) and `/events/{id}/score`. These return `homeTeam`, `awayTeam`, `score`, `period`, `elapsed`, `live` and `ended`.
- **Personalisation and social:** `/events/suggested/{pubkey}`, `/profiles/{pubkey}`, `/profiles/{pubkey}/pnl-history`, `/leaderboards`, and `/trades` (the global fill feed).
- **Trading:** `POST /orders` returns an unsigned tx, then `POST /execute`. Also `DELETE /positions/{pk}` (cash out), `DELETE /positions` (close all), and `/positions/{pk}/claim`.
- **No integrator or referral fee field exists anywhere in the spec.** A front-end built on it cannot natively take a fee. That is a monetisation gap (see §4).
- Live probe: a keyless `GET /events?category=sports&filter=live` returned 50 live events (mostly ATP/ITF tennis at that hour, sourced from Polymarket), and Kalshi sports events also returned. Volumes are in micro-USD.

---

## 2. What has won before, and what judges rewarded

### 2.1 Solana Prediction Markets Hack (13-27 Mar 2026, $30k; winners 3 Apr 2026)
- **I could not find the winners list.** solana.com is behind a Vercel bot checkpoint and returned 429s, and no press coverage names winners. **Gap in this research**, worth checking manually at https://solana.com/prediction-markets-hack.

### 2.2 Colosseum Frontier (6 Apr - 11 May 2026; results late Jun 2026)
Source: https://blog.colosseum.com/announcing-the-winners-of-the-solana-frontier-hackathon/
- The Grand Champion was CrowdBrain (robotics DePIN), not a PM project.
- PM-adjacent entries in the Top 25:
  - **Mentioned:** mention markets, where you bet on words said in media.
  - **Bench:** opportunity markets; also won the Arcium track at Privacy Hack.
  - **Senthos:** structured products and risk tiers on PM flow; joined Colosseum Accelerator Cohort 5.
  - **Memetic Machines:** geopolitical news turned into YES/NO markets.
  - **WeLikeSports:** fantasy and survivor pools that earn from pooled-fund interest instead of a rake.
  - **Cesto:** baskets of RWA, PM and perps.
  - **Clawpump:** an agent finance suite that includes PMs.
- Superteam Nigeria side track: **Hot Take** won with "pocket-sized prediction markets using Kalshi liquidity" [single X trending source].

### 2.3 Colosseum Breakout (2025) and Radar (2024)
- Breakout: **Trepa** (sentiment and numeric prediction) won the top Consumer prize, and **Melee Markets** (viral markets) came second. Crypto Fantasy League won in Gaming. https://blog.colosseum.com/announcing-the-winners-of-the-solana-breakout-hackathon/
- Radar: AlphaFC (fan-operated sports teams) won the DAO track. https://solana.com/news/solana-radar-winners

### 2.4 Cypherpunk (late 2025)
- Grand Champion Unruggable. I saw no clear PM winner; "Seer" and "attn.markets" are named but not described. https://blog.colosseum.com/cypherpunk-winners-stamp-light-token-firedancer/

### 2.5 Privacy Hack (Jan-Feb 2026)
- Arcium track:
  - **Bench**, Best Overall ($5k): private opportunity markets.
  - **Epoch** ($1k shared): an encrypted-bet-direction PM using Arcium MPC.
- I did not find a separate "Private & Agent-Based PM" track winners list. https://arcium.substack.com/p/winners-of-solana-privacy-hack

### 2.6 TxODDS × Solana World Cup Hackathon (summer 2026; sports-data focused)
Source: https://txodds.net/resources/meet-the-winners-of-the-txodds-x-solana-world-cup-hackathon/
- **PM track:**
  - 1st, **Touchline** ($12k): bet on whether win probability *reaches* a chosen level, not on the final score.
  - 2nd, Onyx: instant-settling props.
  - 3rd, Proofline: cross-chain result bridge.
- **Tools and agents track:**
  - 1st, TouchLine MM: a market maker that pulls quotes when the match gets risky.
  - LineWatch: sharp-money detection.
- **Fan track:**
  - 1st, Ticker: a Tamagotchi that follows your team's live match.
  - Mundial: X-native score prediction.

### 2.7 What judges rewarded (pattern)
- **New market primitives with a clear consumer hook:** mention markets, opportunity markets, win-probability-threshold markets, numeric accuracy markets, viral markets. Judges did not reward "another binary YES/NO venue".
- **Live sports and in-play UX** (Touchline, Ticker), plus **risk-aware market making**.
- **Products with distribution or traction proof** (Senthos and Mentioned went on to raise or join accelerators).
- This hackathon's own rubric: "real product people will use", a working demo, why Solana, and execution quality.

### 2.8 What is saturated in THIS hackathon (GitHub scan, 2 Dec 2026)
About 45 repos are visibly tagged for the Solana Perps and Prediction Markets Hackathon. Clusters:
1. **Short-duration crypto up/down on the pm-AMM (devnet):** about 12 repos, including flashmarkets, sol-15min-up-down, three "Strike" variants, pricecall, strikepulse, strikebook, oddsay, cadence and predict-pulse. Jupiter Forecast and World already ship this on mainnet. **Avoid.**
2. **AI agents that create or trade markets:** about 6 (khaan-predict, predictpilot, prophet, pulse-markets, mandate, oracle-edge-ai).
3. **Generic YES/NO apps and "markets with friends" or social:** about 12 (tebak, two "yesno" apps, crowdmarkets, solodds, meow-predict, predarena, partymarkets, clique, daiva, mirrormarkets, meme-market, hackathon-odds).
4. **Risk terminals and guardrails:** about 6 (capmarkets, safety-desk, perpshield, soledge, aegis-terminal, perpdesk).
5. **Resolution trust:** verdict (World ID jurors), audit-market.
6. **Sports:** only **Horagon**, an NBA game-winner market on the pm-AMM with Elo/Brownian win models, optimistic keeper resolution, devnet play money, and explicitly framed around the game-day RFS. https://github.com/horagon-labs/horagon. Also **Huddle** ("turn a watch party into a live prediction market", not Solana-specific).

**Not visible in the competitor set:** any entry built on Jupiter Predict, Kalshi or Polymarket liquidity; any game-day cockpit on real markets; publisher or affiliate distribution; mainnet consumer apps; fiat or non-crypto onboarding.

Several repos were created *before* the 1 Dec opening, which could get them disqualified under "built during the hackathon". The scan is a lower bound because many teams keep repos private.

---

## 3. Theses and signals from investors and the ecosystem

- **Solana Foundation Request for Startups, 9 Nov 2026** (https://solanacompass.com/news/solanas-new-request-for-startups-lists-11-ideas-from-housing-futures-to-ai-wallet-advisors). Three items are directly relevant:
  - **#11 Game-day mode for prediction markets (Kyle Samani):** a single live screen of a sports fan's open positions across several games, showing positions next to live action, grouping exposure and outcomes, and recommending markets based on the games and positions the fan already follows. Built "on existing trading and settlement layers". Commentary notes there is no unified live sports interface showing positions, real-time probabilities, P&L and related markets.
  - #7 Perps and on-chain trading (Toly): grow Solana's share, measured by **repeat usage**.
  - #3 Entertainment finance for everyone (Pedro Miranda, Head of Consumer). He also gave the launch quote for World.
- **Colosseum:**
  - Request for Products (Sep 2025): **permissionless PMs**, where resolution is the hard problem. https://blog.colosseum.com/request-for-products/
  - Codex, 20 Nov 2026: "AI judges for prediction markets" via verified compute. **Phantom is hiring a Senior PM for Prediction Markets**, which shows wallet-level investment. https://blog.colosseum.com/rss/
- **a16z (2026):** PMs are one of three drivers of crypto's next phase. Institutions are "still at the data stage". Gaps they see: margin and capital efficiency, hedging, liquidity depth, and benchmarks. https://www.kucoin.com/news/flash/a16z-report-prediction-markets-entering-fast-forward-phase
- **Fragmentation pain** is real but mostly about **pre-funding collateral at each venue** (EDGE Markets raised a $29.2M Series A for this). It is a professional market-maker problem, not a hackathon-sized consumer problem. https://www.finsmes.com/2026/10/why-prediction-market-traders-are-consolidating-how-they-fund-kalshi-and-polymarket.html
- **Off-chain unified APIs already exist:** pmxt (open-source, 12+ venues, executes trades), PolyRouter (7 venues), Predictefy (16), Tatum, River Markets, Prediction Hunt. Polymarket acquired Dome (YC). https://medium.com/@samuel.tinnerholm/the-top-prediction-market-apis-in-2026-ecb02baae641

---

## 4. Gap list (what is clearly missing on Solana PMs)

1. **A sports game-day or second-screen experience on real liquidity.** It is named in the RFS. Jupiter exposes the data, but its own UI is a generic trading app. World and Phantom are generic too. The only hackathon attempt (Horagon) is devnet play money with one market per game.
2. **In-play micro-markets** ("next goal", "next point", "next 5 minutes", win-probability thresholds like Touchline). In-play is the core of sportsbook engagement, but PM venues mostly list moneyline, spread and totals. The pm-AMM's time-decaying liquidity suits short in-game windows. The unsolved piece is fast, trustworthy resolution from a score feed (optimistic proposal plus a challenge window is the emerging pattern).
3. **Distribution and monetisation for third parties.** The Jupiter Prediction API has **no integrator or referral fee**. World has **no public API**. DFlow production keys are gated, and Kalshi Builder Codes terms are opaque. Nobody offers "embed a market in your article, stream or Discord and earn a rev-share" as a permissionless on-chain primitive on Solana. Solana Actions/Blinks are an obvious fit.
4. **Tokenized PM positions as DeFi collateral** (lending, leverage, early cash-out financing). This exists on Polygon/Polymarket (Gondor, PredMart, Varla) but not on Solana. Demand is unproven: on-chain OI is small and DFlow TVL is about $0.
5. **Resolution trust for permissionless markets.** PREDICT's own docs disclose creator-controlled resolution and a single-key upgrade authority, and World is anonymous. Several hackathon teams are already on this (verdict, audit-market, Horagon's keeper plus guardian), so the space is contested.
6. **Non-crypto-native onboarding:** fiat in, no seed phrase, sports-fan UX. Phantom and World cover crypto natives. Nobody covers a DAZN or sportsbook-style funnel.
7. **Geo and compliance-aware routing** (US and Korea blocked on Jupiter; US-only Kalshi through Phantom). This is a product need but not a hackathon win. **[UNVERIFIED: UK and EU legal status of trading Polymarket or Kalshi liquidity through Jupiter. Check before any public launch.]**

**Seed ideas against this map:**
- **(1) An API layer across PMs:** crowded off-chain, and on Solana Jupiter already is the aggregator (Polymarket + Kalshi + Forecast). The only Solana-specific additions would be World (no API) and pm-AMM markets, which is thin. Better reframed as #3 above (distribution and rev-share layer).
- **(2) Bridges from Kalshi or Polymarket into Solana:** already done by DFlow and Jupiter, and the tokenized path has **no demand** today (DFlow TVL $56). Low novelty, low judge appeal.

---

## 5. Uncertainties and things to verify by hand
- **Which "World" is judging.** World (world.xyz), the Solana PM inside Phantom, is very likely, given the perps/PM theme and that Phoenix is a perps venue. The brief assumed World App / World ID. One entrant (verdict) is betting on World ID. Ask in the hackathon Discord.
- **March 2026 Prediction Markets Hack winners:** not found.
- **Jupiter Prediction API production terms:** the fee schedule and whether a front-end can append its own fee instruction. Not documented. Assume no fee and plan monetisation separately (subscription, premium features, or an own-market creator fee through the pm-AMM).
- **PREDICT program ID:** two IDs are circulating. `GV1FM…` exists on devnet and mainnet, but I have not confirmed it against PREDICT's official docs.
- **DFlow PM API:** may be partly deprecated (metadata endpoint timed out). Don't depend on it.
- **DAZN-specific PM news and the UK regulatory position:** not researched because the search budget ran out.

---

## 6. Top 3 opportunities

Scoring is 1-5, where 5 is best.

### #1: "Game Day": a live sports cockpit for prediction markets on real liquidity (answers the Solana RFS #11)
**What it is:** a mobile-first single live screen for a football, NBA or NFL fan:
- every open position across tonight's games, next to the live score, clock and an implied-probability chart;
- grouped exposure ("if Arsenal score, you're +$42");
- one-tap cash out;
- suggested related markets based on what you hold and watch;
- a watch-party layer: friends' positions, a group leaderboard, and a shareable Blink for "I'm on this".

**Stack:**
- Jupiter Prediction API: `/events?category=sports&filter=live`, `/events/scores`, `/positions` P&L, `DELETE /positions`, `/events/suggested`, `/leaderboards`.
- Polymarket and Kalshi liquidity on mainnet; Solflare/Phantom wallet.
- Optional: Solana Actions/Blinks for social sharing; a goal or lead-change alert feed.

**Why it wins:**
- It is a real product on real markets.
- It directly answers a named Solana Foundation RFS.
- No visible hackathon competitor does this on real liquidity.
- It is a squarely DAZN-shaped product: second screen, live sport, engagement and retention loops.

| Judge appeal | Buildable in 5 days | Novelty | DAZN fit |
|---|---|---|---|
| 5 | 4 (API does the heavy lifting; risks are the beta API, the US/KR geoblock, and needing live games during the demo window, which a replay mode solves) | 4 (RFS is public; Horagon is a devnet cousin) | 5 |

### #2: In-play micro-markets ("next goal / next point / next 5 minutes") on the PREDICT pm-AMM, settled from a live score feed
**What it is:** auto-created short-window markets during a live match, priced by the dynamic pm-AMM (liquidity runs down with the time left, which fits a 5-minute in-play window). Settlement:
- a keeper proposes the result with a hash of the score-feed evidence (Jupiter `/events/{id}/score` or another feed);
- a challenge window follows;
- then settlement.

Bundle it as a module inside #1, so the cockpit shows real Polymarket/Kalshi positions alongside native micro-markets.

**Why:**
- In-play is where sportsbook engagement lives, and Solana's speed and fees are the clear "why Solana" answer.
- It qualifies for the **PREDICT Spark bounty** ($1k plus Backable help).
- It differs from the crowd of 15-minute crypto up/down clones.

| Judge appeal | Buildable in 5 days | Novelty | DAZN fit |
|---|---|---|---|
| 4 | 3 (resolution and keeper reliability, cold-start liquidity, devnet only) | 4 | 5 |

### #3: "Powered-by" distribution and rev-share layer: embeddable PM widgets and Blinks with on-chain affiliate splits
**What it is:** publishers, streamers, Discord or Telegram communities, and sports media embed a live market card (or a Blink in X or Discord) next to their content. Every trade routed through the embed credits the publisher on-chain.
- For pm-AMM markets, the creator-fee share is native: 1% of the 2% fee.
- For Jupiter-routed markets, a separate affiliate vault or fee transaction would be needed, since **Jupiter's API has no integrator fee** (a gap I verified in its spec).

**Pitch:** "Kalshi Builder Codes, but permissionless and on Solana". This is the stronger reframe of seed idea #1 (API layer).

| Judge appeal | Buildable in 5 days | Novelty | DAZN fit |
|---|---|---|---|
| 4 | 3 (fee capture on Jupiter routes is the open question; pm-AMM path is easy) | 3 (embeds and Blinks are known; the rev-share framing is fresh) | 5 (media monetisation and partner growth is exactly the DAZN skill set) |

**Recommended combination:** build #1 as the product, with #2 as the in-play module (bounty-eligible) and #3's share and earn Blink as the growth loop. Even with only #1 shipped, the demo stands. With all three, the pitch becomes "the DAZN-style second screen for prediction markets, with a built-in distribution loop".

**Explicitly deprioritised:** a Kalshi or Polymarket bridge (already done, no demand), a generic unified API (crowded off-chain, and Jupiter already aggregates on Solana), crypto up/down markets (12+ clones plus Jupiter Forecast and World), and AI trading agents (6+ clones).
