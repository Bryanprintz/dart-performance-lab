// Dashboard: Kennzahlen mit Zeitraumfilter
import { loadAll } from '../core/repo.js';
import { buildUnits, aggregate, inRange, periodRange, daySeries, bestOf, trainingMinutes, personalRecords, wavg } from '../core/stats.js';
import { runCoach, FOCUS } from '../coach/coach.js';
import { evaluateGoal } from '../core/goals.js';
import { fmt, fmtDate, isNum, fmtMinutes, todayStr } from '../core/util.js';
import { h, pageHeader, iconBtn, card, statTile, periodPicker, emptyState, btn, icon } from '../ui/ui.js';
import { getState, setState } from '../state.js';
import { goalRow, activityRow } from './home.js';

export async function render(root) {
  const data = await loadAll();
  const st = getState();
  root.append(pageHeader('Dashboard', { actions: [iconBtn('upload', 'Import', () => (location.hash = '#/import')), iconBtn('plus', 'Spiel erfassen', () => (location.hash = '#/games/new'))] }));
  const body = h('div');
  root.append(periodPicker({ ...st.period }, (p) => { setState({ period: p }); draw(); }), body);

  const allUnits = buildUnits(data);
  if (!allUnits.length) {
    body.append(card(null, emptyState('dashboard', 'Noch keine Daten', 'Importiere Scolia-CSV-Dateien oder erfasse Spiele manuell.', [btn('Importieren', { kind: 'primary', onClick: () => (location.hash = '#/import') })])));
    return;
  }

  function draw() {
    body.innerHTML = '';
    const r = periodRange(getState().period);
    const cur = inRange(allUnits, r.from, r.to);
    const prev = r.prev ? inRange(allUnits, r.prev.from, r.prev.to) : [];
    const A = aggregate(cur), P = aggregate(prev);
    const hasPrev = prev.length > 0;
    const d = (a, p) => (hasPrev && isNum(a) && isNum(p) ? a - p : null);
    const spark = (m) => daySeries(cur, m).map((x) => x.value);
    const minD = data.settings.analysis?.minDartsRecord || 90;
    const tmCur = trainingMinutes(data, r.from, r.to), tmPrev = r.prev ? trainingMinutes(data, r.prev.from, r.prev.to) : { total: null };
    const matches = (A.manualGames || 0) + (cur.filter((u) => u.type === 'daily').reduce((s, u) => s + (u.games || 0), 0));
    const matchesPrev = (P.manualGames || 0) + (prev.filter((u) => u.type === 'daily').reduce((s, u) => s + (u.games || 0), 0));

    body.append(h('div', { class: 'period-info muted small' }, r.from ? `${fmtDate(r.from)} – ${fmtDate(r.to)} · ${cur.length} Einheiten` : `Gesamter Zeitraum · ${cur.length} Einheiten`, hasPrev ? ' · Vergleich mit Vorzeitraum' : ''));

    if (!cur.length) { body.append(card(null, emptyState('calendar', 'Keine Daten im Zeitraum', 'Wähle einen längeren Zeitraum.'))); return; }

    body.append(h('div', { class: 'tiles' },
      statTile({ label: '3-Dart-Average', value: A.avg3?.value, method: A.avg3?.method, delta: d(A.avg3?.value, P.avg3?.value), best: bestOf(allUnits, 'avg3', minD), bestLabel: `Bester Tag/Spiel (mind. ${minD} Darts)`, spark: spark('avg3'), n: A.avg3?.n, onClick: () => go('avg3') }),
      statTile({ label: 'First 9 Average', value: A.first9?.value, method: A.first9?.method, delta: d(A.first9?.value, P.first9?.value), best: bestOf(allUnits, 'first9'), spark: spark('first9'), n: A.first9?.n, onClick: () => go('first9') }),
      statTile({ label: 'Checkout-Quote', value: A.checkout?.value, unit: '%', method: A.checkout?.method, delta: d(A.checkout?.value, P.checkout?.value), best: bestOf(allUnits, 'checkout'), bestLabel: 'Bester Tag (mind. 3 Spiele / 5 Versuche)', spark: spark('checkout'), n: A.checkout?.n, onClick: () => go('checkout') }),
      statTile({ label: 'Spiele / Matches', value: matches || null, decimals: 0, delta: hasPrev ? matches - matchesPrev : null, best: bestOf(allUnits, 'games'), bestLabel: 'Meiste an einem Tag', spark: spark('games') }),
      statTile({ label: 'Legs (erfasst)', value: A.legs, decimals: 0, delta: d(A.legs, P.legs), empty: 'nur bei manuellen Spielen' }),
      statTile({ label: 'Geworfene Darts', value: A.darts, decimals: 0, delta: d(A.darts, P.darts), best: bestOf(allUnits, 'darts'), bestLabel: 'Meiste an einem Tag', spark: spark('darts') }),
      statTile({ label: '180er', value: A.s180, decimals: 0, delta: d(A.s180, P.s180), best: bestOf(allUnits, 's180'), bestLabel: 'Meiste an einem Tag', spark: spark('s180') }),
      statTile({ label: 'Höchstes Finish', value: A.highFinish, decimals: 0, delta: d(A.highFinish, P.highFinish), best: bestOf(allUnits, 'highFinish'), empty: 'nur bei manuellen Spielen' }),
      statTile({ label: 'Bestes Leg', value: A.bestLeg, decimals: 0, unit: ' Darts', better: 'down', delta: d(A.bestLeg, P.bestLeg), best: bestOf(allUnits, 'bestLeg'), empty: 'nur bei manuellen Spielen' }),
      statTile({ label: 'Siegquote', value: A.winRate?.value, decimals: 0, unit: '%', delta: d(A.winRate?.value, P.winRate?.value), n: A.winRate?.n, empty: 'keine Ergebnisse' }),
      statTile({ label: 'Konstanz-Index', value: A.consistency?.index, decimals: 0, delta: d(A.consistency?.index, P.consistency?.index), n: A.consistency?.n, empty: `mind. 5 Einheiten`, onClick: () => { setState({ analysisTab: 'advanced' }); location.hash = '#/analysis'; } }),
      statTile({ label: 'Trainingszeit', value: tmCur.total, decimals: 0, unit: ' min', delta: d(tmCur.total, tmPrev.total), empty: 'nicht erfasst' }),
    ));
    body.append(h('p', { class: 'foot-note' }, '≈ = aus aggregierten Tageswerten genähert. ★ = persönlicher Bestwert. Konstanz-Index: 100 − 5 × Variationskoeffizient (%) der Session-Averages.'));

    // Aktuelle Form
    const last5 = cur.filter((u) => isNum(u.avg3)).slice(-5);
    const form = wavg(last5, 'avg3', (u) => u.darts);
    if (last5.length) {
      const diff = form && A.avg3 ? form.value - A.avg3.value : null;
      body.append(card('Aktuelle Form', h('div', {},
        h('div', { class: 'form-row' },
          h('div', {}, h('div', { class: 'big' }, fmt(form?.value, 1)), h('div', { class: 'muted small' }, `Ø letzte ${last5.length} Einheiten`)),
          isNum(diff) ? h('div', { class: `delta big-delta ${diff >= 0 ? 'good' : 'bad'}` }, `${diff >= 0 ? '+' : '−'}${fmt(Math.abs(diff), 1)} zum Zeitraum`) : null),
        h('div', { class: 'form-dots' }, ...last5.map((u) => h('div', { class: `form-dot ${A.avg3 && u.avg3 >= A.avg3.value ? 'up' : 'down'}`, title: `${fmtDate(u.date)}: ${fmt(u.avg3, 1)}` }, fmt(u.avg3, 0)))))));
    }

    // Letzte Spiele
    body.append(card('Letzte Spiele & Tage', h('div', { class: 'list' }, ...[...cur].reverse().slice(0, 5).map((u) => activityRow(u, data.settings))), { action: btn('Historie', { small: true, onClick: () => (location.hash = '#/games') }) }));

    // Rekorde
    const recs = personalRecords(allUnits, minD).slice(0, 4);
    if (recs.length) body.append(card('Persönliche Rekorde', h('div', { class: 'mini-records' }, ...recs.map((x) => h('div', { class: 'mini-record' }, h('b', {}, fmt(x.value, x.decimals) + (x.unitLabel || '')), h('span', {}, x.label)))), { action: btn('Alle', { small: true, onClick: () => (location.hash = '#/home') }) }));

    // Ziele
    const goals = data.goals.filter((g) => !g.archived && g.category !== 'mental').slice(0, 3);
    body.append(card('Aktuelle Trainingsziele', goals.length ? h('div', { class: 'goal-list' }, ...goals.map((g) => goalRow(evaluateGoal(g, data)))) : h('p', { class: 'muted' }, 'Noch keine Ziele angelegt.'), { action: btn(goals.length ? 'Alle' : 'Ziel anlegen', { small: true, onClick: () => (location.hash = '#/training/goals') }) }));

    // Fokus
    const coach = runCoach(data);
    const nf = coach.answers.nextFocus;
    body.append(card('Empfohlener Trainingsfokus', h('div', {},
      h('div', { class: 'focus-title' }, icon('target', 18), h('b', {}, FOCUS[nf.focus]?.label || nf.title)),
      h('p', { class: 'muted' }, nf.text),
      h('div', { class: 'chips' }, ...coach.answers.exercises.slice(0, 3).map((e) => h('a', { class: 'chip', href: `#/exercise/${e.exercise.id}` }, e.exercise.name)))),
    { action: btn('Plan erstellen', { small: true, kind: 'primary', onClick: () => (location.hash = '#/training/plan') }) }));
  }
  draw();
}

function go(metric) { setState({ analysisMetric: metric, analysisTab: 'trend' }); location.hash = '#/analysis'; }
