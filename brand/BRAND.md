# Accana: brand spec v1

*3 Dec 2026 · concept stage · supersedes the working name "Matchday" · board: [`accana-brand-board.html`](accana-brand-board.html)*

## Positioning
> For football fans who back their calls on matchday, **Accana** is the **community-owned house for sports prediction markets** that suspends on every goal, settles every acca against a proof, and lets anyone own the house.

**Tagline:** *The house is open.* · **Alt line:** *Back it. Prove it. Own the house.*

**Product words:** use prediction-market language in the UI: *back it*, *pick*, *slip*, *market*, *price* / *chance*, *trading is paused*. Keep football vernacular fans expect (*acca*, *odds*, *Double*, *Treble*, *Yankee*, *Lucky 15*, *Own the house*). Avoid *bet*, *betting*, *wager*, *gamble*, *bookmaker* in product copy.
**Attributes:** Provable · Electric · Open
**Assumptions (to confirm):** pronounced *ak-KAH-na* ("acca" + a place-name ending); audience UK/EU fans aged 28–40 (PLAN §A2); dark-first, for second-screen use during evening kick-offs. Trademark and domain not checked (`accana.app` is a placeholder).

## Direction: A · Floodlight (recommended)
Technical dark: a night-time stadium, chalk-white type and one flare-orange signal. It beat **B · Programme** (editorial warm; reads as lifestyle, and red is club-tribal and means "loss") and **C · Ledger** (mono minimal; cold, and blue is Polymarket's colour). It's the only route where the product's best moment, the on-chain suspension, can become the brand's own signature, and orange is unclaimed by the bookies, the prediction markets and the Solana brands alike.

## Colour
| Name | HEX | Job |
|---|---|---|
| **Flare** | `#FF5A1F` | Primary signal: logo ball, primary CTA, LIVE dot. Night text on it |
| **Card** | `#FFD23F` | Accent, **one job only**: the market is SUSPENDED |
| **Proof** | `#2BD687` | Verified / won / settled / pool profit; TxODDS badge |
| **Stand** | `#18212B` | Raised surfaces on Night: cards, bet slip, sheets |
| **Night** | `#0A0E13` | Ground; text on Flare, Card, Proof and Chalk |
| **Chalk** | `#F3EFE6` | Text on dark; light-mode ground. Muted text = Chalk 64% |

**Contrast (computed, WCAG relative luminance):** Chalk/Night 16.86 · Chalk/Stand 14.17 · Chalk 64%/Night 7.22 (/Stand 6.57) · Night/Flare 6.21 · Flare/Night 6.21 (/Stand 5.22) · Night/Card 13.40 · Night/Proof 10.20 · Night/Chalk 16.86. **Chalk↔Flare = 2.72, banned for text.** On light grounds Flare is graphic only.

## Typography
| Role | Font | Weights | License | Fallback |
|---|---|---|---|---|
| Display: headlines, scores, wordmark | **Big Shoulders Display** | 700/800/900 | SIL OFL 1.1 (Google Fonts) | `'Arial Narrow', 'Roboto Condensed', Impact, sans-serif` |
| Text: UI, odds, hashes | **IBM Plex Sans** | 400/500/600/700 | SIL OFL 1.1 (Google Fonts) | `-apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif` |

Scale, base 16 and ratio 1.25: 13 · 16 · 20 · 25 · 31 · 39 · 49 · 61. Odds, stakes and prices always use `font-variant-numeric: tabular-nums`.
*Why:* a condensed stadium-signage face fits scores into phone columns and feels like a scoreboard; Plex's true tabular figures keep ticking odds steady, which is the "provable" half.

## Logo
**Chosen: A · Live A.** An A without a crossbar, with a ball in the goal mouth. The ball is the live light and **changes state**: Flare = live, Card = suspended, Proof = settled. So the mark itself can show the product's signature moment. The wordmark is Big Shoulders 900 outlined to paths, with the CC pair kerned −9% so the letters hook like chained legs, without a chain icon.
- Tested: one colour ✓, inverted ✓, 24px ✓, 16px ✓ (favicon uses a bigger ball on a Night tile).
- Clear space: the ball's diameter × 2 on every side.
- **B · The Slip** (wordmark on a perforated bet-slip stub): held back as a secondary device for share cards and merch, because it's near-cliché and turns into a blob at 24px.
- **C · Wordmark only**: ships as the right half of the lockup; it can't serve as the favicon or avatar.

Files in `logo/`: `accana-lockup-{dark,light,mono}.svg`, `accana-symbol{,-on-light,-mono,-suspended,-settled}.svg`, `accana-wordmark{,-mono}.svg`, `favicon.svg`, `concept-b-slip.svg`. Tokens: `tokens.css`.

## Don'ts
1. **No Chalk text on Flare** (2.72:1). Flare buttons get Night text.
2. **Card yellow means suspended.** Never use it for promos, boosts, highlights or generic warnings.
3. **No crypto clichés:** no Solana purple-teal gradients, neon, gold coins, flames or crowns.
4. (+1) Don't stretch, rotate, glow or outline the mark.
