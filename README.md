# Dart Performance Lab

Mobile Web-App (PWA) zur Analyse und Verbesserung der eigenen Dartleistung – auf Deutsch, offline nutzbar, alle Daten bleiben auf dem Gerät (IndexedDB).

## Funktionen
- **Start:** A-Game-Einschätzung (A/B/C-Niveau aus den letzten 180 Tagen, aktuelle Form), Kennzahlen, beste Leistungen
- **Dashboard** mit Zeitraumfilter, Trends, Rekorden, Zielen und Trainingsfokus
- **Scolia-CSV-Import** (Tageswerte: 3-Dart-Average, First 9, Checkout, Scoring, Darts, Spiele, 180er) mit Duplikat-/Überlappungserkennung und Rückgängig
- **Manuelle Spielerfassung** (schnell oder detailliert, einzelne Legs)
- **Leistungsanalyse**, Training vs. Wettkampf, Mentaltraining
- **Regelbasierter Coach** mit Tages-, Wochen- und Monatsberichten
- **Trainingsmanager** mit Übungsbibliothek und Planer (15–120 min)
- **Technik-/Setup-Tagebuch**, Ziele & Meilensteine, Spielhistorie mit Export
- Datensicherung und Wiederherstellung (JSON)

## Nutzung
Keine Installation und kein Build nötig: reines HTML/CSS/JavaScript.

- **Online:** über GitHub Pages öffnen und im Browser-Menü „Zum Startbildschirm hinzufügen“ wählen.
- **Lokal:** `node tools/serve.mjs 8731` und dann `http://localhost:8731` öffnen.

## Tests
`tests/index.html` im Browser öffnen (über den lokalen Server). Tests mit echten Scolia-Exporten
benötigen die sieben Tagesdateien unter `tests/fx/` (`avg3.csv`, `first9.csv`, `checkout.csv`,
`scoring.csv`, `throws.csv`, `games.csv`, `180s.csv`); ohne sie werden diese Tests übersprungen.

## Hinweise
- First 9, Checkout-Quote und Scoring werden aus Scolia-Tageswerten nur genähert (in der App mit ≈ markiert).
- Eine direkte Scolia-Anbindung ist vorbereitet, aber nicht aktiv; es werden keine Daten an Dritte gesendet.
