/** Router UI smoke: slip shows the routed price + source tag; a Polymarket-priced single is booked and shown in My bets. */
import { chromium } from "playwright";
const base = process.argv[2] ?? "https://accana.vercel.app";
const out = process.argv[3] ?? "../.context/qa/shots";
(async () => {
  const b = await chromium.launch();
  let ok = false;
  for (const [name, vp] of [["desktop", { width: 1440, height: 1000 }], ["phone", { width: 390, height: 844 }]] as const) {
    const page = await b.newPage({ viewport: vp, deviceScaleFactor: 2 });
    const errs: string[] = [];
    page.on("pageerror", (e) => errs.push(e.message));
    await page.goto(base, { waitUntil: "load" });
    await page.waitForTimeout(6000); // guest wallet funded on first visit
    const rows = page.locator("nav[aria-label=Fixtures] div.group").filter({ has: page.locator("div.grid-cols-3 button[aria-pressed]:not([disabled])") });
    await rows.nth(0).locator("button[aria-pressed]:not([disabled])").nth(2).click();
    if (name === "phone") await page.locator("button.fixed.bg-flare").first().click(); // the slip bar opens the sheet
    await page.waitForTimeout(500);
    const scope = name === "phone" ? page.locator('[role=dialog][aria-label="Bet slip"]') : page.locator("aside").last();
    const input = scope.locator("input[inputmode=decimal]").first();
    await input.fill("10");
    const tagLoc = scope.locator("span.rounded-full", { hasText: /Best of both|Polymarket depth|Accana/ });
    await tagLoc.first().waitFor({ timeout: 20_000 });
    await page.waitForTimeout(800);
    const tag = await tagLoc.first().textContent();
    await page.screenshot({ path: `${out}/router-slip-${name}.png` });
    console.log(`${name}: slip tag "${tag}"`);
    if (name === "desktop") {
      await page.locator("aside").last().locator("button.bg-flare").last().click();
      await page.waitForSelector("text=/Bet placed|Not placed/", { timeout: 40_000 });
      const rc = await page.locator("text=/Bet placed|Not placed/").first().textContent();
      const detail = await page.locator("text=/Polymarket's order book|single on/").first().textContent().catch(() => "");
      console.log(`receipt: ${rc} | ${detail}`);
      await page.goto(base + "/#bets", { waitUntil: "load" });
      await page.waitForTimeout(5000);
      const single = await page.locator("text=Polymarket depth").count();
      await page.screenshot({ path: `${out}/router-mybets-${name}.png` });
      console.log(`My bets shows a Polymarket-depth single: ${single > 0}; page errors ${errs.length}`);
      ok = !!rc?.includes("Bet placed") && (single > 0 || !!detail?.includes("single on"));
    }
    await page.close();
  }
  await b.close();
  process.exit(ok ? 0 : 1);
})();
