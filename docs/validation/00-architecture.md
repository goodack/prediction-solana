# Matchday: validated architecture (2026-12-02)

Source reports: 01-pmamm, 02-txodds-oracle, 03-sports-feeds, 04-odds-liquidity, 05-onchain-acca-plumbing.

## Component verdicts
| Component | Use | Verdict | Key constraint |
|---|---|---|---|
| PREDICT pm-AMM | Markets + trading | 🟢 | No native pause; min duration 300s; ~0.03 SOL rent/market; groups forced to 33/33/33 → use 3 binaries |
| Our program as market authority (PDA via CPI) | Own/LP/resolve all markets, earn 1% creator fee | 🟢 | 3 SDK builders break for PDA signer → hand-build those ixs |
| Suspension | In-play goal handling | 🟠 | Withdraw 100% liquidity = trades stop; resume resets price → open a fresh market instead. Never 99%. |
| Reprice bot | Keep prices at fair | 🟢 | Closed-form, within 0.2 bps in one tx, 1.6–2.7s |
| Acca program (acca_vault) | House-backed accas, locked odds | 🟢 deployed devnet `Hkbng3DpNq2rMUpK8ep4SBLVZv6PQuxr1Uyj9vL7qTPU` | E2E pass: win/lose/7 guards |
| ESPN unofficial API | Live scores/events/fixtures | 🟢 demo / 🔴 commercial | 40–100s behind live; non-commercial ToS |
| Polymarket (Gamma/CLOB WS) | Fair odds + goal detection by price jump | 🟢 (from server) | Blocked on Andorra Telecom filter; call server-side |
| Kalshi / Smarkets | Backup odds | 🟢 | |
| Jupiter Prediction API | Real-money leg (Polymarket liquidity) | 🟢 / 🟠 | ~5% fee, $5 min, integrator fee = 0 |
| TxODDS (TxLINE) | Verifiable settlement upgrade | 🟠 | 120s devnet delay, FT +7–12 min; blocked by ISP filter; ToS restrictive; CPI proven locally only |
| Blinks | Sharing | 🔴 | Use normal links + OG cards |
| Burner wallets | Zero-friction onboarding | 🟠 | Burners have no SOL → backend fee-payer |
| RPC | | 🟠 | Public devnet 429s → Helius/OrbitFlare key |

## Architecture
```
 Browser (Next.js on Vercel)
  ├─ Matchday screen: fixtures, live score, fair odds vs our prices, my bets
  ├─ Bet slip: single / acca builder → signed quote → place
  └─ Burner wallet (localStorage) ─ tx signed by user, fee paid by backend
            │ HTTPS (our domain only; avoids ISP filter on 3rd-party hosts)
 Worker (always-on Node, outside Andorra: Railway/Fly/Render)
  ├─ Feed ingestor: ESPN poll 2–5s → normalised events (kickoff/goal/card/HT/FT/TD)
  ├─ Price oracle: Polymarket WS (+Kalshi/Smarkets) → de-vig → fair probs; price-jump = early goal signal
  ├─ Market manager: per fixture create 1X2 as 3 binaries + O/U 2.5 (pre-match);
  │     in-play rolling 5–10 min windows ("goal in next window?")
  ├─ Suspender: on goal signal → withdraw 100% LP → open next window at new fair price
  ├─ Reprice bot: keep pre-match markets at fair
  ├─ Acca quoter: price = Π fair_p × (1−margin), exposure check, ed25519-signed quote
  ├─ Resolver: settle via PDA from ESPN FT (TxODDS proof as "verified" upgrade)
  └─ Fee payer + faucet relay for burners
            │
 Solana devnet
  ├─ matchday program (extend acca_vault): PDA = market authority + LP + resolver; accas
  ├─ PREDICT pm-AMM GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y
  └─ mUSDC 3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ
 Optional real-money leg: Jupiter Prediction API (real Polymarket EPL/NFL markets, user's own mainnet wallet)
```

## MVP scope (must ship by Tue 8 Dec 22:00 CET)
1. Matchday screen with live ESPN scores + fair odds + our market prices.
2. Pre-match 1X2 (3 binaries) + Over 2.5 for each EPL fixture this weekend.
3. In-play rolling "goal in next window" markets with auto + manual suspend.
4. Acca builder → locked odds → on-chain place → auto-settle.
5. Burner wallets + backend fee payer + share link with OG card.
6. Replay mode (recorded live match playback) + auto market creation through 15 Dec.
Stretch: NBA; Jupiter real-money tab; free-bet/boost promo credits; TxODDS verified settlement; Phoenix perps leg.

