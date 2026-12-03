# 03 — Live sports data feeds (off-chain): hands-on validation

Date: Wed 2 Dec 2026 (tested 10:37–11:31 UTC; live capture ended when the laptop slept). Scope: off-chain live data for the match-feed UI and in-play
market triggers. TxODDS on-chain data is covered separately and is not repeated here.
Code: `.context/spikes/sportsfeed/` · Evidence: `.context/spikes/sportsfeed/evidence/`

## TL;DR

- **Primary: ESPN's unofficial site API (no key needed).** Plan to use it. Every Premier League fixture for 5–6 Dec and
  all 14 NFL week-13 games are already listed with IDs. You get typed events (goals, cards, subs, HT/FT with the
  minute, scorer and the provider's timestamp) and the full NFL play-by-play. Browsers can call it directly
  (`Access-Control-Allow-Origin: *`). The prototype parser works on a finished EPL match, a finished NFL game and
  live matches.
- **Latency: about 40–100 s behind the real event (measured live, n = 3, AFC games).** That is fine for the UI,
  **too slow to be the only trigger for suspending markets.** By the time ESPN shows a goal, a fan watching on TV
  has already seen it.
  See the latency section for the measured numbers and the design fix: **void any bet placed after the event's own
  timestamp**, plus a short bet delay.
- **Push option:** ESPN FastCast is a websocket with no key. It streams JSON-Patch diffs of the same match document
  about every 10 s. It diffs the summary document, so in our test it was **16 s slower than polling the REST
  scoreboard**. Not worth the complexity.
- **Backup: API-Football (api-sports.io).** One account covers both soccer and NFL. The free tier (100 requests a day)
  is only good for listing fixtures. For live backup you would need the paid Pro plan (about $19/mo). football-data.org
  is soccer-only and its free scores are delayed. TheSportsDB is too slow (updates about once a minute).
  SportMonks' free tier has no EPL. SofaScore and FotMob actively block scripted access.
- **Sign-ups needed:** none for the demo path. Optional backup: an API-Football account (free, takes 2 minutes).

## Comparison

| Source | Auth / sign-up | Free-tier limits | EPL 5–6 Dec listed w/ IDs | NFL wk13 listed w/ IDs | Event granularity | Measured / stated latency | Push? | ToS / commercial | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| **ESPN site API** `site.api.espn.com/apis/site/v2/sports/...` | **None** (keyless, CORS `*`) | No published limit; CDN `cache-control: max-age=3–7`. Polled 6 matches × (2 s + 3 s) for ~25 min (~2.4 req/s) with **no HTTP errors and no throttling** (the only failures, `fetch failed`, came from the laptop sleeping) | **Yes**: 10/10 (IDs below) | **Yes**: 14/14 (IDs below) | Soccer `keyEvents`: kickoff, goal (+header/volley/pen/OG), yellow/red, sub, HT, 2H start, delays, each with minute + `wallclock` + player text; 99-item commentary. NFL: every play with `wallclock`, `scoringPlays` (TD/FG/Safety with running score), End Period / End of Half / End of Game, win-prob, DraftKings odds | **+42 / +72 s** (scoreboard), +46 / +97 s (typed event) after the event (live table) | FastCast WS (below) | Unofficial, undocumented, no SLA. ESPN ToS = personal/non-commercial use. OK for a hackathon demo; not for production | **GREEN** (hackathon) |
| **ESPN FastCast** `wss://{host}:9573/FastcastService/pubsub/profiles/12000` | None (needs `Origin: https://www.espn.com`; Node's built-in WebSocket can't set it, so the probe uses Python `websockets`) | n/a | Same IDs. Topic = `gp-soccer-{leagueSlug}-{eventId}` / `gp-football-nfl-{eventId}` | same | JSON-Patch (RFC 6902) against the summary doc: clock, score, plays, boxscore | Push every ~10 s; goal score arrived **+88 s** (REST scoreboard: +72 s) | **Yes** | As ESPN, plus reverse-engineered | **AMBER**: nice-to-have, REST is enough |
| **API-Football** (api-sports.io) | **Key required**. Sign up: https://dashboard.api-football.com/register (same account works for `v1.american-football.api-sports.io`) | **100 req/day** per sport (resets 00:00 UTC). Per-minute cap shown in response headers (third-party sources say 10–30/min). Paid Pro ≈ $19/mo for 7,500/day. Reports of the free plan being limited to older seasons: **check `season=2026` straight after sign-up** | Not verified (key-gated; keyless call returns `"Missing application key"`) | Not verified | `/fixtures?live=all` + `/fixtures/events`: goals/cards/subs/VAR with minute + extra time, team, player | Vendor says live data refreshes about every 15 s (docs page returns 403 to our fetcher; not measured) | No (poll) | Commercial use allowed on paid plans | **AMBER**: best paid backup; free tier too small for in-play |
| **football-data.org** | **Key required**. Sign up: https://www.football-data.org/client/register | Anonymous: 100 req/24 h, competition/area lists only (tested: `X-Authenticated-Client: anonymous`, PL matches → **403**). Free: **10 req/min, 12 comps incl. PL, "Scores delayed"**. €12/mo "Free w/ Livescores" (20/min) | Only with a key | **No NFL** (soccer only) | Match status/score. Goals, bookings and subs via `X-Unfold-*` headers (tier-dependent) | Free = delayed (amount not stated). Paid = "live" | No | Free plan "free forever". Check the terms before commercial use | **AMBER** for fixtures/tables, **RED** for in-play |
| **TheSportsDB** | Free shared key `123` (no sign-up). Premium $9/mo (Patreon) for V2 + own key | Free results capped (season = 15 events, `eventsday` = 3 results, `eventsnextleague` = 1) | Partially (3 of 10 for 5 Dec) | Partially (3 of 13 on 6 Dec) | Livescore: score + minute + status only; no typed events on free | **Updates about every 60 s** (`updated` stamps at hh:mm:01–02). Measured **+149 s** behind the event | No | Free for non-commercial use | **RED** for live. AMBER for team badges/images |
| **SportMonks** | **Key required**. Sign up: https://my.sportmonks.com/register | Free = **Danish Superliga + Scottish Premiership only** (no EPL, no NFL). Paid Starter €29/mo (5 leagues) with a **14-day free trial (card required)** | No (free) | No (soccer only) | Rich (events, lineups, xG) on paid plans | Not measured | No (poll) | Commercial use OK on paid plans | **RED** free; AMBER via 14-day trial if API-Football fails |
| **SofaScore** (unofficial) | n/a | `api.sofascore.com` → **403** even with browser UA, Referer and Origin headers (bot fingerprinting) | — | — | (very rich if reachable) | — | site uses WS | ToS forbid scraping; actively blocks | **RED** |
| **FotMob** (unofficial) | n/a | `/api/data/matches` → **401, `x-mas-rejected: missing`** (signed request header needed) | — | — | (rich) | — | — | ToS forbid scraping; signed header | **RED** |

### Fixture IDs (ESPN): confirmed listed 2 Dec

EPL (`soccer/eng.1`). Full round, all `STATUS_SCHEDULED`:
| ESPN id | Kickoff (UTC) | Match |
|---|---|---|
| 401879213 | Sat 5 Dec 12:30 | Chelsea v Liverpool |
| 401879216 | Sat 5 Dec 15:00 | AFC Bournemouth v Hull City |
| 401879215 | Sat 5 Dec 15:00 | Aston Villa v Crystal Palace |
| 401879211 | Sat 5 Dec 15:00 | Leeds United v Ipswich Town |
| 401879210 | Sat 5 Dec 15:00 | Manchester United v Coventry City |
| 401878747 | Sat 5 Dec 17:30 | Nottingham Forest v Brighton |
| 401879214 | Sat 5 Dec 20:00 | Brentford v Manchester City |
| 401879212 | Sun 6 Dec 14:00 | Everton v Fulham |
| 401878748 | Sun 6 Dec 14:00 | Newcastle v Sunderland |
| 401879209 | Sun 6 Dec 16:30 | Tottenham v Arsenal |

There are also midweek EPL games **tonight (Wed 2 Dec 19:30/20:15 UTC)** and **Thu 3 Dec 20:00 (Spurs v Fulham, 401878749)**:
free live rehearsals before Saturday.

NFL week 13 (`football/nfl`, `seasontype=2&week=13`; byes: IND, LV, NYJ, BAL):
| ESPN id | Kickoff (UTC) | Match |
|---|---|---|
| 401873096 | **Fri 4 Dec 01:15 (TNF, Thu evening US time)** | Rams v Chiefs |
| 401873098 / 100 / 097 / 102 / 099 / 095 / 101 | Sun 6 Dec 18:00 | Falcons v Lions, Bears v Jaguars, Browns v Bengals, Titans v Commanders, Saints v Packers, Giants v 49ers, Bucs v Chargers |
| 401873103 / 104 | Sun 6 Dec 21:05 | Broncos v Dolphins, Cardinals v Eagles |
| 401873106 / 105 | Sun 6 Dec 21:25 | Vikings v Panthers, Patriots v Bills |
| 401873107 | Mon 7 Dec 01:20 (SNF) | Steelers v Texans |
| 401873108 | Tue 8 Dec 01:15 (MNF) | Seahawks v Cowboys |

(MNF ends about 04:30 UTC Tue 8 Dec, well before the 21:00 UTC deadline.) Raw lists: `evidence/fixtures-*.jsonl`.

## Evidence log (curl, 2 Dec)

```
ESPN eng.1 scoreboard ?dates=20261205   200 0.21s  88 KB  7 events     cache-control: max-age=7
ESPN nfl scoreboard                      200 0.18s 254 KB  14 events + week 13 + byes
ESPN eng.1 summary event=401879230       200 0.51s 422 KB  keyEvents=32, commentary=99, wallclockAvailable
ESPN nfl summary event=401873081         200 0.87s 610 KB  scoringPlays=13, drives=24 (all plays w/ wallclock)
ESPN soccer/all scoreboard               200        79 events across leagues, 4 in-play at 10:38 UTC
ESPN FastCast websockethost              200  {"ip":"pe…fastcast.semfs.engsvc.go.com","token":"…","port":9571,"securePort":9573}
ESPN FastCast WS (Origin espn.com)       101 Switching Protocols → op C/S/H/R/P frames, P = zlib+base64 JSON-Patch
football-data /v4/competitions/PL/matches (no key)  403 "restricted… check your subscription"  X-Requests-Available: 49
football-data /v4/matches (no key)       200 resultSet.count=0 (anonymous sees nothing)
API-Football /fixtures?live=all (no key) 403 "Missing application key"   (american-football: same)
SportMonks /v3/football/livescores/inplay (no key)  401 "No token provided"
TheSportsDB v1 key 123 livescore         200, 30 soccer rows, updated "2026-12-02 11:07:01"; eventsday EPL 5 Dec → 0 (league filter) / 3 (sport filter)
SofaScore api.sofascore.com (+browser headers)  403 Forbidden
FotMob /api/data/matches                 401, x-mas-rejected: missing
```

## Live latency test (Wed 2 Dec, AFC Champions League / ACL Two / women's friendlies)

Setup: our poller (`src/cli.ts live`) on 6 in-play matches. It polls the ESPN scoreboard every 2 s and the ESPN
summary every 3 s, and runs alongside a FastCast websocket capture and a TheSportsDB poll every 20 s. "Lag" is measured
against ESPN's own per-event `wallclock`. That is the provider's timestamp of the event, and it lines up with real
match time (for example, kickoff `wallclock` 10:00:35 for a 10:00 scheduled start). So it **underestimates** the true
lag if the provider logs late, but it is the best reference we have without a TV feed.

Valid capture window: **11:07–11:31 UTC**. After that the laptop went to sleep (the `pmset` log shows Sleep
entries), and the 9 `fetch failed` errors cluster around sleep/wake. **Lesson: run the live poller on a server, or
at least under `caffeinate -i`, never on a laptop that can sleep.**

| # | Match (ESPN id) | Event | Provider `wallclock` | ESPN **scoreboard** REST (2 s poll) | ESPN **FastCast** WS push | ESPN **summary** typed event (3 s poll) | **TheSportsDB** (20 s poll) |
|---|---|---|---|---|---|---|---|
| 1 | Jeonbuk v Gamba Osaka, ACL Elite (401912592) | Goal 49' (home, header) | 11:07:50 | **+42 s** | (not yet connected) | +46 s (header score +55 s) | ≤ +86 s (already showing 1–0 on our first poll) |
| 2 | FC Seoul v Melbourne Victory, ACL Two (401912738) | Goal 61' (away) | 11:18:46 | **+72 s** | +88 s (score patch; typed event +98 s) | +97 s | +149 s |
| 3 | Viettel v Persib, ACL Two (401912739) | Yellow 65' | 11:22:29 | n/a (no score change) | — | +82 s | n/a (score only) |

How to read this:
- **`wallclock` closely matches the real event time.** FastCast pushed the match clock as 61' at 11:18:43 and
  62' at 11:19:43, and goal #2's wallclock is 11:18:46 (61'). Kickoff wallclock was 10:00:35 for a 10:00 start.
  So these lags are close to real-world → our-server latency, and **the ESPN pipeline runs about 40–100 s behind
  the pitch** (n = 3, smaller leagues; EPL may have faster human data entry, which tonight's games can confirm).
- **The cheap scoreboard endpoint is the fastest signal** (16–25 s ahead of the summary/typed event and of FastCast
  in goal #2). Suspend on scoreboard `score_change`; enrich with the summary `goal` event.
- **FastCast is not faster than REST.** It pushes diffs of the summary document, so it inherits the summary's lag.
  It is only worth using to save bandwidth.
- **TheSportsDB is about 1 minute slower again** (refreshes once a minute, at hh:mm:01–02).
- Raw logs: `evidence/live/*.log|jsonl` (run1 = first poller version, run2 = fixed parser), `fastcast.jsonl`,
  `tsdb.jsonl`. Re-run the analysis with `python3 -I src/analyse_latency.py evidence/live`. Note: run1's goal row
  shows the pre-fix score bug (0-1 instead of 1-0); the log line `observe scoreboard score 1-0` is the ground truth.

**To do (cheap):** run `caffeinate -i node src/cli.ts live soccer eng.1 401879219 evidence/live/epl-liv.jsonl` during
tonight's EPL games (19:30 UTC) to get EPL-specific numbers before Saturday.

## Which source is fast enough to drive suspension and repricing?

**None of the free or keyless sources.** Betting-grade feeds (Sportradar, Genius Sports/Betgenius, Stats Perform/Opta
Live, LSports, and possibly TxODDS) push events in about 1–5 s and cost thousands per month, with commercial
contracts. Betfair itself also applies a 5–8 s in-play bet delay on football, even on top of those feeds.
ESPN at ~40–100 s means a fan watching TV (5–10 s broadcast delay) or a stream (20–40 s) can see a goal before our
market reacts. Without protection, "next goal" and "over 2.5" can be sniped.

**Design so that latency cannot be exploited (recommended, cheap, and convincing to judges):**
1. **Void late bets using the event's timestamp ("late-bet rule").** ESPN gives the `wallclock` of every goal, card
   and TD. Every bet records its Solana slot/block time. At settlement, refund any bet on an affected market that was
   placed after `event.sourceTs − 10 s`. The market can stay open; late bets just can't win. Real sportsbooks use the
   same rule in their terms ("bets struck after the event occurred are void"). It can be enforced on-chain if the
   settle instruction carries `sourceTs`.
2. **Suspend on the first signal.** Act on the `score_change` from the fastest poll (scoreboard, every 2 s), then reprice and
   reopen when the typed `goal` event arrives with team, minute and scorer.
3. **Bet delay.** Hold an accepted bet for N seconds (for example 8 s) before it counts. If the stream emits a
   suspension during that window, refund the bet. This is the same pattern as Betfair's in-play delay.
4. Use **windowed markets** ("goal 60–75'", "TD this drive") that close on the clock rather than on events.
5. Keep a **manual admin "suspend all" button** for live demos.
6. If the TxODDS feed (other agent) turns out to be faster, use it for suspension and keep ESPN for the UI.

## Prototype: normalised match-event stream

`.context/spikes/sportsfeed/src/` (Node 24 runs `.ts` directly, no dependencies, no build step):
- `types.ts`: `MatchEvent` union: `kickoff | goal | card | sub | halftime | period_end | fulltime | td | fg | safety | score_change | status | var`.
- `espn.ts`: adapter. `normaliseSoccer()` maps `keyEvents` and derives the score after each goal from the ESPN text,
  cross-checked against the scoring side (ESPN's text uses short names such as "Jeonbuk Motors", which broke a naive
  name match during the live test). `normaliseNfl()` walks every drive and play and joins `scoringPlays` for TD/FG/safety.
  Kickoff, halftime and final come from the "End Period", "End of Half" and "End of Game" plays, with a status-based fallback.
- `stream.ts`: two loops per match: **fast** (scoreboard, 2 s) emits `score_change` and `var` (score went down);
  **rich** (summary, 3 s) emits typed events. Events are de-duplicated by stable id, so each fires exactly once, and
  `lagMs = seenAt − sourceTs` is attached. Statuses are collapsed into phases because ESPN flaps
  `STATUS_IN_PROGRESS` ↔ `STATUS_SECOND_HALF` on consecutive polls (seen live).
- `cli.ts`: `fixtures | replay | live`. `tsdb-watch.ts` and `fastcast_probe.py` are the latency comparators;
  `analyse_latency.py` builds the per-goal table.

Replay of a finished EPL match (`node src/cli.ts replay soccer eng.1 401879230`, Crystal Palace 2–3 Hull, 29 Nov):
```
kickoff                       0-0                                Kickoff
card         33'        away  0-0    yellow                      Brooke Norton-Cuffy
goal         38'        away  0-1    header                      Oliver McBurnie
halftime     45'+4'           0-1                                Halftime
kickoff      45'              0-1    2nd-half                    Second Half begins …
goal         48'        away  0-2                                Sorba Thomas
goal         80'        away  0-3                                Regan Slater
goal         90'        home  1-3                                Jørgen Strand Larsen
goal         90'+5'     home  2-3    volley                      Adam Wharton
fulltime                      2-3    STATUS_FULL_TIME
```
Replay of a finished NFL game (`node src/cli.ts replay nfl nfl 401873081`, Bears 39–35 Lions, 26 Nov): 19 events, including
`kickoff Q1`, `fg Q1 11:28 home 3-0`, `td Q2 12:51 home 10-0 Rushing Touchdown`, `safety Q2 1:13`,
`halftime Q2 0:00`, `kickoff Q3 2nd-half`, `period_end`, and the final `td Q4 0:03 away 35-39` → `fulltime`.

Sample normalised events (use these as the app's internal contract):
```json
{ "id": "espn:soccer:401879230:55872276", "matchId": "espn:401879230", "sport": "soccer",
  "type": "goal", "team": "away", "teamName": "Hull City", "minute": "38'", "period": 1,
  "score": { "home": 0, "away": 1 }, "detail": "header", "player": "Oliver McBurnie",
  "sourceTs": "2026-11-29T14:43:05Z", "seenAt": "…", "lagMs": 0, "source": "espn" }

{ "id": "espn:nfl:401873081:4018730811086", "matchId": "espn:401873081", "sport": "nfl",
  "type": "td", "team": "home", "teamName": "Detroit Lions", "minute": "Q2 12:51", "period": 2,
  "score": { "home": 10, "away": 0 }, "detail": "Rushing Touchdown",
  "text": "Jahmyr Gibbs 1 Yd Rush (Jake Bates Kick)", "sourceTs": "2026-11-26T18:42:45Z", "source": "espn" }

{ "id": "espn:401912592:score:1-0", "matchId": "espn:401912592", "sport": "soccer",
  "type": "score_change", "team": "home", "minute": "49'", "score": { "home": 1, "away": 0 },
  "detail": "first seen via scoreboard", "seenAt": "2026-12-02T11:08:32Z", "source": "espn" }
```

Mapping to markets: `goal` and `td` settle "next goal / next TD" and drive acca legs. `halftime` settles "goal before
HT" (score at HT > 0). `fulltime` settles "over 2.5" and the match result. `score_change` suspends. `var` (score
decreased) unsuspends and reprices, and flags for review. `card` is for the UI only.

## Integration recommendations

- **Run one server-side poller per live match** (a Cloudflare Worker/Durable Object or a small Node process) that
  fans out over SSE/WebSocket to clients. Don't have every browser poll ESPN: you'd risk an IP ban and get
  inconsistent state across clients. Load is about 0.8 req/s per match. A Saturday with 7 EPL games is ~6 req/s, the
  comparable to the ~2.4 req/s our test ran at without problems.
- Also store the raw summary JSON on each change. It gives an audit trail for settlement disputes.
- Settlement source of truth: use TxODDS on-chain proofs if that path works (other agent). Otherwise use ESPN `fulltime`
  plus a 2-minute confirmation window (VAR and corrections), with an admin override.
- ESPN `odds`/`pickcenter` include **DraftKings pre-match lines (moneyline, spread, O/U 2.5)**. That is a fallback for
  seeding opening pm-AMM prices if TxODDS odds aren't available.
- **Rehearse live:** EPL tonight (Wed 2 Dec 19:30 UTC) and Thu 3 Dec 20:00. NFL TNF Rams v Chiefs Fri 4 Dec 01:15 UTC
  is the only chance to prove the NFL live parser before Sunday.

## Risks

| Risk | Mitigation |
|---|---|
| ESPN changes or blocks the API mid-weekend (unofficial, no SLA) | Adapter boundary is the `MatchEvent` type. Have an API-Football key ready (Pro ~$19/mo can be bought instantly); write the `apifootball.ts` adapter only if needed (~2 h) |
| ESPN ToS (non-commercial) | Fine for a hackathon demo. Say "data: ESPN (demo)" in the README. A production version needs a licensed feed (Sportradar/Genius/TxODDS) |
| 40–100 s latency lets TV viewers snipe in-play markets | Void late bets using the event timestamp, plus a bet delay and windowed markets (above) |
| Status flapping or corrected events | Collapse statuses into phases; treat a score decrease as `var`; stable event ids; a confirmation window before settlement |
| NFL live parser untested in-play (only replay so far) | Run on TNF Fri 4 Dec 01:15 UTC |

## Sign-ups for the human

1. **None needed for the core demo** (ESPN is keyless).
2. Recommended backup (2 min): **API-Football**: https://dashboard.api-football.com/register. Immediately run
   `curl -H "x-apisports-key: $KEY" "https://v3.football.api-sports.io/fixtures?league=39&season=2026&date=2026-12-05"`.
   If it reports that the free plan can't access the season, budget for Pro (~$19/mo) only if ESPN fails.
3. Optional: football-data.org key (https://www.football-data.org/client/register) for EPL tables and standings. It is not needed.
