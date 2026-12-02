import fs from 'node:fs';
const KEY = process.env.RIOT_API_KEY;
if (!KEY) { console.error('Falta el secreto RIOT_API_KEY'); process.exit(1); }
const cfg = JSON.parse(fs.readFileSync('config.json', 'utf8'));
let old = {};
try { old = JSON.parse(fs.readFileSync('data.json', 'utf8')); } catch {}
const matches = old.matches || {};
const sleep = ms => new Promise(r => setTimeout(r, ms));
let last = 0;

async function api(host, path) {
  for (let i = 0; i < 5; i++) {
    const wait = 1300 - (Date.now() - last);
    if (wait > 0) await sleep(wait);
    last = Date.now();
    const res = await fetch(`https://${host}.api.riotgames.com${path}`, { headers: { 'X-Riot-Token': KEY } });
    if (res.status === 429) { await sleep((Number(res.headers.get('retry-after') || 10) + 1) * 1000); continue; }
    if (res.status === 404) return null;
    if (res.status === 401 || res.status === 403) throw new Error(`Riot rechazó la clave (${res.status}). Revisa el secreto RIOT_API_KEY.`);
    if (res.status >= 500) { await sleep(3000); continue; }
    if (!res.ok) throw new Error(`Error ${res.status} en ${path}`);
    return res.json();
  }
  throw new Error('Demasiados reintentos en ' + path);
}

function save(live, notFound) {
  const out = {
    desde: cfg.desde, colas: cfg.colas,
    jugadores: cfg.jugadores.map(id => (notFound.has(id) ? { id, noEncontrado: true } : { id })),
    live, matches,
  };
  const { updatedAt, ...prev } = old;
  if (JSON.stringify(prev) === JSON.stringify(out)) return;
  fs.writeFileSync('data.json', JSON.stringify({ updatedAt: new Date().toISOString(), ...out }));
}

const desde = Math.floor(new Date(cfg.desde).getTime() / 1000);
const puuids = {}, notFound = new Set(), byPuuid = {};
for (const id of cfg.jugadores) {
  const i = id.lastIndexOf('#');
  const acc = await api(cfg.routing, `/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(id.slice(0, i))}/${encodeURIComponent(id.slice(i + 1))}`);
  if (!acc) { notFound.add(id); console.log('No encontrado:', id); continue; }
  puuids[id] = acc.puuid; byPuuid[acc.puuid] = id;
}

let nuevos = 0;
for (const [id, puuid] of Object.entries(puuids)) {
  const ts = Object.values(matches).filter(m => m.w && id in m.w).map(m => m.t);
  const start = ts.length ? Math.max(desde, Math.floor(Math.max(...ts) / 1000) - 7200) : desde;
  const ids = [];
  for (let s = 0; ; s += 100) {
    const page = await api(cfg.routing, `/lol/match/v5/matches/by-puuid/${puuid}/ids?startTime=${start}&start=${s}&count=100`);
    if (!page) break;
    ids.push(...page);
    if (page.length < 100) break;
  }
  for (const mid of ids.filter(x => !matches[x])) {
    const m = await api(cfg.routing, `/lol/match/v5/matches/${mid}`);
    if (!m) continue;
    const inf = m.info, w = {};
    for (const p of inf.participants) if (byPuuid[p.puuid]) w[byPuuid[p.puuid]] = p.win ? 1 : 0;
    matches[mid] = { t: inf.gameEndTimestamp || inf.gameStartTimestamp + inf.gameDuration * 1000, q: inf.queueId, r: inf.gameDuration < 300 ? 1 : 0, w };
    if (++nuevos % 50 === 0) save(old.live || [], notFound);
  }
}

const live = [];
for (const [id, puuid] of Object.entries(puuids)) {
  try { if (await api(cfg.region, `/lol/spectator/v5/active-games/by-summoner/${puuid}`)) live.push(id); } catch (e) { console.log('Sin dato en vivo de', id); }
}
save(live, notFound);
console.log(`Listo: ${nuevos} partidas nuevas, ${live.length} en partida.`);
