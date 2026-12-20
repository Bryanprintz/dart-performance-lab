import { rerender } from '../router.js';
// Leistungsanalyse: Verlauf, Verteilung, erweiterte Analysen, Training vs. Wettkampf, Mental, Vergleich
import { loadAll, saveSettings } from '../core/repo.js';
import {
  buildUnits, aggregate, inRange, periodRange, daySeries, rollingSeries, groupPeriods, metricValue, trend,
  thresholds, goodBad, breakAnalysis, volumeVsPerformance, opponentStats, decidingLegs, afterBadVisits,
  compareByCategory, gapOverTime, beforeAfter, correlationStrength, MIN, wavg,
} from '../core/stats.js';
import { mentalCorrelations } from '../coach/coach.js';
import { fmt, fmtInt, fmtDate, fmtSigned, isNum, sd, mean, addDays, todayStr, monthLabel, linreg, dayNum } from '../core/util.js';
import { h, pageHeader, card, periodPicker, chips, tabs, kv, htmlTable, sampleNote, emptyState, approxMark, selectInput, btn, toast, icon } from '../ui/ui.js';
import { lineChart, barChart, scatterChart, COLORS } from '../ui/charts.js';
import { getState, setState } from '../state.js';
import { allCategories, categoryOf, GROUPS, MENTAL_PRE } from '../core/models.js';

const METRIC_OPTS = [
  { value: 'avg3', label: 'Average', d: 1, unit: '' },
  { value: 'first9', label: 'First 9', d: 1, unit: '' },
  { value: 'checkout', label: 'Checkout', d: 1, unit: ' %' },
  { value: 'scoring', label: 'Scoring', d: 1, unit: '' },
  { value: 'darts', label: 'Darts', d: 0, unit: '' },
  { value: 's180', label: '180er', d: 0, unit: '' },
  { value: 'winRate', label: 'Siegquote', d: 0, unit: ' %' },
];
const mo = (k) => METRIC_OPTS.find((m) => m.value === k) || METRIC_OPTS[0];

export async function render(root) {
  const data = await loadAll();
  const st = getState();
  root.append(pageHeader('Analyse'));
  const all = buildUnits(data);
  if (!all.length && !data.mental.length) {
    root.append(card(null, emptyState('chart', 'Noch keine Daten', 'Sobald Daten importiert oder Spiele erfasst sind, erscheinen hier die Analysen.', [btn('Importieren', { kind: 'primary', onClick: () => (location.hash = '#/import') })])));
    return;
  }
  const body = h('div');
  const TABS = [
    { value: 'trend', label: 'Verlauf' }, { value: 'dist', label: 'Verteilung' }, { value: 'advanced', label: 'Erweitert' },
    { value: 'compete', label: 'Training vs. Wettkampf' }, { value: 'mental', label: 'Mental' }, { value: 'compare', label: 'Vergleich' },
  ];
  root.append(tabs(TABS, st.analysisTab, (v) => { setState({ analysisTab: v }); draw(); }));
  const picker = periodPicker({ ...st.period }, (p) => { setState({ period: p }); draw(); });
  root.append(picker, body);

  const markers = [
    ...data.setups.filter((s) => s.date).map((s) => ({ x: s.date, label: `Setup: ${s.name || s.barrel || 'Wechsel'}`, color: COLORS.violet })),
    ...data.technique.map((t) => ({ x: t.date, label: `Technik: ${t.area}${t.title ? ' – ' + t.title : ''}`, color: COLORS.pink })),
  ];

  function draw() {
    body.innerHTML = '';
    const tab = getState().analysisTab;
    picker.style.display = tab === 'compare' ? 'none' : '';
    const r = periodRange(getState().period);
    const units = inRange(all, r.from, r.to);
    const ctx = { data, all, units, r, markers };
    ({ trend: drawTrend, dist: drawDist, advanced: drawAdvanced, compete: drawCompete, mental: drawMental, compare: drawCompare }[tab] || drawTrend)(body, ctx);
  }
  draw();
}

