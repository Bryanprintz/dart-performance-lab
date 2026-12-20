import { rerender } from '../router.js';
// Übungsbibliothek, Übungsdetails, Ergebniserfassung, eigene Übungen
import { loadAll, save, remove } from '../core/repo.js';
import { exerciseStats } from '../core/stats.js';
import { fmt, fmtDate, todayStr, isNum, fmtSigned } from '../core/util.js';
import { h, pageHeader, card, emptyState, btn, chips, field, numInput, textInput, selectInput, textArea, checkbox, readForm, toast, confirmDialog, modal, kv, iconBtn, icon, htmlTable } from '../ui/ui.js';
import { lineChart, COLORS } from '../ui/charts.js';
import { EXERCISE_CATEGORIES, SCORE_TYPES, exerciseCategoryLabel } from '../training/library.js';

const dots = (n) => h('span', { class: 'difficulty', title: `Schwierigkeit ${n}/5` }, ...[1, 2, 3, 4, 5].map((i) => h('i', { class: i <= n ? 'on' : '' })));

export function drawLibrary(body, data) {
  let cat = 'all';
  const listEl = h('div', { class: 'ex-grid' });
  body.append(h('div', { class: 'row gap between wrap' },
    chips([{ value: 'all', label: 'Alle' }, ...Object.entries(EXERCISE_CATEGORIES).map(([k, l]) => ({ value: k, label: l }))], cat, (v) => { cat = v; list(); }),
    btn('Eigene Übung', { small: true, iconName: 'plus', onClick: () => exerciseModal(null) })), listEl);
  function list() {
    listEl.innerHTML = '';
    const items = data.exercises.filter((e) => cat === 'all' || e.category === cat);
    for (const e of items) {
      const s = exerciseStats(e, data.results);
      const st = SCORE_TYPES[e.scoreType] || SCORE_TYPES.points;
      listEl.append(h('a', { class: 'ex-card', href: `#/exercise/${e.id}` },
        h('div', { class: 'ex-top' }, h('span', { class: 'eyebrow' }, exerciseCategoryLabel(e.category)), e.builtin ? null : h('span', { class: 'badge' }, 'eigene')),
        h('div', { class: 'ex-name' }, e.name),
        h('div', { class: 'ex-meta' }, dots(e.difficulty || 1), h('span', {}, `${e.durationMin} min`)),
        h('div', { class: 'ex-best' }, s.n ? `★ ${fmt(s.best, st.decimals)} ${st.unit} · ${s.n}×` : h('span', { class: 'muted' }, 'noch keine Ergebnisse'))));
    }
    if (!items.length) listEl.append(h('p', { class: 'muted' }, 'Keine Übungen in dieser Kategorie.'));
  }
  list();
}

export function exerciseModal(ex) {
  const e = ex || { name: '', category: 'scoring', difficulty: 2, durationMin: 15, scoreType: 'points', higherIsBetter: true, description: '', goal: '', rules: '' };
  const form = h('form', {},
    field('Name', textInput('name', e.name, { required: true })),
    h('div', { class: 'grid2' },
      field('Kategorie', selectInput('category', Object.entries(EXERCISE_CATEGORIES).map(([k, l]) => ({ value: k, label: l })), e.category)),
      field('Schwierigkeit (1–5)', numInput('difficulty', e.difficulty, { int: true, min: 1, max: 5 })),
      field('Empfohlene Dauer (min)', numInput('durationMin', e.durationMin, { int: true, min: 1, max: 240 })),
      field('Ergebnis-Art', selectInput('scoreType', Object.entries(SCORE_TYPES).map(([k, s]) => ({ value: k, label: s.label })), e.scoreType))),
    checkbox('higherIsBetter', e.higherIsBetter !== false, 'Höherer Wert ist besser'),
    field('Beschreibung', textArea('description', e.description)),
    field('Ziel', textArea('goal', e.goal)),
    field('Regeln', textArea('rules', e.rules)));
  modal({
    title: ex ? 'Übung bearbeiten' : 'Eigene Übung', content: form,
    actions: [{ label: 'Abbrechen' }, { label: 'Speichern', primary: true, onClick: async () => {
      const { values, errors } = readForm(form);
      if (!values.name) errors.push('Name ist erforderlich.');
      if (errors.length) { toast(errors.join(' · '), 'error'); return false; }
      const rec = await save('exercises', { ...(ex || {}), ...values, difficulty: values.difficulty || 2, durationMin: values.durationMin || 15, focus: ex?.focus || [] });
      delete rec.builtin;
      toast('Übung gespeichert'); location.hash = `#/exercise/${rec.id}`;
      if (ex) rerender();
    } }],
  });
}

export function resultModal(ex, data, { planId = null, blockIndex = null, durationMin = null, result = null } = {}) {
  const st = SCORE_TYPES[ex.scoreType] || SCORE_TYPES.points;
  const r = result || {};
  const form = h('form', {},
    h('div', { class: 'grid2' },
      field('Datum', h('input', { type: 'date', name: 'date', value: r.date || todayStr(), max: todayStr() })),
      field(`${st.label}${st.unit ? ` (${st.unit})` : ''}`, numInput('value', r.value, { min: st.unit === '%' ? 0 : null, max: st.unit === '%' ? 100 : null })),
      field('Dauer (min)', numInput('durationMin', r.durationMin ?? durationMin, { int: true, min: 1, max: 600 }), planId ? 'Bei Plänen zählt die Plandauer zur Trainingszeit' : 'Zählt zur Trainingszeit')),
    field('Notizen', textArea('notes', r.notes)));
  modal({
    title: `Ergebnis: ${ex.name}`, content: form,
    actions: [{ label: 'Abbrechen' }, { label: 'Speichern', primary: true, onClick: async () => {
      const { values, errors } = readForm(form);
      if (!isNum(values.value)) errors.push('Bitte ein Ergebnis eingeben.');
      if (!values.date) errors.push('Datum fehlt.');
      if (errors.length) { toast(errors.join(' · '), 'error'); return false; }
      await save('trainingResults', { ...r, exerciseId: ex.id, date: values.date, value: values.value, durationMin: values.durationMin, notes: values.notes, planId: r.planId ?? planId, blockIndex: r.blockIndex ?? blockIndex });
      toast('Ergebnis gespeichert');
      rerender();
    } }],
  });
}

