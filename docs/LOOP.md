# Build loop charter (autonomous mode)

The build runs as an autonomous loop. Every iteration starts by reading this file, `docs/PROGRESS.md`, `docs/PLAN.md` and `docs/HANDOFF.md`. The founder is **not** in the loop except at the escalation points below.

## Goal
Ship `docs/PLAN.md` §A11 Tier 1 → Tier 2 → Tier 3 before **Tue 8 Dec 2026, 22:00 CET**, deployed on Vercel, with the app self-running through 15 Dec.

## Founder ground rules (non-negotiable)
1. **Three bet types, all first-class in Tier 1:**
   - **Traditional win/draw/lose (match result) singles** on every fixture: Home / Draw / Away, plus Over/Under 2.5 (devnet pm-AMM markets, test money). The real-money Polymarket pass-through via Jupiter is an extra in Tier 3, not a replacement.
   - **In-play betting:** rolling goal-window markets with on-chain suspension and bet delay.
   - **Accumulators:** 2–5 legs from the match-result and over/under markets, locked odds, per-leg margin.
   A tier is not "done" unless all three work end to end in the deployed app.
2. **Official club crests and competition logos throughout** (Premier League, Champions League, every club): fixture cards, match screen, bet slip, acca legs, my bets, share cards, replay. Use the real ones (e.g. from the ESPN API). The only disclaimer is one line in the site footer: "Unofficial demo. Not affiliated with or endorsed by the Premier League, UEFA or any club. Logos are trademarks of their owners." No other logo restrictions apply.
3. **Responsive: phone-first, but equally polished on desktop web.** Design mobile first, then give desktop a proper layout (e.g. fixtures list + match centre + persistent bet slip side by side, like Betfair / Sky Bet on desktop), not a stretched phone view. Judges will often open it on a laptop. It must look and feel like a premium sportsbook, not a crypto terminal.
4. **Brand: Accana** (supersedes "Matchday"). Follow `brand/BRAND.md` exactly; use `brand/tokens.css` as the design-token source of truth and the SVGs in `brand/logo/` (lockups, symbol, favicon); `brand/accana-brand-board.html` is the visual reference. Key rules:
   - **Dark-first** (Floodlight): Night ground, Stand surfaces, Chalk text; **Flare** = primary CTA, LIVE dot, logo ball; Night text on Flare (never Chalk on Flare).
   - **Card yellow means SUSPENDED and nothing else** (no promos, boosts or warnings in yellow). **Proof green** = verified / won / settled / pool profit / TxODDS badge.
   - **Big Shoulders Display** for headlines, scores and the wordmark; **IBM Plex Sans** for UI; odds, stakes and prices always `tabular-nums`.
   - The logo ball **changes state**: Flare = live, Card = suspended, Proof = settled. Use `accana-symbol`, `-suspended`, `-settled` to mirror market state (e.g. the match header, the favicon on a live match).
   - No crypto clichés (no purple-teal gradients, neon, gold coins, flames or crowns); don't stretch, rotate, glow or outline the mark.
   - Tagline "The house is open." The pool screen is "Own the house".
5. **Use the skills:** use the `frontend-design` skill for UI work (layout, type, colour, components); `motion-design` for subtle, purposeful motion that makes it feel premium (odds ticks, the logo ball and market flipping live → suspended (Card) → reopened, bet-slip transitions, acca legs ticking Proof-green, goal moments), never gimmicky; respect `prefers-reduced-motion`; `design-review` / `qa` / `browse` to check the deployed UI on both a phone and a desktop viewport; `review` before each tier escalation. Use any other relevant installed skill when it fits.
6. **Accounts (5 Dec):** guest mode stays the zero-friction default; **Solflare is listed first** wherever wallets appear (it judges the main track); wallet creation via Phantom Connect (Google/Apple); every account registers a handle and confirms **18+**, stored on-chain. Transactions stay server-built with the house paying gas; wallets only sign. See PLAN §A13.
7. **Liquidity (5 Dec):** every price shows its source tag (Accana / Polymarket depth / Best of both); one price per selection, never two. Polymarket depth is priced from the live order book with test money; any real Jupiter order needs founder approval.
8. **Landing page:** the founder builds it. Don't create or edit it; link to it once it exists.

