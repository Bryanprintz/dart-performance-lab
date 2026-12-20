// Firebase-Projektkonfiguration (Firebase-Konsole → Projekteinstellungen → Meine Apps → Web-App).
// Diese Werte sind nicht geheim: Sie identifizieren nur das Projekt. Den Zugriff schützen die
// Firestore-Regeln (firestore.rules) – jeder angemeldete Nutzer sieht nur seine eigenen Daten.
// Solange apiKey leer ist, ist die Cloud-Synchronisation ausgeschaltet.
export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyAuTZVEgCeDdS0lqRtU7wcr8IELDlSMMl0',
  authDomain: 'dart-performance-lab.firebaseapp.com',
  projectId: 'dart-performance-lab',
  appId: '1:957481299656:web:2dbfe5433f7b61a803bffd',
};
