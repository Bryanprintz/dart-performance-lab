// Statistik-Engine: vereinheitlicht aggregierte Tageswerte und manuelle Spiele
import {
  isNum, sum, mean, sd, median, wPercentile, pearson, linreg, dayNum, addDays, todayStr,
  weekStart, dayDiff,
} from './util.js';
import { groupOfCategory } from './models.js';

export const MIN = { trend: 3, consistency: 5, aGame: 6, corr: 6, compare: 3 };

/* =====================================================================
   Manuelle Spiele: abgeleitete Werte (nie stillschweigend 0 annehmen)
   ===================================================================== */
export function legDarts(l) {
  if (isNum(l.darts)) return l.darts;
  if (Array.isArray(l.visits) && l.visits.length) return l.visits.length * 3;
  return null;
}
export function legPoints(l, mode) {
  if (Array.isArray(l.visits) && l.visits.length) return sum(l.visits);
  if (isNum(l.avg3) && isNum(l.darts)) return (l.avg3 * l.darts) / 3;
  if (l.won === true && isNum(mode)) return mode;
  return null;
}
export function legAvg(l, mode) {
  if (isNum(l.avg3)) return l.avg3;
  const p = legPoints(l, mode), d = legDarts(l);
  return isNum(p) && isNum(d) && d > 0 ? (p / d) * 3 : null;
}

export function effectiveGameStats(g) {
  const st = { ...(g.stats || {}) };
  for (const k of Object.keys(st)) if (!isNum(st[k])) st[k] = null;
  const derived = new Set();
  const set = (k, v) => { if (!isNum(st[k]) && isNum(v)) { st[k] = v; derived.add(k); } };
  const legs = (g.legs || []).filter(Boolean);
  const mode = isNum(g.mode) ? g.mode : null;

  let legsWon = isNum(g.legsWon) ? g.legsWon : null;
  let legsLost = isNum(g.legsLost) ? g.legsLost : null;

  if (legs.length) {
    const withResult = legs.filter((l) => l.won === true || l.won === false);
    if (withResult.length === legs.length) {
      if (legsWon == null) { legsWon = legs.filter((l) => l.won).length; derived.add('legsWon'); }
      if (legsLost == null) { legsLost = legs.filter((l) => l.won === false).length; derived.add('legsLost'); }
    }
    let pts = 0, drt = 0, ok = true;
    for (const l of legs) {
      const p = legPoints(l, mode), d = legDarts(l);
      if (!isNum(p) || !isNum(d)) { ok = false; break; }
      pts += p; drt += d;
    }
    if (ok && drt > 0) { set('darts', drt); set('points', pts); }
    const fins = legs.filter((l) => l.won === true && isNum(l.finish)).map((l) => l.finish);
    if (fins.length) set('highFinish', Math.max(...fins));
    const wonDarts = legs.filter((l) => l.won === true).map(legDarts).filter(isNum);
    if (wonDarts.length) set('bestLeg', Math.min(...wonDarts));
    if (legs.every((l) => Array.isArray(l.visits) && l.visits.length)) {
      const all = legs.flatMap((l) => l.visits);
      const band = (a, b) => all.filter((v) => v >= a && v < b).length;
      set('s180', all.filter((v) => v === 180).length);
      set('s140', band(140, 180)); set('s120', band(120, 140)); set('s100', band(100, 120));
      set('s80', band(80, 100)); set('s60', band(60, 80));
      const f9 = legs.map((l) => l.visits.slice(0, 3));
      const visits = sum(f9.map((v) => v.length));
      if (visits) set('first9', sum(f9.map((v) => sum(v))) / visits);
    }
    const legHits = legs.map((l) => l.doublesHit), legAtt = legs.map((l) => l.doubleAttempts);
    if (legAtt.every(isNum) && legHits.every(isNum)) { set('doubleAttempts', sum(legAtt)); set('doublesHit', sum(legHits)); }
  }
  if (isNum(st.points) && isNum(st.darts) && st.darts > 0) set('avg3', (st.points / st.darts) * 3);
  if (isNum(st.avg3) && isNum(st.darts)) set('points', (st.avg3 * st.darts) / 3);
  if (isNum(st.doublesHit) && isNum(st.doubleAttempts) && st.doubleAttempts > 0) set('checkoutPct', (st.doublesHit / st.doubleAttempts) * 100);

  let result = g.result || null;
  if (!result && !g.resultNone) {
    const useSets = g.format === 'sets' && isNum(g.setsWon) && isNum(g.setsLost);
    const w = useSets ? g.setsWon : legsWon, l = useSets ? g.setsLost : legsLost;
    if (isNum(w) && isNum(l) && w + l > 0) result = w > l ? 'win' : w < l ? 'loss' : 'draw';
  }
  return { stats: st, derived, legsWon, legsLost, result };
}

