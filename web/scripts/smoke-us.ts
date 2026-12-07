/**
 * US in-play smoke test through the real UI (desktop 1440 + phone 390), real devnet: start (or
 * join) an NBA replay from "Bet in play any time", back a live "To win" price, place it through
 * the 5 s bet delay, then check My bets, the Live tab and the suspension log.
 *   npx tsx scripts/smoke-us.ts [baseUrl] [outDir] [league=nba]
 */
import { chromium, type Page } from "playwright";

const base = process.argv[2] ?? "http://localhost:3100";
const out = process.argv[3] ?? "../.context/shots";
const league = (process.argv[4] ?? "nba").toUpperCase();

async function waitFunded(page: Page) {
  for (let i = 0; i < 40; i++) {
    const n = Number((await page.locator("header button:has-text('mUSDC')").first().innerText().catch(() => "")).replace(/[^0-9.]/g, ""));
    if (n > 10) return n;
    await page.waitForTimeout(1000);
  }
  throw new Error("burner never funded");
}

async function run(name: "desktop" | "phone", vp: { width: number; height: number }) {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: vp, deviceScaleFactor: name === "phone" ? 2 : 1 });
  const errors: string[] = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 160)));
  await page.goto(base, { waitUntil: "load" });
  console.log(`[${name}] funded ${await waitFunded(page)}`);
  await page.screenshot({ path: `${out}/qa-${name}-1-home.png` });
  // start or join the replay
  const launch = page.getByRole("button", { name: new RegExp(`^${league} (replay|live)$`) }).first();
  await launch.scrollIntoViewIfNeeded();
  await launch.click();
  const block = page.locator("section[aria-labelledby=lw]");
  await block.waitFor({ timeout: 30_000 });
  const price = block.locator("button[aria-pressed]:not([disabled])").first();
  await price.waitFor({ timeout: 90_000 });
  await page.screenshot({ path: `${out}/qa-${name}-2-match.png` });
  const label = await price.getAttribute("aria-label");
  await price.click();
  console.log(`[${name}] picked ${label}`);
  if (name === "phone") await page.getByRole("button", { name: /^Bet slip/ }).click();
  await page.screenshot({ path: `${out}/qa-${name}-3-slip.png` });
  await page.getByRole("button", { name: /^Place bet/ }).first().click();
  const receipt = (name === "phone" ? page.locator("[role=status]", { hasText: /Bet placed|Not placed/ }) : page.locator("li", { hasText: /Bet placed|Not placed/ })).first();
  await receipt.waitFor({ timeout: 45_000 });
  const text = (await receipt.innerText()).replace(/\n/g, " | ");
  console.log(`[${name}] ${text}`);
  await page.screenshot({ path: `${out}/qa-${name}-4-placed.png` });
  if (name === "phone") await page.keyboard.press("Escape").catch(() => {});
  await page.goto(base + "/#bets", { waitUntil: "load" });
  await page.waitForTimeout(4000);
  await page.screenshot({ path: `${out}/qa-${name}-5-bets.png`, fullPage: name === "phone" });
  await page.goto(base + "/#live", { waitUntil: "load" });
  await page.waitForTimeout(3500);
  await page.screenshot({ path: `${out}/qa-${name}-6-live.png` });
  await browser.close();
  if (errors.length) console.log(`[${name}] console errors:`, errors.slice(0, 5));
  // a bet refused by the delay (score / price moved) is correct behaviour, not a failure
  if (!/Bet placed|moved|suspended/i.test(text)) throw new Error(`${name}: ${text}`);
}

(async () => {
  await run("desktop", { width: 1440, height: 1000 });
  await run("phone", { width: 390, height: 844 });
  console.log("SMOKE-US PASSED");
  process.exit(0);
})().catch((e) => { console.error("SMOKE-US FAILED", e.message); process.exit(1); });
