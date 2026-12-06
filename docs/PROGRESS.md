# Build progress

> **Founder attention needed (non-blocking):**
> 00. **URGENT: devnet SOL** to `NTvfYauFNC5eprcTT2jQbKoeFctqk6Hofs1Ewm9KqSR` (faucet.solana.com): now deployer ~3.2, authority PDA 2.9, operator 1.5, sponsor 1.5 (~9 SOL total). The operator ran dry at ~16:40 (suspensions stopped for ~minutes); see log. Market rent for goal windows + automatic leagues needs ~2–3 SOL/day.
> 0. **Phantom developer app ID** (Phantom Portal → new app, add `accana.vercel.app` and `localhost:3100` as domains) unblocks in-app wallet creation with Google/Apple. Until then, connect + "create one in Solflare" work.
> 1. ~~Devnet SOL~~ topped up by the founder (deployer 10.5 SOL, 4 Dec pm).
> 2. **Vercel ↔ GitHub:** the project deploys from the CLI. Connecting the repo for auto-deploys needs the Vercel GitHub app installed on `goodack/prediction-solana` (browser click). Optional.

_Updated by the build loop every iteration. Newest entries at the top of each section._

**Live app:** https://accana.vercel.app (Vercel Pro `kg-d9fb/accana`, cron every minute runs the live loop)
**Program (devnet):** `Arwp3QkifhH8XTBU4HdJ8rgQnSuytncbzZAL15RPRo1R` (new; `acca_vault` untouched)

## Status
| Tier | Target | Status |
|---|---|---|
| 1: Core | Fri 4 Dec night | **done** (+ cash out, full cover, all leagues automatic, postponement rules, review fixes) |
| 1.5: Accounts | Sun 6 midday | **done, escalated** (founder to try sign-up); in-app wallet create waits for the Phantom app ID |
| 2: Proof | Sun 6 night | **done** (router, tags, paper hedger, suspension P&L, TxODDS badge) → escalated; next: Tier 3 |
| 3: Reach | Mon 7 night | auto-scheduling ✅, Blinks ✅, ops runbook ✅, polish + README + video script ✅; **blocked on the founder**: real Jupiter order (OK + funded wallet), landing page, Phantom app ID; loop now monitors matches + runs verifications |

## Task queue (in order; the loop takes the first unblocked item)
**Tier 1.5: Accounts** (PLAN §A13)
- [x] Signer abstraction: one interface for the browser (guest) wallet, Wallet Standard wallets and the Phantom Connect embedded wallet; relay unchanged (server-built txs, sponsor pays gas, wallet only signs)
- [x] Wallet connect: Solflare first, then Phantom, Backpack (Wallet Standard); devnet note in the UI; phones get "Open in Solflare / Phantom"
- [ ] Wallet create: Phantom Connect embedded wallet (Google / Apple) — **blocked on founder action C2 #7 (Phantom app ID)**; until then ship connect + "Create one in Solflare" (Quick Login) link
- [x] Program: `register_profile` (handle 3–20 chars, unique via `["handle", lowercase]`, 18+ flag, terms version; sponsor pays rent) + `update_handle`; Rust tests + e2e guards
- [x] Registration screen (handle, 18+, terms) after connect/create; handle in the header + wallet menu (leaderboards come with Blinks/share cards)
- [x] Guest → account: link the guest wallet (My bets shows both), move test mUSDC across; "Sign up to save your bets" prompt after a guest's first bet
- [x] QA at 390 + 1440 (connect, register, bet, guest linking) → escalate Tier 1.5 (founder: try sign-up; wallet create still waits for the Phantom app ID)

