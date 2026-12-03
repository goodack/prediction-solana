# 09: How unique is Matchday in the real market?

*Researched 3 Dec 2026. An adversarial competitive scan, covering the real market as well as the hackathon. Confidence tags: **[H]** = primary source or several agreeing sources; **[M]** = one decent secondary source; **[L]** = affiliate or review site, or self-reported.*

## TL;DR

1. **The plan's positioning table (A5) is wrong about Solana.** It says "Solana PMs today" have no in-play, no suspension and no accas. In fact:
   - **Closer** (closer.market) is a live, real-money, **in-play football (and cricket) market on Solana**. It runs rolling **5-minute windows**, is house-backed (LMSR), uses **Google sign-in with an auto-created Solana wallet**, settles in about 3 minutes and publishes "resolution receipts". It launched on **9 Oct 2026**. On DefiLlama it is the **#1 Solana prediction market by 7-day volume ($7.66M, 59%, ahead of World, as of 30 Nov 2026)**. **[H for existence, program ID and volume; M/L for mechanics]**
   - **Jupiter Predict launched "Combos" (parlays) on 6 Nov 2026.** They are Polymarket-powered, allow same-game legs and start at 1 USDC. **[M]** (Jupiter's own FAQ still says "no parlays", so this is a conflict.)
   - **Totalis** (YC Spring 2026) launched parlays "on Solana" in May 2026. **[L]**
   - **Worm** (Solana) has a Live tab and a Combos tab. **[L]**

   Fix A1, A5 and the "only entry" claim before submitting. A judge from World will know Closer.
2. **Nearly every Matchday feature exists somewhere.**
   - **Overtime** (OP, Arbitrum, Base) already does on-chain AMM sportsbook + live betting + parlays/same-game parlays + social-login smart accounts.
   - **Azuro** did live betting + combos and has now **paused operations**.
   - **SX Bet** does an on-chain exchange + live betting + RFQ parlays + Google login.
   - **BetDEX/Monaco** was literally "Betfair on Solana". It has reportedly **moved betting off-chain** and to an **Anjouan licence**.
3. **What remains genuinely new is narrow, but real.** It is a combination nobody ships:
   - (a) in-play markets as **open, permissionless pm-AMM markets** (composable SPL outcome tokens), not a closed house curve;
   - (b) **event-driven on-chain suspension** of those AMM markets;
   - (c) **Solana-settled accas** whose legs resolve against **cryptographic score proofs (TxODDS)** verified on-chain, rather than an operator key or a Polymarket RFQ.
4. **Lesson from the graveyard:** on-chain sportsbooks fail on **liquidity economics**, not on technology. Examples: Azuro paused; Overtime's treasury reportedly became the *sole* LP in June 2026; BetDEX's on-chain order book went quiet; Drift BET was killed by an exploit. Matchday's house-backed accas and house-seeded in-play liquidity sit in exactly the failure mode that killed the others, and a sharp judge will ask about it.

**Uniqueness score: 4/10 against the real market, about 7/10 within the hackathon field** (justified in §6).

---

## 1. Comparison table

Legend: ✅ yes · 🟡 partial or unclear · ❌ no · ? not found

| Product | Chain | Status (late 2026) | Traction | In-play | Auto-suspend on events | Parlays / accas | Model | On-chain / verifiable settlement | Onboarding | Mobile |
|---|---|---|---|---|---|---|---|---|---|---|
| **Closer** | Solana | **Live**, real money since 9–15 Oct 2026 | **$7.66M 7d, 59% of Solana PM volume (DefiLlama, 30 Nov)**; self-reported $26M in Nov and $35M since launch, part of it bonus-driven [M/L] | ✅ 5-min football windows, cricket overs | 🟡 "freeze" at window start; markets open about 5 min before each window. No goal-triggered suspension needed by design | ❌ (you can stack calls within a market) | **House**: Closer funds one LMSR per match and is the counterparty to every call; 1.5% taker fee | 🟡 on-chain program `CLoseuk…HPM4`; "resolution receipt + on-chain proof link *where available*"; operator judgement calls; 7-day disputes | **Google sign-in auto-wallet**, Phantom/MetaMask, Halliday on-ramp, $50 bonus credit, practice mode | Web only |
| **World (world.xyz)** | Solana | Live since 1 Jul 2026, inside Phantom | About $5.3M 7d (DefiLlama); about 53.6k predictors (Dune, earlier) [M] | ❌ none found | ❌ | ❌ none found | Complete-set vault + RFQ makers via DFlow | ✅ Chainlink, operator key | Phantom | Via Phantom app |
| **Jupiter Predict** | Solana front-end; Polymarket/Kalshi liquidity | Live | Sports reportedly about 80% of volume [L] | 🟡 routes to live Polymarket markets | ❌ (venue-side) | ✅ **Combos since 6 Nov 2026**, Polymarket RFQ, same-game allowed, 1 USDC min [M]; docs conflict | Aggregator | 🟡 settles on Polymarket/Kalshi, not on Solana | Wallet; geo-blocks | Jupiter mobile |
| **Totalis** | Solana (claimed) | Launched parlays May 2026 (YC S26) | ? | ? | ? | ✅ claimed | ? | ? | ? | ? |
| **Worm** (worm.wtf) | Solana | Live | Per-event volumes shown (e.g. $384k) [L] | 🟡 Live tab with scores/minute | ? | 🟡 "Combos" tab, mechanics unknown | ? + leverage | ? | Wallet | Web |
| **YeNo** | Solana | Live (in Solana's World Cup list) | ? | 🟡 "Live Sports Markets" section | ? | ? | ? | ? | Wallet + SOL gas | Web |
| **BetDEX / Monaco Protocol** | Solana | **Pivoted**: Anjouan licence since Jul 2026; reviews say the Monaco program saw **no use in the 30 days to early Nov 2026** and bets appear to settle off-chain [L] | Historic; FanDuel founder team | 🟡 Monaco supported in-play with a delay (2024 blog) [L] | 🟡 exchange delay | ❌ | **Exchange** (order book) | Was ✅, now 🟡/❌ | Account + licence | Web/app |
| **Drift BET** | Solana | **Dead**: Drift exploited for about $285M on 1 Apr 2026; relaunched as Velocity (perps); BET not in scope [M] | n/a | ❌ | ❌ | ❌ | Order book/AMM | n/a | n/a | n/a |
| **Hedgehog** | Solana/Eclipse | Dormant? GitHub activity to Dec 2024 [L] | Thin | ❌ | ❌ | ❌ | AMM, no-loss pools | Team-resolved | Wallet | Web |
| **Triad** | Solana | Live, Brazil-focused; Brazil's CMN 5.298/2026 reportedly bans sports PMs from May 2026 [L] | $2.6M cumulative (early 2025) | ❌ | ❌ | ❌ | Binary markets, 5% fee | Pyth (crypto) | Wallet | Web |
| **Divvy.bet** | Solana | Likely dormant (2021 vintage) [L] | $4.2M historic | ? | ? | ? | House LP pools | On-chain | Wallet | Web |
| **Six Sigma Sports** | Solana/Cosmos (conflict) | Possibly ended [L] | ? | ? | ? | ? | House | SGE network | Licensed | ? |
| **Flashpoint** | Solana | **Pre-launch** (localnet, replayed matches) | None | ✅ a new market opens on every goal | n/a | ❌ | Bonding-curve parimutuel pool | Bot posts result; authorised resolver | Demo wallet | Web |
| **Horagon** | Solana devnet | Hackathon | None | 🟡 NBA game-winner on pm-AMM | ? | ❌ | **pm-AMM** | Optimistic keeper | Play money | Web |
| **Touchline / TouchLine MM** | Solana (TxODDS WC hackathon winners, Jul 2026) | Hackathon | None | ✅ win-probability "touch" markets; MM pulls quotes when the match turns dangerous | 🟡 (MM-side) | ❌ | Market + MM bot | TxODDS | n/a | n/a |
| **Football.fun** | Base (FUN token also on Solana) | Live | $2.7M first-week marketplace volume (2025) | ❌ (fantasy player shares) | n/a | n/a | Player-share market | n/a | In-game Gold | App |
| **ProphetX via Agg Market** | Solana access channel; markets off-chain | Live (Sep 2026) | ? | ? | ? | ProphetX has RFQ parlays | Exchange | ❌ off-chain | ? | ? |
| **Azuro** | Polygon, Gnosis, Base, Chiliz, etc. | **Paused** ("betting operations currently paused as we reassess the model") [H] | $400M+ lifetime; $3.3M 30d (Oct 2026) | ✅ (historic) | ✅ oracle-driven | ✅ combos | LP pool (house-like) | ✅ on-chain oracle | Wallet / app front-ends | Via apps |
| **Overtime (ex-Thales)** | Optimism, Arbitrum, Base | Live but shrinking; **treasury sole LP since Jun 2026** [L, single source] | $8.3M DEX vol 30d, TVL $935k (DefiLlama, 1 Dec) | ✅ (Merkle + Chainlink) | 🟡 per-market risk caps | ✅ **parlays + same-game parlays** (up to about 8 legs) | **AMM** sportsbook | ✅ Chainlink | **Social-login smart account** (Particle/Biconomy), no KYC | Web; mobile-friendly |
| **SX Bet** | SX Rollup (Arbitrum stack) | Live | About $133M DEX vol 30d (DefiLlama, mid-Nov); $13.5M one weekend in Oct [M] | ✅ (thin liquidity) | 🟡 exchange delay (unverified) | ✅ RFQ parlays up to 10 legs | **Exchange** (P2P order book) | ✅ on-chain | Email/Google wallet, no KYC, US/UK blocked | Mobile web |
| **Polymarket** | Polygon (+ US DCM) | Live | Billions a month | ✅ in-play; matching delay on taker orders (1 s on EPL, Oct 2026) [M] | 🟡 delay, not suspension | ✅ Combos (Intl about Jun/Jul 2026, US Aug 2026), RFQ | CLOB | 🟡 UMA/official data | Wallet/email; US KYC | Native app |
| **Kalshi** | Off-chain (DCM); Solana via DFlow/Phantom | Live; CA AG sued 2 Dec 2026 over combos | About $121B notional 30d [M] | ✅ live since about Mar 2026 | ? none found | ✅ Combos, RFQ, 42% of notional (Aug 2026) | CLOB + RFQ | ❌ off-chain | KYC | Native app |
| **Novig** | Off-chain (CFTC) | Live nationwide Aug 2026 | ? | ✅ | ? | ✅ | Exchange | ❌ | KYC, 21+ | App |
| **Hyperliquid HIP-4** | Hyperliquid L1 | Live (outcome markets, sports listed) [M] | ? | ❌ none found | ❌ | ❌ | CLOB | 🟡 validator/deployer | Wallet | Web |
| **Limitless** | Base | Live; $1.66B record month (Apr 2026); CFTC application | High | ❌ for sports (minutely crypto markets exist) | ❌ | ❌ | CLOB | 🟡 | Wallet | Web |
| **Myriad** | Multi-chain (embedded in publishers) | Live; $20M Series A Feb 2026 [L] | ? | ❌ none found | ❌ | ❌ | AMM | Chainlink (WC matches) | Embedded, Trust Wallet | Embedded |
| **Markets.Futbol** | ? (Bucketworks, Stats Perform data) | Live Aug 2026 | ? | ✅ real-time in-match MLS markets | ? | ? | ? | ? | ? | ? |
| **ADI Predictstreet** | ADI Chain | FIFA/DAZN partner; reportedly no working app [L] | ? | ? | ? | ? | ? | ? | ? | ? |
| **BetSwirl** | EVM | No sports evidence found | ? | ? | ? | ? | ? | ? | ? | ? |
| **Stake / Rollbit / Shuffle** (custodial comparator) | Off-chain, crypto deposits | Live, dominant | Billions | ✅ full in-play + streams | ✅ industry-standard suspension | ✅ bet builders | **House** bookmaker | ❌ | Light KYC, crypto | Apps/web |
| **Matchday (proposed)** | Solana | Hackathon | n/a | ✅ rolling 5–10 min binary windows | ✅ on-chain auto-suspend on goals + kill-switch | ✅ house-backed, locked odds | **Open pm-AMM** markets + house acca vault | ✅ **TxODDS score proofs** (EPL/NFL) | **Burner wallet**, gasless | Mobile web |

---

## 2. Answer 1: What is genuinely novel in Matchday

Be precise. Novelty here lives in the **mechanism and settlement layer**, not in the user-facing features.

1. **In-play windows as open, permissionless AMM markets.** Closer's in-play markets are a closed house LMSR: Closer is the counterparty to every call, there are no LPs, and 100% of fees go to a Squads treasury (per the DefiLlama adapter PR). Matchday's window markets are **standard pm-AMM markets**: SPL outcome tokens, anyone can LP, and other apps can compose with them (wallets, aggregators, Jupiter-style routers). No live product does in-play on an open AMM on Solana. The pm-AMM's time-decaying liquidity fits short windows naturally. **Novel on Solana. Partly novel globally:** Overtime and Azuro are AMM/pool-based with live betting, but each runs one protocol-owned pool, not a market-per-window primitive.
2. **Event-driven on-chain suspension of an AMM.** Venues handle goal risk in four ways:
   - exchanges and books use bet delays or off-chain suspension (Betfair, Stake, Polymarket's matching delay);
   - Overtime uses risk caps;
   - Closer sidesteps the problem by freezing before the window starts;
   - TouchLine MM pulls quotes.

   **Programmatic suspension of an on-chain AMM pool, triggered by a goal event, with re-pricing on reopen**, isn't something I found shipped anywhere. It is a credible mechanism-design contribution if it is demonstrably on-chain (a pause flag or LP withdrawal in the program, not just a UI block).
3. **Accas that settle on Solana against cryptographic score proofs.** Every other parlay product settles off-Solana, against an operator, or both:
   - Jupiter Combos: Polymarket RFQ, settled on Polygon;
   - Kalshi and Polymarket: RFQ, off-chain or UMA;
   - Overtime: Chainlink push;
   - Closer: no accas at all.

   A **house-backed acca on Solana with locked odds, whose legs resolve by verifying TxODDS Merkle/score proofs on-chain**, appears to be new. This is the most defensible "first".
4. **The full bundle on Solana.** In-play + suspension + accas + verifiable settlement + walletless onboarding. Closer has 3 of the 5 (in-play, walletless, a partial proof claim). Jupiter has 1 (parlays). No Solana product has all five.
5. **Replay mode** (a recorded match replayed as if live). This is a demo and onboarding device, not market novelty, but I found no PM that offers "practice on a replayed real match". Closer has a "practice mode" with play credits on live fixtures.

## 3. Answer 2: What is NOT novel

- **In-play sports markets on Solana**: Closer is live and #1 by volume. Flashpoint, Touchline and Horagon cover the hackathon ground.
- **Short rolling time-window markets** ("goal in the next 5–10 min"): this is Closer's core product (5-minute windows, a new market as the previous one freezes, settlement in about 3 minutes).
- **Parlays/accas on Solana**: Jupiter Combos (6 Nov 2026), Totalis (May 2026), possibly Worm. Accas generally: Kalshi, Polymarket, Novig, SX Bet, Overtime, Azuro.
- **House-backed sportsbook on-chain**: Overtime, Azuro, Divvy and Closer, mostly struggling.
- **"Betfair on Solana"**: BetDEX/Monaco (2022), with a $20M+ raise and FanDuel founders, now reportedly off-chain.
- **Walletless onboarding**: Closer (Google auto-wallet), SX Bet (email/Google), Overtime (social-login smart account). The burner wallet is table stakes.
- **Fast on-chain settlement**: Closer (about 3 min), World (Chainlink "instant payouts").
- **Live score + odds + positions on one screen**: Jupiter Predict, Polymarket, Worm's Live tab. The Solana RFS #11 asks for it precisely because it is the obvious UX.
- **"Sub-cent, sub-second Solana enables in-play"**: Closer already makes this argument with real volume.

## 4. Answer 3: Strongest prior art a judge will cite, and how to answer

### (a) "Isn't this just Closer?" Most dangerous: it is live, on Solana and #1 by volume. World judges will know it.
**Answer:**
- Closer **validates the demand**: $7.66M a week from a standing start in October is the best evidence in the market that in-play is Solana's killer sports use case.
- Closer is a **closed house game with its own scoring format**: points ranges from goals, cards and corners. It is not a betting market, has no accas, and its pricing curve isn't composable.
- Matchday is the **open market layer**:
  - standard sportsbook markets (1X2, O2.5, next-goal windows);
  - each one a permissionless pm-AMM market whose tokens any wallet or venue (World, Phantom, Jupiter) can list;
  - plus **accas**, the highest-margin product (42% of Kalshi notional), which Closer doesn't offer;
  - plus **proof-verified settlement** in place of "proof link where available, operator judgement calls".

One-liner: *"Closer proved fans will bet in-play on Solana. We make in-play and accas an open primitive, provably settled, that any Solana venue can plug in."*

### (b) "Isn't this Azuro or Overtime on Solana?"
**Answer:**
- Both are single protocol-owned LP pools with oracle-pushed results.
- Azuro has **paused**. Overtime's LPs left (treasury is the sole LP) and it does about $8M a month.
- Their failure mode was LPs getting adversely selected by sharp and latency bettors.
- Matchday differs on mechanism: market-per-window pm-AMM with time-decaying liquidity, hard **on-chain suspension on events** (the anti-sniping control those pools lacked), and **proof-verified** resolution.

Be ready with numbers on how the house acca vault caps exposure (per-ticket and per-leg limits).

### (c) "BetDEX tried Betfair-on-Solana and retreated off-chain."
**Answer:**
- BetDEX was a **peer-to-peer order book**, which needs professional makers on every market. That is why it went thin and then off-chain.
- Matchday uses an **AMM** (always-on liquidity, no makers needed) for long-tail in-play windows that order books can't fill.
- It also borrows the **Betfair UX** (in-play, suspension), not the Betfair matching engine.

### (d) "Jupiter already has parlays."
**Answer:**
- Jupiter Combos are Polymarket RFQ parlays settled on Polygon. Solana is just the front-end, and there are no in-play legs.
- Matchday's accas are Solana-native and settle against on-chain-verified score proofs.

## 5. Answer 4: Sharpest defensible wedge and positioning

**Recommended positioning:**

> **"The open in-play and acca layer for Solana prediction markets: every goal suspends the market on-chain, every acca settles against a cryptographic score proof."**

Wedge, in priority order:
1. **Provable accas on Solana.** This is the clearest "nobody else" claim: Solana-settled, house-backed, locked odds, TxODDS-proof legs. It ties to the money (accas are the profit engine) and to the infrastructure story (TxODDS + pm-AMM). Lead the demo with it.
2. **On-chain suspension as market design.** Show the pool pausing on a goal in the explorer, then reopening at a new price. That is a mechanism judges can verify, and it directly answers the LP-sniping problem that killed Azuro and Overtime's LP model.
3. **Open primitive, not another closed app.** Pitch Matchday's markets as something World, Phantom or Solflare could list. That is judge-aligned (World has no parlays or in-play; Solflare wants differentiation) and it contrasts cleanly with Closer.

**Stop saying:**
- "only entry bringing in-play to Solana";
- "Solana PMs today ❌ in-play / ❌ accas";
- "nobody on Solana has copied parlays or live trading".

All three are falsifiable in one search: Closer, Jupiter Combos, Totalis.

Reframe A5's "Solana PMs today" column as **"Closer (in-play) / Jupiter (combos)"**, and show Matchday as the one that combines them, opens them and makes them provable.

**Risk a judge will probe:** house P&L on in-play liquidity and accas. The graveyard (Azuro paused, Overtime treasury-only, BetDEX off-chain, Divvy dormant) is all about liquidity economics. Have a slide on exposure caps, suspension latency versus TV delay, and acca margin.

## 6. Uniqueness score: 4/10 (real market)

- **Why it isn't lower:** no shipped product combines open AMM in-play markets, on-chain goal suspension and Solana-settled, proof-verified accas. Points (2) and (3) in §2 are real mechanism contributions, and the combination on Solana is unoccupied.
- **Why it isn't higher:**
  - every user-visible feature exists. In-play windows on Solana (Closer, with real volume), parlays on Solana (Jupiter, Totalis), AMM sportsbook + live + parlays + social login (Overtime), Betfair-on-Solana (BetDEX) and walletless onboarding (Closer, SX, Overtime) are all live or were tried;
  - a consumer wouldn't perceive Matchday as new next to Closer + Jupiter;
  - the novelty is in the settlement and mechanism layer, so it must be *shown* on-chain to count.
- **Within this hackathon:** about **7/10**. The earlier repo scan (01, 05) found no pm-AMM in-play football entry with accas. Horagon (NBA, devnet), Flashpoint (localnet) and Touchline (different hackathon) are adjacent.

## 7. Uncertainty flags

- **Closer's mechanics** (house LMSR, freeze timing, Google wallet, Panama entity, volume claims) come mainly from **polymart.app**, a third-party listing. The program ID, launch date and fee model come from the DefiLlama adapter PR **[H]**. The 7-day share comes from a DefiLlama snapshot quoted in search results; I couldn't fetch DefiLlama directly (403). Closer's own How-it-works page confirms windows, freeze, cash-out and the 1.5% fee, and says nothing about suspension or parlays.
- **Jupiter Combos**: Solana Compass reports a 6 Nov 2026 launch, but Jupiter's FAQ (possibly stale) says there are no combos. Check in the app.
- **BetDEX off-chain / Anjouan**: affiliate review sites only **[L]**. Check the Monaco program activity on-chain if it matters.
- **Overtime treasury-only LP since June 2026 (OIP-265)**: a single review source **[L]**.
- **Azuro paused**: confirmed on azuro.org **[H]**.
- **Totalis, Worm, YeNo** features: self-descriptions or listings only **[L]**.
- **Kalshi** goal-triggered halts: none found; the absence is unconfirmed.
- **BetSwirl, Markets.Futbol chain, ADI Predictstreet**: too little data.

## Sources

**Closer**
- https://polymart.app/closer
- https://closer.market/
- https://closer.market/how-it-works
- https://github.com/DefiLlama/dimension-adapters/pull/10106
- https://defillama.com/protocols/prediction-market/solana (via search snapshot)
- https://f4.fund/startups/closer-market (via search snippet)

**Jupiter Combos and Solana parlays**
- https://solanacompass.com/news/jupiter-predict-adds-combos-polymarket-powered-parlays-for-sports-and-esports-picks
- https://docs.jup.ag/user-docs/trade/predict/faq
- https://rwatimes.substack.com/p/totalis-trading-launches-prediction (404 on fetch; search snippet only)

**Other Solana venues**
- https://www.worm.wtf/
- https://polymart.app/yeno
- https://x.com/solana/status/2072746350467600572
- World: https://www.coindesk.com/web3/2026/07/01/mysterious-solana-project-world-unveiled-as-fully-onchain-prediction-market and https://x.com/chainlink/status/2072311925451485372
- BetDEX/Monaco: https://solanacompass.com/projects/betdex, https://degenstake.bet/reviews/betdex, https://web3bet.com/companies/betdex-casino-review/, https://theblock.co/post/183538/betdex-to-go-live-on-solana-mainnet-before-world-cup-in-qatar-exclusive, https://medium.com/@netrovert/monaco-protocol-a-decentralized-predictive-market-protocol-c417abe4e65d
- Drift: https://www.cryptotimes.io/2026/07/02/drift-rebrands-to-velocity-ahead-of-private-beta-launch/, https://blockworks.com/token-transparency/filing/drift-protocol
- Hedgehog/Triad: https://solanacompass.com/projects/hedgehog, https://solanacompass.com/projects/triad, https://madeonsol.com/compare/hedgehog-markets-vs-triad-markets
- Divvy: https://discuss.jup.ag/t/introducing-divvy-bet-to-lfg-the-future-of-betting-where-anyone-can-be-the-house/12030
- Six Sigma: https://solanacompass.com/projects/six-sigma-sports
- ProphetX/Agg: https://www.covers.com/industry/prophetx-brings-sports-prediction-markets-to-solana-through-agg-market-sept-10-2026
- Flashpoint: https://flashpoint-site.vercel.app/
- TxODDS hackathon: https://txodds.net/resources/meet-the-winners-of-the-txodds-x-solana-world-cup-hackathon/
- Horagon: https://github.com/horagon-labs/horagon
- Football.fun: https://theblock.co/post/385736/footballdotfun-debuts-fun-token

**EVM and other on-chain venues**
- Azuro: https://azuro.org/, https://openchainbench.com/products/azuro
- Overtime: https://degenstake.bet/reviews/overtime-markets, https://defillama.com/protocol/overtime, https://www.thestreet.com/crypto/press-releases/overtime-launches-over-token-and-full-account-abstraction-ux
- SX Bet: https://polymart.app/sx-bet, https://defillama.com/protocol/sx-bet-v2
- Hyperliquid HIP-4: https://hyperliquid.gitbook.io/hyperliquid-docs/hyperliquid-improvement-proposals-hips/hip-4-outcome-markets, https://hip4markets.com/
- Limitless: https://defirate.com/news/limitless-files-cftc-approval-after-record-1-66b-month/
- Myriad: https://decrypt.co/370479/myriad-taps-chainlink-to-power-fifa-world-cup-prediction-markets
- Markets.Futbol: https://www.statsperform.com/insights/marketsfutbol-statsperform-partnership/ (search snippet)

**Regulated and custodial venues**
- Polymarket: https://startpolymarket.com/strategies/in-play-trading/, https://sqmagazine.co.uk/polymarket-live-sports-data-streaming/, https://cryptobriefing.com/polymarket-combo-trading-feature/, https://defirate.com/news/polymarket-us-launches-parlay-style-combos-ahead-of-football-season/
- Kalshi: https://stockmoe.com/kalshi-parlays-combos/, https://www.theblock.co/news/regulation/2026-12-02-california-ag-sues-kalshi-accusing-prediction-market-putting-casino-inside-consumers-pockets-449540
- Novig: https://www.covers.com/industry/novig-launches-sports-focused-prediction-market-platform-nationwide-aug-4-2026
- Stake/Shuffle/Rainbet: https://www.football365.com/reviews/shuffle, https://www.football365.com/reviews/rainbet
