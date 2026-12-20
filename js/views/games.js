import { rerender, navigate } from '../router.js';
// Spielhistorie: Suche, Filter, Detailansicht, Vergleich, Export
import { loadAll, save, remove } from '../core/repo.js';
import { buildUnits, unitFromDaily, unitFromGame, effectiveGameStats, legAvg, legDarts } from '../core/stats.js';
import { fmt, fmtInt, fmtDate, isNum, weekday, download, todayStr, uid } from '../core/util.js';
import { h, pageHeader, iconBtn, card, emptyState, btn, badge, kv, htmlTable, toast, confirmDialog, modal, textInput, selectInput, numInput, field, icon } from '../ui/ui.js';
import { allCategories, categoryOf, GROUPS, SOURCES, METRICS, MENTAL_PRE, MENTAL_POST } from '../core/models.js';
import { getState, setState } from '../state.js';

const RESULT_LABEL = { win: 'Sieg', loss: 'Niederlage', draw: 'Unentschieden' };

export async function render(root, { query }) {
  const data = await loadAll();
  const st = getState();
  const f = { source: 'all', ...st.gamesFilter };
  if (query.day) { f.from = query.day; f.to = query.day; f.source = 'all'; }
  const selected = new Set();

  root.append(pageHeader('Spiele', { actions: [iconBtn('upload', 'Import', () => (location.hash = '#/import')), btn('Spiel', { kind: 'primary', small: true, iconName: 'plus', onClick: () => (location.hash = '#/games/new') })] }));

  const allItems = [
    ...data.games.map((g) => unitFromGame(g, data.settings)),
    ...data.daily.map((r) => unitFromDaily(r, data.settings)).filter(Boolean),
  ];
  if (!allItems.length) {
    root.append(card(null, emptyState('list', 'Noch keine Spiele', 'Erfasse Ligaspiele, Turniere oder Trainingseinheiten manuell oder importiere Scolia-Daten.', [btn('Spiel erfassen', { kind: 'primary', onClick: () => (location.hash = '#/games/new') }), btn('Importieren', { onClick: () => (location.hash = '#/import') })])));
    return;
  }

  const opponents = [...new Set(data.games.map((g) => g.opponent).filter(Boolean))].sort();
  const competitions = [...new Set([...data.settings.competitions, ...data.games.map((g) => g.competition).filter(Boolean)])].sort();
  const modes = [...new Set(data.games.map((g) => g.mode).filter(isNum))].sort((a, b) => a - b);

  const filterBox = h('div', { class: 'filters' });
  const search = textInput('q', f.q || '', { placeholder: 'Suche: Gegner, Ort, Wettbewerb, Notiz …', type: 'search' });
  search.addEventListener('input', () => { f.q = search.value; persist(); list(); });
  const adv = h('div', { class: 'filters-adv', style: { display: st.filtersOpen ? 'grid' : 'none' } });
  const mk = (label, el, key, num = false) => { el.addEventListener('change', () => { f[key] = num ? (el.value === '' ? null : Number(el.value.replace(',', '.'))) : el.value; persist(); list(); }); return field(label, el); };
  adv.append(
    mk('Von', h('input', { type: 'date', value: f.from || '' }), 'from'),
    mk('Bis', h('input', { type: 'date', value: f.to || '' }), 'to'),
    mk('Datenquelle', selectInput('source', [{ value: 'all', label: 'Alle' }, { value: 'manual', label: 'Manuelle Spiele' }, { value: 'scolia', label: 'Scolia-Tageswerte' }, { value: 'csv', label: 'Andere CSV-Tageswerte' }], f.source), 'source'),
    mk('Art', selectInput('group', [{ value: '', label: 'Alle' }, { value: 'training', label: 'Training' }, { value: 'casual', label: 'Freies Spiel' }, { value: 'competition', label: 'Wettkampf' }], f.group || ''), 'group'),
    mk('Kategorie', selectInput('category', allCategories(data.settings).map((c) => ({ value: c.id, label: c.label })), f.category || '', { allowEmpty: true, emptyLabel: 'Alle' }), 'category'),
    mk('Gegner', selectInput('opponent', opponents, f.opponent || '', { allowEmpty: true, emptyLabel: 'Alle' }), 'opponent'),
    mk('Wettbewerb', selectInput('competition', competitions, f.competition || '', { allowEmpty: true, emptyLabel: 'Alle' }), 'competition'),
    mk('Ergebnis', selectInput('result', [{ value: 'win', label: 'Sieg' }, { value: 'loss', label: 'Niederlage' }, { value: 'draw', label: 'Unentschieden' }], f.result || '', { allowEmpty: true, emptyLabel: 'Alle' }), 'result'),
    mk('Spielmodus', selectInput('mode', modes, f.mode || '', { allowEmpty: true, emptyLabel: 'Alle' }), 'mode'),
    mk('Dart-Setup', selectInput('setupId', data.setups.map((s) => ({ value: s.id, label: s.name || s.barrel || fmtDate(s.date) })), f.setupId || '', { allowEmpty: true, emptyLabel: 'Alle' }), 'setupId'),
    mk('Average ab', numInput('avgMin', f.avgMin), 'avgMin', true),
    mk('Average bis', numInput('avgMax', f.avgMax), 'avgMax', true),
  );
  const toggle = btn('Filter', { small: true, iconName: 'filter', onClick: () => { const open = adv.style.display === 'none'; adv.style.display = open ? 'grid' : 'none'; setState({ filtersOpen: open }); } });
  const reset = btn('Zurücksetzen', { small: true, kind: 'ghost', onClick: () => { setState({ gamesFilter: {} }); navigate('#/games'); } });
  filterBox.append(h('div', { class: 'row gap' }, search, toggle, reset), adv);
  root.append(filterBox);

  const bar = h('div', { class: 'select-bar', style: { display: 'none' } });
  const listEl = h('div', { class: 'list' });
  const countEl = h('div', { class: 'muted small list-count' });
  root.append(countEl, listEl, bar);

  function persist() { if (!query.day) setState({ gamesFilter: { ...f } }); }

  function matches(u) {
    if (f.source !== 'all' && u.source !== f.source) return false;
    if (f.from && u.date < f.from) return false;
    if (f.to && u.date > f.to) return false;
    if (f.group && u.group !== f.group) return false;
    if (f.category && u.category !== f.category) return false;
    if (isNum(f.avgMin) && !(isNum(u.avg3) && u.avg3 >= f.avgMin)) return false;
    if (isNum(f.avgMax) && !(isNum(u.avg3) && u.avg3 <= f.avgMax)) return false;
    const manualOnly = f.opponent || f.competition || f.result || f.mode || f.setupId || f.q;
    if (manualOnly && u.type !== 'game') return false;
    if (f.opponent && u.opponent !== f.opponent) return false;
    if (f.competition && u.competition !== f.competition) return false;
    if (f.result && u.result !== f.result) return false;
    if (f.mode && String(u.mode) !== String(f.mode)) return false;
    if (f.setupId && u.setupId !== f.setupId) return false;
    if (f.q) {
      const g = u.ref, q = f.q.toLowerCase();
      if (![g.opponent, g.venue, g.competition, g.team, g.notes, g.matchday].some((x) => String(x || '').toLowerCase().includes(q))) return false;
    }
    return true;
  }

  function list() {
    const items = allItems.filter(matches).sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time));
    countEl.textContent = `${items.length} Einträge${items.some((u) => u.type === 'daily') ? ' · Scolia-Tageswerte sind aggregiert und keine einzelnen Matches' : ''}`;
    listEl.innerHTML = '';
    for (const u of items.slice(0, 400)) listEl.append(row(u));
    if (items.length > 400) listEl.append(h('p', { class: 'muted small' }, `Es werden die ersten 400 von ${items.length} Einträgen angezeigt – Filter verwenden.`));
    updateBar();
  }

  function row(u) {
    const isGame = u.type === 'game';
    const cb = h('input', { type: 'checkbox', class: 'sel', checked: selected.has(u.key), 'aria-label': 'Auswählen' });
    cb.addEventListener('click', (e) => { e.stopPropagation(); cb.checked ? selected.add(u.key) : selected.delete(u.key); updateBar(); });
    const cat = isGame ? categoryOf(data.settings, u.category)?.label || 'Ohne Kategorie' : `${SOURCES[u.source]?.short} · aggregierter Tageswert`;
    const res = isGame && u.result ? h('span', { class: `res res-${u.result}` }, u.result === 'win' ? 'S' : u.result === 'loss' ? 'N' : 'U') : null;
    return h('div', { class: `list-item ${isGame ? '' : 'daily'}`, onclick: () => (isGame ? (location.hash = `#/games/${u.key}`) : dailyModal(u, data)) },
      cb,
      h('div', { class: 'li-date' }, h('b', {}, fmtDate(u.date, false)), h('span', {}, `${weekday(u.date)} ${u.date.slice(2, 4)}`)),
      h('div', { class: 'li-main' },
        h('div', { class: 'li-title' }, res, isGame ? (u.opponent ? `vs. ${u.opponent}` : cat) : `${u.games ?? '?'} Spiele · ${fmtInt(u.darts)} Darts`),
        h('div', { class: 'li-sub' }, isGame ? [cat, u.competition, u.legsWon != null ? `${u.legsWon}:${u.legsLost}` : null, u.mode].filter(Boolean).join(' · ') : cat, isGame && u.inScolia ? badge('in Scolia', 'muted') : null)),
      h('div', { class: 'li-value' }, h('b', {}, fmt(u.avg3, 1)), h('span', {}, 'Avg')));
  }

  function updateBar() {
    bar.style.display = selected.size ? 'flex' : 'none';
    bar.innerHTML = '';
    if (!selected.size) return;
    const keys = [...selected];
    bar.append(h('span', {}, `${keys.length} ausgewählt`),
      btn('Vergleichen', { small: true, iconName: 'compare', disabled: keys.length < 2 || keys.length > 6, onClick: () => { setState({ compareSel: keys }); location.hash = '#/compare'; } }),
      btn('CSV', { small: true, iconName: 'download', onClick: () => exportCSV(allItems.filter((u) => selected.has(u.key)), data) }),
      btn('Bericht', { small: true, iconName: 'print', onClick: () => { setState({ reportSel: keys }); location.hash = '#/report/selection'; } }),
      iconBtn('x', 'Auswahl aufheben', () => { selected.clear(); list(); }));
  }
  list();
}

