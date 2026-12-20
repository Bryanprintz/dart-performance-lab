// Datenmodell: Kennzahlen, Kategorien, Standard-Einstellungen

/**
 * Kennzahlen, die aus aggregierten Tagesstatistiken (z. B. Scolia) stammen können.
 * int: ganzzahliger Wert; max/min: Plausibilitätsgrenzen.
 */
export const METRICS = {
  avg3: { label: '3-Dart-Average', short: 'Average', decimals: 1, min: 0, max: 180 },
  first9: { label: 'First 9 Average', short: 'First 9', decimals: 1, min: 0, max: 180 },
  checkout: { label: 'Checkout-Quote', short: 'Checkout', unit: '%', decimals: 1, min: 0, max: 100 },
  scoring: { label: 'Scoring-Average', short: 'Scoring', decimals: 1, min: 0, max: 180 },
  darts: { label: 'Geworfene Darts', short: 'Darts', decimals: 0, int: true, min: 0 },
  games: { label: 'Spiele', short: 'Spiele', decimals: 0, int: true, min: 0 },
  legs: { label: 'Legs', short: 'Legs', decimals: 0, int: true, min: 0 },
  s180: { label: '180er', short: '180er', decimals: 0, int: true, min: 0 },
  s140: { label: '140+ Aufnahmen', short: '140+', decimals: 0, int: true, min: 0 },
  s100: { label: '100+ Aufnahmen', short: '100+', decimals: 0, int: true, min: 0 },
  highFinish: { label: 'Höchstes Finish', short: 'High Finish', decimals: 0, int: true, min: 2, max: 170 },
  bestLeg: { label: 'Bestes Leg (Darts)', short: 'Bestes Leg', decimals: 0, int: true, min: 6 },
  doubleAttempts: { label: 'Doppelversuche', short: 'Doppelvers.', decimals: 0, int: true, min: 0 },
  doublesHit: { label: 'Getroffene Doppel', short: 'Doppel', decimals: 0, int: true, min: 0 },
};

/** Namensvarianten (Dateiname/Spaltenkopf, normalisiert) → Kennzahl */
export const METRIC_ALIASES = {
  avg3: ['3 dart average', '3dart average', '3 dart avg', 'three dart average', 'average', 'avg', '3da', 'x01 average', 'drei dart average'],
  first9: ['first 9 average', 'first9 average', 'first 9', 'first9', 'f9', 'first 9 avg', 'first nine average'],
  checkout: ['checkout rate', 'checkout', 'checkout %', 'checkout percentage', 'checkout quote', 'checkoutquote', 'doppelquote', 'co rate', 'double rate'],
  scoring: ['scoring', 'scoring average', 'scoring avg'],
  darts: ['throws', 'darts', 'darts thrown', 'thrown darts', 'würfe', 'geworfene darts'],
  games: ['games', 'spiele', 'matches', 'games played'],
  legs: ['legs', 'legs played'],
  s180: ['180s', '180', '180er', 'one hundred eighty'],
  s140: ['140s', '140+', '140 plus', '140'],
  s100: ['100s', '100+', '100 plus', 'tons', '100'],
  highFinish: ['highest checkout', 'high checkout', 'high finish', 'highest finish', 'höchstes finish', 'best checkout'],
  bestLeg: ['best leg', 'bestes leg', 'fewest darts', 'shortest leg'],
  doubleAttempts: ['checkout attempts', 'double attempts', 'doppelversuche', 'darts at double'],
  doublesHit: ['checkouts', 'doubles hit', 'getroffene doppel', 'successful checkouts'],
};

