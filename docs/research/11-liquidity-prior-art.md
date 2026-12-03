# 11: Liquidity model prior art (A11 "community LP vault is the house + hedge into Polymarket")

*Researched 3 Dec 2026. Adversarial. Confidence tags: **[H]** primary source (docs, governance text, on-chain/PR) or several agreeing sources; **[M]** one decent secondary source; **[L]** affiliate/review/marketing or my own recollection, unverified.*

## TL;DR

1. **The exact combination has not been done anywhere I could find.** No live or dead product combines (a) a community LP vault that is the house for sports bets, (b) epoch share accounting with a high-water-mark fee and first-loss reserve, (c) on-chain goal-triggered suspension to protect LPs, and (d) automated hedging of the vault's net book into an external exchange (Polymarket). **[M: absence of evidence after targeted searches]**
2. **Every component exists separately, and the sports-specific versions mostly struggled.**
   - **Solana:** Divvy.bet ran a "be the house" sports pool from 2021–24, did about $4.2M lifetime volume, and is now effectively dormant. So "first LP-backed sportsbook on Solana" is **false**.
   - **EVM:** Azuro's singleton LP pool is paused and withdraw-only after a 6 Oct 2026 security incident and a "reassess the model" notice.
   - **Overtime** is the closest design twin: weekly rounds at full settlement, share accounting and a performance fee. Its LPs were **net-negative for an extended period**, with a realised edge of only about 1–2%. When the pools turned profitable in 2026, the **protocol kicked external LPs out (OIP-265, June 2026) to keep the profit**.
3. **The best success story to cite is JLP**, Jupiter's LP pool, with about $600–700M TVL in Nov 2026 (peak about $2.65B in Sep 2025). Anyone can be the house against perps traders, and LPs get 75% of fees. **Be careful with it:**
   - JLP's returns come mostly from fees plus asset beta, not from beating traders.
   - Its Solana copies (Flash Trade FLP, Adrena ALP) collapsed or shut down in 2026. JLP won because of distribution, not pool design.
   - The best *sports* proof points are Overtime's Arbitrum LP (+106% from launch to May 2024, and pools "performing well" by June 2026) and Kalshi/Polymarket combos, where professional market makers profitably take the house side of parlays.
4. **The failure modes are consistent across products:**
   - thin realised edge, eaten by fees taken off the top (volume fees, affiliates, frontends, data providers);
   - toxic flow from latency and sharp bettors, which an on-chain book **cannot limit by account**;
   - **pro-cyclical LP capital** that leaves when needed and returns when yields are proven;
   - smart-contract and NAV-manipulation exploits (GMX V1 $42M, Drift $285M, Azuro Oct 2026);
   - no distribution.
5. **The top changes for A11:**
   - Count pm-AMM LVR as a cost: a dynamic pm-AMM loses about 50% of seed by expiry.
   - Add a bet delay / two-phase fill for in-play bets on top of suspension.
   - Assign each position to an epoch by its maturity, and gate withdrawals by a coverage ratio (gTrade-style).
   - Add drawdown circuit-breakers (WINR-style).
   - Have the protocol co-invest a junior tranche.
   - Hedge only the tail and make the hedge pay for itself, because hedging at about 4–5% cost eats a 5% acca margin.
   - Correct the plan's claims about Azuro and Overtime (see section F).

---

## A. Comparison table

