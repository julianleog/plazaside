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
let anuncio = old.v === 2 ? old.anuncio ?? -1 : -1;
const REN = { 'TEFARMEOAURA#619': 'GITANOPSOEVITAL#619' };
const ren = o => { if (o) for (const [a, b] of Object.entries(REN)) if (a in o) { o[b] = o[a]; delete o[a]; } };
for (const m of Object.values(matches)) { ren(m.p); ren(m.x); ren(m.f); }
ren(ranks); ren(rangos); for (const k in base) ren(base[k]); for (const k in baseDiv) ren(baseDiv[k]);

const ANCLA = Date.parse('2026-12-06T00:00:00+01:00'), CICLO = 604800000;
const nom = id => id.slice(0, id.lastIndexOf('#'));
const fmt = ms => new Date(ms).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', timeZone: 'Europe/Madrid' });
async function discord(body) {
  const r = await fetch(process.env.DISCORD_WEBHOOK, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error('Discord respondió ' + r.status);
}
function resumen(k) {
  const a = ANCLA + k * CICLO, b = a + CICLO, S = {};
  for (const m of Object.values(matches)) {
    if (m.r || m.t < a || m.t >= b || !cfg.colas.includes(m.q)) continue;
    for (const [id, v] of Object.entries(m.p || {})) {
      const s = S[id] ||= { g: 0, w: 0, k: 0, d: 0, a: 0, gx: 0, dmg: 0, cs: 0, cw: 0 };
      s.g++; s.w += v[0]; s.k += v[1]; s.d += v[2]; s.a += v[3];
      const x = m.x && m.x[id]; if (x) { s.gx++; s.cw += x[1]; s.dmg += x[2]; s.cs += x[5]; }
    }
  }
  const ids = Object.keys(S).filter(i => S[i].g >= 3);
  if (ids.length < 2) return null;
  const mets = [[s => s.w / s.g, 1], [s => (s.k + s.a) / Math.max(s.d, 1), 1], [s => s.k / s.g, 1], [s => s.d / s.g, -1], [s => s.a / s.g, 1], [s => s.gx >= 3 ? s.dmg / s.gx : null, 1], [s => s.gx >= 3 ? s.cs / s.gx : null, 1], [s => s.gx >= 3 ? s.cw / s.gx : null, 1]];
  const sc = {}, nm = {};
  for (const [f, dir] of mets) {
    const L = ids.map(i => [i, f(S[i])]).filter(([, v]) => v != null).sort((x, y) => dir * (x[1] - y[1]));
    L.forEach(([i], r) => { sc[i] = (sc[i] || 0) + (L.length > 1 ? r / (L.length - 1) : .5); nm[i] = (nm[i] || 0) + 1; });
  }
  const R = ids.map(i => ({ id: i, nota: 10 * sc[i] / nm[i] })).sort((x, y) => x.nota - y.nota);
  const manco = R[0], mejor = R[R.length - 1];
  const det = i => 'Nota media **' + R.find(r => r.id === i).nota.toFixed(1) + ' / 10** · ' + Math.round(100 * S[i].w / S[i].g) + '% de victorias · KDA ' + ((S[i].k + S[i].a) / Math.max(S[i].d, 1)).toFixed(2) + ' · ' + S[i].g + ' partidas';
  const top = [...ids].sort((x, y) => S[y].w / S[y].g - S[x].w / S[x].g || S[y].g - S[x].g).slice(0, 3);
  const max = c => [...ids].sort((x, y) => S[y][c] - S[x][c])[0];
  const mk = max('k'), md = max('d');
  return { embeds: [{
    title: 'Resumen de la semana del ' + fmt(a) + ' al ' + fmt(b - 1), color: 0xE8B64C,
    fields: [
      { name: 'EL MEJOR DE LA SEMANA', value: '**' + nom(mejor.id) + '**\n' + det(mejor.id) },
      { name: 'ES EL MANCO DE LA SEMANA', value: '**' + nom(manco.id) + '**\n' + det(manco.id) },
      { name: 'Podio por victorias', value: top.map((i, j) => (j + 1) + '. ' + nom(i) + ' · ' + Math.round(100 * S[i].w / S[i].g) + '% (' + S[i].w + '/' + S[i].g + ')').join('\n') },
      { name: 'Más asesinatos', value: nom(mk) + ' · ' + S[mk].k, inline: true },
      { name: 'Más muertes', value: nom(md) + ' · ' + S[md].d, inline: true },
    ],
    footer: { text: 'Se elige cada 7 días con la media de todas las estadísticas' },
  }] };
}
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
    live, ranks, rangos, base, baseDiv, anuncio, matches,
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

console.log('Versión v7 · detalles extra:', ex, '· timelines:', tl);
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

if (process.env.DISCORD_WEBHOOK) {
  try {
    if (process.env.PROBAR_DISCORD === 'true') { await discord({ content: 'Prueba: los avisos de PlazaSide LOL a Discord funcionan.' }); console.log('Discord: prueba enviada'); }
    const kc = Math.floor((Date.now() - ANCLA) / CICLO);
    if (kc >= 1 && anuncio < kc) {
      const r = resumen(kc - 1);
      if (r) await discord(r);
      anuncio = kc; console.log('Discord: resumen de la semana', kc - 1, r ? 'enviado' : 'sin datos suficientes');
    }
  } catch (e) { console.log('Discord falló:', e.message); }
}
save(live, notFound);
console.log(`Listo: ${nuevos} partidas nuevas, ${live.length} en partida.`);
