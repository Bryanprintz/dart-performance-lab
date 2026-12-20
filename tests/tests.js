// Testsuite (läuft im Browser, nutzt eine separate Testdatenbank)
import { useDatabase, db } from '../js/core/db.js';
import { loadAll, save, remove, exportBackup, restoreBackup, wipeAll, invalidate } from '../js/core/repo.js';
import { analyzeFile, buildRecords, parseDate, parseNumber, detectDelimiter, parseFileName, detectDecimalComma } from '../js/import/csv.js';
import { planImport, executeImport, undoImport, dailyId } from '../js/import/importer.js';
import { buildUnits, aggregate, effectiveGameStats, unitFromDaily, aGame, personalRecords, periodRange, inRange, daySeries, rollingSeries, decidingLegs, afterBadVisits, breakAnalysis, consistency } from '../js/core/stats.js';
import { runCoach, buildReport } from '../js/coach/coach.js';
import { generatePlan } from '../js/training/planner.js';
import { evaluateGoal } from '../js/core/goals.js';
import { syncOnce, memoryRemote, resetSyncState, getSyncState } from '../js/sync/engine.js';
import { aGameTopCount, legAverages } from '../js/core/stats.js';
import { parseStats, toGameValues } from '../js/import/ocr.js';
import { saveSettings } from '../js/core/repo.js';

useDatabase('dpl-test-' + Date.now());

const out = document.getElementById('out');
let pass = 0, fail = 0, group = '';
const results = [];
function section(name) { group = name; out.insertAdjacentHTML('beforeend', `<h2>${name}</h2>`); }
function ok(cond, msg, detail = '') {
  if (cond) { pass++; out.insertAdjacentHTML('beforeend', `<div class="pass">✓ ${msg}</div>`); }
  else { fail++; out.insertAdjacentHTML('beforeend', `<div class="fail">✗ ${msg}</div>${detail ? `<pre>${detail}</pre>` : ''}`); }
  results.push({ group, msg, ok: !!cond, detail });
}
const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;
async function test(name, fn) {
  try { await fn(); } catch (e) { ok(false, `${name}: Ausnahme`, e.stack || String(e)); }
}

const FIX = {
  avg3: 'x01_3-dart_average_daily_from_2026-11-01_to_2026-12-20.csv',
  first9: 'x01_first_9 average_daily_from_2026-11-01_to_2026-12-20.csv',
  checkout: 'x01_checkout_rate_daily_from_2026-11-01_to_2026-12-20.csv',
  scoring: 'x01_scoring_daily_from_2026-11-01_to_2026-12-20.csv',
  throws: 'x01_throws_daily_from_2026-11-01_to_2026-12-20.csv',
  games: 'x01_games_daily_from_2026-11-01_to_2026-12-20.csv',
  '180s': 'x01_180s_daily_from_2026-11-01_to_2026-12-20.csv',
};
const texts = {};
// Die Scolia-Beispieldateien (tests/fx) sind persönliche Daten und nicht im Repository.
// Fehlen sie, werden die davon abhängigen Tests übersprungen.
let HAS_FX = true, skipped = 0;
for (const k of Object.keys(FIX)) {
  try { const r = await fetch(`fx/${k}.csv`); if (!r.ok) throw new Error(r.status); texts[k] = await r.text(); }
  catch { HAS_FX = false; }
}
const SAMPLE = '"Date";"Value"\n"2026-11-07T00:00:00.000Z";"42.5"\n"2026-11-08T00:00:00.000Z";"0"\n';
if (!HAS_FX) out.insertAdjacentHTML('beforeend', '<div class="fail" style="opacity:.8">Hinweis: tests/fx/*.csv fehlen – Tests mit echten Scolia-Exporten werden übersprungen. Lege die 7 Scolia-Tagesdateien unter tests/fx ab (avg3, first9, checkout, scoring, throws, games, 180s).</div>');
const fxTest = HAS_FX ? test : async (name) => { skipped++; out.insertAdjacentHTML('beforeend', `<div>– übersprungen (keine Beispieldateien)</div>`); };
const prep = (keys, source = 'scolia') => keys.map((k) => { const a = analyzeFile(FIX[k], texts[k]); return { analysis: a, built: buildRecords(a), source }; });