export const normalizeName = (s) =>
  String(s || '').toLowerCase().replace(/["']/g, '').replace(/[_\-\s]+/g, ' ').trim();

const ALIAS_INDEX = (() => {
  const m = new Map();
  for (const [k, list] of Object.entries(METRIC_ALIASES)) for (const a of list) m.set(normalizeName(a), k);
  return m;
})();
export const metricFromName = (name) => ALIAS_INDEX.get(normalizeName(name)) || null;

export const GROUPS = {
  training: { label: 'Training', color: '#60a5fa' },
  casual: { label: 'Freies Spiel', color: '#f59e0b' },
  competition: { label: 'Wettkampf', color: '#10b981' },
};

export const DEFAULT_CATEGORIES = [
  { id: 'solo', label: 'Solo-Training', group: 'training' },
  { id: 'bot', label: 'Training gegen Bot', group: 'training' },
  { id: 'club_training', label: 'Vereinstraining', group: 'training' },
  { id: 'friendly', label: 'Freundschaftsspiel', group: 'casual' },
  { id: 'online', label: 'Online-Spiel', group: 'casual' },
  { id: 'online_tournament', label: 'Online-Turnier', group: 'competition' },
  { id: 'league', label: 'Ligaspiel', group: 'competition' },
  { id: 'cup', label: 'Pokalspiel', group: 'competition' },
  { id: 'tournament', label: 'Präsenzturnier', group: 'competition' },
];

export const GAME_MODES = [101, 170, 301, 501, 701, 901, 1001];

export const SOURCES = {
  scolia: { label: 'Scolia (CSV-Tageswerte)', short: 'Scolia', aggregated: true },
  csv: { label: 'Andere CSV-Tageswerte', short: 'CSV', aggregated: true },
  manual: { label: 'Manuell erfasst', short: 'Manuell', aggregated: false },
};

export const TECHNIQUE_AREAS = ['Griff', 'Stand', 'Position am Oche', 'Ausholbewegung', 'Handgelenk', 'Ellenbogen', 'Zieltechnik', 'Abwurf', 'Follow-through', 'Rhythmus', 'Sonstiges'];

export const MENTAL_PRE = [
  { key: 'nervousness', label: 'Nervosität', inverse: true },
  { key: 'confidence', label: 'Selbstvertrauen' },
  { key: 'motivation', label: 'Motivation' },
  { key: 'focus', label: 'Konzentration' },
  { key: 'fatigue', label: 'Müdigkeit', inverse: true },
  { key: 'pressure', label: 'Erwarteter Leistungsdruck', inverse: true },
  { key: 'wellbeing', label: 'Körperliches Wohlbefinden' },
];
export const MENTAL_SYMPTOMS = [
  { key: 'coldArm', label: 'Kalter Wurfarm' },
  { key: 'shaking', label: 'Zittern' },
  { key: 'sweating', label: 'Starkes Schwitzen' },
  { key: 'negativeThoughts', label: 'Negative Gedanken' },
  { key: 'fearOfMistakes', label: 'Angst vor Fehlern' },
  { key: 'highExpectations', label: 'Hohe Erwartungen' },
  { key: 'distraction', label: 'Ablenkung' },
];
export const MENTAL_POST = [
  { key: 'satisfaction', label: 'Zufriedenheit mit der Leistung' },
  { key: 'pressureHandling', label: 'Umgang mit Druck' },
  { key: 'focusDuring', label: 'Konzentration im Spiel' },
  { key: 'routineAdherence', label: 'Einhaltung Pre-Shot-Routine' },
];

export const DEFAULT_SETTINGS = {
  key: 'main',
  profile: { name: '', club: '', team: '', hand: '', playingSince: '' },
  targets: { avg3: null, first9: null, checkout: null },
  defaultMode: 501,
  defaultBestOf: 5,
  competitions: [],
  customCategories: [],
  sourceCategories: { scolia: 'none', csv: 'none' },
  routines: { preMatch: [], preShot: [] },
  breathing: { inhale: 4, hold1: 4, exhale: 6, hold2: 2, cycles: 6 },
  privacy: { anonymizeExports: false },
  nextCompetition: null,
  analysis: { badVisit: 41, breakDays: 4, minDartsRecord: 90 },
  onboardingDone: false,
};

export function mergeSettings(rec) {
  const s = structuredClone(DEFAULT_SETTINGS);
  if (!rec) return s;
  for (const [k, v] of Object.entries(rec)) {
    if (v && typeof v === 'object' && !Array.isArray(v) && s[k] && typeof s[k] === 'object' && !Array.isArray(s[k])) s[k] = { ...s[k], ...v };
    else s[k] = v;
  }
  return s;
}

export function allCategories(settings) {
  return [...DEFAULT_CATEGORIES, ...(settings?.customCategories || [])];
}
export function categoryOf(settings, id) {
  return allCategories(settings).find((c) => c.id === id) || null;
}
export function groupOfCategory(settings, id) {
  return categoryOf(settings, id)?.group || null;
}
