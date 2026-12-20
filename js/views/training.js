import { rerender } from '../router.js';
// Training: Coach, Pläne und Unterbereiche
import { loadAll, save, remove } from '../core/repo.js';
import { runCoach, FOCUS } from '../coach/coach.js';
import { generatePlan } from '../training/planner.js';
import { exerciseStats } from '../core/stats.js';
import { fmt, fmtDate, todayStr, isNum, fmtMinutes } from '../core/util.js';
import { h, pageHeader, card, tabs, emptyState, btn, badge, icon, chips, field, numInput, selectInput, toast, confirmDialog, modal, kv, textArea } from '../ui/ui.js';
import { getState, setState } from '../state.js';
import { exerciseCategoryLabel, SCORE_TYPES } from '../training/library.js';
import * as exercisesView from './exercises.js';
import * as goalsView from './goalsView.js';
import * as mentalView from './mentalView.js';
import * as techniqueView from './techniqueView.js';

const TABS = [
  { value: 'coach', label: 'Coach' }, { value: 'plan', label: 'Pläne' }, { value: 'exercises', label: 'Übungen' },
  { value: 'goals', label: 'Ziele' }, { value: 'mental', label: 'Mental' }, { value: 'technique', label: 'Technik & Setup' },
];

export async function render(root, { params, query }) {
  const data = await loadAll();
  const tab = TABS.some((t) => t.value === params[0]) ? params[0] : getState().trainingTab || 'coach';
  setState({ trainingTab: tab });
  root.append(pageHeader('Training'));
  root.append(tabs(TABS, tab, (v) => (location.hash = '#/training/' + v)));
  const body = h('div');
  root.append(body);
  if (tab === 'coach') drawCoach(body, data);
  else if (tab === 'plan') drawPlans(body, data);
  else if (tab === 'exercises') exercisesView.drawLibrary(body, data);
  else if (tab === 'goals') goalsView.draw(body, data);
  else if (tab === 'mental') mentalView.draw(body, data, query);
  else if (tab === 'technique') techniqueView.draw(body, data);
}

/* ---------------- Coach ---------------- */
function evidence(f) {
  return f.evidence?.length ? h('ul', { class: 'evidence' }, ...f.evidence.map((e) => h('li', {}, e))) : null;
}
function finding(f) {
  const cls = { weakness: 'bad', decline: 'bad', warning: 'warn', improvement: 'good', strength: 'good', info: '' }[f.type] || '';
  return h('div', { class: `finding ${cls}` }, h('div', { class: 'finding-title' }, h('b', {}, f.title)), h('p', {}, f.text), evidence(f));
}

