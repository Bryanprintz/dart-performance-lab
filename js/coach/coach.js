// Regelbasierter Dart-Coach: jede Aussage nennt ihre Datengrundlage
import { isNum, addDays, todayStr, fmt, fmtSigned, weekStart, fmtDate, pearson } from '../core/util.js';
import {
  buildUnits, inRange, aggregate, aGame, trend, compareByCategory, exerciseStats, breakAnalysis,
  trainingMinutes, MIN, correlationStrength, unitFromGame,
} from '../core/stats.js';
import { MENTAL_PRE } from '../core/models.js';

export const FOCUS = {
  checkout: { label: 'Checkout & Doppel', cats: ['doubles', 'finishes'] },
  scoring: { label: 'Scoring', cats: ['scoring', 'grouping'] },
  consistency: { label: 'Konstanz', cats: ['grouping', 'feel'] },
  pressure: { label: 'Druck & Matchplay', cats: ['pressure', 'matchplay', 'mental'] },
  first9: { label: 'Startphase (First 9)', cats: ['scoring', 'grouping'] },
};

/** Orientierungswert (Faustregel, keine Norm): typische Checkout-Quote bei gegebenem Average */
export const expectedCheckout = (avg) => Math.max(5, Math.min(50, 0.55 * avg - 10));

const METRIC_CHANGE = [
  { key: 'avg3', label: '3-Dart-Average', thr: 1.0, d: 1, unit: '' },
  { key: 'first9', label: 'First 9 Average', thr: 1.5, d: 1, unit: '' },
  { key: 'checkout', label: 'Checkout-Quote', thr: 2.0, d: 1, unit: ' %-Pkt.' },
  { key: 'scoring', label: 'Scoring-Average', thr: 1.0, d: 1, unit: '' },
];

