# Tester brief: in-play markets (Mon 7 – Tue 8 Dec)

For the founder to send to testers. Test money only (Solana devnet); nobody needs a wallet or crypto.

## Message to send (copy-paste)

> Can you help me test something for 10 minutes? It's a sports prediction market on Solana, using test money only (no real money and no sign-up).
>
> 1. Open **https://accana.vercel.app** on your phone. You get 100 test mUSDC automatically.
> 2. If nothing is live, the app drops you into a replay of a recent match at 3× speed. You can also pick **Football / NFL / NBA / NHL** under "In play, any time".
> 3. Under **In play**, tap a price (goal in the next 10 minutes, or a team to win), then **Back it** (it waits 5 seconds before it's accepted).
> 4. Keep watching: when someone scores, the market shows **Suspended**, then reopens with new odds. Back it again if you like.
> 5. Afterwards, check **My picks**. Winnings can be collected there when the game ends.
>
> Then tell me: what was confusing, what felt slow, and would you use this for real?

## When (CET)

| Time | What | In-play odds |
|---|---|---|
| Any time | Football / NFL / NBA / NHL replays (automatic when nothing is live, or the buttons in the app) | Yes, from the first minute |
| Mon 19:00 | NHL: Avalanche @ Islanders (markets opened) | Yes, suspend on every goal |
| Tue 01:00–02:00 | NBA: Heat @ Pacers, Hornets @ Raptors, Nets @ Bulls | Yes, automatic |
| Tue 02:15 | NFL Monday Night Football: Cowboys @ Seahawks | Yes, automatic, suspend on every score |
| Tue 21:00 | Champions League | Goal windows (football) |

**If nothing is live when a tester opens the link, the app starts (or joins) a Premier League replay and takes them straight to it** ("Nothing's live right now"), with goal windows from the first minute. Only one replay per sport runs at a time, and everyone shares it. If a replay is already running, its button shows ● (e.g. **● NFL**) and joins it.

## What to look for
- First pick in under a minute from opening the link?
- Did "Suspended" appear quickly after a score you saw on TV/the replay?
- Did any pick get refused ("price moved against you" / "scored during the in-play delay")? That's the protection working; note whether the message made sense.
- Phone layout: anything cut off, hard to tap, or unclear?

## Evidence
- Every suspension, matched to the play and its Solana transaction: https://accana.vercel.app/proof (JSON at `/api/proof`).
- Team wallets are disclosed in `docs/evidence/weekend/ledger.json` (personas under `~/.config/matchday/keys/synth/`) and the smoke-test burners; count only testers' wallets as traction.
