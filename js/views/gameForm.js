// Manuelle Spielerfassung: Schnell- und Detailerfassung inkl. Einzel-Legs
import { loadAll, save } from '../core/repo.js';
import { isNum, todayStr, fmtDate } from '../core/util.js';
import { h, pageHeader, card, field, numInput, textInput, selectInput, textArea, checkbox, readForm, segmented, btn, toast, icon, iconBtn } from '../ui/ui.js';
import { allCategories, GAME_MODES } from '../core/models.js';

const IMPOSSIBLE_VISITS = new Set([163, 166, 169, 172, 173, 175, 176, 178, 179]);
const IMPOSSIBLE_FINISH = new Set([159, 162, 163, 165, 166, 168, 169]);
const minDartsFor = (mode) => (isNum(mode) ? Math.max(1, Math.ceil(mode / 60)) : 1);

export async function render(root, { params, query }) {
  const data = await loadAll();
  const editing = params[0] ? data.games.find((g) => g.id === params[0]) : null;
  if (params[0] && !editing) { root.append(pageHeader('Spiel bearbeiten', { back: '#/games' }), card(null, h('p', {}, 'Spiel nicht gefunden.'))); return; }
  const g = editing ? structuredClone(editing) : {
    date: todayStr(), time: new Date().toTimeString().slice(0, 5), category: 'league', mode: data.settings.defaultMode || 501,
    format: 'legs', bestOf: data.settings.defaultBestOf || null, stats: {}, legs: [], inScolia: false,
    setupId: data.setups.find((x) => x.active)?.id || null,
  };
  // Vorbelegung aus einem eingelesenen Screenshot
  let fromShot = false;
  if (!editing && query.prefill) {
    try {
      const p = JSON.parse(sessionStorage.getItem('dpl-prefill') || 'null');
      if (p) {
        Object.assign(g, p.game || {});
        g.stats = { ...(p.stats || {}) };
        if (p.notes) g.notes = p.notes;
        fromShot = true;
      }
    } catch { /* ungültige Vorbelegung ignorieren */ }
    sessionStorage.removeItem('dpl-prefill');
  }
  let mode = query.legs || (fromShot && (isNum(g.stats.darts) || isNum(g.stats.bestLeg) || isNum(g.stats.s140))) || (editing && (editing.legs?.length || editing.venue || isNum(editing.stats?.s60))) ? 'detail' : 'quick';

  root.append(pageHeader(editing ? 'Spiel bearbeiten' : 'Spiel erfassen', { back: editing ? `#/games/${editing.id}` : '#/games' }));
  if (fromShot) root.append(h('div', { class: 'note' }, icon('info', 16), h('span', {}, 'Werte aus dem Screenshot übernommen. Bitte prüfen und ergänzen (z. B. Kategorie und Gegner), dann speichern.')));
  else if (!editing) root.append(h('div', { class: 'row gap mb' }, btn('Aus Screenshot einlesen', { small: true, iconName: 'image', onClick: () => (location.hash = '#/screenshot') })));
  const form = h('form', { class: `game-form mode-${mode}`, novalidate: true });
  root.append(segmented([{ value: 'quick', label: 'Schnellerfassung' }, { value: 'detail', label: 'Detaillierte Erfassung' }], mode, (v) => { mode = v; form.className = `game-form mode-${v}`; }), form);

  const s = g.stats || {};
  const cats = allCategories(data.settings);
  const opponents = [...new Set(data.games.map((x) => x.opponent).filter(Boolean))];
  const comps = [...new Set([...data.settings.competitions, ...data.games.map((x) => x.competition).filter(Boolean)])];
  const venues = [...new Set(data.games.map((x) => x.venue).filter(Boolean))];
  const teams = [...new Set([data.settings.profile.team, ...data.games.map((x) => x.team)].filter(Boolean))];
  const dl = (id, arr) => h('datalist', { id }, ...arr.map((v) => h('option', { value: v })));
  const D = (el) => { el.classList.add('detail-only'); return el; };

  const modeSel = selectInput('mode', GAME_MODES.map((m) => ({ value: m, label: String(m) })), g.mode);
  form.append(dl('dl-opp', opponents), dl('dl-comp', comps), dl('dl-venue', venues), dl('dl-team', teams));
  form.append(card('Allgemein', h('div', { class: 'grid2' },
    field('Datum', h('input', { type: 'date', name: 'date', value: g.date, required: true, max: '2100-12-31' })),
    field('Uhrzeit', h('input', { type: 'time', name: 'time', value: g.time || '' })),
    field('Spielkategorie', selectInput('category', cats.map((c) => ({ value: c.id, label: c.label })), g.category)),
    field('Gegner', textInput('opponent', g.opponent, { list: 'dl-opp', placeholder: 'optional' })),
    D(field('Spielort', textInput('venue', g.venue, { list: 'dl-venue' }))),
    D(field('Wettbewerb', textInput('competition', g.competition, { list: 'dl-comp' }))),
    D(field('Mannschaft', textInput('team', g.team, { list: 'dl-team' }))),
    D(field('Spieltag', textInput('matchday', g.matchday))),
    field('Spielmodus', modeSel),
    D(field('Format', selectInput('format', [{ value: 'legs', label: 'Best of Legs' }, { value: 'sets', label: 'Best of Sets' }], g.format || 'legs'))),
    field('Best of', numInput('bestOf', g.bestOf, { int: true, min: 1, max: 99 }), 'leer lassen, wenn ohne festes Format'),
    field('Gewonnene Legs', numInput('legsWon', g.legsWon, { int: true, min: 0, max: 99 })),
    field('Verlorene Legs', numInput('legsLost', g.legsLost, { int: true, min: 0, max: 99 })),
    D(field('Gewonnene Sets', numInput('setsWon', g.setsWon, { int: true, min: 0, max: 99 }))),
    D(field('Verlorene Sets', numInput('setsLost', g.setsLost, { int: true, min: 0, max: 99 }))),
    field('Ergebnis', selectInput('result', [{ value: '', label: 'Automatisch aus Legs/Sets' }, { value: 'win', label: 'Sieg' }, { value: 'loss', label: 'Niederlage' }, { value: 'draw', label: 'Unentschieden' }, { value: 'none', label: 'Kein Ergebnis (Training)' }], g.resultNone ? 'none' : g.result || '')),
    D(field('Dauer (Minuten)', numInput('durationMin', g.durationMin, { int: true, min: 1, max: 1440 }), 'Zählt bei Trainingskategorien zur Trainingszeit')),
    D(field('Dart-Setup', selectInput('setupId', data.setups.map((x) => ({ value: x.id, label: x.name || x.barrel || fmtDate(x.date) })), g.setupId || '', { allowEmpty: true, emptyLabel: 'nicht angegeben' }))),
  ), { cls: 'form-card' }));

  form.append(card('Leistung', h('div', {},
    h('p', { class: 'muted small' }, 'Unbekannte Werte einfach leer lassen – sie werden nicht als 0 gewertet. Aus Legs und Aufnahmen werden fehlende Werte automatisch berechnet.'),
    h('div', { class: 'grid3' },
      field('3-Dart-Average', numInput('avg3', s.avg3, { min: 0, max: 180 })),
      field('First 9 Average', numInput('first9', s.first9, { min: 0, max: 180 })),
      field('Checkout-Quote %', numInput('checkoutPct', s.checkoutPct, { min: 0, max: 100 }), 'oder Doppel unten angeben'),
      field('Getroffene Doppel', numInput('doublesHit', s.doublesHit, { int: true, min: 0 })),
      field('Doppelversuche', numInput('doubleAttempts', s.doubleAttempts, { int: true, min: 0 })),
      field('180er', numInput('s180', s.s180, { int: true, min: 0 })),
      field('Höchstes Finish', numInput('highFinish', s.highFinish, { int: true, min: 2, max: 170 })),
      D(field('Geworfene Darts', numInput('darts', s.darts, { int: true, min: 1 }))),
      D(field('Erzielte Punkte', numInput('points', s.points, { int: true, min: 0 }))),
      D(field('Kürzestes Leg (Darts)', numInput('bestLeg', s.bestLeg, { int: true, min: 3 }))),
      D(field('60–79 Aufnahmen', numInput('s60', s.s60, { int: true, min: 0 }))),
      D(field('80–99 Aufnahmen', numInput('s80', s.s80, { int: true, min: 0 }))),
      D(field('100–119 Aufnahmen', numInput('s100', s.s100, { int: true, min: 0 }))),
      D(field('120–139 Aufnahmen', numInput('s120', s.s120, { int: true, min: 0 }))),
      D(field('140–179 Aufnahmen', numInput('s140', s.s140, { int: true, min: 0 }))),
    )), { cls: 'form-card' }));

  // Legs
  const legsWrap = h('div', { class: 'legs' });
  const addLeg = (l = {}) => {
    const won = selectInput('won', [{ value: '', label: '–' }, { value: '1', label: 'Gewonnen' }, { value: '0', label: 'Verloren' }], l.won === true ? '1' : l.won === false ? '0' : '');
    const row = h('div', { class: 'leg-row' },
      h('div', { class: 'leg-num' }),
      h('div', { class: 'grid-leg' },
        field('Ergebnis', won),
        field('Average', numInput('lavg', l.avg3, { min: 0, max: 180 })),
        field('Darts', numInput('ldarts', l.darts, { int: true, min: 1 })),
        field('Finish', numInput('lfinish', l.finish, { int: true, min: 2, max: 170 })),
        field('Doppel getr.', numInput('lhits', l.doublesHit, { int: true, min: 0 })),
        field('Doppelvers.', numInput('latt', l.doubleAttempts, { int: true, min: 0 })),
        field('Aufnahmen', h('input', { name: 'lvisits', type: 'text', inputmode: 'numeric', value: (l.visits || []).join(' '), placeholder: 'z. B. 60 100 45 81 …' }), 'Punkte je Aufnahme, durch Leerzeichen getrennt', 'span-all')),
      iconBtn('trash', 'Leg entfernen', () => { row.remove(); renumber(); }));
    legsWrap.append(row); renumber();
  };
  const renumber = () => legsWrap.querySelectorAll('.leg-num').forEach((n, i) => { n.textContent = `Leg ${i + 1}`; });
  (g.legs || []).forEach(addLeg);
  const legsCard = card('Einzelne Legs (optional)', h('div', {}, legsWrap, btn('Leg hinzufügen', { iconName: 'plus', small: true, onClick: () => addLeg() })), { cls: 'form-card detail-only' });
  form.append(legsCard);

  // Mentaler Check-in verknüpfen
  const linkable = data.mental.filter((m) => (!m.gameId || m.gameId === editing?.id));
  const preLinked = query.checkin || data.mental.find((m) => editing && m.gameId === editing.id)?.id || '';
  form.append(card('Weitere Angaben', h('div', {},
    checkbox('inScolia', g.inScolia, 'Dieses Spiel ist bereits in den Scolia-Tageswerten enthalten'),
    h('p', { class: 'muted small' }, 'Aktivieren, wenn das Spiel auf deinem Scolia-Board gespielt und per CSV importiert wurde. Es wird dann für Detailanalysen genutzt, aber nicht doppelt in Gesamtwerte eingerechnet.'),
    linkable.length ? field('Mentaler Check-in', selectInput('mentalId', linkable.map((m) => ({ value: m.id, label: `${fmtDate(m.date)} ${m.time || ''} ${m.pre ? '· Check-in' : ''}${m.post ? ' · Nachbetrachtung' : ''}` })), preLinked, { allowEmpty: true, emptyLabel: 'keiner' })) : null,
    field('Notizen', textArea('notes', g.notes))), { cls: 'form-card' }));

  const errBox = h('div', { class: 'form-errors', role: 'alert' });
  form.append(errBox, h('div', { class: 'form-actions' }, btn('Abbrechen', { kind: 'ghost', onClick: () => history.back() }), btn(editing ? 'Speichern' : 'Spiel speichern', { kind: 'primary', type: 'submit', iconName: 'check' })));
  if (query.legs) setTimeout(() => legsCard.scrollIntoView({ behavior: 'smooth' }), 100);

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    // Hauptfelder (ohne Legs) lesen
    const legRows = [...legsWrap.querySelectorAll('.leg-row')];
    legRows.forEach((r) => r.querySelectorAll('[name]').forEach((el) => { el.dataset.n = el.name; el.removeAttribute('name'); }));
    const { values: v, errors } = readForm(form);
    legRows.forEach((r) => r.querySelectorAll('[data-n]').forEach((el) => { el.name = el.dataset.n; }));
    if (!v.date) errors.push('Datum ist erforderlich.');
    const gmode = Number(v.mode);
    // Legs lesen
    const legs = [];
    legRows.forEach((r, i) => {
      const { values: lv, errors: le } = readForm(r);
      le.forEach((e) => errors.push(`Leg ${i + 1}: ${e}`));
      const visits = (r.querySelector('[name=lvisits]').value || '').trim();
      let vis = null;
      if (visits) {
        vis = visits.split(/[\s,;]+/).filter(Boolean).map(Number);
        if (vis.some((x) => !Number.isInteger(x) || x < 0 || x > 180)) errors.push(`Leg ${i + 1}: Aufnahmen müssen ganze Zahlen zwischen 0 und 180 sein.`);
        else if (vis.some((x) => IMPOSSIBLE_VISITS.has(x))) errors.push(`Leg ${i + 1}: Aufnahme ${vis.find((x) => IMPOSSIBLE_VISITS.has(x))} ist mit drei Darts nicht möglich.`);
        const total = vis.reduce((a, b) => a + b, 0);
        if (total > gmode) errors.push(`Leg ${i + 1}: Summe der Aufnahmen (${total}) übersteigt ${gmode}.`);
        if (lv.won === '1' && total !== gmode) errors.push(`Leg ${i + 1}: Gewonnenes Leg – Aufnahmen müssen zusammen ${gmode} ergeben (aktuell ${total}).`);
      }
      const leg = {
        won: lv.won === '1' ? true : lv.won === '0' ? false : null,
        avg3: lv.lavg, darts: lv.ldarts, finish: lv.lfinish, doublesHit: lv.lhits, doubleAttempts: lv.latt, visits: vis,
      };
      if (isNum(leg.finish) && IMPOSSIBLE_FINISH.has(leg.finish)) errors.push(`Leg ${i + 1}: Finish ${leg.finish} ist nicht möglich.`);
      if (isNum(leg.doublesHit) && isNum(leg.doubleAttempts) && leg.doublesHit > leg.doubleAttempts) errors.push(`Leg ${i + 1}: mehr getroffene Doppel als Versuche.`);
      if (isNum(leg.darts) && leg.darts < minDartsFor(gmode) && leg.won) errors.push(`Leg ${i + 1}: ${gmode} ist mit ${leg.darts} Darts nicht spielbar.`);
      if (Object.values(leg).some((x) => x != null)) legs.push(leg);
    });
    // Plausibilitätsprüfungen Spiel
    if (isNum(v.doublesHit) && isNum(v.doubleAttempts) && v.doublesHit > v.doubleAttempts) errors.push('Mehr getroffene Doppel als Doppelversuche.');
    if (isNum(v.highFinish) && IMPOSSIBLE_FINISH.has(v.highFinish)) errors.push(`Finish ${v.highFinish} ist nicht möglich.`);
    if (isNum(v.highFinish) && v.highFinish > gmode) errors.push('Höchstes Finish ist größer als der Spielmodus.');
    if (isNum(v.bestLeg) && v.bestLeg < minDartsFor(gmode)) errors.push(`Ein ${gmode}-Leg ist mit ${v.bestLeg} Darts nicht möglich.`);
    if (isNum(v.bestOf) && v.format !== 'sets') {
      const need = Math.ceil(v.bestOf / 2);
      if ((isNum(v.legsWon) && v.legsWon > need) || (isNum(v.legsLost) && v.legsLost > need)) errors.push(`Bei Best of ${v.bestOf} Legs sind höchstens ${need} gewonnene bzw. verlorene Legs möglich.`);
      else if (isNum(v.legsWon) && isNum(v.legsLost) && v.legsWon + v.legsLost > v.bestOf) errors.push(`${v.legsWon}:${v.legsLost} ergibt mehr als ${v.bestOf} Legs.`);
    }
    if (isNum(v.bestOf) && v.format === 'sets' && isNum(v.setsWon) && isNum(v.setsLost) && v.setsWon + v.setsLost > v.bestOf) errors.push(`${v.setsWon}:${v.setsLost} ergibt mehr als ${v.bestOf} Sets.`);
    if (legs.length && isNum(v.legsWon) && isNum(v.legsLost) && legs.every((l) => l.won != null) && (legs.filter((l) => l.won).length !== v.legsWon || legs.filter((l) => l.won === false).length !== v.legsLost)) errors.push('Gewonnene/verlorene Legs stimmen nicht mit den einzeln erfassten Legs überein.');
    if (isNum(v.darts) && isNum(v.points) && isNum(v.avg3) && Math.abs(v.points / v.darts * 3 - v.avg3) > 1.5) errors.push(`Average ${v.avg3} passt nicht zu ${v.points} Punkten mit ${v.darts} Darts (ergibt ${(v.points / v.darts * 3).toFixed(1)}).`);
    errBox.innerHTML = '';
    if (errors.length) {
      errBox.append(h('div', { class: 'note error' }, icon('alert', 16), h('div', {}, h('b', {}, 'Bitte korrigieren:'), h('ul', {}, ...errors.map((e) => h('li', {}, e))))));
      errBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    const statKeys = ['avg3', 'first9', 'checkoutPct', 'doublesHit', 'doubleAttempts', 's180', 'highFinish', 'darts', 'points', 'bestLeg', 's60', 's80', 's100', 's120', 's140'];
    const game = {
      ...(editing || {}), source: 'manual',
      date: v.date, time: v.time || '', category: v.category, opponent: v.opponent, venue: v.venue, competition: v.competition,
      team: v.team, matchday: v.matchday, mode: gmode, format: v.format, bestOf: v.bestOf,
      legsWon: v.legsWon, legsLost: v.legsLost, setsWon: v.setsWon, setsLost: v.setsLost,
      result: v.result === 'none' || v.result === '' ? null : v.result, resultNone: v.result === 'none',
      durationMin: v.durationMin, setupId: v.setupId || null, inScolia: !!v.inScolia, notes: v.notes,
      stats: Object.fromEntries(statKeys.map((k) => [k, isNum(v[k]) ? v[k] : null])), legs,
    };
    const rec = await save('games', game);
    // Verknüpfung mentaler Einträge
    const prevLinked = data.mental.filter((m) => m.gameId === rec.id);
    for (const m of prevLinked) if (m.id !== v.mentalId) await save('mental', { ...m, gameId: null });
    if (v.mentalId) { const m = data.mental.find((x) => x.id === v.mentalId); if (m && m.gameId !== rec.id) await save('mental', { ...m, gameId: rec.id }); }
    // Wettbewerb merken
    toast(editing ? 'Spiel gespeichert' : 'Spiel erfasst');
    location.hash = `#/games/${rec.id}`;
  });
}
