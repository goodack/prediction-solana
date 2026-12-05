# Accana: Product & Technology Plan (v2)

*Brand: **Accana** (supersedes the working name "Matchday"). Tagline: "The house is open." Brand spec: `brand/BRAND.md`, tokens `brand/tokens.css`, logos `brand/logo/`.*

*Solana Perps & Prediction Markets Hackathon · submit by **Tue 8 Dec 2026, 22:00 CET** · judging to 15 Dec.*
*v2, 3 Dec 2026: consolidates research (11 agents), technical validation (5 agents + live tests) and today's decisions. Solo founder; Claude writes the code.*

---

## 0. One-page summary

> **"The decentralised bookmaker for Solana.**
> **Anyone can be the house, every goal suspends the market on-chain, every acca settles against a proof, and the house lays off risk into global liquidity."**

**What:** a Betfair-style live football betting app on Solana. Fans follow a live match, bet on in-play windows ("goal in the next 10 minutes?") and build accas with locked odds.

**For whom:** football fans who bet on matchday, on their phone, while watching.

**Four pillars (what makes it different):**
| # | Pillar | Who else does it |
|---|---|---|
| 1 | **On-chain suspension on goals** (plus a 3–8 s bet delay), like Betfair | Nobody. Closer stops selling before each window; Vantline reprices |
| 2 | **Locked-odds accas settled against TxODDS score proofs** | Nobody. Jupiter's combos settle via Polymarket; Closer has no accas |
| 3 | **Community pool is the house**, not us (share-price vault, profit shared) | Done before (Divvy on Solana, Azuro/Overtime on EVM), mostly failed without protection. JLP is the success analogue |
| 4 | **Liquidity bridge:** standard bets pass through to Polymarket via Jupiter; the pool hedges its big exposures there | No precedent found |

**Honest competitive picture:** in-play football already exists on Solana (**Closer**, live since Oct, about 59% of Solana prediction-market volume, a closed house), Jupiter has had parlays since 6 Nov, and hackathon entries **Vantline** and **Horagon** do in-play on PREDICT's pm-AMM. Uniqueness: about 4/10 vs the market and 5–6/10 in the field; it rests on pillars 1, 2 and 4 and on evidence.

**Status:** every critical component is validated on devnet or against live matches. The acca program is deployed and passing end-to-end tests. Build starts now.

---

## Part A: Product

### A1. Problem and insight
| | |
|---|---|
| **Problem** | Sports is the biggest prediction-market category, but on-chain venues still feel like trading terminals. Solana's in-play leader (Closer) is a closed house; nobody offers Betfair-grade integrity (suspension), provable accas, or a house the community can own. |
| **Insight** | On-chain sportsbooks fail on liquidity economics and security: thin margins, sharp bettors exploiting stale prices, LP runs, exploits (Azuro paused Oct 2026; Overtime LPs lost money for long stretches; Divvy faded). The fix is protection (suspension, bet delay, caps) plus a bridge to deep liquidity. Solana's sub-second, sub-cent transactions make the protection possible. |
| **Evidence** | Solana Foundation wishlist (9 Nov) asks for "game-day mode". Parlays are 42% of Kalshi notional. Overtime's pools became profitable, then its DAO voted outside LPs out (June 2026). JLP shows "anyone can be the house" works when protected and fed with flow. |

### A2. Target user
**"Matchday Marc", 28–40, football fan, bets most weekends.** Phone in hand while watching; uses Betfair, Bet365 or Polymarket. Wants to bet on what's happening now, Saturday accas, to bet with mates. Frustrated by bookies limiting winners, opaque odds, clunky crypto apps, slow settlement.
**Secondary:** liquidity providers (crypto-natives who want yield from being the house) and the judges.

### A3. Jobs to be done
| When… | I want to… | So I can… |
|---|---|---|
| a match is on | see the score, fair odds and my bets on one screen | follow everything without switching apps |
| a goal goes in | bet on the next phase instantly, at fair odds | act on what I'm watching |
| it's Saturday morning | build a 3–5 leg acca with locked odds | turn a small stake into a big win |
| I win | get paid in minutes, provably | trust it and bet again |
| I have idle USDC (LP) | own a share of the house | earn the bookmaker's margin |

