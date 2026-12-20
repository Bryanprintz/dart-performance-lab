// UI-Bausteine: Elemente, Icons, Dialoge, Formulare, Kacheln
import { fmt, fmtSigned, isNum, esc, todayStr } from '../core/util.js';
import { PERIODS } from '../core/stats.js';
import { sparkline } from './charts.js';

export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k === 'html') el.innerHTML = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'value' && 'value' in el) el.value = v;
    else if (k === 'checked') el.checked = !!v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

const ICONS = {
  home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  dashboard: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
  chart: '<path d="M4 19V5M4 19h16"/><path d="M7 15l4-5 3 3 5-7"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14.9-3.5M4 4v4h4"/><path d="M4 13a8 8 0 0 0 14.9 3.5M20 20v-4h-4"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
  download: '<path d="M12 4v12M7 11l5 5 5-5"/><path d="M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
  check: '<path d="M5 12l5 5L20 7"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  chevron: '<path d="M9 5l7 7-7 7"/>',
  play: '<path d="M7 4l13 8-13 8z"/>',
  pause: '<path d="M7 4h4v16H7zM13 4h4v16h-4z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  brain: '<path d="M9 4a3 3 0 0 0-3 3 3 3 0 0 0-2 5 3 3 0 0 0 2 5 3 3 0 0 0 3 3h0V4z"/><path d="M15 4a3 3 0 0 1 3 3 3 3 0 0 1 2 5 3 3 0 0 1-2 5 3 3 0 0 1-3 3V4z"/>',
  wind: '<path d="M3 8h11a3 3 0 1 0-3-3M3 12h16a3 3 0 1 1-3 3M3 16h7"/>',
  wrench: '<path d="M14 6a4 4 0 0 0 5 5l-9 9-4-4 9-9z"/>',
  flag: '<path d="M5 21V4h11l-2 4 2 4H5"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H4v2a3 3 0 0 0 4 3M16 6h4v2a3 3 0 0 1-4 3M10 15h4v3h-4zM8 21h8"/>',
  filter: '<path d="M4 5h16l-6 8v6l-4-2v-4z"/>',
  print: '<path d="M7 9V3h10v6M7 17H4v-7h16v7h-3"/><rect x="7" y="14" width="10" height="7"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
  alert: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v.5"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
  coach: '<path d="M12 3l2.5 5 5.5.8-4 3.9.9 5.5L12 15.6 7.1 18.2 8 12.7 4 8.8 9.5 8z"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  database: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
  compare: '<path d="M8 3v18M16 3v18M3 8h5M16 16h5"/>',
  dart: '<path d="M3 21l8-8M14 4l6 6-4 1-3 3-3-3 3-3z"/>',
};
export function icon(name, size = 20) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', size); s.setAttribute('height', size);
  s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', '1.8');
  s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round');
  s.classList.add('icon');
  s.innerHTML = ICONS[name] || ICONS.info;
  return s;
}
export const iconHTML = (name, size = 20) => icon(name, size).outerHTML;

/* ---------- Seitenkopf ---------- */
export function pageHeader(title, { back = null, actions = [], sub = null } = {}) {
  return h('header', { class: 'page-head' },
    back ? h('button', { class: 'icon-btn', 'aria-label': 'Zurück', onclick: () => (typeof back === 'function' ? back() : (location.hash = back)) }, icon('back')) : null,
    h('div', { class: 'page-title' }, h('h1', {}, title), sub ? h('div', { class: 'page-sub' }, sub) : null),
    h('div', { class: 'page-actions' }, ...actions));
}

export function btn(label, { onClick, kind = '', iconName = null, type = 'button', small = false, disabled = false, title = null } = {}) {
  return h('button', { type, class: `btn ${kind} ${small ? 'sm' : ''}`, onclick: onClick, disabled, title }, iconName ? icon(iconName, small ? 16 : 18) : null, label ? h('span', {}, label) : null);
}
export function iconBtn(name, label, onClick, kind = '') {
  return h('button', { type: 'button', class: `icon-btn ${kind}`, 'aria-label': label, title: label, onclick: onClick }, icon(name));
}