export function runCoach(data, today = todayStr()) {
  const all = buildUnits(data);
  const res = { empty: all.length === 0, findings: [], answers: {}, today };
  if (res.empty) return res;
  const add = (f) => res.findings.push({ score: 0, evidence: [], ...f });

  const last30 = inRange(all, addDays(today, -29), today);
  const prev30 = inRange(all, addDays(today, -59), addDays(today, -30));
  const A = aggregate(last30), P = aggregate(prev30);
  const useRecent = last30.length >= 5;
  const base = useRecent ? last30 : all;
  const B = aggregate(base);
  const baseLabel = useRecent ? 'letzte 30 Tage' : 'gesamter Zeitraum';
  res.baseLabel = baseLabel;
  res.baseN = base.length;

  if (last30.length < 5) {
    add({ id: 'data', type: 'info', title: 'Wenig aktuelle Daten', text: `In den letzten 30 Tagen liegen nur ${last30.length} Einheiten vor. Einschätzungen beruhen auf dem ${baseLabel} (${base.length} Einheiten).`, evidence: [] });
  }

  // 1) Veränderungen 30 Tage vs. vorherige 30 Tage
  for (const m of METRIC_CHANGE) {
    const a = A[m.key], p = P[m.key];
    if (!a || !p || a.n < MIN.trend || p.n < MIN.trend) continue;
    const d = a.value - p.value;
    const ev = [`Vorherige 30 Tage: ${fmt(p.value, m.d)} (n = ${p.n})`, `Letzte 30 Tage: ${fmt(a.value, m.d)} (n = ${a.n})`];
    if (a.method !== 'weighted' || p.method !== 'weighted') ev.push('Aus Tageswerten genähert (keine Rohdaten).');
    if (d >= m.thr) add({ id: 'up-' + m.key, type: 'improvement', metric: m.key, title: `${m.label} verbessert`, text: `${fmtSigned(d, m.d, m.unit)} gegenüber den 30 Tagen davor.`, evidence: ev, score: d / m.thr });
    else if (d <= -m.thr) add({ id: 'down-' + m.key, type: 'decline', metric: m.key, title: `${m.label} verschlechtert`, text: `${fmtSigned(d, m.d, m.unit)} gegenüber den 30 Tagen davor.`, evidence: ev, score: -d / m.thr });
  }

  const avg = B.avg3?.value, co = B.checkout?.value, sc = B.scoring?.value, f9 = B.first9?.value;

  // 2) Checkout im Verhältnis zum Scoring-Niveau
  if (isNum(avg) && isNum(co) && B.checkout.n >= MIN.trend) {
    const exp = expectedCheckout(avg);
    const diff = co - exp;
    const ev = [`Checkout-Quote (${baseLabel}): ${fmt(co, 1)} % (n = ${B.checkout.n})`, `Orientierungswert bei Average ${fmt(avg, 1)}: ca. ${fmt(exp, 0)} % (Faustregel)`];
    if (diff <= -3) add({ id: 'w-checkout', type: 'weakness', focus: 'checkout', title: 'Checkout-Schwäche', text: `Deine Checkout-Quote liegt ${fmt(-diff, 1)} Prozentpunkte unter dem, was bei deinem Scoring-Niveau typisch ist. Mehr Doppeltraining verspricht hier den größten Hebel.`, evidence: ev, score: 1 + (-diff / exp) * 3 });
    else if (diff >= 3) add({ id: 's-checkout', type: 'strength', focus: 'checkout', title: 'Starkes Checkout', text: `Deine Checkout-Quote liegt ${fmt(diff, 1)} Prozentpunkte über dem typischen Wert für deinen Average. Der größere Hebel liegt aktuell im Scoring.`, evidence: ev, score: 0.5 });
  }

  // 3) Scoring vs. Gesamt-Average (Scolia-Scoring-Wert)
  if (isNum(sc) && isNum(avg) && B.scoring.n >= MIN.trend) {
    const gap = sc - avg;
    const ev = [`Scoring-Average: ${fmt(sc, 1)}`, `3-Dart-Average: ${fmt(avg, 1)}`, `Differenz: ${fmt(gap, 1)} Punkte`];
    if (gap >= 7) add({ id: 'w-finishphase', type: 'weakness', focus: 'checkout', title: 'Leistungsverlust im Finish-Bereich', text: `Dein Scoring-Average liegt ${fmt(gap, 1)} Punkte über deinem Gesamt-Average. Im Finish-Bereich gehen überdurchschnittlich viele Darts verloren.`, evidence: ev, score: 1 + (gap - 7) / 5 });
  }

  // 4) First 9 vs. Average
  if (isNum(f9) && isNum(avg) && B.first9.n >= MIN.trend) {
    const g = f9 - avg;
    const ev = [`First 9: ${fmt(f9, 1)}`, `3-Dart-Average: ${fmt(avg, 1)}`, `Differenz: ${fmt(g, 1)}`];
    if (g < 3) add({ id: 'w-start', type: 'weakness', focus: 'first9', title: 'Schwache Startphase', text: 'Deine ersten neun Darts liegen kaum über deinem Gesamt-Average. Üblicherweise ist die Startphase deutlich stärker – Scoring-Gruppierung auf T20/T19 trainieren.', evidence: ev, score: 1 + (3 - g) / 3 });
    else if (g > 14) add({ id: 'w-mid', type: 'weakness', focus: 'checkout', title: 'Starker Start, Abfall im Leg', text: `Dein First 9 liegt ${fmt(g, 1)} Punkte über dem Gesamt-Average. Nach starkem Beginn verlierst du im weiteren Leg – oft im Bereich unter 170 und auf den Doppeln.`, evidence: ev, score: 0.8 + (g - 14) / 6 });
  }

  // 5) Konstanz
  const c = B.consistency;
  if (c && isNum(c.cv)) {
    const ev = [`Standardabweichung: ${fmt(c.sd, 1)} Punkte (n = ${c.n} Einheiten)`, `Variationskoeffizient: ${fmt(c.cv * 100, 1)} %`];
    if (c.cv > 0.09) add({ id: 'w-consistency', type: 'weakness', focus: 'consistency', title: 'Fehlende Konstanz', text: 'Deine Averages schwanken stark von Einheit zu Einheit. Gruppierungs- und Rhythmustraining sowie eine feste Routine stabilisieren das Niveau.', evidence: ev, score: 1 + (c.cv - 0.09) * 20 });
    else if (c.cv < 0.05) add({ id: 's-consistency', type: 'strength', focus: 'consistency', title: 'Hohe Konstanz', text: 'Deine Leistung ist sehr stabil.', evidence: ev, score: 0.4 });
  }

  // 6) Form / A-Game
  const ag = aGame(all, today, { games: data.games });
  res.aGame = ag;
  if (ag.ok) {
    const ev = [`A-Game (Ø deiner ${ag.topN} besten Einheiten): ${fmt(ag.A, 1)}`, `Normalniveau (Median): ${fmt(ag.B, 1)}`, `Aktuell (letzte ${ag.currentN} Einheiten): ${fmt(ag.current, 1)}`];
    if (ag.level === 'low') add({ id: 'form-low', type: 'warning', title: 'Mögliches Formtief', text: 'Deine letzten Einheiten liegen unter deinem üblichen Niveau. Fokus auf Rhythmus und kurze, qualitativ hochwertige Einheiten statt Umfang.', evidence: ev, score: 1.5 });
    else if (ag.level === 'a') add({ id: 'form-a', type: 'improvement', title: 'Du bist in Topform', text: 'Deine letzten Einheiten liegen auf A-Game-Niveau.', evidence: ev, score: 1 });
  }

  // 7) Langfristiger Trend / Stagnation (90 Tage)
  const tr = trend(inRange(all, addDays(today, -89), today));
  if (tr && tr.n >= 10 && tr.spanDays >= 45) {
    const ev = [`Trend über ${tr.spanDays} Tage: ${fmtSigned(tr.perMonth, 2)} Punkte pro Monat (n = ${tr.n})`];
    if (Math.abs(tr.perMonth) < 0.4) add({ id: 'stagnation', type: 'warning', focus: 'scoring', title: 'Stagnation', text: 'Dein Average hat sich in den letzten drei Monaten kaum verändert. Neue Trainingsreize (andere Übungen, Matchplay, Technik-Check) können helfen.', evidence: ev, score: 1 });
    else if (tr.perMonth >= 0.8) add({ id: 'trend-up', type: 'improvement', title: 'Positive Entwicklung', text: `Dein Average steigt im Schnitt um ${fmt(tr.perMonth, 1)} Punkte pro Monat.`, evidence: ev, score: tr.perMonth });
    else if (tr.perMonth <= -0.8) add({ id: 'trend-down', type: 'decline', title: 'Abwärtstrend', text: `Dein Average sinkt im Schnitt um ${fmt(-tr.perMonth, 1)} Punkte pro Monat.`, evidence: ev, score: -tr.perMonth });
  }

  // 8) Training vs. Wettkampf
  const cmp = compareByCategory(buildUnits(data, { mode: 'categories' }), data.settings);
  const t = cmp.byGroup.training, w = cmp.byGroup.competition;
  if (t?.agg.avg3 && w?.agg.avg3 && t.n >= MIN.compare && w.n >= MIN.compare) {
    const gapPct = ((w.agg.avg3.value - t.agg.avg3.value) / t.agg.avg3.value) * 100;
    const ev = [`Training: ${fmt(t.agg.avg3.value, 1)} (n = ${t.n})`, `Wettkampf: ${fmt(w.agg.avg3.value, 1)} (n = ${w.n})`, `Differenz: ${fmtSigned(gapPct, 1, ' %')}`];
    if (gapPct <= -5) add({ id: 'w-pressure', type: 'weakness', focus: 'pressure', title: 'Leistungsabfall im Wettkampf', text: `Im Wettkampf spielst du ${fmt(-gapPct, 1)} % schwächer als im Training. Drucktraining, Matchsimulation und eine feste Pre-Match-Routine schließen diese Lücke.`, evidence: ev, score: 1 + (-gapPct - 5) / 5 });
    else if (gapPct >= 0) add({ id: 's-pressure', type: 'strength', title: 'Wettkampfstark', text: 'Im Wettkampf erreichst du mindestens dein Trainingsniveau.', evidence: ev, score: 0.4 });
  }

  // 9) Trainingspausen
  const br = breakAnalysis(all, data.settings.analysis?.breakDays || 4);
  if (br.events.length >= 3 && br.meanDiff <= -2) {
    add({ id: 'breaks', type: 'info', title: 'Leistungsverlust nach Pausen', text: `Nach Pausen von mindestens ${data.settings.analysis?.breakDays || 4} Tagen liegt deine erste Einheit im Schnitt ${fmt(-br.meanDiff, 1)} Punkte unter dem Niveau davor. Regelmäßige kurze Einheiten könnten das abfedern.`, evidence: [`${br.events.length} Pausen ausgewertet`], score: 0.6 });
  }

  // 10) Wirkung von Übungen (Zusammenhang, keine Kausalität)
  const effects = [];
  for (const ex of data.exercises) {
    const s = exerciseStats(ex, data.results);
    if (s.n < 4) continue;
    const improved = isNum(s.firstHalf) && isNum(s.secondHalf) ? (ex.higherIsBetter === false ? s.secondHalf < s.firstHalf : s.secondHalf > s.firstHalf) : (s.trend > 0);
    const firstDate = s.results[0].date;
    const metric = ex.focus?.includes('checkout') ? 'checkout' : 'avg3';
    const before = aggregate(inRange(all, addDays(firstDate, -30), addDays(firstDate, -1)))[metric];
    const since = aggregate(inRange(all, firstDate, today))[metric];
    const ev = [`${s.n} Ergebnisse seit ${fmtDate(firstDate)}`];
    if (isNum(s.firstHalf)) ev.push(`Ø erste Hälfte: ${fmt(s.firstHalf, 1)} · Ø zweite Hälfte: ${fmt(s.secondHalf, 1)}`);
    let metricNote = '';
    if (before && since && before.n >= MIN.trend && since.n >= MIN.trend) {
      const d = since.value - before.value;
      metricNote = ` Seit Beginn der Übung: ${metric === 'checkout' ? 'Checkout-Quote' : 'Average'} ${fmtSigned(d, 1)} (Zusammenhang, kein Wirkungsnachweis).`;
      ev.push(`${metric === 'checkout' ? 'Checkout' : 'Average'} 30 Tage davor: ${fmt(before.value, 1)} · seitdem: ${fmt(since.value, 1)}`);
    }
    effects.push({ exercise: ex, improved, text: `${improved ? 'Übungsergebnisse verbessert' : 'Übungsergebnisse nicht verbessert'}.${metricNote}`, evidence: ev });
  }
  res.effects = effects;

  // 11) Mentale Zusammenhänge
  res.mental = mentalCorrelations(data);
  for (const c2 of res.mental.filter((x) => x.n >= 8 && Math.abs(x.r) >= 0.4).slice(0, 2)) {
    add({ id: 'mental-' + c2.key, type: 'info', title: `Möglicher Zusammenhang: ${c2.label}`, text: `Zwischen „${c2.label}“ vor dem Spiel und deinem Average zeigt sich ein ${correlationStrength(c2.r)} ${c2.r > 0 ? 'positiver' : 'negativer'} Zusammenhang. Das ist eine Korrelation – kein Beweis für Ursache und Wirkung.`, evidence: [`r = ${fmt(c2.r, 2)}, n = ${c2.n} Spiele`], score: 0.5 });
  }

  // Antworten
  const weaknesses = res.findings.filter((f) => f.type === 'weakness').sort((a, b) => b.score - a.score);
  res.answers.weakness = weaknesses[0] || null;
  res.answers.weaknesses = weaknesses;
  res.answers.improved = res.findings.filter((f) => f.type === 'improvement').sort((a, b) => b.score - a.score);
  res.answers.declined = res.findings.filter((f) => f.type === 'decline' || f.type === 'warning').sort((a, b) => b.score - a.score);
  const focus = res.answers.weakness?.focus || (res.findings.find((f) => f.type === 'strength' && f.focus === 'checkout') ? 'scoring' : null) || 'scoring';
  res.focus = focus;
  res.answers.nextFocus = nextTrainingText(res, focus);
  res.answers.exercises = recommendExercises(data, focus, A.avg3?.value ?? B.avg3?.value);
  return res;
}

