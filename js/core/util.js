// Allgemeine Hilfsfunktionen: Datum, Mathematik, Formatierung
export const uid = () =>
  (globalThis.crypto && crypto.randomUUID)
    ? crypto.randomUUID()
    : 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);

export const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/* ---------- Datum (immer lokale Kalendertage als 'YYYY-MM-DD') ---------- */
export function toDateStr(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const da = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${da}`;
}
export const todayStr = () => toDateStr(new Date());
export function parseDateStr(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}
export function dayNum(s) {
  const [y, m, d] = s.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86400000);
}
export function fromDayNum(n) {
  const d = new Date(n * 86400000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}
export const addDays = (s, n) => fromDayNum(dayNum(s) + n);
export const dayDiff = (a, b) => dayNum(b) - dayNum(a);
export function isValidDate(y, m, d) {
  if (y < 1990 || y > 2200 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}
export function weekStart(s) {
  const n = dayNum(s);
  const dow = (new Date(n * 86400000).getUTCDay() + 6) % 7; // Mo=0
  return fromDayNum(n - dow);
}
export function isoWeek(s) {
  const [y, m, d] = s.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  const dayN = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayN);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const wk = Math.ceil(((date - yearStart) / 86400000 + 1) / 7);
  return { year: date.getUTCFullYear(), week: wk };
}
const MONTHS = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
const MONTHS_LONG = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
export const monthLabel = (ym, long = false) => {
  const [y, m] = ym.split('-').map(Number);
  return (long ? MONTHS_LONG : MONTHS)[m - 1] + ' ' + (long ? y : String(y).slice(2));
};
export function fmtDate(s, withYear = true) {
  if (!s) return '–';
  const [y, m, d] = s.split('-');
  return withYear ? `${d}.${m}.${y}` : `${d}.${m}.`;
}
export function fmtDateTime(ts) {
  if (!ts) return '–';
  const d = new Date(ts);
  return `${fmtDate(toDateStr(d))} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
const WEEKDAYS = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
export const weekday = (s) => WEEKDAYS[new Date(dayNum(s) * 86400000).getUTCDay()];

/* ---------- Mathematik ---------- */
export const sum = (a) => a.reduce((s, v) => s + v, 0);
export const mean = (a) => (a.length ? sum(a) / a.length : null);
export function sd(a) {
  if (a.length < 2) return null;
  const m = mean(a);
  return Math.sqrt(sum(a.map((v) => (v - m) ** 2)) / (a.length - 1));
}
export function median(a) {
  if (!a.length) return null;
  const s = [...a].sort((x, y) => x - y);
  const h = Math.floor(s.length / 2);
  return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
}
/** Gewichtetes Perzentil (p in 0..1) */
export function wPercentile(values, weights, p) {
  const pairs = values.map((v, i) => [v, weights ? weights[i] : 1]).filter(([v, w]) => isNum(v) && w > 0);
  if (!pairs.length) return null;
  pairs.sort((a, b) => a[0] - b[0]);
  const total = sum(pairs.map((x) => x[1]));
  let acc = 0;
  for (let i = 0; i < pairs.length; i++) {
    const [v, w] = pairs[i];
    const mid = (acc + w / 2) / total;
    if (mid >= p) {
      if (i === 0) return v;
      const [pv, pw] = pairs[i - 1];
      const pmid = (acc - pw / 2) / total;
      const t = (p - pmid) / (mid - pmid);
      return pv + (v - pv) * clamp(t, 0, 1);
    }
    acc += w;
  }
  return pairs[pairs.length - 1][0];
}
export function pearson(xs, ys) {
  const n = xs.length;
  if (n < 3) return null;
  const mx = mean(xs), my = mean(ys);
  let a = 0, bx = 0, by = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx, dy = ys[i] - my;
    a += dx * dy; bx += dx * dx; by += dy * dy;
  }
  if (bx === 0 || by === 0) return null;
  return a / Math.sqrt(bx * by);
}
export function linreg(xs, ys) {
  const n = xs.length;
  if (n < 2) return null;
  const mx = mean(xs), my = mean(ys);
  let a = 0, b = 0;
  for (let i = 0; i < n; i++) { a += (xs[i] - mx) * (ys[i] - my); b += (xs[i] - mx) ** 2; }
  if (b === 0) return null;
  const slope = a / b;
  return { slope, intercept: my - slope * mx };
}

/* ---------- Formatierung ---------- */
export function fmt(v, d = 1) {
  if (!isNum(v)) return '–';
  return v.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
}
export const fmtInt = (v) => (isNum(v) ? Math.round(v).toLocaleString('de-DE') : '–');
export function fmtSigned(v, d = 1, unit = '') {
  if (!isNum(v)) return '–';
  const s = v > 0 ? '+' : v < 0 ? '−' : '±';
  return s + fmt(Math.abs(v), d) + unit;
}
export function fmtMinutes(min) {
  if (!isNum(min)) return '–';
  const h = Math.floor(min / 60), m = Math.round(min % 60);
  return h ? `${h} h ${m} min` : `${m} min`;
}
export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
/** FNV-1a Hash für Duplikaterkennung von Dateien */
export function hashStr(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, '0');
}
export function download(filename, content, mime = 'text/plain') {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mime });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
export function readFileText(file) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = () => rej(r.error);
    r.readAsText(file, 'utf-8');
  });
}
export const debounce = (fn, ms = 150) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