/* ---------------- CSV ---------------- */
section('CSV-Parser & Erkennung');
await test('csv', () => {
  ok(detectDelimiter(SAMPLE) === ';', 'Semikolon erkannt');
  ok(detectDelimiter('Date,Value\n2026-01-01,5\n') === ',', 'Komma erkannt');
  ok(detectDelimiter('a\tb\n1\t2\n') === '\t', 'Tab erkannt');
  ok(parseDate('2026-11-07T00:00:00.000Z') === '2026-11-07', 'ISO-Zeitstempel → Kalendertag ohne Zeitzonenverschiebung');
  ok(parseDate('07.11.2026') === '2026-11-07', 'TT.MM.JJJJ');
  ok(parseDate('7/11/26') === '2026-11-07', 'T/M/JJ (Standard: Tag zuerst)');
  ok(parseDate('11/27/2026', 'mdy') === '2026-11-27', 'MM/TT/JJJJ');
  ok(parseDate('2026/11/07') === '2026-11-07', 'JJJJ/MM/TT');
  ok(parseDate('31.02.2026') === null, 'Ungültiges Datum abgelehnt');
  ok(parseNumber('9,5', true) === 9.5, 'Dezimalkomma');
  ok(parseNumber('9.5', false) === 9.5, 'Dezimalpunkt');
  ok(parseNumber('1.595', true, true) === 1595, 'Tausenderpunkt bei Dezimalkomma');
  ok(parseNumber('1.595', false, true) === 1595, 'Tausenderpunkt bei Ganzzahl-Kennzahl');
  ok(parseNumber('', false) === null, 'Leerer Wert → null (nicht 0)');
  ok(Number.isNaN(parseNumber('abc')), 'Ungültige Zahl → NaN');
  ok(detectDecimalComma(['1,5', '2,25']) && !detectDecimalComma(['1.5', '2']), 'Dezimalformat erkannt');
  const names = Object.entries(FIX).map(([k, n]) => [k, parseFileName(n)]);
  const expected = { avg3: 'avg3', first9: 'first9', checkout: 'checkout', scoring: 'scoring', throws: 'darts', games: 'games', '180s': 's180' };
  for (const [k, fi] of names) ok(fi.matched && fi.metric === expected[k] && fi.granularity === 'daily' && fi.game === 'x01', `Dateiname erkannt: ${k} → ${fi.metric}`);
  ok(parseFileName('x01_3-dart_average_daily_from_2026-11-01_to_2026-12-20 (1).csv').metric === 'avg3', 'Dateiname mit Download-Suffix „(1)“');
  const sa = buildRecords(analyzeFile(FIX.avg3, SAMPLE));
  ok(sa.records.length === 2 && sa.records[0].date === '2026-11-07' && sa.records[0].values.avg3 === 42.5, 'Scolia-Format (Beispielzeilen) gelesen');
  if (HAS_FX) {
    const a = analyzeFile(FIX.avg3, texts.avg3);
    ok(a.errors.length === 0 && a.dateCol === 0 && a.columns[0].metric === 'avg3', 'Analyse Scolia-Average-Datei');
    const b = buildRecords(a);
    ok(b.records.length === 50 && b.rowErrors.length === 0, `50 Tage gelesen (${b.records.length})`);
    ok(near(b.records.find((r) => r.date === '2026-11-07').values.avg3, 42.80930232558139), 'Wert exakt übernommen');
    const co = buildRecords(analyzeFile(FIX.checkout, texts.checkout));
    ok(near(co.records.find((r) => r.date === '2026-11-08').values.checkout, 16.091954022988507), 'Checkout in Prozent');
  } else skipped += 4;
  const frac = buildRecords(analyzeFile('x01_checkout_rate_daily_from_2026-01-01_to_2026-01-02.csv', '"Date";"Value"\n"2026-01-01";"0,25"\n"2026-01-02";"0,1"\n'));
  ok(near(frac.records[0].values.checkout, 25), 'Checkout-Anteil 0–1 → Prozent, Dezimalkomma');
  const weekly = analyzeFile('x01_3-dart_average_weekly_from_2026-11-01_to_2026-12-20.csv', SAMPLE);
  ok(weekly.errors.length === 1, 'Wochenwerte werden mit Hinweis abgelehnt');
  const cricket = analyzeFile('cricket_marks_daily_from_2026-11-01_to_2026-12-20.csv', SAMPLE);
  ok(cricket.errors.length >= 1, 'Nicht-X01-Datei mit Hinweis abgelehnt');
  ok(analyzeFile('leer.csv', '').errors.length === 1, 'Leere Datei → Fehlermeldung');
  const generic = analyzeFile('liga.csv', 'Datum;Average;Checkout %;Unbekannt\n01.12.2026;55,3;22,5;x\n02.12.2026;51,0;18;y\n');
  ok(generic.dateCol === 0 && generic.columns.find((c) => c.header === 'Average').metric === 'avg3' && generic.columns.find((c) => c.header === 'Unbekannt').metric === null, 'Generische CSV: bekannte Spalten erkannt, unbekannte offen');
  const gb = buildRecords(generic);
  ok(gb.records.length === 2 && near(gb.records[0].values.avg3, 55.3) && gb.records[0].values.checkout === 22.5, 'Generische CSV: Werte mit Dezimalkomma');
  const bad = analyzeFile('x01_3-dart_average_daily_from_2026-11-01_to_2026-11-02.csv', 'Date;Value\n2026-11-01;abc\nkaputt;50\n2026-11-02;250\n');
  const bb = buildRecords(bad);
  ok(bb.rowErrors.length === 3, `Fehlerhafte Zeilen gemeldet (${bb.rowErrors.length}): ${bb.rowErrors.join(' | ')}`);
  const shifted = buildRecords(analyzeFile('x01_games_daily_from_2026-11-01_to_2026-11-02.csv', 'Date;Value\n2026-10-31T23:00:00.000Z;1\n2026-11-01T23:00:00.000Z;2\n'));
  ok(shifted.records[0].date === '2026-11-01', 'Zeitzonen-Mitternacht (23:00 UTC) → lokaler Tag');
});

