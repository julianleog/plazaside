import fs from 'node:fs';
const KEY = process.env.RIOT_API_KEY;
if (!KEY) { console.error('Falta el secreto RIOT_API_KEY'); process.exit(1); }
const cfg = JSON.parse(fs.readFileSync('config.json', 'utf8'));
const SBU = 'https://dqpsboabkoxkypbphskz.supabase.co', SBK = 'sb_publishable_qzKLNZuZv_oX5-J4JoVW6w_HA0_SrIb', remoto = {};
try { const r = await fetch(SBU + '/rest/v1/config?select=*', { headers: { apikey: SBK } }); if (r.ok) for (const x of await r.json()) remoto[x.clave] = x.valor; } catch {}
if (Array.isArray(remoto.jugadores) && remoto.jugadores.length) cfg.jugadores = remoto.jugadores;
if (Array.isArray(remoto.colas) && remoto.colas.length) cfg.colas = remoto.colas;
if (remoto.discord) cfg.discord = { ...(cfg.discord || {}), ...remoto.discord };
let old = {};
try { old = JSON.parse(fs.readFileSync('data.json', 'utf8')); } catch {}
const matches = old.v === 2 ? old.matches || {} : {};
const ranks = old.v === 2 ? old.ranks || {} : {};
const base = old.v === 2 ? old.base || {} : {};
const rangos = old.v === 2 ? old.rangos || {} : {};
const baseDiv = old.v === 2 ? old.baseDiv || {} : {};
let anuncio = old.v === 2 ? old.anuncio ?? -1 : -1;
let avisos = old.v === 2 ? old.avisos || { ini: -1, rec: -1 } : { ini: -1, rec: -1 };
const REN = { 'TEFARMEOAURA#619': 'GITANOPSOEVITAL#619' };
const ren = o => { if (o) for (const [a, b] of Object.entries(REN)) if (a in o) { o[b] = o[a]; delete o[a]; } };
for (const m of Object.values(matches)) { ren(m.p); ren(m.x); ren(m.f); }
ren(ranks); ren(rangos); for (const k in base) ren(base[k]); for (const k in baseDiv) ren(baseDiv[k]);

const ANCLA = remoto.ancla ?? Date.parse('2026-12-06T00:00:00+01:00'), CICLO = 604800000;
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
    live, ranks, rangos, base, baseDiv, anuncio, avisos, matches,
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
  for (const q of inf.participants) if (byPuuid[q.puuid]) x[byPuuid[q.puuid]] = [q.wardsPlaced || 0, q.detectorWardsPlaced ?? q.visionWardsBoughtInGame ?? 0, q.totalDamageDealtToChampions || 0, q.turretTakedowns ?? q.turretKills ?? 0, q.inhibitorTakedowns ?? q.inhibitorKills ?? 0, (q.totalMinionsKilled || 0) + (q.neutralMinionsKilled || 0), q.championName || '', q.teamId ?? null, q.teamPosition || '', q.visionScore ?? 0, q.goldEarned ?? 0, [q.item0, q.item1, q.item2, q.item3, q.item4, q.item5, q.item6].map(n => n || 0)];
  return x;
};
let nuevos = 0;
const nuevas = [];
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
    matches[mid] = { s: inf.gameStartTimestamp, t: inf.gameEndTimestamp || inf.gameStartTimestamp + inf.gameDuration * 1000, q: inf.queueId, r: inf.gameDuration < 300 ? 1 : 0, p, x: extra(inf), xv: 3 };
    nuevas.push(mid);
    if (++nuevos % 50 === 0) save(old.live || [], notFound);
  }
}

