/**
 * Acca + pool smoke test through the UI (phone 390 + desktop 1440), real devnet:
 * picks the home win on two different pre-match fixtures, places an acca at locked odds,
 * and (desktop) queues an LP deposit on "Own the house".
 *   npx tsx scripts/smoke-acca.ts [baseUrl] [outDir]
 */
import { chromium, type Page } from "playwright";

const base = process.argv[2] ?? "http://localhost:3100";
const out = process.argv[3] ?? "../.context/shots";

async function funded(page: Page) {
  for (let i = 0; i < 40; i++) {
    const n = Number((await page.locator("header button:has-text('mUSDC')").first().innerText().catch(() => "")).replace(/[^0-9.]/g, ""));
    if (n > 10) return n;
    await page.waitForTimeout(1000);
  }
  throw new Error("burner never funded");
}

/** Fixture rows that currently show open match-result prices. */
const openRows = (page: Page) => page.locator("nav[aria-label=Fixtures] div.group").filter({ has: page.locator("div.grid-cols-3 button[aria-pressed]:not([disabled])") });

async function run(name: "desktop" | "phone", vp: { width: number; height: number }) {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: vp, deviceScaleFactor: 2 });
  page.on("console", (m) => m.type() === "error" && console.log(`[${name}]`, m.text().slice(0, 160)));
  await page.goto(base, { waitUntil: "networkidle" });
  console.log(`[${name}] funded ${await funded(page)}`);
  await openRows(page).nth(1).waitFor({ timeout: 20_000 });
  for (let i = 0; i < 2; i++) {
    const row = openRows(page).nth(i);
    if (name === "desktop") {
      await row.locator("button[aria-pressed]:not([disabled])").first().click();
    } else {
      await row.locator("button[aria-label^=Open]").click({ position: { x: 40, y: 30 } });
      await page.locator("article button[aria-pressed]:not([disabled])").first().click();
      await page.getByRole("button", { name: /All matches/ }).click();
    }
    await page.waitForTimeout(400);
  }
  if (name === "phone") await page.getByRole("button", { name: /^Bet slip/ }).click();
  // shop-style slip: singles start empty, the Double shows odds + returns with a default stake
  const slip = name === "phone" ? page.locator("[role=dialog]") : page.locator("aside").last();
  await slip.locator("section[aria-label=Multiples]").getByText(/Locked for/).waitFor({ timeout: 20_000 });
  const place = slip.getByRole("button", { name: /^Place bet: / });
  await place.waitFor({ timeout: 20_000 });
  console.log(`[${name}] ${await place.innerText()}`);
  await page.screenshot({ path: `${out}/${name}-acca-slip.png` });
  await place.click();
  const receipt = (name === "phone" ? page.locator("[role=status]", { hasText: /Acca placed|Not done/ }) : page.locator("li", { hasText: /Acca placed/ })).first();
  await receipt.waitFor({ timeout: 45_000 });
  console.log(`[${name}] ${(await receipt.innerText()).replace(/\n/g, " | ")}`);
  if (name === "desktop") {
    await page.getByRole("button", { name: "Own the house" }).first().click();
    await page.getByRole("button", { name: /^Deposit$/ }).click();
    const r = page.locator("li", { hasText: /Deposit of .* queued|Not done/ }).first();
    await r.waitFor({ timeout: 45_000 });
    console.log(`[${name}] ${(await r.innerText()).replace(/\n/g, " | ")}`);
    await page.waitForTimeout(6000);
    await page.screenshot({ path: `${out}/${name}-house.png` });
    await page.getByRole("button", { name: "My bets" }).first().click();
    await page.waitForTimeout(6000);
    await page.screenshot({ path: `${out}/${name}-mybets.png` });
  }
  await browser.close();
}

(async () => {
  await run("desktop", { width: 1440, height: 1000 });
  await run("phone", { width: 390, height: 844 });
  console.log("ACCA SMOKE PASSED");
  process.exit(0);
})().catch((e) => { console.error("ACCA SMOKE FAILED", e.message.split("\n")[0]); process.exit(1); });