/* ---------------- Verlauf ---------------- */
function drawTrend(body, { units, markers, data }) {
  const st = getState();
  const m = mo(st.analysisMetric);
  const controls = h('div', { class: 'controls' },
    chips(METRIC_OPTS.map((x) => ({ value: x.value, label: x.label })), m.value, (v) => { setState({ analysisMetric: v }); body.innerHTML = ''; drawTrend(body, { units, markers, data }); }),
    h('div', { class: 'row gap center' }, h('span', { class: 'muted small' }, 'Rollierend:'),
      chips([7, 14, 30].map((d) => ({ value: d, label: `${d} T` })), st.rolling || [], (v) => { setState({ rolling: v }); body.innerHTML = ''; drawTrend(body, { units, markers, data }); }, { multi: true })));
  body.append(controls);
  const isSum = ['darts', 's180'].includes(m.value);
  const series = [{ name: isSum ? 'Pro Tag' : 'Tageswert', color: COLORS.accent, points: daySeries(units, m.value).map((p) => ({ x: p.date, y: p.value, note: p.n > 1 ? `${p.n} Einheiten` : '' })), area: true }];
  const rc = [COLORS.amber, COLORS.blue, COLORS.violet];
  if (!isSum) (st.rolling || []).forEach((d, i) => series.push({ name: `Ø ${d} Tage`, color: rc[i % 3], points: rollingSeries(units, m.value, d).map((p) => ({ x: p.date, y: p.value })), dots: false, width: 2 }));
  const chartEl = h('div');
  const agg = aggregate(units);
  const val = metricValue(agg, m.value);
  const target = data.settings.targets?.[m.value];
  body.append(card(`${m.label} – Verlauf`, chartEl, { action: markers.length ? h('span', { class: 'muted small' }, '◆ Setup/Technik-Änderungen') : null }));
  lineChart(chartEl, { series, markers, decimals: m.d, unit: m.unit, refLines: isNum(target) ? [{ y: target, label: 'Ziel', color: COLORS.amber }] : [], height: 230 });

  // Kennzahlen
  const vals = units.map((u) => (m.value === 'checkout' ? (isNum(u.coHits) && u.coAtt ? (u.coHits / u.coAtt) * 100 : u.coRate) : u[m.value])).filter(isNum);
  const tr = ['avg3', 'first9', 'scoring'].includes(m.value) ? trend(units, m.value) : null;
  const method = agg[m.value]?.method;
  body.append(card('Zusammenfassung', h('div', {},
    kv([
      ['Wert im Zeitraum', h('span', {}, isSum ? fmtInt(val) : fmt(val, m.d) + m.unit, approxMark(method))],
      ['Berechnung', method === 'weighted' ? (m.value === 'avg3' ? 'gewichtet nach Darts' : 'gewichtet nach Rohdaten') : method ? 'Näherung aus Tageswerten' : isSum ? 'Summe' : '–'],
      ['Stichprobe', `${units.length} Einheiten an ${agg.days} Tagen`],
      !isSum && vals.length ? ['Bester / schwächster Einzelwert', `${fmt(Math.max(...vals), m.d)} / ${fmt(Math.min(...vals), m.d)}`] : null,
      !isSum && vals.length >= 2 ? ['Standardabweichung', fmt(sd(vals), 1)] : null,
      tr ? ['Trend', `${fmtSigned(tr.perMonth, 2)} pro Monat (n = ${tr.n})`] : null,
    ]),
    sampleNote(units.length, 5))));

  // Wochen & Monate
  for (const by of ['week', 'month']) {
    const groups = groupPeriods(units, by).slice(-16);
    if (groups.length < 2) continue;
    const el = h('div');
    body.append(card(by === 'week' ? 'Wöchentliche Entwicklung' : 'Monatliche Entwicklung', el));
    barChart(el, {
      items: groups.map((g) => ({ label: by === 'week' ? fmtDate(g.key, false) : monthLabel(g.key), full: by === 'week' ? `Woche ab ${fmtDate(g.key)}` : monthLabel(g.key, true), value: metricValue(g.agg, m.value), note: `n = ${g.units.length}` })),
      decimals: m.d, unit: m.unit, zeroBased: isSum || m.value === 'checkout' || m.value === 'winRate',
    });
  }
}