let ex = 0;
for (const [mid, m] of Object.entries(matches)) {
  if (m.xv === 3 || ex >= 50 || !Object.keys(m.p || {}).length) continue;
  const d = await api(cfg.routing, `/lol/match/v5/matches/${mid}`);
  ex++;
  m.x = d ? extra(d.info) : {};
  m.xv = 3;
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

console.log('Versión v10 · detalles extra:', ex, '· timelines:', tl);
const rangosAntes = JSON.parse(JSON.stringify(rangos));
const mes = 'C' + Math.floor((Date.now() - ANCLA) / 604800000);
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
    const D = { inicioPartida: true, resultados: true, rangos: true, semana: true, ...(cfg.discord || {}) };
    const emb = [];
    let nAnuncio = anuncio, nIni = avisos.ini, nRec = avisos.rec;
    const kc = Math.floor((Date.now() - ANCLA) / CICLO), t0 = ANCLA + kc * CICLO, dt = Date.now() - t0, url = cfg.url || '';
    if (process.env.PROBAR_DISCORD === 'true') emb.push({ title: 'Prueba', description: 'Los avisos de PlazaSide LOL a Discord funcionan.', color: 0xE8B64C });
    if (D.semana) {
      if (kc >= 1 && anuncio < kc) { const r = resumen(kc - 1); if (r) emb.push(...r.embeds); nAnuncio = kc; }
      if (kc >= 0 && avisos.ini < kc) {
        if (dt < 12 * 36e5) emb.push({ title: 'Empieza una nueva semana', color: 0x7DB1FF, description: 'Ya podéis hacer las 7 predicciones de la semana y apostar con vuestras fichas.\nPlazo de predicciones: hasta el ' + new Date(t0 + 72 * 36e5).toLocaleString('es-ES', { weekday: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' }) + '.\n' + url });
        nIni = kc;
      }
      if (kc >= 0 && avisos.rec < kc && dt >= 60 * 36e5) {
        if (dt < 72 * 36e5) emb.push({ title: 'Últimas 12 horas para las predicciones', color: 0xF0869A, description: 'Quien no haya rellenado sus 7 predicciones se queda sin puntos esta semana.\n' + url });
        nRec = kc;
      }
    }
    if (D.rangos) {
      const TIERS = ['IRON', 'BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'EMERALD', 'DIAMOND', 'MASTER', 'GRANDMASTER', 'CHALLENGER'], DIV = { IV: 0, III: 1, II: 2, I: 3 };
      const LIG = { IRON: 'Hierro', BRONZE: 'Bronce', SILVER: 'Plata', GOLD: 'Oro', PLATINUM: 'Platino', EMERALD: 'Esmeralda', DIAMOND: 'Diamante', MASTER: 'Maestro', GRANDMASTER: 'Gran Maestro', CHALLENGER: 'Aspirante' };
      const val = r => TIERS.indexOf(r[0]) * 4 + (TIERS.indexOf(r[0]) >= 7 ? 0 : DIV[r[1]] ?? 0);
      const txt = r => LIG[r[0]] + (TIERS.indexOf(r[0]) >= 7 ? '' : ' ' + r[1]);
      for (const id of Object.keys(rangos)) {
        const a = rangosAntes[id], b = rangos[id];
        if (a === undefined || !b) continue;
        if (a === null) emb.push({ title: nom(id) + ' estrena liga', description: 'Ha terminado sus partidas de clasificación en **' + txt(b) + '**.', color: 0xC98BFF });
        else if (val(a) !== val(b)) { const sube = val(b) > val(a); emb.push({ title: nom(id) + (sube ? ' sube de rango' : ' baja de rango'), description: txt(a) + '  →  **' + txt(b) + '**', color: sube ? 0x3DD6A3 : 0xF0647A }); }
      }
    }
    if (D.resultados) {
      const racha = id => { const L = Object.values(matches).filter(m => !m.r && cfg.colas.includes(m.q) && m.p && m.p[id]).sort((x, y) => y.t - x.t); let n = 0; for (const m of L) { if (m.p[id][0] === L[0].p[id][0]) n++; else break; } return [L.length ? L[0].p[id][0] : 0, n]; };
      for (const mid of nuevas) {
        const m = matches[mid]; if (!m || m.r || Date.now() - m.t > 4 * 36e5) continue;
        for (const [id, v] of Object.entries(m.p || {})) {
          const [w, k, d, a] = v, x = m.x && m.x[id], [rw, rn] = racha(id);
          const com = d === 0 && k + a >= 5 ? 'Intocable: ni una sola muerte.' : d >= 10 ? 'Ha repartido regalos: ' + d + ' muertes.' : k >= 15 ? 'Carnicería.' : w && k >= 10 && d <= 2 ? 'Partida de carry.' : a >= 20 ? 'Un apoyo ejemplar.' : '';
          emb.push({ title: nom(id) + (w ? ' ha ganado' : ' ha perdido'), color: w ? 0x3DD6A3 : 0xF0647A, description: (x && x[6] ? x[6] + ' · ' : '') + k + '/' + d + '/' + a + (x ? ' · ' + x[2].toLocaleString('es-ES') + ' de daño' : '') + (com ? '\n*' + com + '*' : ''), footer: rn >= 3 ? { text: 'Racha: ' + rn + (rw ? ' victorias' : ' derrotas') + ' seguidas' } : undefined });
        }
      }
    }
    if (D.inicioPartida) {
      const ini = live.filter(i => !(old.live || []).includes(i));
      if (ini.length) emb.push({ title: ini.length === 1 ? 'Partida en marcha' : 'Partidas en marcha', description: ini.map(nom).join(', ') + (ini.length === 1 ? ' ha empezado una partida.' : ' han empezado partida.'), color: 0x7DB1FF });
    }
    for (let i = 0; i < Math.min(emb.length, 30); i += 10) await discord({ username: 'PlazaSide LOL', embeds: emb.slice(i, i + 10) });
    if (emb.length) console.log('Discord:', emb.length, 'avisos enviados');
    anuncio = nAnuncio; avisos = { ini: nIni, rec: nRec };
  } catch (e) { console.log('Discord falló:', e.message); }
}
save(live, notFound);
console.log(`Listo: ${nuevos} partidas nuevas, ${live.length} en partida.`);
