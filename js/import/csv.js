// CSV-Parser und Erkennung von Scolia-Statistikdateien
import { isValidDate, hashStr, addDays } from '../core/util.js';
import { METRICS, metricFromName, normalizeName } from '../core/models.js';

const BOM = /^\uFEFF/;

function countOutsideQuotes(line, c) {
  let q = false, n = 0;
  for (const ch of line) { if (ch === '"') q = !q; else if (ch === c && !q) n++; }
  return n;
}

export function detectDelimiter(text) {
  const lines = text.replace(BOM, '').split(/\r?\n/).filter((l) => l.trim()).slice(0, 15);
  let best = ',', bestScore = -1;
  for (const c of [';', ',', '\t', '|']) {
    const counts = lines.map((l) => countOutsideQuotes(l, c));
    const min = Math.min(...counts);
    if (!(min > 0)) continue;
    const consistent = counts.every((x) => x === counts[0]);
    const score = (consistent ? 1000 : 0) + min;
    if (score > bestScore) { bestScore = score; best = c; }
  }
  return best;
}

export function parseCSV(text, delim) {
  text = text.replace(BOM, '');
  const rows = [];
  let row = [], field = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; }
      else field += ch;
    } else if (ch === '"') q = true;
    else if (ch === delim) { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += ch;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some((c) => c !== ''));
}

export function detectDecimalComma(values) {
  let comma = 0, dot = 0;
  for (const v of values) {
    const s = String(v).trim().replace(/%$/, '');
    if (/^-?\d+,\d+$/.test(s)) comma++;
    else if (/^-?\d+\.\d+$/.test(s) && !/^\d{1,3}\.\d{3}$/.test(s)) dot++;
  }
  return comma > 0 && dot === 0;
}

/** Liefert Zahl, null (leer) oder NaN (ungültig). */
export function parseNumber(raw, decimalComma = false, integer = false) {
  if (raw == null) return null;
  let s = String(raw).trim().replace(/%$/, '').replace(/[\s\u00a0]/g, '');
  if (s === '' || /^(-|–|n\/?a|null|nan|none|undefined)$/i.test(s)) return null;
  if (decimalComma) {
    s = s.replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
  } else {
    if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, '');
    else if (integer && /^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  }
  if (!/^-?\d+(\.\d+)?([eE][-+]?\d+)?$/.test(s)) return NaN;
  return parseFloat(s);
}

/** Datum → 'YYYY-MM-DD'. order: 'dmy' | 'mdy' für mehrdeutige Schrägstrich-Daten */
export function parseDate(raw, order = 'dmy') {
  if (raw == null) return null;
  const s = String(raw).trim();
  let m, y, mo, d;
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s].*)?$/))) [y, mo, d] = [m[1], m[2], m[3]];
  else if ((m = s.match(/^(\d{4})[\/.](\d{1,2})[\/.](\d{1,2})(?:\s.*)?$/))) [y, mo, d] = [m[1], m[2], m[3]];
  else if ((m = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2,4})(?:\s.*)?$/))) [d, mo, y] = [m[1], m[2], m[3]];
  else if ((m = s.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{2,4})(?:\s.*)?$/))) {
    if (order === 'mdy') [mo, d, y] = [m[1], m[2], m[3]]; else [d, mo, y] = [m[1], m[2], m[3]];
  } else if (/^\d{10}(\d{3})?$/.test(s)) {
    const ms = s.length === 13 ? +s : +s * 1000;
    const dt = new Date(ms);
    return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
  } else return null;
  y = +y; mo = +mo; d = +d;
  if (y < 100) y += 2000;
  if (!isValidDate(y, mo, d)) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function detectSlashOrder(values) {
  let dmy = false, mdy = false;
  for (const v of values) {
    const m = String(v).trim().match(/^(\d{1,2})[\/-](\d{1,2})[\/-]\d{2,4}/);
    if (!m) continue;
    if (+m[1] > 12) dmy = true;
    if (+m[2] > 12) mdy = true;
  }
  return mdy && !dmy ? 'mdy' : 'dmy';
}

/** Scolia-Dateiname: x01_<kennzahl>_<daily|weekly|monthly>_from_<datum>_to_<datum>.csv */
export function parseFileName(name) {
  const base = String(name || '').replace(/\.(csv|txt)$/i, '').replace(/\s*\(\d+\)$/, '').trim();
  const m = base.match(/^([a-z0-9]+)_(.+?)_(daily|weekly|monthly)_from_(\d{4}-\d{2}-\d{2})_to_(\d{4}-\d{2}-\d{2})$/i);
  if (!m) return { matched: false, base };
  return {
    matched: true, base,
    game: m[1].toLowerCase(),
    rawMetric: m[2],
    metric: metricFromName(m[2]),
    granularity: m[3].toLowerCase(),
    from: m[4], to: m[5],
  };
}

