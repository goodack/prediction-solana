/** Screenshots at phone (390) and desktop (1440): npx tsx scripts/shots.ts [baseUrl] [outDir] [hash] */
import { chromium } from "playwright";

(async () => {
  const base = process.argv[2] ?? "http://localhost:3100";
  const out = process.argv[3] ?? "../.context/shots";
  const hash = process.argv[4] ?? "";
  const browser = await chromium.launch();
  for (const [name, vp] of [["desktop", { width: 1440, height: 1000 }], ["phone", { width: 390, height: 844 }]] as const) {
    const page = await browser.newPage({ viewport: vp, deviceScaleFactor: name === "phone" ? 2 : 1 });
    page.on("console", (m) => m.type() === "error" && console.log(`[${name} console]`, m.text().slice(0, 200)));
    await page.goto(base + "/" + hash, { waitUntil: "networkidle" });
    await page.waitForTimeout(3500);
    await page.screenshot({ path: `${out}/${name}${hash ? "-" + hash.replace(/[^a-z0-9]/gi, "") : ""}.png`, fullPage: name === "desktop" ? false : true });
    console.log("saved", name);
    await page.close();
  }
  await browser.close();
})();