/* ---------------- Import ---------------- */
section('Import, Duplikate, Überlappung, Rückgängig');
await fxTest('import', async () => {
  await wipeAll();
  let data = await loadAll();
  const files = prep(Object.keys(FIX));
  const plan1 = planImport(files, data.daily, data.imports);
  ok(plan1.totals.new === 350 && plan1.totals.changed === 0, `Erstimport: 350 neue Werte (${plan1.totals.new})`);
  const imp1 = await executeImport(plan1);
  data = await loadAll();
  ok(data.daily.length === 50, `50 Tagesdatensätze gespeichert (${data.daily.length})`);
  ok(imp1.stats.new === 350, 'Importstatistik korrekt');
  const plan2 = planImport(prep(Object.keys(FIX)), data.daily, data.imports);
  ok(plan2.allKnown && plan2.totals.unchanged === 350, 'Erneuter Import derselben Dateien: keine Duplikate, alles bekannt');
  ok(plan2.files.every((f) => f.alreadyImported), 'Identische Dateien als bereits importiert erkannt');
  // Überlappender neuer Export: letzter Tag geändert, ein Tag neu
  const newer = '"Date";"Value"\n"2026-12-19T00:00:00.000Z";"49.59060402684563"\n"2026-12-20T00:00:00.000Z";"52.0"\n"2026-12-21T00:00:00.000Z";"55.5"\n';
  const a = analyzeFile('x01_3-dart_average_daily_from_2026-12-19_to_2026-12-21.csv', newer);
  const plan3 = planImport([{ analysis: a, built: buildRecords(a), source: 'scolia' }], data.daily, data.imports);
  ok(plan3.totals.new === 1 && plan3.totals.changed === 1 && plan3.totals.unchanged === 1, 'Überlappung: 1 neu, 1 geändert, 1 unverändert');
  const keep = await executeImport(plan3, { updateChanged: false });
  data = await loadAll();
  ok(near(data.daily.find((r) => r.date === '2026-12-20').metrics.avg3.v, 51.267352185089976) && keep.stats.updated === 0, 'Ohne Aktualisierung bleibt alter Wert erhalten');
  await undoImport(keep.id);
  const imp3 = await executeImport(planImport([{ analysis: a, built: buildRecords(a), source: 'scolia' }], (await loadAll()).daily, (await loadAll()).imports), { updateChanged: true });
  data = await loadAll();
  ok(data.daily.find((r) => r.date === '2026-12-20').metrics.avg3.v === 52 && data.daily.some((r) => r.date === '2026-12-21'), 'Mit Aktualisierung: Wert ersetzt, neuer Tag angelegt');
  await undoImport(imp3.id);
  data = await loadAll();
  ok(near(data.daily.find((r) => r.date === '2026-12-20').metrics.avg3.v, 51.267352185089976), 'Rückgängig: vorheriger Wert wiederhergestellt');
  ok(!data.daily.some((r) => r.date === '2026-12-21'), 'Rückgängig: neu angelegter Tag entfernt');
  let threw = false; try { await undoImport(imp3.id); } catch { threw = true; }
  ok(threw, 'Doppeltes Rückgängigmachen wird verhindert');
  await undoImport(imp1.id);
  data = await loadAll();
  ok(data.daily.length === 0, `Erstimport rückgängig → keine Daten mehr (${data.daily.length})`);
  // Kette: A importiert, B überschreibt, A rückgängig → B-Wert bleibt; dann B rückgängig → leer
  const fA = prep(['avg3']);
  const iA = await executeImport(planImport(fA, [], []));
  const iB = await executeImport(planImport([{ analysis: a, built: buildRecords(a), source: 'scolia' }], (await loadAll()).daily, (await loadAll()).imports));
  const rA = await undoImport(iA.id);
  data = await loadAll();
  ok(data.daily.find((r) => r.date === '2026-12-20').metrics.avg3.v === 52 && rA.kept === 1, 'Später überschriebene Werte bleiben beim Rückgängigmachen erhalten');
  await undoImport(iB.id);
  data = await loadAll();
  ok(data.daily.length === 0, 'Rückgängig-Kette vollständig aufgelöst');
});

