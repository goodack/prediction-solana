// Step 4b: can market.authority be a PDA of ANOTHER program (i.e. can our Anchor program create /
// LP / resolve pm-AMM markets via CPI)? Uses cpi-proxy/ (a 20-line native program that forwards any
// pm-AMM instruction and signs as PDA ["house"] via invoke_signed). Local fork only.
// Instructions are built with the SDK's raw builders (client.ix.*) with authority/signer = the PDA.
const {
  PublicKey, Transaction, TransactionInstruction, SystemProgram, ComputeBudgetProgram, LAMPORTS_PER_SOL,
} = require("@solana/web3.js");
const { getOrCreateAssociatedTokenAccount, mintTo, createAssociatedTokenAccountIdempotentInstruction, getAssociatedTokenAddressSync } = require("@solana/spl-token");
const { mapAnchorError } = require("@pm-amm/sdk");
const { randomBytes } = require("crypto");
const L = require("./lib.cjs");

const PROXY = new PublicKey(process.env.PROXY || "iHfYu9zmxKBsq2REajC633T85qtjTmPNJZAmyJ2jLqE");
const [HOUSE, BUMP] = PublicKey.findProgramAddressSync([Buffer.from("house")], PROXY);


// SDK gotcha: client.ix.depositLiquidity / claimLpResiduals / claimWinnings call getAssociatedTokenAddress(mint, signer)
// WITHOUT allowOwnerOffCurve, so they throw TokenOwnerOffCurveError for a PDA signer. Build them via the raw
// Anchor program instead (in a real Anchor wrapper you'd do the CPI in Rust anyway).
const { BN } = require("@anchor-lang/core");
const { TOKEN_PROGRAM_ID } = require("@solana/spl-token");
const ata = (mint, owner) => getAssociatedTokenAddressSync(mint, owner, true);
const pdaIx = {
  deposit: (c, market, amount) => c.program.methods.depositLiquidity(new BN(amount)).accountsPartial({
    signer: HOUSE, market, collateralMint: L.USDC_MINT, vault: c.marketVault(market), userCollateral: ata(L.USDC_MINT, HOUSE),
    lpPosition: c.lpPosition(market, HOUSE), systemProgram: SystemProgram.programId, tokenProgram: TOKEN_PROGRAM_ID }).instruction(),
  residuals: (c, market) => c.program.methods.claimLpResiduals().accountsPartial({
    signer: HOUSE, market, yesMint: c.yesMint(market), noMint: c.noMint(market), lpPosition: c.lpPosition(market, HOUSE),
    userYes: ata(c.yesMint(market), HOUSE), userNo: ata(c.noMint(market), HOUSE), tokenProgram: TOKEN_PROGRAM_ID }).instruction(),
  claim: (c, market) => c.program.methods.claimWinnings(new BN(1)).accountsPartial({
    signer: HOUSE, market, yesMint: c.yesMint(market), noMint: c.noMint(market), collateralMint: L.USDC_MINT, vault: c.marketVault(market),
    userYes: ata(c.yesMint(market), HOUSE), userNo: ata(c.noMint(market), HOUSE), userCollateral: ata(L.USDC_MINT, HOUSE), tokenProgram: TOKEN_PROGRAM_ID }).instruction(),
};

function wrap(ix) {
  // the PDA must not be marked signer at the outer level (nobody holds its key)
  const keys = [{ pubkey: ix.programId, isSigner: false, isWritable: false }, ...ix.keys.map((k) => ({ ...k, isSigner: k.pubkey.equals(HOUSE) ? false : k.isSigner }))];
  return new TransactionInstruction({ programId: PROXY, keys, data: Buffer.concat([Buffer.from([BUMP]), ix.data]) });
}