## Each iteration
1. Read `docs/PROGRESS.md`. Pick the **next unblocked task** in tier order (or continue the in-progress one).
2. Build it. Prefer small, testable increments (≤ about 2 h of work each).
3. **Verify** with the gates below. If a gate fails, fix and re-run; don't move on with red gates.
4. Commit to the working branch (now `goodack/accana-solana-hackathon-build`) with a clear message and push. (Merge to `main` only at a milestone, after the founder validates.)
5. Update `docs/PROGRESS.md`: task status, evidence (test output, tx links, preview URL, screenshots in `docs/evidence/`), next task, open risks.
6. If an escalation trigger fires → notify the founder (push notification + a summary at the top of `PROGRESS.md`) and **continue with other unblocked work** where possible. Only stop entirely if nothing unblocked remains.

## Verification gates (no human needed)
| Area | Gate |
|---|---|
| Program (Anchor) | `anchor build` clean; `anchor test` against a local validator with the pm-AMM program cloned; devnet e2e script passes; tx links recorded |
| Pool maths | Unit tests: share minting/burning, epoch profit split 80/10/10, high-water mark, reserve-first losses, exposure caps as % of pool, circuit-breaker |
| Acca pricing | Unit tests: per-leg compounded margin, quote signing/expiry, correlated-leg block |
| Live loop | Replay a recorded match (`reference/sportsfeed-poller` evidence) → goal triggers suspension → next window opens; overlap lock works |
| App | `tsc` + lint + `next build` clean; deployed Vercel preview loads; scripted browser smoke test at **phone (390px) and desktop (1440px)** widths (place a match-result single, an in-play bet, an acca, a pool deposit) with screenshots of both |
| Brand | Colours only from `brand/tokens.css`; Card yellow used only for SUSPENDED; no Chalk text on Flare; fonts Big Shoulders Display + IBM Plex Sans; odds tabular; Accana logo/favicon from `brand/logo/`; checked in design-review |
| Security | No keys or `.env` in git (`git diff --cached` scan); only devnet keys used; B6 rules in PLAN covered by tests |

At each **tier** completion: run a code review pass and a QA pass on the preview URL, fix what they find, then escalate for founder validation.

## Autonomy rules (decide yourself, don't ask)
- Any technical choice consistent with `docs/PLAN.md` (libraries, structure, refactors, data models).
- Bug fixes, test fixes, performance work.
- Deploying and redeploying **devnet** programs and **Vercel preview/production** deploys.
- Creating devnet markets, using test wallets and devnet SOL already in `~/.config/matchday/keys/`.
- Cutting a Tier 3 item if the schedule slips (log it in PROGRESS + decisions).
- Moving SOL between our own devnet test wallets.

## Escalation triggers (notify the founder)
1. **Milestone ready to validate:** Tier 1, Tier 2 or Tier 3 done (include the URL and what to try in about 5 minutes).
2. **Human-only action needed:** devnet SOL below 2 SOL total (faucet), Vercel account/billing, any sign-up, any external message (TxODDS email, PREDICT Telegram, organisers), testers.
3. **Real money or irreversible:** any mainnet transaction (including the planned $5 Jupiter hedge), mainnet deploys, closing/upgrading-authority changes on deployed programs, force-pushes, merging to `main`.
4. **Product decisions:** anything that changes positioning, pool economics (split, epochs, caps), scope beyond cutting Tier 3, or the user experience in a way the founder hasn't seen.
5. **Stuck:** same blocker after 3 genuine attempts or about 90 min, or a tier projected to miss its day in §C1.
6. **Security concern:** anything that could leak keys or put funds at risk.

**Not** escalation-worthy: routine progress, passing tests, minor bugs, small UI decisions. Batch these into `PROGRESS.md`.

## Hard limits
- Never commit secrets. Secrets live only in `~/.config/matchday/`.
- Never spend mainnet funds or sign mainnet transactions without founder approval.
- Never delete or close the deployed devnet `acca_vault` program or its authority keypair.
- Never merge to `main` or force-push without approval.
- Keep in-play markets, accas and the pool on devnet test money.

## Schedule anchors (CET)
- Fri 4 night: Tier 1 → escalate for validation (founder tests on phone + Andorra Telecom network).
- Sat 5, 13:30–23:00: live EPL session (founder runs testers; loop on standby fixing bugs, recording everything).
- Sun 6 midday: Tier 1.5 (accounts) → escalate (founder tries sign-up on phone).
- Sun 6 night: Tier 2 (liquidity router, hedger, suspension P&L) → escalate.
- Mon 7 night: Tier 3 + videos script → escalate (landing page from the founder).
- Tue 8, 22:00: submission (founder submits; loop prepares README, links, evidence).
