/**
 * My bets with cash out, at desktop (1440) and phone (390), as a given synth wallet; also the
 * wallet menu with the "show chance of winning" setting on.
 *   npx tsx scripts/shot-cashout.ts <persona> [baseUrl] [outDir]
 */
import fs from "fs";
import os from "os";
import path from "path";
import bs58 from "bs58";
import { chromium } from "playwright";

(async () => {
  const persona = process.argv[2] ?? "cashout-2026-12-05";
  const base = process.argv[3] ?? "https://accana.vercel.app";
  const out = process.argv[4] ?? "../.context/shots";
  const secret = Uint8Array.from(JSON.parse(fs.readFileSync(path.join(os.homedir(), ".config/matchday/keys/synth", `${persona}.json`), "utf8")));
  const browser = await chromium.launch();
  for (const [name, vp] of [["desktop", { width: 1440, height: 1000 }], ["phone", { width: 390, height: 844 }]] as const) {
    const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 2 });
    await ctx.addInitScript(([k]) => {
      localStorage.setItem("accana-burner-v1", k);
      localStorage.setItem("accana-funded", "1");
      localStorage.setItem("accana-show-pct", "1");
    }, [bs58.encode(secret)]);
    const page = await ctx.newPage();
    page.on("console", (m) => m.type() === "error" && console.log(`[${name} console]`, m.text().slice(0, 200)));
    await page.goto(base + "/#bets", { waitUntil: "load" });
    await page.waitForSelector("text=Cash out", { timeout: 30_000 }).catch(() => console.log("no Cash out button found"));
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${out}/${name}-mybets-cashout.png`, fullPage: name === "phone" });
    // arm one cash out (first tap) to show the confirm state, without sending
    const btn = page.locator("button", { hasText: /^Cash out / }).first();
    if (await btn.count()) {
      await btn.click();
      await page.waitForTimeout(300);
      await btn.screenshot({ path: `${out}/${name}-cashout-confirm.png` }).catch(() => {});
    }
    // odds with the chance-of-winning setting on, and the wallet menu
    await page.goto(base + "/", { waitUntil: "load" });
    await page.waitForTimeout(4000);
    await page.locator("header button", { hasText: "mUSDC" }).first().click().catch(() => {});
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${out}/${name}-odds-pct.png` });
    console.log("saved", name);
    await ctx.close();
  }
  await browser.close();
})();