### A4. Value proposition
**Consumer:** "Betfair-grade matchday betting, settled on Solana in minutes."
- **Live:** in-play windows that open, suspend on goals and reopen.
- **Accas:** odds locked at placement, auto-settled.
- **Provable:** Premier League results verified against TxODDS score proofs on-chain.
- **Instant:** burner wallet, no gas, first bet in under 30 seconds.

**LP:** "Own a share of the house." Profit raises your share price; suspension, bet delay, caps and hedging protect it.

### A5. Positioning
| | Bet365 | Betfair | Polymarket / Kalshi | Closer (Solana) | Jupiter Predict | Vantline / Horagon | **Accana** |
|---|---|---|---|---|---|---|---|
| In-play | ✅ | ✅ | partial | ✅ 5-min windows | ❌ | ✅ pm-AMM | ✅ pm-AMM windows |
| Suspension on events | ✅ | ✅ | ❌ | freezes before window | ❌ | reprices (Vantline) | ✅ **on-chain on goals** |
| Accas | ✅ | ❌ | ✅ Kalshi | ❌ | ✅ (Polymarket-settled) | ❌ | ✅ **locked, proof-settled** |
| Verified settlement | ❌ | ❌ | partial | ❌ house | via Polymarket | ESPN+CBS (Vantline) | ✅ **TxODDS proof (EPL)** |
| Who is the house | the bookie | exchange (peers) | order book / AMM | Closer | Polymarket | AMM pools | **community pool** |
| External liquidity | Betfair (lay-off) | — | — | ❌ | Polymarket | ❌ | **Polymarket via Jupiter** |
| Onboarding | KYC | KYC | wallet/KYC | Google sign-in | wallet | burner | **burner, gasless** |
| Real money | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ | ❌ (test money; Jupiter leg real) |

### A6. Business model
| Revenue line | Who earns | Mechanism | Status |
|---|---|---|---|
| **Market creator fee** | Pool | pm-AMM charges 2% per swap; 50% goes to the market creator (our PDA, on behalf of the pool) = **1% of in-play volume** | ✅ validated on devnet |
| **Acca margin** | Pool | **About 5% per leg, compounded** (≈ 19% on 4 legs), the bookmaker standard | ✅ pricing prototyped; switch to per-leg |
| **Losing stakes − winning payouts** | Pool | The house's book | 🟠 protected by suspension, delay, caps, hedging |
| **Protocol fee** | Us | **10% of pool profit, only above the high-water mark** | design agreed |
| *Later:* B2B widget, sponsored liquidity, builder/integrator fees | Us / partners | Embeds, promos, Polymarket builder programme (to check) | roadmap |

### A7. Pool economics (agreed)
**Principle: only profit is shared, and the pool grows.**
1. **Shares, not payouts.** Deposit at the current share price (pool value ÷ shares). Profit raises the share price; nothing is paid out until withdrawal. Profit compounds and capacity grows.
2. **Daily epoch at 06:00 CET.** Deposits/withdrawals queue and process when every market and acca is settled, so pool value = USDC in the vault (on-chain, no estimating). Nobody exits ahead of a known loss or joins before a known win.
3. **Profit split per epoch:** **80% LPs** (share price) · **10% first-loss reserve** · **10% protocol** (only above the high-water mark).
4. **Losses:** reserve first, then share price. LPs are never paid from other LPs' deposits.
5. **Capacity scales:** max liability per acca / fixture / total = % of pool value.
6. **Profit** = creator fees + acca margin + losing stakes − winning payouts − hedge costs − pm-AMM seed losses − gas.

**Adopted from prior-art failures:** bet delay; conservative valuation and slower withdrawals when open liability is high; **protocol co-invests a first-loss slice**; **daily drawdown circuit-breaker**; **hedge only the tail** (hedging costs about 4–5%); small in-play seeds (a seeded pm-AMM market expects to lose about half its seed by expiry).

**Pitch line:** *"Overtime proved an on-chain sportsbook can make money, then voted its LPs out to keep the profit. We keep the house open to the community, and we protect it."*