/* =====================================================================
   Einheiten (Units): eine aggregierte Tageszeile ODER ein manuelles Spiel
   ===================================================================== */
const pos = (v) => (isNum(v) && v > 0 ? v : null);

export function dailyActive(rec) {
  const m = (k) => rec.metrics?.[k]?.v;
  if (isNum(m('games'))) return m('games') > 0;
  if (isNum(m('darts'))) return m('darts') > 0;
  if (isNum(m('legs'))) return m('legs') > 0;
  return isNum(m('avg3')) && m('avg3') > 0;
}

export function unitFromDaily(rec, settings) {
  if (!dailyActive(rec)) return null;
  const m = (k) => (isNum(rec.metrics?.[k]?.v) ? rec.metrics[k].v : null);
  const cat = settings?.sourceCategories?.[rec.source] || 'none';
  const category = cat === 'none' ? null : cat;
  const games = m('games'), legs = m('legs'), darts = pos(m('darts')), avg3 = pos(m('avg3'));
  return {
    key: rec.id, type: 'daily', source: rec.source, date: rec.date, time: '',
    category, group: category ? groupOfCategory(settings, category) : null,
    avg3, first9: pos(m('first9')), scoring: pos(m('scoring')),
    coRate: m('checkout'), coHits: m('doublesHit'), coAtt: m('doubleAttempts'),
    darts, points: avg3 && darts ? (avg3 * darts) / 3 : null,
    games, legs, legsWon: null, legsLost: null,
    s180: m('s180'), s140: m('s140'), s100: m('s100'),
    highFinish: pos(m('highFinish')), bestLeg: pos(m('bestLeg')),
    f9w: games ?? legs ?? null, coW: games ?? legs ?? null,
    result: null, ref: rec,
  };
}

export function unitFromGame(g, settings) {
  const e = effectiveGameStats(g);
  const s = e.stats;
  const legs = isNum(e.legsWon) && isNum(e.legsLost) ? e.legsWon + e.legsLost : (g.legs?.length || null);
  return {
    key: g.id, type: 'game', source: 'manual', date: g.date, time: g.time || '',
    category: g.category || null, group: groupOfCategory(settings, g.category),
    avg3: pos(s.avg3), first9: pos(s.first9), scoring: null,
    coRate: isNum(s.checkoutPct) ? s.checkoutPct : null, coHits: s.doublesHit, coAtt: s.doubleAttempts,
    darts: pos(s.darts), points: s.points,
    games: 1, legs, legsWon: e.legsWon, legsLost: e.legsLost,
    s180: s.s180, s140: s.s140, s100: isNum(s.s100) || isNum(s.s120) ? (s.s100 || 0) + (s.s120 || 0) : null,
    s60: s.s60, s80: s.s80, s120: s.s120, s100band: s.s100,
    highFinish: pos(s.highFinish), bestLeg: pos(s.bestLeg),
    f9w: legs || 1, coW: legs || 1,
    result: e.result, opponent: g.opponent || '', competition: g.competition || '', mode: g.mode,
    setupId: g.setupId || null, inScolia: !!g.inScolia, durationMin: g.durationMin, derived: e.derived, ref: g,
  };
}

/**
 * Baut die Analyse-Einheiten.
 * mode 'totals': Spiele mit „bereits in Scolia enthalten“ werden ausgeschlossen (keine Doppelzählung).
 * mode 'categories': nur Einheiten mit Kategorie; markierte Scolia-Spiele zählen nur, wenn Scolia-Tage unkategorisiert sind.
 */
export function buildUnits(data, { from = null, to = null, mode = 'totals' } = {}) {
  const out = [];
  const scoliaCategorized = (data.settings?.sourceCategories?.scolia || 'none') !== 'none';
  for (const rec of data.daily || []) {
    if ((from && rec.date < from) || (to && rec.date > to)) continue;
    const u = unitFromDaily(rec, data.settings);
    if (!u) continue;
    if (mode === 'categories' && !u.category) continue;
    out.push(u);
  }
  for (const g of data.games || []) {
    if ((from && g.date < from) || (to && g.date > to)) continue;
    if (mode === 'totals' && g.inScolia) continue;
    if (mode === 'categories' && g.inScolia && scoliaCategorized) continue;
    out.push(unitFromGame(g, data.settings));
  }
  return out.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
}

