import fs from 'node:fs';
const KEY = process.env.RIOT_API_KEY;
if (!KEY) { console.error('Falta el secreto RIOT_API_KEY'); process.exit(1); }
const cfg = JSON.parse(fs.readFileSync('config.json', 'utf8'));
let old = {};
try { old = JSON.parse(fs.readFileSync('data.json', 'utf8')); } catch {}
const matches = old.v === 2 ? old.matches || {} : {};
const ranks = old.v === 2 ? old.ranks || {} : {};
const base = old.v === 2 ? old.base || {} : {};
const rangos = old.v === 2 ? old.rangos || {} : {};
const baseDiv = old.v === 2 ? old.baseDiv || {} : {};
const REN = { 'TEFARMEOAURA#619': 'GITANOPSOEVITAL#619' };
const ren = o => { if (o) for (const [a, b] of Object.entries(REN)) if (a in o) { o[b] = o[a]; delete o[a]; } };
for (const m of Object.values(matches)) { ren(m.p); ren(m.x); ren(m.f); }
ren(ranks); ren(rangos); for (const k in base) ren(base[k]); for (const k in baseDiv) ren(baseDiv[k]);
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
    v: 2, desde: cfg.desde, colas: cfg.colas,
    jugadores: cfg.jugadores.map(id => (notFound.has(id) ? { id, noEncontrado: true } : { id })),
    live, ranks, rangos, base, baseDiv, matches,
  };
  const { updatedAt, checkedAt, ...prev } = old;
  const igual = JSON.stringify(prev) === JSON.stringify(out), ahora = new Date().toISOString();
  fs.writeFileSync('data.json', JSON.stringify({ updatedAt: igual ? updatedAt : ahora, checkedAt: ahora, ...out }));
}

const desde = Math.floor(new Date(cfg.desde).getTime() / 1000);
const puuids = {}, notFound = new Set(), byPuuid = {};
for (const id of cfg.jugadores) {
  const i = id.lastIndexOf('#');
  const acc = await api(cfg.routing, `/riot/account/v1/accounts/by-riot-id/${encodeURIComponent(id.slice(0, i))}/${encodeURIComponent(id.slice(i + 1))}`);
  if (!acc) { notFound.add(id); console.log('No encontrado:', id); continue; }
  puuids[id] = acc.puuid; byPuuid[acc.puuid] = id;
}

const extra = inf => {
  const x = {};
  for (const q of inf.participants) if (byPuuid[q.puuid]) x[byPuuid[q.puuid]] = [q.wardsPlaced || 0, q.detectorWardsPlaced ?? q.visionWardsBoughtInGame ?? 0, q.totalDamageDealtToChampions || 0, q.turretTakedowns ?? q.turretKills ?? 0, q.inhibitorTakedowns ?? q.inhibitorKills ?? 0, (q.totalMinionsKilled || 0) + (q.neutralMinionsKilled || 0), q.championName || '', q.teamId ?? null];
  return x;
};
let nuevos = 0;
for (const [id, puuid] of Object.entries(puuids)) {
  const ts = Object.values(matches).filter(m => m.p && id in m.p).map(m => m.t);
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
    const inf = m.info, p = {};
    for (const x of inf.participants) if (byPuuid[x.puuid]) p[byPuuid[x.puuid]] = [x.win ? 1 : 0, x.kills, x.deaths, x.assists];
    matches[mid] = { s: inf.gameStartTimestamp, t: inf.gameEndTimestamp || inf.gameStartTimestamp + inf.gameDuration * 1000, q: inf.queueId, r: inf.gameDuration < 300 ? 1 : 0, p, x: extra(inf), xv: 2 };
    if (++nuevos % 50 === 0) save(old.live || [], notFound);
  }
}

