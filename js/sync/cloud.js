// Konto & Cloud-Synchronisation über Firebase (Google-Anmeldung + Firestore).
// Die App bleibt offline-first: Gespeichert wird immer zuerst lokal, der Abgleich läuft im
// Hintergrund, sobald eine Verbindung besteht.
import { FIREBASE_CONFIG } from './firebase-config.js';
import { syncOnce, resetSyncState, getSyncState } from './engine.js';

const SDK = 'https://www.gstatic.com/firebasejs/10.14.1';
const AUTO_DELAY_MS = 2500;
const INTERVAL_MS = 5 * 60 * 1000;

const status = { state: 'off', user: null, lastSync: null, error: null, result: null };
let fb = null, auth = null, fs = null, remote = null;
let running = false, again = false, timer = null, applying = false, started = false;

export const cloudConfigured = () => !!(FIREBASE_CONFIG && FIREBASE_CONFIG.apiKey && FIREBASE_CONFIG.projectId);
export const cloudStatus = () => ({ ...status });

function emit() { globalThis.dispatchEvent?.(new CustomEvent('dpl:cloud', { detail: cloudStatus() })); }
function set(patch) { Object.assign(status, patch); emit(); }

function errorText(e) {
  const code = e?.code || '';
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return 'Anmeldung abgebrochen.';
  if (code === 'auth/unauthorized-domain') return 'Diese Adresse ist in Firebase nicht als Domain freigegeben (Authentication → Einstellungen → Autorisierte Domains).';
  if (code === 'auth/operation-not-allowed') return 'Google-Anmeldung ist im Firebase-Projekt nicht aktiviert.';
  if (code === 'auth/network-request-failed' || code === 'unavailable') return 'Keine Verbindung zum Server.';
  if (code === 'permission-denied') return 'Zugriff verweigert – Firestore-Regeln prüfen.';
  if (code === 'resource-exhausted') return 'Tageskontingent des kostenlosen Firebase-Tarifs erreicht – morgen geht es weiter.';
  return e?.message || String(e);
}

async function loadSdk() {
  if (fb) return fb;
  const [app, authMod, fsMod] = await Promise.all([
    import(`${SDK}/firebase-app.js`), import(`${SDK}/firebase-auth.js`), import(`${SDK}/firebase-firestore.js`),
  ]);
  fb = { app, authMod, fsMod };
  return fb;
}

function firestoreRemote(uid) {
  const { collection, doc, getDocs, query, where, writeBatch, serverTimestamp, Timestamp } = fb.fsMod;
  const col = collection(fs, 'users', uid, 'records');
  const docId = (store, id) => encodeURIComponent(`${store}|${id}`);
  return {
    async pull(since) {
      const snap = await getDocs(since > 0 ? query(col, where('serverAt', '>', Timestamp.fromMillis(since))) : col);
      let maxServerAt = 0;
      const docs = [];
      snap.forEach((s) => {
        const d = s.data();
        const at = d.serverAt?.toMillis?.() || 0;
        if (at > maxServerAt) maxServerAt = at;
        docs.push({ store: d.store, id: d.id, data: d.data ?? null, hash: d.hash ?? null, updatedAt: d.updatedAt || 0, deleted: !!d.deleted, serverAt: at });
      });
      return { docs, maxServerAt };
    },
    async push(list) {
      for (let i = 0; i < list.length; i += 400) {
        const batch = writeBatch(fs);
        for (const d of list.slice(i, i + 400)) {
          batch.set(doc(col, docId(d.store, d.id)), { ...d, serverAt: serverTimestamp() });
        }
        await batch.commit();
      }
    },
  };
}

/** Beim App-Start aufrufen. Lädt Firebase nur, wenn ein Projekt konfiguriert ist. */
export async function initCloud() {
  if (started || !cloudConfigured()) return;
  started = true;
  set({ state: 'loading' });
  try {
    await loadSdk();
  } catch (e) {
    set({ state: 'offline', error: 'Cloud-Dienst nicht erreichbar – die App arbeitet lokal weiter.' });
    globalThis.addEventListener?.('online', () => { started = false; initCloud(); }, { once: true });
    return;
  }
  const app = fb.app.initializeApp(FIREBASE_CONFIG);
  auth = fb.authMod.getAuth(app);
  fs = fb.fsMod.getFirestore(app);
  const st = await getSyncState();
  if (st?.lastSync) status.lastSync = st.lastSync;
  fb.authMod.getRedirectResult(auth).catch((e) => set({ error: errorText(e) }));
  fb.authMod.onAuthStateChanged(auth, (user) => {
    if (user) {
      remote = firestoreRemote(user.uid);
      set({ state: 'idle', user: { uid: user.uid, name: user.displayName, email: user.email, photo: user.photoURL }, error: null });
      syncNow();
    } else {
      remote = null;
      set({ state: 'signed-out', user: null });
    }
  });
  globalThis.addEventListener('dpl:data', () => { if (!applying) schedule(); });
  globalThis.addEventListener('online', () => schedule(500));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') schedule(500); });
  setInterval(() => { if (document.visibilityState === 'visible') schedule(0); }, INTERVAL_MS);
}

function schedule(delay = AUTO_DELAY_MS) {
  if (!remote) return;
  clearTimeout(timer);
  timer = setTimeout(syncNow, delay);
}

export async function syncNow() {
  if (!remote || !status.user) return null;
  if (running) { again = true; return null; }
  if (!navigator.onLine) { set({ state: 'offline', error: null }); return null; }
  running = true;
  set({ state: 'syncing', error: null });
  try {
    const result = await syncOnce(remote, status.user.uid, { onApply: () => { applying = true; queueMicrotask(() => { applying = false; }); } });
    applying = false;
    set({ state: 'ok', lastSync: Date.now(), result });
    return result;
  } catch (e) {
    console.warn('Synchronisation fehlgeschlagen:', e);
    set({ state: 'error', error: errorText(e) });
    return null;
  } finally {
    running = false;
    if (again) { again = false; schedule(500); }
  }
}

export async function signIn() {
  if (!auth) await initCloud();
  if (!auth) throw new Error(status.error || 'Cloud-Dienst nicht verfügbar.');
  const { GoogleAuthProvider, signInWithPopup, signInWithRedirect } = fb.authMod;
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    await signInWithPopup(auth, provider);
  } catch (e) {
    if (e?.code === 'auth/popup-blocked' || e?.code === 'auth/operation-not-supported-in-this-environment') {
      await signInWithRedirect(auth, provider);
      return;
    }
    throw new Error(errorText(e));
  }
}

/** Abmelden: lokale Daten bleiben auf dem Gerät, der Abgleichstand wird zurückgesetzt. */
export async function signOutCloud() {
  if (!auth) return;
  await fb.authMod.signOut(auth);
  await resetSyncState();
  set({ state: 'signed-out', user: null, lastSync: null, result: null });
}
