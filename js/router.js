// Kleine Router-Hilfen ohne Abhängigkeiten (vermeidet zirkuläre Importe)
export function rerender() {
  window.dispatchEvent(new Event('dpl:rerender'));
}
export function navigate(hash) {
  if (location.hash === hash) rerender(); else location.hash = hash;
}