/* =====================================================================
   Aggregation
   ===================================================================== */
export function wavg(units, key, weightFn) {
  let s = 0, sw = 0, nW = 0, uS = 0, nU = 0;
  for (const u of units) {
    const v = u[key];
    if (!isNum(v)) continue;
    const w = weightFn(u);
    if (isNum(w) && w > 0) { s += v * w; sw += w; nW++; } else { uS += v; nU++; }
  }
  if (nW + nU === 0) return null;
  if (nU === 0) return { value: s / sw, method: 'weighted', n: nW, weight: sw };
  if (nW === 0) return { value: uS / nU, method: 'mean', n: nU };
  const mw = sw / nW;
  return { value: (s + uS * mw) / (sw + nU * mw), method: 'mixed', n: nW + nU, weight: sw };
}

export function checkoutAgg(units) {
  const exact = [], rate = [];
  for (const u of units) {
    if (isNum(u.coHits) && isNum(u.coAtt) && u.coAtt > 0) exact.push(u);
    else if (isNum(u.coRate)) rate.push(u);
  }
  if (!exact.length && !rate.length) return null;
  if (!rate.length) {
    const H = sum(exact.map((u) => u.coHits)), A = sum(exact.map((u) => u.coAtt));
    return { value: (H / A) * 100, method: 'weighted', n: exact.length, hits: H, att: A };
  }
  let s = 0, w = 0;
  for (const u of [...exact, ...rate]) {
    const r = exact.includes(u) ? (u.coHits / u.coAtt) * 100 : u.coRate;
    const ww = isNum(u.coW) && u.coW > 0 ? u.coW : 1;
    s += r * ww; w += ww;
  }
  return { value: s / w, method: 'approx', n: exact.length + rate.length };
}

const sumKnown = (units, k) => {
  const v = units.map((u) => u[k]).filter(isNum);
  return v.length ? sum(v) : null;
};

export function consistency(units) {
  const vals = units.filter((u) => isNum(u.avg3) && (!isNum(u.darts) || u.darts >= 60)).map((u) => u.avg3);
  if (vals.length < MIN.consistency) return { n: vals.length, sd: null, cv: null, index: null };
  const s = sd(vals), m = mean(vals);
  const cv = s / m;
  return { n: vals.length, sd: s, cv, mean: m, index: Math.max(0, Math.min(100, 100 - cv * 500)) };
}

export function aggregate(units) {
  const a = { n: units.length, days: new Set(units.map((u) => u.date)).size };
  a.avg3 = wavg(units, 'avg3', (u) => u.darts);
  a.first9 = wavg(units, 'first9', (u) => u.f9w);
  if (a.first9 && units.some((u) => u.type === 'daily' && isNum(u.first9))) a.first9.method = 'approx';
  a.scoring = wavg(units, 'scoring', (u) => u.darts);
  if (a.scoring) a.scoring.method = 'approx';
  a.checkout = checkoutAgg(units);
  for (const k of ['darts', 'games', 'legs', 'legsWon', 'legsLost', 's180', 's140', 's100', 'points']) a[k] = sumKnown(units, k);
  const hf = units.map((u) => u.highFinish).filter(isNum);
  a.highFinish = hf.length ? Math.max(...hf) : null;
  const bl = units.map((u) => u.bestLeg).filter(isNum);
  a.bestLeg = bl.length ? Math.min(...bl) : null;
  const games = units.filter((u) => u.type === 'game');
  a.manualGames = games.length;
  a.wins = games.filter((u) => u.result === 'win').length;
  a.losses = games.filter((u) => u.result === 'loss').length;
  a.draws = games.filter((u) => u.result === 'draw').length;
  const decided = a.wins + a.losses + a.draws;
  a.winRate = decided ? { value: (a.wins / decided) * 100, n: decided } : null;
  a.consistency = consistency(units);
  return a;
}

export function metricValue(agg, metric) {
  if (!agg) return null;
  switch (metric) {
    case 'avg3': case 'first9': case 'scoring': case 'checkout': case 'winRate': return agg[metric]?.value ?? null;
    case 'consistency': return agg.consistency?.index ?? null;
    default: return isNum(agg[metric]) ? agg[metric] : null;
  }
}

/* =====================================================================
   Zeiträume & Serien
   ===================================================================== */
