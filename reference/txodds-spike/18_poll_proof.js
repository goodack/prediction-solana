// Poll stat-validation-v4 for a fresh game_finalised record; report when the proof is served and when its 5-min root is on-chain.
const axios = require("axios"); const a = require("../_keys/txline-auth.json");
const { Connection, PublicKey } = require("@solana/web3.js");
const api = axios.create({ baseURL: "https://txline-dev.txodds.com/api", headers: { Authorization: `Bearer ${a.jwt}`, "X-Api-Token": a.apiToken } });
const [fixtureId, seq, finTs] = process.argv.slice(2).map(Number);
const conn = new Connection("https://api.devnet.solana.com"); const pid = new PublicKey("6pW64gN1s2uqjHkn1unFeEjAwJkPGHoppGvS715wyP2J");
(async () => {
  for (let i = 0; i < 40; i++) {
    const t = Date.now();
    try {
      const { data } = await api.get(`/scores/stat-validation-v4?fixtureId=${fixtureId}&seq=${seq}&statKeys=1,2`);
      const ts = data.payload.ts, day = Math.floor(ts / 86400000), slot = Math.floor((ts % 86400000) / 300000);
      const b = Buffer.alloc(2); b.writeUInt16LE(day);
      const [pda] = PublicKey.findProgramAddressSync([Buffer.from("daily_scores_roots"), b], pid);
      const acc = await conn.getAccountInfo(pda); const root = acc?.data.subarray(16 + slot * 32, 16 + slot * 32 + 32);
      const onChain = root && root.some((x) => x);
      console.log(`${new Date(t).toISOString()} proof served (payload.ts=${new Date(ts).toISOString()}, slot ${slot}) root on-chain=${onChain}  [+${((t - finTs) / 1000).toFixed(0)}s after game_finalised Ts]`);
      if (onChain) return;
    } catch (e) { console.log(`${new Date(t).toISOString()} not yet: ${e.response?.status} ${JSON.stringify(e.response?.data).slice(0, 120)}  [+${((t - finTs) / 1000).toFixed(0)}s]`); }
    await new Promise((r) => setTimeout(r, 30000));
  }
})();
