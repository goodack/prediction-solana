/**
 * Auto-replay check (phone 390 + desktop 1440): the first /api/state is faked to have nothing live,
 * so the app must start or join a football replay and land the visitor on it.
 *   npx tsx scripts/smoke-autoreplay.ts [baseUrl] [outDir]
 */
import { chromium } from "playwright";

const base = process.argv[2] ?? "https://accana.vercel.app";
const out = process.argv[3] ?? "../.context/shots";

(async () => {
  const browser = await chromium.launch();
  for (const [name, vp] of [["desktop", { width: 1440, height: 1000 }], ["phone", { width: 390, height: 844 }]] as const) {
    const page = await browser.newPage({ viewport: vp, deviceScaleFactor: name === "phone" ? 2 : 1 });
    let first = true;
    await page.route("**/api/state", async (route) => {
      const res = await route.fetch();
      const j = await res.json();
      if (first) {
        first = false;
        j.fixtures = j.fixtures.filter((f: { phase: string }) => !["1H", "2H", "HT", "live"].includes(f.phase));
      }
      await route.fulfill({ response: res, json: j });
    });
    await page.goto(base, { waitUntil: "load" });
    await page.waitForFunction(() => location.hash.startsWith("#m=R"), null, { timeout: 30_000 });
    const hash = await page.evaluate(() => location.hash);
    const note = name === "phone" ? page.locator("[role=status]", { hasText: "Nothing's live right now" }) : page.locator("li", { hasText: "Nothing's live right now" });
    await note.first().waitFor({ timeout: 10_000 });
    await page.locator("section[aria-labelledby=gw]").waitFor({ timeout: 15_000 });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${out}/autoreplay-${name}.png` });
    console.log(`[${name}] landed on ${decodeURIComponent(hash)}`);
    await page.unrouteAll({ behavior: "ignoreErrors" });
    await page.close();
  }
  await browser.close();
  console.log("AUTOREPLAY PASSED");
  process.exit(0);
})().catch((e) => { console.error("AUTOREPLAY FAILED", e.message); process.exit(1); });