export const PERIODS = [
  { id: 'today', label: 'Heute', days: 1 },
  { id: '7d', label: '7 T', days: 7 },
  { id: '14d', label: '14 T', days: 14 },
  { id: '30d', label: '30 T', days: 30 },
  { id: '90d', label: '90 T', days: 90 },
  { id: '6m', label: '6 M', days: 182 },
  { id: '1y', label: '1 J', days: 365 },
  { id: 'all', label: 'Gesamt', days: null },
  { id: 'custom', label: 'Eigener', days: null },
];

export function periodRange(p, today = todayStr()) {
  const preset = PERIODS.find((x) => x.id === p.preset) || PERIODS[3];
  if (preset.id === 'all') return { from: null, to: null, label: 'Gesamter Zeitraum', prev: null };
  if (preset.id === 'custom') {
    const from = p.from || today, to = p.to || today;
    const len = dayDiff(from, to) + 1;
    return { from, to, label: 'Benutzerdefiniert', prev: { from: addDays(from, -len), to: addDays(from, -1) } };
  }
  const from = addDays(today, -(preset.days - 1));
  return { from, to: today, label: preset.label, prev: { from: addDays(from, -preset.days), to: addDays(from, -1) } };
}

export const inRange = (units, from, to) => units.filter((u) => (!from || u.date >= from) && (!to || u.date <= to));

export function byDay(units) {
  const m = new Map();
  for (const u of units) { if (!m.has(u.date)) m.set(u.date, []); m.get(u.date).push(u); }
  return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([date, us]) => ({ date, units: us, agg: aggregate(us) }));
}

export function daySeries(units, metric) {
  return byDay(units).map((d) => ({ date: d.date, value: metricValue(d.agg, metric), n: d.units.length })).filter((p) => isNum(p.value));
}

export function rollingSeries(units, metric, days) {
  const daysList = byDay(units);
  return daysList.map((d) => {
    const from = addDays(d.date, -(days - 1));
    const win = units.filter((u) => u.date >= from && u.date <= d.date);
    return { date: d.date, value: metricValue(aggregate(win), metric) };
  }).filter((p) => isNum(p.value));
}

export function groupPeriods(units, by = 'week') {
  const m = new Map();
  for (const u of units) {
    const k = by === 'week' ? weekStart(u.date) : u.date.slice(0, 7);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(u);
  }
  return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([key, us]) => ({ key, units: us, agg: aggregate(us) }));
}

export function trend(units, metric = 'avg3') {
  const pts = units.filter((u) => isNum(u[metric]));
  if (pts.length < 5) return null;
  const lr = linreg(pts.map((u) => dayNum(u.date)), pts.map((u) => u[metric]));
  if (!lr) return null;
  return { perMonth: lr.slope * 30, n: pts.length, spanDays: dayDiff(pts[0].date, pts[pts.length - 1].date) };
}

/* =====================================================================
   A-Game-Einschätzung
   ===================================================================== */
/**
 * A-Game = Durchschnitt deiner besten Leistungen: das Beste, was du spielen kannst –
 * nicht konstant, aber wiederholbar. Grundlage sind die besten Einheiten (Scolia-Tage bzw.
 * manuelle Spiele) der letzten 180 Tage: die besten 20 %, mindestens 3, höchstens 20,
 * nach Darts gewichtet. Einheiten mit sehr wenigen Darts zählen nicht (Zufallstreffer).
 * Zusätzlich, sofern erfasst: Leg-A-Game = Durchschnitt der besten 20 Legs.
 */
export const AGAME = { share: 0.2, minTop: 3, maxTop: 20, minDarts: 45, zone: 0.96, legTop: 20, legMin: 30 };

export function aGameTopCount(n) {
  return Math.max(AGAME.minTop, Math.min(AGAME.maxTop, Math.round(n * AGAME.share)));
}

function topMean(pool) {
  const n = aGameTopCount(pool.length);
  const top = [...pool].sort((a, b) => b.avg3 - a.avg3).slice(0, n);
  const w = wavg(top, 'avg3', (u) => u.darts);
  return { value: w?.value ?? mean(top.map((u) => u.avg3)), top };
}

/** Einzel-Legs mit berechenbarem Average aus manuell erfassten Spielen. */
export function legAverages(games = []) {
  const out = [];
  for (const g of games) {
    const mode = isNum(g.mode) ? g.mode : null;
    for (const l of g.legs || []) {
      if (!l) continue;
      const p = legPoints(l, mode), d = legDarts(l);
      if (isNum(p) && isNum(d) && d >= 9) out.push({ date: g.date, gameId: g.id, avg3: (p / d) * 3, darts: d, won: l.won === true });
    }
  }
  return out;
}

