/** Tier 1.5 phone QA (390 px): wallet menu → connect (in-wallet browser) → register sheet → handle in menu → My bets. */
import { Keypair, Transaction } from "@solana/web3.js";
import { chromium, type Page } from "playwright";

const base = process.argv[2] ?? "https://accana.vercel.app";
const out = process.argv[3] ?? "../.context/qa/shots";
const kp = Keypair.generate();
const ICON = "data:image/svg+xml;base64," + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" rx="6" fill="#FC7227"/></svg>').toString("base64");

async function mockWallet(page: Page) {
  await page.exposeFunction("mockSign", (bytes: number[]) => {
    const tx = Transaction.from(Buffer.from(bytes));
    tx.partialSign(kp);
    return Array.from(tx.serialize({ requireAllSignatures: false, verifySignatures: false }));
  });
  // a plain string (tsx rewrites inline functions with helpers the page doesn't have)
  const cfg = JSON.stringify({ address: kp.publicKey.toBase58(), pk: Array.from(kp.publicKey.toBytes()), icon: ICON });
  await page.addInitScript(`(() => {
    const c = ${cfg};
    const account = { address: c.address, publicKey: new Uint8Array(c.pk), chains: ["solana:devnet"], features: ["solana:signTransaction"] };
    const wallet = {
      version: "1.0.0", name: "Solflare", icon: c.icon, chains: ["solana:devnet", "solana:mainnet"], accounts: [],
      features: {
        "standard:connect": { version: "1.0.0", connect: async () => ({ accounts: [account] }) },
        "standard:disconnect": { version: "1.0.0", disconnect: async () => {} },
        "standard:events": { version: "1.0.0", on: () => () => {} },
        "solana:signTransaction": {
          version: "1.0.0", supportedTransactionVersions: ["legacy", 0],
          signTransaction: async (...inputs) => Promise.all(inputs.map(async (i) => ({ signedTransaction: new Uint8Array(await window.mockSign(Array.from(i.transaction))) }))),
        },
      },
    };
    const cb = ({ register }) => register(wallet);
    window.addEventListener("wallet-standard:app-ready", (e) => cb(e.detail));
    window.dispatchEvent(new CustomEvent("wallet-standard:register-wallet", { detail: cb }));
  })();`);
}

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const errs: string[] = [];
  page.on("pageerror", (e) => errs.push(e.message));
  page.on("console", (m) => m.type() === "error" && errs.push(m.text()));
  await mockWallet(page);
  await page.goto(base, { waitUntil: "load" });
  await page.waitForTimeout(4000);
  await page.locator("header button", { hasText: "mUSDC" }).first().click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${out}/p-menu-guest.png` });
  await page.locator("button", { hasText: "Connect Solflare" }).click();
  await page.waitForSelector("text=Create your account", { timeout: 20_000 });
  const h = `qp_${kp.publicKey.toBase58().slice(0, 8).toLowerCase().replace(/[^a-z0-9]/g, "x")}`;
  await page.locator("input[placeholder=yourname]").fill(h);
  await page.waitForSelector("text=is free", { timeout: 10_000 });
  await page.locator("label", { hasText: "18 or over" }).locator("input").check();
  await page.locator("label", { hasText: "I accept the" }).locator("input").check();
  await page.locator("button", { hasText: "terms" }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/p-register.png` });
  // tap targets in the sheet (WCAG 44 px on phone)
  const small = await page.$$eval('[role=dialog] button, [role=dialog] input[type=checkbox]', (els) => els.map((e) => { const r = (e.closest("label") ?? e).getBoundingClientRect(); return { t: (e.textContent || e.getAttribute("aria-label") || e.tagName).trim().slice(0, 20), h: Math.round(r.height) }; }).filter((x) => x.h < 44));
  console.log("small targets in sheet:", JSON.stringify(small));
  await page.locator("button", { hasText: "Create account" }).last().click();
  await page.waitForSelector(`text=Welcome, @${h}`, { timeout: 40_000, state: "attached" });
  await page.waitForTimeout(2500);
  await page.locator("header button", { hasText: "mUSDC" }).first().click();
  await page.waitForTimeout(400);
  const menu = await page.locator("text=@" + h).count();
  await page.screenshot({ path: `${out}/p-menu-registered.png` });
  await page.keyboard.press("Escape");
  await page.goto(base + "/#bets", { waitUntil: "load" });
  await page.waitForTimeout(3000);
  await page.screenshot({ path: `${out}/p-mybets.png`, fullPage: true });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  console.log(`registered @${h}; handle in menu: ${menu > 0}; horizontal overflow: ${overflow}px; page errors: ${errs.length}`, errs.slice(0, 3));
  await browser.close();
  process.exit(menu > 0 && overflow <= 0 ? 0 : 1);
})();
