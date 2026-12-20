// Schnittstellenarchitektur für spätere automatische Synchronisierung.
// Es findet KEINE Netzwerkkommunikation statt, solange kein autorisierter Anbieter implementiert ist.
import { planImport, executeImport } from './importer.js';

/**
 * Vertrag für Synchronisierungsanbieter.
 * Ein Anbieter liefert Tageswerte im selben Format wie der CSV-Import,
 * damit Duplikaterkennung, Überlappungen und Rückgängig-Machen identisch funktionieren.
 */
export class SyncProvider {
  constructor(id, label) { this.id = id; this.label = label; }
  /** @returns {{available:boolean, reason:string}} */
  status() { return { available: false, reason: 'Nicht implementiert.' }; }
  /** @returns {Promise<Array<{date:string, values:Object<string,number>}>>} */
  async fetchDaily(/* { from, to } */) { throw new Error('Nicht implementiert.'); }
}

/** Platzhalter für eine offizielle, autorisierte Scolia-Schnittstelle. */
export class ScoliaApiProvider extends SyncProvider {
  constructor() { super('scolia-api', 'Scolia (offizielle API)'); }
  status() {
    return {
      available: false,
      reason: 'Scolia stellt derzeit keine öffentlich dokumentierte, autorisierte API für Statistikdaten bereit. Bitte den CSV-Export verwenden.',
    };
  }
}

export const PROVIDERS = [new ScoliaApiProvider()];

/** Übernimmt Anbieterdaten über dieselbe Importpipeline wie CSV-Dateien. */
export async function syncFromProvider(provider, range, existing, imports) {
  const st = provider.status();
  if (!st.available) throw new Error(st.reason);
  const records = await provider.fetchDaily(range);
  const metrics = [...new Set(records.flatMap((r) => Object.keys(r.values)))];
  const file = {
    source: 'scolia',
    analysis: { name: `${provider.label} ${range.from}–${range.to}`, hash: `${provider.id}:${range.from}:${range.to}:${records.length}`, fileInfo: { to: range.to }, columns: metrics.map((m) => ({ metric: m })) },
    built: { records, from: range.from, to: range.to },
  };
  const plan = planImport([file], existing, imports);
  return executeImport(plan, { updateChanged: true });
}