export function aGame(allUnits, today = todayStr(), { games = [] } = {}) {
  const units = allUnits.filter((u) => isNum(u.avg3) && (!isNum(u.darts) || u.darts >= AGAME.minDarts));
  let pool = units.filter((u) => u.date >= addDays(today, -179));
  let windowLabel = 'letzte 180 Tage';
  if (pool.length < 8) { pool = units; windowLabel = 'gesamter Zeitraum'; }
  if (pool.length < MIN.aGame) return { ok: false, n: pool.length, need: MIN.aGame };

  const dartsKnown = pool.filter((u) => isNum(u.darts)).map((u) => u.darts);
  const medW = dartsKnown.length ? median(dartsKnown) : 1;
  const w = pool.map((u) => (isNum(u.darts) ? u.darts : medW));
  const vals = pool.map((u) => u.avg3);
  const { value: A, top } = topMean(pool);
  const B = wPercentile(vals, w, 0.5), C = wPercentile(vals, w, 0.15);
  const zone = A * AGAME.zone; // „A-Zone“: höchstens 4 % unter dem A-Game

  const recent = units.slice(-5);
  const cur = wavg(recent, 'avg3', (u) => u.darts);
  const last10 = units.slice(-10);
  const aHits = last10.filter((u) => u.avg3 >= zone).length;
  const ratio = cur ? cur.value / A : null;

  // Wird das A-Game häufiger erreicht? Anteil der Einheiten in der A-Zone: ältere vs. neuere Hälfte
  let aTrend = null, freq = null;
  if (pool.length >= 12) {
    const half = Math.floor(pool.length / 2);
    const p1 = pool.slice(0, half), p2 = pool.slice(half);
    const a1 = topMean(p1).value, a2 = topMean(p2).value;
    aTrend = { before: a1, after: a2, diff: a2 - a1 };
    const r1 = p1.filter((u) => u.avg3 >= zone).length / p1.length;
    const r2 = p2.filter((u) => u.avg3 >= zone).length / p2.length;
    freq = { before: r1 * 100, after: r2 * 100, diff: (r2 - r1) * 100 };
  }

  // First 9 & Checkout an deinen A-Game-Tagen
  const f9 = top.filter((u) => isNum(u.first9));
  const aF9 = f9.length ? wavg(f9, 'first9', (u) => u.darts)?.value ?? null : null;
  const coVals = top.map((u) => ({ u, r: isNum(u.coHits) && u.coAtt > 0 ? (u.coHits / u.coAtt) * 100 : u.coRate })).filter((x) => isNum(x.r));
  const aCo = coVals.length ? mean(coVals.map((x) => x.r)) : null;

  // Leg-A-Game (nur mit genügend erfassten Einzel-Legs)
  let legs = null;
  const legPool = legAverages(games).filter((l) => l.date >= addDays(today, -179));
  if (legPool.length >= AGAME.legMin) {
    const best = [...legPool].sort((a, b) => b.avg3 - a.avg3).slice(0, AGAME.legTop);
    const recentLegs = [...legPool].sort((a, b) => a.date.localeCompare(b.date)).slice(-20);
    legs = { A: mean(best.map((l) => l.avg3)), n: legPool.length, top: best.length, recent: mean(recentLegs.map((l) => l.avg3)) };
  }

  let level, title;
  const c = cur?.value;
  if (c >= zone) { level = 'a'; title = 'Du spielst auf A-Game-Niveau'; }
  else if (c >= B) { level = 'b'; title = 'Solides B-Game'; }
  else if (c >= C) { level = 'c'; title = 'Unter deinem Normalniveau'; }
  else { level = 'low'; title = 'Formtief'; }

  return {
    ok: true, A, B, C, zone, aF9, aCo, current: c, currentN: recent.length, ratio, aHits, aHitsN: last10.length,
    aTrend, freq, top, topN: top.length, legs, n: pool.length, windowLabel, level, title, gap: A - c,
  };
}

/* =====================================================================
   Rekorde
   ===================================================================== */