const DATE_HEADERS = ['date', 'datum', 'day', 'tag', 'timestamp', 'zeit', 'time', 'zeitpunkt'];
const VALUE_HEADERS = ['value', 'wert', 'values'];

/**
 * Analysiert eine CSV-Datei. Ergebnis enthält erkannte Spaltenzuordnung,
 * die anschließend vom Nutzer geändert und mit buildRecords ausgewertet werden kann.
 */
export function analyzeFile(name, text) {
  const a = { name, hash: hashStr(text || ''), errors: [], warnings: [], fileInfo: parseFileName(name), columns: [], dataRows: [], headers: [] };
  if (!text || !text.trim()) { a.errors.push('Die Datei ist leer.'); return a; }
  if (/\u0000/.test(text.slice(0, 2000))) { a.errors.push('Die Datei ist keine Textdatei. Bitte eine CSV-Datei auswählen.'); return a; }
  const fi = a.fileInfo;
  if (fi.matched) {
    if (fi.game !== 'x01') a.errors.push(`Die Datei enthält „${fi.game.toUpperCase()}“-Statistiken. Unterstützt werden derzeit X01-Statistiken.`);
    if (fi.granularity !== 'daily') a.errors.push(`Die Datei enthält ${fi.granularity === 'weekly' ? 'Wochen' : 'Monats'}werte. Bitte in Scolia die tägliche Auflösung („daily“) exportieren, damit keine Werte doppelt gezählt werden.`);
  }
  a.delimiter = detectDelimiter(text);
  const rows = parseCSV(text, a.delimiter);
  if (rows.length < 1) { a.errors.push('Keine lesbaren Zeilen gefunden.'); return a; }

  const first = rows[0];
  const firstIsHeader = !first.some((c) => parseDate(c)) || first.some((c) => DATE_HEADERS.includes(normalizeName(c)));
  a.headers = firstIsHeader ? first : first.map((_, i) => `Spalte ${i + 1}`);
  a.dataRows = firstIsHeader ? rows.slice(1) : rows;
  a.headerOffset = firstIsHeader ? 2 : 1; // Zeilennummer der ersten Datenzeile
  if (!a.dataRows.length) { a.errors.push('Die Datei enthält keine Datenzeilen.'); return a; }

  // Datumsspalte
  let dateCol = a.headers.findIndex((h) => DATE_HEADERS.includes(normalizeName(h)));
  if (dateCol < 0) {
    dateCol = a.headers.findIndex((_, i) => {
      const sample = a.dataRows.slice(0, 20).map((r) => r[i]);
      return sample.filter((v) => parseDate(v)).length >= Math.max(1, sample.length * 0.8);
    });
  }
  a.dateCol = dateCol >= 0 ? dateCol : null;
  if (a.dateCol == null) a.warnings.push('Keine Datumsspalte erkannt – bitte manuell zuordnen.');

  const dateValues = a.dateCol != null ? a.dataRows.map((r) => r[a.dateCol]) : [];
  a.dateOrder = detectSlashOrder(dateValues);

  // Zeitzonen-Verschiebung erkennen: alle ISO-Zeitstempel mit gleicher Uhrzeit ≥ 12:00 UTC
  a.shiftDays = 0;
  const times = new Set();
  for (const v of dateValues) { const m = String(v).match(/^\d{4}-\d{2}-\d{2}T(\d{2}):(\d{2})/); if (m) times.add(m[1] + ':' + m[2]); else times.add('none'); }
  if (times.size === 1) {
    const t = [...times][0];
    if (t !== 'none' && t !== '00:00' && +t.slice(0, 2) >= 12) {
      a.shiftDays = 1;
      a.warnings.push(`Alle Zeitstempel liegen bei ${t} UTC – die Daten wurden als Folgetag (lokale Mitternacht) interpretiert.`);
    }
  }

  // Wertespalten
  const valueIdx = a.headers.map((_, i) => i).filter((i) => i !== a.dateCol);
  const onlyOneValue = valueIdx.length === 1;
  for (const i of valueIdx) {
    const h = a.headers[i];
    let metric = null, by = null;
    if (VALUE_HEADERS.includes(normalizeName(h)) || (onlyOneValue && /^Spalte \d+$/.test(h))) {
      if (fi.matched && fi.metric) { metric = fi.metric; by = 'Dateiname'; }
    } else {
      metric = metricFromName(h);
      if (metric) by = 'Spaltenname';
    }
    a.columns.push({ index: i, header: h, metric, by });
  }
  if (fi.matched && !fi.metric) a.warnings.push(`Die Kennzahl „${fi.rawMetric}“ ist unbekannt – bitte manuell zuordnen.`);
  if (!a.columns.some((c) => c.metric)) a.warnings.push('Keine Kennzahl automatisch erkannt – bitte Spalten zuordnen.');

  const allValues = a.dataRows.flatMap((r) => valueIdx.map((i) => r[i] ?? ''));
  a.decimalComma = detectDecimalComma(allValues);
  a.source = fi.matched ? 'scolia' : 'csv';
  return a;
}

