# 05 — Consumer, sports & betting-product gaps (research as of 2 Dec 2026)

Angle: where a former DAZN Head of Product (monetisation, growth) with betting experience has an unfair advantage in a 5–6 day Solana build.

Confidence key: **[H]** = multiple consistent sources / primary source; **[M]** = one decent source or secondary sources roughly agree; **[L]** = single low-quality / affiliate / conflicting source. Many 2026 sources are affiliate pages; treat specific numbers as directional.

---

## 0. Two corrections to the hackathon brief (read these first)

1. **The judge "World" is almost certainly `@world_xyz`, the Solana prediction market, not World App / World ID (Tools for Humanity).** Solana's launch tweet reads: "participation and judging from @phoenixtrade, @world_xyz, @solflare, and more" ([Solana on X](https://x.com/solana/status/2127781103926952198); also [Solana Compass](https://solanacompass.com/news/solana-perps-and-prediction-markets-hackathon-offers-51k-as-superteam-and-coingecko-open-the-long-tail-hackathon), [CryptoBriefing](https://cryptobriefing.com/solana-hackathon-perps-prediction-markets/)). **[H]** This changes the "World App mini-app / World ID promos" angle a lot (see §6). The idea should appeal to **a Solana-native PM venue that lives inside Phantom**, not to Worldcoin.
2. **DAZN already has an exclusive global prediction-market partner.** DAZN signed with Polymarket (Jan 2026: Polymarket data in live broadcasts, trading later pending CFTC licences) and then an *exclusive global* deal with **ADI Predictstreet** (FIFA's official PM partner, on ADI Chain, not Solana) in July 2026 ([DAZN press](https://dazngroup.com/press-room/dazn-and-adi-predictstreet-announce-exclusive-global-partnership-to-launch-next-generation-regulated-sports-prediction-markets/), [DAZN–Polymarket press](https://dazngroup.com/press-room/sports-giant-dazn-enters-partnership-with-polymarket-to-launch-prediction-trading-on-dazn/), [SVG](https://www.sportsvideo.org/2026/07/17/dazn-and-adi-predictstreet-announce-exclusive-global-prediction-market-partnership/)). **[H]** Good for the story ("I've seen the broadcaster side of this"), but check any confidentiality or non-compete terms before pitching a DAZN-shaped product. I found no public sign that DAZN trading is live yet (Nov 2026). **[M]**

---

## 1. Who the judges are and what they'd want

| Judge | What it is (Dec 2026) | What would impress them |
|---|---|---|
| **World (world.xyz)** | A self-custodial Solana PM. Launched 1 Jul 2026 inside Phantom's Predict tab, with a standalone site from 9 Sep 2026 (1M waitlist). Settles in **CASH** (Phantom/Bridge stablecoin). It isn't an order book or an AMM: a complete-set vault plus an RFQ maker network routed via **DFlow**, with a 2–3% embedded spread. Chainlink resolution under an operator key. Covers every NFL game, 7 soccer leagues and F1. **No public SDK/API** (docs gated, api 403). Dune data at some point showed about **$31M volume and about 53.6k unique predictors**. No parlays found. Referrals and leaderboard reportedly from 15 Oct 2026 **[L]**. | Products that bring *more users and more volume per user* to Solana PMs, and that could plug into World later: parlays, social, distribution. Sources: [devrels.xyz](https://devrels.xyz/articles/world-prediction-market-solana), [bitcoinsnews](https://bitcoinsnews.com/world-opens-its-solana-prediction-markets-to-1-million-waitlisted-users-nfl-games-fed-decisions-and-midterms-now-trade-on-chain-94627), [CoinDesk](https://www.coindesk.com/web3/2026/07/01/mysterious-solana-project-world-unveiled-as-fully-onchain-prediction-market), [KuCoin/Dune](https://www.kucoin.com/news/flash/solana-prediction-platform-world-xyz-overloaded-on-launch-day-amid-high-traffic) |
| **Solflare** | A wallet with in-wallet PMs since 26 Dec 2025 (Kalshi markets tokenised via DFlow, "zero additional fees"). Also natively integrated PhoenixTrade perps. | In-wallet consumer features: engagement, retention, things a wallet can ship to its users. [DeFi Rate](https://defirate.com/news/prediction-markets-launch-in-solflare-wallet-via-kalshi/), [Solflare X](https://x.com/solflare/status/2004587588750106886) |
| **Phoenix** | A Solana order-book perps venue (100+ markets incl. pre-IPO). **No prediction markets of its own.** Precedent: **Decrypt embedded Phoenix perps on its news site** (Nov 2026), i.e. "media + markets" on Solana. | Trading infra and distribution via media. [Solana Compass](https://solanacompass.com/news/decrypt-launches-perps-trading-on-its-news-site-powered-by-solanas-phoenix), [CryptoBriefing](https://cryptobriefing.com/decrypt-launches-information-exchange-solana/) |
| **PREDICT Spark ($1k bounty)** | The Paradigm **pm-AMM** on Solana (`sparkfun-labs/pm-amm`), binary and multi-outcome, any SPL collateral, on mainnet and devnet, SDK `@pm-amm/sdk`. Watch out for the v0.2 breaking change (new DAO ATA, creator fee account). | Permissionless market creation, which suits long-tail and in-play sports props. [GitHub](https://github.com/sparkfun-labs/pm-amm), [release v0.2.0](https://github.com/sparkfun-labs/pm-amm/releases/tag/v0.2.0) |

---

## 2. State of sports prediction markets (late 2026)

**Volume and mix**
- Kalshi had **$121B notional in the 30 days to 27 Nov 2026**, about 85% of the tracked total, and about **95.6% of sports** ([DeFi Rate tracker](https://defirate.com/prediction-markets/volume/), [Covers](https://www.covers.com/industry/kalshi-returns-to-10-billion-in-notional-volume-in-down-nfl-week-11-nov-23-2026)). **[M]** "Sports is about 85–90% of Kalshi volume" is the figure New York cited in court and the Washington Post repeats ([WaPo](https://www.washingtonpost.com/opinions/2026/11/26/kalshi-is-everywhere-its-sports-bets-are-also-illegal/)). One trade-file analysis puts sports at only 43.7% of *dollars* for 4–10 Nov. The definition (notional vs dollars, parlays in or out) matters. **[M]**
- **Parlays are the profit engine.** Kalshi Combos were **42.3% of notional** in Aug 2026. Retail lost **$117M on Kalshi parlays Jan–Apr 2026** ($82M to market makers, $35M to Kalshi). Parlay hold was 14.7% vs NJ sportsbook parlay hold of 24.2¢ per $. The median Kalshi parlay ticket was about 8.8¢, and 62% of parlay notional came from tickets under 2¢, so users are chasing longshots. DraftKings says **more than half of Predictions customers used parlays** ([Predicted newsletter, Aug 2026](https://newsletter.predicted.co/p/do-parlays-pay-the-bills-part-3)). **[M]** Polymarket US launched combos in Aug 2026, Polymarket International ran parlays at the World Cup, and Novig has them too ([LSR](https://www.legalsportsreport.com/273397/polymarket-parlays-in-beta-testing-before-nfl-kickoff/), [GamblingNerd](https://www.gamblingnerd.com/blog/polymarket-launches-parlays/)).
- **World Cup 2026** was the international breakout. Polymarket soccer did $2B in the first 10 days (about +300%), June volume was about $10.7B, and Polymarket added about 175k new users in June ([The Block](https://theblock.co/post/405854/world-cup-boom-sends-polymarket-volume-up-300-while-kalshi-sets-open-interest-records), [Crypto Times](https://www.cryptotimes.io/2026/07/15/fifa-world-cup-mania-drives-4-25b-in-volume-to-polymarket-ahead-of-final/)). **[M]**

**Sportsbook vs PM fight (US)**
- **FanDuel Predicts** (with CME) went live in all 50 states by Jan 2026, with sports contracts only in non-OSB states. **DraftKings Predictions** offers sports contracts in about 17 states. **PrizePicks** (Kalshi-powered) and **Underdog** (owns a CFTC exchange) also launched ([Yogonet](https://www.yogonet.com/international/news/2026/01/20/117220-fanduel-launches-prediction-markets-in-all-50-states), [LSR](https://www.legalsportsreport.com/prediction-markets/underdog-predict-vs-prizepicks-predict/)). **[M]**
- **Legal:** the circuits are split. The 3rd Circuit sided with Kalshi; the 9th and 6th Circuits ruled against it; the 2nd Circuit refused to block NY/CT enforcement (3 Nov). **Petitions are pending at SCOTUS** (e.g. *Flaherty v. Kalshi*, No. 26-299). Status after Nov is unconfirmed ([Sportico](https://www.sportico.com/law/analysis/2026/kalshi-circuit-split-scotus-1234945840/), [CoinDesk](https://www.coindesk.com/policy/2026/09/25/another-appeals-court-rules-against-prediction-market-provider-kalshi-says-sports-contracts-are-subject-to-state-regulations)). **[M]** NV, MI and WA reportedly restrict Kalshi sports. **[L]**
- **Leagues and media are all in.** The NBA named Kalshi and Polymarket preferred exchanges (Oct 2026); the NHL (2025) and MLB (Polymarket) have deals; CNN and CNBC carry Kalshi on air; Dow Jones works with Polymarket ([CNBC](https://www.cnbc.com/2026/10/26/nba-kalshi-polymarket-prediction-markets.html), [Spokesman](https://www.spokesman.com/stories/2026/oct/30/kalshi-polymarket-piled-on-media-deals-ahead-of-th/)). **[M]**

**International (non-US)**
- **UK:** the UKGC (4 Feb 2026) says PM products look like **betting intermediaries** under the Gambling Act and need a licence. Polymarket is close-only in the UK and Kalshi lists the UK as restricted. Licensed alternatives are Betfair Exchange, Smarkets and Matchbook (which launched a PM product in Jan 2026) ([Gambling.com](https://www.gambling.com/uk/news/are-prediction-markets-legal-in-the-uk)). **[M]**
- Polymarket is close-only or blocked in the US (intl app), UK, FR, DE, IT, AU and parts of Canada; sources disagree on details ([Datawallet](https://www.datawallet.com/crypto/polymarket-restricted-countries)). **[L–M]**
- So the "football fans outside the US" opportunity is **commercially large but regulatorily hostile** in the UK/EU. Permissionless Solana venues (World, YeNo with football and cricket, KGeN-backed) don't publish geo lists, which is a risk judges may probe. For a hackathon, pitch it as *the product layer*, and leave licensing to the venue or operator in each market.

---

## 3. Sportsbook mechanics vs prediction markets: gap matrix

| Sportsbook mechanic | Kalshi | Polymarket | Solana venues (World / DFlow-Kalshi in Phantom & Solflare / pm-AMM) | Gap? |
|---|---|---|---|---|
| **Bet builder / same-game parlay** | Yes: Combos, incl. same-game, 2+ legs, 42% of notional [M] | Yes: Combos (US from Aug 2026; Intl from WC) [M] | **None found on World.** Unclear whether DFlow exposes Kalshi combo (MVE) markets as tokens; I couldn't verify it (the API was unreachable from my sandbox). There's a 2025 "Stak parlay engine" tweet but no live product found [L] | **Big gap on Solana** |
| **Cash-out** | "Cash Out" label = sell into the order book, plus auto-sell targets ([help.kalshi.com](https://help.kalshi.com/en/articles/13823844-portfolio)) [H] | Sell on the exchange | World: sell back to a maker; pm-AMM: swap out | Small gap. Exchange exit already *is* cash-out; the UX framing could be better (one-tap "cash out £X", partial cash-out) |
| **In-play / live** | Live in-game trading since about Mar 2026 [M] | Unclear for the US app [L] | **Flashpoint** (Solana, pre-launch: a new market opens on every goal, with creator links) ([site](https://flashpoint-site.vercel.app/)); **Touchline** won the TxODDS WC hackathon (win-prob barrier markets) | **Micro-markets ("next goal", "corner in next 5 min") are missing on the majors, but Solana hackathon teams are crowding in** |
| **Odds/profit boosts** | Not found | Not found | Not found | **Gap** |
| **Free bets / bonus credits** | Yes: sign-up bonus credit (about $25–60, non-withdrawable, 7-day expiry) and referral $25 per friend up to $1k [L–M] ([Covers](https://www.covers.com/betting/bonuses/kalshi-referral-code)) | $25-ish trading bonus [L] | World: referral program reportedly [L] | Exists off-chain. **No on-chain, composable promo primitive.** |
| **Acca/parlay insurance** ("one leg lets you down, stake back") | Not found | Not found | Not found | **Gap** (and parlays are where users lose most) |
| **Loyalty / VIP** | "Kalshi Platinum" VIP test (Jan 2026). **Volume Incentive Program killed (13 Oct 2026) amid wash-trading allegations**; replaced by targeted promos capped at $2.5k per person ([The Block](https://www.theblock.co/news/business/2026-09-30-kalshi-ends-trader-incentive-program-417247), [GamingToday](https://www.gamingtoday.com/news/kalshi-launches-new-vip-program/)) [M] | Liquidity rewards and maker rebates (daily) | Points/airdrops culture, easily farmed | **Gap: sybil- and wash-resistant, sportsbook-style loyalty** |
| **Social / groups** | Social profiles, feeds, "inner circles" and top-trader alerts (Apr 2026) [M] | **Squads** (Sep 2026): private groups, chat, share positions and combos, trade from shared slips ([Yahoo/PRN](https://finance.yahoo.com/markets/crypto/articles/polymarket-launches-squads-bringing-group-145300511.html)) [H] | Little | Majors have shipped this. Crowded with play-money apps (Called It, Barbets, Propmaker, Auracle) |
| **Copy betting** | No native copy; third-party bots (Kreo, KalshiSpy) | Third-party (FrenFlow etc.) | Flashpoint has it on its roadmap | Partial gap. On-chain track records are a real edge for *verified* tipsters |
| **Streaming + betting (watch-and-bet)** | Data in CNN/CNBC broadcasts | DAZN data overlay (trading pending) | Decrypt+Phoenix (perps on a news site) | **Gap for an embeddable "second-screen" widget** that any broadcaster, creator or publisher can drop in |
| **Shareable bet slip as a link** | Share positions in social | Share combos in Squads | **Blinks are live, but X unfurl needs the Dialect registry plus a wallet extension** ([Solana docs](https://solana.com/developers/docs/tools/actions)); **Kash** ($2M pre-seed) does reply-to-trade on X on Solana ([Cointelegraph](https://cointelegraph.com/press-releases/kash-raises-2m-pre-seed-to-bring-prediction-markets-to-x)); **Mundial** (X-native scoreline game) placed 2nd in TxODDS | A feature, not a product. Bundle it into a bigger idea |

**Read-across:** the majors have copied *liquidity-side* sportsbook features (parlays, cash-out, live, social). They have **not** copied the *monetisation and CRM layer* that sportsbooks actually run on: boosts, free bets, acca insurance, targeted promos and VIP. On Solana, even parlays are missing. That's where a sportsbook product person has a real edge.

---

## 4. Retention and monetisation problem

- **Polymarket H1 2026 report:** monthly wallet retention is about 51–57% and 3-month retention about 25–32%. Entry category doesn't change retention much ([TechFlow](https://www.techflowpost.com/en-US/article/33803)). **[M]**
- **Dune:** about **75% of users churn within 90 days**, and only **8–11% are active a year later**. **[L–M]**
- **Crypto drives onboarding; sports and high-frequency categories drive repeat engagement** (Q1 2026 retail report, [Bitget PDF](https://cdn.bitkeep.vip/operation/Prediction-Markets-Retail-Report.pdf)). **[L–M]** This is the sportsbook playbook: fixture calendar, then weekly habit, then multis.
- **Acquisition is expensive and creator-led.** Polymarket sponsored 101+ and Kalshi 140+ YouTube videos in 90 days ([Lunar Strategy](https://www.lunarstrategy.com/blog/prediction-market-marketing)). Polymarket and Kalshi lead betting-brand chat mentions on Twitch/Kick ([Stream Hatchet](https://streamhatchet.com/blog/igaming-and-betting-apps-on-live-streaming/)), but **no native Twitch/Kick PM integrations exist**. **[M]**
- **Promos are being abused.** Kalshi's volume incentive ended amid wash-trading allegations. Sign-up bonus credit is gated by KYC, and on-chain, sybil farming is the default. **"One human, one bonus" is a real, current pain.** **[M]**
- **Sportsbook growth loops that work** (from industry experience, not cited data): bet-builder plus "sweat" (live tracking of each leg), share-your-slip, odds boosts on marquee fixtures, acca insurance (cheap to fund; it converts singles bettors into multis), free bets as win-back, VIP hosts, and tipster/copy features.

---

## 5. Media + markets: the "engagement layer" thesis

- Every big sports rights holder now has a PM partner (NBA, NHL, MLB, FIFA→ADI, DAZN→Polymarket/ADI). The **embed** is the product: odds overlays on streams, predictions in the broadcast.
- On Solana, **Decrypt × Phoenix** proves a publisher will embed trading. There's no equivalent embeddable *sports PM* widget for Solana venues.
- **Creators:** Flashpoint offers a 0.5% creator rev-share link on per-goal markets (pre-launch). Kash covers X. Mundial is an X-native game. Nobody owns "a streamer runs live markets on their own stream with a Blink and an OBS overlay".
- **Builder advantage:** DAZN product experience means knowing how a broadcaster scopes an "interactive layer": latency budgets, rights and compliance, what moves ARPU. Few hackathon teams can credibly pitch "this is how a broadcaster would buy it".

---

## 6. World App / World ID and Solflare angles (re-scoped)

- Since the judge is world.xyz (§0), **World App mini-apps are not a judge-pleasing angle.** World App mini-apps run in the World/World Money app (EVM World Chain). Polymarket and Kalshi already have mini-apps there ([world.org](https://world.org/blog/announcements/title-prediction-markets-launch-on-world)). World ID → Solana exists via a 2024 Wormhole bridge, plus a community bridge in 2026 **[M/L]** ([Cointelegraph](https://cointelegraph.com/news/worldcoin-world-id-bridge-solana-blockchain-wormhole), [GitHub](https://github.com/Dexter-DAO/world-chain-bridge)), but integration work is not trivial in 5 days.
- **Cheaper sybil resistance on Solana:** **DFlow Proof** (Stripe Identity KYC bound to a wallet, free) is *already required* to buy Kalshi tokens via DFlow ([QuickNode guide](https://www.quicknode.com/guides/solana-development/3rd-party-integrations/kalshi-prediction-markets-with-dflow), [DFlow FAQ](https://pond.dflow.net/resources/faqs)). A promo engine can key "one bonus per verified human" off Proof (or World ID as an optional second provider). This is a clean answer to "how do you stop farming?".
- **Solflare angle:** Solflare already ships Kalshi markets in-wallet with "zero fees", so it needs **differentiation and retention**. A boosts, free-bet and acca-insurance layer, or a bet builder, is exactly the kind of feature a wallet can white-label. Frame the demo as "drops into Solflare's Predict tab".

---

## 7. Practical build notes (5-day reality)

- **DFlow/Kalshi tokens:** the dev endpoints need no key but **execute on mainnet with real funds**. Buying requires **Proof KYC**. Async fills need polling. Great for a *read* layer (live odds, market discovery, EPL `KXEPLGAME` markets); risky for a live demo of trading (KYC, real money, US-regulated contracts). **Unverified:** whether Kalshi combo markets are exposed via DFlow.
- **World.xyz:** no public API, so you can't build on it directly in 5 days. Show "plug-in ready" instead.
- **pm-AMM (PREDICT):** permissionless market creation on **devnet**, with an SDK. It's the realistic substrate for your own sports markets and legs, and qualifies for the $1k bounty.
- **Sports data and resolution:** **TxODDS TxLINE**, a "Solana-based sports data layer", gave hackathon builders free access and said free access continues into the 2026/27 season (EPL coverage from 21 Aug) ([TxODDS](https://txodds.net/resources/meet-the-winners-of-the-txodds-x-solana-world-cup-hackathon/)). **[M], so verify access today.** Fallback: an authorised resolver key plus a public score API.
- **Weekend fixtures 5–7 Dec 2026** (EPL, NFL Week 14, NBA) give you live matches to demo against before the 8 Dec deadline. Record the demo during a live match.

---

## 8. Candidate opportunities (long list)

| # | Idea | Why now | Main risk |
|---|---|---|---|
| A | **Solana Bet Builder**: same-game combos with correlation-aware pricing, a parlay LP vault, a live "sweat" tracker and a shareable slip (Blink/link) | Parlays are 42% of Kalshi notional and the highest-margin product; World and the Solana venues have none | Pricing correlated legs and LP risk in 5 days; resolution |
| B | **Promo engine ("Boosts & Free Bets protocol")**: on-chain free-bet credits, odds boosts, acca insurance and loyalty tiers, funded by sponsor/operator vaults, one-per-human via Proof/World ID, pluggable into any Solana PM front end (Solflare, World, pm-AMM) | Majors lack boosts and insurance; Kalshi killed volume incentives over wash trading; sportsbooks run on CRM | B2B-ish, so harder to show "people use it"; needs a consumer demo skin |
| C | **Matchday second-screen / creator overlay**: a broadcaster or streamer embeds live in-play micro-markets (pm-AMM), with an OBS overlay, Blink share and creator rev-share | DAZN/NBA embed trend; no Solana embed; strong builder fit | Crowded (Flashpoint, Touchline, Mundial, Kash); in-play resolution latency |
| D | **Verified tipster / copy-betting marketplace**: on-chain PnL-proven tipsters and subscription follows | No native copy anywhere; on-chain track records can't be faked | Third-party copy bots exist; liquidity for followers |
| E | **Private league / friends markets** | Social is a retention lever | Polymarket Squads, Kalshi inner circles and many play-money apps already exist |
| F | **Cross-venue sports odds and best-execution** (ties to seed idea #1) | Fragmentation across Kalshi, Polymarket, World and pm-AMM | Covered by other research tracks; aggregators already exist (Fors, Capitola) |

---

## Top 3 opportunities

Scores are 1–5: **Appeal** = judge appeal ("a real product people will use"); **Build** = buildable in 5 days; **Novelty**; **Fit** = fit to the builder.

### 1. "Bet Builder for Solana": same-game combos, parlay vault and the sweat
Pick 2–6 legs on one fixture (e.g. Arsenal win, over 2.5 goals, Saka to score) from pm-AMM markets, or read odds from Kalshi/DFlow. A **pricing service** quotes the combo with a simple correlation adjustment (Monte Carlo on a Poisson score model for football), not naive multiplication. A Solana program escrows the stake against a **parlay LP vault** that takes the other side, capped per ticket. A live **"sweat" view** ticks each leg green as events land, a one-tap **cash-out** quote comes from the vault, and the slip is shareable as a link/Blink. Pitch it as "the parlay layer World and Solflare don't have yet". Use the Predicted data (42% of notional, retail parlay losses, sportsbook 24% hold vs a PM's 14.7%) to argue that LPs earn a fair, transparent edge.
- Appeal **5** · Build **3** (vault and resolution are doable; correlation pricing must stay simple) · Novelty **4** (no live Solana SGP found) · Fit **5** → **17/20**

### 2. "Boost": a promo and CRM engine for Solana prediction markets (boosts, free bets, acca insurance, one-human-one-bonus)
An Anchor program plus an operator dashboard. Operators or sponsors fund a vault and define promos: a **free-bet token** (spendable only on outcome tokens; stake not returned), a **profit boost** (vault tops up winnings by X% on a named market), **acca insurance** (refund the stake as a free bet if exactly one leg loses), and **streak/loyalty tiers**. Eligibility is **one per verified human** (DFlow Proof, World ID optional), with wash-trade filters such as minimum odds and no hedged legs. The consumer demo skin is "Matchday Boosts" in a Solflare-style wallet tab. This is pure sportsbook-monetisation know-how that no PM has, and it speaks directly to the Kalshi wash-trading episode.
- Appeal **3** (infra; must show a consumer flow to land) · Build **4** · Novelty **5** · Fit **5** → **17/20**

### 3. "Matchday": a watch-and-trade second screen and creator overlay
An embeddable widget plus an OBS/stream overlay that auto-spawns **in-play micro-markets** on pm-AMM ("goal in the next 10 min?", "next corner"), driven by TxODDS live data, with a Blink to share and a creator rev-share. Pitch it as the DAZN-style interactive layer that any publisher or streamer on Solana can embed (the Decrypt×Phoenix precedent). It's eligible for the **PREDICT $1k** bounty.
- Appeal **4** · Build **4** · Novelty **2** (Flashpoint, Touchline and Mundial overlap) · Fit **5** → **15/20**

**Recommendation:** combine 1 and 2 into one consumer product: **a Solana bet builder with boosts and acca insurance built in**, pitched as "the sportsbook product layer for on-chain prediction markets". Use pm-AMM legs on devnet (PREDICT bounty), a DFlow/Kalshi read-only odds feed for realism, and Proof-gated promos. That plays directly to World (missing parlays and growth levers), Solflare (wallet differentiation) and the builder's monetisation background. Cut scope to football, one fixture type and 3-leg max.

### Key uncertainties to resolve before committing
- Whether DFlow exposes Kalshi combo/MVE tokens (if yes, idea 1 could route real parlays instead of running its own vault). The API was not reachable from my sandbox.
- TxODDS TxLINE free-access status and its latency for in-play resolution.
- World.xyz's own roadmap (parlays could ship any day; no public API).
- The Kalshi/World/Polymarket numbers come largely from secondary or affiliate sources; the SCOTUS status after Nov 2026 is unconfirmed.
- Any DAZN employment-related restrictions.
