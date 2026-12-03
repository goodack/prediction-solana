// Fetch /scores/historical/{id} (SSE body) and summarise; prints game_finalised + halftime records.
const axios = require("axios"); const a = require("../_keys/txline-auth.json");
const api = axios.create({ baseURL: "https://txline-dev.txodds.com/api", headers: { Authorization: `Bearer ${a.jwt}`, "X-Api-Token": a.apiToken } });
module.exports = async function hist(id) {
  const { data } = await api.get(`/scores/historical/${id}`, { responseType: "text" });
  return String(data).split("\n").filter(l => l.startsWith("data: ")).map(l => JSON.parse(l.slice(6)));
};
if (require.main === module) (async () => {
  for (const id of process.argv.slice(2)) {
    const recs = await module.exports(id);
    const acts = recs.reduce((m, r) => (m[r.Action] = (m[r.Action] || 0) + 1, m), {});
    console.log(`\n# ${id}: ${recs.length} records, ${Object.keys(acts).length} action types:`, JSON.stringify(acts));
    for (const r of recs.filter(r => /game_finalised|halftime_finalised/.test(r.Action)))
      console.log(r.Action, "Seq", r.Seq, new Date(r.Ts).toISOString(), "StatusId", r.StatusId, "stats 1/2:", r.Stats?.["1"], r.Stats?.["2"], "1001/1002:", r.Stats?.["1001"], r.Stats?.["1002"]);
  }
})();
