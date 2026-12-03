// One-shot live check once the devnet wallet has ~0.05 SOL.
// Run: cd .context/spikes/txodds/run && TOKEN_MINT_ADDRESS=4Zao8ocPhmMgq7PdsYWyxvqySMGx7xb9cMftPMkEokRG ANCHOR_PROVIDER_URL=https://api.devnet.solana.com ANCHOR_WALLET=_keys/devnet-wallet.json npx ts-node spike/10_live_check.ts
// 1) free-tier subscribe (service level 1, 4 weeks) + activate API token (cached in _keys/txline-auth.json)
// 2) fixtures-schedule: EPL (CompetitionId 8) + NFL (500001) for the 5-8 Dec window
// 3) most recent finished EPL/NFL fixture: historical scores, action types, game_finalised record, stat-validation-v4 proof, booking quote
import * as fs from "fs";
import TxoracleJson from "../examples/devnet/idl/txoracle.json";
import * as users from "../examples/devnet/common/users";
import { address, createSolanaRpc } from "@solana/kit";

const AUTH = "_keys/txline-auth.json";
const COMPS: Record<number, string> = { 8: "EPL", 500001: "NFL", 33: "MLS", 10: "UCL", 7: "LaLiga" };
const iso = (ms: number) => new Date(ms).toISOString().replace(".000Z", "Z");

async function main() {
  const rpc = createSolanaRpc(process.env.ANCHOR_PROVIDER_URL || "https://api.devnet.solana.com");
  const programId = address((TxoracleJson as any).address);
  const cached = fs.existsSync(AUTH) ? JSON.parse(fs.readFileSync(AUTH, "utf8")) : {};
  const user = await users.setupUser("spike", process.env.ANCHOR_WALLET!, address(process.env.TOKEN_MINT_ADDRESS!), rpc, programId, 1, 4, [], cached.jwt, cached.apiToken);
  const st = users.userAuthMap.get("spike")!;
  fs.writeFileSync(AUTH, JSON.stringify({ jwt: st.jwt, apiToken: st.apiToken, wallet: user.user.address, at: new Date().toISOString() }));
  users.authState.jwt = st.jwt; users.authState.apiToken = st.apiToken;
  const get = async (url: string) => (await users.apiClient.get(url)).data;

  const now = Date.now();
  const sched: any[] = await get(`/fixtures-schedule?afterTs=${now - 13 * 86400000}&beforeTs=${Date.UTC(2026, 11, 16)}`);
  console.log(`\nfixtures-schedule: ${sched.length} bookable fixtures; by competition:`,
    Object.entries(sched.reduce((a: any, f: any) => ((a[f.CompetitionId] = (a[f.CompetitionId] || 0) + 1), a), {})).map(([k, v]) => `${COMPS[+k] || k}:${v}`).join(" "));
  const wknd = sched.filter((f) => COMPS[f.CompetitionId] && f.StartTime >= Date.UTC(2026, 11, 2) && f.StartTime < Date.UTC(2026, 11, 16));
  console.log(`\n2-15 Dec EPL/NFL/MLS/UCL/LaLiga fixtures: ${wknd.length}`);
  for (const f of wknd.sort((a, b) => a.StartTime - b.StartTime))
    console.log(`  ${COMPS[f.CompetitionId]} ${f.FixtureId} ${iso(f.StartTime)} ${f.Participant1} v ${f.Participant2} state=${f.GameState} odds=${f.IsOddsAvailable} scores=${f.IsScoresAvailable} delay=${f.ScoresDelay}s`);

  for (const comp of [8, 500001]) {
    const done = sched.filter((f) => f.CompetitionId === comp && f.StartTime < now - 6 * 3600000).sort((a, b) => b.StartTime - a.StartTime);
    if (!done.length) { console.log(`\n${COMPS[comp]}: no finished fixture in window`); continue; }
    const f = done[0];
    console.log(`\n=== ${COMPS[comp]} recent fixture ${f.FixtureId} ${f.Participant1} v ${f.Participant2} ${iso(f.StartTime)}`);
    try {
      const recs: any[] = await get(`/scores/historical/${f.FixtureId}`);
      const actions = recs.reduce((a: any, r: any) => ((a[r.Action] = (a[r.Action] || 0) + 1), a), {});
      console.log(`historical records: ${recs.length}; actions:`, JSON.stringify(actions));
      const ts = recs.map((r) => r.Ts || r.ts).filter(Boolean);
      if (ts.length) console.log(`first ${iso(Math.min(...ts))} last ${iso(Math.max(...ts))}`);
      console.log("sample record:", JSON.stringify(recs.find((r) => /goal|touchdown|score/i.test(r.Action)) || recs[Math.floor(recs.length / 2)]).slice(0, 700));
      const fin = recs.find((r) => r.Action === "game_finalised");
      console.log("game_finalised:", JSON.stringify(fin).slice(0, 700));
      if (fin) {
        const v = await get(`/scores/stat-validation-v4?fixtureId=${f.FixtureId}&seq=${fin.Seq ?? fin.seq}&statKeys=1,2`);
        console.log(`stat-validation-v4: ts=${v.payload.ts} leaves=${JSON.stringify(v.payload.leaves.map((l: any) => l.stat))} mainTreeProof=${v.payload.mainTreeProof.length} fixtureProof=${v.payload.fixtureProof.length} rawMask=${!!v.payload.rawMask} sig=${String(v.signature).slice(0, 16)}...`);
        fs.writeFileSync(`spike/proof_${f.FixtureId}.json`, JSON.stringify(v, null, 1));
      }
    } catch (e: any) { console.log("scores error:", e.response?.status, JSON.stringify(e.response?.data).slice(0, 300)); }
    try {
      const q = await get(`/quotes/book-fixture?fixtureId=${f.FixtureId}&pubkey=${user.user.address}`);
      console.log(`booking quote: price=${q.payload.price} TxL base units (= ${q.payload.price / 1e6} TxL = $${q.payload.price / 1e9}) validity=${q.payload.validity}`);
    } catch (e: any) { console.log("quote error:", e.response?.status, JSON.stringify(e.response?.data).slice(0, 300)); }
  }
}
main().then(() => process.exit(0)).catch((e) => { console.error(e.response?.data || e); process.exit(1); });