export async function renderExercise(root, { params }) {
  const data = await loadAll();
  const ex = data.exercises.find((e) => e.id === params[0]);
  if (!ex) { root.append(pageHeader('Übung', { back: '#/training/exercises' }), card(null, h('p', {}, 'Übung nicht gefunden.'))); return; }
  const st = SCORE_TYPES[ex.scoreType] || SCORE_TYPES.points;
  const s = exerciseStats(ex, data.results);
  root.append(pageHeader(ex.name, {
    back: '#/training/exercises', sub: exerciseCategoryLabel(ex.category),
    actions: ex.builtin ? [] : [
      iconBtn('edit', 'Bearbeiten', () => exerciseModal(ex)),
      iconBtn('trash', 'Löschen', async () => {
        if (!(await confirmDialog(`„${ex.name}“ und ${s.n} zugehörige Ergebnisse löschen?`, { danger: true, okLabel: 'Löschen' }))) return;
        for (const r of data.results.filter((x) => x.exerciseId === ex.id)) await remove('trainingResults', r.id);
        await remove('exercises', ex.id); toast('Übung gelöscht'); location.hash = '#/training/exercises';
      }),
    ],
  }));
  root.append(h('div', { class: 'tiles' },
    h('div', { class: 'tile' }, h('div', { class: 'tile-label' }, 'Persönlicher Bestwert'), h('div', { class: 'tile-value' }, s.n ? `${fmt(s.best, st.decimals)}` : '–', s.n && st.unit ? h('span', { class: 'tile-unit' }, st.unit) : null)),
    h('div', { class: 'tile' }, h('div', { class: 'tile-label' }, 'Letztes Ergebnis'), h('div', { class: 'tile-value' }, s.last ? fmt(s.last.value, st.decimals) : '–'), h('div', { class: 'tile-foot' }, s.last ? fmtDate(s.last.date) : '')),
    h('div', { class: 'tile' }, h('div', { class: 'tile-label' }, 'Durchgänge'), h('div', { class: 'tile-value' }, String(s.n))),
    h('div', { class: 'tile' }, h('div', { class: 'tile-label' }, 'Entwicklung'), h('div', { class: 'tile-value' }, isNum(s.firstHalf) ? h('span', { class: (ex.higherIsBetter === false ? s.secondHalf <= s.firstHalf : s.secondHalf >= s.firstHalf) ? 'pos' : 'neg' }, fmtSigned(s.secondHalf - s.firstHalf, st.decimals || 1)) : '–'), h('div', { class: 'tile-foot' }, isNum(s.firstHalf) ? '2. vs. 1. Hälfte' : 'ab 6 Ergebnissen'))));
  root.append(btn('Ergebnis erfassen', { kind: 'primary', iconName: 'plus', onClick: () => resultModal(ex, data, { durationMin: ex.durationMin }) }));
  if (s.n >= 2) {
    const byDate = new Map();
    for (const r of s.results) {
      const cur = byDate.get(r.date);
      if (cur == null || (ex.higherIsBetter === false ? r.value < cur : r.value > cur)) byDate.set(r.date, r.value);
    }
    const el = h('div');
    root.append(card('Verlauf', el));
    lineChart(el, { series: [{ name: 'Bestes Tagesergebnis', color: COLORS.accent, points: [...byDate].map(([x, y]) => ({ x, y })), area: true }], decimals: st.decimals, unit: st.unit ? ' ' + st.unit : '', height: 190 });
  }
  root.append(card('Übung', kv([
    ['Beschreibung', ex.description || '–'], ['Ziel', ex.goal || '–'], ['Regeln', ex.rules || '–'],
    ['Schwierigkeit', dots(ex.difficulty || 1)], ['Empfohlene Dauer', `${ex.durationMin} min`], ['Wertung', `${st.label} – ${ex.higherIsBetter === false ? 'niedriger ist besser' : 'höher ist besser'}`],
  ])));
  if (s.n) {
    root.append(card('Ergebnisse', h('div', { class: 'list' }, ...[...s.results].reverse().map((r) => h('div', { class: 'list-item' },
      h('div', { class: 'li-date' }, h('b', {}, fmtDate(r.date, false)), h('span', {}, r.date.slice(0, 4))),
      h('div', { class: 'li-main' }, h('div', { class: 'li-title' }, `${fmt(r.value, st.decimals)} ${st.unit}`, r.value === s.best ? ' ★' : ''), h('div', { class: 'li-sub' }, [r.durationMin ? `${r.durationMin} min` : null, r.planId ? 'aus Trainingsplan' : null, r.notes].filter(Boolean).join(' · '))),
      iconBtn('edit', 'Bearbeiten', () => resultModal(ex, data, { result: r })),
      iconBtn('trash', 'Löschen', async () => { if (await confirmDialog('Ergebnis löschen?', { danger: true, okLabel: 'Löschen' })) { await remove('trainingResults', r.id); rerender(); } }))))));
  }
}
