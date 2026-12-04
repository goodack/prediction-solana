# Design review: accana.vercel.app (4 Dec 2026, ~05:30 CET)

Driver: headless Chromium (Playwright), phone 390 and desktop 1440. Mode: OPERATE (sportsbook app UI).

**First impression.** The site communicates a live sportsbook with a stadium-scoreboard voice. The first three things my eye goes to: the big score, the team crests and names, the odds column. One word: *floodlit*.

**Rendered system.** 2 typefaces (Big Shoulders display 800, IBM Plex Sans), 8 colours, all brand tokens. No console errors and no horizontal scroll at either width.

| # | Impact | Finding | Fix | Status |
|---|---|---|---|---|
| 001 | High | Phone home was 15,671 px: every fixture of all 13 leagues in one list; bettable matches buried | New default "Top" chip (flagship leagues + any fixture with markets); All and per-league chips remain; Live tab carries every score | verified (1,860 px) |
| 002 | High | Default match centre opened a live NBA game with no markets ("No markets on this match") | Default = live with open markets, then upcoming with open prices | verified |
| 003 | High (phone) | Odds buttons 56×40 and league chips 36 px tall: under the 44 px thumb target | 44 px on phone (odds, chips, search, wallet); desktop unchanged | verified |
| 004 | Medium | Phone bottom nav "Own the house" clipped at 390 | Phone label "House" | verified |
| 005 | Medium | No h1 on Matchday (rail title was a `<p>`) | h1 | verified |
| 006 | Polish | "Replay" pill at 10 px; chip row clipped without a scroll cue | Caption size; right-edge fade | verified |
| 007 | Medium (earlier this session) | Display numerals thin: `.font-display` had no weight (brand: 700–900) | weight 800 | verified |

Commits: `style(design): FINDING-001/002`, `-003`, `-004/005`, `-006`.

**Scores.** Design: B− → B+. AI slop: A− (no slop patterns: no gradients, no card mosaics, no eyebrow chips; Card yellow only on suspension; Night text on Flare).

**Deferred.** Desktop centre column can look empty under a short match (NBA pre-match). Consider a "More from this league" list there. Low priority.

Screens: [before desktop](dr-before-desktop.jpg), [before phone](dr-before-phone.jpg), [after phone](dr-after-phone.jpg), [search](dr-after-desktop-search.jpg).
