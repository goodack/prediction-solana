"use client";
/**
 * One signer for every way into Accana: the guest (browser) wallet, a connected wallet
 * (Wallet Standard: Solflare, Phantom, Backpack…) and, later, an embedded wallet. Transactions are
 * always built by our server with the house as fee payer; the signer only adds the user's signature.
 */
import { Keypair, PublicKey, Transaction } from "@solana/web3.js";
import { getWallets } from "@wallet-standard/app";
import type { Wallet, WalletAccount } from "@wallet-standard/base";
import { StandardConnect, StandardDisconnect, type StandardConnectFeature, type StandardDisconnectFeature } from "@wallet-standard/features";
import { SolanaSignTransaction, type SolanaSignTransactionFeature } from "@solana/wallet-standard-features";

export interface AppSigner {
  publicKey: PublicKey;
  kind: "guest" | "wallet";
  /** "Guest wallet", "Solflare", "Phantom"… */
  label: string;
  icon?: string;
  sign(tx: Transaction): Promise<Transaction>;
}

export function guestSigner(kp: Keypair): AppSigner {
  return {
    publicKey: kp.publicKey,
    kind: "guest",
    label: "Guest wallet",
    async sign(tx) {
      tx.partialSign(kp);
      return tx;
    },
  };
}

const CHAIN = "solana:devnet" as const;
/** Listed first wherever wallets appear (Solflare judges the main track), then by popularity. */
const ORDER = ["Solflare", "Phantom", "Backpack"];

function usable(w: Wallet): boolean {
  return StandardConnect in w.features && SolanaSignTransaction in w.features && w.chains.some((c) => c.startsWith("solana:"));
}

/** Wallets installed in this browser that can sign Solana transactions, Solflare first. */
export function installedWallets(): Wallet[] {
  if (typeof window === "undefined") return [];
  const rank = (w: Wallet) => {
    const i = ORDER.findIndex((n) => w.name.toLowerCase().includes(n.toLowerCase()));
    return i < 0 ? ORDER.length : i;
  };
  return getWallets()
    .get()
    .filter(usable)
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}

/** Re-render when a wallet registers late (extensions inject after page load). */
export function onWalletsChange(cb: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const w = getWallets();
  const a = w.on("register", cb);
  const b = w.on("unregister", cb);
  return () => {
    a();
    b();
  };
}

function walletSigner(w: Wallet, account: WalletAccount): AppSigner {
  const feature = (w.features as SolanaSignTransactionFeature)[SolanaSignTransaction];
  return {
    publicKey: new PublicKey(account.address),
    kind: "wallet",
    label: w.name,
    icon: w.icon,
    async sign(tx) {
      const bytes = tx.serialize({ requireAllSignatures: false, verifySignatures: false });
      const [out] = await feature.signTransaction({ account, transaction: new Uint8Array(bytes), chain: CHAIN });
      const signed = Transaction.from(out.signedTransaction);
      // The house built this exact message (and co-signs it); a wallet that rewrites it
      // (extra instructions, new fee payer) would be refused by the relay anyway: say why here.
      if (!signed.serializeMessage().equals(tx.serializeMessage())) throw new Error(`${w.name} changed the transaction: try again, or use another wallet`);
      return signed;
    },
  };
}

/** Ask the wallet to connect (silent: only if the user already approved this site). */
export async function connectWallet(w: Wallet, silent = false): Promise<AppSigner | null> {
  const { accounts } = await (w.features as StandardConnectFeature)[StandardConnect].connect(silent ? { silent: true } : undefined);
  const account = accounts.find((a) => a.chains.some((c) => c.startsWith("solana:"))) ?? accounts[0];
  return account ? walletSigner(w, account) : null;
}

export async function disconnectWallet(w: Wallet | undefined) {
  const f = w && (w.features as Partial<StandardDisconnectFeature>)[StandardDisconnect];
  await f?.disconnect().catch(() => {});
}

/** Open this site inside a mobile wallet's browser (phones have no extensions). */
export function mobileWalletLinks(url: string): { name: string; href: string }[] {
  const u = encodeURIComponent(url);
  const ref = encodeURIComponent(new URL(url).origin);
  return [
    { name: "Solflare", href: `https://solflare.com/ul/v1/browse/${u}?ref=${ref}` },
    { name: "Phantom", href: `https://phantom.app/ul/browse/${u}?ref=${ref}` },
  ];
}

export const WALLET_KEY = "accana-wallet"; // name of the last connected wallet
