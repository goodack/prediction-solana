// Step 6b: workaround for burners with 0 SOL (faucet SOL drip off): our backend ("relayer" = builder
// wallet) is the tx fee payer AND pays the ATA rent; the burner only signs as the swap `signer`.
// Built from raw SDK ix builders (client.ix.swap), which do not add ATAs/CU themselves.
const fs = require("fs");
const bs58 = require("bs58").default || require("bs58");
const { Keypair, PublicKey, Transaction, ComputeBudgetProgram } = require("@solana/web3.js");
const { createAssociatedTokenAccountIdempotentInstruction, getAssociatedTokenAddressSync } = require("@solana/spl-token");
const L = require("./lib.cjs");

(async () => {
  const relayer = L.loadKp("builder-wallet.json");
  const burner = Keypair.fromSecretKey(bs58.decode(JSON.parse(fs.readFileSync(__dirname + "/burner-store.json", "utf8"))["pm-amm-burner"]));
  const market = new PublicKey(process.env.MARKET || "PE8KK32ypgQpP62RKU7ManjGpRUqCHceY1KHW6zRc6q");
  const bc = L.clientFor(relayer);
  const m = await bc.fetchMarket(market);
  console.log("burner", burner.publicKey.toBase58(), "SOL", (await L.conn.getBalance(burner.publicKey)) / 1e9, "mUSDC", await L.usdcBal(burner.publicKey));
  const atas = [bc.yesMint(market), bc.noMint(market)].map((mint) =>
    createAssociatedTokenAccountIdempotentInstruction(relayer.publicKey, getAssociatedTokenAddressSync(mint, burner.publicKey), burner.publicKey, mint));
  const swapIx = await bc.ix.swap({ signer: burner.publicKey, market, direction: "usdcToYes", amountIn: 2_000_000, minOutput: 0, creatorAuthority: m.authority });
  const tx = new Transaction().add(ComputeBudgetProgram.setComputeUnitLimit({ units: 1_000_000 }), ...atas, swapIx);
  tx.feePayer = relayer.publicKey;
  tx.recentBlockhash = (await L.conn.getLatestBlockhash()).blockhash;
  tx.partialSign(relayer); // in prod: backend signs after the browser burner signs
  tx.partialSign(burner);
  const t = Date.now();
  const sig = await L.conn.sendRawTransaction(tx.serialize());
  await L.conn.confirmTransaction(sig, "confirmed");
  const info = await L.txInfo(sig);
  console.log(`relayed burner swap OK ${Date.now() - t}ms CU=${info.cu} sig=${sig} ${L.explorer(sig)}`);
  console.log("burner after: SOL", (await L.conn.getBalance(burner.publicKey)) / 1e9, "YES", await L.tokenBal(bc.yesMint(market), burner.publicKey));
})().catch((e) => { console.error(String(e.message || e).slice(0, 400)); process.exit(1); });