/* ---------------- Verteilung ---------------- */
function drawDist(body, { units, all }) {
  const avgs = units.filter((u) => isNum(u.avg3));
  if (avgs.length) {
    const lo = Math.floor(Math.min(...avgs.map((u) => u.avg3)) / 5) * 5, hi = Math.ceil(Math.max(...avgs.map((u) => u.avg3)) / 5) * 5;
    const bins = [];
    for (let b = lo; b < Math.max(hi, lo + 5); b += 5) bins.push({ label: `${b}`, full: `Average ${b} bis unter ${b + 5}`, value: avgs.filter((u) => u.avg3 >= b && u.avg3 < b + 5).length });
    const el = h('div');
    body.append(card('Verteilung der Averages', h('div', {}, el, sampleNote(avgs.length, 10))));
    barChart(el, { items: bins.map((b) => ({ ...b, note: 'Einheiten' })), decimals: 0, zeroBased: true });
  }
  // Gute / schlechte Spiele
  const th = thresholds(all);
  if (th) {
    const gb = goodBad(units, th);
    body.append(card('Gute und schlechte Einheiten', h('div', {},
      h('div', { class: 'split3' },
        h('div', { class: 'split good' }, h('b', {}, gb.good), h('span', {}, `gut (≥ ${fmt(th.good, 1)})`)),
        h('div', { class: 'split' }, h('b', {}, gb.n - gb.good - gb.bad), h('span', {}, 'normal')),
        h('div', { class: 'split bad' }, h('b', {}, gb.bad), h('span', {}, `schwach (≤ ${fmt(th.bad, 1)})`))),
      h('p', { class: 'foot-note' }, `Schwellen: dein Gesamt-Mittelwert ${fmt(th.mean, 1)} ± 0,75 Standardabweichungen (${fmt(th.sd, 1)}).`))));
    const months = groupPeriods(units, 'month').filter((g) => g.units.length >= 3);
    if (months.length >= 2) {
      const el = h('div');
      body.append(card('Anteil schwacher Einheiten pro Monat', el));
      barChart(el, { items: months.map((g) => { const x = goodBad(g.units, th); return { label: monthLabel(g.key), value: x.n ? (x.bad / x.n) * 100 : null, color: COLORS.bad, note: `n = ${x.n}` }; }), unit: ' %', decimals: 0, zeroBased: true });
    }
  }
  // Scoring-Verteilung (manuelle Spiele mit Aufnahmen-Bändern)
  const games = units.filter((u) => u.type === 'game');
  const bands = [['60–79', 's60'], ['80–99', 's80'], ['100–119', 's100b'], ['120–139', 's120'], ['140–179', 's140'], ['180', 's180']];
  const bandVals = bands.map(([label, k]) => {
    const vals = games.map((u) => (k === 's100b' ? u.s100band : u[k])).filter(isNum);
    return { label, value: vals.length ? vals.reduce((a, b) => a + b, 0) : null, n: vals.length };
  });
  if (bandVals.some((b) => isNum(b.value))) {
    const el = h('div');
    body.append(card('Häufigkeit hoher Aufnahmen (manuelle Spiele)', el));
    barChart(el, { items: bandVals.map((b) => ({ label: b.label, value: b.value, note: `aus ${b.n} Spielen` })), decimals: 0, zeroBased: true });
  }
  const agg = aggregate(units);
  if (isNum(agg.s180) && isNum(agg.darts) && agg.darts > 0) {
    body.append(card('180er-Quote', kv([
      ['180er gesamt', fmtInt(agg.s180)],
      ['pro 1000 Darts', fmt((agg.s180 / agg.darts) * 1000, 2)],
      isNum(agg.games) && agg.games ? ['pro Spiel', fmt(agg.s180 / agg.games, 2)] : null,
    ])));
  }
  // Siegquote
  if (agg.winRate) {
    body.append(card('Siegquote', h('div', {},
      h('div', { class: 'split3' },
        h('div', { class: 'split good' }, h('b', {}, agg.wins), h('span', {}, 'Siege')),
        h('div', { class: 'split' }, h('b', {}, agg.draws), h('span', {}, 'Unentschieden')),
        h('div', { class: 'split bad' }, h('b', {}, agg.losses), h('span', {}, 'Niederlagen'))),
      h('p', {}, `Siegquote: `, h('b', {}, fmt(agg.winRate.value, 0) + ' %'), ` (n = ${agg.winRate.n})`),
      sampleNote(agg.winRate.n, 5, 'Spiele mit Ergebnis'))));
  }
}