function drawCoach(body, data) {
  const c = runCoach(data);
  if (c.empty) { body.append(card(null, emptyState('coach', 'Der Coach braucht Daten', 'Importiere Scolia-Statistiken oder erfasse Spiele – danach erhältst du nachvollziehbare Empfehlungen.', [btn('Importieren', { kind: 'primary', onClick: () => (location.hash = '#/import') })]))); return; }
  body.append(h('p', { class: 'note' }, icon('info', 16), h('span', {}, `Regelbasierte Auswertung (${c.baseLabel}, ${c.baseN} Einheiten). Schwellenwerte sind Erfahrungswerte, keine Normen – jede Aussage nennt ihre Datengrundlage.`)));

  const q = (question, content) => card(question, content, { cls: 'qa' });
  const w = c.answers.weakness;
  body.append(q('Was ist aktuell meine größte Schwäche?', w ? finding(w) : h('p', { class: 'muted' }, 'Aus den vorhandenen Daten ist keine eindeutige Schwäche erkennbar.')));
  if (c.answers.weaknesses.length > 1) body.append(card('Weitere Schwächen', h('div', {}, ...c.answers.weaknesses.slice(1).map(finding))));
  body.append(q('Was hat sich verbessert?', c.answers.improved.length ? h('div', {}, ...c.answers.improved.map(finding)) : h('p', { class: 'muted' }, 'Keine signifikante Verbesserung gegenüber den 30 Tagen davor (oder zu wenige Daten im Vergleich).')));
  body.append(q('Was hat sich verschlechtert?', c.answers.declined.length ? h('div', {}, ...c.answers.declined.map(finding)) : h('p', { class: 'muted' }, 'Keine signifikante Verschlechterung erkennbar.')));
  const nf = c.answers.nextFocus;
  body.append(q('Worauf sollte ich beim nächsten Training achten?', h('div', {}, h('div', { class: 'focus-title' }, icon('target', 18), h('b', {}, nf.title)), h('p', {}, nf.text))));
  body.append(q('Welche Trainingsübungen sind aktuell sinnvoll?', h('div', { class: 'list' }, ...c.answers.exercises.map((e) =>
    h('a', { class: 'list-item', href: `#/exercise/${e.exercise.id}` },
      h('div', { class: 'li-main' }, h('div', { class: 'li-title' }, e.exercise.name), h('div', { class: 'li-sub' }, `${exerciseCategoryLabel(e.exercise.category)} · ${e.exercise.durationMin} min · ${e.reason}`)),
      icon('chevron', 18))))));
  body.append(q('Haben meine bisherigen Übungen messbare Verbesserungen gebracht?', c.effects.length ? h('div', {}, ...c.effects.map((e) =>
    h('div', { class: `finding ${e.improved ? 'good' : 'warn'}` }, h('div', { class: 'finding-title' }, h('b', {}, e.exercise.name)), h('p', {}, e.text), h('ul', { class: 'evidence' }, ...e.evidence.map((x) => h('li', {}, x)))))) : h('p', { class: 'muted' }, 'Noch zu wenige Trainingsergebnisse – ab 4 erfassten Ergebnissen pro Übung wird die Entwicklung ausgewertet.')));
  const other = c.findings.filter((f) => ['strength', 'info'].includes(f.type));
  if (other.length) body.append(card('Stärken & Hinweise', h('div', {}, ...other.map(finding))));

  // Berichte
  const dateIn = h('input', { type: 'date', value: todayStr(), max: todayStr() });
  const go = (t) => (location.hash = `#/report/${t}?date=${dateIn.value || todayStr()}`);
  body.append(card('Berichte', h('div', {},
    h('p', { class: 'muted small' }, 'Verständliche Zusammenfassung für Tag, Woche oder Monat – druckbar bzw. als PDF speicherbar.'),
    h('div', { class: 'row gap wrap' }, dateIn, btn('Tagesbericht', { small: true, onClick: () => go('day') }), btn('Wochenbericht', { small: true, onClick: () => go('week') }), btn('Monatsbericht', { small: true, onClick: () => go('month') })))));
}

