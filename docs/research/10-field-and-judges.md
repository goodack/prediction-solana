# 10: Competitive field refresh and judge lens (researched 2026-12-03, ~16:40 UTC)

Builds on `07-judges-competition.md` (2 Dec). Labels: **[confirmed]** = read on a primary page or the repo itself; **[reported]** = secondary press; **[inferred]** = my judgement.

---

## TL;DR

- **The field roughly tripled in a day.** It now has **1,409 registered and 96 submitted**, up from 1,219 and 39 on 2 Dec [confirmed, https://hackathons.solana.com/hackathons/perps-and-prediction-markets].
- **The "nobody does sports" gap from yesterday's scan is gone.** Two serious **in-play sports pm-AMM** entries are live, **Vantline** and **Horagon**, plus an esports clone (GG Live). Three adjacent sports entries also exist: Evens (the "game-day mode" RFS, built literally), Sledge (football/cricket friend pools and parlays) and Ringside (an in-play exchange that can't be courtsided).
- **What is still unique to Matchday:**
  - Betfair-style **suspension UX** with rolling **goal-window** markets
  - **locked-odds accas**
  - **TxODDS/TxLINE proof settlement**: no hackathon-window repo uses TxLINE
  - soccer-first framing for a European fan
- **Two claims in PLAN §0 now need rewording:**
  - "only entry bringing the sportsbook product layer" is false (Vantline, Horagon, Sledge).
  - "answers the SF game-day-mode wishlist" is contestable: Evens built exactly that RFS, and the RFS asks for a positions view *on existing venues*, not a new venue.
- **Judge-attention estimate: 6/10** (see §5).

---

## 1. Hackathon page, 3 Dec [confirmed]

Source: https://hackathons.solana.com/hackathons/perps-and-prediction-markets

- **Registered: 1,409. Submissions: 96.** Projects stay hidden until close.
- **Deadline:** 8 Dec, 4:00pm ET. Judging runs to 15 Dec.
- **Main track:** $50k across six places. World, Phoenix and Solflare are each listed as "Judging the main track". **No individual judges are named.**
- **Eligibility:** "New projects and new features on existing projects are both welcome, as long as the work you submit was built during the hackathon." Existing projects must say what they added.
  - This matters for Horagon, which has been live since 24 Nov. It explicitly separates out "80 commits since the window opened 2026-12-01 13:30 UTC".
- **The page has no rules on gambling, real money, devnet vs mainnet, geography or video length.**
- **PREDICT bounty** ($1k, marked "Funded"):
  - Weighting: **traction (biggest weight, "real, on-chain results, not plans")**, then why pm-AMM, narrative, depth of integration, end-to-end function and standalone potential.
  - "pm-AMM must be a core part of the product, not a side feature or a mock."
  - "If no submission meets the eligibility bar, no winner will be selected."
