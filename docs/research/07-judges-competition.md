# 07: Judges and the competition (researched 2026-12-02)

Confidence labels: **[confirmed]** means read on a primary or official page. **[reported]** means it comes from secondary press. **[inferred]** means it is my reading of the evidence.

---

## 1. Official rules (from hackathons.solana.com) [confirmed]

Source: https://hackathons.solana.com/hackathons/perps-and-prediction-markets (fetched 2 Dec). `solana.com/*` returned 429, so I used the hackathons subdomain.

- **Stats on day 2:** 1,219 registered and 39 submissions. Projects stay hidden until submissions close.
- **Deadline:** Tue 8 Dec 2026, 4:00pm ET. Judging runs to 15 Dec, and winners are announced on the site.
- **Main track:** $50k from the Solana Foundation, paid to six places: $9.9k, $9k, $8.5k, $8k, $7.5k and $7.1k. That is a flat curve, so placing 6th still pays about $7k.
- **Suggested wedges:**
  - Perps: DEXs, order books, margin and risk engines, liquidations and keepers.
  - Prediction markets: new designs, AMMs and market makers, resolution and oracles, market-creation tools.
  - Trading: terminals, aggregators and routers, bots and agents, mobile.
  - Infra: price feeds, data, risk dashboards, settlement.
  - **Consumer:** social and copy trading, and **"markets inside existing apps"**.
- The page's advice is **"Pick one wedge and make it excellent."**
- **Judging question:** *"could this be a real product that people will actually use?"* The criteria are:
  - a real user and problem
  - a working end-to-end demo
  - a reason it belongs on Solana
  - quality of execution
  - for existing projects, only work done during the hackathon is scored