## Day plan (CET)
- Wed 2: architecture locked; latency race (ESPN vs Polymarket) on tonight's EPL/La Liga.
- Thu 3: scaffold app + worker; extend program (PDA market authority, suspend/withdraw); market manager.
- Fri 4: matchday screen, bet slip, acca builder, burner wallets + fee payer; deploy. Event recorder on. Test NFL TNF (Fri 02:15) + from an Andorra Telecom phone.
- Sat 5: live EPL session with friends; record everything for replay.
- Sun 6: EPL + NFL session; build replay mode from Saturday's recording; fixes.
- Mon 7: polish, auto-scheduling for judging week (UCL/EPL/La Liga/NFL), pitch + technical videos.
- Tue 8: submit before 22:00 CET (main track + PREDICT bounty); UCL kicks off 18:45/21:00 = live during judging from minute one.

## Additions (agreed 2026-12-02 evening)
**Judging window = Tue 8 Dec 22:00 CET → Tue 15 Dec.** Judges review async, at unknown times.

1. **Replay mode (must-have).** Record Saturday's live event stream (ESPN events + Polymarket prices + our market txs) and replay a match as if live, with markets, goals, suspension and accas, clearly labelled "Replay". Guarantees a live-feeling demo whenever a judge opens the app, and is the source for the Mon/Tue videos. NFL fallback: SportsDataIO Replay.
2. **Self-running through 15 Dec.** Worker auto-creates markets for every upcoming fixture in scope, settles them and stays up until at least 15 Dec (always-on host, not the laptop).
3. **Leagues in scope:** Premier League, **Champions League** (Tue 8 + Wed 9 Dec, 18:45 & 21:00 CET, 18 games), **La Liga**, NFL. NBA = stretch (nightly ~01:00–05:00 CET; the pm-AMM paper's example sport).
4. **SOL budget:** ~40 football/NFL fixtures in judging week × (pre-match + rolling in-play) ≈ 10–15 devnet SOL. Keep faucet runs every 8h; ask organisers/PREDICT for a top-up.
5. **README / submission:** list "live now during judging" fixture times so judges can drop in during real games; otherwise "hit Replay".

Key judging-window fixtures (CET): UCL Tue 8 & Wed 9 (18:45, 21:00); NFL Fri 11 02:15; EPL Sat 12 (16:00, 18:30) + Sun 13 (15:00–20:00); NFL Sun 13 (19:00–02:20); EPL Mon 14 21:00.

**Data sources confirmed on Polymarket's keyless sports WebSocket** (`wss://sports-api.polymarket.com/ws`, push, score/period/status only): `epl`, `lal`, `ucl`, `nfl`, `nba` all present in the /sports list; EPL + La Liga seen live on 2 Dec. Plan: ESPN (rich events) + Polymarket sports WS (push score) + Polymarket price jumps (earliest goal signal). Optional: Sportradar free trial (official data, evaluation-only).

## TxODDS update (2026-12-02 late)
- Real proof verified on UNPATCHED devnet program, direct + via our PDA CPI (test program `Wgp3fuJDAUTCzjMBhnLTspJFAqqasZmD18noN7QstYM`): Man City 2–0 Leeds → home win `true`.
- Free devnet bundle covers **EPL (50) + NFL (58)** in 5–15 Dec; **UCL + La Liga NOT covered** → settle those via our resolver key from ESPN/Polymarket.
- Proof available ~5m19s after FT. No per-booking proof limit. CPI tx = 1,519 bytes → must use v1 tx format via `@solana/kit`.
- **Security:** resolver must require `period == 100` (full time); TxODDS also serves valid mid-match proofs.
- Still need TxODDS written OK to display data publicly.
- Settlement policy: EPL/NFL = "✅ TxODDS-verified" badge; UCL/La Liga = house resolver.

## Known risks
- Goal-detection lag (Polymarket ~<60s, ESPN 40–100s) → snipers in the gap. Demo: house LP on test money + manual suspend button. Pitch: production needs official low-latency data.
- SOL budget: ~0.03 SOL/market; weekend needs ~5–10 SOL → more faucet runs (2 per 8h) / ask organisers.
- ISP filter on testers' phones (Andorra Telecom). Test demo URL from an AT phone Friday.