**Tier 2: Proof**
- [x] Program: allow single-leg tickets (Polymarket-priced singles at locked odds; cash out + void unchanged)
- [x] Liquidity router: server + bet slip (each single priced for its stake; Polymarket-routed singles booked as locked-odds tickets)
- [x] Source tags on the slip (with Polymarket depth $ and the other source's price), My bets ("Single · Polymarket depth") and match-centre market headers ("Best of both" / "Accana")
- [x] Paper hedger: exposure per outcome from open tickets, lay-offs priced on the live Polymarket book; "Lay-off desk (paper)" on Own the house; `/api/hedge`
- [x] Pool P&L with suspension off vs on: [suspension-pnl.md](evidence/suspension-pnl.md) over real goals (`scripts/suspension-report.ts`)
- [x] TxODDS-verified settlement badge: `scripts/txodds-verify.ts` proves full-time results on devnet (TxODDS score proof, `game_finalised`) and records them as on-chain memos; "Verified by TxODDS" on the match centre

**Tier 3: Reach**
- [x] Acca Blinks / share cards: `/b/<ticket>` share page + OG card, Solana Action `/api/actions/acca/<ticket>` (+ `/actions.json`), Share button in My bets, "Back this acca too" loads the picks
- [ ] One real Jupiter order (needs founder OK + funded wallet)
- [ ] Link the founder's landing page
- [x] Ops: [RUNBOOK.md](RUNBOOK.md) (wallets, alerts, kill switch, key rotation, deploys, daily checks, incident table), `scripts/balances.ts` health check, hard 56 s deadline so cron runs never overlap. Left (founder accounts): split RPC key (2nd Helius key), shared lock (Vercel KV). Not doing: closing settled accas (keeps bet history)
- [x] Polish (QA items) + [README](../README.md) for judges + [video script](VIDEO-SCRIPT.md)

**Weekend (running)**
- [x] Sat in-play run scheduled from 13:15 (`.context/runs/inplay-2026-12-05.log`)
- [ ] `weekend.ts verify` Sat night + Sun night → `docs/evidence/weekend/verify.md`

## Log
### Sun 6 Dec ~22:00 CET: Sunday's results + full re-test
- **Weekend verify (Sat + Sun): 120 passed, 1 flagged, 0 pending of 121 bets.** The flagged one ("No goal 58–68'", won) was paid: on-chain its shares were claimed (buy + claim txs, balance 0); the verifier read the wallet before the RPC caught up. Script now re-reads until the claim shows. [verify.md](evidence/weekend/verify.md)
- **TxODDS:** Sunday's three EPL results proven (Everton–Fulham draw, Newcastle 1–2 Sunderland... see [txodds-verified.md](evidence/txodds-verified.md)): 9 of 10 weekend EPL results proven on devnet (Man United v Coventry isn't in TxODDS's schedule).
- **Full re-test** on the branch: 70 vitest + 15 Rust, tsc/eslint/next build clean; production smoke: wallet connect → register → bet ✅, router UI (desktop + phone) ✅, accounts on phone ✅, guest linking ✅ (test fixed: routed singles are tickets, not AMM positions), Blink ✅ (refuses a settled bet with 409; backing verified earlier today on an open one). Program e2e last passed after the last program change (single-leg tickets).
- **Not on `main`:** the branch is 26+ commits ahead (merge needs the founder's OK).

### Sun 6 Dec ~11:50 CET: Saturday's results
- **Weekend verify (Saturday): 83 passed, 0 failed, 9 pending** (Sunday's games) of 92 bets: every result recomputed from ESPN, matched with on-chain resolution, winnings collected; all cash outs (AMM sale and house buy-back, before kick-off and in play) paid what the app showed. One first-run "failure" was our own rate limit stopping the verifier collecting winnings too fast (script now backs off and retries). [verify.md](evidence/weekend/verify.md)
- **TxODDS: 6 of 7 Saturday EPL results proven on devnet** (Chelsea–Liverpool, Bournemouth–Hull, Aston Villa–Palace, Leeds–Ipswich, Forest–Brighton, Brentford–Man City); Man United v Coventry isn't in TxODDS's schedule. [txodds-verified.md](evidence/txodds-verified.md)
- **In-play run:** 62 bets/cash outs on goal windows across the evening (2 refused by the relay as intended: market suspended / goal during the delay).
- **Epoch** didn't run this morning, by design: one open acca has a leg decided on Saturday and another playing today (cross-day acca), so LP deposits/withdrawals wait for tomorrow's 06:00 epoch.
- SOL: operator 1.18, authority 1.86 (auto-open for other leagues paused below 2; EPL goal windows unaffected), sponsor 1.40, deployer 3.25. **Founder top-up still needed.**
- Sunday's in-play run scheduled 14:50–19:30; verify + TxODDS at 19:45.

### Sat 5 Dec ~18:10 CET: polish (open QA items)
- **Search:** result groups ordered by their best match (a market word or league beats a team that merely contains the letters); a strong league match also lists that league's fixtures. Checked: "nba" → NBA league then NBA games; "over" → Over / under first; "arsnal" → Spurs v Arsenal.
- **Tap targets:** remove-pick × 28 → 44 px on phone; phone slip Close 36 → 44 px; league search rows ≥ 44 px.
- **Disabled "Place bet"** is neutral (Faint/Muted) instead of a faded Flare (looked brown).
- **Default match centre** prefers EPL/UCL (live, then upcoming) over whichever game kicks off first.

### Sat 5 Dec ~18:00 CET: ops hardening
- [RUNBOOK.md](RUNBOOK.md): wallets/keys and what each pays for, alert thresholds, top-up commands, kill switch, key rotation (admin `set_config`; the admin key isn't on Vercel), deploy sequence (extend → deploy → IDL → migrate), daily checks, and an incident table from today's two SOL incidents.
- `scripts/balances.ts`: one-shot health check of every spending wallet (ok/LOW with the consequence).
- Live loop: hard deadline: no transaction starts after 56 s of a run and the loop budget is 50 s, so two cron runs (every 60 s) can't overlap (replaces the need for a shared lock for now).

### Sat 5 Dec ~18:15 CET: share links + Blinks (Tier 3)
- **Share page** `/b/<ticket>` (any single or acca): picks with crests, locked odds, returns/result, the bettor's handle; **OG card** (1200×630) so links unfurl on X/WhatsApp; **"Back this acca too"** puts the same picks on the slip at today's locked price; Share button on every ticket in My bets (phone share sheet / copy link).
- **Solana Action (Blink)** `/api/actions/acca/<ticket>` (CORS + `X-Action-Version 2.4`, devnet chain id) with "Back it: 5 / 10 / custom"; POST prices the picks now (acca quoter, or the router for a single), returns a transaction pre-signed by the house (fee payer + quoter) for the wallet to sign and send; `/actions.json` maps `/b/*` so share links unfurl as Blinks. Refused cleanly once a match has started or the wallet has no test mUSDC.
- **Smoke test** `scripts/smoke-blink.ts` (production): a second wallet backed `ArMy6Hbo…` (Everton + Newcastle + Arsenal, placed at 4.63) at **7.69 locked**, signed and sent by the wallet, confirmed on devnet. [card](evidence/share-card-og.png), [share page](evidence/share-page-phone.png), [backed slip](evidence/share-backed-slip-phone.png)

### Sat 5 Dec ~17:50 CET: TxODDS-verified results → Tier 2 done
- **Chelsea 3–0 Liverpool proven on Solana devnet with a TxODDS score proof** (txoracle `validate_stat_v4` against the on-chain daily Merkle root, full-time `game_finalised` record seq 1029): home win **true**, draw false, away false: matches our on-chain settlement.
- `scripts/txodds-verify.ts`: our finished EPL fixtures → TxODDS schedule (team names + kick-off) → full-time record → proof run (TxODDS's tx-on-chain devnet client, kept outside the repo in TXODDS_DIR) → **memo on-chain** from our TxODDS wallet `JCTT…` (`accana-txodds|fixture|txodds id|seq|H/D/A|proof tx`), idempotent. Evidence table: [txodds-verified.md](evidence/txodds-verified.md).
- App reads the memos (chain = database, 60 s stale-while-revalidate) → **"Verified by TxODDS"** (Proof green, links the proof tx) on the match centre's Match result. [screen](evidence/desktop-txodds-badge.png)
- Scheduled: weekend verify + TxODDS verify after Saturday's last match (23:15) and Sunday's (19:45).
- **Tier 2 complete → escalated.**

### Sat 5 Dec ~17:35 CET: suspension on vs off, measured over real goals
- `pricing/sniping.ts` (3 tests): each goal window as a pm-AMM market seeded 100 at its fair price; as its only liquidity the pool holds more YES than NO, so a goal is a windfall unless someone who already knows buys YES first (informed trader buys to 0.97 on the curve, 2% fee).
- **Report** [suspension-pnl.md](evidence/suspension-pnl.md) over the last 5 days' finished EPL/UCL matches (11 matches, 25 goals, 110 windows): goal windows **off −2,205 vs on +5,445**; whole in-play book **off −6,745 vs on +904**: a **7,650 mUSDC swing**. Remaining risk stated plainly: a trader faster than our feed (ESPN lags 40–100 s) can still snipe in the gap (the pool can't lose more than the 100 seed per window against what it put in); production fix = official low-latency feed / Polymarket price-jump trigger.

### Sat 5 Dec ~17:40 CET: source tags on the match centre
- Market headers (Match result / Total goals / Moneyline / Totals) carry a tag while open: **"Best of both"** when Polymarket lists the game (your stake gets the better of our market and Polymarket's book), else **"Accana"**. `/api/state` marks Polymarket-listed fixtures from a background-refreshed cache (never waits on Polymarket); 20+ fixtures flagged within a minute of a cold start. Footer copy updated. [desktop](evidence/desktop-match-tags.png)

### Sat 5 Dec ~17:35 CET: paper hedger ("Lay-off desk")
- `pricing/hedge.ts` (3 tests): each open ticket's undecided leg carries exposure = payout × chance the ticket's other undecided legs win; summed per outcome; above **50 mUSDC** the hedger lays off the excess as Polymarket shares on that outcome (pay 1 each if it happens). `costForShares` walks the live book for the share target (1 test).
- `server/hedge.ts` + `/api/hedge` (30 s cache): leg chances from the same pricing as cash out (min of AMM/opening price pre-match; model ∧ Polymarket live in play); void legs count as won.
- **Own the house → "Lay-off desk · Paper mode"**: open tickets, what the pool owes if they win, laid off on Polymarket, and the top outcomes with the order the hedger would place. Live now: 27 tickets, pool owes 347; **Brighton win 212 → lay off 162 shares @ 0.43 = 69.75 on Polymarket**; the rest within limit. [phone](evidence/phone-house-layoff.png)

### Sat 5 Dec ~17:40 CET: router in the bet slip + source tags
- The slip prices every pre-match single **for its stake** through the router (debounced, refreshed every 20 s) and shows the routed odds + returns and a **source tag** ("Best of both: Polymarket depth · $105k on Polymarket's book, odds locked · Accana 1.89"). Placing re-quotes; a Polymarket-routed single is booked as a locked-odds 1-leg ticket, otherwise it goes to our AMM as before. My bets shows those tickets as **"Single · Polymarket depth"** with cash out.
- **Bug found + fixed:** the router's sanity check compared Polymarket with our AMM spot, which a few bets had pushed to 77% (Polymarket 43%), so it rejected Polymarket exactly when depth mattered; now it compares with the fair price the market opened at.
- **Smoke test** `scripts/smoke-router-ui.ts` (desktop + phone, local and production): tag shown, Brighton @ **2.27 locked (our pushed market: 1.27)**, 10 → 22.70 booked on-chain, shown in My bets. [phone slip](evidence/router-slip-phone.png), [My bets](evidence/router-mybets-desktop.png)
- Next: paper hedger (pool exposure per fixture → recorded Polymarket lay-offs) + tags on match-centre market headers.

### Sat 5 Dec ~17:40 CET: Tier 2 started: single-leg tickets + liquidity router (server)
- **Program:** a ticket can now have **1 leg** (a locked-odds single), so the pool can book singles priced off Polymarket's order book; cash out, void and settlement unchanged. E2E: locked-odds single on Over 2.5 @ 1.74 settled +6.96 as expected; "ticket with no legs" refused. Devnet upgraded (slot 529797601).
- **Polymarket depth** (`feeds/polybook.ts`): our markets → Polymarket CLOB tokens (1X2 / O/U 2.5 / moneyline / totals), batched `/books` (15 s cache), order-book walk for the stake (4 tests). Live EPL books: **$10k–$165k within 5¢ of the best price** vs our 120-mUSDC seeds.
- **Router** (`pricing/route.ts`, 4 tests): one price per selection; tags **Accana / Polymarket depth / Best of both**; 2% house margin on Polymarket prices; a Polymarket price > 15 points from our fair price is refused (wrong mapping / stale book). `/api/single/quote` returns the route and, when Polymarket wins, a signed 30 s 1-leg ticket quote (pool caps + per-match exposure checked).
- **Smoke test** `scripts/smoke-router.ts` (local server → devnet): 25 on every open EPL selection: e.g. Spurs to win **Accana 2.19 vs Polymarket 4.08** (depth $24k), Newcastle v Sunderland away 2.23 vs 4.66; a Polymarket-priced single **booked on-chain** @ 2.27 (25 → 56.75).
- Next: bet slip uses the router (tag + best price per stake), source tags on buttons / My bets; then the paper hedger.

### Sat 5 Dec ~16:50 CET: Tier 1.5 QA done; second SOL incident (operator) fixed; goal windows EPL/UCL only
- **Operator ran out of SOL** (0.0003): every suspend/resolve/wind-down failed ("insufficient funds for rent", fee payer), so a goal at 42' (Aston Villa 0–3) left its window open ~3 minutes until I topped the operator up (+1.5 SOL); it suspended within seconds after. Bets through the relay were still refused (build-time score check vs the window's score). Loop now logs **ALERT operator SOL low** under 0.5.
- **Authority burn:** goal windows were opening on every auto-opened football match (Bundesliga, Serie A…); each window is a new market with rent. Now **goal windows only on EPL/UCL + replays** (test added); authority +1.5 SOL.
- **QA (phone 390, `scripts/qa-accounts-phone.ts`):** connect (in-wallet browser) → register sheet (all tap targets ≥ 44 px) → handle in the menu → My bets; no horizontal overflow, no page errors. Fixed: toasts covered the open wallet menu (z-order). Desktop flows covered by `smoke-wallet.ts` + `smoke-guest-link.ts`. [register (phone)](evidence/p-register.png), [menu (phone)](evidence/p-menu-registered.png)
- **Tier 1.5 → escalated to the founder** (try sign-up on phone + laptop). Next: Tier 2 (single-leg tickets → liquidity router).

### Sat 5 Dec ~15:40 CET: incident: goal windows stopped (authority out of SOL) → fixed; guest linking shipped
- **Incident:** the authority PDA, which pays market rent, ran down to **0.03 SOL** after this morning's automatic opening in every league: the budget was checked once per loop pass, so several fixtures opened per pass. With no rent left, **Chelsea v Liverpool (3–0) got only 1 goal window and the four 15:00 matches none until ~15:35.** Pre-match markets still closed at kick-off and settled correctly.
- **Fix:** 4 SOL deployer → authority; budget now checked per new fixture, ≤ 2 new automatic fixtures per pass, ≤ 16 per day, **2 SOL kept back** for flagship markets and goal windows (which never wait on the budget); "ALERT authority SOL low" in the loop log under 1 SOL. Deployed; goal windows open again on all four live EPL games.
- **In-play test run:** the 13:15 run died at start on a network timeout from this Mac (same blip as a hung deploy); restarted ~14:50 with an auto-restart wrapper until 22:45.
- **Guest → account (Tier 1.5):** with a wallet connected, My bets shows "Your guest bets" (still actionable, signed by the guest key) and "Move X mUSDC to Solflare" (relay `sweep`, house pays fees); "Save your bets" nudge on the empty slip after a guest's first bet ("Create account" / "Not now"). Smoke test `scripts/smoke-guest-link.ts`: guest bet → nudge → connect → guest bet listed → 998 mUSDC moved (wallet 1,000 → 1,998, guest 0). [guest bets](evidence/guest-bets-desktop.png), [nudge](evidence/nudge-desktop.png)

### Sat 5 Dec ~11:40 CET: on-chain registration (Tier 1.5)
- **Program**: `register_profile` (handle 3–20 `[a-z0-9_]`, unique via a `["handle", handle]` reservation PDA, **18+ required on-chain**, terms version; the house pays rent) and `update_handle` (old reservation closed, rent back). +1 Rust test (15). Devnet upgraded (slot 529725848, program account +60 KB).
- **E2E PASSED** with 4 new guards: under-18 → NotAdult, capitals → BadHandle, second account for a wallet / someone else's handle → refused; rename frees the old handle for another wallet.
- **App**: "Create your account" dialog (handle with live availability check, I'm 18 or over, terms with the text inline, "Stored on Solana: your handle and 18+ confirmation. No email, no personal data."); opens by itself after a wallet connects without an account; guests can open it from the wallet menu ("Create account"); handle shown in the header (desktop) and the wallet menu; "Change handle". `/api/handle?h=` checks availability; `/api/me` returns the profile.
- **Smoke test** (mock Solflare): connect → funded → register `@qa_…` (on-chain, adult = true) → bet placed. **Passed locally and on production.** [screen](evidence/register-desktop.png)
- Next: guest → account linking + "Sign up to save your bets" prompt.

### Sat 5 Dec ~11:00 CET: build loop started → wallet connect (Tier 1.5)
- **Signer abstraction**: one `AppSigner` for the guest wallet and any Wallet Standard wallet; transactions stay server-built (HMAC relay, house pays gas), the wallet only signs; a wallet that rewrites the message is refused with a clear error.
- **Wallet connect**: Solflare listed first (main-track judge), then Phantom, Backpack, any other Wallet Standard wallet; silent reconnect on return; each new wallet is funded once automatically; Disconnect → back to the guest wallet. No wallet installed: links to Solflare/Phantom/Backpack (Solflare can create one with Google/Apple); phones get "Open in Solflare / Phantom" (deep links into the wallet's browser). Devnet note in the menu. Wallet menu closes on Esc / outside tap.
- **Smoke test** `scripts/smoke-wallet.ts` (mock Solflare registered via the Wallet Standard, Node keypair signs): connect → funded 1,000 → real devnet single placed through the relay → position in /api/me; phone shows the deep links. **Passed locally and on production.** Screens: [guest](evidence/wallet-menu-guest-desktop.png), [connected](evidence/wallet-menu-connected-desktop.png), [phone](evidence/wallet-menu-phone.png).
- Mac kept awake with `caffeinate` (loop, in-play run and devnet deploys run here; the live app runs on Vercel regardless).
- Next: program `register_profile` (handle + 18+ on-chain).

### Sat 5 Dec ~09:50 CET: founder calls → cash out at bookie norms, postponement rules, automatic markets in every league, +5,000 reserve
- **Cash out ≈ 90% of stake straight after placing** (bookmaker norm): value = 90% × payout × Π live chance ÷ (1 − acca margin)^undecided, never above the ticket's fair value (99% pre-match, 94% in play). Singles/doubles ~89–90%, trebles ~85% (the acca's own 5%/leg compounds).
- **Postponed / abandoned matches (bookmaker rule):** void unless played within 48 h of the original kick-off. New program instruction `void_acca_leg` (operator): the leg counts as won at odds 1.0, the return drops by that leg's odds (opening price), never below the stake; all legs void = stake back. The loop voids automatically; singles on a void match get **"Claim refund"** (house buys the shares back at the opening price). Void markets are valued at cost, so they don't block the epoch. E2E: double 16.85 → 9.95 after voiding Over 2.5, paid 9.95 on Chelsea's win; 3 new guards.
- **Markets open automatically in every covered league** (founder: "this should be automatic"): EPL/UCL 48 h (as before); UEL, LaLiga, Serie A, Bundesliga, Ligue 1, MLS 24 h; NFL/NBA/NHL 12 h, when Polymarket prices the game; thin 40 seeds, no top-up; loop skips if free capital < 2,500 or authority SOL < 0.5. College sports stay on "Open betting".
- **Capital:** +5,000 mUSDC to the first-loss reserve from the devnet faucet (`scripts/topup-reserve.ts`, 5 claims/day/IP) → reserve 5,246, free capital ~7,100 (replays need 1,500).
- Copy: "Own the house" now says the pool provides the liquidity on PREDICT's pm-AMM, priced from Polymarket.
- Devnet program upgraded (slot 529687575); app deployed; 55 vitest, e2e PASSED.

### Fri 4 Dec ~17:30 CET: QA + security architecture review → 16 fixes
- Founder asked for a QA and security architecture review. Three independent reviewers (on-chain, server/architecture, hands-on QA on production). No Critical findings; relay signing and secrets hygiene sound. **Report: [qa-security-review-2026-12-04.md](evidence/qa-security-review-2026-12-04.md).**
- Fixed: feed blip would have settled on-demand NBA/NHL markets as NO (orphan rule); abandoned matches no longer settle on partial scores; on-chain **daily cash-out budget** (10% of capital) + no pre-kick-off cash-out above stake (bounds a leaked quoter key); epoch waits for wind-downs and decided acca legs; closed cost-basis records rejected; replays out of accas and cash out; per-wallet build rate limit, min LP deposit, sponsor low-SOL alert; on-demand opening counted up front + 1,500 floor; generic 500s; anti-framing headers; slip keeps picks after a refused bet; inline 1–25 single limit; cashed-out singles stay in My bets; cash-out confirm ignores double clicks; 320 px pill.
- Devnet program upgraded + pool migrated (new fields); e2e PASSED; app redeployed.

### Fri 4 Dec ~14:10 CET: cash out (founder request) + chance-of-winning setting
- Founder: "I want cash out" (on any bet), decimal odds stay; implied % as a **setting**; no mainnet real-money presence (own money isn't traction).
- **Program** (devnet upgraded; program account extended +48 KB): `cash_out_acca` (pool buys the ticket back at a quoter-signed value; refused once a leg has lost or when every leg has won; status CashedOut, `payout` = amount paid) and `cash_out_single` (in play: pool buys the outcome shares; they're claimed in the market's wind-down; price paid joins the cost basis). +1 Rust test (13).
- **Pricing** (`pricing/cashout.ts`, 7 tests): value = payout × live chance × (1 − 3% per undecided leg before kick-off / 6% in play). Before kick-off the chance is min(AMM spot, opening fair); in play an independent-Poisson model from the pre-match fair prices, the score and minutes left (football 1X2 + O/U 2.5). Other sports: cash out closes at the start.
- **Singles**: before kick-off and on open goal windows they're **sold back to the AMM** (estimate matched the chain to 0.001 in e2e); once a match market has stopped (in play) the **house buys them back**.
- **Relay**: `cashout_single` / `cashout_acca`, value re-checked against what the bettor saw (3% allowance), in play through the 5 s delay with a score re-check.
- **My bets**: "Cash out 9.60" → tap again "Confirm 9.60"; cashed-out tickets show "Cashed out 3.76, would have returned 9.90"; reasons when unavailable (suspended, settling, a leg has lost). Screens: [desktop](evidence/desktop-mybets-cashout.png), [phone](evidence/phone-mybets-cashout.png).
- **Settings** (wallet menu): "Show chance of winning" puts e.g. 40% under 2.50 on every price + the slip ([phone](evidence/phone-odds-pct.png)).
- **E2E on a devnet fork: PASSED** ([log](evidence/e2e-local-fork-cashout.log)): AMM sale, acca buy-back before kick-off, in play with a leg won, single buy-back in play, 7 guards (quoter, expiry, value ≥ payout, someone else's ticket, wrong legs, twice, lost leg), vault == books at the end.
- **Independent review → fixes** (in-play house buy-back): in-play price is now the **shorter of our model and Polymarket's live price** (a stale opening price or a red card can't be sold to the house above value); house cash outs are **re-priced after the 5 s delay** and refused if the value fell >2% or the match finished; **50 mUSDC cap per in-play house cash out** (the score feed lags TV, so a goal seen on TV first is the residual risk, same as goal windows); on-chain: buy-back only once the market has **stopped trading**, every cash out **≤ the ticket cap**, cost-basis record required, shares must go to the house's **associated** token account. E2E re-run PASSED with a new guard (buy-back while the market still trades → MarketStillTrading); devnet upgraded again (slot 529396481).
- **Production**: `weekend.ts cashout --day 2026-12-05`: Draw single 10 → cashed out 9.60 (AMM), double 5 → cashed out 3.76 (house); a single and a double held for **in-play cash out Saturday** (`inplay` does them ≥ 15', plus one goal-window cash out per match). `verify` checks every cash out against the chain.

### Fri 4 Dec ~08:00 CET: 2D pitch + match stats (founder request), design review
- Match centre now has a **chalk-on-night 2D pitch**: both XIs in their real formations from ESPN (formation string + role depth/flank, tested on 4-2-3-1, 3-4-2-1, 4-4-2, 4-3-3), horizontal on desktop, vertical on phone; **shot map** (located shots; goals as Flare balls); substitutes; **match stats** for every sport (possession, shots, corners…; NHL/NBA team stats; "Season form" before the start). No player movement (founder preference). Replays reveal shots only up to the replayed minute and stats at full time.
- Design review ([report](evidence/design-review-pitch-2026-12-04.md)): 3 findings fixed incl. odds buttons that were invisible on panels.
- Also today: lossy type-ahead search (results from the first letter, typo-tolerant); in-play windows limited to booked fixtures.

### Fri 4 Dec ~06:30 CET: synthetic weekend bets placed (founder request)
- `scripts/weekend.ts`: 6 real devnet wallets with personas place bets through the **production relay** (same path as a browser); a ledger records stake, shares/locked odds and expected payout; `verify` recomputes every result from ESPN final scores, checks on-chain resolution and acca status, and collects winning singles to confirm the money arrives.
- **Saturday 5 Dec placed: 26/26 OK** ([ledger](evidence/weekend/ledger.json)): 9 singles (favourites, draws, unders, over), 4-fold + double accas, a full Yankee (11 accas at 1 each), multi-sport (opened Islanders v Sharks on demand: moneyline + Over 6.5 + a cross-sport double with Liverpool), and an LP deposit of 50.
- Next: Sunday set (`place --day 2026-12-06`, after its markets open Fri 15:00–17:30 CET); `inplay` during Saturday's matches (goal-window bets through the bet delay); `verify` Saturday night and Sunday night → `evidence/weekend/verify.md`.

### Fri 4 Dec ~05:40 CET: all major sports, live scores, search, full cover (founder request) + design review
- **Scope (founder decision, logged in PLAN):** 13 competitions with official logos: EPL, UCL, UEL, LaLiga, Serie A, Bundesliga, Ligue 1, MLS, NFL, NBA, NHL, NCAAF, NCAAB. Live scores + line scores for all (ESPN).
- **Markets:** football = match result + O/U 2.5 (+ in-play goal windows on flagship leagues); other sports = moneyline + total (Polymarket line closest to 50/50). EPL/UCL open automatically 48 h ahead; any other fixture opens **on demand** ("Open betting", house-budgeted: 24 fixtures/day, free-capital check, rate limit). Verified in production: Hawks v 76ers opened at 49.5/50.5 and total 226.5 from Polymarket.
- **Live scores** tab (in play / starting soon / results across sports, each linked to its markets), **search** (teams, leagues, market words like "over", "draw", "goal window"), league chips with a default **Top** view (bettable now).
- **Full cover** on the slip ("still win if a leg loses"): Doubles, Trebles, Trixie, Patent, Yankee, Lucky 15, Canadian, Lucky 31, with per-bet stake, bet count and returns; each combination is its own on-chain acca (singles inside Patent/Lucky go to the AMM).
- **Design review** ([report](evidence/design-review-2026-12-04.md)): 7 findings fixed (phone home 15,671 → 1,860 px via Top view; default match is bettable; 44 px touch targets; nav label; h1; caption sizes; display weight 800). Design B− → B+, AI slop A−.
- Tests: 33 vitest (+ multi-sport planner, full-cover counts); tsc/eslint/build clean.

### Fri 4 Dec ~04:15 CET: shop-style bet slip (founder feedback)
- Founder: "Always provide the acca winnings as a betting shop would." The slip no longer has Singles/Acca tabs: singles are listed first, then **Multiples**, which appears automatically once there are picks from 2+ matches (Double, Treble, 4-fold, 5-fold) with the odds, a default 5 mUSDC stake and **potential returns always shown**; odds are indicative until the house quote locks them (30 s, auto-refreshed). Total stake + accumulator returns + one "Place bets" button stay pinned at the bottom (phone sheet too); the phone slip bar shows e.g. "4-fold at 106.85". Singles stakes start empty when there are several picks, as on a shop slip.
- Smoke test (localhost against devnet, both widths): Double on two real Saturday fixtures placed at locked 4.11 (5 → 20.55) + LP deposit. Screens: [desktop](evidence/desktop-slip-multiples.png), [phone](evidence/phone-slip-multiples.png).

### Fri 4 Dec ~03:45 CET: founder feedback → accas can be set in advance
- Founder: "Shouldn't I be able to set the acca in advance?" Yes. Replaced the 08:00-on-matchday rule: **markets open 48 h before kick-off** (a weekend acca can be built on Friday evening). All 7 Saturday fixtures are live now with Polymarket prices.
- To keep the daily epoch possible with markets open, the program now tracks each market's **cost basis** and the epoch (operator-cranked, 06:00–08:00 CET, only when nothing is in play or awaiting a result) values **not-yet-started markets at cost** and **open acca stakes as unearned**. No information exists before kick-off, so nobody can join ahead of a known win. E2E proves it: an epoch with 4 open markets + an open acca moved the share price only by the 0.30 creator fees.
- Founder: "How is liquidity achieved this far in advance?" The pool seeds every market. New markets open thin (40 mUSDC) and are **topped up to 120 in the last 6 h**; the repricer keeps them on the Polymarket price; acca odds come from the fair price and are backed by the pool vault, not by market depth. Saturday's markets were opened before this change at 120 each (3,360 mUSDC deployed); evening replays are skipped if free capital drops under 1,500.

### Fri 4 Dec 02:20 CET: independent review → 10 findings, 8 fixed; scheduled replays
- **Acca settled WON on-chain** (both replay home wins) and every replay market wound down: pool back to 0 open markets / 0 open accas. Tonight's house P&L ≈ −56 mUSDC (two winning test accas + seed decay); the reserve absorbs it at the first daily epoch (06:00–08:00 CET).
- **Independent code review** (separate agent, read-only) found 10 issues. Fixed: (1) pre-match markets now **end on-chain at kick-off**, so nobody can trade them in play even directly on the pm-AMM; (2) matchday markets open at **08:00 CET on the day** (after the epoch) so the daily epoch can actually run on matchdays; (3) `market_cpi` now enforces **vault ≥ open acca payouts + queued deposits + claimable + fees** after seeding/trading; (4) acca odds priced off the **fair opening price** (shorter of fair/spot), pushed legs refused; (6) epoch can't lock after a big loss (reserve applied inside the maths); (7) `market_cpi` only targets **our markets** and only touches **our / market / DAO token accounts**; (9) no goal windows in first-half added time; (10) relay secret + cron auth fail closed. Partly/not fixed (documented risks): (5) postponed fixtures need a manual void; (8) sponsor rent griefing (min stake 1 added; no shared rate limiter yet).
- **E2E on a clean forked validator: PASSED** again with the hardened program, now incl. `market_cpi` guard negatives (foreign market → `UntrustedMarket`; pool money to a foreign token account → `ForbiddenCpi`), production-style reopen (fresh window market at new fair) and the live repricer ([log](evidence/e2e-local-fork.log)). Devnet program upgraded; devnet sanity (create+seed, reprice 50→60%, suspend) OK.
- Found while debugging: re-pricing a pm-AMM market straight after a 100% withdraw + re-deposit fails intermittently (`InsufficientVault`, old and new program alike). Production never does that (a goal opens a fresh window market), so the e2e now tests the production path.
- **Scheduled replays**: when no real EPL/UCL football is within 2 h, the loop replays two recent finished EPL matches side by side at **19:00 and 21:00 CET** (3×, ~35 min), so there's always something to bet on, including a two-leg acca. Deterministic ids → no double scheduling.
- Tests: 12 Rust + 25 vitest; tsc/eslint/build clean.

### Fri 4 Dec 01:30 CET: all three bet types through the UI on production
- **Full replay on production, driven only by the Vercel cron:** Newcastle 2–1 Man United (3×). Kick-off closed the 4 pre-match markets on-chain; 10 rolling goal windows; **each goal (30', 85', 88') suspended the open window on-chain within ~3 s** (30' goal at 23:57:18 → suspended by 23:57:21), the next window reopened after the cool-down; every window resolved correctly (3 YES, 7 NO) and was wound down. Screenshots: [suspended desktop](evidence/suspended-desktop.png), [suspended phone](evidence/suspended-phone.png), [in-play desktop](evidence/desktop-mR401879217401796341638x3.png), [in-play phone](evidence/phone-mR401879217401796341638x3.png).
- **UI smoke tests on https://accana.vercel.app (Playwright, 1440 + 390):** match-result single ✅, in-play goal-window single through the 5 s bet delay ✅, **2-leg acca at locked odds 4.66 ✅ (both widths)**, LP deposit queued ✅. Screens: [acca slip](evidence/desktop-acca-slip.png), [phone acca slip](evidence/phone-acca-slip.png), [my bets](evidence/desktop-mybets.png), [own the house](evidence/desktop-house.png).
- Two more replays (Liverpool 2–1 Sunderland, Chelsea 2–1 C Palace, 6×) carry the two acca legs; both home wins, settling ~01:45 CET.
- Fixes found by watching it live: relay confirmation for rebuilt txs; Card yellow only for goal suspensions (a window that runs out shows "closed"); duplicate window when two loop invocations overlapped during redeploys → re-read chain before opening + close the older of two open windows (test added); chain clock skew → windows live ≥ 330 s.
- Added: repricer (pre-match markets drift with bets; quiet markets > 5 points off the live Polymarket price are pulled back), motion pass (one signature curve; odds tick nudge + flash, scoreboard-card flip on suspension, Proof wash + pop on settled legs, sheet rise; all off under reduced motion), Frankfurt region, daily epoch window 06:00–08:00 CET (on-chain min interval 6 h).
- Tests: 12 Rust + 19 vitest; tsc/eslint/next build clean.

### Fri 4 Dec 00:50 CET: first full vertical slice live
- **Program** `accana` deployed to devnet (`Arwp3…Ro1R`), upgraded once (idempotent close). Pool bootstrapped: 5,764.8 mUSDC LP equity (protocol as first LP) + 300 first-loss reserve, epoch #0 done ([bootstrap log](evidence/devnet-pool-bootstrap.log)).
- **E2E on a devnet-forked validator with the real pm-AMM bytecode: PASSED** ([log](evidence/e2e-local-fork.log)): burner singles with 0 SOL; acca with 6 rejected attacks (same-match legs, expired quote, wrong quoter, ticket cap, 1 leg, foreign market) then placed + won 33.70; in-play window bet → goal → suspend (swaps revert) → reopen + reprice to 18.02%; resolution, pool wind-down, epoch with loss absorbed by the reserve (share price held at 1.000), LP withdrawal, vault == equity + reserve + protocol + pending + claimable.
- **Unit tests:** 12 Rust (pool maths) + 16 vitest (acca pricing/quotes/caps; planner incl. a full replayed match: 3 goals → 3 suspensions → reopen, no overlapping windows, every window resolved correctly) ([summary](evidence/unit-tests.txt)).
- **Gates:** `tsc` clean, `eslint` clean (set-state-in-effect rule off: polling/localStorage sync), `next build` clean.
- **Smoke test (Playwright, real devnet):** desktop 1440 + phone 390 each placed a match-result single and an in-play goal-window single (through the 5 s bet delay) via the UI.
- **Replay running on production:** Newcastle 2–1 Man United (2 Dec) at 3× as `R401879217@1796341638x3`; the Vercel cron closed pre-match markets at kick-off and is rolling goal windows.

## Decisions (autonomous, within PLAN)
- New program id instead of upgrading `acca_vault` (hard limit: don't touch its authority).
- The chain is the database: market names `"<fixtureId>|<kind>|<label>"`, windows carry `<start>-<end>@<score at open>`, replays carry their schedule in the fixture id. No Postgres/Redis needed for Tier 1 (no Marketplace clicks).
- Tier 1 match-result + O/U markets are pre-match only (closed at kick-off, settled at FT); in-play = goal windows. In-play match odds can reuse the same suspend/reopen machinery later.
- Epoch runs daily 06:00–08:00 CET when nothing is in play; not-yet-started markets valued at cost, open acca stakes unearned (founder-requested accas-in-advance, 4 Dec).
- Bet delay enforced by the relay (burners have no SOL, so they can't bypass it).
- `cacheComponents` off (live polling app).

## Open risks
- Postponed/abandoned fixture: markets never resolve and block the epoch → resolve manually (operator) for now; on-chain void/refund for acca legs is a Tier 2 candidate.
- Goal-window sniping by someone trading the pm-AMM directly ahead of the ESPN feed (lags 20–46 s): bounded by the 100 mUSDC window seed; relay bettors get the 5 s delay. Tier 2 measures the P&L gap with suspension on vs off.
- Sponsor rent griefing (each first bet on a market creates 2 token accounts ≈ 0.004 SOL): min stake 1; add a shared rate limiter if abused.
- **Thin markets:** pm-AMM seeds (pre-match 120, windows 100 mUSDC) move a lot on 5–25 mUSDC bets. Max single stake 25. A repricer pulling prices back to fair is the fix (pool trades via `market_cpi`).
- Devnet SOL (see top). Faucet per-IP limits for mUSDC (5/day): testers' browsers claim their own; house fallback drip of 100 from the sponsor.
- ESPN date-range queries now 400 → per-day polling (handled). Feed latency still applies (bet delay + suspension mitigate).
- Vercel region is sfo1 by default; moving to fra1 for EU latency.
- Local disk on the build Mac is nearly full (5 GB free): avoid long local validator runs.