/* ---------- Toast & Dialoge ---------- */
export function toast(msg, type = 'ok') {
  const root = document.getElementById('toasts');
  const t = h('div', { class: `toast ${type}` }, msg);
  root.appendChild(t);
  requestAnimationFrame(() => t.classList.add('show'));
  setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, type === 'error' ? 5000 : 2600);
}

export function modal({ title, content, actions = [], wide = false, onClose = null }) {
  const overlay = h('div', { class: 'modal-overlay' });
  const close = () => { overlay.classList.remove('show'); setTimeout(() => overlay.remove(), 200); onClose?.(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  const footer = actions.length ? h('div', { class: 'modal-actions' }, ...actions.map((a) => btn(a.label, {
    kind: a.primary ? 'primary' : a.danger ? 'danger' : 'ghost',
    onClick: async () => { const r = await a.onClick?.(); if (r !== false) close(); },
  }))) : null;
  const box = h('div', { class: `modal ${wide ? 'wide' : ''}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    h('div', { class: 'modal-head' }, h('h2', {}, title), iconBtn('x', 'Schließen', close)),
    h('div', { class: 'modal-body' }, content),
    footer);
  overlay.appendChild(box);
  overlay.addEventListener('pointerdown', (e) => { if (e.target === overlay) close(); });
  document.addEventListener('keydown', onKey);
  document.body.appendChild(overlay);
  requestAnimationFrame(() => overlay.classList.add('show'));
  return { close, box };
}

export function confirmDialog(message, { title = 'Bestätigen', okLabel = 'OK', danger = false } = {}) {
  return new Promise((resolve) => {
    let done = false;
    modal({
      title, content: h('p', {}, message),
      actions: [
        { label: 'Abbrechen', onClick: () => { done = true; resolve(false); } },
        { label: okLabel, primary: !danger, danger, onClick: () => { done = true; resolve(true); } },
      ],
      onClose: () => { if (!done) resolve(false); },
    });
  });
}

/* ---------- Formulare ---------- */
export function field(label, input, hint = null, cls = '') {
  return h('label', { class: `field ${cls}` }, h('span', { class: 'field-label' }, label), input, hint ? h('span', { class: 'field-hint' }, hint) : null);
}
export function numInput(name, value, { step = 'any', min = null, max = null, placeholder = '', int = false } = {}) {
  return h('input', {
    name, type: 'text', inputmode: int ? 'numeric' : 'decimal', 'data-type': int ? 'int' : 'number',
    value: isNum(value) ? String(value).replace('.', ',') : '', placeholder, autocomplete: 'off',
    'data-min': min, 'data-max': max, step,
  });
}
export function textInput(name, value, { placeholder = '', type = 'text', list = null, required = false } = {}) {
  return h('input', { name, type, value: value ?? '', placeholder, list, required, autocomplete: 'off' });
}
export function selectInput(name, options, value, { allowEmpty = false, emptyLabel = '–' } = {}) {
  const s = h('select', { name });
  if (allowEmpty) s.appendChild(h('option', { value: '' }, emptyLabel));
  for (const o of options) {
    const opt = typeof o === 'object' ? o : { value: o, label: String(o) };
    s.appendChild(h('option', { value: opt.value }, opt.label));
  }
  s.value = value ?? '';
  return s;
}
export function textArea(name, value, placeholder = '') {
  return h('textarea', { name, placeholder, rows: 3 }, value || '');
}
export function checkbox(name, checked, label) {
  return h('label', { class: 'check' }, h('input', { type: 'checkbox', name, checked }), h('span', {}, label));
}

/** Liest Formularwerte. Leere Zahlenfelder → null (nicht 0). Fehler werden gesammelt. */
export function readForm(form) {
  const out = {}, errors = [];
  for (const el of form.querySelectorAll('input[name], select[name], textarea[name]')) {
    const n = el.name;
    if (el.type === 'checkbox') { out[n] = el.checked; continue; }
    if (el.type === 'radio') { if (el.checked) out[n] = el.value; continue; }
    const t = el.dataset.type;
    if (t === 'number' || t === 'int') {
      const raw = el.value.trim().replace(/\s/g, '').replace(',', '.');
      if (raw === '') { out[n] = null; el.classList.remove('invalid'); continue; }
      const v = Number(raw);
      const label = el.closest('.field')?.querySelector('.field-label')?.textContent || n;
      if (!Number.isFinite(v) || (t === 'int' && !Number.isInteger(v))) { errors.push(`${label}: ungültige Zahl`); el.classList.add('invalid'); continue; }
      if (el.dataset.min !== undefined && el.dataset.min !== '' && v < +el.dataset.min) { errors.push(`${label}: mindestens ${el.dataset.min}`); el.classList.add('invalid'); continue; }
      if (el.dataset.max !== undefined && el.dataset.max !== '' && v > +el.dataset.max) { errors.push(`${label}: höchstens ${el.dataset.max}`); el.classList.add('invalid'); continue; }
      el.classList.remove('invalid');
      out[n] = v;
    } else out[n] = el.value.trim();
  }
  return { values: out, errors };
}

/* ---------- Auswahl-Elemente ---------- */
export function segmented(options, value, onChange, cls = '') {
  const wrap = h('div', { class: `segmented ${cls}`, role: 'tablist' });
  for (const o of options) {
    const b = h('button', { type: 'button', role: 'tab', class: o.value === value ? 'active' : '', 'aria-selected': o.value === value ? 'true' : 'false' }, o.label);
    b.addEventListener('click', () => {
      wrap.querySelectorAll('button').forEach((x) => { x.classList.remove('active'); x.setAttribute('aria-selected', 'false'); });
      b.classList.add('active'); b.setAttribute('aria-selected', 'true');
      onChange(o.value);
    });
    wrap.appendChild(b);
  }
  return wrap;
}
export function chips(options, selected, onChange, { multi = false } = {}) {
  const set = new Set(multi ? selected : [selected]);
  const wrap = h('div', { class: 'chips' });
  for (const o of options) {
    const c = h('button', { type: 'button', class: `chip ${set.has(o.value) ? 'active' : ''}` }, o.label);
    c.addEventListener('click', () => {
      if (multi) { set.has(o.value) ? set.delete(o.value) : set.add(o.value); c.classList.toggle('active'); onChange([...set]); }
      else { wrap.querySelectorAll('.chip').forEach((x) => x.classList.remove('active')); c.classList.add('active'); onChange(o.value); }
    });
    wrap.appendChild(c);
  }
  return wrap;
}

/** Zeitraumfilter mit Benutzerdefiniert-Option */
export function periodPicker(period, onChange) {
  const wrap = h('div', { class: 'period' });
  const custom = h('div', { class: 'period-custom', style: { display: period.preset === 'custom' ? 'flex' : 'none' } },
    h('input', { type: 'date', value: period.from || todayStr(), max: todayStr(), onchange: (e) => { period.from = e.target.value; onChange({ ...period }); } }),
    h('span', {}, 'bis'),
    h('input', { type: 'date', value: period.to || todayStr(), onchange: (e) => { period.to = e.target.value; onChange({ ...period }); } }));
  wrap.appendChild(chips(PERIODS.map((p) => ({ value: p.id, label: p.label })), period.preset, (v) => {
    period.preset = v;
    custom.style.display = v === 'custom' ? 'flex' : 'none';
    if (v === 'custom') { period.from = period.from || todayStr(); period.to = period.to || todayStr(); }
    onChange({ ...period });
  }));
  wrap.appendChild(custom);
  return wrap;
}

/* ---------- Kacheln & Karten ---------- */
export function approxMark(method) {
  if (!method || method === 'weighted') return null;
  const t = method === 'approx' ? 'Aus aggregierten Tageswerten genähert (keine Rohdaten verfügbar)'
    : method === 'mixed' ? 'Teilweise ungewichtet, da nicht für alle Einheiten die Dartanzahl vorliegt'
      : 'Ungewichteter Mittelwert (keine Gewichtung möglich)';
  return h('span', { class: 'approx', title: t }, '≈');
}

/**
 * KPI-Kachel. delta: Differenz zum Vorzeitraum; better: 'up' | 'down' (Richtung = besser)
 */
export function statTile({ label, value, decimals = 1, unit = '', delta = null, better = 'up', best = null, bestLabel = 'Bestwert', spark = null, method = null, n = null, onClick = null, empty = 'keine Daten' }) {
  const has = isNum(value);
  const good = isNum(delta) && delta !== 0 ? ((delta > 0) === (better === 'up')) : null;
  return h('div', { class: `tile ${onClick ? 'clickable' : ''}`, onclick: onClick, role: onClick ? 'button' : null, tabindex: onClick ? 0 : null },
    h('div', { class: 'tile-label' }, label),
    h('div', { class: 'tile-value' }, has ? h('span', {}, fmt(value, decimals)) : h('span', { class: 'muted small' }, empty), has && unit ? h('span', { class: 'tile-unit' }, unit) : null, has ? approxMark(method) : null),
    h('div', { class: 'tile-foot' },
      isNum(delta) ? h('span', { class: `delta ${good === true ? 'good' : good === false ? 'bad' : ''}` }, fmtSigned(delta, decimals, unit === '%' ? ' Pkt.' : '')) : null,
      isNum(best) ? h('span', { class: 'tile-best', title: bestLabel }, `★ ${fmt(best, decimals)}${unit === '%' ? '%' : ''}`) : null,
      n != null ? h('span', { class: 'tile-n', title: 'Stichprobengröße' }, `n=${n}`) : null),
    spark && spark.length >= 2 ? h('div', { class: 'tile-spark', html: sparkline(spark, { color: good === false ? '#ef4444' : '#10b981' }) }) : null);
}

export function card(title, body, { action = null, cls = '' } = {}) {
  return h('section', { class: `card ${cls}` },
    title ? h('div', { class: 'card-head' }, h('h3', {}, title), action) : null,
    body);
}

export function emptyState(iconName, title, text, actions = []) {
  return h('div', { class: 'empty' }, icon(iconName, 36), h('h3', {}, title), text ? h('p', {}, text) : null, actions.length ? h('div', { class: 'row gap center' }, ...actions) : null);
}

export function sampleNote(n, min, what = 'Einheiten') {
  if (n >= min) return null;
  return h('div', { class: 'note warn' }, icon('info', 16), h('span', {}, `Nur ${n} ${what} – für eine belastbare Aussage werden mindestens ${min} benötigt.`));
}

export function badge(text, cls = '') { return h('span', { class: `badge ${cls}` }, text); }

export function tabs(items, active, onChange) {
  return segmented(items, active, onChange, 'tabs-bar');
}

export function kv(rows) {
  return h('dl', { class: 'kv' }, ...rows.filter(Boolean).flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v ?? '–')]));
}

export function htmlTable(headers, rows, { cls = '' } = {}) {
  return h('div', { class: 'table-wrap' }, h('table', { class: `table ${cls}` },
    h('thead', {}, h('tr', {}, ...headers.map((x) => h('th', {}, x)))),
    h('tbody', {}, ...rows.map((r) => h('tr', {}, ...r.map((c) => h('td', {}, c ?? '–')))))));
}

export const escHTML = esc;