function nextTrainingText(res, focus) {
  const w = res.answers.weakness;
  const f = FOCUS[focus];
  if (!w) return { focus, title: `Schwerpunkt: ${f.label}`, text: 'Keine eindeutige Schwäche erkennbar. Halte dein Niveau mit ausgewogenem Training und baue gezielt Scoring-Power auf.' };
  return { focus, title: `Schwerpunkt: ${f.label}`, text: `Begründung: ${w.title}. ${w.text}` };
}

export function levelMaxDifficulty(avg) {
  if (!isNum(avg)) return 3;
  if (avg < 40) return 2;
  if (avg < 55) return 3;
  if (avg < 70) return 4;
  return 5;
}

export function recommendExercises(data, focus, avg, limit = 4) {
  const cats = FOCUS[focus]?.cats || [];
  const maxD = levelMaxDifficulty(avg);
  const scored = data.exercises
    .filter((e) => cats.includes(e.category) || e.focus?.includes(focus))
    .map((e) => {
      const s = exerciseStats(e, data.results);
      let score = (cats.indexOf(e.category) >= 0 ? 2 - cats.indexOf(e.category) * 0.3 : 0.5) + (e.focus?.includes(focus) ? 1 : 0);
      if (e.difficulty > maxD) score -= 1.5;
      if (s.n > 0) score += 0.4; // messbarer Fortschritt
      if (s.n >= 4 && s.trend != null && s.trend < 0) score += 0.6; // stagnierende Übung erneut angehen
      return { exercise: e, stats: s, score, reason: e.difficulty > maxD ? 'anspruchsvoll für dein aktuelles Niveau' : s.n ? `${s.n}× absolviert, Bestwert ${fmt(s.best, 0)}` : 'noch nicht absolviert' };
    })
    .sort((a, b) => b.score - a.score);
  return scored.slice(0, limit);
}

