// Screenshot-Erkennung: Texterkennung (Tesseract.js, läuft komplett im Browser) und
// Auslesen von Dart-Statistiken aus dem erkannten Text.
// Das Bild verlässt das Gerät nicht – nur Programm und Sprachdatei werden einmalig geladen.

const TESSERACT_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
const LANG_PATH = 'https://tessdata.projectnaptha.com/4.0.0_fast';

let libPromise = null;
function loadLib() {
  if (globalThis.Tesseract) return Promise.resolve(globalThis.Tesseract);
  if (!libPromise) {
    libPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = TESSERACT_URL;
      s.async = true;
      s.onload = () => resolve(globalThis.Tesseract);
      s.onerror = () => { libPromise = null; reject(new Error('Texterkennung konnte nicht geladen werden. Beim ersten Mal ist eine Internetverbindung nötig.')); };
      document.head.append(s);
    });
  }
  return libPromise;
}

/** Bild für die Texterkennung aufbereiten: Graustufen, dunkle Designs invertieren, kleine Bilder vergrößern. */
export async function prepareImage(blob) {
  const bmp = await createImageBitmap(blob);
  const scale = bmp.width < 1000 ? 2 : 1;
  const c = document.createElement('canvas');
  c.width = bmp.width * scale; c.height = bmp.height * scale;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  const img = ctx.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  let total = 0;
  for (let i = 0; i < d.length; i += 4) { const g = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; d[i] = d[i + 1] = d[i + 2] = g; total += g; }
  const dark = total / (d.length / 4) < 128;
  for (let i = 0; i < d.length; i += 4) {
    let g = dark ? 255 - d[i] : d[i];
    g = Math.max(0, Math.min(255, (g - 128) * 1.4 + 128)); // Kontrast
    d[i] = d[i + 1] = d[i + 2] = g;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

export async function recognize(blob, onProgress = () => {}) {
  onProgress({ status: 'Lade Texterkennung …', progress: 0 });
  const T = await loadLib();
  const worker = await T.createWorker('eng', 1, {
    langPath: LANG_PATH,
    logger: (m) => {
      const map = { 'loading tesseract core': 'Lade Texterkennung …', 'loading language traineddata': 'Lade Sprachdaten …', 'initializing api': 'Starte …', 'recognizing text': 'Erkenne Text …' };
      onProgress({ status: map[m.status] || m.status, progress: m.progress || 0 });
    },
  });
  try {
    const canvas = await prepareImage(blob);
    await worker.setParameters({ preserve_interword_spaces: '1' });
    const { data } = await worker.recognize(canvas);
    return data.text || '';
  } finally {
    await worker.terminate();
  }
}

/* ===================================================================
   Auslesen der Werte
   =================================================================== */

const MONTHS = { jan: 1, januar: 1, january: 1, feb: 2, februar: 2, february: 2, mar: 3, mär: 3, märz: 3, maerz: 3, march: 3, apr: 4, april: 4, may: 5, mai: 5, jun: 6, juni: 6, june: 6, jul: 7, juli: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, okt: 10, oktober: 10, october: 10, nov: 11, november: 11, dec: 12, dez: 12, dezember: 12, december: 12 };

/** Reihenfolge = Priorität: spezifische Bezeichnungen zuerst. */
export const FIELD_DEFS = [
  { key: 'highFinish', label: 'Höchstes Finish', re: /(high(est)?\s*(finish|check\s*-?out|out|co)|h(ö|o|oe)chst\w*\s*(finish|check\s*-?out)|best(es)?\s*(finish|check\s*-?out)|top\s*finish|max\s*(finish|checkout))/i, min: 2, max: 170, int: true },
  { key: 'bestLeg', label: 'Bestes Leg (Darts)', re: /(best(es)?\s*leg|fewest\s*darts|k(ü|u|ue)rzest\w*\s*leg|short(est)?\s*leg|best\s*darts)/i, min: 9, max: 99, int: true },
  { key: 'first9', label: 'First 9 Average', re: /(first\s*-?\s*(9|nine)|\bf\s*9\b|erste\w*\s*9|1st\s*9)/i, min: 1, max: 180 },
  { key: 'checkoutPct', label: 'Checkout-Quote %', re: /(check\s*-?\s*out|doppelquote|doppel\s*%|double(s)?\s*(%|rate|hit|quote)|\bco\s*%|out\s*%|finishing\s*%)/i, min: 0, max: 100, pct: true },
  { key: 'avg3', label: '3-Dart-Average', re: /(3\s*-?\s*dart|three\s*-?\s*dart|\bppr\b|\bavg\b|average|durchschnitt|schnitt|ø)/i, min: 1, max: 180 },
  { key: 's180', label: '180er', re: /(\b180\s*('?s|er)?\b|one\s*-?\s*eight(y|ies))/i, min: 0, max: 99, int: true },
  { key: 's140', label: '140+', re: /\b140\s*(\+|[-–]\s*179)/i, min: 0, max: 199, int: true },
  { key: 's100', label: '100+', re: /\b100\s*(\+|[-–]\s*1[34]9)/i, min: 0, max: 499, int: true, info: true },
  { key: 'darts', label: 'Geworfene Darts', re: /(darts?\s*(thrown|geworfen)|geworfene\s*darts|total\s*darts|\bthrows\b|w(ü|u|ue)rfe|\bdarts\b)/i, min: 3, max: 20000, int: true },
  { key: 'legsWon', label: 'Gewonnene Legs', re: /(legs?\s*(won|gewonnen)|(won|gewonnene)\s*legs?)/i, min: 0, max: 50, int: true },
  { key: 'legsLost', label: 'Verlorene Legs', re: /(legs?\s*(lost|verloren)|(lost|verlorene)\s*legs?)/i, min: 0, max: 50, int: true },
];

/** OCR-typische Verwechslungen in Zahlen korrigieren und Dezimalkomma vereinheitlichen. */
export function cleanLine(s) {
  return String(s)
    .replace(/[\u2018\u2019\u00b4`]/g, "'")
    .replace(/(\d)[oO](?=[\d.,%\s]|$)/g, '$10')
    .replace(/[oO](?=\d)/g, '0')
    .replace(/(\d)[lI|](?=\d)/g, '$11')
    .replace(/(\d),(\d)/g, '$1.$2')
    .replace(/\s+/g, ' ')
    .trim();
}

function numbersIn(s) {
  const out = [];
  const re = /(\d+(?:\.\d+)?)\s*(%)?/g;
  let m;
  while ((m = re.exec(s))) out.push({ v: Number(m[1]), pct: !!m[2], raw: m[0], idx: m.index });
  return out;
}

function fractionIn(s) {
  const m = s.match(/(\d+)\s*\/\s*(\d+)/);
  return m && Number(m[2]) > 0 && Number(m[1]) <= Number(m[2]) ? { hits: Number(m[1]), att: Number(m[2]) } : null;
}

const plausible = (def, v) => Number.isFinite(v) && v >= def.min && v <= def.max && (!def.int || Number.isInteger(v));

export function parseDateText(text) {
  const t = text.toLowerCase();
  let m = t.match(/\b(\d{1,2})[./](\d{1,2})[./](\d{2,4})\b/);
  if (m) { const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]); return iso(y, Number(m[2]), Number(m[1])); }
  m = t.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (m) return iso(Number(m[1]), Number(m[2]), Number(m[3]));
  m = t.match(/\b(\d{1,2})\.?\s+([a-zäö]{3,9})\.?\s+(\d{4})\b/);
  if (m && MONTHS[m[2]]) return iso(Number(m[3]), MONTHS[m[2]], Number(m[1]));
  m = t.match(/\b([a-zäö]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})\b/);
  if (m && MONTHS[m[1]]) return iso(Number(m[3]), MONTHS[m[1]], Number(m[2]));
  return null;
}
function iso(y, mo, d) {
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d || y < 2000 || y > 2100) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/**
 * Liest Dart-Statistiken aus erkanntem Text.
 * Ergebnis: fields[key] = { left, right, line } – bei Match-Übersichten mit zwei Spielern
 * stehen die Werte links und rechts; bei Einzelstatistiken nur left.
 */
export function parseStats(text) {
  const lines = String(text).split(/\r?\n/).map(cleanLine).filter(Boolean);
  const fields = {};
  const used = new Set();
  const labelOf = lines.map((l) => FIELD_DEFS.find((d) => d.re.test(l)) || null);

  const valuesFor = (def, line) => {
    let rest = line.replace(def.re, ' ').replace(/\b\d{1,2}[./]\d{1,2}[./]\d{2,4}\b/g, ' ').replace(/\b\d{4}-\d{2}-\d{2}\b/g, ' ');
    if (def.strip) rest = rest.replace(def.strip, ' ');
    const frac = def.pct ? fractionIn(rest) : null;
    if (frac) rest = rest.replace(/(\d+)\s*\/\s*(\d+)/, ' ');
    let nums = numbersIn(rest);
    if (def.pct) {
      const pcts = nums.filter((n) => n.pct);
      if (pcts.length) nums = pcts;
    }
    nums = nums.filter((n) => plausible(def, n.v));
    return { nums, frac };
  };

  lines.forEach((line, i) => {
    const def = labelOf[i];
    if (!def || fields[def.key]) return;
    let { nums, frac } = valuesFor(def, line);
    let src = line;
    // Wert steht oft in der Zeile darunter oder darüber (Kachel-Layouts)
    for (const j of [i + 1, i - 1]) {
      if (nums.length || frac) break;
      if (j < 0 || j >= lines.length || labelOf[j] || used.has(j)) continue;
      const r = valuesFor({ ...def, re: /$^/ }, lines[j]);
      if (r.nums.length || r.frac) { nums = r.nums; frac = r.frac; src = `${lines[j]} | ${line}`; used.add(j); }
    }
    if (!nums.length && !frac) return;
    const f = { line: src };
    if (nums.length >= 2) { f.left = nums[0].v; f.right = nums[nums.length - 1].v; }
    else if (nums.length === 1) f.left = nums[0].v;
    if (frac) {
      f.hits = frac.hits; f.att = frac.att;
      if (!isFinite(f.left)) f.left = Math.round((frac.hits / frac.att) * 1000) / 10;
    }
    fields[def.key] = f;
    used.add(i);
  });

  // Legs-Ergebnis „3 : 2“ / „3 - 1“ (kleine Zahlen, eigene Zeile oder Zeile mit „Legs“)
  if (!fields.legsWon && !fields.legsLost) {
    for (const line of lines) {
      const m = line.match(/(?:^|\s|legs?\s*)(\d{1,2})\s*[:–-]\s*(\d{1,2})(?:\s|$)/i);
      if (m && (/legs?|sets?|score|ergebnis|result/i.test(line) || !/\d/.test(line.replace(m[0], ''))) && Number(m[1]) <= 21 && Number(m[2]) <= 21 && !/\d[./]\d/.test(line)) {
        fields.legScore = { left: Number(m[1]), right: Number(m[2]), line };
        break;
      }
    }
  }

  let mode = null;
  const mm = text.match(/\b(301|501|701)\b/);
  if (mm) mode = Number(mm[1]);

  const twoCol = Object.values(fields).filter((f) => isFinite(f.right)).length >= 2;
  const known = new Set([...used]);
  const other = lines.filter((l, i) => !known.has(i) && /\d/.test(l) && l.length < 60);
  const scolia = /scolia/i.test(text);
  return { fields, twoCol, date: parseDateText(text), mode, other, lineCount: lines.length, scolia };
}

/**
 * Baut die Spielwerte für das Formular. side: 'left' | 'right'.
 * Bei zwei Spalten gehört das Legs-Ergebnis „links : rechts“ entsprechend zur gewählten Seite.
 */
export function toGameValues(parsed, side = 'left') {
  const other = side === 'left' ? 'right' : 'left';
  const pick = (f) => (f ? (isFinite(f[side]) ? f[side] : (!parsed.twoCol && isFinite(f.left) ? f.left : null)) : null);
  const stats = {};
  const notes = [];
  for (const def of FIELD_DEFS) {
    if (def.key === 'legsWon' || def.key === 'legsLost') continue;
    const v = pick(parsed.fields[def.key]);
    if (v == null) continue;
    if (def.info) { notes.push(`${def.label}: ${v}`); continue; }
    stats[def.key] = v;
  }
  const co = parsed.fields.checkoutPct;
  if (co && isFinite(co.hits) && !parsed.twoCol) { stats.doublesHit = co.hits; stats.doubleAttempts = co.att; }
  const game = {};
  const lw = pick(parsed.fields.legsWon), ll = pick(parsed.fields.legsLost);
  if (lw != null) game.legsWon = lw;
  if (ll != null) game.legsLost = ll;
  if (parsed.fields.legScore && lw == null && ll == null) {
    game.legsWon = parsed.fields.legScore[side];
    game.legsLost = parsed.fields.legScore[other];
  }
  if (parsed.date) game.date = parsed.date;
  if (parsed.mode) game.mode = parsed.mode;
  return { stats, game, notes };
}
