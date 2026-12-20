// Ziele und Meilensteine
import { save, remove } from '../core/repo.js';
import { evaluateGoal, goalStartValue, GOAL_TYPES, GOAL_METRICS } from '../core/goals.js';
import { fmt, fmtDate, todayStr, isNum, dayDiff } from '../core/util.js';
import { h, card, emptyState, btn, chips, field, numInput, textInput, selectInput, textArea, readForm, toast, confirmDialog, modal, iconBtn, badge, icon } from '../ui/ui.js';
import { lineChart, COLORS } from '../ui/charts.js';
import { rerender } from '../router.js';

export const TEMPLATES = [
  { title: 'Konstant 55 Average', type: 'metric', metric: 'avg3', target: 55, mode: 'sustained' },
  { title: '60 Average erreichen', type: 'metric', metric: 'avg3', target: 60, mode: 'sustained' },
  { title: '70 Average erreichen', type: 'metric', metric: 'avg3', target: 70, mode: 'sustained' },
  { title: '25 % Checkout-Quote', type: 'metric', metric: 'checkout', target: 25, mode: 'sustained' },
  { title: '30 % Checkout-Quote', type: 'metric', metric: 'checkout', target: 30, mode: 'sustained' },
  { title: 'First 9 von 70', type: 'metric', metric: 'first9', target: 70, mode: 'sustained' },
  { title: '10 Legs unter 21 Darts', type: 'legsUnder', target: 10, legDarts: 20 },
  { title: 'Wettkampf-Average 55', type: 'competition', target: 55, mode: 'sustained' },
  { title: 'Differenz Training/Liga unter 5 %', type: 'gap', target: 5 },
];

export function draw(body, data, { category = null } = {}) {
  const goals = data.goals.filter((g) => !g.archived && (!category || g.category === category));
  const archived = data.goals.filter((g) => g.archived && (!category || g.category === category));
  body.append(h('div', { class: 'row gap between' }, h('p', { class: 'muted small' }, 'Nachhaltig = rollierender 30-Tage-Wert (mind. 5 Einheiten). Einmalig = beste Einzelleistung.'), btn('Ziel anlegen', { kind: 'primary', small: true, iconName: 'plus', onClick: () => goalModal(data, null, { category }) })));
  if (!goals.length) body.append(card(null, emptyState('flag', 'Noch keine Ziele', 'Lege messbare Ziele an – der Fortschritt wird automatisch aus deinen Daten berechnet.')));
  for (const g of goals) body.append(goalCard(evaluateGoal(g, data), data));
  if (archived.length) body.append(card('Archiviert', h('div', { class: 'list' }, ...archived.map((g) => h('div', { class: 'list-item' }, h('div', { class: 'li-main' }, h('div', { class: 'li-title' }, g.title)), iconBtn('undo', 'Wiederherstellen', async () => { await save('goals', { ...g, archived: false }); rerender(); }), iconBtn('trash', 'Löschen', async () => { if (await confirmDialog('Ziel endgültig löschen?', { danger: true, okLabel: 'Löschen' })) { await remove('goals', g.id); rerender(); } }))))));
}