let ex = 0;
for (const [mid, m] of Object.entries(matches)) {
  if (m.xv === 2 || ex >= 50 || !Object.keys(m.p || {}).length) continue;
  const d = await api(cfg.routing, `/lol/match/v5/matches/${mid}`);
  ex++;
  m.x = d ? extra(d.info) : {};
  m.xv = 2;
  if (ex % 25 === 0) save(old.live || [], notFound);
}

let tl = 0;
for (const [mid, m] of Object.entries(matches)) {
  if (m.fv === 2 || tl >= 50 || !Object.keys(m.p || {}).length) continue;
  const t = await api(cfg.routing, `/lol/match/v5/matches/${mid}/timeline`);
  tl++;
  m.f = {};
  m.fv = 2;
  if (t) {
    const pid = {};
    for (const x of t.info.participants) if (byPuuid[x.puuid]) pid[x.participantId] = byPuuid[x.puuid];
    const kills = t.info.frames.flatMap(fr => fr.events || []).filter(e => e.type === 'CHAMPION_KILL');
    const first = kills[0], pk = {};
    for (const e of kills) if (e.killerId && !(e.killerId in pk)) pk[e.killerId] = Math.round(e.timestamp / 1000);
    const ev = t.info.frames.flatMap(fr => fr.events || []);
    const eq = e => e.killerTeamId ?? (e.killerId ? (e.killerId <= 5 ? 100 : 200) : null);
    const tw = ev.find(e => e.type === 'BUILDING_KILL' && e.buildingType === 'TOWER_BUILDING');
    const dr = ev.find(e => e.type === 'ELITE_MONSTER_KILL' && e.monsterType === 'DRAGON');
    const hr = ev.find(e => e.type === 'ELITE_MONSTER_KILL' && (e.monsterType === 'HORDE' || e.monsterType === 'RIFTHERALD'));
    m.g = { ft: tw ? (tw.killerId ? (tw.killerId <= 5 ? 100 : 200) : (tw.teamId === 100 ? 200 : 100)) : null, dr: dr ? eq(dr) : null };
    for (const [n, id] of Object.entries(pid)) m.f[id] = [pk[n] ?? null, first && first.victimId == n ? 1 : 0, first && first.killerId == n ? 1 : 0, tw && tw.killerId == n ? 1 : 0, dr && dr.killerId == n ? 1 : 0, hr && hr.killerId == n ? 1 : 0];
  }
  if (tl % 30 === 0) save(old.live || [], notFound);
}

console.log('Versión v6 · detalles extra:', ex, '· timelines:', tl);
const mes = 'C' + Math.floor((Date.now() - Date.parse('2026-12-06T00:00:00+01:00')) / 604800000);
for (const [id, puuid] of Object.entries(puuids)) {
  try {
    const e = await api(cfg.region, `/lol/league/v4/entries/by-puuid/${puuid}`);
    if (!e) continue;
    const s = e.find(x => x.queueType === 'RANKED_SOLO_5x5');
    ranks[id] = s ? s.tier : 'UNRANKED';
    rangos[id] = s ? [s.tier, s.rank, s.leaguePoints] : null;
    (baseDiv[mes] ||= {})[id] ??= s ? (['MASTER', 'GRANDMASTER', 'CHALLENGER'].includes(s.tier) ? s.tier : s.tier + ' ' + s.rank) : 'UNRANKED';
    (base[mes] ||= {})[id] ??= ranks[id];
  } catch { console.log('Sin liga de', id); }
}

const live = [];
for (const [id, puuid] of Object.entries(puuids)) {
  for (let intento = 1; intento <= 2; intento++) {
    try {
      const g = await api(cfg.region, `/lol/spectator/v5/active-games/by-summoner/${puuid}`);
      console.log('En vivo:', id, g ? 'SI' : 'no');
      if (g) live.push(id);
      break;
    } catch (e) { console.log('Fallo en vivo de', id, '(intento', intento + '):', e.message); await sleep(2000); }
  }
}
save(live, notFound);
console.log(`Listo: ${nuevos} partidas nuevas, ${live.length} en partida.`);
