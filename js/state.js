// UI-Zustand (Zeitraum, Unterseiten) – lokal im Browser gemerkt
const KEY = 'dpl-ui-state';
const defaults = { period: { preset: '30d', from: null, to: null }, analysisTab: 'trend', analysisMetric: 'avg3', trainingTab: 'coach', gamesFilter: {}, rolling: [7] };

let state;
try { state = { ...defaults, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { state = { ...defaults }; }

export function getState() { return state; }
export function setState(patch) {
  state = { ...state, ...patch };
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* Speicher voll/gesperrt */ }
}