/* ---------------- Statistik ---------------- */
section('Statistische Berechnungen');
await fxTest('stats', async () => {
  await wipeAll();
  await executeImport(planImport(prep(Object.keys(FIX)), [], []));
  let data = await loadAll();
  const units = buildUnits(data);
  ok(units.length === 28, `Nur aktive Tage (Spiele > 0) zählen: ${units.length} Einheiten`);
  ok(!units.some((u) => u.date === '2026-11-01'), 'Tage mit 0 Spielen werden nicht als Average 0 gewertet');
  const A = aggregate(units);
  let s = 0, w = 0;
  for (const r of data.daily) { const g = r.metrics.games?.v, d = r.metrics.darts?.v, v = r.metrics.avg3?.v; if (g > 0) { s += v * d; w += d; } }
  ok(near(A.avg3.value, s / w) && A.avg3.method === 'weighted', `Gesamt-Average nach Darts gewichtet: ${A.avg3.value.toFixed(3)}`);
  ok(A.darts === 19158 || A.darts === w, `Darts-Summe ${A.darts}`);
  ok(A.games === 163, `Spiele-Summe ${A.games}`);
  ok(A.s180 === 12, `180er-Summe ${A.s180}`);
  ok(A.checkout.method === 'approx' && A.first9.method === 'approx', 'Checkout & First 9 aus Tageswerten als Näherung gekennzeichnet');
  const d1210 = units.find((u) => u.date === '2026-12-10');
  ok(d1210.games === 1 && d1210.darts === 74, 'Tageseinheit enthält Spiele & Darts');
  const c = consistency(units);
  ok(c.n >= 5 && c.sd > 0 && c.index >= 0 && c.index <= 100, `Konstanz berechnet: SD ${c.sd.toFixed(2)}, Index ${c.index.toFixed(0)}`);
  const ag = aGame(units, '2026-12-20');
  ok(ag.ok && ag.A > ag.B && ag.B > ag.C, `A-Game: A ${ag.A.toFixed(1)} > B ${ag.B.toFixed(1)} > C ${ag.C.toFixed(1)}; aktuell ${ag.current.toFixed(1)} (${ag.title})`);
  const recs = personalRecords(units, 90);
  const best = recs.find((r) => r.id === 'avg3');
  ok(best && best.date === '2026-12-14' && near(best.value, 60.5625), `Bester Average mit ≥ 90 Darts: ${best?.value} am ${best?.date} (10.12. mit 74 Darts ausgeschlossen)`);
  ok(recs.find((r) => r.id === 's180')?.value === 3, 'Meiste 180er an einem Tag: 3');
  const r = periodRange({ preset: '7d' }, '2026-12-20');
  ok(r.from === '2026-12-14' && r.prev.from === '2026-12-07' && r.prev.to === '2026-12-13', '7-Tage-Zeitraum & Vorzeitraum');
  const roll = rollingSeries(units, 'avg3', 7);
  ok(roll.length === daySeries(units, 'avg3').length, 'Rollierender Durchschnitt pro aktivem Tag');
  const br = breakAnalysis(units, 3);
  ok(Array.isArray(br.events), `Pausenanalyse: ${br.events.length} Pausen ≥ 3 Tage`);
});

