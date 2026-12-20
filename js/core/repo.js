// Repository: zentraler Datenzugriff mit Cache, Backup & Wiederherstellung
import { db, STORES, DB_VERSION } from './db.js';
import { mergeSettings } from './models.js';
import { uid } from './util.js';
import { BUILTIN_EXERCISES } from '../training/library.js';

let cache = null;

export async function loadAll() {
  if (cache) return cache;
  const [settingsRec, daily, imports, games, mental, customExercises, results, plans, setups, technique, goals] =
    await Promise.all([
      db.get('settings', 'main'), db.getAll('dailyStats'), db.getAll('imports'), db.getAll('games'),
      db.getAll('mental'), db.getAll('exercises'), db.getAll('trainingResults'), db.getAll('trainingPlans'),
      db.getAll('setups'), db.getAll('technique'), db.getAll('goals'),
    ]);
  const exercises = [...BUILTIN_EXERCISES, ...customExercises.map((e) => ({ ...e, builtin: false }))];
  cache = {
    settings: mergeSettings(settingsRec),
    daily: daily.sort((a, b) => a.date.localeCompare(b.date)),
    imports: imports.sort((a, b) => b.at - a.at),
    games: games.sort((a, b) => (b.date + (b.time || '')).localeCompare(a.date + (a.time || ''))),
    mental: mental.sort((a, b) => (b.date + (b.time || '')).localeCompare(a.date + (a.time || ''))),
    exercises, customExercises,
    results: results.sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt),
    plans: plans.sort((a, b) => b.createdAt - a.createdAt),
    setups: setups.sort((a, b) => (b.date || '').localeCompare(a.date || '')),
    technique: technique.sort((a, b) => b.date.localeCompare(a.date)),
    goals: goals.sort((a, b) => a.createdAt - b.createdAt),
  };
  return cache;
}

export function invalidate() {
  cache = null;
  globalThis.dispatchEvent?.(new Event('dpl:data'));
}

export async function saveSettings(settings) {
  await db.put('settings', { ...settings, key: 'main' });
  invalidate();
}

export async function save(store, obj) {
  const now = Date.now();
  const rec = { ...obj, id: obj.id || uid(), createdAt: obj.createdAt || now, updatedAt: now };
  await db.put(store, rec);
  invalidate();
  return rec;
}

export async function remove(store, id) {
  await db.delete(store, id);
  invalidate();
}

/* ---------- Backup ---------- */
export const BACKUP_FORMAT = 'dart-performance-lab-backup';

export async function exportBackup() {
  const data = {};
  for (const s of STORES) data[s] = await db.getAll(s);
  return { format: BACKUP_FORMAT, version: DB_VERSION, exportedAt: new Date().toISOString(), data };
}

export function validateBackup(obj) {
  if (!obj || typeof obj !== 'object') return 'Die Datei enthält kein gültiges JSON-Objekt.';
  if (obj.format !== BACKUP_FORMAT) return 'Die Datei ist keine Dart-Performance-Lab-Sicherung.';
  if (!obj.data || typeof obj.data !== 'object') return 'Die Sicherung enthält keine Daten.';
  for (const [k, v] of Object.entries(obj.data)) {
    if (!STORES.includes(k)) return `Unbekannter Datenbereich „${k}“ in der Sicherung.`;
    if (!Array.isArray(v)) return `Datenbereich „${k}“ ist beschädigt.`;
  }
  return null;
}

/** mode: 'replace' (alles ersetzen) oder 'merge' (gleiche IDs überschreiben, Rest behalten) */
export async function restoreBackup(obj, mode = 'replace') {
  const err = validateBackup(obj);
  if (err) throw new Error(err);
  const counts = {};
  await db.transaction(STORES, async (t) => {
    for (const s of STORES) {
      if (mode === 'replace') t.clear(s);
      const items = obj.data[s] || [];
      for (const it of items) t.put(s, it);
      counts[s] = items.length;
    }
  });
  invalidate();
  return counts;
}

export async function wipeAll() {
  await db.transaction(STORES, async (t) => { for (const s of STORES) t.clear(s); });
  invalidate();
}