export function mentalCorrelations(data) {
  // alle manuellen Spiele (auch „in Scolia enthalten“) sind für Zusammenhänge relevant
  const byKey = new Map(data.games.map((g) => [g.id, unitFromGame(g, data.settings)]));
  const pairs = data.mental.filter((m) => m.gameId && byKey.get(m.gameId) && isNum(byKey.get(m.gameId).avg3));
  const vars = [
    ...MENTAL_PRE.map((v) => ({ key: v.key, label: v.label, get: (m) => m.pre?.[v.key] })),
    { key: 'symptoms', label: 'Anzahl körperlicher/mentaler Symptome', get: (m) => (m.pre ? Object.values(m.pre.symptoms || {}).filter(Boolean).length : null) },
  ];
  const out = [];
  for (const v of vars) {
    const xs = [], ys = [];
    for (const m of pairs) { const x = v.get(m); if (isNum(x)) { xs.push(x); ys.push(byKey.get(m.gameId).avg3); } }
    if (xs.length < MIN.corr) { out.push({ key: v.key, label: v.label, n: xs.length, r: null }); continue; }
    out.push({ key: v.key, label: v.label, n: xs.length, r: pearson(xs, ys), xs, ys });
  }
  return out.sort((a, b) => Math.abs(b.r ?? 0) - Math.abs(a.r ?? 0));
}

