// Race: ESPN scoreboard poll (3s) vs Polymarket sports WS. Logs score changes as JSONL.
import fs from 'node:fs';
const out = fs.createWriteStream(new URL('./race-' + new Date().toISOString().slice(0,10) + '.jsonl', import.meta.url), {flags:'a'});
const log = o => { o.t = new Date().toISOString(); out.write(JSON.stringify(o)+'\n'); console.log(JSON.stringify(o)); };
const LEAGUES = { 'eng.1':'epl', 'esp.1':'lal', 'uefa.champions':'ucl', 'ita.1':'sea', 'ger.1':'bun' };
const espnSeen = new Map(), pmSeen = new Map();
async function pollEspn() {
  for (const lg of Object.keys(LEAGUES)) {
    try {
      const j = await (await fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/${lg}/scoreboard`)).json();
      for (const e of j.events ?? []) {
        const c = e.competitions[0]; const st = c.status.type.state; if (st !== 'in' && st !== 'post') continue;
        const [h,a] = [c.competitors.find(x=>x.homeAway==='home'), c.competitors.find(x=>x.homeAway==='away')];
        const score = `${h.score}-${a.score}`; const k = e.id;
        if (espnSeen.has(k) && espnSeen.get(k) !== score) {
          const goals = (c.details ?? []).filter(d=>d.scoringPlay).map(d=>({clock:d.clock?.displayValue, team:d.team?.id, wallclock:d.wallclock}));
          log({src:'espn', league:lg, id:k, home:h.team.displayName, away:a.team.displayName, from:espnSeen.get(k), to:score, clock:c.status.displayClock, goals});
        }
        espnSeen.set(k, score);
      }
    } catch (err) { log({src:'espn', err:String(err)}); }
  }
}
setInterval(pollEspn, 3000); pollEspn();
function connectPm() {
  const ws = new WebSocket('wss://sports-api.polymarket.com/ws');
  ws.onmessage = m => { if (m.data === 'ping') { ws.send('pong'); return; }
    try { const j = JSON.parse(m.data); if (!Object.values(LEAGUES).includes(j.leagueAbbreviation)) return;
      const k = j.gameId; const prev = pmSeen.get(k);
      if (prev !== undefined && prev !== j.score) log({src:'polymarket', league:j.leagueAbbreviation, id:k, home:j.homeTeam, away:j.awayTeam, from:prev, to:j.score, period:j.period, status:j.status});
      pmSeen.set(k, j.score);
    } catch {} };
  ws.onclose = () => { log({src:'polymarket', note:'reconnect'}); setTimeout(connectPm, 2000); };
  ws.onerror = () => {};
}
connectPm();
log({note:'race started'});
