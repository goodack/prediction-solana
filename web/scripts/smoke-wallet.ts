/**
 * Wallet-connect smoke test: registers a mock "Solflare" through the Wallet Standard (the same
 * protocol real extensions use), signs with a Node keypair, connects via the wallet menu and places
 * a real devnet single through the relay. Desktop 1440 + phone 390 (menu screenshots).
 *   npx tsx scripts/smoke-wallet.ts [baseUrl] [outDir]
 */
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
    localStorage.setItem("accana-funded", "1");
  })();`);
}

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page.on("console", (m) => m.type() === "error" && console.log("[console]", m.text().slice(0, 200)));
  await mockWallet(page);
  await page.goto(base, { waitUntil: "load" });
  await page.waitForTimeout(4000);
  await page.locator("header button", { hasText: "mUSDC" }).first().click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/wallet-menu-guest-desktop.png` });
  await page.locator("button", { hasText: "Connect Solflare" }).click();
  await page.waitForTimeout(1500);
  console.log("connected as", kp.publicKey.toBase58());
  // funded automatically on first connect (faucet, else the house drip)
  let bal = 0;
  for (let i = 0; i < 30 && bal < 1; i++) {
    await page.waitForTimeout(2000);
    const me = await (await fetch(`${base}/api/me?w=${kp.publicKey.toBase58()}`)).json();
    bal = me.usdc;
  }
  console.log("balance", bal);
  // registration opens by itself for a new wallet: handle + 18+ + terms → saved on Solana
  const handle = `qa_${kp.publicKey.toBase58().slice(0, 8).toLowerCase().replace(/[^a-z0-9]/g, "x")}`;
  await page.waitForSelector("text=Create your account", { timeout: 15_000 });
  await page.screenshot({ path: `${out}/register-desktop.png` });
  await page.locator("input[placeholder=yourname]").fill(handle);
  await page.waitForSelector("text=is free", { timeout: 10_000 });
  await page.locator("label", { hasText: "18 or over" }).locator("input").check();
  await page.locator("label", { hasText: "I accept the" }).locator("input").check();
  await page.locator("button", { hasText: "Create account" }).last().click();
  await page.waitForSelector(`text=Welcome, @${handle}`, { timeout: 40_000 });
  const prof = (await (await fetch(`${base}/api/me?w=${kp.publicKey.toBase58()}`)).json()).profile;
  console.log("profile on-chain:", JSON.stringify(prof));
  if (prof?.handle !== handle || !prof.adult) throw new Error("profile not saved");
  await page.keyboard.press("Escape");
  await page.locator("header button", { hasText: "mUSDC" }).first().click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${out}/wallet-menu-connected-desktop.png` });
  await page.keyboard.press("Escape");
  // place a 2 mUSDC single
  const rows = page.locator("nav[aria-label=Fixtures] div.group").filter({ has: page.locator("div.grid-cols-3 button[aria-pressed]:not([disabled])") });
  await rows.nth(0).locator("button[aria-pressed]:not([disabled])").first().click();
  const slip = page.locator("aside").last();
  await slip.locator("input[inputmode=decimal]").first().fill("2");
  await page.waitForTimeout(800);
  await slip.locator("button.bg-flare").last().click();
  await page.waitForSelector("text=/Bet placed|Not placed/", { timeout: 40_000 });
  const receipt = await page.locator("text=/Bet placed|Not placed/").first().textContent();
  console.log("receipt:", receipt);
  const me = await (await fetch(`${base}/api/me?w=${kp.publicKey.toBase58()}`)).json();
  console.log("positions for the connected wallet:", me.positions.length);
  await page.screenshot({ path: `${out}/wallet-bet-desktop.png` });
  // phone: the guest menu shows "Open in Solflare / Phantom" when no wallet is injected
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148" });
  await phone.goto(base, { waitUntil: "load" });
  await phone.waitForTimeout(4000);
  await phone.locator("header button", { hasText: "mUSDC" }).first().click();
  await phone.waitForTimeout(500);
  console.log("phone deep links:", await phone.locator("a", { hasText: /Open in (Solflare|Phantom)/ }).count());
  await phone.screenshot({ path: `${out}/wallet-menu-phone.png` });
  await browser.close();
  process.exit(receipt?.includes("Bet placed") && me.positions.length > 0 ? 0 : 1);
})();