/* ---------------- Pläne ---------------- */
function drawPlans(body, data) {
  const coach = runCoach(data);
  let minutes = 60, focus = 'auto';
  let compDate = data.settings.nextCompetition || '';
  const custom = numInput('customMin', null, { int: true, min: 10, max: 480, placeholder: 'eigene Minuten' });
  const focusSel = selectInput('focus', [{ value: 'auto', label: `Automatisch (Coach: ${FOCUS[coach.focus || 'scoring'].label})` }, ...Object.entries(FOCUS).map(([k, f]) => ({ value: k, label: f.label }))], 'auto');
  focusSel.addEventListener('change', () => (focus = focusSel.value));
  const compIn = h('input', { type: 'date', value: compDate, min: todayStr(), onchange: (e) => (compDate = e.target.value) });
  const preview = h('div');
  body.append(card('Trainingsplan erstellen', h('div', {},
    h('div', { class: 'field-label' }, 'Verfügbare Zeit'),
    chips([15, 30, 45, 60, 90, 120].map((m) => ({ value: m, label: `${m} min` })), minutes, (v) => { minutes = v; custom.value = ''; }),
    h('div', { class: 'grid2 mt' }, field('Individuelle Zeit (min)', custom), field('Schwerpunkt', focusSel), field('Nächster Wettkampf (optional)', compIn)),
    h('p', { class: 'muted small' }, `Berücksichtigt: aktuelle Schwächen laut Coach, dein Leistungsniveau${coach.aGame?.ok ? ` (aktuell Ø ${fmt(coach.aGame.current, 1)})` : ''}, bisherige Übungsergebnisse und anstehende Wettkämpfe.`),
    btn('Plan generieren', { kind: 'primary', iconName: 'coach', onClick: () => {
      const cm = Number(String(custom.value).replace(',', '.'));
      const mins = Number.isFinite(cm) && cm >= 10 ? cm : minutes;
      const plan = generatePlan(data, coach, { minutes: mins, focus, competitionDate: compDate || null });
      showPreview(plan);
    } }), preview)));

  function showPreview(plan) {
    preview.innerHTML = '';
    preview.append(h('div', { class: 'plan-preview' },
      h('div', { class: 'plan-head' }, h('b', {}, `${plan.minutes} Minuten · ${FOCUS[plan.focus].label}`), plan.compSoon ? badge(`Wettkampf in ${plan.daysToComp} T`, 'warn') : null),
      ...plan.blocks.map((b, i) => blockRow(b, i, data)),
      h('div', { class: 'row gap mt' }, btn('Plan speichern', { kind: 'primary', iconName: 'check', onClick: async () => {
        const rec = await save('trainingPlans', { ...plan, title: `${plan.minutes} min · ${FOCUS[plan.focus].label}`, status: 'open', date: todayStr() });
        if (compDate && compDate !== data.settings.nextCompetition) { const { saveSettings } = await import('../core/repo.js'); await saveSettings({ ...data.settings, nextCompetition: compDate }); }
        toast('Plan gespeichert'); location.hash = `#/plan/${rec.id}`;
      } }))));
  }

  const open = data.plans.filter((p) => p.status !== 'done'), done = data.plans.filter((p) => p.status === 'done');
  body.append(card('Offene Pläne', open.length ? h('div', { class: 'list' }, ...open.map((p) => planRow(p))) : h('p', { class: 'muted' }, 'Keine offenen Pläne.')));
  if (done.length) body.append(card('Abgeschlossene Pläne', h('div', { class: 'list' }, ...done.slice(0, 20).map((p) => planRow(p)))));
}

function blockRow(b, i, data) {
  const ex = data.exercises.find((e) => e.id === b.exerciseId);
  return h('div', { class: 'plan-block' },
    h('div', { class: 'pb-time' }, `${b.minutes}′`),
    h('div', { class: 'pb-main' }, h('div', { class: 'eyebrow' }, b.role), h('a', { href: `#/exercise/${b.exerciseId}`, class: 'pb-title' }, ex?.name || 'Übung gelöscht'), h('div', { class: 'muted small' }, b.reason)));
}
function planRow(p) {
  return h('a', { class: 'list-item', href: `#/plan/${p.id}` },
    h('div', { class: 'li-main' }, h('div', { class: 'li-title' }, p.title), h('div', { class: 'li-sub' }, p.status === 'done' ? `abgeschlossen ${fmtDate(p.completedDate)} · ${p.actualMinutes} min` : `erstellt ${fmtDate(p.date)} · ${p.blocks.length} Blöcke`)),
    p.status === 'done' ? icon('check', 18) : icon('chevron', 18));
}

