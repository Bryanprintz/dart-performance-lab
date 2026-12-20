// Import-Logik: Duplikaterkennung, Überlappungen, Aktualisierung, Rückgängig machen
import { db } from '../core/db.js';
import { uid } from '../core/util.js';
import { invalidate } from '../core/repo.js';

export const dailyId = (source, date) => `${source}|x01|${date}`;
const same = (a, b) => Math.abs(a - b) < 1e-9;

/**
 * files: [{ analysis, built, source }]
 * existing: Array vorhandener dailyStats-Datensätze
 * imports: Importhistorie (zur Erkennung identischer Dateien)
 */
export function planImport(files, existing, imports = []) {
  const exMap = new Map(existing.map((r) => [r.id, r]));
  const knownHashes = new Map();
  for (const imp of imports) if (!imp.undone) for (const f of imp.files || []) knownHashes.set(f.hash, imp);

  // Spätere Exporte (höheres "to"-Datum) haben bei Überschneidungen innerhalb eines Imports Vorrang
  const order = files.map((f, i) => ({ f, i })).sort((x, y) =>
    (x.f.analysis.fileInfo?.to || '').localeCompare(y.f.analysis.fileInfo?.to || '') || x.i - y.i);

  const items = new Map();
  const fileSummaries = files.map((f) => ({
    name: f.analysis.name, hash: f.analysis.hash, source: f.source,
    metrics: [...new Set(f.analysis.columns.filter((c) => c.metric).map((c) => c.metric))],
    from: f.built.from, to: f.built.to, rows: f.built.records.length,
    counts: { new: 0, changed: 0, unchanged: 0, superseded: 0 },
    alreadyImported: knownHashes.get(f.analysis.hash) || null,
  }));

  for (const { f, i } of order) {
    for (const rec of f.built.records) {
      const id = dailyId(f.source, rec.date);
      for (const [metric, value] of Object.entries(rec.values)) {
        const key = id + '#' + metric;
        const prevItem = items.get(key);
        if (prevItem) fileSummaries[prevItem.file].counts.superseded++;
        const cur = exMap.get(id)?.metrics?.[metric];
        const status = !cur ? 'new' : same(cur.v, value) ? 'unchanged' : 'changed';
        items.set(key, { id, source: f.source, date: rec.date, metric, value, status, prev: cur ? { ...cur } : null, file: i });
      }
    }
  }
  const list = [...items.values()];
  for (const it of list) fileSummaries[it.file].counts[it.status]++;
  const totals = { new: 0, changed: 0, unchanged: 0 };
  for (const it of list) totals[it.status]++;
  const days = new Set(list.map((it) => it.id));
  return { items: list, files: fileSummaries, totals, days: days.size, allKnown: list.length > 0 && totals.new === 0 && totals.changed === 0 };
}

/** Führt einen Importplan atomar aus. Liefert den Import-Datensatz. */
export async function executeImport(plan, { updateChanged = true } = {}) {
  const importId = uid();
  const at = Date.now();
  const toApply = plan.items.filter((it) => it.status === 'new' || (it.status === 'changed' && updateChanged));
  const changes = [];
  const record = {
    id: importId, at, type: 'csv',
    files: plan.files.map(({ name, hash, source, metrics, from, to, rows, counts }) => ({ name, hash, source, metrics, from, to, rows, counts })),
    stats: { new: 0, updated: 0, unchanged: plan.totals.unchanged, skipped: plan.items.length - toApply.length - plan.totals.unchanged },
    changes, undone: false,
  };
  await db.transaction(['dailyStats', 'imports'], async (t) => {
    const byId = new Map();
    for (const it of toApply) { if (!byId.has(it.id)) byId.set(it.id, []); byId.get(it.id).push(it); }
    for (const [id, its] of byId) {
      const cur = (await t.get('dailyStats', id)) || { id, source: its[0].source, game: 'x01', date: its[0].date, metrics: {} };
      for (const it of its) {
        const prev = cur.metrics[it.metric] || null;
        if (prev && same(prev.v, it.value)) continue;
        cur.metrics[it.metric] = { v: it.value, imp: importId, at };
        changes.push({ id, metric: it.metric, prev, next: it.value });
        if (prev) record.stats.updated++; else record.stats.new++;
      }
      cur.updatedAt = at;
      t.put('dailyStats', cur);
    }
    t.put('imports', record);
  });
  invalidate();
  return record;
}

/**
 * Macht einen Import rückgängig. Werte, die seither durch einen späteren Import
 * überschrieben wurden, bleiben erhalten; dessen Rückgängig-Kette wird angepasst.
 */
export async function undoImport(importId) {
  let result = { restored: 0, removed: 0, kept: 0 };
  await db.transaction(['dailyStats', 'imports'], async (t) => {
    const imp = await t.get('imports', importId);
    if (!imp) throw new Error('Import nicht gefunden.');
    if (imp.undone) throw new Error('Dieser Import wurde bereits rückgängig gemacht.');
    const allImports = await t.getAll('imports');
    const active = new Set(allImports.filter((i) => !i.undone && i.id !== importId).map((i) => i.id));
    const records = new Map();
    for (const ch of imp.changes) {
      let rec = records.get(ch.id);
      if (!rec) { rec = await t.get('dailyStats', ch.id); if (rec) records.set(ch.id, rec); }
      if (!rec) continue;
      const cur = rec.metrics[ch.metric];
      if (cur && cur.imp === importId) {
        if (ch.prev && active.has(ch.prev.imp)) { rec.metrics[ch.metric] = ch.prev; result.restored++; }
        else { delete rec.metrics[ch.metric]; result.removed++; }
      } else {
        // Später überschrieben: Vorgängerverweis im späteren Import umbiegen
        result.kept++;
        for (const later of allImports) {
          if (later.undone || later.id === importId) continue;
          let touched = false;
          for (const lc of later.changes) {
            if (lc.id === ch.id && lc.metric === ch.metric && lc.prev && lc.prev.imp === importId) { lc.prev = ch.prev; touched = true; }
          }
          if (touched) t.put('imports', later);
        }
      }
    }
    for (const rec of records.values()) {
      if (Object.keys(rec.metrics).length) t.put('dailyStats', rec); else t.delete('dailyStats', rec.id);
    }
    imp.undone = true;
    imp.undoneAt = Date.now();
    t.put('imports', imp);
  });
  invalidate();
  return result;
}
