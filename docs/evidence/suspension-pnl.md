# Goal suspension: on vs off (pool P&L over real goals)

Generated 2026-12-05T16:32:55.010Z by `scripts/suspension-report.ts` over **11 finished EPL/UCL matches** from the last 5 days (ESPN), **25 goals** in **23 goal windows**.

**Model.** Each 10-minute in-play window is a pm-AMM market seeded with 100 mUSDC at its fair price (Poisson, λ ≈ 2.88 goals/match). As the market's only liquidity, the pool holds more YES ("goal") than NO, so when a goal lands it *gains*, unless someone who already knows buys YES first. An informed trader buys until the price is 0.97 (pm-AMM curve, 2% fee). Example, a window priced at 20%: left alone the pool ends **+240**; sniped it ends **−96**; the sniper takes **323**.

| Pool result in the windows decided by a goal | Suspension **off** (window stays open after the goal) | Suspension **on** (Accana) |
|---|---|---|
| Who can trade a decided window | Anyone who saw the goal: TV, any score app, **our own live score** | Only someone ahead of our feed (ESPN lags the event by 40–100 s, measured), trading the AMM directly in that gap |
| Bettors at feed speed (incl. our app's users) | **−2205 mUSDC** | **+5445 mUSDC** |
| One trader faster than our feed | −2205 | −2205 (the remaining gap) |
| **All 110 windows** (adding the 87 without a goal: −4540 either way) | **−6745** | **+904** |

**Read:** with suspension off, every goal hands its window to everyone watching, including our own users, and the pool ends −2205 on those windows. With suspension on it keeps +5445, and across all windows the in-play book ends +904 instead of −6745: a swing of **7650 mUSDC** over 25 goals (fair prices make an untouched book roughly break even; any edge comes from the margin, not modelled here). The one remaining risk is a trader faster than our feed (stadium/TV vs ESPN): they take the window's windfall, and the pool can't lose more than the window's 100 mUSDC seed against what it put in; production closes it with an official low-latency feed and/or a Polymarket price-jump trigger. Relay bets also wait 5 s and are re-checked against the score.

| Match | Goals | Goal windows | Pool, suspension off | Pool, suspension on | On, faster trader |
|---|---|---|---|---|---|
| Coventry 2–0 Ipswich (2026-12-01) | 2 | 2 | −189 | +922 | −189 |
| Chelsea 2–1 C Palace (2026-12-02) | 3 | 2 | −191 | +538 | −191 |
| Hull 1–1 Nott'm Forest (2026-12-02) | 2 | 1 | −94 | +515 | −94 |
| Liverpool 2–1 Sunderland (2026-12-02) | 3 | 3 | −288 | +713 | −288 |
| Man City 2–0 Leeds (2026-12-02) | 2 | 2 | −193 | +262 | −193 |
| Bournemouth 0–0 Brighton (2026-12-02) | 0 | 0 | +0 | +0 | +0 |
| Aston Villa 2–1 Everton (2026-12-02) | 3 | 3 | −290 | +396 | −290 |
| Brentford 1–1 Arsenal (2026-12-02) | 2 | 2 | −191 | +538 | −191 |
| Newcastle 2–1 Man United (2026-12-02) | 3 | 3 | −288 | +627 | −288 |
| Spurs 1–1 Fulham (2026-12-03) | 2 | 2 | −193 | +262 | −193 |
| Chelsea 3–0 Liverpool (2026-12-05) | 3 | 3 | −288 | +672 | −288 |
