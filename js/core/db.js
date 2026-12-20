// IndexedDB-Zugriffsschicht (persistente lokale Datenbank)
export const DB_VERSION = 2;
export const STORES = [
  'settings', 'dailyStats', 'imports', 'games', 'mental', 'exercises',
  'trainingResults', 'trainingPlans', 'setups', 'technique', 'goals',
];
/** Interner Speicher für den Cloud-Abgleich (nicht Teil von Sicherungen). */
export const META_STORE = 'syncMeta';
const KEY_PATHS = { settings: 'key', [META_STORE]: 'key' };
const DATE_INDEXED = ['dailyStats', 'games', 'mental', 'trainingResults', 'technique'];

let dbName = 'dart-performance-lab';
let dbPromise = null;

export function useDatabase(name) {
  if (dbPromise) dbPromise.then((d) => d.close()).catch(() => {});
  dbPromise = null;
  dbName = name;
}
export const currentDatabase = () => dbName;

function open() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      if (!globalThis.indexedDB) { reject(new Error('IndexedDB wird von diesem Browser nicht unterstützt.')); return; }
      const req = indexedDB.open(dbName, DB_VERSION);
      req.onupgradeneeded = () => {
        const d = req.result;
        for (const s of [...STORES, META_STORE]) {
          if (!d.objectStoreNames.contains(s)) {
            const os = d.createObjectStore(s, { keyPath: KEY_PATHS[s] || 'id' });
            if (DATE_INDEXED.includes(s)) os.createIndex('date', 'date');
          }
        }
      };
      req.onsuccess = () => {
        const d = req.result;
        d.onversionchange = () => { d.close(); dbPromise = null; };
        resolve(d);
      };
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error('Datenbank ist durch einen anderen Tab blockiert.'));
    });
  }
  return dbPromise;
}

const reqP = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const txDone = (tx) => new Promise((res, rej) => {
  tx.oncomplete = () => res();
  tx.onerror = () => rej(tx.error);
  tx.onabort = () => rej(tx.error || new Error('Transaktion abgebrochen'));
});

export const db = {
  async get(store, key) {
    const d = await open();
    return reqP(d.transaction(store).objectStore(store).get(key));
  },
  async getAll(store) {
    const d = await open();
    return reqP(d.transaction(store).objectStore(store).getAll());
  },
  async put(store, value) {
    const d = await open();
    const tx = d.transaction(store, 'readwrite');
    tx.objectStore(store).put(value);
    await txDone(tx);
    return value;
  },
  async bulkPut(store, values) {
    const d = await open();
    const tx = d.transaction(store, 'readwrite');
    const os = tx.objectStore(store);
    for (const v of values) os.put(v);
    await txDone(tx);
  },
  async delete(store, key) {
    const d = await open();
    const tx = d.transaction(store, 'readwrite');
    tx.objectStore(store).delete(key);
    await txDone(tx);
  },
  async clear(store) {
    const d = await open();
    const tx = d.transaction(store, 'readwrite');
    tx.objectStore(store).clear();
    await txDone(tx);
  },
  /** Atomare Transaktion über mehrere Stores. fn darf nur IDB-Operationen awaiten. */
  async transaction(stores, fn) {
    const d = await open();
    const tx = d.transaction(stores, 'readwrite');
    const api = {
      get: (s, k) => reqP(tx.objectStore(s).get(k)),
      getAll: (s) => reqP(tx.objectStore(s).getAll()),
      put: (s, v) => tx.objectStore(s).put(v),
      delete: (s, k) => tx.objectStore(s).delete(k),
      clear: (s) => tx.objectStore(s).clear(),
    };
    let result;
    try { result = await fn(api); } catch (e) { try { tx.abort(); } catch {} throw e; }
    await txDone(tx);
    return result;
  },
  async deleteDatabase(name = dbName) {
    if (dbPromise) { (await dbPromise).close(); dbPromise = null; }
    await new Promise((res, rej) => { const r = indexedDB.deleteDatabase(name); r.onsuccess = res; r.onerror = () => rej(r.error); r.onblocked = res; });
  },
};
