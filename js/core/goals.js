// Ziele & Meilensteine: Unterscheidung einmalige Bestleistung vs. nachhaltiges Niveau
import { isNum, todayStr, addDays, toDateStr } from './util.js';
import { buildUnits, aggregate, rollingSeries, inRange, compareByCategory, gapOverTime, legDarts } from './stats.js';

export const GOAL_TYPES = {
  metric: 'Kennzahl erreichen',
  competition: 'Wettkampf-Average erreichen',
  legsUnder: 'Legs unter X Darts',
  gap: 'Differenz Training/Wettkampf reduzieren',
  manual: 'Eigenes Ziel (abhaken)',
};
export const GOAL_METRICS = {
  avg3: { label: '3-Dart-Average', decimals: 1, unit: '' },
  first9: { label: 'First 9 Average', decimals: 1, unit: '' },
  checkout: { label: 'Checkout-Quote', decimals: 1, unit: '%' },
  winRate: { label: 'Siegquote', decimals: 0, unit: '%' },
};
export const SUSTAIN_DAYS = 30;

const metricOfUnit = (u, m) => {
  if (m === 'checkout') return isNum(u.coHits) && u.coAtt > 0 ? (u.coHits / u.coAtt) * 100 : u.coRate;
  return u[m];
};

export function evaluateGoal(goal, data, today = todayStr()) {
  const all = buildUnits(data);
  const r = { goal, current: null, target: goal.target, progress: null, achieved: false, peak: null, peakDate: null, sustained: null, history: [], milestones: [], unit: '', decimals: 1, lowerBetter: false, note: '' };

  if (goal.type === 'manual') {
    r.achieved = !!goal.done; r.progress = goal.done ? 1 : 0; r.note = goal.done ? `Erledigt am ${goal.doneDate || '–'}` : 'Offen';
    return r;
  }

  if (goal.type === 'metric' || goal.type === 'competition') {
    const m = goal.type === 'competition' ? 'avg3' : goal.metric;
    const def = GOAL_METRICS[m];
    r.unit = def.unit; r.decimals = def.decimals;
    const units = goal.type === 'competition' ? buildUnits(data, { mode: 'categories' }).filter((u) => u.group === 'competition') : all;
    const minDarts = data.settings.analysis?.minDartsRecord || 90;
    // einmalige Bestleistung
    if (m !== 'winRate') {
      const q = units.filter((u) => isNum(metricOfUnit(u, m)) && (m !== 'avg3' || !isNum(u.darts) || u.darts >= minDarts) && (m !== 'checkout' || (u.coAtt || 0) >= 5 || (u.coW || 0) >= 3));
      for (const u of q) {
        const v = metricOfUnit(u, m);
        if (!isNum(r.peak) || v > r.peak) { r.peak = v; }
        if (!r.peakDate && v >= goal.target) r.peakDate = u.date;
      }
    }
    // nachhaltiges Niveau: rollierender 30-Tage-Wert
    const recent = inRange(units, addDays(today, -(SUSTAIN_DAYS - 1)), today);
    const agg = aggregate(recent);
    r.sustained = m === 'winRate' ? agg.winRate?.value ?? null : m === 'checkout' ? agg.checkout?.value ?? null : agg[m]?.value ?? null;
    r.sustainedN = recent.length;
    r.history = rollingSeries(units, m, SUSTAIN_DAYS);
    r.current = goal.mode === 'peak' ? r.peak : r.sustained;
    r.achieved = goal.mode === 'peak' ? isNum(r.peak) && r.peak >= goal.target : isNum(r.sustained) && r.sustained >= goal.target && recent.length >= 5;
    if (goal.mode !== 'peak' && isNum(r.sustained) && r.sustained >= goal.target && recent.length < 5) r.note = 'Zielwert erreicht, aber noch zu wenige Einheiten (mind. 5 in 30 Tagen) für ein nachhaltiges Niveau.';
    const start = isNum(goal.startValue) ? goal.startValue : r.history[0]?.value;
    if (isNum(r.current) && isNum(start) && goal.target > start) r.progress = Math.max(0, Math.min(1, (r.current - start) / (goal.target - start)));
    else if (isNum(r.current)) r.progress = Math.max(0, Math.min(1, r.current / goal.target));
    // Meilensteine aus Verlauf
    if (isNum(start) && goal.target > start) {
      for (const p of [0.25, 0.5, 0.75, 1]) {
        const thr = start + (goal.target - start) * p;
        const hit = r.history.find((x) => x.date >= toDateStr(new Date(goal.createdAt || 0)) && x.value >= thr);
        r.milestones.push({ label: `${Math.round(p * 100)} % (${thr.toFixed(def.decimals).replace('.', ',')}${def.unit})`, date: hit?.date || null });
      }
    }
    return r;
  }

  if (goal.type === 'legsUnder') {
    r.decimals = 0; r.unit = ' Legs';
    const limit = goal.legDarts || 21;
    const hits = [];
    for (const g of data.games) {
      const legs = (g.legs || []).filter((l) => l.won === true && isNum(legDarts(l)) && legDarts(l) <= limit);
      if (legs.length) legs.forEach(() => hits.push(g.date));
      else if (!(g.legs || []).length && isNum(g.stats?.bestLeg) && g.stats.bestLeg <= limit) hits.push(g.date);
    }
    hits.sort();
    r.current = hits.length;
    r.progress = Math.min(1, hits.length / goal.target);
    r.achieved = hits.length >= goal.target;
    r.history = hits.map((d, i) => ({ date: d, value: i + 1 }));
    r.note = `Gewonnene Legs mit höchstens ${limit} Darts (aus manuell erfassten Legs/Spielen).`;
    for (const p of [0.25, 0.5, 0.75, 1]) {
      const need = Math.ceil(goal.target * p);
      r.milestones.push({ label: `${need} Legs`, date: hits[need - 1] || null });
    }
    return r;
  }

  if (goal.type === 'gap') {
    r.lowerBetter = true; r.unit = ' %'; r.decimals = 1;
    const cmp = compareByCategory(buildUnits(data, { mode: 'categories' }), data.settings);
    const t = cmp.byGroup.training?.agg.avg3, w = cmp.byGroup.competition?.agg.avg3;
    if (t && w) {
      r.current = Math.abs(((w.value - t.value) / t.value) * 100);
      r.achieved = r.current <= goal.target;
      const start = isNum(goal.startValue) ? goal.startValue : null;
      r.progress = r.achieved ? 1 : isNum(start) && start > goal.target ? Math.max(0, Math.min(1, (start - r.current) / (start - goal.target))) : 0;
    } else r.note = 'Es werden Trainings- und Wettkampfdaten benötigt (Kategorien zuordnen).';
    r.history = gapOverTime(buildUnits(data, { mode: 'categories' })).map((g) => ({ date: g.key + '-15', value: Math.abs((g.gap / g.training) * 100) }));
    return r;
  }
  return r;
}

/** Startwert beim Anlegen eines Ziels erfassen (für Fortschritt/Meilensteine) */
export function goalStartValue(goal, data) {
  const tmp = evaluateGoal({ ...goal, startValue: null, createdAt: Date.now() }, data);
  if (goal.type === 'metric' || goal.type === 'competition') return goal.mode === 'peak' ? tmp.peak : tmp.sustained;
  if (goal.type === 'gap') return tmp.current;
  return null;
}