### A8. Routing: the bookmaker model
| Bet type | Where it goes | Liquidity | Money |
|---|---|---|---|
| **Standard bets** (match result, over/under) | **Liquidity router (5 Dec):** quote whichever fills the stake better, our pm-AMM market or a walk of Polymarket's live order book (booked as a locked-odds single, laid off by the hedger). Source tag on every price: **Accana** / **Polymarket depth** / **Best of both**. Optional real orders via Jupiter Predict (the Solana→Polymarket bridge; mainnet only) | Pool (small seeds) + Polymarket's book (real depth, test money) | Test money; real only via a connected wallet + founder OK |
| **In-play goal windows** | Our pm-AMM markets, seeded by the pool | Pool | Test money (devnet) |
| **Locked-odds accas** | Our acca program, backed by the pool | Pool, tail hedged into Polymarket | Test money (devnet) |

Acca legs reference our own thin pre-match markets on devnet (used for pricing display and proof settlement); real depth for standard bets comes from Polymarket.

### A9. Metrics
**North Star:** *matchday active bettors*, unique wallets placing at least one bet during a live match per matchday.

| Metric | Weekend target (5–6 Dec) |
|---|---|
| Landing → first bet | < 30 s median; > 60% of visitors bet |
| In-play share of bets | > 50% |
| Accas per active bettor | ≥ 1 |
| Share-link K-factor | ≥ 0.3 |
| Settlement after full time | < 10 min (TxODDS proof ≈ 5 min) |
| On-chain activity | ≥ 200 txs, ≥ 20 wallets |
| **Pool P&L with suspension off vs on** (replayed) | Show the gap clearly |
| **Hedge coverage / hedge cost vs acca margin** | Show both |

### A10. Core user journeys
1. **First bet:** open link → live match → tap "Goal before HT? YES 2.40" → burner wallet created and funded → confirmed in about 1.5 s.
2. **Goal moment:** goal → market shows **SUSPENDED** on-chain → next window opens at the new fair price → bet again.
3. **Saturday acca:** pick 4 legs → locked odds (e.g. 9.8x) → place → legs tick green live → auto-settled with a "✅ TxODDS-verified" badge.
4. **LP:** deposit test USDC → receive shares → watch the share price move after the matchday epoch.
5. **Judge at any time:** "Live now" empty → **Replay: Chelsea v Liverpool** → the full experience in accelerated time. On Tue/Wed evening: live Champions League.

### A11. Scope: solo build tiers
**Sports scope (updated 4 Dec by the founder): all major leagues and sports; EPL + UCL markets open automatically, others on demand.** EPL for the weekend tests and TxODDS settlement; UCL for live games during judging (Tue 8 / Wed 9).

| Tier | Ship by | Items |
|---|---|---|
| **1: Core** | **Fri 4 night** | matchday screen with official club + competition logos · **match-result singles (H/D/A, O/U 2.5) on devnet** · in-play goal windows with on-chain suspension + bet delay · locked-odds accas (per-leg margin) · community pool (shares, daily epoch, 80/10/10) · burner wallets + gas sponsor · settlement from ESPN result |
| **1.5: Accounts** (added 5 Dec) | **Sun 6 midday** | Guest mode kept · **Solflare-first wallet connect** (+ Phantom, Backpack) · **wallet create** (Phantom Connect embedded wallet, Google/Apple; or Solflare Quick Login) · registration (handle, 18+, terms) stored **on-chain** · guest → account linking. See §A13 |
| **2: Proof** | **Sun 6 night** | **Liquidity router + source tags + single-leg tickets + paper hedger** (§A8) · pool P&L suspension off vs on · TxODDS-verified settlement badge (if data) · recorder → replay mode ✅ |
| **3: Reach** | **Mon 7 night** | Acca Blinks / share cards · one real Jupiter order (founder OK) · **landing page (founder builds)** · polish + videos · auto-scheduling ✅ (all leagues, 5 Dec) · ~~Solflare connect~~ (moved to 1.5) |
| **Cut** | — | NFL, La Liga, NBA, Phoenix, promos, non-sports, native app, real-money in-play/accas |

