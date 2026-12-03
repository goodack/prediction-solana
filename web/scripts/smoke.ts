/**
 * Browser smoke test (phone 390 + desktop 1440): place a single through the real UI, relay and devnet.
 *   npx tsx scripts/smoke.ts [baseUrl] [outDir] [--inplay] [--acca]
 */
import { chromium, type Page } from "playwright";

const base = process.argv[2] ?? "http://localhost:3100";
const out = process.argv[3] ?? "../.context/shots";
const inplay = process.argv.includes("--inplay");
const acca = process.argv.includes("--acca");

async function waitFunded(page: Page) {
  for (let i = 0; i < 40; i++) {
    const txt = await page.locator("header button:has-text('mUSDC')").first().innerText().catch(() => "");
    const n = Number(txt.replace(/[^0-9.]/g, ""));
    if (n > 10) return n;
    await page.waitForTimeout(1000);
  }
  throw new Error("burner never funded");
}

async function run(name: "desktop" | "phone", vp: { width: number; height: number }) {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: vp, deviceScaleFactor: 2 });
  page.on("console", (m) => m.type() === "error" && console.log(`[${name}]`, m.text().slice(0, 160)));
  await page.goto(base, { waitUntil: "networkidle" });
  const bal = await waitFunded(page);
  console.log(`[${name}] funded ${bal}`);
  if (name === "phone") {
    // open the first fixture that has prices
    await page.locator("nav[aria-label=Fixtures] button[aria-label^=Open]").first().click({ position: { x: 40, y: 30 } });
    await page.waitForTimeout(1500);
  }
  const scope = page.locator("article");
  const target = inplay ? scope.locator("section[aria-labelledby=gw] button[aria-pressed]:not([disabled])").first() : scope.locator("button[aria-pressed]:not([disabled])").first();
  await target.waitFor({ timeout: 20_000 });
  const label = await target.getAttribute("aria-label");
  await target.click();
  console.log(`[${name}] picked ${label}`);
  if (name === "phone") await page.getByRole("button", { name: /^Bet slip/ }).click();
  await page.screenshot({ path: `${out}/${name}-slip${inplay ? "-inplay" : ""}.png` });
  await page.getByRole("button", { name: /^Place bet/ }).first().click();
  const receipt = (name === "phone" ? page.locator("[role=status]", { hasText: /Bet placed|Not placed/ }) : page.locator("li", { hasText: /Bet placed|Not placed/ })).first();
  await receipt.waitFor({ timeout: 45_000 });
  const text = await receipt.innerText();
  console.log(`[${name}] ${text.replace(/\n/g, " | ")}`);
  await page.screenshot({ path: `${out}/${name}-placed${inplay ? "-inplay" : ""}.png` });
  await browser.close();
  if (!/Bet placed/.test(text)) throw new Error(`${name}: bet not placed`);
}

(async () => {
  await run("desktop", { width: 1440, height: 1000 });
  await run("phone", { width: 390, height: 844 });
  console.log("SMOKE PASSED");
  process.exit(0);
})().catch((e) => { console.error("SMOKE FAILED", e.message); process.exit(1); });
