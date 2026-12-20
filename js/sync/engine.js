// Geräteübergreifender Abgleich (unabhängig vom Cloud-Anbieter).
//
// Prinzip: Für jeden Datensatz merkt sich das Gerät den Hash des zuletzt abgeglichenen Stands.
// Weicht der lokale Hash davon ab, wurde lokal geändert; weicht der Remote-Hash ab, auf einem
// anderen Gerät. Nur eine Seite geändert → diese Seite gewinnt. Beide geändert → der jüngere
// Stand (updatedAt) gewinnt. Löschungen werden als „Grabstein“ übertragen.
//
// remote-Schnittstelle:
//   pull(sinceMs) → { docs: [{ store, id, data, hash, updatedAt, deleted, serverAt }], maxServerAt }
//   push(docs)    → schreibt [{ store, id, data, hash, updatedAt, deleted }]
import { db, STORES, META_STORE } from '../core/db.js';
import { invalidate } from '../core/repo.js';
import { hashStr } from '../core/util.js';

const STATE_KEY = '__state';
/** Sicherheitsabstand beim Abruf, damit knapp gleichzeitige Schreibvorgänge nicht verloren gehen. */
const PULL_MARGIN_MS = 2 * 60 * 1000;

export const keyOf = (store, rec) => (store === 'settings' ? rec?.key : rec?.id);
export const docKey = (store, id) => `${store}|${id}`;
export function recordHash(rec) {
  const s = JSON.stringify(rec);
  return `${s.length.toString(36)}-${hashStr(s)}`;
}

export async function getSyncState() {
  return (await db.get(META_STORE, STATE_KEY)) || null;
}

/** Vergisst den Abgleichstand (z. B. beim Abmelden). Lokale Daten bleiben erhalten. */
export async function resetSyncState() {
  await db.clear(META_STORE);
}

/**
 * Führt einen vollständigen Abgleich aus.
 * @returns {{ pulled:number, pushed:number, conflicts:number, first:boolean }}
 */
export async function syncOnce(remote, uid, { onApply } = {}) {
  if (!uid) throw new Error('Nicht angemeldet.');
  const metaAll = await db.getAll(META_STORE);
  const state = metaAll.find((m) => m.key === STATE_KEY);
  const first = !state || state.uid !== uid;
  const base = new Map();
  if (!first) for (const m of metaAll) if (m.key !== STATE_KEY) base.set(m.key, m.hash);

  const local = new Map();
  for (const store of STORES) {
    for (const rec of await db.getAll(store)) {
      const id = keyOf(store, rec);
      if (id == null) continue;
      local.set(docKey(store, id), { store, id, rec, hash: recordHash(rec) });
    }
  }

  const since = first ? 0 : Math.max(0, (state.serverAt || 0) - PULL_MARGIN_MS);
  const { docs, maxServerAt } = await remote.pull(since);
  const remoteMap = new Map();
  for (const d of docs) if (STORES.includes(d.store)) remoteMap.set(docKey(d.store, d.id), d);

  const now = Date.now();
  const toPush = [];
  const toApply = []; // { store, id, rec | null }
  const metaSet = new Map();
  let conflicts = 0;

  const keys = new Set([...local.keys(), ...remoteMap.keys(), ...base.keys()]);
  for (const k of keys) {
    const l = local.get(k);
    const r = remoteMap.get(k);
    const b = base.has(k) ? base.get(k) : null;
    const lHash = l ? l.hash : null;
    const rHash = r ? (r.deleted ? null : r.hash) : b;
    const lChanged = lHash !== b;
    const rChanged = rHash !== b;
    if (!lChanged && !rChanged) continue;

    let useRemote;
    if (lChanged && rChanged) {
      if (lHash === rHash) { metaSet.set(k, lHash); continue; }
      conflicts++;
      const lt = l ? (l.rec.updatedAt || l.rec.at || now) : now;
      useRemote = (r?.updatedAt || 0) > lt;
    } else useRemote = rChanged;

    const [store, ...rest] = k.split('|');
    const id = l ? l.id : r ? r.id : rest.join('|');
    if (useRemote) {
      if (rHash === null) { if (l) toApply.push({ store, id, rec: null }); }
      else {
        let rec;
        try { rec = JSON.parse(r.data); } catch { continue; }
        toApply.push({ store, id, rec });
      }
      metaSet.set(k, rHash);
    } else {
      toPush.push(lHash === null
        ? { store, id: String(id), data: null, hash: null, updatedAt: now, deleted: true }
        : { store, id: String(id), data: JSON.stringify(l.rec), hash: lHash, updatedAt: l.rec.updatedAt || l.rec.at || now, deleted: false });
      metaSet.set(k, lHash);
    }
  }

  // Erst hochladen: schlägt das fehl, bleibt lokal alles unverändert.
  if (toPush.length) await remote.push(toPush);

  await db.transaction([...STORES, META_STORE], async (t) => {
    for (const a of toApply) {
      if (a.rec === null) t.delete(a.store, a.id);
      else t.put(a.store, a.rec);
    }
    for (const [k, hsh] of metaSet) {
      if (hsh === null) t.delete(META_STORE, k);
      else t.put(META_STORE, { key: k, hash: hsh });
    }
    t.put(META_STORE, {
      key: STATE_KEY, uid,
      serverAt: Math.max(first ? 0 : state.serverAt || 0, maxServerAt || 0),
      lastSync: now,
    });
  });

  if (toApply.length) { onApply?.(); invalidate(); }
  return { pulled: toApply.length, pushed: toPush.length, conflicts, first };
}

/** Speicher im Arbeitsspeicher – für Tests und als Referenz für die Schnittstelle. */
export function memoryRemote() {
  const docs = new Map();
  let clock = 1000;
  return {
    docs,
    async pull(since) {
      const out = [...docs.values()].filter((d) => d.serverAt > since);
      return { docs: out.map((d) => ({ ...d })), maxServerAt: out.reduce((m, d) => Math.max(m, d.serverAt), 0) };
    },
    async push(list) {
      for (const d of list) { clock += 1000; docs.set(docKey(d.store, d.id), { ...d, serverAt: clock }); }
    },
  };
}
