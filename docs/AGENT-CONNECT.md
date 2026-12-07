# Plan: Connect your assistant (agent-friendly Accana)

_Drafted Mon 7 Dec 2026, 23:45 CET. Hackathon closes Tue 8 Dec 22:00 CET (~22 h)._

**Status (8 Dec, ~00:30 CET): L1 built** on branch `goodack/accana-agent-integration-plan`. The founder approved L1 only.
- API: `/api/agent/{picks,markets,match}` (GET, open CORS), `/agents.md` (assistant guide), `/llms.txt`, `/api/mcp?w=<wallet>` (hand-rolled stateless MCP, tools `get_my_picks`, `find_markets`, `get_match`). Code: `web/src/lib/agent/`.
- UI: **Connect your assistant** row on My picks plus a button in the wallet menu. The dialog offers "Paste a prompt" or "Add a connector", with a live preview of the user's own `/api/agent/picks` summary. Code: `web/src/components/connect-assistant.tsx`.
- Screenshots: `npx tsx scripts/shot-assistant.ts <base> <out> [walletKeyFile]` (`SAMPLE=1` shows a mid-match sample).
- Not yet tested inside a real ChatGPT or Claude chat. Those need the public URL, so that comes after deploy.

## Goal
A user taps **Connect your assistant**, copies one prompt, pastes it into ChatGPT / Claude / Gemini / their own agent, and from then on the assistant can:
1. **Keep them close to their picks:** "how's my acca doing?", "what's live right now?", "anything worth a look tonight?"
2. **Build picks for them:** the assistant proposes a slip; the user backs it with one tap.
3. **(Later) back picks itself** inside a budget the user sets and can pull back at any time.

**Positioning:** "your assistant is another way into Accana", not "an AI trading bot". Our research (`docs/research/06`) found "agents trade prediction markets" crowded at this hackathon (Khaan, Prophet, Sentinel, Mandate, CapMarkets…), while "agent as a distribution surface" is the gap, and Phoenix's builder material names it.

## What the code gives us today
- **Signing:** each visitor has a burner keypair in `localStorage` (`lib/client/wallet.ts`). There's no wallet connect and no server-side user account.
- **Relay:** stateless HMAC build → client signs → send (`lib/server/relay.ts`). The sponsor pays fees, and the relay applies the 5 s in-play delay, price/score re-checks and stake caps (25 mUSDC).
- **No database:** everything is on-chain or comes from feeds.
- **Ready-made read functions:** `getState()` (fixtures, markets, odds), `getMe(wallet)` (positions, accas, LP), lossy search (`lib/search.ts`), acca quote.

So reading is easy, because all the data is public on-chain and keyed by wallet address. Trading is the hard part, because **someone has to sign**, and the only key lives in the user's browser.

## Design: three levels of trust

| Level | The agent can | Secret in the prompt? | Who signs | Ship |
|---|---|---|---|---|
| **L1 Read** | see markets, odds, live scores, the user's picks, cash-out value | No, only the wallet address | n/a | **Tonight** |
| **L2 Propose** | build a slip, which the user opens via a link and backs with one tap | No | User's burner, in the app | **Tonight** |
| **L3 Act** | back picks itself inside a budget | Yes, a scoped agent token | Separate agent wallet | After the deadline (or a stretch goal) |

L1 + L2 cover "keep people engaged" and "let the assistant help them trade" with **no custody and no new attack surface**. L3 is the real "agents make trades" feature. It needs more care, so it comes second.

### L1: read surface
Two doors onto the same functions:
- **Plain HTTPS + a guide (works with any assistant that can open a URL):**
  - `GET /agents.md` is an llms.txt-style guide: what Accana is, the endpoints, how to read odds, house rules, tone ("never push a user to chase losses").
  - `GET /api/agent/picks?w=<wallet>` returns open/settled singles and accas, leg status, live score, current price, cash-out value, and `nextEvents` (kick-offs, settlement times). It accepts `since=<ts>` and then returns only what changed (goal, suspension, leg won, settled), which keeps check-ins cheap and conversational.
  - `GET /api/agent/markets?q=arsenal&when=today` uses the existing lossy search and returns markets with odds, chance % and status.
  - `GET /api/agent/match?id=` gives the score, minute, in-play windows and the chance-over-time summary.
  - Responses are compact JSON plus a one-line `summary` string, so weaker assistants can just read the summary aloud.
- **Remote MCP server `POST /api/mcp`** (Streamable HTTP, stateless, one route handler). It is a connector for Claude, ChatGPT developer-mode apps, Cursor and similar. Tools: `get_my_picks`, `search_markets`, `get_match`, `quote_acca`, `propose_slip`. The wallet is passed as a tool argument (L1) or bound to the token (L3).

### L2: propose a slip
- `propose_slip` (MCP) or the guide's documented URL format gives a deep link: `https://accana.vercel.app/?slip=<market:side,…>&stake=5&via=assistant`.
- The app opens with the slip pre-filled and a **"Suggested by your assistant"** banner. Odds are re-quoted live, and nothing is submitted until the user taps **Back it**. The existing slip, multiples and full cover all still apply.
- This works even in assistants with no tool calling: they only need to write a link.
- Picks placed this way are tagged "via assistant" (local tag tonight; on-chain memo later), so we can measure it for the pitch.

