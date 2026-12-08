<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="brand/logo/accana-lockup-dark.svg">
  <img src="brand/logo/accana-lockup-light.svg" alt="Accana" width="240">
</picture>

### Prediction markets for matchday. The house is open.

Back the next goal while you watch. Lock in Saturday's acca on Friday. Own a share of the house.<br>
Every market pauses on-chain on every score, and every pause is public.

<br>

[![Try it live](https://img.shields.io/badge/Try_it_live-accana.vercel.app-FF5A1F?style=for-the-badge&labelColor=0A0E13)](https://accana.vercel.app)
[![Suspension log](https://img.shields.io/badge/Suspension_log-every_pause,_on--chain-2BD687?style=for-the-badge&labelColor=0A0E13)](https://accana.vercel.app/proof)
[![Program on Solscan](https://img.shields.io/badge/Program-Solana_devnet-F3EFE6?style=for-the-badge&labelColor=0A0E13&logo=solana&logoColor=F3EFE6)](https://solscan.io/account/Arwp3QkifhH8XTBU4HdJ8rgQnSuytncbzZAL15RPRo1R?cluster=devnet)

</div>

<!-- ▼▼▼ VIDEO: delete this comment line, then drag accana-launch-readme.mp4 onto this spot in the GitHub editor. Keep one blank line above and below the link GitHub inserts. ▼▼▼ -->

<p align="center"><sub>🔊 The 79-second launch film. Sound on.</sub></p>

<div align="center">

| **648** | **0** | **3 s** | **62** |
|:---:|:---:|:---:|:---:|
| pm-AMM markets opened by the house | picks landed between a score and its pause | median from a score to the on-chain pause (replays) | wallets that backed a pick, an acca or the pool |

<sub>Devnet, test money. Counted from the chain on 7–8 Dec 2026: see [Evidence](#evidence).</sub>

<br>

[Try it](#try-it-in-60-seconds) · [What's new](#whats-new) · [How it works](#how-it-works) · [The hard part](#the-hard-part-pausing-a-market-that-has-no-pause) · [PREDICT pm-AMM](#predict-pm-amm-integration) · [Evidence](#evidence) · [Demo vs real](#whats-demo-and-whats-real)

<i>Solana Perps & Prediction Markets Hackathon · main track · PREDICT pm-AMM bounty</i>

</div>

---

## Why this exists

Football fans already make predictions every weekend: the next goal, and the acca they build on Friday night. Two things are missing on Solana for that fan.

- **In-play markets that are safe to offer.** A market that stays open while a goal goes in gets picked off by whoever sees the goal first. In-play needs a pause.
- **The product layer.** Prediction markets today are order books and tickers. A fan wants a match page, odds they can read, a slip that does the sums, and a result they can trust.

Accana is that layer, built on PREDICT's pm-AMM. The house is a community pool, not a company: anyone can deposit and own a share of it.

## Try it in 60 seconds

1. Open **[accana.vercel.app](https://accana.vercel.app)** on a phone or laptop and tap **Try it now**, or go straight to [/play](https://accana.vercel.app/play). A wallet with 100 test mUSDC is made for you and the house pays the network fees. *(Devnet demo: no sign-up, no seed phrase.)*
2. If nothing is live, a football replay starts on its own. You can also start an **NFL, NBA or NHL** replay from **In play, any time**. Replays run at 3–4× with the real play-by-play.
3. Tap a price, set a stake and back it. In-play picks are held for **5 seconds**, then checked against the score again.
4. Wait for a score. The market shows **SUSPENDED**: the house has withdrawn its liquidity on-chain. A fresh market opens a moment later at the new price.
5. Open the **[Suspension log](https://accana.vercel.app/proof)**. Every pause is listed with the play that caused it and its Solana transaction.

Also worth a tap:
- Add picks from 2–4 upcoming matches. Doubles, Trebles and full cover (Trixie, Yankee, Lucky 15…) appear with their returns.
- **Own the house** shows the community pool.
- **Odds / % / ¢** switches how prices are shown.

## What's new

| | |
|---|---|
| **A market that pauses on every score** | Football gets rolling 10-minute goal windows, each its own pm-AMM market. NFL, NBA and NHL get a live *To win* market that reprices as the game moves. On a score, the house withdraws 100% of its liquidity in one transaction, waits out a cool-down, then opens a fresh market at the new fair price. |
| **A 5-second in-play delay** | The relay holds every in-play pick for 5 s, then checks the score and the price again before it lands. A pick placed as a goal goes in is refused. |
| **Public proof of every pause** | [`/proof`](https://accana.vercel.app/proof) matches each suspension to the ESPN play that caused it and to the house's on-chain withdraw. |
| **Accas in advance, priced like a shop** | Markets open 48 h before kick-off. Acca odds are quoted by the house, co-signed and **locked on-chain** when you back it, and fully collateralised by the pool. The program blocks two legs from the same match. Multiples and full cover are built for you. |
| **The house is a community pool** | LPs deposit test USDC for shares. Once a day at 06:00 CET an epoch values the pool at a fair share price. Above a high-water mark, profit splits 80% to LPs, 10% to a first-loss reserve and 10% to the protocol. Losses hit the reserve first, and a drawdown circuit-breaker stops a bad day becoming a bad month. Deposits and withdrawals queue until results are in, so nobody can front-run a known result. |
| **Fair opening prices** | Openers come from Polymarket's live prices. A repricer pulls quiet markets back to fair. |
| **Feels like a sports app** | Match centre, 2D pitch with line-ups, shot map and stats, search that finds results from the first letter, all major football leagues plus NFL, NBA, NHL and college. Phone-first. |
| **Connect your assistant** | Read-only access for ChatGPT, Claude or any agent: an [`/agents.md`](https://accana.vercel.app/agents.md) guide, `/llms.txt`, JSON endpoints and an MCP connector. Ask "how's my acca doing?" without opening the app. |

## Why Solana

- **Pausing has to be instant and cheap.** A suspension is one transaction that confirms in about a second for a fraction of a cent, so the house can pause every market on every score.
- **Small markets have to be affordable.** Every goal window is its own market, about ten a match. That only works when opening one costs next to nothing.
- **Settlement has to be public.** The pool, the accas and every result live on-chain, so anyone can check the house without trusting it.

## How it works

```mermaid
flowchart LR
  subgraph Feeds
    ESPN[ESPN play-by-play<br/>read every 3 s]
    PM[Polymarket<br/>fair prices]
  end
  subgraph Vercel["Next.js on Vercel"]
    LOOP[Live loop<br/>cron, 3 s ticks]
    RELAY[Relay<br/>builds txs, 5 s delay,<br/>pays gas]
    QUOTE[Acca quoter]
    PROOF["Suspension log<br/>/proof"]
  end
  subgraph Solana["Solana devnet"]
    ACC[Accana program<br/>pool, accas, market authority]
    AMM[PREDICT pm-AMM<br/>every market]
  end
  FAN((Fan)) -->|signs| RELAY --> AMM
  FAN -->|acca with signed quote| ACC
  QUOTE --> FAN
  LP((LP)) -->|deposit for shares| ACC
  ESPN --> LOOP
  PM --> LOOP
  LOOP -->|open, seed, suspend, reprice, resolve| ACC
  ACC -->|CPI signed by PDA| AMM
  ESPN --> PROOF
  AMM --> PROOF
```

- **[Accana program](programs/accana/src/lib.rs)** (Anchor) holds the community pool, locked-odds accas, and a PDA that is the authority, LP and resolver of every Accana market on the pm-AMM.
- **[Live loop](web/src/lib/live/plan.ts#L99)** is a pure planner. It turns ESPN events and Polymarket prices into actions (open, seed, suspend, reprice, resolve, settle), and an executor sends them through the program. A Vercel cron runs it every minute in 3-second ticks.
- **[Relay](web/src/lib/server/relay.ts#L193)** builds every transaction server-side and binds it with an HMAC. The user's wallet only signs, and the house pays fees and rent. The relay also applies the in-play delay.
- **[Suspension log](web/src/lib/server/proof.ts#L214)** rebuilds the timeline from ESPN and the chain.

## The hard part: pausing a market that has no pause

<p align="center"><img src="docs/hero.gif" alt="A goal in an NHL replay: the market suspends on-chain, then a fresh market opens at the new price" width="720"><br><sub>A goal goes in, the house pulls its liquidity on Solana, and a new market opens at the new price. Recorded on devnet.</sub></p>

PREDICT's pm-AMM has no halt instruction, and a market must live at least 5 minutes. So:

- **Suspend = withdraw 100% of the house's liquidity.** At 99% the market can still be traded at a stale price. The program's authority PDA is the only LP, so one [whitelisted CPI](programs/accana/src/lib.rs#L43) empties the market in a single transaction ([`suspend`](web/src/lib/chain/house.ts#L56)).
- **Reopen = a fresh market**, seeded from the pool at the new fair price ([`reopen`](web/src/lib/chain/house.ts#L79)). Re-depositing into the same market straight after a full withdraw fails some of the time, so a goal opens the next 10-minute window instead.
- **The feed is the weak link, not the chain.** ESPN lags the stadium, so every in-play pick waits 5 s at the relay and is [refused if the score or price moved](web/src/lib/server/relay.ts#L206).

**Measured on devnet** (snapshot 7 Dec 2026, live at [`/proof`](https://accana.vercel.app/proof)):
- Across 168 in-play markets and 100 in-play picks, **0 picks landed between a score and its suspension**.
- The median from a play to the on-chain pause is **3 s on replays**: our loop plus Solana. On live games it is **44 s**, almost all of it ESPN's feed delay. A production feed (TxODDS or Sportradar) closes that gap.

## PREDICT pm-AMM integration

Every price in Accana is a PREDICT pm-AMM market (`GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y`), created, seeded, suspended, repriced and resolved by our program. It's the engine, not a side feature.

| What | Where |
|---|---|
| The program's PDA is authority, LP and resolver of every market, and forwards 9 whitelisted pm-AMM instructions | [`programs/accana/src/lib.rs#L43`](programs/accana/src/lib.rs#L43), [`market_cpi`](programs/accana/src/lib.rs#L372) |
| Accas read each leg straight from the pm-AMM market account (owner, discriminator and size checked) and settle from its resolution | [`read_pm_market`](programs/accana/src/lib.rs#L89), [`place_acca`](programs/accana/src/lib.rs#L538), [`settle_acca`](programs/accana/src/lib.rs#L630) |
| Create, seed, suspend, reopen, reprice, resolve and wind down | [`web/src/lib/chain/house.ts`](web/src/lib/chain/house.ts) |
| pm-AMM instruction builders (swap, deposit, withdraw, resolve, claim) | [`web/src/lib/chain/pmamm.ts`](web/src/lib/chain/pmamm.ts) |
| Live *To win* segments for US sports, priced from Polymarket in-play, ESPN win probability or a score/clock model | [`web/src/lib/live/inplay.ts#L140`](web/src/lib/live/inplay.ts#L140) |
| The house withdraws a segment's liquidity the moment it expires | [`web/src/lib/live/inplay.ts#L160`](web/src/lib/live/inplay.ts#L160) |

Fans' picks are pm-AMM swaps, and winnings are claimed from the pm-AMM. Accas and the pool sit on top, in our program.

## Evidence

- **Usage on devnet** (counted from the chain, 8 Dec): the house opened **648 pm-AMM markets**, and **62 wallets** made **158 picks, 47 accas and 7 pool deposits** (1,308 test mUSDC staked). We hold the keys to 10 of those wallets. The other 52 are testers and visitors, plus the throwaway wallets our own browser tests create ([traction.md](docs/evidence/traction.md), [script](ops/traction.py)).
- **30 of 30** weekend picks from separate devnet wallets, placed through the production relay, checked against ESPN's final scores and the on-chain result ([verify.md](docs/evidence/weekend/verify.md), [ledger](docs/evidence/weekend/ledger.json)). Singles, accas and a Yankee.
- **The NFL pick in the video:** Cardinals to win at **6.11**, backed 20–28 down in the third quarter. They won 39–38 ([tx](https://solscan.io/tx/5pbr7b6mjKsXwnE9dxEA32v2JZiPDhnmBPQbsyTFWpD5LUytnQU27b9BStbcA4rxqJ4DaRgLfa1nstnMkfAvXvTE?cluster=devnet)). One of our own test picks.
- **End-to-end test** on a devnet-forked validator running the real pm-AMM bytecode ([log](docs/evidence/e2e-local-fork.log)), plus 70+ TypeScript and 12 Rust unit tests.
- **Browser smoke tests** at phone and desktop widths ([`web/scripts`](web/scripts)) and design reviews with before/after shots ([docs/evidence](docs/evidence)).
- **Demo recording:** [the in-play journey, 57 s](docs/evidence/video/inplay-demo.mp4).

## Built with

| Layer | Tech |
|---|---|
| On-chain | Anchor (Rust), PREDICT pm-AMM, SPL Token (devnet mUSDC) |
| App and API | Next.js 16, React 19, Tailwind, `@solana/web3.js`, `@pm-amm/sdk` |
| Live loop | Vercel cron + functions (fra1) |
| Data | ESPN public scoreboard and play-by-play, Polymarket prices |
| RPC | OrbitFlare and Helius (devnet) |

## Run it locally

```bash
cd web && pnpm install
npx vitest run                                  # TypeScript unit tests
(cd ../programs/accana && cargo test --lib)     # Rust unit tests
pnpm dev                                        # needs devnet keys, see below
```

The server needs an RPC URL and three devnet keypairs (operator, sponsor, quoter). It reads them from `RPC_URL`, `OPERATOR_KEY`, `SPONSOR_KEY` and `QUOTER_KEY`, or from `~/.config/matchday/` in local dev ([env.ts](web/src/lib/server/env.ts)). It refuses a mainnet RPC. More in [web/README.md](web/README.md).

End to end against the real pm-AMM on a forked validator: `ops/local-validator.sh`, then `cd web && npx tsx scripts/e2e.ts`.

## Built during the hackathon

- **Everything in this repo was built during the event** (the window opened 1 Dec 2026; first commit 2 Dec). The research and technical spikes from 2–3 Dec are kept in [`docs/validation`](docs/validation) and [`reference/`](reference). The [docs index](docs/README.md) separates the plan from what got built.
- **Not ours:** the PREDICT pm-AMM program and SDK, the ESPN and Polymarket data, and open-source libraries (Anchor, Next.js, Solana web3.js).
- **Built solo.** One founder owned product and testing, with Claude Code as the coding agent.

## What's demo and what's real

- **Devnet and test money.** Balances are devnet mUSDC. The auto-created wallet with gas paid by the house is a demo convenience.
- **Replays are recorded games**, re-run at 3–4× through the same live loop and real on-chain markets.
- **Some picks are ours.** The weekend picks and the Cardinals pick came from wallets we control, to exercise the product. They are not users.
- **The score feed is ESPN's free public feed**, which lags the stadium by 40–100 s. The 5 s delay and suspension bound the risk at feed speed. A production launch needs an official low-latency feed.
- **The house keys are hot.** The operator and quoter keys sign on the server. The program's upgrade key is not on the server.

## What's next

[[TODO: founder to confirm the order]]
- **TxODDS-gated settlement.** Only a TxODDS full-time score proof can resolve a market (the CPI path was validated on 2 Dec).
- **Cash out** (about 90% of stake straight after backing) and **void legs** for postponed matches. Both are built on a side branch, not yet in this build.
- **Real liquidity.** Route standard picks to Polymarket depth through Jupiter, and keep accas and in-play with the house.
- **An official low-latency feed**, then a mainnet launch with the community pool.

## Team

**Kieran Goodacre**, founder. Former Head of Product, Growth & Monetisation at DAZN. Led the launch of DAZN pay-per-view (Canelo vs GGG III sold 1.06 million worldwide) and took NFL Game Pass onto DAZN.

## Thanks

[PREDICT](https://pm-amm-devnet.vercel.app) for the pm-AMM and devnet faucet · [OrbitFlare](https://orbitflare.com) and [Helius](https://helius.dev) for devnet RPC · ESPN and Polymarket for public data.

## Licence

[[TODO: MIT or all rights reserved]]

<sub>Unofficial demo on Solana devnet, with test money only. Not affiliated with or endorsed by the Premier League, UEFA, the NFL, the NBA, the NHL or any club. Logos are trademarks of their owners.</sub>
