// CSV-Import: Mehrfachauswahl, Erkennung, Vorschau, Zuordnung, Duplikatprüfung, Historie
import { loadAll } from '../core/repo.js';
import { analyzeFile, buildRecords } from '../import/csv.js';
import { planImport, executeImport, undoImport } from '../import/importer.js';
import { fmt, fmtDate, fmtDateTime, readFileText } from '../core/util.js';
import { h, pageHeader, card, btn, selectInput, toast, confirmDialog, icon, badge, checkbox, htmlTable } from '../ui/ui.js';
import { METRICS, SOURCES } from '../core/models.js';
import { rerender } from '../router.js';

export async function render(root) {
  const data = await loadAll();
  root.append(pageHeader('Daten importieren', { back: '#/profile', sub: 'Scolia-CSV-Exporte (Tageswerte)' }));

  const input = h('input', { type: 'file', accept: '.csv,text/csv,text/plain,application/vnd.ms-excel', multiple: true, class: 'file-input', id: 'csvfiles' });
  const drop = h('label', { class: 'dropzone', for: 'csvfiles' }, icon('upload', 32), h('b', {}, 'CSV-Dateien auswählen'), h('span', { class: 'muted small' }, 'Mehrere Dateien gleichzeitig möglich – z. B. alle X01-Exporte eines Zeitraums'), input);
  const help = h('details', { class: 'help' }, h('summary', {}, 'Welche Dateien werden unterstützt?'),
    h('ul', { class: 'small' },
      h('li', {}, 'Scolia-Statistikexporte im Format „x01_<kennzahl>_daily_from_<datum>_to_<datum>.csv“ mit den Spalten „Date“ und „Value“.'),
      h('li', {}, 'Erkannte Kennzahlen: 3-Dart-Average, First 9 Average, Checkout Rate, Scoring, 180s, Throws (Darts), Games sowie weitere per Spaltenname (z. B. 140+, Highest Checkout).'),
      h('li', {}, 'Andere CSV-Dateien mit Datumsspalte und Kennzahlspalten – unbekannte Spalten können manuell zugeordnet werden.'),
      h('li', {}, 'Trennzeichen Semikolon, Komma oder Tab; Dezimalpunkt oder Dezimalkomma; Datumsformate ISO, TT.MM.JJJJ, TT/MM/JJJJ, MM/TT/JJJJ.'),
      h('li', {}, 'Tageswerte sind Zusammenfassungen aller Spiele eines Tages und werden nie als einzelne Matches gezählt. Tage mit 0 Spielen gelten als „kein Training“, nicht als Average 0.')));
  const work = h('div');
  root.append(card(null, h('div', {}, drop, help)), work);

  let files = [];
  input.addEventListener('change', async () => {
    const list = [...input.files];
    if (!list.length) return;
    files = [];
    for (const f of list) {
      try {
        if (f.size > 20 * 1024 * 1024) { files.push({ analysis: { name: f.name, errors: ['Datei ist zu groß (max. 20 MB).'], warnings: [], columns: [] } }); continue; }
        const text = await readFileText(f);
        files.push({ analysis: analyzeFile(f.name, text) });
      } catch (e) {
        files.push({ analysis: { name: f.name, errors: [`Datei konnte nicht gelesen werden: ${e.message}`], warnings: [], columns: [] } });
      }
    }
    input.value = '';
    refresh();
  });

  function refresh() {
    work.innerHTML = '';
    for (const f of files) { f.source = f.source || f.analysis.source || 'scolia'; f.built = f.analysis.errors.length ? null : buildRecords(f.analysis); }
    for (const f of files) work.append(fileCard(f));
    const valid = files.filter((f) => f.built && f.built.records.length && !f.built.rowErrors.length && !f.excluded);
    if (!valid.length) { if (files.length) work.append(h('div', { class: 'note error' }, icon('alert', 16), h('span', {}, 'Keine importierbaren Daten. Bitte Hinweise bei den Dateien beachten.'))); return; }
    const plan = planImport(valid, data.daily, data.imports);
    let update = true;
    const sumCard = card('Importvorschau', h('div', {},
      h('div', { class: 'split3' },
        h('div', { class: 'split good' }, h('b', {}, plan.totals.new), h('span', {}, 'neue Werte')),
        h('div', { class: 'split warn' }, h('b', {}, plan.totals.changed), h('span', {}, 'geänderte Werte')),
        h('div', { class: 'split' }, h('b', {}, plan.totals.unchanged), h('span', {}, 'bereits vorhanden'))),
      h('p', { class: 'small' }, `${valid.length} Datei${valid.length === 1 ? '' : 'en'} · ${plan.days} Tage betroffen`),
      plan.allKnown ? h('div', { class: 'note' }, icon('info', 16), h('span', {}, 'Alle Werte sind bereits importiert – es würden keine Duplikate entstehen. Ein Import ist nicht nötig.')) : null,
      plan.totals.changed ? h('div', {},
        checkbox('upd', true, 'Geänderte Werte aktualisieren (z. B. wenn der letzte Tag inzwischen weitere Spiele enthält)'),
        changedTable(plan)) : null,
      h('div', { class: 'row gap mt' },
        btn(plan.allKnown ? 'Nichts zu importieren' : 'Jetzt importieren', { kind: 'primary', iconName: 'check', disabled: plan.allKnown, onClick: async (ev) => {
          const cb = sumCard.querySelector('input[name=upd]');
          update = cb ? cb.checked : true;
          ev.currentTarget.disabled = true;
          try {
            const rec = await executeImport(plan, { updateChanged: update });
            toast(`Import abgeschlossen: ${rec.stats.new} neu, ${rec.stats.updated} aktualisiert`);
            files = [];
            rerender();
          } catch (e) { toast(`Import fehlgeschlagen: ${e.message}`, 'error'); ev.currentTarget.disabled = false; }
        } }),
        btn('Verwerfen', { kind: 'ghost', onClick: () => { files = []; refresh(); } }))));
    work.append(sumCard);
  }

  function fileCard(f) {
    const a = f.analysis;
    const ok = !a.errors.length && f.built && !f.built.rowErrors.length && f.built.records.length;
    const body = h('div', {});
    if (a.errors.length) body.append(h('div', { class: 'note error' }, icon('alert', 16), h('div', {}, ...a.errors.map((e) => h('div', {}, e)))));
    else {
      body.append(h('div', { class: 'file-meta small muted' },
        `Trennzeichen „${a.delimiter === '\t' ? 'Tab' : a.delimiter}“ · ${a.decimalComma ? 'Dezimalkomma' : 'Dezimalpunkt'} · ${a.dataRows.length} Zeilen`,
        f.built?.from ? ` · ${fmtDate(f.built.from)} – ${fmtDate(f.built.to)}` : ''));
      // Zuordnung
      const mapRows = [];
      mapRows.push(h('div', { class: 'map-row' }, h('span', {}, 'Datumsspalte'), selectInput('dateCol', a.headers.map((hh, i) => ({ value: String(i), label: hh })), a.dateCol != null ? String(a.dateCol) : '', { allowEmpty: true, emptyLabel: 'bitte wählen' })));
      mapRows[0].querySelector('select').addEventListener('change', (e) => {
        const idx = e.target.value === '' ? null : Number(e.target.value);
        const prevDate = a.dateCol;
        a.dateCol = idx;
        // ehemalige Datumsspalte wieder als Wertespalte verfügbar machen
        if (prevDate != null && !a.columns.some((c) => c.index === prevDate)) a.columns.push({ index: prevDate, header: a.headers[prevDate], metric: null, by: null });
        a.columns = a.columns.filter((c) => c.index !== idx).sort((x, y) => x.index - y.index);
        refresh();
      });
      for (const c of a.columns) {
        const sel = selectInput('m', [{ value: '', label: 'ignorieren' }, ...Object.entries(METRICS).map(([k, m]) => ({ value: k, label: m.label }))], c.metric || '');
        sel.addEventListener('change', () => { c.metric = sel.value || null; c.by = sel.value ? 'manuell' : null; refresh(); });
        mapRows.push(h('div', { class: 'map-row' }, h('span', {}, `Spalte „${c.header}“`, c.by ? h('span', { class: 'muted small' }, ` · erkannt über ${c.by}`) : null), sel));
      }
      const srcSel = selectInput('src', Object.entries(SOURCES).filter(([, s]) => s.aggregated).map(([k, s]) => ({ value: k, label: s.label })), f.source);
      srcSel.addEventListener('change', () => { f.source = srcSel.value; refresh(); });
      mapRows.push(h('div', { class: 'map-row' }, h('span', {}, 'Datenquelle'), srcSel));
      body.append(h('div', { class: 'mapping' }, ...mapRows));
      const warnings = [...a.warnings, ...(f.built?.warnings || [])];
      if (warnings.length) body.append(h('div', { class: 'note warn' }, icon('info', 16), h('div', {}, ...warnings.map((w) => h('div', {}, w)))));
      if (f.built?.rowErrors.length) body.append(h('div', { class: 'note error' }, icon('alert', 16), h('div', {}, h('b', {}, `${f.built.rowErrors.length} fehlerhafte Zeile(n) – Datei wird nicht importiert:`), ...f.built.rowErrors.slice(0, 6).map((e) => h('div', {}, e)), f.built.rowErrors.length > 6 ? h('div', {}, '…') : null)));
      if (f.built?.records.length) {
        const metrics = [...new Set(f.built.records.flatMap((r) => Object.keys(r.values)))];
        const active = f.built.records.filter((r) => Object.values(r.values).some((v) => v !== 0));
        const sample = [...active.slice(-5)].reverse();
        body.append(h('div', { class: 'small muted' }, `${f.built.records.length} Tage, davon ${active.length} mit Werten ≠ 0. Vorschau (neueste):`),
          htmlTable(['Datum', ...metrics.map((m) => METRICS[m].short)], sample.map((r) => [fmtDate(r.date), ...metrics.map((m) => fmt(r.values[m], METRICS[m].decimals))])));
      }
      const known = data.imports.find((i) => !i.undone && i.files?.some((x) => x.hash === a.hash));
      if (known) body.append(h('div', { class: 'note' }, icon('info', 16), h('span', {}, `Diese Datei wurde bereits am ${fmtDateTime(known.at)} importiert.`)));
    }
    const title = a.fileInfo?.matched && a.fileInfo.metric ? METRICS[a.fileInfo.metric].label : a.columns?.filter((c) => c.metric).map((c) => METRICS[c.metric].short).join(', ') || 'Unbekannt';
    return card(null, h('div', {},
      h('div', { class: 'file-head' }, icon(ok ? 'check' : 'alert', 18), h('div', {}, h('b', {}, title), h('div', { class: 'small muted break' }, a.name)), ok ? badge('bereit', 'good') : badge(a.errors.length ? 'ungültig' : 'prüfen', a.errors.length ? 'bad' : 'warn')),
      body), { cls: 'file-card' });
  }

  function changedTable(plan) {
    const ch = plan.items.filter((i) => i.status === 'changed').slice(0, 8);
    return htmlTable(['Datum', 'Kennzahl', 'Bisher', 'Neu'], ch.map((i) => [fmtDate(i.date), METRICS[i.metric].short, fmt(i.prev.v, METRICS[i.metric].decimals), fmt(i.value, METRICS[i.metric].decimals)]));
  }

  // Historie
  root.append(historyCard(data));
}

