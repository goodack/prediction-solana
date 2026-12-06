/**
 * Guest → account smoke test: a guest bets, sees "Save your bets", then connects a (mock) Solflare;
 * My bets shows the guest's bets and moves the guest's test mUSDC to the wallet.
 *   npx tsx scripts/smoke-guest-link.ts [baseUrl] [outDir]
 */
import { Keypair, Transaction } from "@solana/web3.js";
import { chromium, type Page } from "playwright";

const base = process.argv[2] ?? "https://accana.vercel.app";
const out = process.argv[3] ?? "../.context/qa/shots";
const kp = Keypair.generate();
const ICON = "data:image/svg+xml;base64," + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" rx="6" fill="#FC7227"/></svg>').toString("base64");
const me = async (w: string) => (await fetch(`${base}/api/me?w=${w}`)).json();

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
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page.on("pageerror", (e) => console.log("[pageerror]", e.message));
  await mockWallet(page);
  await page.goto(base, { waitUntil: "load" });
  const guest = await page.waitForFunction(() => localStorage.getItem("accana-burner-v1")).then(() => page.evaluate(() => localStorage.getItem("accana-burner-v1")));
  const bs58 = (await import("bs58")).default;
  const guestPk = Keypair.fromSecretKey(bs58.decode(guest!)).publicKey.toBase58();
  console.log("guest", guestPk);
  let bal = 0;
  for (let i = 0; i < 30 && bal < 1; i++) {
    await page.waitForTimeout(2000);
    bal = (await me(guestPk)).usdc;
  }
  console.log("guest funded", bal);
  // guest bets 2 on the first open price
  const rows = page.locator("nav[aria-label=Fixtures] div.group").filter({ has: page.locator("div.grid-cols-3 button[aria-pressed]:not([disabled])") });
  await rows.nth(0).locator("button[aria-pressed]:not([disabled])").first().click();
  const slip = page.locator("aside").last();
  await slip.locator("input[inputmode=decimal]").first().fill("2");
  await page.waitForTimeout(800);
  await slip.locator("button.bg-flare").last().click();
  await page.waitForSelector("text=/Bet placed|Not placed/", { timeout: 40_000 });
  await page.waitForSelector("text=Save your bets", { timeout: 20_000 });
  console.log("nudge shown after the guest's first bet");
  await page.screenshot({ path: `${out}/nudge-desktop.png` });
  // connect the wallet → My bets shows the guest's bets + "Move … to Solflare"
  await page.locator("header button", { hasText: "mUSDC" }).first().click();
  await page.locator("button", { hasText: "Connect Solflare" }).click();
  await page.waitForSelector("text=Create your account", { timeout: 20_000 });
  await page.keyboard.press("Escape");
  await page.goto(base + "/#bets", { waitUntil: "load" });
  await page.waitForSelector("text=Your guest bets", { timeout: 30_000 });
  const moveBtn = page.locator("button", { hasText: /^Move .* to Solflare$/ });
  await moveBtn.waitFor({ timeout: 20_000 });
  await page.screenshot({ path: `${out}/guest-bets-desktop.png` });
  const before = (await me(kp.publicKey.toBase58())).usdc;
  await moveBtn.click();
  await page.waitForSelector("text=/Moved .* to Solflare/", { timeout: 40_000 });
  const after = (await me(kp.publicKey.toBase58())).usdc;
  const g = await me(guestPk);
  const guestBets = g.positions.length + g.accas.length; // routed singles can be Polymarket-priced tickets
  console.log(`wallet ${before} → ${after}; guest now ${g.usdc}; guest bets still listed: ${guestBets}`);
  await browser.close();
  process.exit(after > before && g.usdc < 0.01 && guestBets > 0 ? 0 : 1);
})();
