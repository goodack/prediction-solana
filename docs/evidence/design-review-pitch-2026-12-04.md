# Design review (quick): match centre pitch, shot map and stats (4 Dec 2026)

Driver: headless Chromium (Playwright), production, phone 390 and desktop 1440. Fixtures: a finished football replay (Liverpool v Sunderland), a finished NHL game (Maple Leafs v Panthers), an upcoming EPL match (Chelsea v Liverpool), an upcoming NBA game (Hawks v 76ers). Mode: OPERATE. No console errors.

**First impression.** The pitch reads as chalk on a floodlit night: the line-up is the anchor, numbers legible, home and away told apart by filled vs ringed discs without leaving the palette. Shot map goals as Flare balls echo the mark.

| # | Impact | Finding | Fix | Status |
|---|---|---|---|---|
| 001 | High | Odds buttons inside Stand panels had no visible boundary ("Chelsea 3.13" read as text, not a button); affects every market block | Faint fill + hairline ring on open prices | verified |
| 002 | Medium | Pitch view toggle 36 px and "Substitutes" 20 px tall on phone | 44 px on phone | verified |
| 003 | Medium | Before tip-off ESPN sends season form; titled "Match stats" and bars drawn for records/streaks ("6-4", "W2") | "Season form" pre-match; no bar for non-quantities | verified |
| earlier | Medium | Keeper and centre-back labels collided; striker labels near the halfway line | Keeper label above disc on the wide pitch; forward line at 46 m | verified |
| earlier | Polish | 0–0 stat rows (sendings off) as empty 50/50 bars | Hidden | verified |

Passes: formation layout correct for 4-2-3-1, 3-4-2-1, 4-4-2 (flanks mirrored correctly for the away side and on the vertical phone pitch); tabular numbers; no Card yellow outside suspension (bookings are text); Proof only for won; Night text on Flare.

Scores for the section: Design B → A−, AI slop A.

Screens: [pitch](pitch-desktop.png), [shot map phone](shotmap-phone.png), [stats](stats-desktop.png), [after](dr2-after-desktop.jpg).