function goalCard(ev, data) {
  const g = ev.goal;
  const pct = isNum(ev.progress) ? Math.round(ev.progress * 100) : 0;
  const detail = h('div', { class: 'goal-detail', style: { display: 'none' } });
  const status = ev.achieved ? badge('erreicht', 'good')
    : g.type === 'metric' || g.type === 'competition' ? (isNum(ev.peak) && ev.peak >= g.target && g.mode !== 'peak' ? badge('einmalig erreicht', 'warn') : null) : null;
  const deadline = g.deadline ? (dayDiff(todayStr(), g.deadline) >= 0 ? `noch ${dayDiff(todayStr(), g.deadline)} Tage` : 'Frist abgelaufen') : null;
  const c = card(null, h('div', {},
    h('div', { class: 'goal-head', onclick: () => { detail.style.display = detail.style.display === 'none' ? 'block' : 'none'; if (detail.style.display === 'block' && !detail.dataset.done) { fillDetail(); detail.dataset.done = '1'; } } },
      h('div', {}, h('div', { class: 'goal-title' }, g.title, ' ', status), h('div', { class: 'muted small' }, [GOAL_TYPES[g.type], g.mode === 'peak' ? 'einmalige Bestleistung' : (g.type === 'metric' || g.type === 'competition') ? 'nachhaltiges Niveau' : null, deadline].filter(Boolean).join(' · '))),
      g.type === 'manual' ? h('input', { type: 'checkbox', class: 'big-check', checked: !!g.done, onclick: async (e) => { e.stopPropagation(); await save('goals', { ...g, done: e.target.checked, doneDate: e.target.checked ? todayStr() : null }); rerender(); } }) : h('div', { class: 'goal-num' }, isNum(ev.current) ? `${fmt(ev.current, ev.decimals)}${ev.unit}` : '–', h('span', {}, ` / ${fmt(g.target, ev.decimals)}${ev.unit}`))),
    g.type !== 'manual' ? h('div', { class: 'progress' }, h('div', { class: `progress-bar ${ev.achieved ? 'done' : ''}`, style: { width: pct + '%' } })) : null,
    ev.note ? h('p', { class: 'muted small' }, ev.note) : null,
    detail), { cls: 'goal-card' });

  function fillDetail() {
    if (g.type === 'metric' || g.type === 'competition') {
      detail.append(h('div', { class: 'kv-inline' },
        h('span', {}, 'Nachhaltig (30 T): ', h('b', {}, isNum(ev.sustained) ? fmt(ev.sustained, ev.decimals) + ev.unit : '–'), ev.sustainedN != null ? ` (n = ${ev.sustainedN})` : ''),
        h('span', {}, 'Beste Einzelleistung: ', h('b', {}, isNum(ev.peak) ? fmt(ev.peak, ev.decimals) + ev.unit : '–')),
        ev.peakDate ? h('span', {}, 'Zielwert erstmals erreicht: ', h('b', {}, fmtDate(ev.peakDate))) : null));
    }
    if (ev.history.length >= 2) {
      const el = h('div');
      detail.append(h('div', { class: 'muted small mt' }, g.type === 'legsUnder' ? 'Kumulierte Legs' : g.type === 'gap' ? 'Differenz pro Monat (%)' : 'Rollierender 30-Tage-Wert'), el);
      setTimeout(() => lineChart(el, { series: [{ name: 'Verlauf', color: COLORS.accent, points: ev.history.map((p) => ({ x: p.date, y: p.value })), dots: false, area: true }], refLines: [{ y: g.target, label: 'Ziel', color: COLORS.amber }], decimals: ev.decimals, height: 170 }), 0);
    }
    if (ev.milestones.length) detail.append(h('div', { class: 'milestones' }, ...ev.milestones.map((m) => h('div', { class: `milestone ${m.date ? 'hit' : ''}` }, icon(m.date ? 'check' : 'flag', 16), h('span', {}, m.label), h('span', { class: 'muted small' }, m.date ? fmtDate(m.date) : 'offen')))));
    if (g.notes) detail.append(h('p', { class: 'small' }, g.notes));
    detail.append(h('div', { class: 'row gap mt' },
      btn('Bearbeiten', { small: true, iconName: 'edit', onClick: () => goalModal(data, g) }),
      btn('Archivieren', { small: true, kind: 'ghost', onClick: async () => { await save('goals', { ...g, archived: true }); rerender(); } }),
      btn('Löschen', { small: true, kind: 'ghost', iconName: 'trash', onClick: async () => { if (await confirmDialog('Ziel löschen?', { danger: true, okLabel: 'Löschen' })) { await remove('goals', g.id); rerender(); } } })));
  }
  return c;
}