| # | Comparable | Chain | Active | Status (late 2026) | Size | LP returns | Mechanism (shares/epochs · fees to LPs · reserve · hedging · caps) | Why it succeeded / failed | Conf. |
|---|---|---|---|---|---|---|---|---|---|
| 1 | **Jupiter JLP** (perps LP = counterparty) | Solana | 2023– | **Live, dominant** | TVL ~$595–632M (Nov 2026); peak ~$2.65B (Sep 2025) | 2026 yield "20–50% APY" (secondary); +116% from 1 Jan 2024 to Mar 2025, mostly SOL/BTC beta + fees | Instant mint/burn at oracle AUM (no epochs) · **75% of fees to LPs** · no separate reserve; trader PnL hits pool · no hedging (beta is the product) · AUM caps, per-custody target weights, OI caps | **Distribution** (Jupiter's front-end funnel of mostly-losing retail traders), oracle-priced assets so NAV is computable in real time, simple product. Trader PnL was negative over long periods (e.g. −$57M net over 4 weeks in Aug 2024) | H (TVL, 75%), M (returns) |
| 2 | Flash Trade FLP / Adrena ALP (JLP clones) | Solana | 2024–26 | **Flash closed 31 Aug 2026; Adrena TVL ~$43k (peak $26.75M)** | small | FLP.1 +37%, ALP +15% (Mar–Jul 2025) | Same GMX/JLP model; Flash paid up to 90% of fees to LPs | Same mechanism as JLP, but **no flow** → shrinking participants, failed sale (Flash) | H (Flash), M |
| 3 | **Drift** insurance fund / vaults / BET | Solana | 2021–Apr 2026 | **Exploited ~$285M on 1 Apr 2026** (fake-token oracle manipulation plus compromised multisig/durable nonces); relaunched as Velocity; BET not relaunched | pre-hack TVL ~$550M | IF stakers got hourly revenue share | IF: per-asset vaults, **13-day unstake cooldown, gains during cooldown forfeited**, losses backstop bankruptcies. BET: order book with Drift's existing market makers (no dedicated house/LP vault found); shortfalls socialised into settlement price | Not an LP-economics failure: **admin-key/oracle exploit**. The IF reportedly survived because the protocol paused first | H (exploit), M (IF), L (no BET LP found) |
| 4 | **Divvy.bet** | Solana | 2021–24 (DVY token still trades thinly) | **Dormant / negligible** | $4.2M lifetime volume, 33k wagers (Mar 2024, self-reported) | not published | "House Pool": anyone deposits and gets LP tokens · profits return to pool · per-match max-risk caps, odds rebalanced on volume, pool lock "against manipulation" | **No distribution / no flow**; pre-match only; small token-driven community. No public evidence of an LP blow-up, it just faded | M |
| 5 | **Closer** | Solana | Oct 2026– | **Live, #1 Solana PM** | $7.66M/7d (59% of Solana PM, 30 Nov) | n/a, **no LPs** | House LMSR per match funded by the team; **1.5% buy fee, 100% to a Squads treasury**; "no LPs, no token, no revenue share" (DefiLlama PR) | Proves demand for in-play on Solana. Its house is centralised, so there is no LP design to copy or beat | H |
| 6 | world.xyz | Solana | Jul 2026– | Live in Phantom | ~$5.3M/7d | n/a | Complete-set vault (1 CASH ↔ YES+NO) plus **RFQ makers** (JanusFI in-house, BisonFI) via DFlow; ~2–3% maker spread | Market makers hold the risk, not a community pool | M |
| 7 | PREDICT pm-AMM vaults | Solana | 2026– | Live (devnet/mainnet-beta, unaudited) | tiny | Dynamic pm-AMM LP **expects ≈W₀/2 at expiry** (simulated 0.518) | Commitment vaults (crowd-funded seed), Bet Vault v2, LP residual accrual · 2% fee split 50/50 DAO/creator, **LPs get no swap fee** | Primitive only. Its LP economics are a *cost* unless creator-fee volume ≈50× seed | H (repo) |
| 8 | Hedgehog / Triad | Solana | 2021– / 2024– | Hedgehog thin (TVL ~$46k); Triad Brazil-focused, sports PMs restricted there from May 2026 | small | n/a | AMM/no-loss pools; Triad fixed-fee binaries | Irrelevant scale | L |
| 9 | **Azuro** | Polygon, Gnosis, Base, Chiliz… | 2021–2026 | **Paused.** "Betting operations currently paused as we reassess the model". LP page: "adding liquidity is disabled; you can still withdraw"; LPs of the Polygon USDT pool compensated 2 Nov 2026 for a **6 Oct 2026 security incident** | $361–400M+ lifetime volume; DefiLlama TVL now ~$54k; ~$3.3M/30d by Oct 2026 | Claimed 15–20% APY historically (incl. AZUR incentives); ~12% late 2025; DefiLlama shows negative months (e.g. ~−$288k Jun 2025) and **negative gross-revenue quarters** | Singleton "Liquidity Tree" pool · **7-day lock then withdraw any time** (so a new deposit inherits open-bet risk and "almost certainly" shows early losses) · profits split LPs/DAO/data providers/frontends (one example: **LPs got only 20%** of a $400 profit; frontend rewards can't go negative) · "virtual fund" stop-loss pauses outcomes near zero · fixed margin (~7.5% example) · no hedging | Multi-cause: frontend-dependent flow faded, fee leakage to non-LPs, then the security incident. The pause notice gives no explicit "LP losses" reason, so **don't claim it failed on LP economics alone** | H (status), M (economics) |
| 10 | **Overtime (ex-Thales)** Sports AMM / Parlay AMM LP | Optimism, Arbitrum, Base | LP open Oct 2022 → closed Jun/Jul 2026 | **Live; treasury is sole LP since OIP-265** | 30d DEX vol ~$8.3M, TVL ~$0.98M (DefiLlama, Dec 2026) | Arbitrum Single LP **+106%**, OP +59% / Parlay +33%, **Base −9% / Parlay −7%** (May 2024). OIP-255 (Feb 2026): "**LPs have been net losing over an extended period. Most external LPs have exited**". OIP-264 (Jun 2026): "pools have been performing well" | **Weekly rounds (Tue 09:00 UTC)** chosen so the weekend is captured and nothing is unresolved · deposits only for the next round, withdraw signalled during the round and paid after round PnL · each market belongs to the round of its maturity · `defaultLiquidityProvider` (treasury) tops up thin rounds · **2% SafeBox fee on volume** + affiliate cuts + **30% performance fee on profitable rounds** (cap raised to 50%) · per-market directional risk caps · live bets via request → Chainlink-node confirmation with slippage and a timeout | Failure phase: **realised edge only ~1–2%** while the 2% volume fee was taken off the top; "cannot selectively restrict winning users"; "oracle, latency, and volatility risk"; LP flight. Success phase: once profitable, the protocol **internalised the book** ("why leak ~50% of profits… external LPs leave when liquidity is most needed and return once yields are proven") and cited AI-driven exploit risk. Treasury liquidity now also **quotes Polymarket Combos as an RFQ maker** and takes MollyBet flow | **H** (OIPs, docs) |
| 11 | SX Bet | SX Network (own L2) | 2019– | Live, smaller; SX token being sunset (snapshot 15 May 2026) | ~$44–78M/30d | n/a, **no house** | P2P order book; professional MMs via free API; P2P parlays priced by competing MMs (Oct 2025) | Avoids house risk entirely; liquidity depends on a few pro MMs | M |
| 12 | BetDEX / Monaco | Solana | 2022– | **Order book reportedly moved off-chain**; deposits/withdrawals on-chain | $0.5–1M open liquidity (old) | n/a | Exchange with market makers, commission on net winnings | On-chain exchange liquidity was too thin. Single source on the move off-chain | L/M |
| 13 | **WINR Protocol** bankroll (JustBet) | Arbitrum / WINR chain | 2023– | Live | Bankroll ~500.8M WINR (Jul 2026, promotional) | not audited | Internal shares, **epoch-settled deposits/withdrawals**, **100% NGR to bankroll**, **HWM: while below HWM all revenue restores it first** · max payout **2% of bankroll**, cut to 1% after a 3% drawdown from the rolling 24h high · **halt betting at 10% drawdown** (if also ≥5% below 24h ago) · no reserve | Casino games have a mathematically guaranteed edge. That is **not** comparable to sports, but the risk-control template is excellent | H (docs) |
| 14 | BetSwirl | Polygon/BNB/Arbitrum/Base | 2021– | Live, small | small | n/a | Casino house edge 2.4–3.5% split Bank/Partner/Dividends/Treasury/Team | RNG edge; small | L |
| 15 | **Hyperliquid HLP** | Hyperliquid L1 | 2023– | Live | ~$160M TVL, trailing APR 10.89% (3 Dec 2026), was −0.11% on 2 Nov | +70% from 1 Jan 2024 to Mar 2025; two events ≈41% of lifetime PnL | Protocol market-making vault + liquidator · deposit lockup (4 days for HLP, from memory [L]) · user vaults pay the leader ~10% of profit, leader must hold ≥5% [L] | Success: MM spread plus liquidation profits, with a huge exchange behind it. Failures: **JELLY (Mar 2025)**, where the vault inherited a squeezed short with >$10M unrealised loss and validators delisted the market to save it; a $4M one-day loss to margin-design gaming; ~40% TVL outflow in a week | H (JELLY), M |
| 16 | GMX GLP / GM | Arbitrum, Avalanche | 2021– | GLP v1 deprecated; GM live | — | historically positive (fees + trader losses) | Oracle-priced pool, ~70% fees to LPs (GLP; recollection [L]); isolated GM pools | **AVAX manipulation $565k (Sep 2022)** from zero-price-impact design → OI caps. **V1 exploit $42M (Jul 2025)**: reentrancy **inflated the AUM calculation, then redeemed GLP at the inflated price** | H |
| 17 | **gTrade gToken vaults** | Arbitrum/Polygon/Base | 2022– | Live | — | positive while traders net-lose | **3-day epochs**; open PnL snapshotted 4×/epoch; **withdrawal delay of 1/2/3 epochs depending on collateralisation (>120% / >110% / else)**; per-epoch cap on PnL change against oracle manipulation; over-collateralisation buffer above 100% (excess historically used for GNS buybacks) | Best-in-class **anti-run, anti-front-run withdrawal design** for a counterparty vault | H (docs) |
| 18 | Kalshi / Polymarket **combos** | CFTC exchanges / Polygon | 2025– | Live, growing fast | Kalshi parlays ~22% of exchange volume by Apr 2026; ~$35M parlay fees in 2026 | MMs profitable (Citizens: retail loses ~45% more on combos than on sportsbook parlays) | **RFQ to institutional makers** (e.g. Susquehanna takes the "No"); Polymarket makers have 400 ms to quote; Overtime is one of them | Professional market makers can price and hedge correlated parlays and make money being the house. This is the strongest evidence that **acca-house economics work** | M |
| 19 | Traditional A-book/B-book | off-chain | decades | Standard practice | Flutter 2025 structural sportsbook margin 14.2%, net 8.9% | n/a | B-book recreational flow, A-book or limit sharps; lay off big liabilities to exchanges (Betfair) or larger books; in-play suspension and bet delay | Works because books **can limit or ban winners** and have near-zero latency. On-chain books can't (Overtime OIP-255) | M |
| 20 | Betfair in-play delay | off-chain | 2000s– | Standard | — | — | **1–12 s bet delay** in-play so unmatched bets can be cancelled when a goal happens; market suspended on events | Protects layers (the "house" side) from courtsiding/latency | M |
| 21 | Bankroll-as-a-Service (iBankroll) | off-chain | 2024– | Growing (Hub88, St8, MonkeyTilt May 2026) | private | private | Outside capital underwrites operators' variance so they can raise VIP/sportsbook limits | Proves demand for **third-party risk capital behind a book**, but it is professional capital, not retail LPs | L (company PR) |
| 22 | Betting syndicate / betting funds (Priomha, Galileo/Centaur, etc.) | off-chain | 2000s– | Mostly closed; several 2025–26 syndicate collapses/Ponzis | small | Priomha CEO claimed 17% avg (2015) | Pooled bankroll run by a manager | Opaque, manager risk, frequent fraud. On-chain transparency is a real advantage here | L |

**Hedging into an external venue on-chain:** I found **no on-chain vault or protocol that automatically lays off a sportsbook's net exposure on Polymarket or Betfair** (searches for vault + hedge + Polymarket/Betfair returned only arbitrage bots and calculators). Closest:
- Overtime does the *reverse*: its treasury book **sells** combos into Polymarket's RFQ and takes MollyBet flow.
- A retired open-source Polymarket sports MM bot quoted and hedged (about $5k net).
- Traditional books lay off on Betfair or with larger books.

**[M]**

---

## B. Answers

### (A) Has this exact combination been done?
- **On Solana: no.** Divvy.bet did a community house pool for sports (pre-match, no epochs/HWM found, no hedging, no suspension) and faded. Closer is a house, but a centralised one. JLP is the "anyone can be the house" success, but for perps. No Solana product hedges a book into Polymarket.
- **Elsewhere: no, but Overtime is about 70% of it.** It has weekly settled rounds, share accounting, a performance fee to the protocol, per-market caps, live betting with a confirmation step, a treasury top-up LP, and a live Polymarket integration (as a seller of combos, not a hedger). Missing pieces: the community vault no longer exists (OIP-265), there is no first-loss reserve or HWM, no goal-triggered on-chain suspension, and no hedging *out* to Polymarket. Azuro adds a stop-loss "virtual fund" pause but has no epochs or hedging. WINR has the HWM plus drawdown breakers, but for casino games.
- **Traditional: yes, conceptually.** "B-book recreational flow, lay off excess on Betfair" is the standard bookmaker model. What's new is doing it with retail LP capital, on-chain, with automated hedging into a crypto exchange.

### (B) What is proven, what failed, and why

**Proven:**
- **Retail LPs will fund a counterparty pool at scale** when there is recreational flow. JLP is the pitch line: "JLP for sports". Use it as an analogy for the *mechanism and market appetite*, not for returns.
- **An on-chain sports book can be profitable.** Overtime's Arbitrum LP made +106% from 2023 to May 2024, and its pools were "performing well" by June 2026, enough that the DAO wanted all the profit. Kalshi/Polymarket combos show the parlay house side is very profitable for professional market makers.
- **Epoch settlement at full resolution works operationally** (Overtime weekly rounds, gTrade 3-day epochs, WINR epochs).
- **HWM / restore-first and drawdown circuit-breakers** are implemented on-chain (WINR).
- **Per-market directional caps** are standard (Overtime, Azuro, Divvy, Debets with a 1% max payout).

**Failed, and why:**
1. **Thin realised edge plus fee leakage.** Overtime's realised edge was about 1–2%, yet a 2% fee came off the top, so LPs were "net losing over an extended period" (OIP-255). Azuro split profit with frontends, data providers and the DAO (in one example LPs got about 20%), and frontend rewards could not go negative. **Lesson: anything taken from volume before LP PnL can make LPing negative-EV.**
2. **Toxic flow on-chain.**
   - "Cannot selectively restrict winning users" plus "oracle, latency and volatility risk" (OIP-255/265).
   - Overtime's early lessons came "the hard way with low liquidity sports and preseasons", and it fixed oracle frontrunning before opening LP (TIP-99).
   - Hyperliquid's HLP was gamed via its margin design and the JELLY squeeze.
   - GMX was gamed via zero price impact.
3. **Pro-cyclical LP capital / runs.** "External LPs leave when liquidity is most needed and return once yields are proven" (OIP-265). HLP saw about 40% TVL outflow in a week after a loss. Azuro research flagged "exit runs and liquidity death spirals".
4. **NAV/AUM manipulation and contract risk:**
   - GMX V1: inflated AUM, then redeemed ($42M).
   - Drift: oracle manipulation with a fake token plus key compromise ($285M).
   - Azuro: incident on 6 Oct 2026.
   - Overtime ended public LP partly because "a single large exploit is a survival-level event" given AI-driven exploit discovery.
5. **No distribution.** Divvy, Flash Trade and Adrena used the same mechanisms as JLP and died. Pool yield is downstream of recreational flow.
6. **Small-sample variance.** Overtime Base LP was −9% because "one large win or loss can distort results" on a small pool.

### (C) Concrete design changes for A11

| Area | Current A11 | Change | Precedent |
|---|---|---|---|
| **pm-AMM LVR** | "Vault seeds every pm-AMM market… receives 1% creator fee" | Book **expected LVR as a cost line**. A dynamic pm-AMM LP expects to lose about 50% of seed by expiry, so break-even needs creator-fee volume of about 50× seed. Seed small (`suggest_l_zero`), open at the TxODDS fair price, and show "LVR vs fee" in the vault P&L. Note that the other 1% of the 2% swap fee goes to the PREDICT DAO and leaks out of the house | 04-deep-tech research; Moallemi/Robinson |
| **Pillar 4 vs LP protection** | "Any arbitrage bot can trade against Polymarket" | Arbitrage bots *are* the LVR and, in-play, the toxic flow. Keep it open for pre-match. For in-play windows, close betting N seconds before window end and suspend on any event flag, not just goals (red card, penalty, VAR) | Betfair suspension; Sportradar betstop |
| **In-play toxic flow** | Suspend on goals | Add a **two-phase in-play fill**: the bet request is held 3–8 s and filled only if no event arrived and the price is still within slippage. This is Betfair's delay and Overtime's request→confirm pattern. Suspension alone loses the race when the feed lags the stream | Betfair 1–12 s delay; Overtime LiveTradingProcessor |
| **Epoch membership** | Daily 06:00 CET "when every market and acca is settled" | That isn't true for weekend accas (Sat+Sun legs) or late kick-offs. **Assign each position to the epoch of its maturity** (last leg), as Overtime does. At each epoch, NAV = settled cash − **reserved max liability of carried positions** (conservative), never a mark-to-model. This also blocks GMX-style AUM inflation | Overtime TIP-99/OIP-259; GMX V1 exploit |
| **Withdrawal queue** | Queue processed daily | Use a gTrade-style **coverage-gated delay**: withdraw next epoch if NAV / open liability > 3×, otherwise 2–3 epochs. Cap withdrawals at e.g. 20% of NAV per epoch, pro-rata, with the rest rolling over. A cancelled request forfeits that epoch's gains (Drift). Capacity caps shrink automatically as NAV falls | gTrade, Drift IF |
| **Fee split** | 80/10/10 above HWM | Keep. It is more LP-friendly than Overtime (2% volume fee + 30–50% performance fee) or Azuro (about 20% to LPs). **Never add a volume fee or affiliate cut ahead of LP PnL**: that is exactly what made Overtime LPs negative. Fund affiliates/promos from the protocol's 10% | OIP-255, Azuro |
| **HWM** | Protocol fee only above HWM | Use a **global share-price HWM**, plus WINR's "restore-first" rule. Let the reserve keep accruing below the HWM only from realised profit. Publish HWM and drawdown on-chain | WINR |
| **Reserve** | 10% first-loss reserve | Cap it (e.g. 10% of NAV, then overflow to LPs) and define when it may be drawn (only on an epoch loss). **Have the protocol co-invest a junior tranche** (e.g. ≥5% of NAV, first-loss before the reserve). This answers OIP-265's "LPs only show up for the reward" and Hyperliquid's ≥5% leader stake | Hyperliquid vaults [L], OIP-265 |
| **Default LP** | — | Treasury as `defaultLiquidityProvider` for cold start and thin epochs. That is how Overtime ran for 6+ months before opening LP | TIP-99 |
| **Caps** | Liability as % of NAV | Concrete defaults: max payout per acca ≤1–2% of NAV; per-fixture net liability ≤5–10%; total open liability ≤50%. Add **circuit-breakers**: at a −3% drawdown from the 24h high, halve the caps; at −10%, halt new house bets until review | WINR, Debets 1%, Azuro stop-loss |
| **Hedging** | Lay off net exposure on Polymarket via Jupiter above a limit (~5% cost) | Hedge **only the tail above the cap**, because a ~4–5% round-trip cost (Jupiter builder fee of up to 2% + Polymarket fee + spread) is about the whole 5% acca margin. Hedge acca liability only when the last 1–2 legs remain. Track **basis risk**: Polymarket vs TxODDS resolution and void rules (abandonment, extra time), non-atomic fills, and the timing mismatch between devnet and mainnet. Report "hedge cost / margin saved" | QuantVPS non-atomic warning; Jupiter FAQ |
| **Inflow, not just outflow** | — | Roadmap: become an **RFQ maker on Polymarket Combos** the way Overtime's treasury does, selling our acca pricing into Polymarket's flow. That is the "liquidity bridge" in both directions | Overtime docs |
| **Metrics to show** | Vault P&L with suspension on/off | Also show **realised hold % per product** (target >3%; Overtime only managed 1–2%), LVR vs creator fees, largest single loss as % of NAV, and coverage ratio | — |

### (D) Updated uniqueness verdict for the liquidity model

- **"Community LP vault as the house" alone: not unique.** Divvy did it on Solana, and Azuro, Overtime, WINR and JLP did it elsewhere. Several struggled, and the best sports example (Overtime) shut it down. Don't pitch it as novel; pitch it as *learned from*.
- **"Epoch share accounting + HWM + reserve + caps": not unique, but best-practice synthesis.** Overtime rounds, WINR HWM and breakers, gTrade gating. That is credible, and judges will see it as mature design.
- **"On-chain goal suspension tied to LP protection on an open AMM": novel in implementation** (Azuro's stop-loss pause and Betfair suspension are the analogues). Add the delay or it's incomplete.
- **"Vault auto-hedges net exposure into Polymarket via Jupiter on Solana": no precedent found anywhere.** This is the genuinely unique pillar. It is also the riskiest economically (cost about equals margin) and operationally (non-atomic, cross-venue basis).
- **The bundle as a whole: unique.** The honest one-liner: *"Overtime proved an on-chain book can make money, then kicked its LPs out to keep it. JLP proved Solana retail will fund the house. We combine the two: a community-owned book with bookmaker-grade protection, laying off its tail risk into Polymarket."*

---

## C. Corrections to make in PLAN.md (A11)

1. "Azuro paused betting" is correct, but don't attribute it purely to liquidity economics. The pause follows a **6 Oct 2026 security incident** plus "reassess the model". Its weak economics are visible separately (TVL about $54k, negative revenue quarters).
2. "Overtime ran LP pools… unprotected, unhedged pools bleed" needs nuance. Overtime LPs **did** bleed (OIP-255, Feb 2026), but **by June 2026 the pools were profitable and the DAO internalised them** (OIP-265). The cause was a thin edge plus a volume fee and the inability to limit winners, not just the lack of hedging.
3. "New on Solana" for the community vault is **wrong**: Divvy.bet (2021–24). Say "first on pm-AMM, and the first anywhere to hedge into Polymarket".
4. "BetDEX moved off-chain" rests on a single source (Solana Compass). Tag it [M].

---

## D. Uncertain claims (flagged)

- HLP 4-day lockup, Hyperliquid's 10% leader share and ≥5% leader stake, and GLP's ~70% fee share are from my recollection. Not verified this session.
- The Azuro "LPs got 20%" figure comes from one sponsored Decentralised.co example. The actual split percentages were not found.
- Terabytetriangle's figures (Azuro TVL $140M, Overtime $68M, May 2026) **conflict with DefiLlama**, so I treated them as unreliable and excluded them.
- The 2026 Jupiter Combos launch conflicts with Jupiter's FAQ ("no parlays"). Who backs those combos is unknown (probably Polymarket RFQ makers).
- No dedicated Drift BET LP vault was found. BET used Drift's market makers and order book.
- WINR bankroll TVL is from a promotional page.

## Sources

- Overtime OIP-265 (end public LP): https://github.com/thales-markets/overtime-improvement-proposals/blob/main/OIPs/OIP-265.md
- Overtime OIP-255 (LPs net losing, 1–2% edge): https://github.com/thales-markets/overtime-improvement-proposals/blob/main/OIPs/OIP-255.md
- Overtime OIP-264 (perf fee to 50%), OIP-256 (casino, sportsbook thin margins), OIP-259 (default round underwriting), TIP-99 (weekly rounds), TIP-136 (partial withdrawals): same repo, `/OIPs/`
- Overtime AMM and liquidity docs: https://docs.overtime.io/learn-about-overtime/overtime-amm-and-liquidity-mechanics ; live markets: https://docs.overtime.io/learn-about-overtime/onchain-live-markets
- DL News, Overtime LP returns (May 2024): https://www.dlnews.com/articles/web3/users-can-be-the-house-on-sports-betting-platform-overtime/
- degenstake Overtime review (Oct 2026): https://degenstake.bet/reviews/overtime-markets
- Azuro homepage (pause): https://azuro.org/ ; LP app (withdraw-only, 6 Oct incident compensation): https://azuro.org/app/liquidity ; X restore post: https://x.com/azuroprotocol/status/2109670975692247488
- Azuro LP docs (7-day lock, early negative returns): https://gem.azuro.org/knowledge-hub/how-azuro-works/protocol-actors/liquidity-providers
- Decentralised.co on Azuro (Nov 2025): https://www.decentralised.co/p/trending-liquidity
- CryptoRank Azuro: https://cryptorank.io/insights/research/azuro-more-than-just-another-prediction-market-application
- DefiLlama Azuro (snippet only): https://defillama.com/protocol/azuro
- Jupiter JLP docs: https://docs.jup.ag/user-docs/earn/jlp/earn ; JLP page: https://jup.ag/perps/jlp-earn ; DefiLlama: https://defillama.com/protocol/jupiter-perpetual-exchange
- Jupiter risk reports (trader PnL): https://discuss.jup.ag/t/weekly-risk-report-sunday-august-11/21446
- On Chain Times, HLP vs JLP: https://www.onchaintimes.com/analyzing-hlp-jlp-returns/
- Spark research (JLP peak/TVL, Solana perps): https://www.spark.money/research/solana-perpetual-dex-trading-volume-surge
- Flash Trade shutdown: https://solanacompass.com/projects/Flash_Trade ; Adrena: https://defillama.com/protocol/adrena-protocol
- Drift exploit: https://solanafloor.com/news/drift-protocol-285-m-exploit-everything-you-need-to-know ; https://www.cryptotimes.io/2026/04/03/285m-gone-in-12-minutes-how-a-fake-token-and-stolen-keys-gutted-drift-protocol/ ; IF safe: https://coinlaw.io/drift-recovery-plan-after-285m-solana-hack/
- Drift IF staking: https://docs.drift.trade/insurance-fund/insurance-fund-staking ; BET docs: https://docs.drift.trade/prediction-markets/prediction-markets-intro ; Decrypt BET launch: https://decrypt.co/245565/new-solana-based-polymarket-rival-from-drift-draws-over-3-million-in-liquidity
- Divvy LFG post (Mar 2024): https://discuss.jup.ag/t/introducing-divvy-bet-to-lfg-the-future-of-betting-where-anyone-can-be-the-house/12030
- Closer DefiLlama adapter PR: https://github.com/DefiLlama/dimension-adapters/pull/10106 ; Solana PM volumes: https://defillama.com/protocols/prediction-market/solana
- Hedgehog: https://defillama.com/protocol/hedgehog-markets
- WINR bankroll docs: https://docs.winr.games/bankroll
- BetSwirl fees: https://defillama.com/fees/betswirl ; Debets LP (1% cap): https://debets-protocol.gitbook.io/docs/faq/liquidity-provider
- HLP: https://www.totalis.trade/blogs/hyperliquid/hyperliquid-vaults-hlp ; https://www.datawallet.com/crypto/hyperliquid-hlp-explained ; JELLY: https://www.theblock.co/post/348314
- GMX AVAX manipulation: https://cointelegraph.com/news/decentralized-exchange-gmx-suffers-565k-price-manipulation-exploit ; V1 exploit: https://www.certik.com/blog/gmx-incident-analysis ; https://www.theblock.co/post/361806/hacker-drains-42-million-from-decentralized-perpetual-exchange-gmx
- gTrade vaults: https://docs.gains.trade/liquidity-farming-pools/gtoken-vaults
- SX Bet: https://defillama.com/protocol/sx-bet ; P2P parlays: https://markets.financialcontent.com/pennwell.pennenergy/article/zexprwire-2025-10-10-new-era-for-prediction-markets-sx-bet-launches-first-ever-p2p-parlays-and-50k-tournament
- BetDEX off-chain: https://solanacompass.com/projects/betdex
- Kalshi/Polymarket combos: https://www.casino.org/news/kalshi-claims-it-isnt-a-sportsbook-but-has-made-35-million-in-parlay-fees-this-year-alone/ ; https://www.casino.org/news/prediction-market-combos-bigger-losers-for-bettors-than-sportsbook-parlays/ ; https://docs.polymarket.com/trading/combos/overview ; Overtime MM on Polymarket: https://x.com/Overtime_io/article/2080659215253680601
- Jupiter Predict FAQ (fees, parlays): https://docs.jup.ag/user-docs/trade/predict/faq ; Combos: https://solanacompass.com/news/jupiter-predict-adds-combos-polymarket-powered-parlays-for-sports-and-esports-picks
- Non-atomic cross-venue hedging: https://www.quantvps.com/blog/cross-market-arbitrage-polymarket ; polymm bot: https://github.com/kachence/polymm
- Flutter FY2025 margins: https://finviz.com/news/324227/flutter-entertainment-reports-fourth-quarter-and-full-year-2025-financial-results
- A/B-book hybrid: https://forsyt-docs-pages.pages.dev/Hannibal/bbook-v3-study-guide ; lay-off: https://Www.Wikipedia.org/wiki/Overround
- Betfair delay / UKGC in-play: https://www.gamblingcommission.gov.uk/licensees-and-businesses/guide/in-play-or-in-running-betting ; https://betangel.freshdesk.com/support/solutions/articles/80001073155-why-is-there-a-delay-when-placing-bets- ; Sportradar betstop: https://docs.sportradar.com/live-data/introduction/system-communication/xml-messages-sent-from-the-betradar-system/betstart-and-betstop
- iBankroll BaaS: https://agbrief.com/news/world/22/05/2026/ibankroll-partners-with-monkeytilt-to-power-increased-igaming-vip-limits/
- Betting funds: https://www.sportsbusinessdaily.com/Global/Issues/2015/04/28/Finance/Sports-Bets-Europe.aspx ; https://sigma.world/news/millions-wiped-out-inside-the-fall-of-rory-campbells-betting-syndicate/
- pm-AMM LP economics: `.context/research/04-deep-tech-mechanisms.md` (repo https://github.com/sparkfun-labs/pm-amm)
