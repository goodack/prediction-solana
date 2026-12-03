# Synthesis: 7 research agents, 2026-12-02

Detailed reports: 01–07 in this folder. This is the decision doc.

## Brief corrections
- "World" judge = **world.xyz** (Solana PM inside Phantom, no public API), NOT World App/World ID.
- Official page: 1,219 registered, 39 submitted (as of research). Submit needs ≥1 of repo / live demo / video. No named individual judges.
- Phoenix: 100+ perps, Rise SDK, builder fees (Flight). Terms exclude US/CA/UK → UK-based demo should use a mainnet fork or non-UK signer.
- PREDICT pm-AMM: program `GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y` (devnet+mainnet), repo sparkfun-labs/pm-amm, `@pm-amm/sdk`, devnet mUSDC faucet. Admin-key resolution, no oracle. Bounty ranks on-chain traction highest; no winner if nothing clears bar.
- Solana Foundation 9 Nov startup wishlist explicitly asks for a **"game-day mode"**: one live screen of a fan's positions across games.
- DAZN has exclusive PM deal with ADI Predictstreet (Jul 2026). Check personal non-compete.

## Seed ideas verdict
| Idea | Verdict | Why |
|---|---|---|
| Unified API across PMs | ❌ as generic infra | Dome→Polymarket, Oddpool→Kalshi, pmxt free OSS (15 venues), Jupiter already routes Polymarket+Kalshi on Solana. Only 2–8% of markets have a true cross-venue twin. |
| Bridge markets into Solana | ❌ as literal bridge | DFlow-Kalshi tokens dormant ($56 TVL 1 Dec), Jupiter positions are non-transferable PDAs, Polymarket bridge pending natively. |
| ✅ Reframed | Use Jupiter's Prediction API as the "bridge" + build the product layer on top | |

## Crowded (avoid)
5–15 min SOL/BTC up/down (15+ entries), generic YES/NO apps, AI trading agents, pm-AMM "risk terminals", perp-hedge terminals, resolution layers, World ID bolt-ons. ~45–50 public competitor repos, almost all devnet mocks with no real liquidity.

## Convergence: 5 of 7 agents independently landed here
**Sports matchday product layer.** Kalshi/Polymarket copied parlays, cash-out, live, social, but Solana has none of the sportsbook product layer, and no competitor is doing live sports on the pm-AMM (the Paradigm paper's own motivating example is a live basketball score).

## Recommended build: "Matchday" (working name)
A live game-day second screen for football/NFL fans on Solana.

**Must-have (core demo)**
1. **Game-day cockpit**: live scores + the fan's positions across games + P&L + cash-out, over *real* Polymarket/Kalshi sports markets via Jupiter Prediction API (mainnet, real liquidity). Answers the SF wishlist directly.
2. **In-play micro-markets** ("next goal", "goal before HT", "next TD") created on PREDICT pm-AMM, opening odds seeded from TxODDS, settled against TxODDS on-chain score proofs (our program owns resolution, refund fallback). Wins the PREDICT bounty.
3. **Shareable slip / watch-party link** (Blink or deep link) so friends join the same match room. This is the growth loop.

**Stretch (DAZN edge)**
4. Bet builder: combine in-play legs into a parlay token with a "be the house" LP vault.
5. Promo engine: free bet / boost / acca-insurance credits funded by a sponsored liquidity vault ("marketing budget → predictable CPA").
6. Embeddable widget for publishers/creators with fee share; optional Phoenix perp "trade the story" leg via builder codes.

**Why it should win**
- Real product, named user (football fan on matchday), real mainnet liquidity (Jupiter) + real on-chain usage (pm-AMM) where competitors are devnet mocks.
- Why Solana: sub-second, sub-cent micro-markets during play, on-chain score proofs, Blinks distribution, PREDICT/Phoenix/Jupiter composed.
- Founder-market fit: ex-DAZN monetisation/growth + betting is a story no other team has.

**Traction window**: Premier League Sat 5 Dec, NFL Sun 6 / Mon 7 Dec. Run live sessions with real friends, screenshot on-chain activity for the submission.

## 6-day plan
- Wed 2: lock scope; verify Jupiter Prediction API sports coverage + auth; TxODDS devnet feed + proof verify; pm-AMM SDK hello-world.
- Thu 3: Anchor wrapper program (create micro-market on pm-AMM, settle from TxODDS proof, refund path). Cockpit UI skeleton.
- Fri 4: Wire cockpit to Jupiter positions/cash-out; in-play market UI; share link/Blink.
- Sat 5: **Live PL test with real users**. Fix bugs between matches.
- Sun 6: NFL live session; capture metrics; start stretch (parlay or promo) only if core is solid.
- Mon 7: Polish, pitch video + technical video, README with program IDs + tx links.
- Tue 8: Submit before 4pm ET (9pm UK). Also submit pm-AMM bounty.

## Open risks to verify Day 1
- Jupiter Prediction API: integrator fees undocumented; geo-blocks US/KR; check UK access.
- TxODDS: devnet fixtures for this weekend? CPI into proof-verify undocumented (fallback: off-chain verify + on-chain attestation).
- Real-money in-play sports markets = gambling-regulation risk → demo with devnet mUSDC for micro-markets; Jupiter leg is user's own mainnet wallet.
- Phoenix excludes UK → keep perps leg as stretch.