/* ---------------- Erweitert ---------------- */
function drawAdvanced(body, { units, all, data }) {
  const agg = aggregate(units);
  const c = agg.consistency;
  // Stabilität
  const sdSeries = [];
  for (const d of [...new Set(units.map((u) => u.date))]) {
    const win = units.filter((u) => u.date > addDays(d, -30) && u.date <= d && isNum(u.avg3)).map((u) => u.avg3);
    if (win.length >= 5) sdSeries.push({ x: d, y: sd(win) });
  }
  const stabEl = h('div');
  body.append(card('Leistungsstabilität', h('div', {},
    kv([
      ['Standardabweichung Average', isNum(c.sd) ? `${fmt(c.sd, 2)} Punkte` : '–'],
      ['Variationskoeffizient', isNum(c.cv) ? `${fmt(c.cv * 100, 1)} %` : '–'],
      ['Konstanz-Index', isNum(c.index) ? `${fmt(c.index, 0)} / 100` : '–'],
      ['Stichprobe', `${c.n} Einheiten (mind. 60 Darts)`],
    ]),
    sampleNote(c.n, MIN.consistency),
    sdSeries.length >= 2 ? h('div', { class: 'mt' }, h('div', { class: 'muted small' }, 'Rollierende Standardabweichung (30 Tage) – niedriger = konstanter'), stabEl) : null)));
  if (sdSeries.length >= 2) lineChart(stabEl, { series: [{ name: 'Std.-Abw.', color: COLORS.blue, points: sdSeries, dots: false }], decimals: 2, height: 160 });

  // Scoring vs. Checkout
  const sc = units.filter((u) => isNum(u.avg3) && (isNum(u.coRate) || (isNum(u.coHits) && u.coAtt > 0)));
  if (sc.length >= 3) {
    const el = h('div');
    const xs = sc.map((u) => u.avg3), ys = sc.map((u) => (isNum(u.coHits) && u.coAtt ? (u.coHits / u.coAtt) * 100 : u.coRate));
    const r = sc.length >= MIN.corr ? pearsonSafe(xs, ys) : null;
    body.append(card('Scoring- vs. Checkout-Leistung', h('div', {}, el,
      h('p', { class: 'foot-note' }, r != null ? `Korrelation r = ${fmt(r, 2)} (${correlationStrength(r)} Zusammenhang, n = ${sc.length}). Korrelation bedeutet keine Kausalität.` : `n = ${sc.length} – für eine Korrelationsaussage werden mindestens ${MIN.corr} Werte benötigt.`))));
    scatterChart(el, { points: sc.map((u, i) => ({ x: xs[i], y: ys[i], label: fmtDate(u.date) })), xLabel: '3-Dart-Average', yLabel: 'Checkout %', regression: true });
  }
  const gapPts = daySeries(units, 'scoring').map((p) => {
    const a = daySeries(units.filter((u) => u.date === p.date), 'avg3')[0];
    return a ? { x: p.date, y: p.value - a.value } : null;
  }).filter(Boolean);
  if (gapPts.length >= 3) {
    const el = h('div');
    body.append(card('Differenz Scoring-Average zu 3-Dart-Average', h('div', {}, el, h('p', { class: 'foot-note' }, 'Je größer die Differenz, desto mehr Punkte pro Aufnahme gehen im Finish-Bereich verloren (Scolia-Scoring-Wert).'))));
    lineChart(el, { series: [{ name: 'Differenz', color: COLORS.amber, points: gapPts }], decimals: 1, height: 160 });
  }

  // Pausen
  const br = breakAnalysis(all, data.settings.analysis?.breakDays || 4);
  const brIn = br.events.filter((e) => units.some((u) => u.date === e.date));
  body.append(card(`Entwicklung nach Trainingspausen (≥ ${data.settings.analysis?.breakDays || 4} Tage)`, brIn.length ? h('div', {},
    htmlTable(['Datum', 'Pause', 'Ø davor', 'Danach', 'Diff.'], brIn.slice(-10).reverse().map((e) => [fmtDate(e.date), `${e.gap} T`, fmt(e.before, 1), fmt(e.after, 1), h('span', { class: e.diff >= 0 ? 'pos' : 'neg' }, fmtSigned(e.diff, 1))])),
    h('p', {}, `Durchschnittliche Veränderung: `, h('b', {}, fmtSigned(mean(brIn.map((e) => e.diff)), 1)), ` (n = ${brIn.length})`),
    sampleNote(brIn.length, 3, 'Pausen')) : h('p', { class: 'muted' }, 'Keine Pausen im Zeitraum gefunden.')));

  // Trainingsumfang vs. Leistung
  const vv = volumeVsPerformance(units, data);
  const withD = vv.points.filter((p) => isNum(p.darts));
  if (withD.length >= 3) {
    const el = h('div');
    body.append(card('Trainingsumfang und Leistung (pro Woche)', h('div', {}, el,
      h('p', { class: 'foot-note' }, vv.rDarts != null ? `Darts pro Woche vs. Average: r = ${fmt(vv.rDarts, 2)} (${correlationStrength(vv.rDarts)} Zusammenhang, n = ${vv.nDarts} Wochen).` : `n = ${vv.nDarts} Wochen – mindestens ${MIN.corr} nötig.`,
        vv.rMin != null ? ` Trainingsminuten vs. Average: r = ${fmt(vv.rMin, 2)} (n = ${vv.nMin}).` : '', ' Zusammenhang ≠ Ursache.'))));
    scatterChart(el, { points: withD.map((p) => ({ x: p.darts, y: p.avg, label: `Woche ab ${fmtDate(p.week)}` })), xLabel: 'Darts pro Woche', yLabel: 'Average', xDecimals: 0, regression: true });
  }

  // Gegner
  const opp = opponentStats(units);
  if (opp.length) {
    body.append(card('Leistung gegen Gegner', htmlTable(['Gegner', 'Spiele', 'S/N', 'Average', 'Checkout'], opp.slice(0, 15).map((o) => [o.name, o.n, `${o.agg.wins}/${o.agg.losses}`, fmt(o.agg.avg3?.value, 1), isNum(o.agg.checkout?.value) ? fmt(o.agg.checkout.value, 1) + ' %' : '–']))));
  }
  // Entscheidungslegs
  const games = units.filter((u) => u.type === 'game').map((u) => u.ref);
  const dl = decidingLegs(games);
  body.append(card('Leistung in Entscheidungslegs', dl.decider.n ? h('div', {},
    kv([
      ['Entscheidungslegs', `${dl.decider.n} (gewonnen: ${dl.decider.won}, ${fmt((dl.decider.won / dl.decider.n) * 100, 0)} %)`],
      ['Ø Average im Entscheidungsleg', fmt(dl.decider.avg, 1)],
      ['Ø Average in anderen Legs', fmt(dl.other.avg, 1)],
      ['Gewinnquote andere Legs', dl.other.n ? `${fmt((dl.other.won / dl.other.n) * 100, 0)} % (n = ${dl.other.n})` : '–'],
    ]), sampleNote(dl.decider.n, 5, 'Entscheidungslegs')) : h('p', { class: 'muted' }, 'Benötigt Spiele mit einzeln erfassten Legs (Ergebnis je Leg) und „Best of“-Angabe.')));
  // Nach schlechten Aufnahmen
  const thr = data.settings.analysis?.badVisit || 41;
  const ab = afterBadVisits(games, thr);
  body.append(card(`Leistung nach schlechten Aufnahmen (< ${thr})`, ab.n ? h('div', {},
    kv([['Ø nächste Aufnahme nach schlechter Aufnahme', fmt(ab.afterBad, 1)], ['Ø aller Scoring-Aufnahmen', fmt(ab.overall, 1)], ['Stichprobe', `${ab.n} Fälle aus ${ab.nAll} Aufnahmen`]]),
    sampleNote(ab.n, 10, 'Fälle')) : h('p', { class: 'muted' }, 'Benötigt Legs mit erfassten Einzelaufnahmen.')));
}
const pearsonSafe = (xs, ys) => { try { const mx = mean(xs), my = mean(ys); let a = 0, b = 0, c = 0; for (let i = 0; i < xs.length; i++) { a += (xs[i] - mx) * (ys[i] - my); b += (xs[i] - mx) ** 2; c += (ys[i] - my) ** 2; } return b && c ? a / Math.sqrt(b * c) : null; } catch { return null; } };