export function historyCard(data) {
  if (!data.imports.length) return card('Importhistorie', h('p', { class: 'muted' }, 'Noch keine Importe.'));
  return card('Importhistorie', h('div', { class: 'list' }, ...data.imports.map((imp) => h('div', { class: `list-item col ${imp.undone ? 'undone' : ''}` },
    h('div', { class: 'row between' },
      h('div', {}, h('b', {}, fmtDateTime(imp.at)), imp.undone ? badge('rückgängig gemacht', 'muted') : null,
        h('div', { class: 'small muted' }, `${imp.stats.new} neu · ${imp.stats.updated} aktualisiert · ${imp.stats.unchanged} unverändert`)),
      imp.undone ? null : btn('Rückgängig', { small: true, kind: 'ghost', iconName: 'undo', onClick: async () => {
        if (!(await confirmDialog(`Import vom ${fmtDateTime(imp.at)} rückgängig machen? Neu angelegte Werte werden entfernt, aktualisierte Werte auf den vorherigen Stand gesetzt. Werte, die ein späterer Import geändert hat, bleiben erhalten.`, { title: 'Import rückgängig machen', okLabel: 'Rückgängig machen', danger: true }))) return;
        try { const r = await undoImport(imp.id); toast(`Rückgängig gemacht: ${r.removed} entfernt, ${r.restored} wiederhergestellt${r.kept ? `, ${r.kept} durch spätere Importe überschrieben` : ''}`); rerender(); } catch (e) { toast(e.message, 'error'); }
      } })),
    h('div', { class: 'small' }, ...imp.files.map((f) => h('div', { class: 'break' }, `${f.metrics.map((m) => METRICS[m]?.short || m).join(', ')} · ${f.from ? fmtDate(f.from) + '–' + fmtDate(f.to) : ''} · ${f.name}`)))))));
}
