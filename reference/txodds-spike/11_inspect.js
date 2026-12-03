const axios = require("axios"); const fs = require("fs");
const auth = JSON.parse(fs.readFileSync("_keys/txline-auth.json"));
const api = axios.create({ baseURL: "https://txline-dev.txodds.com/api", headers: { Authorization: `Bearer ${auth.jwt}`, "X-Api-Token": auth.apiToken } });
(async () => {
  for (const id of process.argv.slice(2)) {
    for (const path of [`/scores/historical/${id}`, `/scores/snapshot/${id}?asOf=${Date.now()}`]) {
      try {
        const { data } = await api.get(path);
        const arr = Array.isArray(data) ? data : [data];
        console.log(`\n## ${path} -> ${arr.length} records; keys: ${Object.keys(arr[0] || {}).join(",")}`);
        if (arr.length) { console.log("first:", JSON.stringify(arr[0]).slice(0, 800)); console.log("last:", JSON.stringify(arr[arr.length - 1]).slice(0, 1200)); }
      } catch (e) { console.log(path, "ERR", e.response?.status, JSON.stringify(e.response?.data)?.slice(0, 200)); }
    }
  }
})();