function dailyModal(u, data) {
  const rec = u.ref;
  const rows = Object.entries(rec.metrics).map(([k, m]) => [METRICS[k]?.label || k, fmt(m.v, METRICS[k]?.decimals ?? 1) + (METRICS[k]?.unit ? ' ' + METRICS[k].unit : ''), data.imports.find((i) => i.id === m.imp) ? fmtDate(new Date(data.imports.find((i) => i.id === m.imp).at).toISOString().slice(0, 10)) : '–']);
  modal({
    title: `${SOURCES[u.source]?.short} · ${fmtDate(u.date)}`,
    content: h('div', {},
      h('p', { class: 'note' }, icon('info', 16), h('span', {}, 'Aggregierter Tageswert aus einem CSV-Import. Er fasst alle an diesem Tag in Scolia gespielten Spiele zusammen und wird nicht als einzelnes Match gezählt.')),
      htmlTable(['Kennzahl', 'Wert', 'Importiert'], rows),
      h('p', { class: 'muted small' }, 'Änderungen erfolgen über einen erneuten Import; Importe lassen sich unter Profil → Importhistorie rückgängig machen.')),
  });
}

/* ---------------- Detail ---------------- */
export async function renderDetail(root, { params }) {
  const data = await loadAll();
  const g = data.games.find((x) => x.id === params[0]);
  if (!g) { root.append(pageHeader('Spiel', { back: '#/games' }), card(null, emptyState('alert', 'Spiel nicht gefunden', 'Es wurde möglicherweise gelöscht.'))); return; }
  const e = effectiveGameStats(g);
  const s = e.stats;
  const cat = categoryOf(data.settings, g.category);
  root.append(pageHeader(g.opponent ? `vs. ${g.opponent}` : cat?.label || 'Spiel', {
    back: '#/games', sub: `${fmtDate(g.date)}${g.time ? ' · ' + g.time : ''} · ${cat?.label || 'ohne Kategorie'}`,
    actions: [
      iconBtn('edit', 'Bearbeiten', () => (location.hash = `#/games/${g.id}/edit`)),
      iconBtn('copy', 'Duplizieren', async () => {
        const copy = structuredClone(g);
        delete copy.id; delete copy.createdAt; delete copy.updatedAt;
        copy.notes = copy.notes || '';
        const rec = await save('games', copy);
        toast('Spiel dupliziert – bitte Datum und Werte anpassen');
        location.hash = `#/games/${rec.id}/edit`;
      }),
      iconBtn('trash', 'Löschen', async () => {
        if (!(await confirmDialog('Dieses Spiel wird dauerhaft gelöscht. Verknüpfte mentale Einträge bleiben erhalten, verlieren aber die Verknüpfung.', { title: 'Spiel löschen?', okLabel: 'Löschen', danger: true }))) return;
        await remove('games', g.id);
        for (const m of data.mental.filter((x) => x.gameId === g.id)) await save('mental', { ...m, gameId: null });
        toast('Spiel gelöscht'); location.hash = '#/games';
      }),
    ],
  }));
  const mark = (k) => (e.derived.has(k) ? h('span', { class: 'derived', title: 'Aus Legs/Aufnahmen berechnet' }, ' ⓒ') : null);
  const val = (k, d = 1, unit = '') => (isNum(s[k]) ? h('span', {}, fmt(s[k], d) + unit, mark(k)) : h('span', { class: 'muted' }, 'nicht erfasst'));
  root.append(h('div', { class: 'tiles' },
    h('div', { class: 'tile' }, h('div', { class: 'tile-label' }, 'Ergebnis'), h('div', { class: 'tile-value' }, e.result ? RESULT_LABEL[e.result] : '–'), h('div', { class: 'tile-foot' }, isNum(e.legsWon) ? `${g.format === 'sets' && isNum(g.setsWon) ? `Sets ${g.setsWon}:${g.setsLost} · ` : ''}Legs ${e.legsWon}:${e.legsLost}` : '')),
    h('div', { class: 'tile' }, h('div', { class: 'tile-label' }, 'Average'), h('div', { class: 'tile-value' }, val('avg3'))),
    h('div', { class: 'tile' }, h('div', { class: 'tile-label' }, 'First 9'), h('div', { class: 'tile-value' }, val('first9'))),
    h('div', { class: 'tile' }, h('div', { class: 'tile-label' }, 'Checkout'), h('div', { class: 'tile-value' }, val('checkoutPct', 1, ' %')), h('div', { class: 'tile-foot' }, isNum(s.doublesHit) ? `${s.doublesHit}/${s.doubleAttempts} Doppel` : ''))));
  root.append(card('Allgemein', kv([
    ['Wettbewerb', g.competition || '–'], ['Mannschaft', g.team || '–'], ['Spieltag', g.matchday || '–'], ['Spielort', g.venue || '–'],
    ['Modus', g.mode ? `${g.mode}${g.bestOf ? ` · Best of ${g.bestOf} ${g.format === 'sets' ? 'Sets' : 'Legs'}` : ''}` : '–'],
    ['Dauer', isNum(g.durationMin) ? `${g.durationMin} min` : '–'],
    ['Dart-Setup', data.setups.find((x) => x.id === g.setupId)?.name || '–'],
    ['Datenquelle', g.inScolia ? 'Manuell (auch in Scolia-Tageswerten enthalten – zählt nicht doppelt)' : 'Manuell erfasst'],
  ])));
  root.append(card('Statistiken', kv([
    ['Geworfene Darts', val('darts', 0)], ['Erzielte Punkte', val('points', 0)],
    ['60–79', val('s60', 0)], ['80–99', val('s80', 0)], ['100–119', val('s100', 0)], ['120–139', val('s120', 0)], ['140–179', val('s140', 0)], ['180er', val('s180', 0)],
    ['Höchstes Finish', val('highFinish', 0)], ['Kürzestes Leg', val('bestLeg', 0, ' Darts')],
  ])));
  if (g.legs?.length) {
    root.append(card(`Legs (${g.legs.length})`, htmlTable(['#', 'Ergebnis', 'Average', 'Darts', 'Finish', 'Doppel', 'Aufnahmen'],
      g.legs.map((l, i) => [i + 1, l.won === true ? 'gewonnen' : l.won === false ? 'verloren' : '–', fmt(legAvg(l, g.mode), 1), fmtInt(legDarts(l)), l.finish ?? '–', isNum(l.doublesHit) ? `${l.doublesHit}/${l.doubleAttempts ?? '?'}` : '–', l.visits?.length ? l.visits.join(' · ') : '–']))));
  } else {
    root.append(card('Legs', h('p', { class: 'muted' }, 'Keine Einzel-Legs erfasst.'), { action: btn('Legs ergänzen', { small: true, onClick: () => (location.hash = `#/games/${g.id}/edit?legs=1`) }) }));
  }
  const mentals = data.mental.filter((m) => m.gameId === g.id);
  root.append(card('Mentales Tagebuch', mentals.length ? h('div', {}, ...mentals.map((m) => h('div', { class: 'mental-summary' },
    m.pre ? h('div', { class: 'chips' }, ...MENTAL_PRE.filter((x) => isNum(m.pre[x.key])).map((x) => badge(`${x.label}: ${m.pre[x.key]}`))) : null,
    m.post ? h('div', { class: 'chips' }, ...MENTAL_POST.filter((x) => isNum(m.post[x.key])).map((x) => badge(`${x.label}: ${m.post[x.key]}`))) : null,
    m.post?.good ? h('p', {}, h('b', {}, 'Gut: '), m.post.good) : null,
    m.post?.bad ? h('p', {}, h('b', {}, 'Schlecht: '), m.post.bad) : null,
    btn('Eintrag öffnen', { small: true, onClick: () => (location.hash = `#/training/mental?entry=${m.id}`) })))) : h('p', { class: 'muted' }, 'Kein mentaler Eintrag verknüpft.'),
  { action: btn('Eintrag anlegen', { small: true, onClick: () => (location.hash = `#/training/mental?game=${g.id}`) }) }));
  if (g.notes) root.append(card('Notizen', h('p', { class: 'pre' }, g.notes)));
}