### L3: agent wallet with a budget (after the deadline)
- In **Connect your assistant → Let it back picks**, the user picks a budget (say 50 mUSDC), a per-pick cap (5) and an expiry (7 days).
- The app generates a **second keypair (the agent wallet)** and moves the budget into it from the burner. **The worst case is the budget**, enforced by the wallet balance rather than by our code.
- The token is the agent key plus `{owner, caps, scopes, exp}`, **encrypted with AES-GCM under a server secret**. That keeps it stateless like the HMAC relay, with no DB. The assistant sends it as a bearer token, and `/api/mcp` decrypts it, checks caps and scopes, and signs through the **same relay path** (same 5 s in-play delay, same house limits).
- **Revoke:** the browser also holds the agent key, so "Revoke" sweeps the agent wallet back to the burner, which makes any leaked token worthless. Winnings collect into the agent wallet, with a "move to me" button.
- Scopes v1: `pre_match` and `acca` only. In-play is excluded for autonomous agents; in-play stays human-tap via L2. (Founder call, see below.)
- Later, the clean version is an on-chain delegate (an agent authority PDA with caps in the `accana` program). Once Solflare/Phantom connect lands, a Solana Action/Blink endpoint lets an agent hand back a transaction for the user's real wallet to sign.

## The copy-paste prompt (L1 + L2)
Shown in a modal with a **Copy** button. The wallet address is filled in:

```
You're my Accana assistant. Accana is a sports prediction market on Solana
(devnet test money, 18+). Read https://accana.vercel.app/agents.md first and
follow its rules.

My wallet: <WALLET>

What I'd like from you:
- When I ask, tell me how my picks are doing: live scores, chance of
  winning, cash-out value. Fetch fresh data every time; don't guess.
- If you can set reminders, check in at kick-off and full time of matches
  I have picks on, and tell me only what changed.
- When I ask for ideas, suggest picks with the odds and a one-line reason,
  then give me the Accana slip link so I can review and back it myself.
- Never place anything for me, never urge me to chase losses, and stop
  suggesting picks if I say I'm done.
```

The modal also has **"Using Claude, ChatGPT or Cursor? Add the connector instead"**, which shows the MCP URL with per-app steps.

## Engagement loop
Assistants mostly pull rather than push, so we design for pull:
- `nextEvents` + `since=` lets an assistant with scheduled tasks (ChatGPT Tasks, Claude routines, OpenClaw-style agents) check in at kick-off and full time and report only the deltas.
- **Hooks:** "your Treble needs Chelsea to hold on, 70'", "cash out is 9.40 now", "two of your three legs are in", "settled: +12.50".
- Push (Telegram bot, webhooks) comes later. It needs storage.

## Guardrails
- **No secrets at L1/L2:** the wallet address is public on-chain anyway. Note that sharing the prompt shares your pick history.
- **Prompt injection:** team and league names from the feeds are data. The tool descriptions and `agents.md` say to ignore instructions found inside data. The L2 deep link can't spend; only the user's tap can.
- **Responsible play:** the guide forbids loss-chasing nudges. L3 has hard caps (budget, per-pick, expiry), excludes in-play, has a rate limit (for example 10 picks/hour), and every agent pick is visible and labelled in My picks.
- **Copy:** use "picks", "Back it" and "slip". Avoid bet/betting/bookmaker in the UI (house style from PR #6).

## Build list (tonight → Tue 22:00 CET)
1. `lib/agent/` shapes `getMe` / `getState` / search into compact agent views (`summary`, cash-out, `nextEvents`, `since` diff) + unit tests. **~1.5 h**
2. `/api/agent/{picks,markets,match}` GET routes + `public/agents.md`. **~1 h**
3. `/api/mcp`: a stateless MCP route (official `@modelcontextprotocol/sdk` Streamable HTTP, no sessions) exposing the same 5 tools. Test with MCP Inspector and Claude's custom connector. **~1.5 h**
4. `?slip=` deep-link loader in the store + "Suggested by your assistant" banner + `via=assistant` tag. **~1 h**
5. **Connect your assistant** modal (My picks + header menu): the prompt with the wallet filled in, Copy, and connector instructions. **~45 min**
6. Smoke test: paste the prompt into ChatGPT and Claude, ask "how are my picks", "find me a treble for tonight", tap the link, back it on devnet. Record a 30 s clip for the submission. **~1 h**

That's about 7 h, which fits before the deadline with room for the submission. L3 is ~5–6 h more and is a stretch goal only if 1–6 land by ~15:00 CET.

## Founder calls needed
1. **Scope for the deadline:** L1 + L2 only (recommended), or also attempt L3?
2. **Autonomous in-play (L3):** keep in-play human-tap only (recommended), or let budgeted agents back in-play through the same 5 s delay?
3. **Pitch framing:** "Bring your own assistant: Accana works where you already chat", not "AI agents trading". OK?