section('Manuelle Spiele & fehlende Werte');
await fxTest('manual', async () => {
  let data = await loadAll();
  const before = aggregate(buildUnits(data));
  const g1 = await save('games', { date: '2026-12-19', category: 'league', mode: 501, opponent: 'Testgegner', legsWon: 3, legsLost: 2, stats: { avg3: 58.4, first9: null, darts: 300, doublesHit: 3, doubleAttempts: 12, s180: 1, highFinish: 96 }, legs: [], inScolia: false });
  data = await loadAll();
  const e1 = effectiveGameStats(g1);
  ok(e1.stats.first9 === null, 'Fehlender First 9 bleibt leer (nicht 0)');
  ok(e1.result === 'win', 'Ergebnis aus Legs abgeleitet');
  ok(near(e1.stats.checkoutPct, 25), 'Checkout-Quote aus Doppeln berechnet');
  const after = aggregate(buildUnits(data));
  ok(after.darts === before.darts + 300, 'Manuelles Spiel fließt in Darts-Summe ein');
  ok(near(after.avg3.value, (before.avg3.value * before.darts + 58.4 * 300) / (before.darts + 300)), 'Kombinierter Average korrekt gewichtet (Scolia + manuell)');
  ok(after.winRate.n === 1 && after.winRate.value === 100, 'Siegquote nur aus manuellen Spielen');
  // In Scolia enthalten → keine Doppelzählung
  await save('games', { ...g1, inScolia: true });
  data = await loadAll();
  const dbl = aggregate(buildUnits(data));
  ok(dbl.darts === before.darts, 'Spiel „bereits in Scolia“ wird nicht doppelt gezählt');
  // Bearbeiten & Löschen
  await save('games', { ...g1, inScolia: false, stats: { ...g1.stats, avg3: 60 } });
  data = await loadAll();
  ok(data.games.length === 1 && data.games[0].stats.avg3 === 60, 'Bearbeiten überschreibt statt zu duplizieren');
  // Legs mit Aufnahmen
  const g2 = await save('games', {
    date: '2026-12-18', category: 'league', mode: 501, bestOf: 5, format: 'legs', stats: {},
    legs: [
      { won: true, visits: [100, 60, 81, 140, 60, 60] },
      { won: false, visits: [45, 26, 60, 100] },
      { won: true, visits: [180, 100, 60, 121, 40] },
      { won: false, visits: [26, 41, 60] },
      { won: true, darts: 21, finish: 32 },
    ],
  });
  const e2 = effectiveGameStats(g2);
  ok(e2.legsWon === 3 && e2.legsLost === 2 && e2.result === 'win', 'Legs & Ergebnis aus Einzel-Legs');
  ok(e2.stats.s180 === null || e2.stats.s180 === undefined, 'Aufnahmen-Bänder nur, wenn alle Legs Aufnahmen haben');
  ok(e2.stats.highFinish === 40 || e2.stats.highFinish === 32, `Höchstes Finish aus Legs: ${e2.stats.highFinish}`);
  ok(e2.stats.bestLeg === 15, `Kürzestes gewonnenes Leg: ${e2.stats.bestLeg} Darts`);
  const pts = 501 + 231 + 501 + 127 + 501, darts = 18 + 12 + 15 + 9 + 21;
  ok(near(e2.stats.avg3, (pts / darts) * 3), `Average aus Legs: ${e2.stats.avg3.toFixed(2)}`);
  const dl = decidingLegs([g2]);
  ok(dl.decider.n === 1 && dl.decider.won === 1, 'Entscheidungsleg erkannt (5. Leg bei 2:2)');
  const ab = afterBadVisits([g2], 41);
  ok(ab.n >= 1, `Analyse nach schlechten Aufnahmen: ${ab.n} Fälle`);
  await remove('games', g2.id);
  data = await loadAll();
  ok(!data.games.some((x) => x.id === g2.id), 'Löschen entfernt Spiel');
});