- **Main-track judging partners:** **World (world.xyz), Phoenix (phoenix.trade), Solflare (solflare.com)**. No individual judges are named anywhere I could find. The @solana launch post says "participation and judging from @phoenixtrade, @world_xyz, @solflare, and more" (https://x.com/solana/status/2127781103926952198; fetch was blocked, text taken from the search snippet).
- **Submission:** at least one of a GitHub repo, a live demo or a video. Teammates are invited from the form. Edits are allowed until close. Open-source components are allowed if disclosed. One submission per team.
  - **No video length is specified, and no devnet/mainnet requirement is stated.**
  - Precedent: every Stocklana winner on the same platform submitted **both a pitch video and a technical video** (Loom, YouTube or Drive). The form likely has both fields [inferred].
- **Sponsor bounties:**
  1. **PREDICT/Spark pm-AMM, $1k.** This is an *investment*, not a grant, plus help raising up to $25k on Backable (MetaDAO's renamed Futardio).
     - Weighting, with **traction highest**: real on-chain users, trades, volume and fees on the pm-AMM.
     - Then: why pm-AMM rather than an order book, LMSR, CPMM or parimutuel; the narrative; depth of integration; end-to-end function; standalone potential.
     - The pm-AMM must be core, not mocked. The bounty needs a public repo and a short demo.
  2. **Helius:** a free month of the Developer plan. There is nothing to judge; just mention Helius if you use it.
  3. **OrbitFlare:** a free week of the Developer RPC plan. Claim it via a Discord ticket. Nothing to judge.
- **Press coverage:** https://cryptobriefing.com/solana-hackathon-perps-prediction-markets/ and https://solanacompass.com/news/solana-perps-and-prediction-markets-hackathon-offers-51k-as-superteam-and-coingecko-open-the-long-tail-hackathon
  - The organisers want "working demos rather than whitepapers".
  - One article names only Phoenix and World as judges; the official page lists all three.

**Double-dip option:** the Superteam × CoinGecko "Long Tail" hackathon [reported, Solana Compass].
- $25k USDC and 20 winners. Submissions close **15 Dec**, so the deadline is a week later.
- Tracks include "Trading & financial markets" and "Consumer apps".
- It requires Solana, a working product, and "Data by Coingecko API" on any screen showing the data. Recipe reskins are excluded.

---

## 2. Who the judges really are

### WARNING: "World" is world.xyz, a Solana prediction market, not World ID

- The judging partner is **World (world.xyz, @world_xyz)**, a Solana-native prediction market. It is **unrelated to Sam Altman's World / World ID / World Chain**. CoinMarketCap states this explicitly.
- Several competitor repos have misread it and bolted on World ID, for example `amazing200guy1-a11y/shield-perp` ("PredictSpark + Phoenix + Solflare + World ID") and `baptisteoooh/verdict` (World ID jurors). That signals shallow judge research. It is an easy way to look sharper than the field [inferred].

**World facts** [reported]:
- It ran as an anonymous "Trade Everything" teaser account from Dec 2023.
- It launched **inside Phantom on 1 Jul 2026** and went **standalone at world.xyz on 9 Sep 2026** to a waitlist of more than 1M.
- It claims **150k+ markets** across NFL, 7 soccer leagues, F1, the US midterms, Fed decisions and crypto.
- **Settlement:** in **CASH** (Phantom's Bridge/Stripe-issued stablecoin).
- **Resolution:** fully automated through **Chainlink Data Streams and the Chainlink Runtime Environment**, with no dispute window.
- **Roadmap:** equity up/down markets, commodities, compute, and city weather markets.
- It has openly said it plans more "front-end distribution partnerships with fintech and crypto platforms".
- Solana Foundation staff championed it at launch: Pedro Miranda (Head of Consumer) and Ramzy Ali (Head of DeFi, who said it is "introducing a new asset class to Solana and keeping 100% of the liquidity onchain").
- It replaced Phantom's earlier Kalshi/DFlow routing on 1 Jun.
- Sources:
  - https://coinmarketcap.com/academy/en/article/world-solana-prediction-market-phantom-wallet-launch
  - https://coingape.com/world-prediction-market-launches-on-solana-with-1-million-user-waitlist/
  - https://www.techtimes.com/articles/319560/20260702/prediction-market-world-launches-phantom-chainlink-oracles-auto-settle-solana-trades.htm
  - https://crypto.news/world-prediction-market-third-resolution-model/

**World architecture**, per Chainstack's teardown (https://chainstack.com/world-xyz-vs-polymarket/). Chainstack is a vendor and these claims are unverified.
- There is **no order book**. Every trade is an **RFQ via DFlow** to two makers: JanusFI, World's in-house maker, and BisonFI, a third party.
- The fee is a **2–3% spread** built into quotes.
- Outcome tokens are **Token-2022 YES/NO mints**, with a per-market permanent delegate.
- The collateral program is "prediCt". **`split`/`merge` at 1:1 are permissionless**.
- `api.world.xyz` (the catalogue) is Cloudflare-blocked for non-Phantom clients. DFlow quotes are API-key gated, and only approved integrators such as Phantom get them.
- Resolution is a single operator key. All four programs are upgradeable.
- **There is no public developer API or docs.**

**What World cares about** [inferred from its launch messaging and gaps]:
- **Distribution** into wallets and fintech front-ends.
- **Automated, oracle-based resolution** of high-frequency markets.
- **New market categories** they have not shipped yet: weather, commodities, compute, equities.
- **Liquidity depth.** Their RFQ model has two makers, and the 2–3% spread is a weakness.
- Weaknesses a builder could address: no dispute path, a single-key resolution, and no open API.

### Phoenix (phoenix.trade, @phoenixtrade, built by Ellipsis Labs)

- It is a fully on-chain CLOB perps exchange (**"Phoenix Eternal"** program).
- Its big tailwind is the **$285M Drift exploit on 1 Apr 2026**, which left a perps-venue vacuum on Solana.
- Timeline, from https://solanacompass.com/projects/phoenix and Galaxy Research:
  - Jun 2026: mobile web.
  - Jul 2026: Flight Club, $420k USDC in incentives.
  - Aug 2026: Solflare integration, which did $15M of volume in 6 days. Phoenix had $2.41B cumulative volume by Aug 30. It added equity perps (about 29 markets).
  - 16 Sep 2026: SOL as native collateral.
  - 23 Sep 2026: "Frontier Traders" season with $1M+ in rewards, counting Phoenix and Solflare volume only.
  - Mid-Oct 2026: **pre-IPO perps (Anthropic)**.
  - Late Oct 2026: ORE and META perps.
  - **3 Nov 2026: Ocelot leveraged tokens powered by Phoenix.**
  - **11 Nov 2026: Decrypt launched perps on its news site, "Phoenix is now powering the Information Exchange."**
- Galaxy called its roughly 1,300 traders "peanuts" against Hyperliquid's 70k daily users. **User acquisition is Phoenix's pain point** [reported/inferred].
- **Integration surface** (https://docs.phoenix.trade/llms.txt):
  - Rise SDK (TS `@ellipsis-labs/rise`, Rust `phoenix-rise`), REST/WS API at `perp-api.phoenix.trade`, OpenAPI spec, CLI.
  - On-chain CPI helpers and LiteSVM testing.
  - **Flight builder codes**: apps earn a fee on taker flow they route to Phoenix.
  - Delegated on-chain permission accounts and a referral program.
  - **The docs do not mention devnet.** Expect mainnet-only, and test with LiteSVM or a mainnet fork.
- **Geo restriction:** Phoenix ToS excludes **US, Canada, UK** and sanctioned countries, and Solflare perps are also unavailable in the US and UK. **If the team is UK-based, mainnet Phoenix trading by the team itself is a ToS problem.** Use a fork or LiteSVM for demos, or have a non-restricted teammate run them.
- **What they want** [inferred]: *distribution*. Every 2026 Phoenix announcement is a new front-end routing flow to them, such as Solflare, Decrypt and Ocelot. Builder codes exist exactly for this.

### Solflare (@solflare)

- A self-custody wallet with more than 4M active users.
- 2026 shipping:
  - Dec 2025: **in-wallet prediction markets via DFlow + Kalshi**.
  - Feb 2026: stablecoin gas, debit card.
  - Mar 2026: Private Send.
  - Jun 2026: xStocks, card borrows.
  - Jul 2026: Bridge.
  - Aug 2026: **Phoenix perps in-wallet**.
  - Nov 2026: **Private Mode** (built on Helius's privacy protocol).
- Sources: https://www.solflare.com/prediction/, https://defirate.com/news/prediction-markets-launch-in-solflare-wallet-via-kalshi/, https://solanacompass.com/news/solflares-june-2026-update-brings-134-xstocks-google-pay-onramp-and-cards-borrow-to-solanas-largest-self-custody-wallet
- I found no dedicated 2026 developer program or SDK announcement. Standard wallet-adapter and deeplinks apply.
- **What they want** [inferred]: features that turn their 4M mostly staking and spot users into active traders inside the wallet, without fees or friction. They have proven the wallet is a distribution channel for perps and prediction markets.

### PREDICT / Spark (pm-AMM bounty, @Predict_PM_AMM)

- An open-source Paradigm pm-AMM on Solana by @Mattdgn and @EwanSpark.
- Repos:
  - https://github.com/Mattdgn/pm-amm (47★)
  - https://github.com/sparkfun-labs/pm-amm
- Builder kit: https://predict-pm-amm.dev and `HACKATHON.md`. It includes:
  - devnet program `GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y` (the **same ID is live on mainnet with real USDC**)
  - a mUSDC faucet API
  - the `@pm-amm/sdk`
  - a **burner-wallet kit** so judges can trade with no wallet
- Primitives: binary markets, multi-outcome groups (2–32 legs), commitment vaults, bet vaults (1v1 or friends), and LP.
- Fee: 2%. **Resolution is manual by the market creator, with no oracle.**
- The $PREDICT token was raised via futarchy on Futard.io/Backable with a $10k cap. The DAO gets 50% of swap fees.
- **Their published wish-list** is resolution (oracle adapters, disputes), multi-outcome coherence keepers, friend/sports/live apps, MM/arb/LLM agents, indexers, dashboards, and non-TS SDKs. Most of the field is building exactly this list (see section 3).
- **What makes them sit up:** *mainnet traction*, meaning real users and fees, because traction is the highest-weighted criterion. Few entrants will have it, since almost all are devnet with play money.

### OrbitFlare and Helius

These are perk sponsors only and are not judging. OrbitFlare sells RPC, Yellowstone gRPC, Jetstream and Shredstream (low-latency shreds). Mention them if you use them; they carry no scoring weight.

---

## 3. Competitive field (GitHub, repos created 14 Nov to 2 Dec 2026)

I found about 70 hackathon-tagged repos. Many have near-identical, AI-generated jargon ("Dynamic Gaussian pm-AMM LVR Risk Terminal"), which suggests agent-farm submissions. Stocklana drew **604 submissions from 1,181 registrants**, so expect **400–700 entries** here [inferred]. Several repos predate the 1 Dec start (e.g. akhilexx/helm last pushed 10 Nov), which may raise eligibility questions for them.

| Idea-space | Count | Examples |
|---|---|---|
| **Short-duration crypto price up/down (5m/15m/hourly/daily) on pm-AMM + Pyth auto-resolve** | **15+** | agungvg/flashmarkets, edanteuu/sol-15min-up-down, attacker-code/pulse, sieralabs/oddsay, naplex666/pricecall, OxSugX/strike, VladimirRadev/solana-perps-2026, lisaaai200/strike-oracle-markets, daring-falcon-58/strike-predict, HasanAsgap/strikepulse, WicakMEN/predict-pulse, yayguru/referee |
| **Generic "prediction market on devnet" (YES/NO + AMM/LMSR)** | 10+ | savanastigmata-sys, daring-otter-85/yesno-markets, escobarsanchez29/yesno, dogsme/solodds, sandi215/tebak, Rainboy12/crowdmarkets, jxxj-coding/oracle-pm-amm, ajorhkam07/meow-predict, masboyalexandria/predarena |
| **pm-AMM "risk terminal / LVR studio / coherence arb / perps delta-hedge"** | 12+ | Quankzx/solana-soledge, beaaan/soledge, z121245017-ai (×2), angeldev-tech/keeper, briantrivo/deltashield, devbox-zero-ops/perppulse, ngominhtam1998/gaussperp, AndreyJackKali/perppulse, cadence-xyz/cadence, xgbtxy/perpshield, xDi8blox/aegis-terminal |
| **Autonomous AI agent that creates or trades markets** | 8+ | Mahgal/khaan-predict, melatim80186/prophet, Hendrik123906/predictpilot, Axonprotocol404/pulse-markets, charry99/sentinel, narida11/pm-amm-agent, briantrivo/oracle-edge-ai, Rush69/veriodds-agent, Hamdansyahrin/mandate (agent guardrails) |
| **Perp liquidation/risk dashboards (mostly Drift)** | 6+ | zynthlabsio/perp-sentinel, tubloko/liquidation-guard, hongjin-he/liquidation-radar, ZhangHaozhi001/perpdesk, feymarl2/safety-desk, StanislavV01/solana-perps-mcp, futursolar/liveedge |
| **Resolution / dispute / verifiability layer** | 5+ | baptisteoooh/verdict (World ID jurors), yayguru/referee, sopskistar/RuleLock, akhilexx/helm, maxxexee/pulse-markets |
| **Event-hedging for perp traders** | 4+ | shield-perp, ace-coderr/ballastline, aegis-terminal, deltashield |
| **Social/friends/meme markets** | 5+ | KLe518314/partymarkets, dandelionz3/meme-market, Preshly90/mirrormarkets, hoymick/clique, bayusd/hackathon-odds, Endraao/hitcap |
| **Phoenix-native builds (rare, high quality)** | 2 | **millw14/receipts** (verifiable trade calls, one-tap copy on Phoenix, Flight builder-code fees to callers). **itsolaph/ratiofill** (atomic two-leg pair fills on Phoenix, **already on mainnet** with real fills). |
| Paper trading | 1 | claracare101-prog/paper-markets |
| Novelty/satire | 1 | dexalien/save-becky |

**Strongest competitors seen so far** [inferred from READMEs]:
- **Receipts** targets Phoenix's distribution pain directly, using builder codes.
- **RatioFill** is a real mainnet CPI into Phoenix.
- **Referee** has a cryptographically re-derivable resolution model, a live demo and 35 tests.
- **Verdict** CPIs into pm-AMM as the resolution authority.

These are polished and specific, not slop.

**Gaps nobody seems to be filling** (as far as GitHub search shows, which misses private repos):
- Anything built **on World's** outcome tokens or for World's distribution model.
- **Cross-venue** routing or aggregation that spans Kalshi/DFlow, World, pm-AMM and Phoenix.
- **Bridging off-chain liquidity** (Polymarket or Kalshi positions) into Solana.
- **Wallet-native** (Solflare) prediction or perps experiences.
- **Sports/live in-play** markets aimed at mainstream fans.
- Sportsbook-grade products: cash-out, bet-builder/parlays, responsible-gambling tooling.
- B2B tools for market *operators*.

One caution: **Capitola**, a prediction-market aggregator, already won a Colosseum grand prize in 2025, so a "plain aggregator" will read as known [reported, panewslab/htx roundup].

---

## 4. Past Solana Foundation hackathon judging patterns

**Best precedent: Stocklana** (Sep 2026, same platform, **identical judging question**, $100k, 604 submissions). Source: https://hackathons.solana.com/hackathons/stocklana

| Place | Project | What it was | Pattern |
|---|---|---|---|
| 1st ($35k) | **Roster Finance** | Fully collateralised options on tokenized stocks, so **no liquidations**. Exercise never reads an oracle. Includes a vault writer, keeper, indexer, app and invariant fuzzing. Runs on a fork, devnet or mainnet. | Deep **mechanism design that removes a named risk**, rigorous safety story, full stack. **No traction numbers.** |
| 2nd ($20k) | **Draw** | "Pay with your stocks without selling": a checkout button. One atomic 16–17-instruction transaction does a Kamino deposit, borrow and merchant payment. Adds a Pyth peg guard and a gasless first transaction. **Mainnet fork** with real Kamino and xStocks. | A consumer job-to-be-done that **composes existing mainnet protocols** into one tap, with crisp risk limits. Solo builder. |
| 3rd ($15k ×3) | **Neo** (by l0ste, blueshift.gg) | Non-US users get US stocks. Passkey/three-key accounts, no seed phrase, recovery, inheritance, USDC-only, gas covered. | **Mainstream-user UX** (no crypto jargon) and a fintech product shape. |
| 3rd | **CRESCO** | Family-bounded financial agency for young people. | A clear real user persona. |
| 3rd | **Xorr Finance** | AI trading agents with **revocable on-chain permissions**. | Agents done with safety rails, not just "an agent trades". |

**Takeaways** [inferred]:
1. **Real user and real job beats novelty for its own sake.** Every winner names a concrete person and the pain they have.
2. **Composing real mainnet protocols** (Kamino, Pyth, PreStocks) beats rebuilding primitives. Mainnet forks are accepted, and live mainnet is not required.
3. **A safety story is a scoring weapon.** Winners spelled out failure modes: no liquidation, oracle-outage behaviour, LTV buffers, invariant tests, max loss. That is exactly the "quality of execution" criterion.
4. **Two videos:** a short pitch plus a technical walkthrough.
5. **Traction was not required** for the main track, but it is the top criterion for the PREDICT bounty.
6. A consumer fintech polish (Neo) can place alongside hard protocol work. The panel is product-minded, which fits a former DAZN Head of Product.
7. The March 2026 Solana Prediction Markets Hack ($15k/$10k/$5k) and the Privacy Hack (Feb 2026): **I could not retrieve winner lists** (solana.com returned 429 and the web-search budget was exhausted). The Spark proposal notes that an April hackathon produced an open-source pm-AMM SDK as a winning piece, so infra and SDK can win sponsor tracks. **Unverified.**

---

## What would make each judge sit up

**World (world.xyz)**
- A product that **extends World's distribution or market catalogue**. For example:
  - an embeddable "markets inside existing apps" widget or Blink for media, sports and fan apps (the DAZN angle)
  - the weather, commodity or equity markets on their roadmap
  - a liquidity or market-making layer that narrows their 2–3% RFQ spread
- Show you know what World is (not World ID). Reference CASH settlement, Chainlink CRE resolution and Token-2022 outcome tokens.
- **Caveat:** no public API exists, and `split`/`merge` is the only permissionless path. Plan around read-only or on-chain access, or mock the RFQ honestly.

**Phoenix**
- **New users and volume routed to Phoenix through a builder code**, ideally from a non-crypto-native audience. They celebrate every new front-end (Decrypt, Ocelot, Solflare).
- A product that bundles **prediction-market event risk with Phoenix perps** (for example, hedge a match or a Fed outcome with a perp, or vice versa) and earns Flight fees.
- Show **real Phoenix Rise SDK or CPI usage**, even if only on a mainnet fork. Note the UK ToS restriction.

**Solflare**
- Something that could ship **inside the wallet** to its 4M users. It should be one-tap, gasless (they already do stablecoin gas), self-custodial, mobile-first, and lift engagement of dormant staking users.
- Natural fits are a prediction or perps feature that Solflare could white-label, Solana Actions/Blinks, and privacy-respecting trading (their Nov 2026 Private Mode theme).

**Solana Foundation (the actual prize-payer; the "and more" judges)**
- Their own stated question is "could this be a real product people will actually use?" Lead the pitch with a named user, a working end-to-end demo, and one sentence on *why Solana*: sub-second settlement, CASH/USDC, composability with Phoenix, World and Kalshi-via-DFlow.
- Pedro Miranda (Consumer) and Ramzy Ali (DeFi) publicly framed prediction markets as consumer and real-time, "new asset class, 100% liquidity onchain".

**PREDICT/Spark ($1k bounty)**
- **Mainnet pm-AMM trades by real users** (traction is the top weight), plus a clear argument for why the pm-AMM beats an order book or LMSR for *your* use case.
- Burner wallets for judges.
- A few dozen real mainnet trades from friends or a community would likely beat most devnet-only entrants [inferred].

---

## Crowded spaces to avoid (or only enter with a sharp twist)

1. **5/15/60-min SOL/BTC up/down markets auto-resolved by Pyth on pm-AMM.** The most crowded space, with 15+ entries. FlashMarkets, Strike ×3, Pulse, OddSay and PriceCall are all here.
2. **"Yet another YES/NO prediction market on devnet" with a CPMM or LMSR.** 10+ entries, zero differentiation.
3. **pm-AMM LVR / risk / coherence / "Gaussian" quant terminals.** 12+ near-identical AI-generated entries. Judges will pattern-match these as slop.
4. **Autonomous AI agent that creates or trades markets.** 8+ entries.
5. **Perp liquidation-risk dashboards,** mostly on Drift, which was exploited in April and is a weaker anchor than Phoenix.
6. **Oracle/dispute/resolution layers for pm-AMM.** Five or more, and two of them (Verdict, Referee) are strong. Only enter with a genuinely different angle.
7. **"Event-hedge your perp" terminals.** Four or more; the concept is good but the field is getting crowded.
8. **Friends/meme/social bet apps on pm-AMM bet vaults.** Five or more, and the PREDICT kit literally suggests this idea.
9. **Anything that bolts on World ID thinking it pleases the "World" judge.** It is the wrong World.
10. **Telegram betting bots and Polymarket/Kalshi trading bots.** Hundreds exist on GitHub, though few are Solana hackathon entries. This is generic and not Solana-native.

**Relatively open lanes** [inferred]:
- Distribution and front-ends for **World** and **Phoenix**, using builder codes and embeddables.
- **Cross-venue** prediction-market infrastructure (Kalshi via DFlow, World, pm-AMM).
- Sportsbook-grade UX: cash-out, bet-builders, live/in-play for mainstream fans.
- Operator and B2B tooling.
- Bridging off-chain prediction liquidity into Solana. The brief's seed ideas 1 and 2 sit here, but do not ship a plain aggregator (Capitola precedent).

---

## Uncertainty / gaps

- **No individual judges are named** anywhere I could access. The X post fetch was blocked (402), and the full @solana post and its replies were not read.
- **March 2026 Prediction Markets Hack and Privacy Hack winners were not retrieved**, because solana.com returned 429 and the web-search budget was exhausted mid-task. The judging-pattern evidence rests on Stocklana alone. That is the best precedent anyway: same platform, same question.
- World architecture comes from a single vendor teardown (Chainstack), so verify program IDs and API access before building on it.
- Phoenix devnet availability is unconfirmed (assume none).
- GitHub search only sees public repos with matching descriptions. The true field is larger, and about 39 entries had been submitted on day 2.