export function goalModal(data, goal, { category = null } = {}) {
  const g = goal || { title: '', type: category === 'mental' ? 'manual' : 'metric', metric: 'avg3', target: null, mode: 'sustained', legDarts: 20, category: category || 'performance' };
  const form = h('form', {});
  const typeSel = selectInput('type', Object.entries(GOAL_TYPES).map(([k, l]) => ({ value: k, label: l })), g.type);
  const rows = {
    metric: field('Kennzahl', selectInput('metric', Object.entries(GOAL_METRICS).map(([k, m]) => ({ value: k, label: m.label })), g.metric || 'avg3')),
    target: field('Zielwert', numInput('target', g.target, { min: 0 }), null),
    mode: field('Art der Zielerreichung', selectInput('mode', [{ value: 'sustained', label: 'Nachhaltig (30-Tage-Niveau)' }, { value: 'peak', label: 'Einmalige Bestleistung' }], g.mode || 'sustained')),
    legDarts: field('Höchstens Darts pro Leg', numInput('legDarts', g.legDarts, { int: true, min: 9, max: 60 })),
  };
  const tpl = !goal && category !== 'mental' ? h('div', {}, h('div', { class: 'field-label' }, 'Vorlagen'), chips(TEMPLATES.map((t, i) => ({ value: i, label: t.title })), null, (i) => {
    const t = TEMPLATES[i];
    form.querySelector('[name=title]').value = t.title; typeSel.value = t.type; form.querySelector('[name=target]').value = String(t.target).replace('.', ',');
    if (t.metric) form.querySelector('[name=metric]').value = t.metric;
    if (t.mode) form.querySelector('[name=mode]').value = t.mode;
    if (t.legDarts) form.querySelector('[name=legDarts]').value = t.legDarts;
    upd();
  })) : null;
  const upd = () => {
    const t = typeSel.value;
    rows.metric.style.display = t === 'metric' ? '' : 'none';
    rows.mode.style.display = t === 'metric' || t === 'competition' ? '' : 'none';
    rows.legDarts.style.display = t === 'legsUnder' ? '' : 'none';
    rows.target.style.display = t === 'manual' ? 'none' : '';
    rows.target.querySelector('.field-label').textContent = t === 'legsUnder' ? 'Anzahl Legs' : t === 'gap' ? 'Maximale Differenz (%)' : 'Zielwert';
  };
  typeSel.addEventListener('change', upd);
  form.append(tpl || '', field('Titel', textInput('title', g.title, { required: true })), field('Zieltyp', typeSel), rows.metric, rows.target, rows.mode, rows.legDarts,
    h('div', { class: 'grid2' }, field('Frist (optional)', h('input', { type: 'date', name: 'deadline', value: g.deadline || '' })), field('Bereich', selectInput('category', [{ value: 'performance', label: 'Leistung' }, { value: 'training', label: 'Training' }, { value: 'mental', label: 'Mental' }], g.category || 'performance'))),
    field('Notizen', textArea('notes', g.notes)));
  upd();
  modal({
    title: goal ? 'Ziel bearbeiten' : 'Neues Ziel', content: form,
    actions: [{ label: 'Abbrechen' }, { label: 'Speichern', primary: true, onClick: async () => {
      const { values, errors } = readForm(form);
      if (!values.title) errors.push('Titel fehlt.');
      if (values.type !== 'manual' && !isNum(values.target)) errors.push('Zielwert fehlt.');
      if (errors.length) { toast(errors.join(' · '), 'error'); return false; }
      const rec = { ...(goal || {}), ...values };
      if (!goal || goal.type !== rec.type || goal.metric !== rec.metric || goal.mode !== rec.mode) rec.startValue = goalStartValue(rec, data);
      await save('goals', rec);
      toast('Ziel gespeichert'); rerender();
    } }],
  });
}
