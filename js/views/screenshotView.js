// Screenshot einlesen: Statistik-Screenshot (z. B. vom Handy) auswerten und als Spiel übernehmen
import { recognize, parseStats, toGameValues, FIELD_DEFS } from '../import/ocr.js';
import { fmt, fmtDate, isNum } from '../core/util.js';
import { h, pageHeader, card, btn, toast, icon, segmented, kv } from '../ui/ui.js';

export const PREFILL_KEY = 'dpl-prefill';
const SHARE_CACHE = 'dpl-share';

export async function render(root, { query }) {
  root.append(pageHeader('Screenshot einlesen', { back: '#/games', sub: 'Statistik-Screenshot auswerten' }));

  const fileIn = h('input', { type: 'file', accept: 'image/*', class: 'file-input', id: 'shot-file' });
  const drop = h('div', { class: 'dropzone', tabindex: 0 },
    icon('image', 36),
    h('strong', {}, 'Screenshot hier einfügen'),
    h('p', { class: 'small muted' }, 'Bild auswählen, hierher ziehen oder mit Strg+V einfügen. Auf dem Handy kannst du einen Screenshot auch direkt über „Teilen“ an die installierte App senden.'),
    h('div', { class: 'row gap wrap center' },
      h('label', { class: 'btn primary', for: 'shot-file' }, icon('image', 18), h('span', {}, 'Bild auswählen'), fileIn),
      navigator.clipboard?.read ? btn('Aus Zwischenablage', { iconName: 'upload', onClick: pasteFromClipboard }) : null));
  const work = h('div');
  root.append(card(null, h('div', {}, drop,
    h('p', { class: 'small muted mt' }, 'Das Bild wird nur auf deinem Gerät ausgewertet und nicht gespeichert. Beim ersten Mal wird die Texterkennung (ca. 4 MB) einmalig geladen.'))), work);

  fileIn.addEventListener('change', () => { const f = fileIn.files[0]; fileIn.value = ''; if (f) handle(f); });
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => {
    e.preventDefault(); drop.classList.remove('over');
    const f = [...(e.dataTransfer?.files || [])].find((x) => x.type.startsWith('image/'));
    if (f) handle(f); else toast('Bitte ein Bild (PNG, JPG) verwenden.', 'error');
  });
  const onPaste = (e) => {
    if (!root.isConnected) { document.removeEventListener('paste', onPaste); return; }
    const item = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith('image/'));
    if (item) { e.preventDefault(); handle(item.getAsFile()); }
  };
  document.addEventListener('paste', onPaste);

  async function pasteFromClipboard() {
    try {
      for (const item of await navigator.clipboard.read()) {
        const type = item.types.find((t) => t.startsWith('image/'));
        if (type) { handle(await item.getType(type)); return; }
      }
      toast('In der Zwischenablage ist kein Bild.', 'error');
    } catch { toast('Kein Zugriff auf die Zwischenablage – bitte mit Strg+V einfügen.', 'error'); }
  }

  // Über „Teilen“ an die App gesendetes Bild (Android, installierte App)
  if (query.shared && 'caches' in window) {
    try {
      const c = await caches.open(SHARE_CACHE);
      const res = await c.match('shared-image');
      if (res) { const blob = await res.blob(); await c.delete('shared-image'); handle(blob); }
    } catch { /* nichts geteilt */ }
  }

  async function handle(blob) {
    if (!blob || !blob.type?.startsWith('image/')) { toast('Bitte ein Bild verwenden.', 'error'); return; }
    work.innerHTML = '';
    const url = URL.createObjectURL(blob);
    const status = h('div', { class: 'ocr-status' }, h('span', { class: 'spinner' }), h('span', {}, 'Bereite Bild vor …'));
    const bar = h('div', { class: 'progress' }, h('div', { class: 'progress-bar', style: 'width:0%' }));
    work.append(card('Screenshot', h('div', { class: 'shot-layout' },
      h('img', { class: 'shot-preview', src: url, alt: 'Screenshot' }),
      h('div', { class: 'grow' }, status, bar))));
    let text;
    try {
      text = await recognize(blob, ({ status: s, progress }) => {
        status.lastChild.textContent = s;
        bar.firstChild.style.width = `${Math.round((progress || 0) * 100)}%`;
      });
    } catch (e) {
      status.replaceChildren(icon('info', 16), h('span', {}, e.message || 'Texterkennung fehlgeschlagen.'));
      return;
    }
    status.replaceChildren(icon('check', 16), h('span', {}, 'Text erkannt'));
    bar.remove();
    showResult(text);
  }

  function showResult(text) {
    const parsed = parseStats(text);
    let side = 'left';
    const box = h('div');
    const draw = () => {
      box.innerHTML = '';
      const { stats, game, notes } = toGameValues(parsed, side);
      const rows = [];
      if (game.date) rows.push(['Datum', fmtDate(game.date)]);
      if (game.mode) rows.push(['Spielmodus', String(game.mode)]);
      if (isNum(game.legsWon) || isNum(game.legsLost)) rows.push(['Legs', `${game.legsWon ?? '–'} : ${game.legsLost ?? '–'}`]);
      for (const def of FIELD_DEFS) {
        if (isNum(stats[def.key])) rows.push([def.label, fmt(stats[def.key], def.int ? 0 : 1) + (def.pct ? ' %' : '')]);
      }
      if (isNum(stats.doublesHit)) rows.push(['Doppel', `${stats.doublesHit} / ${stats.doubleAttempts}`]);
      for (const n of notes) rows.push(['Zusätzlich (in Notizen)', n]);
      const found = Object.keys(stats).length + (isNum(game.legsWon) ? 1 : 0);
      box.append(
        parsed.twoCol ? h('div', { class: 'mb' },
          h('div', { class: 'field-label' }, 'Der Screenshot zeigt zwei Spieler. Welche Werte sind deine?'),
          segmented([{ value: 'left', label: 'Linke Spalte' }, { value: 'right', label: 'Rechte Spalte' }], side, (v) => { side = v; draw(); })) : null,
        found ? kv(rows) : h('p', { class: 'muted' }, 'Es wurden keine Dart-Statistiken erkannt. Prüfe unten den erkannten Text – oder trage die Werte direkt im Spielformular ein.'),
        found ? h('p', { class: 'small muted' }, 'Bitte im nächsten Schritt prüfen: Texterkennung kann Ziffern verwechseln. Fehlende Werte bleiben leer und werden nicht als 0 gewertet.') : null,
        h('div', { class: 'row gap wrap mt' },
          btn(found ? 'Prüfen & als Spiel speichern' : 'Spiel manuell erfassen', { kind: 'primary', iconName: 'check', onClick: () => {
            const prefill = {
              game: { ...game, inScolia: parsed.scolia },
              stats,
              notes: ['Aus Screenshot übernommen.', ...notes].join(' '),
            };
            sessionStorage.setItem(PREFILL_KEY, JSON.stringify(prefill));
            location.hash = '#/games/new?prefill=screenshot';
          } }),
          btn('Anderen Screenshot', { onClick: () => { work.innerHTML = ''; window.scrollTo(0, 0); } })));
      const det = h('details', { class: 'mt' }, h('summary', {}, 'Erkannter Text anzeigen'), h('pre', { class: 'ocr-text' }, text.trim() || '(kein Text erkannt)'));
      box.append(det);
      if (parsed.scolia) box.append(h('p', { class: 'small muted' }, 'Scolia-Screenshot erkannt: Das Spiel wird als „bereits in den Scolia-Tageswerten enthalten“ markiert, damit nichts doppelt zählt. Du kannst das im Formular ändern.'));
    };
    draw();
    work.append(card('Erkannte Werte', box));
  }
}