section('Coach, Planer, Ziele, Bericht');
await fxTest('coach', async () => {
  const data = await loadAll();
  const c = runCoach(data, '2026-12-20');
  ok(!c.empty && Array.isArray(c.findings) && c.answers.nextFocus, `Coach liefert ${c.findings.length} Aussagen, Fokus: ${c.focus}`);
  ok(c.findings.every((f) => f.evidence !== undefined), 'Jede Coach-Aussage enthält Datengrundlage');
  const empty = runCoach({ ...data, daily: [], games: [] });
  ok(empty.empty, 'Coach ohne Daten: leer, kein Fehler');
  for (const m of [15, 30, 45, 60, 90, 120, 37]) {
    const p = generatePlan(data, c, { minutes: m, today: '2026-12-20' });
    ok(p.blocks.reduce((s, b) => s + b.minutes, 0) === m && p.blocks.length >= 1, `Plan ${m} min: ${p.blocks.length} Blöcke, Summe stimmt`);
  }
  const pc = generatePlan(data, c, { minutes: 60, competitionDate: '2026-12-24', today: '2026-12-20' });
  ok(pc.compSoon && pc.blocks.some((b) => b.role === 'Wettkampfvorbereitung'), 'Anstehender Wettkampf erhöht Matchplay-Anteil');
  const goal = { id: 'g', title: '55', type: 'metric', metric: 'avg3', target: 55, mode: 'sustained', createdAt: Date.parse('2026-11-01') };
  const ev = evaluateGoal(goal, data, '2026-12-20');
  ok(ev.peak >= 55 && typeof ev.achieved === 'boolean', `Ziel: Bestleistung ${ev.peak?.toFixed(1)}, nachhaltig ${ev.sustained?.toFixed(1)} → ${ev.achieved ? 'erreicht' : 'nicht nachhaltig erreicht'}`);
  const peakGoal = evaluateGoal({ ...goal, mode: 'peak' }, data, '2026-12-20');
  ok(peakGoal.achieved, 'Einmalige Bestleistung ≥ 55 erkannt');
  const rep = buildReport(data, 'week', '2026-12-20');
  ok(rep.from === '2026-12-14' && rep.to === '2026-12-20' && rep.units.length > 0, `Wochenbericht ${rep.from}–${rep.to}: ${rep.units.length} Einheiten`);
  const mrep = buildReport(data, 'month', '2026-12-20');
  ok(mrep.from === '2026-12-01' && mrep.to === '2026-12-31', 'Monatsbericht-Zeitraum');
});

section('Persistenz & Datensicherung');
await test('backup', async () => {
  const data = await loadAll();
  const n = { daily: data.daily.length, games: data.games.length, imports: data.imports.length };
  await save('goals', { title: 'Test', type: 'manual' });
  const backup = await exportBackup();
  ok(backup.format === 'dart-performance-lab-backup' && backup.data.dailyStats.length === n.daily, 'Sicherung enthält alle Daten');
  const json = JSON.parse(JSON.stringify(backup));
  await wipeAll();
  ok((await loadAll()).daily.length === 0, 'Alle Daten gelöscht');
  await restoreBackup(json, 'replace');
  invalidate();
  const d2 = await loadAll();
  ok(d2.daily.length === n.daily && d2.games.length === n.games && d2.imports.length === n.imports && d2.goals.length === 1, 'Wiederherstellung vollständig');
  await restoreBackup(json, 'merge');
  ok((await loadAll()).games.length === n.games, 'Zusammenführen erzeugt keine Duplikate');
  let threw = false; try { await restoreBackup({ format: 'x' }); } catch { threw = true; }
  ok(threw, 'Ungültige Sicherung wird abgelehnt');
  // Persistenz: direkt aus IndexedDB lesen (ohne Cache)
  const raw = await db.getAll('dailyStats');
  ok(raw.length === n.daily, 'Daten liegen persistent in IndexedDB');
});

await db.deleteDatabase();