export function personalRecords(units, minDarts = 90) {
  const rec = [];
  const best = (arr, key, cmp = (a, b) => b - a) => arr.filter((u) => isNum(u[key])).sort((a, b) => cmp(a[key], b[key]))[0];
  const qualified = units.filter((u) => !isNum(u.darts) || u.darts >= minDarts);
  const b1 = best(qualified, 'avg3');
  if (b1) rec.push({ id: 'avg3', label: 'Bester Average (Tag/Spiel)', value: b1.avg3, decimals: 1, date: b1.date, note: isNum(b1.darts) ? `${b1.darts} Darts` : 'manuelles Spiel', unit: b1 });
  const b2 = best(units.filter((u) => (u.f9w || 0) >= 2 || u.type === 'game'), 'first9');
  if (b2) rec.push({ id: 'first9', label: 'Bester First 9', value: b2.first9, decimals: 1, date: b2.date, unit: b2 });
  const coUnits = units.map((u) => ({ u, r: isNum(u.coHits) && u.coAtt >= 5 ? (u.coHits / u.coAtt) * 100 : (isNum(u.coRate) && (u.coW || 0) >= 3 ? u.coRate : null) })).filter((x) => isNum(x.r)).sort((a, b) => b.r - a.r);
  if (coUnits[0]) rec.push({ id: 'checkout', label: 'Beste Checkout-Quote', value: coUnits[0].r, decimals: 1, unitLabel: '%', date: coUnits[0].u.date, note: 'mind. 3 Spiele bzw. 5 Doppelversuche' });
  const days = byDay(units);
  const most180 = days.filter((d) => isNum(d.agg.s180) && d.agg.s180 > 0).sort((a, b) => b.agg.s180 - a.agg.s180)[0];
  if (most180) rec.push({ id: 's180', label: 'Meiste 180er an einem Tag', value: most180.agg.s180, decimals: 0, date: most180.date });
  const mostDarts = days.filter((d) => isNum(d.agg.darts)).sort((a, b) => b.agg.darts - a.agg.darts)[0];
  if (mostDarts) rec.push({ id: 'darts', label: 'Meiste Darts an einem Tag', value: mostDarts.agg.darts, decimals: 0, date: mostDarts.date });
  const hf = best(units, 'highFinish');
  if (hf) rec.push({ id: 'highFinish', label: 'Höchstes Finish', value: hf.highFinish, decimals: 0, date: hf.date, unit: hf });
  const bl = best(units, 'bestLeg', (a, b) => a - b);
  if (bl) rec.push({ id: 'bestLeg', label: 'Bestes Leg', value: bl.bestLeg, decimals: 0, unitLabel: ' Darts', date: bl.date, unit: bl });
  const weeks = groupPeriods(units, 'week').filter((w) => (w.agg.darts || 0) >= 300 && w.agg.avg3);
  const bw = weeks.sort((a, b) => b.agg.avg3.value - a.agg.avg3.value)[0];
  if (bw) rec.push({ id: 'week', label: 'Beste Woche (Average)', value: bw.agg.avg3.value, decimals: 1, date: bw.key, note: `ab ${bw.agg.darts} Darts, Woche ab` });
  const months = groupPeriods(units, 'month').filter((m) => (m.agg.darts || 0) >= 900 && m.agg.avg3);
  const bm = months.sort((a, b) => b.agg.avg3.value - a.agg.avg3.value)[0];
  if (bm) rec.push({ id: 'month', label: 'Bester Monat (Average)', value: bm.agg.avg3.value, decimals: 1, date: bm.key + '-01', monthKey: bm.key });
  // Siegesserie (manuelle Spiele)
  let streak = 0, bestStreak = 0, streakEnd = null;
  for (const u of units.filter((x) => x.type === 'game' && x.result)) {
    streak = u.result === 'win' ? streak + 1 : 0;
    if (streak > bestStreak) { bestStreak = streak; streakEnd = u.date; }
  }
  if (bestStreak > 1) rec.push({ id: 'streak', label: 'Längste Siegesserie', value: bestStreak, decimals: 0, date: streakEnd, unitLabel: ' Siege' });
  return rec;
}

/** Bestwert einer Kennzahl über Einheiten bzw. Tage (für KPI-Kacheln) */
export function bestOf(units, metric, minDarts = 90) {
  if (['avg3', 'first9', 'scoring'].includes(metric)) {
    const q = units.filter((u) => isNum(u[metric]) && (metric !== 'avg3' || !isNum(u.darts) || u.darts >= minDarts));
    return q.length ? Math.max(...q.map((u) => u[metric])) : null;
  }
  if (metric === 'checkout') {
    const r = units.map((u) => (isNum(u.coHits) && u.coAtt >= 5 ? (u.coHits / u.coAtt) * 100 : isNum(u.coRate) && (u.coW || 0) >= 3 ? u.coRate : null)).filter(isNum);
    return r.length ? Math.max(...r) : null;
  }
  if (metric === 'highFinish') { const v = units.map((u) => u.highFinish).filter(isNum); return v.length ? Math.max(...v) : null; }
  if (metric === 'bestLeg') { const v = units.map((u) => u.bestLeg).filter(isNum); return v.length ? Math.min(...v) : null; }
  if (metric === 'consistency' || metric === 'winRate' || metric === 'trainingMin') return null;
  const days = byDay(units).map((d) => metricValue(d.agg, metric)).filter(isNum);
  return days.length ? Math.max(...days) : null;
}