/* ---------------- Vergleich ---------------- */
export async function renderCompare(root) {
  const data = await loadAll();
  const keys = getState().compareSel || [];
  const items = keys.map((k) => {
    const g = data.games.find((x) => x.id === k);
    if (g) return unitFromGame(g, data.settings);
    const r = data.daily.find((x) => x.id === k);
    return r ? unitFromDaily(r, data.settings) : null;
  }).filter(Boolean);
  root.append(pageHeader('Spielvergleich', { back: '#/games' }));
  if (items.length < 2) { root.append(card(null, emptyState('compare', 'Zu wenige Einträge', 'Wähle in der Historie 2 bis 6 Einträge aus.'))); return; }
  const rows = [
    ['Datum', (u) => fmtDate(u.date)],
    ['Art', (u) => (u.type === 'game' ? categoryOf(data.settings, u.category)?.label || '–' : 'Scolia-Tageswert')],
    ['Gegner', (u) => u.opponent || '–'],
    ['Ergebnis', (u) => (u.result ? `${RESULT_LABEL[u.result]}${isNum(u.legsWon) ? ` ${u.legsWon}:${u.legsLost}` : ''}` : '–')],
    ['Average', (u) => fmt(u.avg3, 1), 'avg3'], ['First 9', (u) => fmt(u.first9, 1), 'first9'],
    ['Checkout %', (u) => fmt(isNum(u.coHits) && u.coAtt ? (u.coHits / u.coAtt) * 100 : u.coRate, 1), 'co'],
    ['Darts', (u) => fmtInt(u.darts)], ['180er', (u) => fmtInt(u.s180), 's180'],
    ['Höchstes Finish', (u) => fmtInt(u.highFinish), 'highFinish'], ['Bestes Leg', (u) => fmtInt(u.bestLeg)],
  ];
  const best = (key) => {
    const v = items.map((u) => (key === 'co' ? (isNum(u.coHits) && u.coAtt ? (u.coHits / u.coAtt) * 100 : u.coRate) : u[key]));
    const m = Math.max(...v.filter(isNum));
    return v.map((x) => isNum(x) && x === m);
  };
  root.append(card(null, h('div', { class: 'table-wrap' }, h('table', { class: 'table compare' },
    h('tbody', {}, ...rows.map(([label, fn, key]) => {
      const b = key ? best(key) : [];
      return h('tr', {}, h('th', {}, label), ...items.map((u, i) => h('td', { class: b[i] ? 'best' : '' }, fn(u))));
    }))))));
}

