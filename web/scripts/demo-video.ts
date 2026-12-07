/**
 * Record a captioned product demo from a live replay (1440×900), then cut out the waiting:
 *   npx tsx scripts/demo-video.ts [baseUrl] [outDir] [league=nfl]
 * Journey: start a replay → live odds → in-play bet through the 5 s delay → a score suspends the
 * market on-chain → it reopens at the new price → the suspension log. Writes demo.mp4 + marks.json.
 */
import { chromium, type Page } from "playwright";
import { execFileSync } from "child_process";
import fs from "fs";
import path from "path";

const base = process.argv[2] ?? "https://accana.vercel.app";
const out = path.resolve(process.argv[3] ?? "../.context/video");
const league = (process.argv[4] ?? "nfl").toUpperCase();
fs.mkdirSync(out, { recursive: true });

const t0 = Date.now();
const marks: Record<string, number> = {};
const mark = (k: string) => (marks[k] = (Date.now() - t0) / 1000);

async function chrome(page: Page) {
  await page.addStyleTag({
    content: `#demo-cursor{position:fixed;z-index:99999;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;background:rgba(255,90,31,.85);box-shadow:0 0 0 4px rgba(255,90,31,.25);pointer-events:none;transition:transform .12s}
#demo-cursor.down{transform:scale(.7)}
#demo-cap{position:fixed;z-index:99998;left:50%;bottom:28px;transform:translateX(-50%);max-width:900px;padding:14px 22px;border-radius:14px;background:rgba(10,14,19,.92);color:#F3EFE6;font:600 22px/1.3 var(--font-plex),sans-serif;box-shadow:0 0 0 1px rgba(255,255,255,.08);text-align:center;transition:opacity .3s}`,
  });
  await page.evaluate(() => {
    const c = document.createElement("div");
    c.id = "demo-cursor";
    document.body.appendChild(c);
    document.addEventListener("mousemove", (e) => { c.style.left = e.clientX + "px"; c.style.top = e.clientY + "px"; });
    document.addEventListener("mousedown", () => c.classList.add("down"));
    document.addEventListener("mouseup", () => c.classList.remove("down"));
  });
}
async function caption(page: Page, text: string) {
  await page.evaluate((t) => {
    let el = document.getElementById("demo-cap");
    if (!el) { el = document.createElement("div"); el.id = "demo-cap"; document.body.appendChild(el); }
    el.textContent = t;
  }, text);
}
async function glide(page: Page, sel: ReturnType<Page["locator"]>) {
  const b = await sel.boundingBox();
  if (b) await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 25 });
  await page.waitForTimeout(300);
}

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, recordVideo: { dir: out, size: { width: 1440, height: 900 } } });
  const page = await ctx.newPage();
  await page.goto(base, { waitUntil: "load" });
  await chrome(page);
  for (let i = 0; i < 40; i++) {
    const n = Number((await page.locator("header button:has-text('mUSDC')").first().innerText().catch(() => "")).replace(/[^0-9.]/g, ""));
    if (n > 10) break;
    await page.waitForTimeout(1000);
  }
  mark("home");
  await caption(page, "Accana: sports betting on Solana, where the community is the house");
  await page.mouse.move(700, 400);
  await page.waitForTimeout(3500);

  await caption(page, `No game on right now? Replay a recent ${league} game at full in-play speed`);
  const launch = page.getByRole("button", { name: new RegExp(`^${league} (replay|live)$`) }).first();
  await glide(page, launch);
  await page.waitForTimeout(1200);
  await launch.click();
  const block = page.locator("section[aria-labelledby=lw]");
  const price = block.locator("button[aria-pressed]:not([disabled])").first();
  await price.waitFor({ timeout: 90_000 });
  await page.waitForTimeout(800);
  await chrome(page).catch(() => {});
  mark("odds");
  await caption(page, "Live odds from the first play. Each price is a PREDICT pm-AMM market, backed by the pool");
  await page.waitForTimeout(4500);

  await caption(page, "Back a team in play");
  await glide(page, price);
  await price.click();
  await page.waitForTimeout(1200);
  const place = page.getByRole("button", { name: /^Place bet/ }).first();
  await glide(page, place);
  await caption(page, "Every in-play bet waits 5 seconds and is refused if the score changes");
  await place.click();
  const receipt = page.locator("li", { hasText: /Bet placed|Not placed/ }).first();
  await receipt.waitFor({ timeout: 45_000 });
  mark("bet");
  await caption(page, (await receipt.innerText()).includes("Bet placed") ? "Bet placed on-chain" : "Refused by the bet delay: the protection working");
  await page.waitForTimeout(3000);

  await caption(page, "Now watch: when anyone scores, the market is suspended on-chain");
  await page.mouse.move(700, 520, { steps: 20 });
  await block.locator("text=Suspended").first().waitFor({ timeout: 12 * 60_000 });
  mark("suspended");
  await caption(page, "Score. The house withdraws its liquidity on Solana: nobody can bet on stale odds");
  await page.waitForTimeout(6000);
  await caption(page, "…then a fresh market opens at the new price");
  await price.waitFor({ timeout: 90_000 });
  mark("reopened");
  await page.waitForTimeout(5000);

  await page.goto(base + "/proof", { waitUntil: "load", timeout: 60_000 });
  await chrome(page);
  mark("proof");
  await caption(page, "The suspension log: every suspension, the play that caused it, and its Solana transaction");
  await page.waitForTimeout(3500);
  for (let i = 0; i < 12; i++) {
    await page.mouse.wheel(0, 70);
    await page.waitForTimeout(250);
  }
  await page.waitForTimeout(3000);
  mark("end");
  const video = page.video();
  await ctx.close();
  await browser.close();
  const raw = await video!.path();
  fs.writeFileSync(path.join(out, "marks.json"), JSON.stringify(marks, null, 2));
  console.log("marks", marks, "raw", raw);

  // keep: intro → bet, the suspension and reopening, the log
  const segs: [number, number][] = [
    [Math.max(0, marks.home - 0.5), marks.bet + 3.5],
    [Math.max(marks.bet + 3.5, marks.suspended - 4), marks.reopened + 5],
    [marks.proof, marks.end],
  ];
  const parts = segs.map(([a, b], i) => {
    const f = path.join(out, `part${i}.mp4`);
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-ss", a.toFixed(2), "-to", b.toFixed(2), "-i", raw, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-r", "30", "-crf", "20", f]);
    return f;
  });
  fs.writeFileSync(path.join(out, "list.txt"), parts.map((p) => `file '${p}'`).join("\n"));
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", path.join(out, "list.txt"), "-c", "copy", path.join(out, "demo.mp4")]);
  console.log("wrote", path.join(out, "demo.mp4"));
  process.exit(0);
})().catch((e) => { console.error("DEMO FAILED", e); process.exit(1); });