/** Erstellt Tagesdatensätze aus einer (ggf. vom Nutzer angepassten) Analyse. */
export function buildRecords(a) {
  const out = { records: [], rowErrors: [], warnings: [], from: null, to: null };
  if (a.errors.length) return out;
  if (a.dateCol == null) { out.rowErrors.push('Keine Datumsspalte zugeordnet.'); return out; }
  const mapped = a.columns.filter((c) => c.metric && METRICS[c.metric]);
  if (!mapped.length) { out.rowErrors.push('Keiner Spalte ist eine Kennzahl zugeordnet.'); return out; }
  const usedMetrics = new Set();
  for (const c of mapped) {
    if (usedMetrics.has(c.metric)) out.rowErrors.push(`Die Kennzahl „${METRICS[c.metric].label}“ ist mehreren Spalten zugeordnet.`);
    usedMetrics.add(c.metric);
  }
  if (out.rowErrors.length) return out;

  // Checkout als Anteil (0–1) statt Prozent erkennen
  const coCol = mapped.find((c) => c.metric === 'checkout');
  let coFactor = 1;
  if (coCol) {
    const vals = a.dataRows.map((r) => parseNumber(r[coCol.index], a.decimalComma)).filter((v) => Number.isFinite(v));
    if (vals.length && vals.some((v) => v > 0) && vals.every((v) => v <= 1)) {
      coFactor = 100;
      out.warnings.push('Checkout-Werte liegen als Anteil (0–1) vor und wurden in Prozent umgerechnet.');
    }
  }

  const byDate = new Map();
  a.dataRows.forEach((row, ri) => {
    const line = ri + a.headerOffset;
    let date = parseDate(row[a.dateCol], a.dateOrder);
    if (!date) { out.rowErrors.push(`Zeile ${line}: ungültiges Datum „${row[a.dateCol] ?? ''}“`); return; }
    if (a.shiftDays) date = addDays(date, a.shiftDays);
    const values = byDate.get(date) || {};
    if (byDate.has(date)) out.warnings.push(`Datum ${date} kommt mehrfach vor – der letzte Wert wird verwendet.`);
    for (const c of mapped) {
      const def = METRICS[c.metric];
      let v = parseNumber(row[c.index], a.decimalComma, def.int);
      if (v === null) continue;
      if (Number.isNaN(v)) { out.rowErrors.push(`Zeile ${line}: „${row[c.index]}“ ist keine gültige Zahl (${def.label}).`); continue; }
      if (c.metric === 'checkout') v *= coFactor;
      if ((def.min != null && v < def.min) || (def.max != null && v > def.max)) {
        if (!(v === 0 && ['highFinish', 'bestLeg'].includes(c.metric))) {
          out.rowErrors.push(`Zeile ${line}: ${def.label} ${v} liegt außerhalb des plausiblen Bereichs.`);
          continue;
        }
      }
      if (def.int && !Number.isInteger(v)) { out.rowErrors.push(`Zeile ${line}: ${def.label} muss eine ganze Zahl sein (${v}).`); continue; }
      values[c.metric] = v;
    }
    byDate.set(date, values);
  });
  out.records = [...byDate.entries()].map(([date, values]) => ({ date, values })).filter((r) => Object.keys(r.values).length).sort((x, y) => x.date.localeCompare(y.date));
  if (out.records.length) { out.from = out.records[0].date; out.to = out.records[out.records.length - 1].date; }
  if (out.warnings.length > 5) out.warnings = [...out.warnings.slice(0, 5), `… und ${out.warnings.length - 5} weitere Hinweise`];
  return out;
}
