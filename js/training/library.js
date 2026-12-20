// Bibliothek der Trainingsübungen (Übungsdefinitionen, keine Leistungsdaten)

export const EXERCISE_CATEGORIES = {
  scoring: 'Scoring',
  grouping: 'Gruppierung',
  doubles: 'Doppel',
  finishes: 'Finishes',
  feel: 'Boardgefühl',
  matchplay: 'Matchplay',
  pressure: 'Drucktraining',
  mental: 'Mentaltraining',
};

/** scoreType: wie das Ergebnis erfasst wird; higherIsBetter bestimmt Bestwert-Logik. */
export const SCORE_TYPES = {
  points: { label: 'Punkte', unit: 'Pkt.', decimals: 0 },
  darts: { label: 'Benötigte Darts', unit: 'Darts', decimals: 0 },
  hits: { label: 'Treffer', unit: 'Treffer', decimals: 0 },
  percent: { label: 'Quote', unit: '%', decimals: 1 },
  average: { label: 'Average', unit: '', decimals: 1 },
  count: { label: 'Anzahl', unit: '', decimals: 0 },
  level: { label: 'Erreichte Stufe', unit: '', decimals: 0 },
};

export const BUILTIN_EXERCISES = [
  {
    id: 'bobs27', name: "Bob's 27", category: 'doubles', difficulty: 3, durationMin: 15,
    description: 'Klassisches Doppeltraining: Du startest mit 27 Punkten und wirfst nacheinander je drei Darts auf D1 bis D20 und Bull.',
    goal: 'Doppelsicherheit auf allen Feldern und Umgang mit Druck bei sinkendem Punktestand.',
    rules: 'Start mit 27 Punkten. Pro Runde 3 Darts auf das jeweilige Doppel. Jeder Treffer addiert den Doppelwert (D1 = 2 Pkt.). Kein Treffer: Doppelwert wird abgezogen. Fällt der Stand auf 0 oder darunter, ist das Spiel beendet (Ergebnis dann den erreichten Stand eintragen). Maximal 1437 Punkte.',
    scoreType: 'points', higherIsBetter: true, focus: ['checkout', 'pressure'],
  },
  {
    id: 'atc', name: 'Around the Clock', category: 'feel', difficulty: 1, durationMin: 10,
    description: 'Felder 1 bis 20 und Bull der Reihe nach treffen.',
    goal: 'Boardgefühl, Zielwechsel und Rhythmus.',
    rules: 'Treffe jedes Segment (Single, Double oder Triple) von 1 bis 20 und abschließend Bull. Erst nach einem Treffer geht es zum nächsten Feld. Gezählt werden die benötigten Darts.',
    scoreType: 'darts', higherIsBetter: false, focus: ['consistency'],
  },
  {
    id: 'atc_doubles', name: 'Around the Clock – Doppel', category: 'doubles', difficulty: 3, durationMin: 15,
    description: 'Around the Clock ausschließlich auf den Doppelfeldern.',
    goal: 'Jedes Doppel sicher anspielen können.',
    rules: 'Treffe D1 bis D20 und Bull der Reihe nach. Gezählt werden die benötigten Darts (weniger ist besser).',
    scoreType: 'darts', higherIsBetter: false, focus: ['checkout'],
  },
  {
    id: 'shanghai', name: 'Shanghai', category: 'feel', difficulty: 2, durationMin: 15,
    description: 'Sieben Runden auf die Felder 1 bis 7 mit Punktewertung.',
    goal: 'Präzision auf Single, Double und Triple desselben Segments.',
    rules: 'Runde n: 3 Darts auf Segment n (1–7). Single = n, Double = 2n, Triple = 3n Punkte. Ein „Shanghai“ (Single, Double und Triple in einer Runde) beendet das Spiel sofort als Sieg – dann 999 eintragen. Ergebnis: Gesamtpunkte.',
    scoreType: 'points', higherIsBetter: true, focus: ['scoring', 'consistency'],
  },
  {
    id: 'c121', name: '121', category: 'finishes', difficulty: 4, durationMin: 20,
    description: 'Checkout-Leiter ab 121 mit begrenzter Dartanzahl.',
    goal: 'Finishwege im mittleren Bereich verinnerlichen und unter Dartlimit beenden.',
    rules: 'Start bei 121. Pro Zielwert hast du 9 Darts (3 Aufnahmen), um mit einem Doppel zu checken. Erfolg: nächstes Ziel +1. Misserfolg: zurück zum letzten erfolgreich gecheckten Wert (min. 121). 10 Versuche insgesamt. Ergebnis: höchstes erreichtes Ziel.',
    scoreType: 'level', higherIsBetter: true, focus: ['checkout'],
  },
  {
    id: 'c170', name: '170 Checkout', category: 'finishes', difficulty: 5, durationMin: 20,
    description: 'Von 170 in maximal drei Aufnahmen auschecken.',
    goal: 'Hohe Finishes unter realistischen Matchbedingungen.',
    rules: '10 Durchgänge. Pro Durchgang Start bei 170, maximal 9 Darts zum Auschecken (Bust zählt als Fehlversuch). Ergebnis: Anzahl erfolgreicher Durchgänge (0–10).',
    scoreType: 'hits', higherIsBetter: true, focus: ['checkout', 'scoring'],
  },
  {
    id: 'random_co', name: 'Random Checkouts', category: 'finishes', difficulty: 3, durationMin: 20,
    description: 'Zufällige Checkouts zwischen 61 und 100.',
    goal: 'Finishwege flexibel abrufen, Rechnen unter Zeitdruck.',
    rules: '20 zufällige Ziele zwischen 61 und 100 (z. B. per Würfel/Zufallsgenerator). Pro Ziel 6 Darts. Ergebnis: Erfolgsquote in Prozent.',
    scoreType: 'percent', higherIsBetter: true, focus: ['checkout'],
  },
  {
    id: 'big_single', name: 'Big Single Gruppierung', category: 'grouping', difficulty: 1, durationMin: 10,
    description: 'Gruppierungstraining auf das große Single-Feld.',
    goal: 'Engere Gruppen und reproduzierbarer Wurf.',
    rules: '30 Darts auf das große Single eines Segments (z. B. 20 oder 19). Gezählt werden die Darts im Zielsegment (Single, Double, Triple). Ergebnis: Trefferquote in Prozent.',
    scoreType: 'percent', higherIsBetter: true, focus: ['consistency', 'scoring'],
  },
  {
    id: 't20_group', name: 'T20 Gruppierung', category: 'grouping', difficulty: 3, durationMin: 15,
    description: 'Zehn Aufnahmen konsequent auf Triple 20.',
    goal: 'Scoring-Power und enge Gruppierung im T20-Bereich.',
    rules: '10 Aufnahmen (30 Darts) auf T20. Notiere die erzielte Gesamtpunktzahl. Maximal 1800 Punkte.',
    scoreType: 'points', higherIsBetter: true, focus: ['scoring'],
  },
  {
    id: 'scoring_100', name: '100 Darts Scoring', category: 'scoring', difficulty: 2, durationMin: 15,
    description: 'Ausdauer-Scoring über 33 Aufnahmen plus einen Dart.',
    goal: 'Konstantes Scoring über einen längeren Zeitraum.',
    rules: '100 Darts auf T20 (oder dein Scoring-Feld). Ergebnis: 3-Dart-Average = Gesamtpunkte ÷ 100 × 3.',
    scoreType: 'average', higherIsBetter: true, focus: ['scoring', 'consistency'],
  },
  {
    id: 'match301', name: '301 Matchsimulation', category: 'matchplay', difficulty: 2, durationMin: 20,
    description: 'Schnelle Legs 301 Double Out gegen dich selbst oder einen Bot.',
    goal: 'Schnelles Umschalten zwischen Scoring und Finish.',
    rules: 'Spiele 5 Legs 301 Double Out. Ergebnis: 3-Dart-Average über alle Legs.',
    scoreType: 'average', higherIsBetter: true, focus: ['checkout', 'pressure'],
  },
  {
    id: 'match501', name: '501 Matchsimulation', category: 'matchplay', difficulty: 3, durationMin: 30,
    description: 'Wettkampfnahe Legs 501 Double Out mit Pre-Shot-Routine.',
    goal: 'Matchrhythmus, Routine und Gesamtleistung unter Wettkampfbedingungen.',
    rules: 'Spiele 5 Legs 501 Double Out. Halte zwischen den Aufnahmen deine Pre-Shot-Routine ein. Ergebnis: 3-Dart-Average.',
    scoreType: 'average', higherIsBetter: true, focus: ['scoring', 'checkout', 'pressure'],
  },
  {
    id: 'finish_limit', name: 'Finishtraining unter Dartlimit', category: 'finishes', difficulty: 3, durationMin: 15,
    description: 'Finishes zwischen 40 und 80 mit festem Dartlimit.',
    goal: 'Effizient checken – keine verschenkten Darts.',
    rules: '10 Ziele zwischen 40 und 80. Pro Ziel maximal 6 Darts. Ergebnis: Anzahl der Checks (0–10).',
    scoreType: 'hits', higherIsBetter: true, focus: ['checkout'],
  },
  {
    id: 'double_pressure', name: 'Doppeltraining unter Druck', category: 'pressure', difficulty: 4, durationMin: 15,
    description: 'Jeder Fehlversuch kostet – das Spiel simuliert Matchdruck.',
    goal: 'Doppel treffen, wenn es zählt.',
    rules: 'Wähle 3 Lieblingsdoppel. Du musst jedes Doppel innerhalb von 3 Darts treffen, um zum nächsten zu gelangen. Ein Fehlversuch setzt dich zum ersten Doppel zurück. Ergebnis: Anzahl der vollständig geschafften Runden in 15 Minuten.',
    scoreType: 'count', higherIsBetter: true, focus: ['checkout', 'pressure'],
  },
  {
    id: 'checkout_ladder', name: 'Checkout-Leiter 2–40', category: 'doubles', difficulty: 2, durationMin: 15,
    description: 'Alle geraden Restwerte von 40 abwärts checken.',
    goal: 'Sicherheit auf den häufigsten Matchdoppeln.',
    rules: 'Checke 40, 38, 36 … bis 2 mit jeweils maximal 3 Darts pro Wert. Ergebnis: Anzahl erfolgreicher Checks (0–20).',
    scoreType: 'hits', higherIsBetter: true, focus: ['checkout'],
  },
  {
    id: 'routine_focus', name: 'Pre-Shot-Routine Fokus', category: 'mental', difficulty: 2, durationMin: 15,
    description: 'Jede Aufnahme bewusst mit vollständiger Routine.',
    goal: 'Routine automatisieren, damit sie unter Druck abrufbar ist.',
    rules: '20 Aufnahmen auf dein Scoring-Feld. Vor jeder Aufnahme die komplette Pre-Shot-Routine. Bewerte danach ehrlich, bei wie vielen Aufnahmen die Routine vollständig war. Ergebnis: Quote in Prozent.',
    scoreType: 'percent', higherIsBetter: true, focus: ['pressure', 'consistency'],
  },
  {
    id: 'breath_doubles', name: 'Atemfokus vor Doppeln', category: 'mental', difficulty: 2, durationMin: 10,
    description: 'Atemübung vor jedem Doppelversuch.',
    goal: 'Puls senken und Fokus vor entscheidenden Darts.',
    rules: '20 Doppelversuche (je 1 Dart). Vor jedem Dart: 4 Sekunden einatmen, 6 Sekunden ausatmen. Ergebnis: Trefferquote in Prozent.',
    scoreType: 'percent', higherIsBetter: true, focus: ['checkout', 'pressure'],
  },
];

export const exerciseCategoryLabel = (k) => EXERCISE_CATEGORIES[k] || k;
