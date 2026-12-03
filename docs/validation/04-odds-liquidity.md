# 04: Odds and liquidity APIs, hands-on validation

Date: Wed 2 Dec 2026, 10:40–11:20 UTC. Every call was made live from this machine.
**The test IP was in Andorra (AD, Andorra Telecom), not the UK or US.** Geo results apply to a non-US European IP only.
Spike code is in `.context/spikes/odds/`, with outputs in `out/`.

## TL;DR

| # | Source | Read access | EPL weekend | NFL weekend | In-play | Live push | Trade or route | Verdict |
|---|---|---|---|---|---|---|---|---|
| 1 | **Jupiter Prediction API** | Keyless (0.5 rps); free key gives 1 rps | ✅ all 10 fixtures, ~190 markets each | ✅ full Week 14 slate | ✅ (mirrors Polymarket) | ❌ REST only | ✅ `POST /orders` built an unsigned tx keyless | **GREEN** for the real-liquidity leg; **AMBER** on fees and integrator revenue |
| 2 | **Polymarket Gamma + CLOB** | Keyless | ✅ | ✅ | ✅ (proven on Coventry v Ipswich, 1 Dec) | ✅ market WS (p50 9 ms) + **sports-score WS**, both keyless | Via Jupiter on Solana | **GREEN: primary reference** |
| 3 | **Kalshi** | Keyless REST | ✅ 1X2 (`KXEPLGAME`) | ✅ (`KXNFLGAME`) | ✅ | ❌ WS returns 401 without an API key | Not on Solana (Jupiter's Kalshi routing has 1 sports event) | **GREEN** as a REST cross-check |
| 4 | **Smarkets** (UK exchange) | Keyless REST | ✅ | n/a (we did not test US sports) | ✅ (`inplay_enabled`) | ❌ | ❌ | **GREEN** as a backup and UK-exchange reference |
| 5 | **The Odds API** | Needs an email sign-up for a key | Per docs ✅ (`soccer_epl`) | Per docs ✅ | ✅, 40 s refresh | ❌ | ❌ | **AMBER**: not called (no key); free tier is too small for in-play |
| 6 | **Betfair Exchange API** | Needs a funded, KYC'd Betfair account plus an app key | — | — | Delayed key lags 1–180 s | Stream API (live key only) | — | **RED** for the hackathon |
| 7 | **Pinnacle guest API** (unofficial) | Keyless | ✅ | ✅ | ✅ | ❌ | ❌ | **AMBER/RED**: sharpest line, but no ToS permission; dev-time cross-check only |
| — | Matchbook | 403 keyless | | | | | | Skip |
| — | OddsPortal | Scraping only, ToS prohibits | | | | | | Skip |

**Recommendation**
- **Primary reference: Polymarket.** Use Gamma for discovery and top of book, the CLOB WS for live prices, and the sports WS for goal and score events. It is the *same order book Jupiter fills against*, so our seed prices match what users can actually trade on Jupiter.
- **Cross-check and backup:** Kalshi REST plus Smarkets REST. Both are keyless and independent books.
- **Pinnacle:** run it only in dev, to sanity-check the blend.
- **Real liquidity:** the Jupiter Prediction API.
- **Sign-ups:** only a Jupiter portal key is needed (free). The Odds API ($30/mo) is optional, and only worth it if we want Betfair Exchange prices in the UI.

**Prototype result.** For Chelsea v Liverpool (Sat 5 Dec, 12:30 UTC), four independent sources agree within **0.46 pp** after de-vigging. Fair 1X2 is **30.6 / 24.6 / 44.8**, which gives pm-AMM seeds `initialPriceBps` **3056 / 2463 / 4481**.

### Critical finding for the pm-AMM build
A pm-AMM **GroupMarket cannot open a 1X2 at fair prices.** `attach_leg_to_group` "Enforces … seed price = 10_000/N bps" (from the IDL in `@pm-amm/sdk` 0.2.x), so every leg opens at 3333. The two options:
- **(A) Recommended:** create 3 independent binary markets, each with `initialPriceBps` set to its fair price. The trade-off is that you lose the group's Σp=1 resolution invariant.
- **(B)** Create a group, then have the bot immediately trade each leg to target. That costs LP capital and opens an arb window.

The spike outputs both shapes (`pmAmm.binaryMarkets`, `pmAmm.groupMarket.targetBps`). Single binary markets accept seeds of 100–9900 bps.

---

## 1. Jupiter Prediction API: the Solana real-liquidity leg

- **Docs:** https://developers.jup.ag/docs/prediction (also `.md`).
- **OpenAPI spec:** https://developers.jup.ag/docs/openapi-spec/prediction/prediction.yaml (27 paths).
- **Base URL:** `https://api.jup.ag/prediction/v1`.
- **Auth:** `x-api-key` is optional. Rate-limit tiers come from `/docs/portal/rate-limits` and use a 60 s sliding window:

  | Tier | Limit |
  |---|---|
  | Keyless | 0.5 rps / 30 rpm |
  | Free key | 1 rps |
  | Developer | 10 rps |

  A burst of 6 keyless calls was not throttled. The responses carry `x-ratelimit-remaining` and related headers.
- **Status:** beta, "subject to breaking changes".

### Coverage: EPL this weekend (all Polymarket-sourced, `subcategory=epl`)
```
curl "https://api.jup.ag/prediction/v1/events?category=sports&subcategory=epl&includeMarkets=true&sortBy=beginAt&sortDirection=asc&start=0&end=60"
```
| Event | Kickoff (UTC) | Fixture | ML YES ask (H / D / A) | Markets |
|---|---|---|---|---|
| POLY-1468046 | Sat 5 Dec 12:30 | Chelsea v Liverpool | 0.31 / 0.25 / 0.46 | 190 |
| POLY-1468656 | Sat 5 Dec 15:00 | Aston Villa v Crystal Palace | 0.60 / 0.23 / 0.20 | 190 |
| POLY-1468657 | Sat 5 Dec 15:00 | Bournemouth v Hull | 0.71 / 0.19 / 0.12 | 190 |
| POLY-1468658 | Sat 5 Dec 15:00 | Leeds v Ipswich | 0.67 / 0.20 / 0.14 | 190 |
| POLY-1468659 | Sat 5 Dec 15:00 | Man United v Coventry | 0.66 / 0.20 / 0.16 | 190 |
| POLY-1469057 | Sat 5 Dec 17:30 | Nottingham Forest v Brighton | 0.35 / 0.28 / 0.39 | 190 |
| POLY-1469825 | Sat 5 Dec 20:00 | Brentford v Man City | 0.27 / 0.25 / 0.49 | 190 |
| POLY-1473373 | Sun 6 Dec 14:00 | Newcastle v Sunderland | 0.54 / 0.26 / 0.22 | 190 |
| POLY-1473374 | Sun 6 Dec 14:00 | Everton v Fulham | 0.41 / 0.29 / 0.32 | 190 |
| POLY-1473808 | Sun 6 Dec 16:30 | Tottenham v Arsenal | 0.26 / 0.28 / 0.48 | 190 |

Midweek fixtures are also listed: 8 games tonight (Wed 2 Dec, 19:30 and 20:15) and Spurs v Fulham on Thu 3 Dec. Tonight is a usable dry run.

Market types per EPL event: `moneyline` (3), `spreads` (20), `totals` (18), `soccer_team_totals`, `both_teams_to_score`, `soccer_halftime_result`, `soccer_exact_score` (37), `first_half_*`, `second_half_totals`, `total_corners`, `soccer_first_to_score`, plus goalscorer and player props on some games.

### Coverage: NFL Week 14 (`subcategory=nfl`)
All of the following are listed with moneyline, plus 68 spreads and 42 totals each when `includeAllMarkets=true`:

| Kickoff (UTC) | Games |
|---|---|
| Thu 4 Dec 01:15 | Chiefs v Rams |
| Sun 6 Dec 18:00 | Lions v Falcons, Jaguars v Bears, Bengals v Browns, Packers v Saints, 49ers v Giants, Chargers v Buccaneers, Commanders v Titans |
| Sun 6 Dec 21:05 | Eagles v Cardinals, Dolphins v Broncos |
| Sun 6 Dec 21:25 | Panthers v Vikings, Bills v Patriots (POLY-1440904: Bills 0.82, Patriots 0.19) |
| Mon 7 Dec 01:20 | Texans v Steelers |
| Tue 8 Dec 01:15 | Cowboys v Seahawks (MNF) |

### Orderbook and depth
It is identical to the Polymarket CLOB, so this is a pass-through:
```
curl https://api.jup.ag/prediction/v1/orderbook/POLY-7390951     # Chelsea win
yes bids: 0.30 x 2581, 0.29 x 1525, 0.28 x 1082 ...   no bids: 0.69 x 2362, 0.68 x 2708 ...  (=> YES ask 0.31)
[200 0.40s]
```
Polymarket's `/book` for the same token returned exactly the same levels: bids 0.30×2581.13, asks 0.31×2361.89. Per leg there is roughly $700–1,000 at the touch and about $5k within 3 cents. Gamma reports event liquidity of **$61.6k** for Chelsea v Liverpool.

### Trade path (verified up to signing)
```
curl -X POST https://api.jup.ag/prediction/v1/orders -H 'content-type: application/json' \
 -d '{"ownerPubkey":"9WzD…AWWM","marketId":"POLY-7390951","isYes":true,"isBuy":true,"depositAmount":"5000000"}'
→ 200 0.81s  {"transaction":"AgAAAA…(unsigned v0 tx)","requiredSigners":["9WzD…"],"order":{"contractsDecimal":"15.26",
   "maxBuyPriceUsd":"310000","orderCostUsd":"4997201","estimatedProtocolFeeUsd":"0","estimatedVenueFeeUsd":"257822",
   "estimatedIntegratorFeeUsd":"0","estimatedTotalFeeUsd":"257822"},"execution":{"endpoint":"/api/v1/execute","context":{"type":"create_order"}}}
depositAmount 1000000 → {"message":"Minimum order is $5","code":"create_order_failed"}
depositAmount 500000000 → 200, 1528.59 contracts @ 0.31, venue fee $25.83
```
- The flow is: sign, then `POST /execute`. Keepers fill against Polymarket. Poll `GET /orders/status/{pk}` for `created`, `partiallyfilled`, `filled` or `failed`.
- **We did not sign or execute.** That needs a funded mainnet wallet. Do one $5 live fill on Thu 3 Dec, ideally from a UK connection.
- **No $250 cap at build time.** A $500 order built fine. The docs' "$5–$250" claim in earlier research did not reproduce.
- **Fees.** Venue fee is about 5.2–5.4% of stake at a 31c price ($25.83 on $474 notional). The docs table matches a Kalshi-style curve of about 0.07·p·(1−p) per contract, for example $1.47 per 100 contracts at $0.30. The fee is highest near 50c. For live micro-bets this is expensive compared with a sportsbook margin.

### Positions, cash-out and claim
- `GET /positions?ownerPubkey=` → 200, returning `{data:[],summary:{activePositionsCount,liveEventsCount,nextEvent…}}`. Positions carry `pnlUsdAfterFees` and `feesPaidUsd`.
- Cash-out: `DELETE /positions/{pk}` builds a sell tx. `DELETE /positions` closes all.
- Claim: `POST /positions/{pk}/claim`.
- Also available: `GET /trades` (global fill feed, live), `/leaderboards`, `/profiles/{pk}`, `/events/suggested/{pk}`.

### Scores
- `/events/scores?eventIds=` and `/events/{id}/score` return `homeTeam`, `awayTeam`, `score`, `period`, `status`, `live`.
- Verified on live tennis. A soccer fixture before kickoff returns `null`.
- REST only, so polling is required. The Polymarket sports WS (§2) is better for goal triggers.

### Integrator fees
- **Not supported today.** The response schema has `estimatedIntegratorFeeUsd`, which is new and not in the OpenAPI spec, but it is always `"0"`.
- I sent `integratorFeeBps`+`integratorFeeAccount`, `feeBps`+`feeAccount`, `integratorPubkey`, and `referralAccount`+`referralFee`. All were silently ignored, with identical fees.
- **Ask in the Jupiter Discord:** the field suggests a partner programme exists or is coming.
- Until then, monetise via our own pm-AMM markets and acca vault, not the Jupiter route.

### Kalshi routing via Jupiter
- It is effectively off for sports.
- `provider=kalshi&category=all` returns 39 events: 19 politics, 11 crypto, and only **1 sports** event (FIDE chess).
- All EPL and NFL liquidity on Jupiter is Polymarket.

### Geo
- The docs say: "We have restricted United States and South Korea IPs". No other country is listed.
- From Andorra, every read and the order build worked.
- **UK is not blocked per the docs but is untested from a UK IP.** Separately, Polymarket.com itself is close-only for UK users, and the UKGC treats PM intermediaries as needing a licence (see 05-research). Jupiter's keeper is the Polymarket counterparty, not the user, but the regulatory risk is real for a UK-run public product.
- For the demo, run the Jupiter leg from team members' own wallets and frame it as non-custodial routing.
- Polymarket geoblock check from here returned `{"blocked":false,"country":"AD"}`.

**Verdict: GREEN to build on.**
- Coverage, orderbook, positions, cash-out and claim all work keyless, and the order build works.
- **AMBER items:** venue fee of about 5% near even money, no integrator fee, beta API, UK legal posture, and the $5 minimum.

---

## 2. Polymarket Gamma + CLOB (primary reference)

| Call | Result |
|---|---|
| `GET https://gamma-api.polymarket.com/events?slug=epl-che-liv-2026-12-05` | 200 in 0.26 s. negRisk 3-leg event, liquidity $61.6k. Per leg `bestBid/bestAsk`: Chelsea 0.30/0.31, Draw 0.24/0.25, Liverpool 0.45/0.46. `orderMinSize` 5, tick 0.01, `feesEnabled:true` |
| `GET https://clob.polymarket.com/book?token_id=<Chelsea YES>` | 200 in 0.31 s. Bids 0.30×2581, asks 0.31×2362 (matches Jupiter) |
| `GET https://clob.polymarket.com/midpoint?token_id=…` | `{"mid":"0.305"}` |
| `GET https://clob.polymarket.com/prices-history?market=<token>&startTs=&endTs=&fidelity=1` | Minute-level history |
| `GET https://gamma-api.polymarket.com/sports` | 497 leagues, including `epl` (series 10188) and `nfl` (series 12185) |
| `wss://ws-subscriptions-clob.polymarket.com/ws/market` with `{"assets_ids":[token],"type":"market"}` | Opens in 513 ms; first `book` snapshot +80 ms after that. Live tennis market: **391 msgs in 25 s**. Latency from server `timestamp` to receipt: **p50 9 ms, p90 47 ms** (n=468) |
| `wss://sports-api.polymarket.com/ws` (no subscribe message needed) | Keyless push of `{gameId, leagueAbbreviation, homeTeam, awayTeam, status, score, period, live, ended}`: 12 msgs in 15 s across live games. **This is our goal-event trigger.** |

**In-play is real.** I checked Coventry v Ipswich (EPL, Tue 1 Dec, KO 20:00, finished 2-0) using `prices-history` at fidelity=1 on the "Coventry win" token:
```
20:00 0.415  → 20:43 0.615 (goal) → 21:42 0.835 (goal) → 21:47 0.995   (130 one-minute points)
```
The market stayed open through the match and repriced within the minute of each goal. Gamma `closedTime` was 22:09.

**Verdict: GREEN.** It is keyless and fast, has push for both prices and scores, and is exactly the book our users trade via Jupiter.
- **Caveat:** price moves after a goal lag the event by seconds to tens of seconds while makers re-quote. The bot should key off the sports WS score change, not price alone.

---

## 3. Kalshi public API

Base `https://api.elections.kalshi.com/trade-api/v2`. **No auth needed for market data.**
```
GET /events?series_ticker=KXEPLGAME&status=open&with_nested_markets=true   → 200 1.9s, 29 events
KXEPLGAME-26DEC05CFCLFC  Chelsea 0.30/0.31  Liverpool 0.44/0.45  Tie 0.24/0.25   (vol ~3.1k contracts)
KXEPLGAME-26DEC06TOTARS  Spurs 0.25/0.26    Arsenal 0.47/0.48    Tie 0.27/0.28
GET /events?series_ticker=KXNFLGAME…  → 29 events, all Week-14 games, e.g.
KXNFLGAME-26DEC06BUFNE   Buffalo 0.81/0.82  New England 0.18/0.19  (vol ~170k contracts)
GET /markets/KXEPLGAME-26DEC05CFCLFC-CFC/orderbook → 200 (orderbook_fp yes_dollars/no_dollars)
wss://api.elections.kalshi.com/trade-api/ws/v2 (no auth) → HTTP 401 / close 1006
```
- EPL volume on Kalshi is thin for weekend games: about $1–3k. Tonight's games have more, around $25k on Chelsea v Palace.
- NFL is deep, with 10⁴–10⁵ contracts traded per game.
- The WS needs an API key, which needs a Kalshi account. Kalshi is US-centric with KYC, so assume we can't get one. REST polling every 5–10 s is fine as a cross-check.

**Verdict: GREEN as a REST cross-check.** Not usable for execution from Solana.

---

## 4. The Odds API (the-odds-api.com)

No key was available. `GET /v4/sports` without a key returned `401 MISSING_KEY`. Everything below comes from the docs (fetched today), not from calls.

- **Sign-up:** email sign-up gets a key. Free tier is 500 credits per month.
  | Paid tier | Price per month |
  |---|---|
  | 20k credits | $30 |
  | 100k credits | $59 |
  | 5M credits | $119 |
- **Cost:** `/odds` costs `markets × regions` per call. `/sports` and `/events` are free. The `x-requests-remaining` header reports the balance.
- **Coverage:** keys `soccer_epl` and `americanfootball_nfl`. "Upcoming" also returns live games.
- **Refresh:** featured markets (h2h, spreads, totals) update every **60 s pre-match and 40 s in-play**.
- **Bookmakers:**
  | Region | Includes |
  |---|---|
  | uk | **`betfair_ex_uk`**, `smarkets`, `matchbook` |
  | eu | **`pinnacle`** ("from a public website, may be delayed"), `betfair_ex_eu` |
  | us_ex | **`polymarket`**, `kalshi` |

  Exchanges return an `h2h_lay` market automatically.
- **Budget maths:** one match in-play at 40 s polling is about 135 credits per 90 minutes. The free tier covers about 3 matches. The $30 tier covers the whole weekend.

**Verdict: AMBER.** Easy to add, and `oddsApi()` is wired in `sources.ts`, gated on `ODDS_API_KEY`, but untested. Its value is legitimate Betfair Exchange and Pinnacle prices without ToS risk. Since Polymarket, Kalshi and Smarkets already agree within 0.5 pp, it is **optional**.

---

## 5. Betfair Exchange API

- A keyless call returns `{"errorCode":"NO_APP_KEY"}`.
- Requirements:
  - a Betfair account, funded and **fully KYC-verified** (UK, IE and other supported jurisdictions);
  - then `createDeveloperAppKeys`, which issues a **Delayed key** (free, prices delayed by a variable 1–180 s, no betting) and a **Live key** (inactive until approved, with a **£299 one-off activation fee**);
  - Betfair approval for any **commercial** use (sources: Betfair developer support and docs via search).
- A 1–180 s delay is useless for in-play repricing. Commercial display needs approval that won't arrive in 6 days.

**Verdict: RED** for the hackathon. If we want Betfair numbers in the UI, use The Odds API's `betfair_ex_uk` instead.

---

## 6. Other sources

- **Pinnacle guest API** (`https://guest.api.arcadia.pinnacle.com/0.1/leagues/{1980|889}/matchups` and `/markets/straight`).
  - Keyless 200 in about 1–2 s.
  - Chelsea v Liverpool moneyline: Chelsea **+210**, Draw **+279**, Liverpool **+117** (overround 4.73%). Totals ladder 2.0–4.0 is also returned.
  - It is the sharpest soccer line and great for sanity checks. **But it is the undocumented API behind pinnacle.com, with no licence for programmatic or commercial use, so ToS and blocking risk apply.** Keep it in dev only. `NO_PINNACLE=1` disables it.
- **Smarkets** (`https://api.smarkets.com/v3`), a UK-licensed exchange.
  - Keyless read API: `/events/?type=football_match`, `/events/{id}/markets/`, `/markets/{id}/contracts/`, `/markets/{id}/quotes/`. Prices are bps of probability.
  - Chelsea v Liverpool full-time result: Chelsea 2985/3125, Draw 2381/2532, Liverpool 4425/4545. Traded volume is only £243 so far, but the quotes are tight.
  - It needs a User-Agent; Node's default gets a 403. **GREEN** as a backup.
- **Matchbook:** `api.matchbook.com/edge/rest/events` returns 403 keyless. Skip.
- **OddsPortal:** HTML scraping only, and the ToS forbids it. Skip.
- **TxODDS:** covered in the TxODDS spike. It is the on-chain-provable option if we want the *seed price itself* to be attestable.

---

## 7. Prototype (`.context/spikes/odds/`)

Zero dependencies. It needs Node ≥ 23.6, which strips TS types natively (tested on v24.11).

```
node src/selftest.ts          # de-vig / bps / acca maths
node src/main.ts che-liv      # multi-source fair 1X2 → out/fair-che-liv.json  (also tot-ars, bre-mci, ne-buf)
node src/acca-demo.ts 5 10    # live 3-leg acca, 5% margin, 10 USDC stake → out/acca-demo.json
ODDS_API_KEY=… node src/main.ts che-liv   # adds Betfair Exchange/Pinnacle/Smarkets/Matchbook via The Odds API
```

| File | What it does |
|---|---|
| `src/sources.ts` | Fetchers for Polymarket (Gamma), Kalshi, Smarkets, Pinnacle and The Odds API. Each returns raw implied probabilities plus bid/ask and timing |
| `src/devig.ts` | Multiplicative, power and Shin de-vigging; `toBps()` (largest remainder, sums to 10000, clamped to 100–9900) |
| `src/fair.ts` | Weighted blend (Pinnacle and Polymarket 1.0, Kalshi and Smarkets 0.6), dispersion check, pm-AMM seed object |
| `src/acca.ts` | `priceAcca(legs, {marginPct, model:'acca'|'perLeg', stake, maxPayout, minLegProb, maxLegProb})`. Rejects same-fixture legs as correlated, rounds odds down, returns house EV and liability |

**Network gotcha.** Node's happy-eyeballs (250 ms per address) caused `fetch failed / ETIMEDOUT` to Gamma and Smarkets on this network while curl worked. `sources.ts` sets `net.setDefaultAutoSelectFamily(false)` and IPv4-first. Keep that in the backend.

### Live output (11:15 UTC, 2 Dec)
```
Chelsea v Liverpool  kickoff 2026-12-05T12:30:00Z
source       kind       ovr%      Chelsea      Draw Liverpool   (raw -> de-vigged %)   ms
polymarket   exchange     0.5   30.5> 30.3 24.5> 24.4 45.5> 45.3   multiplicative 715
kalshi       exchange    -0.5   30.5> 30.7 24.5> 24.6 44.5> 44.7   multiplicative 836
smarkets     exchange   -0.03   30.6> 30.6 24.6> 24.6 44.9> 44.9   multiplicative 1649
pinnacle     bookmaker   4.73   32.3> 30.7 26.4> 24.9 46.1> 44.4   shin           997
BLEND                                30.6      24.6      44.8
dispersion 0.46pp   failures: []
pm-AMM seeds: binaryMarkets initialPriceBps 3056 / 2463 / 4481 ; groupMarket forcedSeedBps 3333, targetBps [3056,2463,4481]
```
NFL Patriots v Bills: Polymarket 18.5/81.5, Kalshi 18.5/81.5, Pinnacle (Shin) 19.4/80.6. Blend is **18.8 / 81.2**, giving seeds 1884 / 8116.

### Acca (independent legs, live fair probabilities)
```
Liverpool @ Chelsea 44.8%  ×  Arsenal @ Spurs 47.2%  ×  Bills @ Patriots 81.2%
fair acca 5.82 (p = 17.17%)
5% margin on acca:   offer 5.54  → 10 USDC pays 55.40, house edge 4.88%
5% margin per leg:   offer 5.03  → 10 USDC pays 50.30, house edge 13.64%   (high-street style compounding)
```
Product call: use the `acca` model for a "fair odds" brand promise, or `perLeg` to match bookmaker economics. The per-ticket `maxPayout` cap (500 in the demo) bounds the vault's liability.

---

## 8. How this feeds the build

| Need | Source and method |
|---|---|
| (a) Seed opening prices | `fairPrice(fixture)` → `pmAmm.binaryMarkets[].initialPriceBps`, run at market creation. If `dispersionPp > 2`, refuse to seed and alert, since that means a stale or wrong mapping |
| (b) Reprice after goals | Subscribe to the Polymarket **sports WS** (score change = trigger) and the **market WS** for the 3 ML tokens. On a score change, wait until the Polymarket mid has moved, or 20 s have passed, then re-blend with a fresh Kalshi/Smarkets REST poll and trade the pm-AMM legs to `toBps(fair)` |
| (b) Micro-markets ("next goal", "goal before HT") | **No direct reference price exists.** Derive a goal rate λ from Polymarket's live totals and team-totals ladders, then use Poisson over the remaining minutes. This is a small model we still need to write |
| (c) Accas | `priceAcca()` over leg fair probabilities. Same-fixture combos (bet builder) need correlated pricing: reject them or use Polymarket's exact-score grid |
| (d) Real liquidity | Jupiter `POST /orders` → sign → `/execute`. Cash-out via `DELETE /positions/{pk}`. Positions and P&L via `GET /positions`. Note the ~5% venue fee near even money and the $5 minimum |

## 9. Sign-ups and actions

1. **Jupiter portal key** (free, https://developers.jup.ag/portal): moves us from 0.5 to 1 rps. Get Developer (10 rps) if the cockpit polls many positions. **Do today.**
2. **Jupiter Discord:** ask about (i) integrator or referral fees, given the `estimatedIntegratorFeeUsd` field, and (ii) UK access policy.
3. **One real $5 Jupiter fill** on tonight's EPL (Wed 2 Dec, 19:30–22:15 UTC) from a UK IP if possible. This confirms keeper fill time, in-play fills and cash-out.
4. **Optional: The Odds API** (email sign-up, free 500 credits; $30/mo for the weekend) if we want Betfair Exchange prices in the UI.
5. **Not needed:** Betfair developer access (RED), a Kalshi account (REST reads are keyless), a Polymarket account (reads are keyless).