(async () => {
  const payer = L.loadKp("builder-wallet.json");
  const player = L.loadKp("player-wallet.json");
  await L.ensureFunds(payer, { usdc: 2000 });
  await L.ensureFunds(player);
  const bc = L.clientFor(payer); // used only to build ixs + pay fees
  const pc = L.clientFor(player);
  const send = async (label, ixs) => {
    const tx = new Transaction().add(ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 }), ...ixs);
    try {
      const sig = await require("@solana/web3.js").sendAndConfirmTransaction(L.conn, tx, [payer]);
      const info = await L.txInfo(sig);
      console.log(`${label}: OK CU=${info.cu} sig=${sig}`);
      return sig;
    } catch (e) {
      console.log(`${label}: FAIL ${JSON.stringify(mapAnchorError(e)) || e.message}`);
      if (e.logs) console.log("   " + e.logs.slice(-6).join("\n   "));
      throw e;
    }
  };
  console.log("house PDA", HOUSE.toBase58(), "bump", BUMP, "(derived from proxy program", PROXY.toBase58() + ")");

  // fund the PDA with SOL (it stays System-owned, which is what `payer = authority` needs) + mUSDC
  await send("fund PDA 2 SOL", [SystemProgram.transfer({ fromPubkey: payer.publicKey, toPubkey: HOUSE, lamports: 2 * LAMPORTS_PER_SOL })]);
  const houseAta = await getOrCreateAssociatedTokenAccount(L.conn, payer, L.USDC_MINT, HOUSE, true);
  await mintTo(L.conn, payer, L.USDC_MINT, houseAta.address, payer, 500e6);

  const marketId = randomBytes(6).readUIntLE(0, 6);
  const market = bc.marketPda(marketId);
  const endTs = (await L.chainNow()) + 305;
  await send("CPI initialize_market (authority=PDA)", [wrap(await bc.ix.initializeMarket({ authority: HOUSE, marketId, endTs, name: "PDA-owned market", initialPriceBps: 3000 }))]);
  const m = await bc.fetchMarket(market);
  console.log("  market.authority =", m.authority.toBase58(), m.authority.equals(HOUSE) ? "(== PDA)" : "(!!)");
  await send("CPI deposit_liquidity 100 (LP=PDA)", [wrap(await pdaIx.deposit(bc, market, 100e6))]);
  console.log("  price", (L.exactPrice(await bc.fetchMarket(market)) * 100).toFixed(2) + "%");

  // a user swap: creator fee should go to the PDA's ATA (SDK derives it with allowOwnerOffCurve)
  const before = await L.usdcBal(HOUSE);
  await pc.send.swap(market, "usdcToYes", 20e6, 0);
  console.log(`  player swap 20 -> creator(PDA) fee received ${((await L.usdcBal(HOUSE)) - before).toFixed(6)} (expect 0.2)`);

  // composability: a pm-AMM swap built with ix.swap inside a tx with other instructions (our "bet slip" tx)
  // stand-in for "another program's ix in the same tx" (Memo is not cloned on the local fork)
  const memo = SystemProgram.transfer({ fromPubkey: player.publicKey, toPubkey: HOUSE, lamports: 1000 });
  const swapIx = await pc.ix.swap({ signer: player.publicKey, market, direction: "usdcToNo", amountIn: 5e6, minOutput: 0, creatorAuthority: HOUSE });
  const tx = new Transaction().add(ComputeBudgetProgram.setComputeUnitLimit({ units: 1_400_000 }), memo, swapIx);
  const sig = await require("@solana/web3.js").sendAndConfirmTransaction(L.conn, tx, [player]);
  console.log(`  composed tx [CU budget, system transfer, ix.swap] OK sig=${sig} CU=${(await L.txInfo(sig)).cu}`);

  const wait = endTs - (await L.chainNow()) + 2;
  console.log(`waiting ${wait}s for expiry...`);
  await L.sleep(wait * 1000);
  await send("CPI resolve_market NO (signer=PDA)", [wrap(await bc.ix.resolveMarket({ signer: HOUSE, market, side: "no" }))]);
  // LP path for the PDA: claim_lp_residuals -> claim_winnings (needs PDA YES/NO ATAs)
  const ataIxs = [bc.yesMint(market), bc.noMint(market)].map((mint) => createAssociatedTokenAccountIdempotentInstruction(payer.publicKey, getAssociatedTokenAddressSync(mint, HOUSE, true), HOUSE, mint));
  const b0 = await L.usdcBal(HOUSE);
  await send("CPI claim_lp_residuals + claim_winnings (PDA)", [...ataIxs, wrap(await pdaIx.residuals(bc, market)), wrap(await pdaIx.claim(bc, market))]);
  console.log(`  PDA LP recovered ${((await L.usdcBal(HOUSE)) - b0).toFixed(6)} mUSDC of 100 deposited (player lost on YES)`);
})().catch((e) => { console.error(e.message || e); process.exit(1); });
