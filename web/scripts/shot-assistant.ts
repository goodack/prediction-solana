/**
 * Screenshots of "Connect your assistant" at desktop (1440) and phone (390).
 *   npx tsx scripts/shot-assistant.ts [baseUrl] [outDir] [walletKeyFile]
 * With a key file, the browser's burner is that wallet (so the preview shows its real picks).
 */
import { chromium, type Page } from "playwright";
import { readFileSync } from "fs";
import bs58 from "bs58";

const base = process.argv[2] ?? "http://localhost:3077";
const out = process.argv[3] ?? "../.context/assistant";
const tag = process.env.SAMPLE === "1" ? "-sample" : "";
const keyFile = process.argv[4];
// SAMPLE=1: the preview shows a mid-match sample (an acca in play) instead of the wallet's real picks
const SAMPLE = process.env.SAMPLE === "1"
  ? {
      summary: "2 open picks paying up to 34.60 mUSDC (singles worth 6.10 now). 3-leg acca at 5.80: 1 of 3 legs won, 2 to play. Live now: Everton 2-1 Fulham (75').",
      open: [
        { type: "acca", name: "3-leg acca", progress: "1 of 3 legs won, 2 to play" },
        { type: "single", pick: "Everton to win", match: { match: "Everton v Fulham" }, chance: 81, state: "open" },
      ],
    }
  : null;
const secret = keyFile ? bs58.encode(Uint8Array.from(JSON.parse(readFileSync(keyFile, "utf8")))) : null;

async function open(page: Page) {
  await page.goto(base + "/#bets", { waitUntil: "load" });
  await page.getByRole("button", { name: "Connect your assistant" }).first().click();
  await page.getByRole("dialog").waitFor();
  await page.waitForTimeout(2500);
}

(async () => {
  const browser = await chromium.launch();
  for (const [name, vp] of [["desktop", { width: 1440, height: 960 }], ["phone", { width: 390, height: 844 }]] as const) {
    const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 2 });
    await ctx.addInitScript(
      ([s]) => {
        sessionStorage.setItem("accana-auto-replay", "1");
        localStorage.setItem("accana-funded", "1");
        if (s) localStorage.setItem("accana-burner-v1", s);
      },
      [secret],
    );
    const page = await ctx.newPage();
    if (SAMPLE)
      await page.route("**/api/agent/picks**", async (r) => {
        const real = await (await r.fetch()).json();
        await r.fulfill({ json: { ...real, ...SAMPLE } });
      });
    page.on("console", (m) => m.type() === "error" && console.log(`[${name}]`, m.text().slice(0, 200)));
    await page.goto(base + "/#bets", { waitUntil: "load" });
    await page.waitForTimeout(3000);
    await page.screenshot({ path: `${out}/${name}-mypicks${tag}.png` });
    await open(page);
    await page.screenshot({ path: `${out}/${name}-prompt${tag}.png` });
    await page.getByRole("tab", { name: "Add a connector" }).click();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${out}/${name}-connector${tag}.png` });
    if (name === "phone") {
      await page.getByRole("dialog").evaluate((d) => d.scrollTo(0, d.scrollHeight));
      await page.waitForTimeout(300);
      await page.screenshot({ path: `${out}/${name}-preview${tag}.png` });
    }
    console.log("saved", name);
    await ctx.close();
  }
  await browser.close();
})();
