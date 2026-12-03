# 03 — Bridges into Solana & position composability (stress-test of idea #2)

_Research date: 2026-12-02. Angle: does "bridge Kalshi/Polymarket into Solana" still have room, and what can be built on outcome tokens once they are SPL tokens? Confidence flags: **[V]** verified against a primary source or a live API call today; **[S]** secondary press only; **[?]** uncertain or conflicting._

---

## TL;DR

1. **The bridge itself is taken, and the first attempt mostly failed.** Kalshi went onto Solana as SPL outcome tokens via DFlow on 1 Dec 2025. Tokenized TVL was only about $0.9M in Q1 2026, with no sign of growth by Q3. Phantom, the biggest distributor, **moved new positions off Kalshi/DFlow to "World" from 1 Jun 2026**. DFlow's public docs **no longer list a prediction-markets product** (only spot and equities). The dev prediction-markets API host no longer resolves. [V/S]
2. **Polymarket reaches Solana only as non-transferable positions.** Jupiter Predict's API serves `kalshi`, `polymarket` and `bisonfi` (Jupiter Forecast) markets. Kalshi and Polymarket positions are **PDAs** (owner/market/side) that a keeper network fills on the underlying venue. They are **not SPL tokens**, so they can't be lent, used as collateral or bundled. US and South Korean IPs are blocked. [V]
3. **SPL/Token-2022 outcome tokens do exist on Solana today, but none suit composability.** Jupiter Forecast tokens are 5–15-minute BTC up/down rounds. World tokens are Token-2022 with a **permanent delegate**, and World has no public SDK. Legacy Kalshi/DFlow tokens are a small and shrinking supply. [V/S]
4. **On EVM, "PM-DeFi" is crowded and Solana has almost none of it.** About 90% of the EVM projects lend against Polymarket positions: Gondor, PolyLend, PredMart, Varla, Lattica, Positions Finance and others. On Solana I found **no live lending, parlay or index protocol on outcome tokens**. The reason is the point above: there are few long-dated, transferable outcome tokens to build on. [S]
5. **What this means for the hackathon:** "bridge Kalshi/Polymarket" is a weak pitch. Incumbents have done it, judges know it under-delivered, and it can't be demoed on devnet (DFlow was mainnet-only and needed KYC). The stronger form of idea #2 is to **import the price and liquidity** of the big venues into Solana-native markets that are composable by design, then **ship one composability primitive on top** (parlays/combos, or cash-out/borrow).

---

## 1. What already exists

