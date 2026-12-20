// Technik- und Setup-Tagebuch mit Vorher/Nachher-Vergleich
import { save, remove } from '../core/repo.js';
import { buildUnits, beforeAfter } from '../core/stats.js';
import { fmt, fmtDate, todayStr, isNum, fmtSigned } from '../core/util.js';
import { h, card, btn, field, numInput, textInput, selectInput, textArea, checkbox, readForm, toast, confirmDialog, modal, iconBtn, badge } from '../ui/ui.js';
import { TECHNIQUE_AREAS } from '../core/models.js';
import { rerender } from '../router.js';

function baText(all, date) {
  const ba = beforeAfter(all, date, 30);
  if (!ba.before.avg3 || !ba.after.avg3) return h('span', { class: 'muted small' }, `Vorher/Nachher (30 T): zu wenige Daten (${ba.before.n} / ${ba.after.n} Einheiten)`);
  const small = ba.before.n < 5 || ba.after.n < 5;
  return h('span', { class: 'small' }, 'Ø 30 T vorher ', h('b', {}, fmt(ba.before.avg3.value, 1)), ' → nachher ', h('b', {}, fmt(ba.after.avg3.value, 1)), ' ',
    h('span', { class: ba.diffAvg >= 0 ? 'pos' : 'neg' }, `(${fmtSigned(ba.diffAvg, 1)})`), h('span', { class: 'muted' }, ` · n = ${ba.before.n}/${ba.after.n}${small ? ' – kleine Stichprobe' : ''}`));
}

export function draw(body, data) {
  const all = buildUnits(data);
  body.append(h('p', { class: 'muted small' }, 'Änderungen erscheinen als Markierungen in den Verlaufsdiagrammen (Analyse → Verlauf) und lassen sich unter Analyse → Vergleich detailliert gegenüberstellen.'));
  body.append(card('Technikänderungen', h('div', {},
    data.technique.length ? h('div', { class: 'list' }, ...data.technique.map((t) => h('div', { class: 'list-item col' },
      h('div', { class: 'row between' }, h('div', {}, h('b', {}, `${t.area}${t.title ? ': ' + t.title : ''}`), h('div', { class: 'muted small' }, fmtDate(t.date))),
        h('div', { class: 'row' }, iconBtn('edit', 'Bearbeiten', () => techModal(t)), iconBtn('trash', 'Löschen', async () => { if (await confirmDialog('Eintrag löschen?', { danger: true, okLabel: 'Löschen' })) { await remove('technique', t.id); rerender(); } }))),
      t.description ? h('p', { class: 'small' }, t.description) : null,
      baText(all, t.date)))) : h('p', { class: 'muted' }, 'Noch keine Technikänderungen dokumentiert.'),
    btn('Änderung dokumentieren', { small: true, iconName: 'plus', onClick: () => techModal(null) }))));

  body.append(card('Dart-Setups', h('div', {},
    data.setups.length ? h('div', { class: 'list' }, ...data.setups.map((s) => h('div', { class: 'list-item col' },
      h('div', { class: 'row between' }, h('div', {}, h('b', {}, s.name || s.barrel || 'Setup'), ' ', s.active ? badge('aktuell', 'good') : null, h('div', { class: 'muted small' }, `seit ${fmtDate(s.date)}`)),
        h('div', { class: 'row' }, iconBtn('edit', 'Bearbeiten', () => setupModal(s, data)), iconBtn('trash', 'Löschen', async () => { if (await confirmDialog('Setup löschen? Verknüpfte Spiele behalten ihre Daten.', { danger: true, okLabel: 'Löschen' })) { await remove('setups', s.id); rerender(); } }))),
      h('div', { class: 'small' }, [s.barrel && `Barrel: ${s.barrel}`, isNum(s.weight) && `${fmt(s.weight, 1)} g`, isNum(s.pointLength) && `Spitze ${fmt(s.pointLength, 0)} mm`, s.shaft && `Shaft: ${s.shaft}`, s.flight && `Flight: ${s.flight}`].filter(Boolean).join(' · ')),
      s.date ? baText(all, s.date) : null))) : h('p', { class: 'muted' }, 'Noch kein Setup erfasst.'),
    btn('Setup hinzufügen', { small: true, iconName: 'plus', onClick: () => setupModal(null, data) }))));
}

function techModal(t) {
  const e = t || { date: todayStr(), area: TECHNIQUE_AREAS[0] };
  const form = h('form', {},
    h('div', { class: 'grid2' }, field('Datum', h('input', { type: 'date', name: 'date', value: e.date })), field('Bereich', selectInput('area', TECHNIQUE_AREAS, e.area))),
    field('Kurztitel', textInput('title', e.title, { placeholder: 'z. B. Griff weiter hinten' })),
    field('Beschreibung', textArea('description', e.description, 'Was wurde verändert und warum?')));
  modal({ title: t ? 'Technikänderung bearbeiten' : 'Technikänderung', content: form, actions: [{ label: 'Abbrechen' }, { label: 'Speichern', primary: true, onClick: async () => {
    const { values } = readForm(form);
    if (!values.date) { toast('Datum fehlt', 'error'); return false; }
    await save('technique', { ...(t || {}), ...values }); toast('Gespeichert'); rerender();
  } }] });
}

function setupModal(s, data) {
  const e = s || { date: todayStr(), active: true };
  const form = h('form', {},
    field('Bezeichnung', textInput('name', e.name, { placeholder: 'z. B. Wettkampf-Setup 2026' })),
    h('div', { class: 'grid2' },
      field('Barrel', textInput('barrel', e.barrel)), field('Gewicht (g)', numInput('weight', e.weight, { min: 10, max: 50 })),
      field('Spitzenlänge (mm)', numInput('pointLength', e.pointLength, { min: 15, max: 50 })), field('Shaft', textInput('shaft', e.shaft)),
      field('Flight', textInput('flight', e.flight)), field('Datum des Wechsels', h('input', { type: 'date', name: 'date', value: e.date }))),
    checkbox('active', e.active, 'Aktuelles Setup (für neue Spiele)'),
    field('Notizen', textArea('notes', e.notes)));
  modal({ title: s ? 'Setup bearbeiten' : 'Neues Setup', content: form, actions: [{ label: 'Abbrechen' }, { label: 'Speichern', primary: true, onClick: async () => {
    const { values, errors } = readForm(form);
    if (errors.length) { toast(errors.join(' · '), 'error'); return false; }
    if (!values.name && !values.barrel) { toast('Bezeichnung oder Barrel angeben', 'error'); return false; }
    if (values.active) for (const o of data.setups.filter((x) => x.active && x.id !== s?.id)) await save('setups', { ...o, active: false });
    await save('setups', { ...(s || {}), ...values }); toast('Setup gespeichert'); rerender();
  } }] });
}