/* =====================================================================
   Erweiterte Analysen
   ===================================================================== */
export function thresholds(units) {
  const v = units.map((u) => u.avg3).filter(isNum);
  if (v.length < MIN.consistency) return null;
  const m = mean(v), s = sd(v);
  return { good: m + 0.75 * s, bad: m - 0.75 * s, mean: m, sd: s };
}

export function goodBad(units, th) {
  if (!th) return null;
  const v = units.filter((u) => isNum(u.avg3));
  return { n: v.length, good: v.filter((u) => u.avg3 >= th.good).length, bad: v.filter((u) => u.avg3 <= th.bad).length };
}

export function breakAnalysis(units, minGap = 4) {
  const days = byDay(units.filter((u) => isNum(u.avg3)));
  const events = [];
  for (let i = 1; i < days.length; i++) {
    const gap = dayDiff(days[i - 1].date, days[i].date) - 1;
    if (gap < minGap) continue;
    const before = days.slice(Math.max(0, i - 5), i).flatMap((d) => d.units);
    const b = wavg(before, 'avg3', (u) => u.darts);
    const a = days[i].agg.avg3;
    if (b && a) events.push({ date: days[i].date, gap, before: b.value, after: a.value, diff: a.value - b.value });
  }
  return { events, meanDiff: events.length ? mean(events.map((e) => e.diff)) : null };
}

export function trainingMinutes(data, from = null, to = null) {
  const inR = (d) => d && (!from || d >= from) && (!to || d <= to);
  let total = 0, sessions = 0;
  const byDate = new Map();
  const add = (d, m) => { total += m; sessions++; byDate.set(d, (byDate.get(d) || 0) + m); };
  for (const r of data.results || []) if (!r.planId && isNum(r.durationMin) && inR(r.date)) add(r.date, r.durationMin);
  for (const p of data.plans || []) if (p.status === 'done' && isNum(p.actualMinutes) && inR(p.completedDate)) add(p.completedDate, p.actualMinutes);
  for (const g of data.games || []) {
    if (isNum(g.durationMin) && inR(g.date) && groupOfCategory(data.settings, g.category) === 'training') add(g.date, g.durationMin);
  }
  return { total: sessions ? total : null, sessions, byDate };
}

export function volumeVsPerformance(units, data) {
  const weeks = groupPeriods(units, 'week');
  const tm = trainingMinutes(data);
  const pts = weeks.filter((w) => w.agg.avg3).map((w) => {
    let mins = 0;
    for (const [d, m] of tm.byDate) if (weekStart(d) === w.key) mins += m;
    return { week: w.key, darts: w.agg.darts, minutes: mins || null, avg: w.agg.avg3.value };
  });
  const withDarts = pts.filter((p) => isNum(p.darts));
  const withMin = pts.filter((p) => isNum(p.minutes));
  return {
    points: pts,
    rDarts: withDarts.length >= MIN.corr ? pearson(withDarts.map((p) => p.darts), withDarts.map((p) => p.avg)) : null,
    nDarts: withDarts.length,
    rMin: withMin.length >= MIN.corr ? pearson(withMin.map((p) => p.minutes), withMin.map((p) => p.avg)) : null,
    nMin: withMin.length,
  };
}

export function opponentStats(units) {
  const m = new Map();
  for (const u of units.filter((x) => x.type === 'game' && x.opponent)) {
    const k = u.opponent.trim();
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(u);
  }
  return [...m.entries()].map(([name, us]) => ({ name, n: us.length, agg: aggregate(us) })).sort((a, b) => b.n - a.n);
}