section('Cloud-Synchronisation zwischen Geräten');
await test('sync', async () => {
  const remote = memoryRemote();
  const stamp = Date.now();
  const A = 'dpl-test-syncA-' + stamp, B = 'dpl-test-syncB-' + stamp;
  const on = async (name) => { useDatabase(name); invalidate(); };
  // Gerät A: Profil + Spiel + Scolia-Tag
  await on(A);
  await saveSettings({ ...(await loadAll()).settings, profile: { name: 'Spieler A', club: 'DC Test' } });
  const gA = await save('games', { date: '2026-12-01', category: 'league', mode: 501, stats: { avg3: 50 }, legs: [] });
  await db.put('dailyStats', { id: 'scolia|x01|2026-12-01', date: '2026-12-01', source: 'scolia', metrics: { avg3: { v: 48 } } });
  let r = await syncOnce(remote, 'u1');
  ok(r.first && r.pushed === 3 && r.pulled === 0, `Erster Abgleich Gerät A: ${r.pushed} hochgeladen`);
  // Gerät B (leer): bekommt alles
  await on(B);
  r = await syncOnce(remote, 'u1');
  let d = await loadAll();
  ok(r.pulled === 3 && d.settings.profile.name === 'Spieler A' && d.games.length === 1 && d.daily.length === 1, 'Neues Gerät übernimmt Profil, Spiele und Scolia-Tage');
  r = await syncOnce(remote, 'u1');
  ok(r.pulled === 0 && r.pushed === 0, 'Zweiter Abgleich ohne Änderungen überträgt nichts');
  // B ändert Spiel, legt Ziel an; A löscht den Scolia-Tag
  await save('games', { ...d.games[0], stats: { avg3: 55 } });
  await save('goals', { title: 'Ziel B', type: 'manual' });
  await syncOnce(remote, 'u1');
  await on(A);
  await db.delete('dailyStats', 'scolia|x01|2026-12-01');
  r = await syncOnce(remote, 'u1');
  d = await loadAll();
  ok(d.games[0].stats.avg3 === 55 && d.goals.length === 1 && r.pushed === 1, 'Gerät A übernimmt Änderungen von B und lädt Löschung hoch');
  await on(B);
  await syncOnce(remote, 'u1');
  d = await loadAll();
  ok(d.daily.length === 0, 'Löschung kommt auf Gerät B an');
  // Konflikt: beide ändern dasselbe Spiel – neuere Änderung gewinnt
  await save('games', { ...d.games[0], notes: 'B alt', updatedAt: 0 });
  const gB = (await loadAll()).games[0];
  await db.put('games', { ...gB, notes: 'B', updatedAt: Date.now() - 60000 });
  await on(A);
  const gA2 = (await loadAll()).games[0];
  await db.put('games', { ...gA2, notes: 'A neuer', updatedAt: Date.now() });
  await syncOnce(remote, 'u1');
  await on(B);
  r = await syncOnce(remote, 'u1');
  d = await loadAll();
  ok(r.conflicts === 1 && d.games[0].notes === 'A neuer', 'Konflikt: jüngere Änderung gewinnt');
  // Anderes Konto: getrennte Daten, kein Vermischen
  const remote2 = memoryRemote();
  r = await syncOnce(remote2, 'u2');
  ok(r.first && r.pushed > 0 && remote.docs.size > 0, 'Kontowechsel startet einen neuen Erstabgleich');
  // Abmelden setzt nur den Abgleichstand zurück
  await resetSyncState();
  ok((await loadAll()).games.length === 1 && !(await getSyncState()), 'Abmelden behält lokale Daten');
  // Fehler beim Hochladen ändert lokal nichts
  const failing = { pull: remote.pull, push: async () => { throw new Error('offline'); } };
  await save('games', { ...(await loadAll()).games[0], notes: 'lokal' });
  let threw = false; try { await syncOnce(failing, 'u1'); } catch { threw = true; }
  ok(threw && (await loadAll()).games[0].notes === 'lokal', 'Fehlgeschlagener Upload: lokale Änderung bleibt erhalten');
  ok(gA.id === (await loadAll()).games[0].id, 'Spiel-ID bleibt geräteübergreifend gleich');
  await db.deleteDatabase(B);
  await on(A); await db.deleteDatabase(A);
});

section('A-Game aus besten Leistungen');
await test('agame', async () => {
  ok(aGameTopCount(5) === 3 && aGameTopCount(28) === 6 && aGameTopCount(60) === 12 && aGameTopCount(500) === 20, 'Anzahl bester Einheiten: 20 %, mind. 3, höchstens 20');
  // 30 Tage mit bekannten Averages (je 100 Darts) → Top 6 = 60..55
  const units = Array.from({ length: 30 }, (_, i) => ({ date: `2026-11-${String(i + 1).padStart(2, '0')}`, time: '', avg3: 31 + i, darts: 100 }));
  const ag = aGame(units, '2026-11-30');
  ok(ag.ok && near(ag.A, (60 + 59 + 58 + 57 + 56 + 55) / 6) && ag.topN === 6, `A-Game = Ø der 6 besten Tage: ${ag.A}`);
  ok(ag.B < ag.A && ag.C < ag.B, 'Normal- und Schwachniveau darunter');
  ok(ag.level === 'a' && ag.freq && ag.freq.after > ag.freq.before, `Steigende Form: in der A-Zone ${ag.freq.before.toFixed(0)} % → ${ag.freq.after.toFixed(0)} %`);
  const withFluke = [...units, { date: '2026-11-15', time: '9', avg3: 95, darts: 21 }];
  ok(near(aGame(withFluke, '2026-11-30').A, ag.A), 'Einheiten unter 45 Darts (Zufallstreffer) zählen nicht');
  // Gewichtung nach Darts
  const wUnits = units.map((u, i) => (i === 29 ? { ...u, darts: 400 } : u));
  ok(aGame(wUnits, '2026-11-30').A > ag.A, 'Beste Einheit mit mehr Darts zählt stärker');
  // Leg-A-Game
  const legs = Array.from({ length: 40 }, (_, i) => ({ won: true, darts: 12 + i }));
  const games = [{ id: 'lg', date: '2026-11-20', mode: 501, legs }];
  const la = legAverages(games);
  ok(la.length === 40 && near(la[0].avg3, (501 / 12) * 3), 'Leg-Averages aus gewonnenen Legs (Darts)');
  const ag2 = aGame(units, '2026-11-30', { games });
  const best20 = la.map((l) => l.avg3).sort((a, b) => b - a).slice(0, 20);
  ok(ag2.legs && near(ag2.legs.A, best20.reduce((s, v) => s + v, 0) / 20), `Leg-A-Game = Ø der 20 besten Legs: ${ag2.legs?.A.toFixed(1)}`);
  ok(!aGame(units, '2026-11-30', { games: [{ id: 'x', date: '2026-11-20', mode: 501, legs: legs.slice(0, 10) }] }).legs, 'Leg-A-Game erst ab 30 erfassten Legs');
});