/* ---------------- Training vs. Wettkampf ---------------- */
function drawCompete(body, { data, r }) {
  const cu = inRange(buildUnits(data, { mode: 'categories' }), r.from, r.to);
  const scoliaCat = data.settings.sourceCategories?.scolia || 'none';
  const cats = allCategories(data.settings);
  const sel = selectInput('scoliaCat', [{ value: 'none', label: 'Nicht zuordnen (gemischt)' }, ...cats.map((c) => ({ value: c.id, label: c.label }))], scoliaCat);
  sel.addEventListener('change', async () => {
    const s = { ...data.settings, sourceCategories: { ...data.settings.sourceCategories, scolia: sel.value } };
    await saveSettings(s); toast('Zuordnung gespeichert'); rerender();
  });
  body.append(card('Zuordnung der Scolia-Tageswerte', h('div', {},
    h('p', { class: 'muted small' }, 'Scolia-Tageswerte enthalten keine Spielkategorie. Lege fest, wie sie in diesem Vergleich zählen sollen (z. B. „Solo-Training“, wenn du Scolia nur zuhause zum Training nutzt).'),
    sel)));
  if (!cu.length) { body.append(card(null, emptyState('compare', 'Keine kategorisierten Daten', 'Erfasse Spiele mit Kategorie oder ordne die Scolia-Tageswerte einer Kategorie zu.'))); return; }
  const cmp = compareByCategory(cu, data.settings);
  body.append(card('Nach Kategorie', htmlTable(['Kategorie', 'n', 'Average', 'First 9', 'Doppel', 'Std.-Abw.', 'Höchstwert', 'Schwach'],
    cmp.cats.sort((a, b) => b.n - a.n).map((c) => [categoryOf(data.settings, c.id)?.label || c.id, c.n, h('span', {}, fmt(c.agg.avg3?.value, 1), approxMark(c.agg.avg3?.method)), fmt(c.agg.first9?.value, 1), isNum(c.agg.checkout?.value) ? fmt(c.agg.checkout.value, 1) + ' %' : '–', fmt(c.agg.consistency?.sd, 1), fmt(c.peak, 1), isNum(c.badRate) ? fmt(c.badRate, 0) + ' %' : '–'])),
  { action: null }));
  const t = cmp.byGroup.training, w = cmp.byGroup.competition;
  if (t && w) {
    const rows = [
      ['Average', t.agg.avg3?.value, w.agg.avg3?.value, true],
      ['First 9', t.agg.first9?.value, w.agg.first9?.value, true],
      ['Doppelquote %', t.agg.checkout?.value, w.agg.checkout?.value, true],
      ['Std.-Abw. (Konstanz)', t.agg.consistency?.sd, w.agg.consistency?.sd, false],
      ['Höchstleistung', t.peak, w.peak, true],
      ['Anteil schwacher Spiele %', t.badRate, w.badRate, false],
    ].map(([label, a, b, higher]) => {
      const diff = isNum(a) && isNum(b) ? b - a : null;
      const pct = isNum(diff) && a ? (diff / a) * 100 : null;
      const good = isNum(diff) ? (higher ? diff >= 0 : diff <= 0) : null;
      return [label, fmt(a, 1), fmt(b, 1), h('span', { class: good == null ? '' : good ? 'pos' : 'neg' }, isNum(diff) ? `${fmtSigned(diff, 1)} (${fmtSigned(pct, 1, ' %')})` : '–')];
    });
    body.append(card('Training vs. Wettkampf', h('div', {},
      htmlTable(['Kennzahl', `Training (n=${t.n})`, `Wettkampf (n=${w.n})`, 'Differenz'], rows),
      sampleNote(Math.min(t.n, w.n), MIN.compare, 'Einheiten je Gruppe'),
      h('p', { class: 'foot-note' }, 'Training = Solo, Bot, Vereinstraining. Wettkampf = Online-Turnier, Liga, Pokal, Präsenzturnier. Freundschafts- und Online-Spiele werden separat geführt.'))));
    const gap = gapOverTime(cu);
    if (gap.length >= 2) {
      const el = h('div');
      const lr = linreg(gap.map((g) => dayNum(g.key + '-15')), gap.map((g) => g.gap));
      const dir = lr ? (lr.slope * 30 > 0.2 ? 'Die Differenz wird kleiner (Wettkampf holt auf).' : lr.slope * 30 < -0.2 ? 'Die Differenz wird größer.' : 'Die Differenz bleibt etwa gleich.') : '';
      body.append(card('Entwicklung der Differenz (Wettkampf − Training)', h('div', {}, el, h('p', { class: 'foot-note' }, `${dir} Monatswerte, n = ${gap.length} Monate.`))));
      lineChart(el, { series: [{ name: 'Differenz', color: COLORS.amber, points: gap.map((g) => ({ x: g.key + '-15', y: g.gap })) }], refLines: [{ y: 0, label: '0' }], decimals: 1, height: 170 });
    }
  } else {
    body.append(card('Training vs. Wettkampf', h('p', { class: 'muted' }, `Für den Vergleich werden Daten in beiden Gruppen benötigt. Vorhanden: Training ${t?.n || 0}, Wettkampf ${w?.n || 0} Einheiten.`)));
  }
}

