/** Screenshot the bet slip with N picks from different matches: npx tsx scripts/shot-slip.ts [base] [out] [n] */
import { chromium } from "playwright";
(async () => {
  const base = process.argv[2] ?? "http://localhost:3100";
  const out = process.argv[3] ?? "../.context/shots";
  const n = Number(process.argv[4] ?? 4);
  const browser = await chromium.launch();
  for (const [name, vp] of [["desktop", { width: 1440, height: 2000 }], ["phone", { width: 390, height: 844 }]] as const) {
    const page = await browser.newPage({ viewport: vp, deviceScaleFactor: 2 });
    await page.goto(base, { waitUntil: "networkidle" });
    await page.waitForTimeout(3000);
    const rows = page.locator("nav[aria-label=Fixtures] div.group").filter({ has: page.locator("div.grid-cols-3 button[aria-pressed]:not([disabled])") });
    for (let i = 0; i < n; i++) await rows.nth(i).locator("div.grid-cols-3 button[aria-pressed]:not([disabled])").nth(i % 3).click();
    if (name === "phone") await page.getByRole("button", { name: /^Bet slip/ }).click();
    await page.locator("section[aria-label=Multiples]").getByText(/Locked for/).waitFor({ timeout: 20_000 }).catch(() => {});
    await page.waitForTimeout(800);
    if (name === "phone") await page.locator("[role=dialog]").screenshot({ path: `${out}/${name}-slip-multiples.png` });
    else await page.screenshot({ path: `${out}/${name}-slip-multiples.png` });
    console.log("saved", name);
    await page.close();
  }
  await browser.close();
  process.exit(0);
})();