section('Screenshot-Erkennung (Auslesen des Textes)');
await test('ocr', async () => {
  const single = 'SCOLIA\n18.12.2026\n3-Dart Average 52,34\nFirst 9 Avg 61.2\nCheckout 25% (3/12)\n180s 2\nHighest Finish 96\nDarts thrown 312\nBest Leg 15';
  const p1 = parseStats(single);
  const v1 = toGameValues(p1);
  ok(v1.stats.avg3 === 52.34 && v1.stats.first9 === 61.2, 'Average und First 9 (Dezimalkomma)');
  ok(v1.stats.checkoutPct === 25 && v1.stats.doublesHit === 3 && v1.stats.doubleAttempts === 12, 'Checkout mit Doppeln 3/12');
  ok(v1.stats.s180 === 2 && v1.stats.highFinish === 96 && v1.stats.darts === 312 && v1.stats.bestLeg === 15, '180er, Finish, Darts, bestes Leg');
  ok(v1.game.date === '2026-12-18' && p1.scolia && !p1.twoCol, 'Datum und Scolia erkannt');
  const two = '18.12.2026 501 Double Out\nPlayer A 3 - 2 Player B\n54.21 3-DART AVG 48.90\n62.0 FIRST 9 AVG 55.3\n33.3% CHECKOUT % 20.0%\n1 180s 0\n121 HIGHEST FINISH 64';
  const p2 = parseStats(two);
  const L = toGameValues(p2, 'left'), R = toGameValues(p2, 'right');
  ok(p2.twoCol && L.stats.avg3 === 54.21 && R.stats.avg3 === 48.9, 'Zwei Spieler: Spalten getrennt');
  ok(L.game.legsWon === 3 && L.game.legsLost === 2 && R.game.legsWon === 2 && R.game.legsLost === 3, 'Legs-Ergebnis passend zur gewählten Seite');
  ok(L.stats.first9 === 62 && L.stats.checkoutPct === 33.3 && L.stats.s180 === 1 && R.stats.highFinish === 64 && L.game.mode === 501, 'Weitere Werte und Spielmodus');
  const tiles = parseStats('Average\n55,8\nCheckout\n31%\n180\n4');
  const vt = toGameValues(tiles);
  ok(vt.stats.avg3 === 55.8 && vt.stats.checkoutPct === 31 && vt.stats.s180 === 4, 'Kachel-Layout: Wert unter der Bezeichnung');
  ok(toGameValues(parseStats('3 dart avg 5O.3')).stats.avg3 === 50.3, 'OCR-Verwechslung O → 0 korrigiert');
  ok(toGameValues(parseStats('Highest finish 171')).stats.highFinish === undefined, 'Finish über 170 wird verworfen');
  ok(toGameValues(parseStats('Average 250')).stats.avg3 === undefined, 'Average über 180 wird verworfen');
  ok(Object.keys(toGameValues(parseStats('Hallo Welt\nkeine Zahlen')).stats).length === 0, 'Text ohne Statistik → keine Werte');
});

document.getElementById('summary').innerHTML = `<span class="${fail ? 'fail' : 'pass'}">${pass} bestanden, ${fail} fehlgeschlagen${skipped ? `, ${skipped} übersprungen` : ''}</span>`;
window.__testResults = { pass, fail, skipped, results };
