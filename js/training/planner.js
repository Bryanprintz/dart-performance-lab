// Generator für individuelle Trainingspläne
import { isNum, todayStr, dayDiff } from '../core/util.js';
import { FOCUS, recommendExercises, levelMaxDifficulty } from '../coach/coach.js';
import { exerciseStats } from '../core/stats.js';

const COMPLEMENT = { checkout: 'scoring', scoring: 'checkout', consistency: 'scoring', pressure: 'checkout', first9: 'checkout' };
const round5 = (m) => Math.max(5, Math.round(m / 5) * 5);

export function generatePlan(data, coach, { minutes, focus = 'auto', competitionDate = null, today = todayStr() }) {
  minutes = Math.max(10, Math.min(480, Math.round(minutes)));
  const primary = focus === 'auto' ? coach.focus || 'scoring' : focus;
  const secondW = coach.answers?.weaknesses?.find((w) => w.focus && w.focus !== primary);
  const secondary = secondW?.focus || COMPLEMENT[primary] || 'scoring';
  const avg = coach.aGame?.ok ? coach.aGame.current : null;
  const maxD = levelMaxDifficulty(avg);
  const daysToComp = competitionDate ? dayDiff(today, competitionDate) : null;
  const compSoon = isNum(daysToComp) && daysToComp >= 0 && daysToComp <= 14;

  const used = new Set();
  const pick = (f, cats = null) => {
    let cands = recommendExercises(data, f, avg, 20).filter((c) => !used.has(c.exercise.id));
    if (cats) cands = data.exercises.filter((e) => cats.includes(e.category) && !used.has(e.id) && e.difficulty <= maxD + 1)
      .map((e) => ({ exercise: e, stats: exerciseStats(e, data.results), reason: 'Matchnähe' }));
    const c = cands[0];
    if (c) used.add(c.exercise.id);
    return c;
  };

  const blocks = [];
  const warm = minutes >= 90 ? 10 : minutes >= 25 ? 5 : 0;
  if (warm) {
    const w = data.exercises.find((e) => e.id === 'big_single') || data.exercises.find((e) => e.category === 'grouping');
    if (w) { used.add(w.id); blocks.push({ exerciseId: w.id, minutes: warm, role: 'Aufwärmen', reason: 'Rhythmus finden, Wurfarm aufwärmen' }); }
  }
  let rest = minutes - warm;
  const shares = minutes <= 20 ? [['primary', 1]] : compSoon
    ? [['primary', 0.4], ['match', 0.4], ['secondary', 0.2]]
    : [['primary', 0.55], ['secondary', 0.25], ['match', 0.2]];

  const roleLabel = { primary: `Schwerpunkt: ${FOCUS[primary].label}`, secondary: `Ergänzung: ${FOCUS[secondary].label}`, match: compSoon ? 'Wettkampfvorbereitung' : 'Matchplay' };
  for (const [role, share] of shares) {
    let m = round5(rest * share);
    const parts = m > 30 ? [round5(m / 2), m - round5(m / 2)] : [m];
    for (const pm of parts) {
      const c = role === 'match' ? pick(null, ['matchplay', 'pressure']) : pick(role === 'primary' ? primary : secondary);
      if (!c) continue;
      const reason = role === 'primary'
        ? (coach.answers?.weakness ? `Größte Schwäche: ${coach.answers.weakness.title}` : 'Ausgewogenes Scoring-Training')
        : role === 'secondary' ? (secondW ? `Weitere Schwäche: ${secondW.title}` : 'Ausgleich zum Schwerpunkt')
          : compSoon ? `Wettkampf in ${daysToComp} Tag${daysToComp === 1 ? '' : 'en'}` : 'Übertrag in die Spielpraxis';
      blocks.push({ exerciseId: c.exercise.id, minutes: pm, role: roleLabel[role], reason: `${reason} · ${c.reason}` });
    }
  }
  // Summe exakt an Vorgabe anpassen
  let total = blocks.reduce((s, b) => s + b.minutes, 0);
  while (total > minutes) {
    const b = blocks.filter((x) => x.minutes > 5).sort((x, y) => y.minutes - x.minutes)[0];
    if (!b) break;
    const d = Math.min(5, total - minutes, b.minutes - 5);
    b.minutes -= d; total -= d;
  }
  if (blocks.length && total < minutes) {
    const main = blocks.filter((x) => x.role !== 'Aufwärmen').sort((x, y) => y.minutes - x.minutes)[0] || blocks[0];
    main.minutes += minutes - total;
  }
  return {
    minutes, focus: primary, secondary, competitionDate, compSoon, daysToComp, level: avg, maxDifficulty: maxD,
    blocks, basedOn: coach.answers?.weakness ? coach.answers.weakness.title : null,
  };
}