### 1.1 Kalshi to Solana via DFlow (Dec 2025 – present)
- **How it worked:** each Kalshi market had a `yesMint`/`noMint` per settlement stablecoin (USDC or CASH). A user posted an on-chain intent, DFlow's Concurrent Liquidity Programs had it filled against Kalshi liquidity off-chain, and the protocol minted SPL outcome tokens to the user's wallet. Redemption burned winning tokens for $1 once `status` was `determined`/`finalized` and `redemptionStatus` was `open`. Scalar markets paid out proportionally. [V] [QuickNode guide](https://www.quicknode.com/guides/solana-development/3rd-party-integrations/kalshi-prediction-markets-with-dflow), [Solana.com](https://solana.com/news/dflow-prediction-markets-api)
- **APIs:** Metadata API (`/api/v1/events`, `/market/by-mint/{mint}` …) and Trade API (`/order`, `/order-status`). **Mainnet only, no devnet.** The "dev" tier meant unauthenticated mainnet with real USDC. [V] [QuickNode](https://www.quicknode.com/guides/solana-development/3rd-party-integrations/kalshi-prediction-markets-with-dflow)
- **Who can hold them:** **buying** required DFlow **Proof** KYC, which uses Stripe Identity and binds the identity to a wallet. Selling and redeeming reportedly did **not** require Proof. Geoblocking was a separate check. Transfer rules for secondary holders were never documented. [S] [dflow-proof-kyc skill](https://www.skills.sh/dflowprotocol/dflow-skills/dflow-proof-kyc), [Proof integration](https://pond.dflow.net/proof/partner-integration). Early press said some third-party front-ends gave non-US users exposure with light KYC. [S] [InGame](https://www.ingame.com/kalshis-tokenized-predictions-regulation-rebates/)
- **Traction:** Kalshi on-chain TVL was about $908k (Q1 2026) and "failed to reach any significant impact." The Q3 2026 report found no growth and "negligible balances." [S] [Robin Markets Q1](https://robinmarkets.substack.com/p/the-state-of-prediction-market-defi), [Q3](https://robinmarkets.substack.com/p/the-state-of-prediction-market-defi-f42). One social post put cumulative notional at about $37M by Jan 2026. [?]
- **Current status (important):**
  - Phantom replaced its Kalshi/DFlow system with **World** for positions opened from 1 Jun 2026. Older positions stay on Kalshi/DFlow. [S] [CryptoBriefing](https://cryptobriefing.com/phantom-taps-world-to-replace-kalshi-for-prediction-markets/)
  - Phantom's later **US** Kalshi product (28 Oct 2026) is a classic Kalshi account: Kalshi runs KYC and holds the account, funded from Phantom Cash. It is **not** tokenized. [V] [Phantom blog](https://phantom.com/learn/blog/phantom-brings-prediction-markets-to-u-s-users-adding-real-world-events-to-its-global-trading-app)
  - DFlow's docs index (`pond.dflow.net/llms.txt`, fetched today) covers only spot crypto, tokenized equities and Proof. **The prediction-markets section is gone.** `dev-prediction-markets-api.dflow.net` no longer resolves, and the prod host returns 403. DFlow's news this week is its Equities API. [V, fetched 2026-12-02] [TokenPost](https://www.tokenpost.com/news/business/66625). **[?] I found no shutdown announcement.** The product may simply have moved to partner-only access. Treat it as "not available to a hackathon builder" either way.
  - Kalshi faces heavy state-level pressure: it exited Utah on 24 Nov 2026, a NY suit is pending, and some markets are unavailable in NV, MI, LA and WA. [S] [CNN](https://www.cnn.com/2026/11/24/politics/utah-criminal-charges-kalshi-dropped), [Cryptonomist](https://en.cryptonomist.ch/2026/11/30/kalshi-prediction-market-legal-status/)

### 1.2 Jupiter
- **Jupiter Predict** started on Kalshi (Oct 2025 beta), added Polymarket (1–2 Feb 2026, funded in USDC/JupUSD with no bridging), and shipped **Forecast** (4 Jun 2026), its own Prop-AMM market where several market makers quote. [S] [The Block](https://www.theblock.co/news/defi/2026-02-01-jupiter-polymarket-solana-387945), [Solana Compass](https://solanacompass.com/news/jupiter-launches-forecast-solanas-first-native-prediction-market-with-multi-market-maker-quoting)
- **Prediction API** at `https://api.jup.ag/prediction/v1`. Keyless at 0.5 rps. **Providers today: `kalshi`, `polymarket`, `bisonfi`** [V, live call 2026-12-02]. Kalshi/Polymarket positions are **PDAs** filled by a keeper network "directly on the underlying prediction markets," with a Solana PDA vault paying winners. Unclaimed payouts are auto-claimed after 24h. Minimum order $5. **US and South Korean IPs blocked.** Beta. [V] [Jupiter Prediction docs](https://developers.jup.ag/docs/prediction)
- **Forecast** outcome tokens are **Token-2022** mints (`BISON-<pda>-UP/DOWN`) settled on Chainlink BTC/USD. They can be swapped through the **Swap API**, which has no size cap, while the Prediction API path is limited to $5–250. They settle automatically with no claim step. Issuer program `2sVcg2dB…8nY3`. [V] [Forecast docs](https://developers.jup.ag/docs/prediction/forecast)
- Market objects include a `marketResultPubkey`, which suggests results are written on-chain. **[?] Unverified whether this is readable as a resolution oracle for Polymarket/Kalshi markets.** It is worth checking on day 1, because it would give a free on-chain resolution source.

### 1.3 Polymarket
- Still runs mainly on **Polygon**. A late-2025 plan for its own Ethereum L2 ("POLY") has **no confirmed launch**. [S/?] [KuCoin](https://www.kucoin.com/news/flash/polymarket-announces-self-built-l2-network-exits-polygon)
- **Protocol V2** (Oct 2026, new markets from 2 Nov): ERC-1155 positions, pUSD collateral backed 1:1 by native USDC, and **native cross-chain transfer of positions, collateral and resolutions**. The transport is Chainlink CCIP. **It has not been activated and no chains are named.** [S] [KuCoin](https://www.kucoin.com/news/flash/polymarket-launches-protocol-v2-with-erc1155-position-contracts), [Cointelegraph](https://cointelegraph.com/news/polymarket-smart-contract-overhaul-protocol-v2). Implication: **Polymarket intends to do its own bridging.** A third-party Wormhole or LayerZero wrapper of CTF tokens would be overtaken by that, and I found none in production. [S]
- Polymarket is absorbing DeFi features itself: perps up to 20x (live 3 Sep 2026, offshore only), position yield, and the cross-chain bridge. [S] [Blockhead](https://www.blockhead.co/2026/09/07/polymarket-launches-perpetual-futures-with-up-to-20x-leverage-across-crypto-stocks-commodities/)
- In the US, Polymarket runs via QCEX (CFTC amended order 25 Nov 2025) at polymarket.us, and global polymarket.com is geo-blocked for US users. [S] [QuantVPS](https://www.quantvps.com/blog/polymarket-back-prediction-market-us-four-year-hiatus)

### 1.4 Solana-native markets with outcome tokens
| Venue | Token | Composability notes |
|---|---|---|
| **World** (world.xyz, inside Phantom; live 1 Jul 2026) | Token-2022 YES/NO, 6 dp; 1 CASH ↔ YES+NO | **Permanent delegate** (used to settle losers), CASH has freeze/clawback, operator-key resolution, Chainlink data, DFlow RFQ routing. **No public SDK** (docs gated, API returns 403). Claims 150k+ markets and a 1M waitlist. [S] [devrels.xyz](https://devrels.xyz/articles/world-prediction-market-solana), [CoinDesk](https://www.coindesk.com/web3/2026/07/01/mysterious-solana-project-world-unveiled-as-fully-onchain-prediction-market) |
| **Jupiter Forecast** | Token-2022 UP/DOWN | 5–15-minute rounds, so useless as collateral but fine as parlay legs in theory. [V] |
| **PREDICT pm-AMM** (hackathon sponsor) | PDA YES/NO mints, USDC vault | Devnet program `GV1FMGHR…N16y`, SDK `@pm-amm/sdk`. Has `initial_price_bps`, multi-outcome groups, and `redeem_pair`. **Resolution is admin-only, with no oracle** (oracles are on the roadmap). Charges a 2% swap fee. Not mainnet-grade. [V] [GitHub](https://github.com/sparkfun-labs/pm-amm) |
| Drift BET, PNP Exchange, others | various | Small or unclear 2026 traction. [S] [MadeOnSol](https://madeonsol.com/blog/solana-prediction-markets-guide) |

### 1.5 Mirrors, oracles and adjacent infrastructure
- **Pass-through mirrors** (Oraculus, Preds) show Polymarket books and leave resolution with UMA. They add no liquidity and no Solana settlement. [S]
- **Oracles:** Pyth has no PM-probability feeds and only curated symbols. **Switchboard on-demand supports custom HTTP jobs.** Its Solana docs include a prediction-market tutorial that uses a **Kalshi order-price feed** with on-chain feed-config verification. [S] (I could not reach the Switchboard docs host today.) [Solana Tracker guide](https://www.solanatracker.io/blog/solana-prediction-markets), [RareSkills](https://rareskills.io/post/solana-switchboard-oracle)
- **Public data:** the Kalshi `trade-api/v2/markets` endpoint and the Polymarket Gamma API both answered keyless today [V]. Kalshi market objects carry **`allowed_leg_misses` and multi-leg "Associated Events"**, which shows Kalshi lists **combos/parlays** natively.
- **Lending infrastructure on Solana:** **Jupiter Offerbook** (P2P, fixed rate, any asset as collateral, no oracle and no price liquidations; public beta 27 May 2026). That is a ready-made rail for "borrow against your bet" without writing a risk engine. [S] [CoinGabbar](https://www.coingabbar.com/en/crypto-currency-news/jupiter-offerbook-defi-lending-no-price-liquidations-solana). Kamino and Jupiter Lend accept tokenized stocks (>$50M) but **no outcome tokens**. [S] [KuCoin](https://www.kucoin.com/blog/solana-tokenized-stocks-hit-all-time-high-as-60m-flows-into-lending-protocols)

---

## 2. The EVM "PM-DeFi" landscape (what Solana lacks)

Sources: [Robin Markets Q1 2026](https://robinmarkets.substack.com/p/the-state-of-prediction-market-defi) and [Q3 2026](https://robinmarkets.substack.com/p/the-state-of-prediction-market-defi-f42). Note that Robin is itself a competitor, so its read is biased. Also [The Block on Gondor v1](https://www.theblock.co/news/deals/2026-07-13-gondor-v1-let-users-borrow-against-entire-polymarket-portfolio-408129).

| Category | EVM examples (mostly Polymarket) | Solana equivalent |
|---|---|---|
| Borrow against positions | Gondor (Morpho, cross-margin v1 Jul 2026, 50% LTV beta), PolyLend (P2P, fixed rate), PredMart (75% LTV, about $26k TVL), Varla (80% LTV), Positions Finance, PolyMargin | none found |
| Leverage | Lattica (10x, Polychain-backed), Ultramarkets, Robin (Dec 2026), Polymarket's own perps | Into.Space / "Space" (claims 10x; status unclear [?]) |
| Yield on positions | Robin vaults; venues now pay about 3.25–3.5% themselves | none |
| Funds and structured products | PolyFund (winding down) | none |
| Indices, baskets, oracles, cross-chain, parlays-on-tokens | **none listed anywhere** | none |

**Lessons the report draws:**
- Prediction-market open interest is small, and the on-chain share fell from more than half (Mar 2026) to about a sixth.
- New volume is mostly cheap parlays on off-chain venues.
- Median annualised volatility is about 1,400%, which makes LTV-based liquidations hard.
- Venues are absorbing DeFi features, so third parties need cross-venue margin, structured products or unsubsidised markets to be useful.

The author calls the DeFi outlook "bleak." That is a useful warning for judges' "will people use it" test.

---

## 3. Once outcome tokens are SPL, what is missing? (gap analysis)

| Gap | Real user need? | Blocker on Solana today | 5-day feasible? |
|---|---|---|---|
| **Borrow / instant cash-out against a position** | Yes. Cash-out is one of a sportsbook's most-used and highest-margin features, and EVM demand exists. | Few transferable, long-dated outcome tokens. Pricing is hard: volatility around 1,400% and jump-to-zero risk. | Yes, if collateral comes from your own pm-AMM markets and you use a fixed-haircut or P2P (Offerbook-style, no liquidation) design. |
| **Parlays / combos from tokenized legs** | Very high. Parlays are sportsbooks' main revenue line, Kalshi lists combos natively, and on-chain venues have none. | Correlation pricing, a counterparty or LP vault, and settling every leg. | Yes with a simple design: product-of-leg prices + margin, an LP "house" vault, and settlement by reading leg resolutions. |
| **Leverage on outcome tokens** | Medium. Popular in crypto, but Polymarket now offers perps. | Liquidations on binary jumps. | Risky in 5 days. |
| **Baskets / indices** ("Premier League title basket") | Low to medium | Needs many live markets | Easy to build, weak appeal |
| **Yield on idle collateral** | Low; venues already pay it | none | Easy but not differentiated |
| **Oracle for PM probabilities** (Switchboard feed of Polymarket/Kalshi/Jupiter mid) | An infra enabler, not a consumer product | Manipulation and staleness | Yes, as a component |
| **True bridge of Polymarket CTF positions** (lock on Polygon, mint SPL) | Medium | Custody trust, Polymarket's own CCIP bridge coming, US regulation | No. Too much cross-chain plumbing, and incumbents will ship it. |
| **Synthetic mirror plus hedged market making** (Solana market tracks Polymarket/Kalshi price; MM hedges on the source) | High for long-tail and non-US users, and it fixes the cold-start liquidity problem | Basis and resolution-mismatch risk; regulation if offered to US persons | Yes on devnet with pm-AMM and a keeper (hedge in paper mode) |

---

## 4. Regulatory reality: what is safe for a hackathon demo

- **Devnet with test USDC, open-source and no real users is safe.** Make it explicit in the UI and README ("devnet, non-US demo; production requires geofencing/KYC").
- **Kalshi-linked tokens:** these are CFTC-regulated event contracts, and buying required KYC (Proof). Do not build anything that helps unverified or US-restricted users acquire them. Kalshi is also being pushed out of states, with Utah gone and NY litigation pending. [S]
- **Mirroring Kalshi/Polymarket markets for real money** creates an unregistered event-contract/swap venue. Polymarket's own history: a CFTC settlement in Jan 2022 and US geo-blocking ever since. The CFTC's June 2026 NPRM on public-interest review covers registered venues only, and offshore/DeFi activity sits in a grey area. [S] [Federal Register NPRM](https://www.federalregister.gov/documents/2026/06/12/2026-11854/prediction-markets-public-interest-determinations), [Holland & Knight](https://www.hklaw.com/en/insights/publications/2026/06/cftc-proposes-comprehensive-framework-for-public-interest-review). One report says the CFTC may treat PM bets as swaps and target DeFi, but it is **unverified [?]**. Chair Selig has promised DeFi/PM guidance, and I could not confirm it has been issued.
- **Jupiter Predict** blocks US and KR IPs. Any production build that uses Jupiter's API inherits that geofence.
- **Sports and in-game micro-markets** are where the CFTC NPRM flags "likely contrary to public interest" (player injuries, officiating, discrete in-game actions). Avoid these as headline demo markets. Settle on final scores and outcomes.
- For a **DAZN-style** pitch, frame production as B2B2C infrastructure that licensed operators or non-US jurisdictions plug in under their own licences. Do not present it as a consumer gambling venue.

---

## 5. Technical feasibility in 5 days

| Component | Status | Effort |
|---|---|---|
| Polymarket and Kalshi read-only prices and resolutions | Public keyless APIs working today [V] | trivial |
| Jupiter Prediction API (kalshi/polymarket/bisonfi discovery, orderbooks) | Keyless 0.5 rps works [V]; positions are PDAs | trivial (read-only) |
| pm-AMM markets on devnet (create, seed at an external price, swap, admin resolve) | Program and SDK on devnet [V] | about 1 day to integrate |
| Switchboard on-demand custom HTTP feed (Polymarket mid / Kalshi yes-price) on devnet | Documented pattern [S] | about 1 day; risk around docs and devnet queue quirks |
| Custom Anchor program (parlay vault or cash-out vault) holding pm-AMM YES mints in PDAs and reading resolution | standard Anchor | 2–3 days |
| Keeper (TS): re-price the mirror toward the source, resolve from the source result, paper-hedge | standard | 1 day |
| DFlow Kalshi tokens | **Not usable**: mainnet-only, needed KYC, and the public prediction API appears gone | skip |
| World tokens | No SDK; permanent delegate | skip (mention as a future integration) |
| Real Polymarket hedging | Needs a funded Polygon account and geo-eligibility | paper mode only |

**Key design implication:** don't depend on third-party outcome tokens. Make your own markets the collateral and legs by mirroring big-venue prices into pm-AMM. That also qualifies for the **PREDICT Spark bounty**.

---

## 6. Candidate ideas (idea #2, reshaped)

**A. "ParlayKit": tokenized combos on Solana with a be-the-house LP vault.**
- Users build a 2–5-leg parlay from Solana outcome tokens (pm-AMM mirror markets of real EPL, NFL or NBA fixtures, priced from Polymarket/Kalshi).
- The program quotes the product of leg prices plus a margin, mints a **parlay SPL token** (transferable, so it can be sold or cashed out), and escrows the stake in an **LP house vault**. The vault can hedge by buying a fraction of each leg.
- Settlement reads each leg's resolution.
- Why Solana: parlays need many cheap transactions and composable legs.
- DAZN fit: parlays plus the LP house is the sportsbook P&L engine moved on-chain. It is embeddable by media and fan apps, and it plugs into idea #1 (the API layer).

**B. "Mirror": liquidity import for Solana prediction markets.**
- Spin up a Solana pm-AMM market that mirrors any Polymarket or Kalshi market. It is seeded at the source price via `initial_price_bps`, and a keeper and arbitrage loop keep it aligned.
- The keeper paper-hedges on the source venue and resolves from the source result (or from a Switchboard job).
- It gives long-tail and non-US Solana apps deep, correctly priced markets on day 1, with composable SPL tokens that nobody else offers. Jupiter's Polymarket positions are PDAs, and World has no SDK.
- This is the most literal and defensible version of "bridge into Solana."

**C. "Cash Out": an instant-liquidity and borrow vault for outcome tokens.**
- Users deposit a YES token and either sell it to the vault immediately at oracle-mid minus a dynamic spread (a sportsbook-style cash-out), or borrow USDC at a fixed haircut with no price liquidation and the loan due at resolution (Offerbook model).
- LPs earn the spread.
- The EVM category is crowded, but Solana has nothing, and it is a demo every sportsbook PM understands.

**D. Prediction-probability oracle (Switchboard feeds of cross-venue consensus).** An infra enabler that is better as a component of A, B or C than as an entry on its own.

**E. Real CTF bridge (Polygon to Solana wrapper).** Not recommended: Polymarket's own CCIP bridge is coming, it needs custody trust, and it's too much for 5 days.

---

## Top 3 opportunities (scored 1–5)

| # | Opportunity | Judge appeal ("real product people will use") | Buildable in 5 days | Novelty | Fit to DAZN monetisation/growth + betting PM |
|---|---|---|---|---|---|
| 1 | **ParlayKit**: tokenized parlays/combos with an LP "house" vault, built on mirrored Solana outcome markets | 4 | 3 | **5** (no on-chain parlay-of-tokens product found on any chain) | **5** |
| 2 | **Mirror**: liquidity import of Polymarket/Kalshi prices into composable Solana pm-AMM markets (keeper plus paper hedge; PREDICT bounty-eligible) | 4 | **4** | 3 (pass-through mirrors exist; a hedged, composable mirror does not) | 3 |
| 3 | **Cash Out**: instant cash-out plus fixed-term borrow against outcome tokens | 3 | **4** | 2 (crowded on EVM, empty on Solana) | 4 |

**Recommended combination:** build **#2 as the substrate** (1.5–2 days: mirrored EPL/NFL markets on pm-AMM devnet with a keeper) and **#1 as the headline product** (2.5–3 days: parlay program, LP vault, simple web UI). Mention #3 in the roadmap, or add a one-click "cash out" on the parlay token if time allows, which is the most sportsbook-native demo moment. This answers the judges' question directly: a real betting behaviour (parlays plus cash-out) that only works because the legs are composable Solana tokens.

### Key uncertainties to flag
- **[?] DFlow prediction-markets status.** The docs and dev host are gone, but I found no shutdown announcement. It may be partner-only now. Either way it's not usable for the build.
- **[?] Jupiter `marketResultPubkey`.** If it is an on-chain resolution record for Polymarket/Kalshi markets, it removes the need for a custom resolver. Check on day 1.
- **[?] Switchboard devnet custom-feed reliability.** The docs host was unreachable today. Fallback: a keeper-signed price with on-chain staleness checks (centralised, but acceptable for a demo).
- **[?] Correlation in same-game parlays.** Product-of-probabilities misprices correlated legs. For the demo, restrict to cross-game legs, or add a correlation haircut.
- **pm-AMM** carries a 2% fee and admin-only resolution. The admin key must be held by your keeper and disclosed as a centralisation point.
- Several traction figures (Kalshi on-chain TVL, World's market count, Space/Into.Space status) come from single secondary sources.