/* ---------------- Mental ---------------- */
function drawMental(body, { data, r }) {
  const entries = data.mental.filter((m) => (!r.from || m.date >= r.from) && (!r.to || m.date <= r.to)).sort((a, b) => a.date.localeCompare(b.date));
  if (!data.mental.length) { body.append(card(null, emptyState('brain', 'Noch keine mentalen Einträge', 'Lege vor einem Spiel einen Check-in an (Training → Mental).', [btn('Check-in starten', { kind: 'primary', onClick: () => (location.hash = '#/training/mental') })]))); return; }
  const corr = mentalCorrelations(data);
  body.append(card('Mentaler Zustand und Leistung', h('div', {},
    h('p', { class: 'note' }, icon('info', 16), h('span', {}, 'Korrelationen zeigen gemeinsame Muster, aber keine Ursache. Ein Zusammenhang kann auch zufällig oder durch andere Faktoren entstehen.')),
    htmlTable(['Merkmal (vor dem Spiel)', 'r', 'n', 'Einschätzung'], corr.map((c) => [c.label, c.r != null ? fmt(c.r, 2) : '–', c.n, c.r != null ? `${correlationStrength(c.r)} ${c.r > 0 ? 'positiver' : 'negativer'} Zusammenhang` : `zu wenig Daten (mind. ${MIN.corr})`])))));
  const best = corr.find((c) => c.r != null);
  if (best) {
    const el = h('div');
    body.append(card(`${best.label} vs. Average`, el));
    scatterChart(el, { points: best.xs.map((x, i) => ({ x, y: best.ys[i] })), xLabel: best.label + ' (1–10)', yLabel: 'Average', xDecimals: 0, regression: true });
  }
  if (entries.length >= 2) {
    const el = h('div');
    const pick = (k) => entries.filter((e) => isNum(e.pre?.[k])).map((e) => ({ x: e.date, y: e.pre[k] }));
    body.append(card('Verlauf des mentalen Wohlbefindens', el));
    lineChart(el, {
      series: [
        { name: 'Selbstvertrauen', color: COLORS.accent, points: pick('confidence') },
        { name: 'Nervosität', color: COLORS.bad, points: pick('nervousness') },
        { name: 'Konzentration', color: COLORS.blue, points: pick('focus') },
        { name: 'Wohlbefinden', color: COLORS.amber, points: pick('wellbeing') },
      ], yMin: 0, yMax: 10, decimals: 0, height: 200,
    });
    const comp = entries.filter((e) => e.gameId && data.games.find((g) => g.id === e.gameId && ['league', 'cup', 'tournament', 'online_tournament'].includes(g.category)));
    if (comp.length) body.append(card('Im Wettbewerb', kv([
      ['Einträge zu Wettkampfspielen', comp.length],
      ['Ø Nervosität', fmt(mean(comp.map((e) => e.pre?.nervousness).filter(isNum)), 1)],
      ['Ø Selbstvertrauen', fmt(mean(comp.map((e) => e.pre?.confidence).filter(isNum)), 1)],
      ['Ø Umgang mit Druck (nachher)', fmt(mean(comp.map((e) => e.post?.pressureHandling).filter(isNum)), 1)],
    ])));
  }
}