- **X/Twitter:** the only hackathon posts I could find are the @solana launch post (https://x.com/solana/status/2127781103926952198) and a Superteam Poland reminder. I found no public submission chatter about sports entries. Fetching x.com directly is blocked.

---

## 2. Sports-related competitors

**Method:**
- GitHub repo search (name, description and README) for repos created on or after 2026-11-25, matching solana + sports, football, soccer, NFL, NBA, in-play, live betting, parlay, accumulator, acca, sportsbook, betting exchange, premier league, champions league, world cup, kickoff, tip-off, cash out, odds, ESPN, game day, txodds and txline.
- GitHub code search for txodds, TxLINE and pm-amm + football/parlay/acca.
- Demo URLs checked with curl. All five checked returned HTTP 200.

**Coverage limits:**
- I hit the code-search rate limit, so three queries did not run: the pm-AMM program ID + football/NFL, and "site.api.espn.com solana".
- Private repos and the 96 hidden submissions are not visible.

### 2a. Direct overlap: in-play sports markets on PREDICT pm-AMM

| Project | What it is | How far along | Overlap with Matchday |
|---|---|---|---|
| **Vantline**: https://github.com/angelraph/vantline · https://vantline.vercel.app | "Live markets on every game, on Solana." One in-play pm-AMM pool per game for **NBA, NFL, EPL, La Liga, Serie A, Bundesliga, Ligue 1 and UCL**, auto-opened at the pregame line. Fuller summary below the table. | Created **3 Dec 01:49 UTC**. 15 commits in about 8 hours. ScoreFeed program on devnet `5vNnUes…wf3`. Live site. Has a header **Devnet/Mainnet switch** (mainnet keeper gated by env flag). Unknown whether there is mainnet activity. | **Highest.** Same sports, same AMM, same goal-moment problem, solved with a *reprice-in-the-same-transaction* mechanism instead of *suspend*. Also has Blinks and an embed widget, which is the "markets inside existing apps" angle. **No accas, no goal-window markets, no TxODDS.** Soccer is a single "home win in 90 min" market only. |
| **Horagon**: https://github.com/horagon-labs/horagon · https://www.horagon.xyz | NBA only, "Game time, kept." Fuller summary below the table. | **684 commits** and 3,410 tests. Live since **24 Nov** (pre-window). Self-reports "80 commits since the window opened". Live `/api/v1/proof` read 3 Dec: **64 markets, all final on chain; 2,332 txs; 2,024 swaps, of which 1,992 are its own bot; 27 fan swaps from 4 wallets; 82.8k mUSDC volume** (team-dominated). Has a README section addressing the PREDICT bounty criterion by criterion. | **Very high on mechanics and polish:** burner wallets, replay mode, verified settlement, an in-play pm-AMM and a "why pm-AMM" essay. Basketball only. Its transparency about wallets (team vs fan) **sets the bar judges will use to read anyone's "traction"**. Favourite for the PREDICT bounty in my view [inferred]. |
| **GG Live**: https://github.com/foxlernft/gg-live | **In-game Dota 2 markets** (net-worth lead, first blood, Roshan, kills, first tower), priced by pm-AMM and auto-settled from live game data, with an on-chain receipt. Pitch: "The bookmaker's esports line, on-chain." | Created 2 Dec. **2 commits.** Devnet. No demo URL. | Medium. Same "bookmaker in-play line on pm-AMM" thesis, but esports. Thin so far. |

**Vantline mechanism in full:**
- A keeper reads **ESPN and CBS**. On every verified score it sends one transaction that does three things:
  1. writes the score to its own **ScoreFeed** Anchor program (sequence checks, a **two-source final quorum**, a 30-minute challenge window);
  2. moves the pool to fair value with fee-free YES↔NO swaps (the **"score shield"**);
  3. memo-logs the value captured.
- It also has player pools (pm-AMM bet vaults), Blinks, an embeddable iframe widget and a JSON API.
- Its replay claim: on 11 NBA games on 2 Dec, snipers would have taken about **$833** from LPs with the shield off, and about **$1,158** was kept with it on.

**Horagon mechanism in full:**
- One "home win" pm-AMM market per game, opened an hour before tip-off with `end_ts` set 3 hours after tip-off. It uses the dynamic pm-AMM liquidity decay √(T−t).
- A keeper reads the score every 15 seconds and halts at the final horn.
- **Results are proposed with the sha256 of the evidence (ESPN + balldontlie)**, followed by a 15-minute guardian challenge. A `/verify` page re-runs seven checks in the browser.
- Other features:
  - burner wallet, 0 SOL needed, plus a **Practice mode that replays recorded games at 6x**
  - a "Clutch Window" that adds liquidity in close late games
  - a disclosed reference agent plus a five-agent fleet, an MCP server and an agent kit
  - Remotion promo videos

### 2b. Adjacent sports entries

| Project | What it is | How far along | Overlap |
|---|---|---|---|
| **Evens**: https://github.com/JJ-ME55/Predictions · https://gameday-sigma.vercel.app | "One live board for every sports prediction-market position a wallet holds on Solana, next to the score." **Built explicitly against the Solana RFS "Game-day mode for prediction markets" (Kyle Samani).** Uses the Jupiter Prediction API (Polymarket + Kalshi, real money) to group positions by game, with live score, PnL and buy/sell/claim. Works with Phantom, Solflare and Backpack. | Created 1 Dec. 24 commits. Live. A submission commit on 2 Dec suggests it has been submitted. | **It takes the RFS framing PLAN §0 relies on.** It is real-money (through Jupiter), on existing venues, exactly as the RFS asks. No markets of its own, no in-play mechanics. |
| **Sledge**: SledgeUp/sledge-svm (public); sledge-app and sledge-consumer are archived | Friend-group **pari-mutuel pools for cricket and football**, delivered as **Blinks** in group chat. Has "**live micro-pools**" (minute-long windows, keeper-created in-match), **parlays/team competitions** (2–32 legs, shared tickets) and a Betfair-style commission. | The program was deployed on devnet on 2 Dec. The successor repos (sledge-frontend/backend) are now **404, so private**. A team of at least two. | Medium. It has **live micro-windows and parlays**, but pari-mutuel among friends, not an AMM or a sportsbook. |
| **Ringside**: https://github.com/Prashant-thakur77/ringside · https://ringside.prashantthakur.dev | An "in-play betting exchange that can't be courtsided": fight plus order book in one MagicBlock Ephemeral Rollup. Stale-tick orders are rejected on chain. Claims a courtsider made +4.38 per match on a delayed book against 0 on Ringside (1,283 stale orders rejected). Has a replay/verify mode and an MCP package. | 61 commits, but all from **26–27 Nov (pre-window)**, likely built for a MagicBlock/Dev3pack event. It may not enter here, and if it does only window work counts. | Medium on concept: it is the **sharpest public answer to latency/sniping**, the exact objection judges will put to Matchday. The fights are simulated, not real sport. |
| **Mirror Markets**: https://github.com/Degenapetrader/mirror-markets | A keeper mirrors Polymarket markets onto pm-AMM and trades the pools back to Polymarket odds, about 1 second after each trade. Settles from Polymarket/UMA. | 37 commits, live, 70-second video. **The author is filing real pm-AMM bugs upstream** (sparkfun-labs/pm-amm #10–12), which will be visible to PREDICT. | Low on sports (crypto, Fed and events), but it is the same "price anchor + keeper reprice" tech as our in-play repricing. |
| Duga (profit44/duga) | A bilingual Indonesian pm-AMM app. Lists "Timnas Indonesia" among its topics. | 6 commits. | Low. |
| Perps Arena (Vasakee/perps_arena) | 3-minute perps PvP duels with spectator prediction pools. | 3 commits. | Low (an esports-flavoured trading game). |

**Not this hackathon** (Dev3pack or the World Cup event), listed for awareness:
- Milasur/seguro-bares-solana (goal-against parametric insurance for bars)
- henrysammarfo/fair-call (AI referees, ESPN)
- maxxexee/stakely and XaidenLabs/WC-2026-HACKATHON (TxLINE World Cup P2P, last real work July/Aug)

**Count:**
- **6 sports-overlapping entries in or likely in this hackathon:** Vantline, Horagon, GG Live, Evens, Sledge, Ringside (the last uncertain).
- **2 are direct in-play pm-AMM overlaps** (Vantline, Horagon).
- **Closest: Vantline.** It has the same leagues, including our soccer leagues, plus in-play pm-AMM, two-feed verified finals, a mainnet switch and Blinks/embeds. It is also the newest, created today, so it may still be shallow.
- **Most dangerous: Horagon**, for depth, honesty and PREDICT-bounty fit.

**Also live, outside the hackathon:** **Jupiter Predict "Combos"**, Polymarket-powered sports and esports parlays from 1 USDC, has been in production since **6 Nov 2026** [reported, https://solanacompass.com/news/jupiter-predict-adds-combos-polymarket-powered-parlays-for-sports-and-esports-picks]. Judges will know accas already exist on Solana through Jupiter.

### 2c. What still differentiates Matchday (as far as public evidence shows)

1. **Suspension as a first-class sportsbook state.** The "SUSPENDED" moment on a goal, then a fresh window market. Vantline reprices instead, and Horagon only halts at the final. This is the most recognisable Betfair/bet365 UX in the field [inferred].
2. **Rolling goal-window micro-markets** ("goal in the next 10 minutes?"). Nobody else in pm-AMM soccer does these. Sledge's micro-pools are pari-mutuel and among friends.
3. **Locked-odds accas settled on chain**, with an acca program already passing end-to-end tests (per PLAN). Sledge does pari-mutuel parlays, and Jupiter Combos are off-chain Polymarket.
4. **TxODDS/TxLINE Merkle-proof settlement.** There are zero hackathon-window repos using TxLINE: every TxLINE repo I found is from June–Nov, for the World Cup event. Vantline and Horagon use ESPN/CBS/balldontlie two-source consensus. "Official odds-feed proof on Solana" is a stronger trust claim than two scraped scoreboards, *if it's shown working*.
5. **The founder's credibility** (DAZN monetisation and growth) and a mainstream-fan framing.

**Where we are behind:**
- Horagon on measured rigour (tests, disclosed-wallet metrics, verification UX).
- Vantline on breadth of leagues, Blinks/embeds and a measured anti-sniping number.
- Both on time live: Horagon has 8 NBA nights on chain.

---

## 3. PREDICT pm-AMM and TxODDS presence

### PREDICT (sparkfun-labs/pm-amm, Mattdgn/pm-amm) [confirmed]

- **sparkfun-labs/pm-amm:** 5★, 4 forks. No Discussions tab, **no showcase or "built with" list** in the README or HACKATHON.md.
- **Issues since the hackathon opened:** only Degenapetrader (Mirror Markets) has filed, three items on 2 Dec:
  - #12: `deposit_liquidity` exceeds 1.4M CU for pools far from 50% (25 of 400 devnet pools)
  - #11: fix to the accrual clock on bootstrap deposit
  - #10: CI fixes
  Two older PRs from Sep (#6, #7: SDK 0.3.0 exact quotes, burner-hook fixes) are still open.
- **Relevance to us:**
  - **Issue #12 (the CU limit on deposits far from 50%)** directly affects re-seeding an in-play market after a goal at a skewed price. Horagon independently measured up to 1.295M of 1.4M CU on deposits.
  - Plan for a 1.4M CU budget, split instructions, and avoid seeding at extreme prices.
- **HACKATHON.md §7 Ideas** lists "**live sports or event markets**" under Apps, so sports is on the sponsor's own wish-list.
- **HACKATHON.md §8 judging:** "a real, usable application and an **interesting use case**", "a deployed URL on devnet, ideally with burner wallets so the jury can trade in one tap". A video is "a bonus, not a substitute".
- **Mattdgn/pm-amm:** 47★, last push May. Has Discussions, but no hackathon activity.

### TxODDS × Solana World Cup Hackathon (Jun–Jul 2026)

Sources: https://txodds.net/resources/meet-the-winners-of-the-txodds-x-solana-world-cup-hackathon/ [confirmed]; https://agbrief.com/news/world/25/06/2026/txodds-and-solana-introduce-world-cup-hackathon-to-reshape-sports-data-ecosystems/ and https://superteam.fun/earn/hackathon/world-cup [reported].

- **Scale:** $50k pool on Superteam Earn, more than 1,000 builders from 64 countries, **714 submissions (247 in Markets & Settlement)**. Submissions closed 19 Jul and winners were posted 31 Jul.
- **Judges and criteria were not published** on the winners page.

| Track | 1st | 2nd | 3rd | HMs |
|---|---|---|---|---|
| Prediction Markets & Settlement | **Touchline** ($12k): "a prediction market on whether win probability *touches* a level you call, not the final score" | **Onyx** ($4k): instant-settling World Cup prop markets | **Proofline** ($2k): bridges Solana match results to other chains | Kickpact, QED Markets, Chumbucket |
| Trading Tools & Agents | **TouchLine MM** ($10k): automated MM that "pulls its quotes back as a match turns dangerous" | **LineWatch** ($4k): sharp-money detection for agents | **TxAgent** ($2k): AI counterparty for prop bets | oddsmesh, TouchLine, AIR ARENA |
| Consumer & Fan Experiences | **Ticker** ($10k): a Tamagotchi whose heartbeat is wired to your team's live match | **Mundial** ($4k): X-native scoreline prediction game | **Battlefield**: a match rendered as a live war | Nerve, emote.ai, ENCORE |

**Takeaways for Matchday** [inferred]:
- **"Pull quotes when the match turns dangerous" (≈ suspension) already won a track** at the World Cup event. The idea is validated, but not novel to the TxODDS crowd. TxODDS is *not* a judge here, though.
- That panel rewarded **novel market primitives** (touch markets, instant props) and **playful consumer framing** (Tamagotchi, war render) over "a full sportsbook".
- Many of the 247 Markets entries were P2P escrow + TxLINE proof apps that did not place.
- **TxODDS presence in this hackathon: none visible.** No sponsor bounty, no hackathon-window TxLINE repos. TxLINE settlement is a differentiator, but it earns no sponsor points here.
- Check the TxLINE free-tier and licence terms after the World Cup: fees were waived *for the World Cup* only [reported].

---

## 4. Precedent: what won comparable Solana Foundation hackathons

| Event | Winners (what) | Pattern |
|---|---|---|
| **Stocklana** (Sep 2026, same platform, **same judging question**, 604 submissions) [confirmed in 07] | 1 Roster (fully collateralised stock options, no liquidations), 2 Draw (pay with stocks: one atomic Kamino tx), 3× Neo (passkey fintech for non-US users), CRESCO, Xorr | **A real user and job, composing mainnet protocols, an explicit safety story and fintech-grade UX.** No traction required. Every winner sent a pitch video and a technical video. |
| **March 2026 Prediction Markets Hack** ($15k/$10k/$5k, 13–27 Mar, winners 3 Apr) | **Not retrieved.** solana.com returned 429 again, and web search finds only the event page (https://solana.com/prediction-markets-hack). | Unknown. |
| **TxODDS World Cup** (Jul 2026, Superteam Earn) | See §3 | Novel primitive (touch markets), a risk-aware MM, a playful consumer product. Sponsor data integration was mandatory. |
| **Colosseum Frontier 2026** (2,857 submissions) [reported, https://solanacompass.com/news/colosseum-announces-26-winners-of-the-solana-frontier-hackathon-the-largest-crypto-hackathon-ever] | Grand champion CrowdBrain (robotics DePIN). Prediction-market entries in the top 25: Bench, Senthos. Nigeria side track: Hot Take (Kalshi-liquidity micro-markets). | No sports-betting winner found. |

**Synthesis:**
- For *this* panel (Solana Foundation plus World, Phoenix and Solflare), **polish plus a real-user story plus a safety story** beats raw novelty.
- **Sponsor integration** matters for side bounties, not for the main track.
- **Traction** matters only for PREDICT.
- The flat prize curve ($7.1k for 6th) rewards being a credible top-6 product rather than the single most novel idea.

---

## 5. Judge lens: how Matchday lands

Scores are my estimate of the attention and enthusiasm Matchday gets from each judge, 1–10 [inferred].

### Solana Foundation (prize payer; Pedro Miranda, Consumer; Ramzy Ali, DeFi): 7/10

- **What excites them:**
  - Mainstream consumer framing.
  - A founder with DAZN credibility.
  - Sub-second micro-markets as the "why Solana".
  - It lands near their own RFS ("game-day mode").
  - Replay mode means a judge can evaluate at any hour.
- **What they'll poke at:**
  1. "Is this a real product?" when it is **devnet play money**, and real-money in-play plus accas need **gambling licences**. The page has no gambling rule, but "real product people will actually use" invites the question.
  2. "The RFS asked for a positions view on *existing* venues. You built another venue." Evens answered the RFS literally.
  3. "How is this different from Vantline/Horagon?" if they appear in the same shortlist batch.

### world.xyz (a Solana PM with NFL, 7 soccer leagues and F1; Chainlink auto-resolution; DFlow RFQ makers; CASH; no public API): 6/10

- **What excites them:**
  - In-play is something **World does not yet offer**; its "live" list is open contracts, not in-play [reported].
  - Automated, sniping-safe resolution matches their automation ethos.
  - Accas are a retention and AOV lever they lack.
  - An embeddable or Blink front-end fits their "front-end distribution partnerships" goal.
- **What they'll poke at:**
  - Liquidity: who is the counterparty for house-backed accas, what is the max liability, and is the vault solvent?
  - Resolution source trust (TxODDS vs their Chainlink feeds).
  - Why not route to World instead of building a venue? It is a competitor to their own sports product.
- They will also notice if we confuse World with World ID. We don't.

### PREDICT / Spark ($1k bounty): 6/10

- **What excites them:**
  - "Live sports" is on their ideas list.
  - Deep CPI use: own, LP, reprice, suspend and resolve.
  - The Paradigm paper's sports framing.
  - Burner wallets.
- **What they'll poke at:**
  - **Traction (top weight):** real non-team wallets on chain. Horagon has already published disclosed-wallet counts, and Vantline has a mainnet switch.
  - "Why pm-AMM vs a book or parimutuel": Horagon has a strong written answer.
  - pm-AMM cannot pause, so **how does "suspend" actually work?** (A wrapper gate? Pulling liquidity? Horagon notes the "halt" is liquidity withdrawal, which causes `InsufficientLiquidity`.)
  - Accas: are they pm-AMM-priced, or a separate house program? If separate, they don't count toward "pm-AMM core".
- This is a three-way fight with Horagon and Vantline for a single $1k [inferred].

### Solflare (4M-user wallet; already has Kalshi PMs via DFlow and Phoenix perps in-wallet; Private Mode): 5/10

- **What excites them:**
  - A mobile, one-tap feature that could become a sports tab in the wallet.
  - Shareable bet slips that drive dormant users to transact.
- **What they'll poke at:**
  - **Burner wallets bypass the wallet entirely.** Is there a "Connect Solflare" path, deeplinks, Blinks?
  - Is it mobile-first in practice?
  - They already ship sports PMs through Kalshi, so what is incremental? (In-play and accas are the honest answer.)

### Phoenix (perps CLOB; wants new users routed via Flight builder codes): 3/10

- **What excites them:** not much directly. Possibly the "sports fans as a new user funnel" story.
- **What they'll poke at:**
  - "Where is Phoenix?" (PLAN lists the Phoenix perps leg as Won't-have.)
  - "This is a sportsbook, not perps or a PM primitive."
  - Their ToS excludes the UK and US. Our user is in Andorra (not geo-blocked by their ToS list, but verify).
- Bolting on a token perp tab would read as box-ticking [inferred]. Better to accept a low Phoenix score than fake it.

**Overall judge-attention score: 6/10.**

- **For it:**
  - Clear consumer story and founder-market fit.
  - The most recognisable sportsbook UX in the field (suspension, accas).
  - Unique TxODDS proofs.
  - Replay mode removes the "no live game during judging" problem.
- **Against it:**
  - The sports sub-niche is no longer empty: Vantline and Horagon are polished, measured and live, and Horagon has more than a week of on-chain history.
  - No Phoenix or World integration.
  - Play-money devnet.
  - The regulatory question sits directly under "real product people will use".
- It rises to 7–8 if we show measured anti-sniping/suspension numbers, real weekend users, and a clean answer to "sportsbook vs PM".

---

## 6. Top recommendations

### The three things that would most raise our odds

1. **Make suspension, goal-windows and accas the measurable headline, and match the rigour bar the rivals set.**
   - Publish a replay stat in Vantline's format: "on N recorded goals, a 5-second-delayed sniper would have extracted $X with suspension off and $0 with it on". Ringside and Vantline both lead with this kind of number.
   - Show a TxODDS Merkle-proof settlement working end to end on at least one real fixture. It is the one thing nobody else in the field has.
2. **Get real, disclosed traction on the weekend fixtures (Sat 5, Sun 6, Mon 7 Dec: EPL, La Liga and NFL).**
   - Disclose team wallets publicly, as Horagon does (it is now the norm judges will expect), and count only outside wallets.
   - Aim for 30–100 outside wallets via the DAZN and betting network and share cards.
   - Consider a few small **mainnet** pm-AMM markets with real USDC, since the same program ID is live on mainnet. That is the PREDICT tie-breaker. **Check the legality of real-money betting for the founder's jurisdiction first.**
3. **Re-pitch for these judges.**
   - Drop "only sportsbook layer" and frame it as "**the in-play sportsbook layer for Solana PMs**: suspension, goal windows, locked-odds accas, official-feed proofs".
   - Add a **Solflare connect plus Blink or share-card path** ("markets inside existing apps", the DAZN/media embed), so World and Solflare see distribution, not just a rival venue.
   - In the pitch video, state "why pm-AMM" and "how suspend works on an AMM that can't pause" in one sentence each.

### The three objections judges will raise (prepare answers)

1. **"Isn't this an unlicensed in-play sportsbook?"**
   - Prepared answer: play-money demo; a real-money path through licensed or regulated rails; geo-gating and responsible-gambling controls; accas capped by a solvent vault with max liability shown on chain.
   - Also have ready: "House-backed accas means you are the bookmaker, not a prediction market."
2. **"How is this different from Vantline/Horagon (and Jupiter Combos), and is it safe against latency and courtsiding?"**
   - Prepared answer: suspension and goal-window UX, plus locked-odds accas, plus TxODDS proofs.
   - Give the measured feed-delay → suspend latency and sniping prevented.
   - Be explicit about the pm-AMM CU limit (issue #12) and how re-seeding after a goal stays under 1.4M CU.
3. **"Devnet, bots and no partner integration."**
   - Prepared answer: disclosed real-wallet counts from the weekend, and replay for verifiability.
   - Be honest that Phoenix is out of scope.
   - Show the Solflare/Blink path, and say how World could take Matchday's front end or in-play engine as a distribution partner.

---

## 7. Uncertainty and gaps

- **Hidden submissions:** 96 are submitted but invisible, so the true sports field is larger than GitHub shows. Sledge's live repos went private on 2 Dec.
- **Search gaps:** GitHub code search was rate-limited (403) before the pm-AMM-program-ID + sport queries ran. A team with a generic README could be missed.
- **Vantline** is less than 24 hours old. Its claims (replay numbers, mainnet switch) come from the README and were not verified on chain.
- **Horagon's** on-chain counts come from its own API (`/api/v1/proof`, read 3 Dec 16:43 UTC). Judges may discount pre-window work, which Horagon openly separates.
- **Ringside's** participation in this hackathon is unknown (its work is pre-window).
- **March 2026 Prediction Markets Hack winners:** still unretrieved (solana.com returned 429).
- **TxODDS World Cup:** judges and criteria were unpublished. The descriptions of Onyx, Proofline and others are one-liners from TxODDS's own post.
- **Judges:** no individual judges are named. The judge lens is inferred from each company's public product moves (07 research plus press), not from judge statements.
- **Jupiter Combos** details (max legs, payout cap) are unconfirmed beyond Solana Compass.
