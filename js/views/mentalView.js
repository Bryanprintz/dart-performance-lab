// Mentaltraining: Spieltagebuch, Routinen, Atemtimer, mentale Ziele
import { save, remove, saveSettings } from '../core/repo.js';
import { unitFromGame } from '../core/stats.js';
import { fmt, fmtDate, todayStr, isNum } from '../core/util.js';
import { h, card, btn, field, numInput, textInput, selectInput, textArea, toast, confirmDialog, modal, iconBtn, badge, icon, emptyState } from '../ui/ui.js';
import { MENTAL_PRE, MENTAL_POST, MENTAL_SYMPTOMS, categoryOf } from '../core/models.js';
import { rerender } from '../router.js';
import * as goalsView from './goalsView.js';

export function draw(body, data, query = {}) {
  body.append(h('div', { class: 'row gap wrap' },
    btn('Check-in vor dem Spiel', { kind: 'primary', iconName: 'brain', onClick: () => entryEditor(data, null, { focus: 'pre' }) }),
    btn('Nachbetrachtung', { iconName: 'edit', onClick: () => entryEditor(data, null, { focus: 'post' }) }),
    btn('Auswertung', { kind: 'ghost', iconName: 'chart', onClick: () => { import('../state.js').then(({ setState }) => { setState({ analysisTab: 'mental' }); location.hash = '#/analysis'; }); } })));

  if (query.entry) { const e = data.mental.find((m) => m.id === query.entry); if (e) setTimeout(() => entryEditor(data, e), 0); }
  else if (query.game) setTimeout(() => entryEditor(data, null, { gameId: query.game, focus: 'post' }), 0);

  // Einträge
  body.append(card('Spieltagebuch', data.mental.length ? h('div', { class: 'list' }, ...data.mental.slice(0, 50).map((m) => {
    const g = data.games.find((x) => x.id === m.gameId);
    const u = g ? unitFromGame(g, data.settings) : null;
    return h('div', { class: 'list-item', onclick: () => entryEditor(data, m) },
      h('div', { class: 'li-date' }, h('b', {}, fmtDate(m.date, false)), h('span', {}, m.time || '')),
      h('div', { class: 'li-main' },
        h('div', { class: 'li-title' }, g ? (g.opponent ? `vs. ${g.opponent}` : categoryOf(data.settings, g.category)?.label) : 'Ohne Spielverknüpfung'),
        h('div', { class: 'li-sub' }, [m.pre ? 'Check-in' : null, m.post ? 'Nachbetrachtung' : null, isNum(m.pre?.confidence) ? `Selbstvertrauen ${m.pre.confidence}` : null, isNum(m.pre?.nervousness) ? `Nervosität ${m.pre.nervousness}` : null].filter(Boolean).join(' · '))),
      h('div', { class: 'li-value' }, h('b', {}, u ? fmt(u.avg3, 1) : '–'), h('span', {}, 'Avg')));
  })) : h('p', { class: 'muted' }, 'Noch keine Einträge. Ein kurzer Check-in vor dem Spiel dauert unter einer Minute.')));

  // Routinen
  body.append(routineCard(data, 'preMatch', 'Pre-Match-Routine', 'z. B. 10 Minuten einwerfen, Doppel 16 & 20 anspielen …'));
  body.append(routineCard(data, 'preShot', 'Pre-Shot-Routine', 'z. B. Stand einnehmen, ausatmen, Ziel fixieren, werfen, halten'));

  // Atemtimer
  body.append(breathingCard(data));

  // Mentale Ziele
  const goalsBox = h('div');
  goalsView.draw(goalsBox, data, { category: 'mental' });
  body.append(card('Mentale Trainingsziele', goalsBox));
}

function ratingRow(name, label, value) {
  const row = h('div', { class: 'rating', 'data-name': name });
  row.dataset.value = isNum(value) ? value : '';
  const btns = h('div', { class: 'rating-btns' });
  for (let i = 1; i <= 10; i++) {
    const b = h('button', { type: 'button', class: +row.dataset.value === i ? 'on' : '' }, String(i));
    b.addEventListener('click', () => {
      const cur = row.dataset.value === String(i);
      row.dataset.value = cur ? '' : String(i);
      btns.querySelectorAll('button').forEach((x, j) => x.classList.toggle('on', !cur && j + 1 === i));
    });
    btns.append(b);
  }
  row.append(h('div', { class: 'rating-label' }, label, h('span', { class: 'muted small' }, ' (antippen, erneut = leer)')), btns);
  return row;
}
const readRatings = (box) => Object.fromEntries([...box.querySelectorAll('.rating')].map((r) => [r.dataset.name, r.dataset.value === '' ? null : Number(r.dataset.value)]));