/* ---------------- Vergleich ---------------- */
function drawCompare(body, { data, all }) {
  const today = todayStr();
  const st = getState();
  const cmp = st.compare || { aFrom: addDays(today, -29), aTo: today, bFrom: addDays(today, -59), bTo: addDays(today, -30) };
  const inp = (k) => h('input', { type: 'date', value: cmp[k], onchange: (e) => { cmp[k] = e.target.value; setState({ compare: cmp }); out(); } });
  const res = h('div');
  body.append(card('Zeiträume vergleichen', h('div', {},
    h('div', { class: 'compare-ranges' },
      h('div', {}, h('div', { class: 'eyebrow' }, 'Zeitraum A'), h('div', { class: 'row gap' }, inp('aFrom'), inp('aTo'))),
      h('div', {}, h('div', { class: 'eyebrow' }, 'Zeitraum B'), h('div', { class: 'row gap' }, inp('bFrom'), inp('bTo')))),
    res)));
  function out() {
    res.innerHTML = '';
    const A = aggregate(inRange(all, cmp.aFrom, cmp.aTo)), B = aggregate(inRange(all, cmp.bFrom, cmp.bTo));
    res.append(compareTable(A, B, 'A', 'B'));
  }
  out();

  // Vorher/Nachher
  const events = [
    ...data.setups.filter((s) => s.date).map((s) => ({ id: 's' + s.id, date: s.date, label: `Setup: ${s.name || s.barrel || 'Wechsel'}` })),
    ...data.technique.map((t) => ({ id: 't' + t.id, date: t.date, label: `Technik: ${t.area}${t.title ? ' – ' + t.title : ''}` })),
  ].sort((a, b) => b.date.localeCompare(a.date));
  if (!events.length) { body.append(card('Vor und nach einer Änderung', h('p', { class: 'muted' }, 'Dokumentiere Setup- oder Technikänderungen (Training → Technik), um die Leistung davor und danach zu vergleichen.'))); return; }
  const sel = selectInput('ev', events.map((e) => ({ value: e.id, label: `${fmtDate(e.date)} · ${e.label}` })), events[0].id);
  const win = selectInput('win', [14, 30, 60, 90].map((d) => ({ value: d, label: `${d} Tage` })), 30);
  const res2 = h('div');
  const upd = () => {
    res2.innerHTML = '';
    const ev = events.find((e) => e.id === sel.value);
    const ba = beforeAfter(all, ev.date, +win.value);
    res2.append(compareTable(ba.after, ba.before, 'Nachher', 'Vorher'), sampleNote(Math.min(ba.before.n, ba.after.n), 5, 'Einheiten je Zeitraum'));
  };
  sel.addEventListener('change', upd); win.addEventListener('change', upd);
  body.append(card('Vor und nach einer Änderung', h('div', {}, h('div', { class: 'row gap wrap' }, sel, win), res2)));
  upd();
}

function compareTable(A, B, la, lb) {
  const rows = [
    ['Average', A.avg3, B.avg3, 1], ['First 9', A.first9, B.first9, 1], ['Checkout %', A.checkout, B.checkout, 1],
    ['Darts', { value: A.darts }, { value: B.darts }, 0], ['180er', { value: A.s180 }, { value: B.s180 }, 0],
    ['Konstanz-Index', { value: A.consistency?.index }, { value: B.consistency?.index }, 0], ['Siegquote %', A.winRate, B.winRate, 0],
  ].map(([l, a, b, d]) => {
    const av = a?.value, bv = b?.value;
    const diff = isNum(av) && isNum(bv) ? av - bv : null;
    return [l, h('span', {}, fmt(av, d), approxMark(a?.method)), h('span', {}, fmt(bv, d), approxMark(b?.method)), h('span', { class: isNum(diff) ? (diff >= 0 ? 'pos' : 'neg') : '' }, fmtSigned(diff, d))];
  });
  return h('div', {}, htmlTable(['Kennzahl', `${la} (n=${A.n})`, `${lb} (n=${B.n})`, `${la} − ${lb}`], rows));
}