### A13. Accounts and wallets (added 5 Dec, founder)
The research gap is non-crypto onboarding ("nobody covers a DAZN or sportsbook-style funnel"); the main-track judges are **World, Phoenix and Solflare**. So: no friction for judges, a fan-friendly sign-up, and Solflare up front.

| Path | Who | How |
|---|---|---|
| **Play as guest** (kept, default "Try it now") | Judges, the curious | Browser wallet, 1,000 test mUSDC, house pays gas. Prompt "Sign up to save your bets" after the first bet |
| **Connect a wallet** | Crypto-native | Solana Wallet Standard; **Solflare listed first** (judge), then Phantom, Backpack. House still pays gas (wallet only signs). Needed for any real Jupiter order later |
| **Create a wallet** | Fans without crypto | **Phantom Connect** embedded wallet (Google / Apple, 4-digit PIN; Phantom is where World launched) inside the app; plus "Create one in Solflare" (Solflare Quick Login, Google / Apple) for people who want a full wallet app |

**Registration** (one screen after connect/create): handle (unique, shown on leaderboards, share cards, Blinks), **18+ confirmation**, terms; country from IP (geo rules for real money). Stored **on-chain**: a profile account per wallet (`["profile", owner]`: handle, adult flag, terms version, created) plus a handle reservation (`["handle", lowercase]`) so handles are unique; rent paid by the sponsor. No email or personal data on-chain (social login stays with Phantom).

**Guest → account:** open bets can't move wallets (acca tickets are owned by the placing key), so the account links the guest wallet: My bets shows both; test mUSDC moves across.

**Signing:** one signer interface for the browser wallet, connected wallets and the embedded wallet; transactions stay server-built (HMAC relay, sponsor fee payer); the wallet only signs. Devnet note: extension wallets may show "simulation failed" previews unless set to devnet; signing still works; say so in the UI.