export function decidingLegs(games) {
  const dec = [], other = [];
  for (const g of games) {
    const legs = (g.legs || []).filter((l) => l.won === true || l.won === false);
    if (!legs.length || !isNum(g.bestOf) || g.format === 'sets') continue;
    const target = Math.ceil(g.bestOf / 2);
    let w = 0, l = 0;
    for (const leg of legs) {
      const isDecider = w === target - 1 && l === target - 1;
      (isDecider ? dec : other).push({ won: leg.won, avg: legAvg(leg, g.mode) });
      if (leg.won) w++; else l++;
    }
  }
  const summarize = (arr) => ({ n: arr.length, won: arr.filter((x) => x.won).length, avg: mean(arr.map((x) => x.avg).filter(isNum)) });
  return { decider: summarize(dec), other: summarize(other) };
}

export function afterBadVisits(games, threshold = 41) {
  const afterBad = [], all = [];
  for (const g of games) {
    for (const leg of g.legs || []) {
      if (!Array.isArray(leg.visits) || !isNum(g.mode)) continue;
      let rest = g.mode;
      const scoring = [];
      for (const v of leg.visits) { scoring.push({ v, scoringPhase: rest > 170 }); rest -= v; }
      for (let i = 0; i < scoring.length; i++) {
        if (!scoring[i].scoringPhase) continue;
        all.push(scoring[i].v);
        if (scoring[i].v < threshold && scoring[i + 1]?.scoringPhase) afterBad.push(scoring[i + 1].v);
      }
    }
  }
  return { n: afterBad.length, afterBad: mean(afterBad), overall: mean(all), nAll: all.length };
}

export function compareByCategory(units, settings) {
  const th = thresholds(units);
  const groups = new Map();
  for (const u of units) {
    if (!u.category) continue;
    if (!groups.has(u.category)) groups.set(u.category, []);
    groups.get(u.category).push(u);
  }
  const describe = (us) => {
    const agg = aggregate(us);
    const peakUnits = us.filter((u) => isNum(u.avg3) && (!isNum(u.darts) || u.darts >= 60));
    const gb = goodBad(us, th);
    return { n: us.length, agg, peak: peakUnits.length ? Math.max(...peakUnits.map((u) => u.avg3)) : null, badRate: gb && gb.n ? (gb.bad / gb.n) * 100 : null };
  };
  const cats = [...groups.entries()].map(([id, us]) => ({ id, ...describe(us) }));
  const byGroup = {};
  for (const g of ['training', 'casual', 'competition']) {
    const us = units.filter((u) => u.group === g);
    byGroup[g] = us.length ? describe(us) : null;
  }
  return { cats, byGroup, th };
}

export function gapOverTime(units) {
  return groupPeriods(units, 'month').map((m) => {
    const t = wavg(m.units.filter((u) => u.group === 'training'), 'avg3', (u) => u.darts);
    const c = wavg(m.units.filter((u) => u.group === 'competition'), 'avg3', (u) => u.darts);
    return { key: m.key, training: t?.value ?? null, competition: c?.value ?? null, gap: t && c ? c.value - t.value : null };
  }).filter((x) => isNum(x.gap));
}

export function beforeAfter(units, date, windowDays = 30) {
  const before = units.filter((u) => u.date >= addDays(date, -windowDays) && u.date < date);
  const after = units.filter((u) => u.date >= date && u.date <= addDays(date, windowDays - 1));
  const b = aggregate(before), a = aggregate(after);
  return { before: b, after: a, diffAvg: b.avg3 && a.avg3 ? a.avg3.value - b.avg3.value : null };
}

export function correlationStrength(r) {
  const x = Math.abs(r);
  if (x < 0.2) return 'kein erkennbarer';
  if (x < 0.4) return 'schwacher';
  if (x < 0.6) return 'mittlerer';
  return 'starker';
}

export function exerciseStats(ex, results) {
  const rs = results.filter((r) => r.exerciseId === ex.id && isNum(r.value));
  if (!rs.length) return { n: 0, best: null, last: null, trend: null };
  const vals = rs.map((r) => r.value);
  const best = ex.higherIsBetter === false ? Math.min(...vals) : Math.max(...vals);
  let trendV = null;
  if (rs.length >= 4) {
    const lr = linreg(rs.map((_, i) => i), vals);
    if (lr) trendV = lr.slope * (rs.length - 1) * (ex.higherIsBetter === false ? -1 : 1);
  }
  const half = Math.floor(rs.length / 2);
  const firstHalf = rs.length >= 6 ? mean(vals.slice(0, half)) : null;
  const secondHalf = rs.length >= 6 ? mean(vals.slice(half)) : null;
  return { n: rs.length, best, last: rs[rs.length - 1], trend: trendV, firstHalf, secondHalf, results: rs };
}
