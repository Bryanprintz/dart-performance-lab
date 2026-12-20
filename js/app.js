// App-Start, Routing, Navigation, PWA-Registrierung
import * as home from './views/home.js';
import * as dashboard from './views/dashboard.js';
import * as analysis from './views/analysis.js';
import * as games from './views/games.js';
import * as gameForm from './views/gameForm.js';
import * as training from './views/training.js';
import * as exercises from './views/exercises.js';
import * as profile from './views/profile.js';
import * as importView from './views/importView.js';
import * as report from './views/report.js';
import * as screenshotView from './views/screenshotView.js';
import { h, icon } from './ui/ui.js';
import { initCloud } from './sync/cloud.js';

window.DPL_VERSION = '1.2.0';

const NAV = [
  { id: 'home', label: 'Start', icon: 'home' },
  { id: 'dashboard', label: 'Dashboard', icon: 'dashboard' },
  { id: 'analysis', label: 'Analyse', icon: 'chart' },
  { id: 'games', label: 'Spiele', icon: 'list' },
  { id: 'training', label: 'Training', icon: 'target' },
  { id: 'profile', label: 'Profil', icon: 'user' },
];
const TAB_OF = { compare: 'games', game: 'games', exercise: 'training', plan: 'training', import: 'profile', report: null };

function parseHash() {
  const raw = location.hash.replace(/^#\/?/, '') || 'home';
  const [path, qs] = raw.split('?');
  const seg = path.split('/').filter(Boolean).map(decodeURIComponent);
  const query = Object.fromEntries(new URLSearchParams(qs || ''));
  return { seg, query };
}

function resolve({ seg, query }) {
  const [a, b, c] = seg;
  switch (a) {
    case 'home': return { tab: 'home', view: home.render, ctx: { query } };
    case 'dashboard': return { tab: 'dashboard', view: dashboard.render, ctx: { query } };
    case 'analysis': return { tab: 'analysis', view: analysis.render, ctx: { query } };
    case 'games':
      if (b === 'new') return { tab: 'games', view: gameForm.render, ctx: { params: [], query } };
      if (b && c === 'edit') return { tab: 'games', view: gameForm.render, ctx: { params: [b], query } };
      if (b) return { tab: 'games', view: games.renderDetail, ctx: { params: [b], query } };
      return { tab: 'games', view: games.render, ctx: { query } };
    case 'compare': return { tab: 'games', view: games.renderCompare, ctx: { query } };
    case 'training': return { tab: 'training', view: training.render, ctx: { params: [b], query } };
    case 'exercise': return { tab: 'training', view: exercises.renderExercise, ctx: { params: [b], query } };
    case 'plan': return { tab: 'training', view: training.renderPlan, ctx: { params: [b], query } };
    case 'profile': return { tab: 'profile', view: profile.render, ctx: { query } };
    case 'import': return { tab: 'profile', view: importView.render, ctx: { query } };
    case 'screenshot': return { tab: 'games', view: screenshotView.render, ctx: { query } };
    case 'report': return { tab: null, view: report.render, ctx: { params: [b], query } };
    default: return { tab: 'home', view: home.render, ctx: { query } };
  }
}

const main = document.getElementById('main');
const nav = document.getElementById('nav');
let renderToken = 0;
let lastHash = null;

function buildNav() {
  nav.innerHTML = '';
  for (const n of NAV) nav.append(h('a', { href: `#/${n.id}`, class: 'nav-item', 'data-tab': n.id }, icon(n.icon, 22), h('span', {}, n.label)));
}

async function route() {
  const token = ++renderToken;
  const r = resolve(parseHash());
  nav.querySelectorAll('.nav-item').forEach((a) => a.classList.toggle('active', a.dataset.tab === r.tab));
  document.body.classList.toggle('report-mode', !r.tab);
  const sameView = lastHash === location.hash;
  const scroll = sameView ? window.scrollY : 0;
  lastHash = location.hash;
  const fresh = h('div', { class: 'view' });
  try {
    await r.view(fresh, { params: [], query: {}, ...r.ctx });
  } catch (e) {
    console.error(e);
    fresh.innerHTML = '';
    fresh.append(h('div', { class: 'card' }, h('h3', {}, 'Fehler beim Laden'), h('p', {}, String(e.message || e)), h('p', { class: 'muted small' }, 'Bitte Seite neu laden. Wenn der Fehler bleibt, eine Datensicherung erstellen und den Fehler melden.')));
  }
  if (token !== renderToken) return;
  main.replaceChildren(fresh);
  window.scrollTo(0, scroll);
  if (!sameView) fresh.classList.add('enter');
}

window.addEventListener('hashchange', route);
window.addEventListener('dpl:rerender', route);

// PWA
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); window.dplInstallPrompt = e; });
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('Service Worker nicht registriert:', e));
}
if (navigator.storage?.persist) navigator.storage.persisted().then((p) => { if (!p) navigator.storage.persist().catch(() => {}); });

const onlineBadge = () => document.body.classList.toggle('offline', !navigator.onLine);
window.addEventListener('online', onlineBadge);
window.addEventListener('offline', onlineBadge);
onlineBadge();

// Cloud-Synchronisation (nur aktiv, wenn ein Firebase-Projekt konfiguriert ist)
// Änderungen von anderen Geräten sofort anzeigen – außer während einer Eingabe.
window.addEventListener('dpl:cloud', (e) => {
  const st = e.detail;
  if (st.state !== 'ok' || !st.result?.pulled) return;
  const editing = /^#\/(games\/(new|[^/]+\/edit)|plan\/)/.test(location.hash) || document.querySelector('.modal-overlay')
    || ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName);
  if (!editing) route();
});
initCloud().catch((e) => console.warn('Cloud nicht gestartet:', e));

buildNav();
route();