### A12. Hackathon judging fit
| Judging signal | How we hit it |
|---|---|
| "Could this be a real product people will actually use?" | Named user, real matches, real weekend users, a business model with LPs |
| Working demo | Deployed URL, one-tap burner wallets, replay mode, live UCL during judging |
| Why Solana | Sub-second, sub-cent suspension and micro-markets; on-chain proof settlement; composes pm-AMM + TxODDS + Jupiter |
| Execution quality | Validated components, security rules, numbers (pool P&L, hedge coverage), two videos |
| PREDICT bounty | Our PDA creates, seeds, suspends, reprices and resolves pm-AMM markets via CPI; live sports (the pm-AMM paper's own example) |

**Objections to prepare for:** "Isn't this Closer?" (Closer proved demand; we're the open, protected, provable house) · "Unlicensed bookmaker" (test money; the pool is the house; real money only via Polymarket pass-through; production via licensed partners) · "Feed delay" (suspension + bet delay + measured P&L gap; production uses official low-latency data) · "Devnet, no partners" (real weekend users, real Jupiter leg, Solflare connect).

---

## Part B: Technology

### B1. Architecture

![Accana architecture](architecture.png)

*Source: `docs/architecture.mmd`.*

### B2. External systems: role and status
| System | Role | How we use it | Auth / cost | Validated | Fallback |
|---|---|---|---|---|---|
| **Solana devnet** | Ledger | Markets, bets, pool, settlement | Free (faucet SOL) | ✅ | — |
| **PREDICT pm-AMM** (`GV1FMG…N16y`) | **Market engine** | Our PDA creates, seeds, withdraws (suspend), reprices and resolves markets via CPI; users swap directly | Open source; 2% swap fee, 1% to creator | ✅ lifecycle, fees, CPI, reprice | — |
| **TxODDS (TxLINE)** | **Verifiable settlement** (EPL) | After FT, fetch the proof; our program verifies via CPI before resolving | Free devnet bundle (EPL) | ✅ real proof verified (Man City 2–0 Leeds), direct + CPI | House resolver from ESPN (UCL) |
| **ESPN site API** | **Live match feed** | Poll every 2–3 s → goal/card/HT/FT events | Keyless; non-commercial | ✅ beat Polymarket's score feed on 9/9 goals (median 21 s) | Polymarket sports WS, API-Football |
| **Polymarket** (Gamma + CLOB) | **Fair odds** + early goal signal (price jumps) + hedge venue (via Jupiter) | De-vig → opening prices, repricer targets, acca pricing; order books for paper hedges | Keyless | ✅ prices move within the minute of goals | Kalshi, Smarkets |
| **Jupiter Prediction API** | **Liquidity bridge** to Polymarket | Pass-through standard bets; real $5 hedge | Free key; integrator fee 0 | ✅ order built (not executed) | — |
| **Helius** | RPC | All reads/writes, account subscriptions | Free key ✅ | ✅ | OrbitFlare, public devnet |
| **Vercel Pro** (+ Neon Postgres, Upstash Redis) | Hosting: app, API, live loop | Cron every minute → function loops about 60 s polling every 2–3 s; Redis lock; Postgres for events/bets/recordings | about $20/mo | to set up | Railway worker |
| **Burner wallet kit** / Phantom / Solflare | Wallets | Burner by default; Solflare connect (Tier 3) | Free | 🟠 burner needs gas sponsor | — |

### B3. Our components
| Component | What it does | Key rules |
|---|---|---|
| **Accana program** (Anchor; extends deployed `acca_vault` `Hkbng3…qTPU`) | PDA = authority, LP and resolver of every market; **community pool vault** (shares, epochs, profit split, reserve); places and settles **accas**; verifies TxODDS proofs | Only our markets; signed, expiring quotes; exposure caps as % of pool; no double settle; full-time proofs only (`period == 100`); circuit-breaker |
| **Feed ingestor** | ESPN (+ Polymarket score feed) → normalised events | First score change = suspend trigger |
| **Fair-price engine** | Polymarket (+ Kalshi/Smarkets) → de-vigged probabilities | Recomputed on each tick |
| **Market manager** | Thin pre-match markets (acca legs) + rolling in-play goal windows | Min life 5 min; about 0.03 SOL rent; small seeds |
| **Risk & suspension** | Goal → withdraw 100% liquidity → reopen next window at fair; bet delay 3–8 s; manual kill-switch | Never partial withdraws |
| **Repricer** | One exact swap to fair (within 0.2 bps, about 2 s) | Inventory cap per market |
| **Acca quoter** | Π fair_p × (1 − 5%)^legs; exposure check; signs a 30 s quote | Blocks same-match correlated legs |
| **Hedger** | Tracks pool net exposure per fixture; above a limit, hedges on Polymarket (paper mode + one real $5 via Jupiter) | Tail only; logs cost vs margin |
| **Settler + epoch** | FT → TxODDS proof (EPL) or ESPN (UCL) → resolve → settle accas; 06:00 CET epoch: price shares, process queue, split profit | Idempotent; voids refunded |
| **Gas sponsor** | Pays burner wallets' fees | Rate-limited |
| **Recorder / replayer** | Records events, prices, market actions; replays at 1–10× | Replay clearly labelled |
| **App + API** | Phone-first Next.js; live state via polling/SSE from Redis | All third-party calls server-side (ISP filters, keys) |

### B4. Key flows
**Goal → suspend → next window**
```mermaid
sequenceDiagram
  participant ESPN
  participant Loop as Live loop (Vercel)
  participant Program as Accana program
  participant AMM as pm-AMM
  participant App
  ESPN->>Loop: score change 1-0
  Loop->>Program: suspend(market)
  Program->>AMM: withdraw 100% liquidity (CPI)
  Loop->>App: SUSPENDED
  Loop->>Loop: new fair price (Polymarket)
  Loop->>Program: open next window at fair (CPI)
  Program->>AMM: initialize_market + deposit (pool funds)
  Loop->>App: OPEN
```

**Acca → hedge → settle → epoch**
```mermaid
sequenceDiagram
  participant App
  participant Loop as Live loop
  participant Program as Accana program
  participant PM as Polymarket via Jupiter
  participant TxODDS
  App->>Loop: quote request (legs, stake)
  Loop->>App: signed quote (locked odds, 30 s)
  App->>Program: place_acca (exposure vs pool caps)
  Loop->>PM: hedge if net exposure > limit (paper / $5 real)
  Loop->>TxODDS: FT proof
  Loop->>Program: resolve (proof via CPI) + settle_acca
  Note over Program: 06:00 CET epoch: price shares, split profit 80/10/10, process deposits/withdrawals
```

### B5. Tech stack
| Layer | Choice |
|---|---|
| Frontend | Next.js 16, TypeScript, Tailwind; responsive: phone-first PWA plus a full desktop layout (fixtures · match centre · persistent bet slip) |
| Wallets | pm-AMM burner kit + wallet-adapter (Solflare) |
| Solana client | `@solana/kit` (v1 transactions for TxODDS CPI) + `@pm-amm/sdk` |
| Program | Anchor 1.2.2 / Rust (installed) |
| Live loop + API | Vercel functions (cron every minute, about 60 s loop, Redis lock) |
| Storage | Neon Postgres + Upstash Redis (Vercel Marketplace) |
| RPC | Helius (key in `.context/rpc.env`), OrbitFlare backup |

### B6. Security and integrity rules
1. Only markets created by our PDA are tradable and valid as acca legs.
2. TxODDS proofs accepted only for full time (`period == 100`).
3. Quotes expire (about 30 s) and need the quoter signature; exposure capped per ticket, per fixture and in total, as % of pool.
4. Suspension = 100% liquidity withdrawal; bet delay on in-play.
5. Daily drawdown circuit-breaker on the pool.
6. Keys server-side only; devnet keys only in the repo.
7. In-play, accas and the pool use test money; only Jupiter pass-through and the $5 hedge are real.

---

## Part C: Delivery

### C1. Day plan (CET)
| Day | Build | Checkpoint |
|---|---|---|
| **Wed 2** ✅ | Research, validation, architecture | All components validated; acca program on devnet |
| **Thu 3** (today) | Repo scaffold; extend program (pool shares + epochs, PDA market authority, suspension); market manager; ESPN + Polymarket ingest | Saturday's EPL markets auto-created on devnet, funded by the pool |
| **Fri 4** | **Tier 1 done:** matchday screen, in-play + suspension + delay, accas, pool UI, burner + gas; deploy on Vercel | Dry run; test the link from an Andorra Telecom phone |
| **Sat 5** | **Live EPL with friends** (Chelsea v Liverpool 13:30 → Brentford v Man City 21:00); record everything | ≥ 20 wallets, ≥ 200 txs |
| **Sun 6** | Live EPL (Tottenham v Arsenal 17:30); **Tier 1.5 accounts** (connect / create / register on-chain) by midday; **Tier 2:** liquidity router + tags + paper hedger, suspension off/on P&L, TxODDS badge | Sign-up works on phone + desktop; Polymarket-depth prices live |
| **Mon 7** | **Tier 3:** Blinks, real Jupiter order (OK), founder's landing page, polish; record videos | Videos done |
| **Tue 8** | Final checks; **submit before 22:00** (main track + PREDICT bounty); UCL live 18:45 / 21:00 | Submitted |
| 9–15 Dec | Runs itself; monitor; top up SOL | UCL Wed 9; EPL 12–14 |

### C2. Founder actions
| # | Action | Status |
|---|---|---|
| 1 | **Vercel Pro account**; then `vercel login` here or add `VERCEL_TOKEN` to `.context/rpc.env` | open |
| 2 | **Recruit 10–30 testers** for Sat 5 Dec | open |
| 3 | **Faucet devnet SOL every 8 h** to `NTvf…qSR` (need about 10–15 SOL total) | ongoing |
| 4 | Email TxODDS for OK to display data (draft on request) | open |
| 5 | Ask PREDICT (Telegram @mathis_btc) whether devnet usage counts for the bounty | open |
| 6 | Sportradar trials (benchmark only) | low priority |
| 7 | **Phantom developer app ID** (Phantom Portal) for Phantom Connect embedded wallets; add the app's domains | open (5 Dec) |
| 8 | **Landing page** (founder builds; the loop links to it, doesn't edit it) | open |
| 9 | OK + a few real USDC for one real Jupiter order (optional) | open |

### C3. Risks
| Risk | Mitigation |
|---|---|
| Goal-feed latency (ESPN 40–100 s) → sniping | Suspension + bet delay + manual kill-switch; measure P&L gap; production needs official data |
| Thin pool economics | Per-leg acca margin; tail-only hedging; small seeds; show numbers honestly |
| pm-AMM has no native pause | 100% withdraw + new window market |
| Vercel loop reliability | Redis lock + overlap; Railway worker fallback |
| Devnet SOL shortage | Faucet every 8 h; ask organisers/PREDICT |
| ISP filters on testers' phones | Server-side calls; test from an Andorra Telecom phone Friday |
| Solo bandwidth | Tiers; Tier 3 gives first |
| Data terms (ESPN, TxODDS) | Demo only; TxODDS OK by email |

### C4. Decisions log
| Date | Decision |
|---|---|
| 2 Dec | Drop standalone "API layer" and "bridge" ideas; build the sportsbook layer on Solana |
| 2 Dec | Phone-first web app (PWA) |
| 2 Dec | 1X2 as 3 binaries; suspension = 100% withdraw + new market |
| 2 Dec | ESPN = event feed; Polymarket = fair odds |
| 2 Dec | Replay mode; self-running through 15 Dec |
| 3 Dec | Corrected uniqueness claims (Closer, Jupiter, Vantline, Horagon) |
| 3 Dec | Positioning: decentralised bookmaker, four pillars, evidence-led demo |
| 3 Dec | Non-sports dropped |
| 3 Dec | Routing: standard bets pass through to Polymarket via Jupiter; pool holds in-play + accas and hedges the tail |
| 3 Dec | Pool economics: shares, 06:00 CET epochs, 80/10/10, high-water mark, protocol first-loss, circuit-breaker, per-leg acca margin |
| 3 Dec | Solo; EPL + UCL only; all on Vercel Pro |
| 3 Dec | Brand: Accana, "The house is open." Floodlight direction (dark-first; Flare/Card/Proof/Stand/Night/Chalk); Big Shoulders Display + IBM Plex Sans; Live-A logo whose ball shows live / suspended / settled |
| 4 Dec | **Founder: scope widened to all major leagues/sports** (EPL, UCL, UEL, LaLiga, Serie A, Bundesliga, Ligue 1, MLS, NFL, NBA, NHL, NCAAF, NCAAB): live scores + data for all; markets auto for EPL/UCL, on demand ("Open betting", budgeted) for the rest; search by team/league/market; full-cover bets; accas set in advance (markets 48 h ahead, at-cost epoch valuation) |
| 4 Dec | Cash out on singles and accas; implied % as a setting; no mainnet real-money presence for traction |
| 5 Dec | Cash out at bookie norms (~90% of stake straight after placing, never above fair value); postponed/abandoned = void unless played within 48 h (acca leg at odds 1.0, singles refunded); thin markets acceptable; no acca insurance |
| 5 Dec | Markets open automatically in every covered league (flagship 48 h; other football 24 h; NFL/NBA/NHL 12 h on Polymarket prices; college on demand), within a capital/SOL budget |
| 5 Dec | **Liquidity:** the house makes markets where it adds something (in-play, accas, cash out, unlisted games); standard bets take Polymarket's depth via the router, tagged Accana / Polymarket depth / Best of both. PREDICT = our market contract; Jupiter Predict = the bridge to Polymarket (mainnet only) |
| 5 Dec | **Accounts (Tier 1.5):** keep guest mode; Solflare-first connect; Phantom Connect for in-app wallet creation; registration with handle + 18+ on-chain; founder builds the landing page; then the build loop runs the queue |
| 3 Dec | Founder ground rules: three bet types first-class in Tier 1 (match-result singles, in-play, accas); official club + competition logos throughout (footer disclaimer only); brand at brand/BRAND.md; frontend-design + motion-design skills for a premium feel |

---
*Evidence: `.context/research/` (01–11) and `.context/validation/` (01–05, logs, tx links). Workspace-local and gitignored.*