export function entryEditor(data, entry, { focus = 'pre', gameId = null } = {}) {
  const e = entry ? structuredClone(entry) : { date: todayStr(), time: new Date().toTimeString().slice(0, 5), gameId, pre: null, post: null };
  const games = [...data.games].slice(0, 200);
  const gameSel = selectInput('gameId', games.map((g) => ({ value: g.id, label: `${fmtDate(g.date)} · ${g.opponent ? 'vs. ' + g.opponent : categoryOf(data.settings, g.category)?.label || 'Spiel'}` })), e.gameId || '', { allowEmpty: true, emptyLabel: 'noch nicht verknüpft' });
  const dateIn = h('input', { type: 'date', value: e.date }), timeIn = h('input', { type: 'time', value: e.time || '' });
  const pre = e.pre || {}, post = e.post || {};
  const preBox = h('div', { class: 'mental-box' }, ...MENTAL_PRE.map((v) => ratingRow(v.key, v.label, pre[v.key])));
  const sym = new Set(Object.entries(pre.symptoms || {}).filter(([, v]) => v).map(([k]) => k));
  const symBox = h('div', { class: 'chips' }, ...MENTAL_SYMPTOMS.map((s) => {
    const c = h('button', { type: 'button', class: `chip ${sym.has(s.key) ? 'active' : ''}` }, s.label);
    c.addEventListener('click', () => { sym.has(s.key) ? sym.delete(s.key) : sym.add(s.key); c.classList.toggle('active'); });
    return c;
  }));
  const otherIn = textInput('other', pre.other, { placeholder: 'Sonstige Beobachtungen' });
  const postBox = h('div', { class: 'mental-box' }, ...MENTAL_POST.map((v) => ratingRow(v.key, v.label, post[v.key])));
  const breathSel = selectInput('breathing', [{ value: '', label: 'keine Angabe' }, { value: 'yes', label: 'Ja' }, { value: 'no', label: 'Nein' }], post.breathing === true ? 'yes' : post.breathing === false ? 'no' : '');
  const goodIn = textArea('good', post.good, 'Was lief gut?'), badIn = textArea('bad', post.bad, 'Was lief schlecht?'), notesIn = textArea('notes', post.notes, 'Persönliche Notizen');
  const preSec = h('details', { open: focus === 'pre' || !!e.pre }, h('summary', {}, 'Check-in vor dem Spiel'), preBox, h('div', { class: 'field-label mt' }, 'Beobachtungen'), symBox, otherIn);
  const postSec = h('details', { open: focus === 'post' || !!e.post }, h('summary', {}, 'Nach dem Spiel'), postBox, field('Atemtechnik angewendet', breathSel), goodIn, badIn, notesIn);
  const content = h('div', {}, h('div', { class: 'grid3' }, field('Datum', dateIn), field('Uhrzeit', timeIn), field('Spiel', gameSel)), preSec, postSec);
  const actions = [{ label: 'Abbrechen' }];
  if (entry) actions.push({ label: 'Löschen', danger: true, onClick: async () => { if (!(await confirmDialog('Eintrag löschen?', { danger: true, okLabel: 'Löschen' }))) return false; await remove('mental', entry.id); toast('Eintrag gelöscht'); rerender(); } });
  actions.push({ label: 'Speichern', primary: true, onClick: async () => {
    const pr = readRatings(preBox), po = readRatings(postBox);
    const preObj = { ...pr, symptoms: Object.fromEntries(MENTAL_SYMPTOMS.map((s) => [s.key, sym.has(s.key)])), other: otherIn.value.trim() };
    const postObj = { ...po, breathing: breathSel.value === 'yes' ? true : breathSel.value === 'no' ? false : null, good: goodIn.value.trim(), bad: badIn.value.trim(), notes: notesIn.value.trim() };
    const hasPre = Object.values(pr).some(isNum) || sym.size || preObj.other;
    const hasPost = Object.values(po).some(isNum) || postObj.breathing != null || postObj.good || postObj.bad || postObj.notes;
    if (!hasPre && !hasPost) { toast('Bitte mindestens eine Angabe machen.', 'error'); return false; }
    await save('mental', { ...e, date: dateIn.value || todayStr(), time: timeIn.value, gameId: gameSel.value || null, pre: hasPre ? preObj : null, post: hasPost ? postObj : null });
    toast('Eintrag gespeichert');
    if (location.hash.includes('?')) location.hash = '#/training/mental'; else rerender();
  } });
  modal({ title: entry ? 'Mentaler Eintrag' : focus === 'pre' ? 'Check-in vor dem Spiel' : 'Nachbetrachtung', content, actions, wide: true });
}

