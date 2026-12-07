# Tester brief: in-play betting (Mon 7 – Tue 8 Dec)

For the founder to send to testers. Test money only (Solana devnet); nobody needs a wallet or crypto.

## Message to send (copy-paste)

> Can you help me test something for 10 minutes? It's a sports betting app on Solana, using test money only (no real money and no sign-up).
>
> 1. Open **https://accana.vercel.app** on your phone. You get 100 test mUSDC automatically.
> 2. Tap a live game with odds, or tap **NFL replay / NBA replay** under "Bet in play any time" to replay a recent game at 3–4× speed.
> 3. In **In play → To win**, tap a team's odds, then **Place bet** (it waits 5 seconds before it's accepted).
> 4. Keep watching: when someone scores, the market shows **Suspended**, then reopens with new odds. Bet again if you like.
> 5. Afterwards, check **My bets**. Winnings can be collected there when the game ends.
>
> Then tell me: what was confusing, what felt slow, and would you use this for real?

## When (CET)

| Time | What | In-play odds |
|---|---|---|
| Any time | NFL / NBA / NHL replays (button in the app) | Yes, from the first play |
| Mon 19:00 | NHL: Avalanche @ Islanders (betting opened) | Yes, suspend on every goal |
| Tue 01:00–02:00 | NBA: Heat @ Pacers, Hornets @ Raptors, Nets @ Bulls | Yes, automatic |
| Tue 02:15 | NFL Monday Night Football: Cowboys @ Seahawks | Yes, automatic, suspend on every score |
| Tue 21:00 | Champions League | Goal windows (football) |

Only one replay per sport runs at a time, and everyone shares it. If a replay is already running, the button says **NFL live** and joins it.

## What to look for
- First bet in under a minute from opening the link?
- Did "Suspended" appear quickly after a score you saw on TV/the replay?
- Did any bet get refused ("odds shortened" / "score during the bet delay")? That's the protection working; note whether the message made sense.
- Phone layout: anything cut off, hard to tap, or unclear?

## Evidence
- Every suspension, matched to the play and its Solana transaction: https://accana.vercel.app/proof (JSON at `/api/proof`).
- Team wallets are disclosed in `docs/evidence/weekend/ledger.json` (personas under `~/.config/matchday/keys/synth/`) and the smoke-test burners; count only testers' wallets as traction.