/* ---------- Berichte ---------- */
export function reportRange(type, ref = todayStr()) {
  if (type === 'day') return { from: ref, to: ref, prev: { from: addDays(ref, -1), to: addDays(ref, -1) }, title: `Tagesbericht ${fmtDate(ref)}` };
  if (type === 'week') {
    const from = weekStart(ref), to = addDays(from, 6);
    return { from, to, prev: { from: addDays(from, -7), to: addDays(from, -1) }, title: `Wochenbericht ${fmtDate(from)} – ${fmtDate(to)}` };
  }
  const from = ref.slice(0, 7) + '-01';
  const [y, m] = from.split('-').map(Number);
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;
  const to = addDays(next, -1);
  const pm = m === 1 ? `${y - 1}-12-01` : `${y}-${String(m - 1).padStart(2, '0')}-01`;
  return { from, to, prev: { from: pm, to: addDays(from, -1) }, title: `Monatsbericht ${['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'][m - 1]} ${y}` };
}

export function buildReport(data, type, ref = todayStr()) {
  const r = reportRange(type, ref);
  const all = buildUnits(data);
  const cur = inRange(all, r.from, r.to), prev = inRange(all, r.prev.from, r.prev.to);
  const A = aggregate(cur), P = aggregate(prev);
  const notes = [];
  if (!cur.length) notes.push('In diesem Zeitraum wurden keine Leistungsdaten erfasst.');
  for (const m of METRIC_CHANGE) {
    const a = A[m.key], p = P[m.key];
    if (a && p) {
      const d = a.value - p.value;
      if (Math.abs(d) >= m.thr) notes.push(`${m.label}: ${fmtSigned(d, 1, m.unit)} gegenüber dem Vorzeitraum (${fmt(p.value, 1)} → ${fmt(a.value, 1)}).`);
    }
  }
  const bestUnit = cur.filter((u) => isNum(u.avg3)).sort((a, b) => b.avg3 - a.avg3)[0] || null;
  const tm = trainingMinutes(data, r.from, r.to);
  const results = data.results.filter((x) => x.date >= r.from && x.date <= r.to);
  const coach = runCoach(data, r.to < todayStr() ? r.to : todayStr());
  return { ...r, type, units: cur, agg: A, prevAgg: P, notes, bestUnit, training: tm, results, coach };
}