/* ---------------- Export ---------------- */
export function exportCSV(units, data) {
  const anon = data.settings.privacy?.anonymizeExports;
  const oppMap = new Map();
  const opp = (n) => { if (!n) return ''; if (!anon) return n; if (!oppMap.has(n)) oppMap.set(n, `Gegner ${oppMap.size + 1}`); return oppMap.get(n); };
  const num = (v, d = 2) => (isNum(v) ? v.toFixed(d).replace('.', ',') : '');
  const head = ['Datum', 'Typ', 'Quelle', 'Kategorie', 'Gegner', 'Wettbewerb', 'Modus', 'Ergebnis', 'Legs gewonnen', 'Legs verloren', 'Average', 'First 9', 'Checkout %', 'Doppel getroffen', 'Doppelversuche', 'Darts', '180er', 'Höchstes Finish', 'Bestes Leg', 'Spiele (Tag)'];
  const lines = [head.join(';')];
  for (const u of units.sort((a, b) => a.date.localeCompare(b.date))) {
    lines.push([
      u.date, u.type === 'game' ? 'Spiel' : 'Tageswert (aggregiert)', SOURCES[u.source]?.short || u.source,
      u.type === 'game' ? categoryOf(data.settings, u.category)?.label || '' : '', opp(u.opponent), u.competition || '', u.mode || '',
      u.result ? RESULT_LABEL[u.result] : '', u.legsWon ?? '', u.legsLost ?? '', num(u.avg3), num(u.first9),
      num(isNum(u.coHits) && u.coAtt ? (u.coHits / u.coAtt) * 100 : u.coRate), u.coHits ?? '', u.coAtt ?? '', u.darts ?? '', u.s180 ?? '', u.highFinish ?? '', u.bestLeg ?? '', u.type === 'daily' ? u.games ?? '' : '',
    ].map((c) => { const s = String(c); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(';'));
  }
  download(`dart-performance-lab_export_${todayStr()}.csv`, '\uFEFF' + lines.join('\r\n'), 'text/csv;charset=utf-8');
  toast(`${units.length} Einträge exportiert`);
}