/* ---------------- Plan-Detail ---------------- */
export async function renderPlan(root, { params }) {
  const data = await loadAll();
  const plan = data.plans.find((p) => p.id === params[0]);
  if (!plan) { root.append(pageHeader('Plan', { back: '#/training/plan' }), card(null, h('p', {}, 'Plan nicht gefunden.'))); return; }
  root.append(pageHeader(plan.title, {
    back: '#/training/plan', sub: plan.status === 'done' ? `Abgeschlossen am ${fmtDate(plan.completedDate)}` : `Erstellt am ${fmtDate(plan.date)}`,
    actions: [btn('', { iconName: 'trash', kind: 'ghost', title: 'Plan löschen', onClick: async () => { if (await confirmDialog('Plan löschen? Bereits erfasste Übungsergebnisse bleiben erhalten.', { danger: true, okLabel: 'Löschen' })) { await remove('trainingPlans', plan.id); location.hash = '#/training/plan'; } } })],
  }));
  // Stoppuhr
  if (plan.status !== 'done') {
    const timeEl = h('div', { class: 'timer-big' }, '00:00');
    let iv = null;
    const tick = () => { if (!plan.startedAt) return; const s = Math.floor((Date.now() - plan.startedAt) / 1000); timeEl.textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; if (!timeEl.isConnected) clearInterval(iv); };
    if (plan.startedAt) { tick(); iv = setInterval(tick, 1000); }
    body(card('Trainingseinheit', h('div', { class: 'row gap center wrap' }, timeEl,
      plan.startedAt ? null : btn('Starten', { kind: 'primary', iconName: 'play', onClick: async () => { await save('trainingPlans', { ...plan, startedAt: Date.now() }); rerender(); } }),
      btn('Abschließen', { iconName: 'check', onClick: () => finish() }))));
  }
  function body(el) { root.append(el); }
  const resultsByBlock = data.results.filter((r) => r.planId === plan.id);
  root.append(card('Ablauf', h('div', {}, ...plan.blocks.map((b, i) => {
    const ex = data.exercises.find((e) => e.id === b.exerciseId);
    const res = resultsByBlock.filter((r) => r.blockIndex === i);
    return h('div', { class: 'plan-block' },
      h('div', { class: 'pb-time' }, `${b.minutes}′`),
      h('div', { class: 'pb-main' },
        h('div', { class: 'eyebrow' }, b.role),
        h('a', { href: `#/exercise/${b.exerciseId}`, class: 'pb-title' }, ex?.name || 'Übung gelöscht'),
        h('div', { class: 'muted small' }, b.reason),
        ex ? h('details', {}, h('summary', {}, 'Regeln'), h('p', { class: 'small' }, ex.rules)) : null,
        res.length ? h('div', { class: 'chips' }, ...res.map((r) => badge(`Ergebnis: ${fmt(r.value, SCORE_TYPES[ex?.scoreType]?.decimals ?? 0)} ${SCORE_TYPES[ex?.scoreType]?.unit || ''}`, 'good'))) : null),
      ex ? btn('Ergebnis', { small: true, iconName: 'plus', onClick: () => exercisesView.resultModal(ex, data, { planId: plan.id, blockIndex: i, durationMin: b.minutes }) }) : null);
  }))));

  async function finish() {
    const est = plan.startedAt ? Math.max(1, Math.round((Date.now() - plan.startedAt) / 60000)) : plan.minutes;
    const minIn = numInput('min', est, { int: true, min: 1, max: 600 });
    const notes = textArea('notes', plan.notes || '', 'Wie lief das Training?');
    modal({
      title: 'Training abschließen',
      content: h('div', {}, field('Tatsächliche Trainingszeit (Minuten)', minIn, 'Wird in der Trainingszeit-Statistik berücksichtigt'), field('Notizen', notes)),
      actions: [{ label: 'Abbrechen' }, { label: 'Abschließen', primary: true, onClick: async () => {
        const m = Number(String(minIn.value).replace(',', '.'));
        if (!Number.isFinite(m) || m < 1) { toast('Bitte gültige Minuten angeben', 'error'); return false; }
        await save('trainingPlans', { ...plan, status: 'done', completedDate: todayStr(), actualMinutes: Math.round(m), notes: notes.value });
        toast('Training abgeschlossen'); location.hash = '#/training/plan';
      } }],
    });
  }
  if (plan.status === 'done') root.append(card('Zusammenfassung', kv([['Trainingszeit', fmtMinutes(plan.actualMinutes)], ['Erfasste Ergebnisse', resultsByBlock.length], ['Notizen', plan.notes || '–']])));
}