function routineCard(data, key, title, placeholder) {
  const steps = [...(data.settings.routines?.[key] || [])];
  const wrap = h('div');
  let mode = 'view';
  const persist = async () => { await saveSettings({ ...data.settings, routines: { ...data.settings.routines, [key]: steps } }); data.settings.routines = { ...data.settings.routines, [key]: [...steps] }; };
  const drawR = () => {
    wrap.innerHTML = '';
    if (mode === 'edit') {
      steps.forEach((s, i) => wrap.append(h('div', { class: 'routine-edit' },
        h('input', { type: 'text', value: s, oninput: (e) => { steps[i] = e.target.value; } }),
        iconBtn('back', 'Nach oben', () => { if (i > 0) { [steps[i - 1], steps[i]] = [steps[i], steps[i - 1]]; drawR(); } }),
        iconBtn('trash', 'Entfernen', () => { steps.splice(i, 1); drawR(); }))));
      const add = h('input', { type: 'text', placeholder });
      wrap.append(h('div', { class: 'routine-edit' }, add, btn('Hinzufügen', { small: true, onClick: () => { if (add.value.trim()) { steps.push(add.value.trim()); drawR(); } } })),
        btn('Fertig', { small: true, kind: 'primary', onClick: async () => { for (let i = steps.length - 1; i >= 0; i--) if (!steps[i].trim()) steps.splice(i, 1); await persist(); mode = 'view'; toast('Routine gespeichert'); drawR(); } }));
    } else if (!steps.length) {
      wrap.append(h('p', { class: 'muted' }, 'Noch keine Schritte festgelegt.'), btn('Routine festlegen', { small: true, iconName: 'edit', onClick: () => { mode = 'edit'; drawR(); } }));
    } else {
      wrap.append(h('ol', { class: 'routine' }, ...steps.map((s) => { const li = h('li', {}, s); li.addEventListener('click', () => li.classList.toggle('done')); return li; })),
        h('div', { class: 'row gap' }, h('span', { class: 'muted small' }, 'Antippen zum Abhaken'), btn('Bearbeiten', { small: true, kind: 'ghost', iconName: 'edit', onClick: () => { mode = 'edit'; drawR(); } })));
    }
  };
  drawR();
  return card(title, wrap);
}

function breathingCard(data) {
  const cfg = { ...data.settings.breathing };
  const inputs = {
    inhale: numInput('inhale', cfg.inhale, { int: true, min: 1, max: 20 }), hold1: numInput('hold1', cfg.hold1, { int: true, min: 0, max: 20 }),
    exhale: numInput('exhale', cfg.exhale, { int: true, min: 1, max: 20 }), hold2: numInput('hold2', cfg.hold2, { int: true, min: 0, max: 20 }),
    cycles: numInput('cycles', cfg.cycles, { int: true, min: 1, max: 50 }),
  };
  const circle = h('div', { class: 'breath-circle' }, h('div', { class: 'breath-phase' }, 'Bereit'), h('div', { class: 'breath-count' }, ''));
  let timer = null, running = false;
  const startBtn = btn('Start', { kind: 'primary', iconName: 'play', onClick: () => (running ? stop() : start()) });
  const read = () => {
    const v = {};
    for (const [k, el] of Object.entries(inputs)) { const n = parseInt(el.value, 10); v[k] = Number.isFinite(n) ? n : cfg[k]; }
    return v;
  };
  async function start() {
    const v = read();
    if (JSON.stringify(v) !== JSON.stringify(data.settings.breathing)) { await saveSettings({ ...data.settings, breathing: v }); data.settings.breathing = v; }
    const phases = [['Einatmen', v.inhale, 1.0], ['Halten', v.hold1, 1.0], ['Ausatmen', v.exhale, 0.6], ['Halten', v.hold2, 0.6]].filter((p) => p[1] > 0);
    let cycle = 0, pi = 0, left = phases[0][1];
    running = true; startBtn.querySelector('span').textContent = 'Stopp';
    const apply = () => {
      const [name, dur, scale] = phases[pi];
      circle.querySelector('.breath-phase').textContent = name;
      circle.querySelector('.breath-count').textContent = `${left} · Zyklus ${cycle + 1}/${v.cycles}`;
      circle.style.transitionDuration = `${dur}s`;
      circle.style.transform = `scale(${scale})`;
    };
    circle.style.transform = 'scale(0.6)';
    requestAnimationFrame(apply);
    timer = setInterval(() => {
      if (!circle.isConnected) { stop(); return; }
      left--;
      if (left <= 0) {
        pi++;
        if (pi >= phases.length) { pi = 0; cycle++; if (cycle >= v.cycles) { stop(true); return; } }
        left = phases[pi][1];
        apply();
      } else circle.querySelector('.breath-count').textContent = `${left} · Zyklus ${cycle + 1}/${v.cycles}`;
    }, 1000);
  }
  function stop(finished = false) {
    clearInterval(timer); running = false;
    startBtn.querySelector('span').textContent = 'Start';
    circle.style.transitionDuration = '1s'; circle.style.transform = 'scale(0.6)';
    circle.querySelector('.breath-phase').textContent = finished ? 'Geschafft' : 'Bereit';
    circle.querySelector('.breath-count').textContent = '';
    if (finished) navigator.vibrate?.(200);
  }
  return card('Atemübung', h('div', {},
    h('div', { class: 'breath-stage' }, circle),
    h('div', { class: 'grid5' }, field('Ein (s)', inputs.inhale), field('Halten', inputs.hold1), field('Aus (s)', inputs.exhale), field('Halten', inputs.hold2), field('Zyklen', inputs.cycles)),
    h('div', { class: 'row center' }, startBtn)));
}
