// Druckbare Berichte (Tag/Woche/Monat und Auswahl aus der Historie)
import { loadAll } from '../core/repo.js';
import { buildReport } from '../coach/coach.js';
import { aggregate, unitFromGame, unitFromDaily } from '../core/stats.js';
import { fmt, fmtInt, fmtDate, fmtSigned, isNum, todayStr, fmtMinutes } from '../core/util.js';
import { h, btn, icon } from '../ui/ui.js';
import { categoryOf, SOURCES } from '../core/models.js';
import { getState } from '../state.js';

const RESULT = { win: 'Sieg', loss: 'Niederlage', draw: 'Unentsch.' };

export async function render(root, { params, query }) {
  const data = await loadAll();
  const type = params[0] || 'week';
  const sheet = h('article', { class: 'report-sheet' });
  root.append(h('div', { class: 'report-bar no-print' },
    btn('Zurück', { iconName: 'back', kind: 'ghost', onClick: () => history.back() }),
    btn('Drucken / PDF', { iconName: 'print', kind: 'primary', onClick: () => window.print() })), sheet);
  const name = data.settings.profile.name;
  const anon = data.settings.privacy?.anonymizeExports;
  const oppMap = new Map();
  const opp = (n) => { if (!n) return '–'; if (!anon) return n; if (!oppMap.has(n)) oppMap.set(n, `Gegner ${oppMap.size + 1}`); return oppMap.get(n); };

  const head = (title, sub) => h('header', { class: 'rep-head' }, h('div', {}, h('div', { class: 'rep-brand' }, 'Dart Performance Lab'), h('h1', {}, title), h('div', { class: 'rep-sub' }, sub)), h('div', { class: 'rep-meta' }, name || '', h('br'), `Erstellt ${fmtDate(todayStr())}`));

  const unitRows = (units) => h('table', { class: 'rep-table' },
    h('thead', {}, h('tr', {}, ...['Datum', 'Art', 'Gegner', 'Ergebnis', 'Average', 'First 9', 'Checkout', 'Darts', '180er'].map((x) => h('th', {}, x)))),
    h('tbody', {}, ...units.map((u) => h('tr', {},
      h('td', {}, fmtDate(u.date)), h('td', {}, u.type === 'game' ? categoryOf(data.settings, u.category)?.label || 'Spiel' : `${SOURCES[u.source]?.short}-Tageswert (${u.games ?? '?'} Sp.)`),
      h('td', {}, opp(u.opponent)), h('td', {}, u.result ? `${RESULT[u.result]}${isNum(u.legsWon) ? ` ${u.legsWon}:${u.legsLost}` : ''}` : '–'),
      h('td', {}, fmt(u.avg3, 1)), h('td', {}, fmt(u.first9, 1)), h('td', {}, isNum(u.coHits) && u.coAtt ? fmt((u.coHits / u.coAtt) * 100, 1) + ' %' : isNum(u.coRate) ? fmt(u.coRate, 1) + ' %' : '–'),
      h('td', {}, fmtInt(u.darts)), h('td', {}, fmtInt(u.s180))))));

  const kpis = (A, P) => {
    const rows = [['3-Dart-Average', A.avg3, P?.avg3, 1], ['First 9', A.first9, P?.first9, 1], ['Checkout-Quote', A.checkout, P?.checkout, 1, ' %'], ['Darts', { value: A.darts }, P ? { value: P.darts } : null, 0], ['180er', { value: A.s180 }, P ? { value: P.s180 } : null, 0], ['Siegquote', A.winRate, P?.winRate, 0, ' %'], ['Konstanz-Index', { value: A.consistency?.index }, P ? { value: P.consistency?.index } : null, 0]];
    return h('table', { class: 'rep-table kpi' }, h('thead', {}, h('tr', {}, h('th', {}, 'Kennzahl'), h('th', {}, 'Wert'), P ? h('th', {}, 'Vorzeitraum') : null, P ? h('th', {}, 'Veränderung') : null)),
      h('tbody', {}, ...rows.map(([l, a, p, d, u = '']) => {
        const av = a?.value, pv = p?.value;
        return h('tr', {}, h('td', {}, l), h('td', {}, isNum(av) ? fmt(av, d) + u + (a?.method && a.method !== 'weighted' ? ' ≈' : '') : '–'), P ? h('td', {}, isNum(pv) ? fmt(pv, d) + u : '–') : null, P ? h('td', {}, isNum(av) && isNum(pv) ? fmtSigned(av - pv, d) : '–') : null);
      })));
  };

  if (type === 'selection') {
    const keys = getState().reportSel || [];
    const units = keys.map((k) => { const g = data.games.find((x) => x.id === k); if (g) return unitFromGame(g, data.settings); const r = data.daily.find((x) => x.id === k); return r ? unitFromDaily(r, data.settings) : null; }).filter(Boolean).sort((a, b) => a.date.localeCompare(b.date));
    sheet.append(head('Spielbericht', `${units.length} ausgewählte Einträge${units.length ? ` · ${fmtDate(units[0].date)} – ${fmtDate(units[units.length - 1].date)}` : ''}`));
    if (!units.length) { sheet.append(h('p', {}, 'Keine Einträge ausgewählt.')); return; }
    const A = aggregate(units);
    sheet.append(h('h2', {}, 'Zusammenfassung'), kpis(A, null), h('h2', {}, 'Einträge'), unitRows(units));
    sheet.append(h('p', { class: 'rep-foot' }, '≈ = aus aggregierten Scolia-Tageswerten genähert. Tageswerte fassen alle Spiele eines Tages zusammen.'));
    return;
  }

  const rep = buildReport(data, type, query.date || todayStr());
  sheet.append(head(rep.title, `${fmtDate(rep.from)} – ${fmtDate(rep.to)} · ${rep.units.length} Einheiten`));
  sheet.append(h('h2', {}, 'Kennzahlen'), kpis(rep.agg, rep.prevAgg));
  sheet.append(h('h2', {}, 'Auf einen Blick'), h('ul', {}, ...(rep.notes.length ? rep.notes : ['Keine wesentlichen Veränderungen gegenüber dem Vorzeitraum.']).map((n) => h('li', {}, n)),
    rep.bestUnit ? h('li', {}, `Beste Einheit: ${fmt(rep.bestUnit.avg3, 1)} Average am ${fmtDate(rep.bestUnit.date)}${rep.bestUnit.opponent ? ` gegen ${opp(rep.bestUnit.opponent)}` : ''}.`) : null,
    h('li', {}, `Trainingszeit: ${rep.training.total != null ? fmtMinutes(rep.training.total) : 'nicht erfasst'}${rep.results.length ? ` · ${rep.results.length} Übungsergebnisse` : ''}.`)));
  const c = rep.coach;
  if (!c.empty) {
    sheet.append(h('h2', {}, 'Coach-Einschätzung'), h('ul', {},
      h('li', {}, h('b', {}, 'Größte Schwäche: '), c.answers.weakness ? `${c.answers.weakness.title} – ${c.answers.weakness.text}` : 'keine eindeutige Schwäche erkennbar.'),
      ...c.answers.improved.slice(0, 3).map((f) => h('li', {}, h('b', {}, 'Verbessert: '), `${f.title} (${f.text})`)),
      ...c.answers.declined.slice(0, 3).map((f) => h('li', {}, h('b', {}, 'Beobachten: '), `${f.title} (${f.text})`)),
      h('li', {}, h('b', {}, 'Nächstes Training: '), c.answers.nextFocus.title, ' – Übungen: ', c.answers.exercises.map((e) => e.exercise.name).join(', '))));
  }
  if (rep.units.length) sheet.append(h('h2', {}, 'Einheiten'), unitRows(rep.units));
  sheet.append(h('p', { class: 'rep-foot' }, 'Regelbasierte Auswertung. ≈ = aus aggregierten Tageswerten genähert. Zusammenhänge sind keine Ursache-Wirkungs-Belege.'));
}
