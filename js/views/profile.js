// Profil, Einstellungen und Datenverwaltung
import { loadAll, saveSettings, exportBackup, restoreBackup, validateBackup, wipeAll } from '../core/repo.js';
import { buildUnits, unitFromDaily, unitFromGame } from '../core/stats.js';
import { fmtDateTime, fmtInt, todayStr, download, readFileText, isNum } from '../core/util.js';
import { h, pageHeader, card, btn, field, numInput, textInput, selectInput, readForm, toast, confirmDialog, modal, iconBtn, kv, icon, badge } from '../ui/ui.js';
import { GAME_MODES, allCategories, GROUPS, SOURCES } from '../core/models.js';
import { PROVIDERS } from '../import/sync.js';
import { historyCard } from './importView.js';
import { exportCSV } from './games.js';
import { rerender } from '../router.js';
import { cloudConfigured, cloudStatus, signIn, signOutCloud, syncNow } from '../sync/cloud.js';

export async function render(root) {
  const data = await loadAll();
  const s = structuredClone(data.settings);
  root.append(pageHeader('Profil & Daten'));
  root.append(accountCard());

  // Spielerprofil
  const pf = h('form', {},
    h('div', { class: 'grid2' },
      field('Name', textInput('name', s.profile.name)), field('Verein', textInput('club', s.profile.club)),
      field('Mannschaft', textInput('team', s.profile.team)), field('Wurfhand', selectInput('hand', [{ value: '', label: '–' }, { value: 'right', label: 'Rechts' }, { value: 'left', label: 'Links' }], s.profile.hand)),
      field('Spielt seit (Jahr)', numInput('playingSince', s.profile.playingSince, { int: true, min: 1950, max: 2100 })),
      field('Standard-Spielmodus', selectInput('defaultMode', GAME_MODES, s.defaultMode)),
      field('Standard Best of (Legs)', numInput('defaultBestOf', s.defaultBestOf, { int: true, min: 1, max: 99 })),
      field('Nächster Wettkampf', h('input', { type: 'date', name: 'nextCompetition', value: s.nextCompetition || '' }))),
    h('div', { class: 'field-label mt' }, 'Individuelle Ziele (Referenzlinien in Diagrammen)'),
    h('div', { class: 'grid3' }, field('Ziel-Average', numInput('tAvg', s.targets.avg3, { min: 0, max: 180 })), field('Ziel First 9', numInput('tF9', s.targets.first9, { min: 0, max: 180 })), field('Ziel Checkout %', numInput('tCo', s.targets.checkout, { min: 0, max: 100 }))),
    h('div', { class: 'field-label mt' }, 'Analyse-Einstellungen'),
    h('div', { class: 'grid3' },
      field('Schlechte Aufnahme unter', numInput('badVisit', s.analysis.badVisit, { int: true, min: 1, max: 100 })),
      field('Pause ab (Tage)', numInput('breakDays', s.analysis.breakDays, { int: true, min: 2, max: 60 })),
      field('Rekorde ab (Darts)', numInput('minDartsRecord', s.analysis.minDartsRecord, { int: true, min: 0, max: 2000 }), 'Mindestumfang für Bestwerte')),
    btn('Speichern', { kind: 'primary', iconName: 'check', onClick: async () => {
      const { values: v, errors } = readForm(pf);
      if (errors.length) { toast(errors.join(' · '), 'error'); return; }
      await saveSettings({
        ...data.settings,
        profile: { name: v.name, club: v.club, team: v.team, hand: v.hand, playingSince: v.playingSince },
        defaultMode: Number(v.defaultMode), defaultBestOf: v.defaultBestOf, nextCompetition: v.nextCompetition || null,
        targets: { avg3: v.tAvg, first9: v.tF9, checkout: v.tCo },
        analysis: { badVisit: v.badVisit ?? 41, breakDays: v.breakDays ?? 4, minDartsRecord: v.minDartsRecord ?? 90 },
      });
      toast('Profil gespeichert'); rerender();
    } }));
  root.append(card('Spielerprofil', pf));

  // Wettbewerbe & Kategorien
  root.append(listEditor('Eigene Wettbewerbe', s.competitions, 'z. B. Kreisliga A', async (list) => { await saveSettings({ ...data.settings, competitions: list }); toast('Gespeichert'); rerender(); }));
  const catBox = h('div');
  const drawCats = () => {
    catBox.innerHTML = '';
    const custom = s.customCategories;
    catBox.append(h('div', { class: 'chips' }, ...allCategories({ customCategories: [] }).map((c) => h('span', { class: 'chip static' }, c.label, h('span', { class: 'muted small' }, ` · ${GROUPS[c.group].label}`)))));
    for (const c of custom) catBox.append(h('div', { class: 'routine-edit' }, h('span', { class: 'grow' }, `${c.label} · ${GROUPS[c.group].label}`),
      iconBtn('trash', 'Entfernen', async () => {
        const used = data.games.filter((g) => g.category === c.id).length;
        if (used && !(await confirmDialog(`${used} Spiele verwenden diese Kategorie. Sie behalten den Eintrag, werden aber keiner Gruppe mehr zugeordnet. Fortfahren?`, { danger: true, okLabel: 'Entfernen' }))) return;
        await saveSettings({ ...data.settings, customCategories: custom.filter((x) => x.id !== c.id) }); rerender();
      })));
    const nameIn = textInput('cat', '', { placeholder: 'Neue Kategorie' });
    const grpSel = selectInput('grp', Object.entries(GROUPS).map(([k, g]) => ({ value: k, label: g.label })), 'competition');
    catBox.append(h('div', { class: 'routine-edit' }, nameIn, grpSel, btn('Hinzufügen', { small: true, onClick: async () => {
      const label = nameIn.value.trim();
      if (!label) return;
      const id = 'c_' + label.toLowerCase().replace(/[^a-z0-9äöüß]+/g, '_') + '_' + Date.now().toString(36);
      await saveSettings({ ...data.settings, customCategories: [...custom, { id, label, group: grpSel.value }] }); toast('Kategorie angelegt'); rerender();
    } })));
  };
  drawCats();
  root.append(card('Spielkategorien', catBox));
  root.append(card('Eigene Trainingsübungen', h('div', {}, h('p', { class: 'muted small' }, `${data.customExercises.length} eigene Übungen angelegt.`), btn('Zur Übungsbibliothek', { small: true, onClick: () => (location.hash = '#/training/exercises') }))));

  // Datenquellen
  const srcCat = selectInput('scolia', [{ value: 'none', label: 'Nicht zuordnen (gemischt)' }, ...allCategories(s).map((c) => ({ value: c.id, label: c.label }))], s.sourceCategories?.scolia || 'none');
  srcCat.addEventListener('change', async () => { await saveSettings({ ...data.settings, sourceCategories: { ...data.settings.sourceCategories, scolia: srcCat.value } }); toast('Gespeichert'); });
  const counts = {};
  for (const r of data.daily) counts[r.source] = (counts[r.source] || 0) + 1;
  const lastImport = data.imports.find((i) => !i.undone);
  root.append(card('Datenquellen', h('div', {},
    kv([
      ['Scolia (CSV)', `${fmtInt(counts.scolia || 0)} Tage gespeichert${lastImport ? ` · letzter Import ${fmtDateTime(lastImport.at)}` : ''}`],
      counts.csv ? ['Andere CSV', `${fmtInt(counts.csv)} Tage`] : null,
      ['Manuell erfasst', `${fmtInt(data.games.length)} Spiele (${data.games.filter((g) => g.inScolia).length} davon auch in Scolia enthalten)`],
    ]),
    field('Scolia-Tageswerte zählen in Kategorievergleichen als', srcCat),
    h('div', { class: 'row gap' }, btn('CSV importieren', { small: true, kind: 'primary', iconName: 'upload', onClick: () => (location.hash = '#/import') })),
    h('div', { class: 'field-label mt' }, 'Automatische Synchronisierung'),
    ...PROVIDERS.map((p) => { const st = p.status(); return h('div', { class: 'note' }, icon('info', 16), h('div', {}, h('b', {}, p.label + ': '), st.available ? 'verfügbar' : 'nicht verfügbar', h('div', { class: 'small muted' }, st.reason))); }))));

  // Importhistorie
  root.append(historyCard(data));

  // Datensicherung
  const restoreIn = h('input', { type: 'file', accept: '.json,application/json', class: 'file-input', id: 'restore' });
  restoreIn.addEventListener('change', async () => {
    const f = restoreIn.files[0];
    restoreIn.value = '';
    if (!f) return;
    let obj;
    try { obj = JSON.parse(await readFileText(f)); } catch { toast('Die Datei ist kein gültiges JSON.', 'error'); return; }
    const err = validateBackup(obj);
    if (err) { toast(err, 'error'); return; }
    const n = Object.fromEntries(Object.entries(obj.data).map(([k, v]) => [k, v.length]));
    modal({
      title: 'Sicherung wiederherstellen',
      content: h('div', {}, h('p', {}, `Sicherung vom ${obj.exportedAt ? fmtDateTime(Date.parse(obj.exportedAt)) : 'unbekannt'}:`),
        kv([['Spiele', n.games || 0], ['Scolia-/CSV-Tage', n.dailyStats || 0], ['Importe', n.imports || 0], ['Trainingsergebnisse', n.trainingResults || 0], ['Mentale Einträge', n.mental || 0], ['Ziele', n.goals || 0]]),
        h('p', { class: 'small muted' }, '„Ersetzen“ löscht alle aktuellen Daten und übernimmt die Sicherung. „Zusammenführen“ behält vorhandene Daten und überschreibt nur Einträge mit gleicher ID.')),
      actions: [
        { label: 'Abbrechen' },
        { label: 'Zusammenführen', onClick: async () => { await restoreBackup(obj, 'merge'); toast('Sicherung zusammengeführt'); rerender(); } },
        { label: 'Ersetzen', danger: true, onClick: async () => { if (!(await confirmDialog('Alle aktuellen Daten werden durch die Sicherung ersetzt. Fortfahren?', { danger: true, okLabel: 'Ersetzen' }))) return false; await restoreBackup(obj, 'replace'); toast('Sicherung wiederhergestellt'); rerender(); } },
      ],
    });
  });
  root.append(card('Datensicherung & Export', h('div', {},
    h('p', { class: 'muted small' }, cloudStatus().user
      ? 'Deine Daten werden mit deinem Konto synchronisiert. Eine zusätzliche Sicherungsdatei schadet trotzdem nicht.'
      : 'Alle Daten liegen ausschließlich lokal in diesem Browser. Erstelle regelmäßig eine Sicherung – z. B. vor einem Gerätewechsel oder dem Löschen der Browserdaten – oder melde dich oben mit Google an.'),
    h('div', { class: 'row gap wrap' },
      btn('Vollständige Sicherung (JSON)', { kind: 'primary', iconName: 'download', onClick: async () => { const b = await exportBackup(); download(`dart-performance-lab_backup_${todayStr()}.json`, JSON.stringify(b), 'application/json'); toast('Sicherung erstellt'); } }),
      h('label', { class: 'btn', for: 'restore' }, icon('upload', 18), h('span', {}, 'Wiederherstellen'), restoreIn),
      btn('Alle Spiele & Tage als CSV', { iconName: 'download', onClick: () => exportCSV([...data.games.map((g) => unitFromGame(g, data.settings)), ...data.daily.map((r) => unitFromDaily(r, data.settings)).filter(Boolean)], data) })),
    h('p', { class: 'small muted', id: 'storage-info' }))));
  if (navigator.storage?.estimate) navigator.storage.estimate().then(async (e) => {
    const persisted = await navigator.storage.persisted?.();
    const el = document.getElementById('storage-info');
    if (el) el.textContent = `Speicher belegt: ${(e.usage / 1024 / 1024).toFixed(2)} MB · ${persisted ? 'dauerhafter Speicher aktiv' : 'Speicher kann vom Browser bei Platzmangel geleert werden – regelmäßig sichern'}`;
  });

  // Datenschutz
  const anon = h('input', { type: 'checkbox', checked: !!s.privacy.anonymizeExports });
  anon.addEventListener('change', async () => { await saveSettings({ ...data.settings, privacy: { ...data.settings.privacy, anonymizeExports: anon.checked } }); toast('Gespeichert'); });
  root.append(card('Datenschutz', h('div', {},
    h('ul', { class: 'small' },
      h('li', {}, 'Keine Werbung, keine Tracker. Daten werden in der lokalen Browser-Datenbank (IndexedDB) gespeichert.'),
      h('li', {}, cloudStatus().user
        ? 'Du bist angemeldet: Deine Daten werden zusätzlich in deinem Konto (Google Firebase) gespeichert, damit sie auf allen Geräten gleich sind. Nur du hast Zugriff darauf.'
        : 'Ohne Anmeldung verlassen deine Daten dieses Gerät nicht.')),
    h('label', { class: 'check' }, anon, h('span', {}, 'Gegnernamen in CSV-Exporten und Berichten anonymisieren')),
    h('div', { class: 'mt' }, btn('Alle Daten löschen', { kind: 'danger', iconName: 'trash', onClick: async () => {
      const syncHint = cloudStatus().user ? ' Da du angemeldet bist, werden die Daten auch in deinem Konto und auf allen verbundenen Geräten gelöscht.' : '';
      if (!(await confirmDialog('Alle Spiele, Importe, Trainingsdaten, Ziele und Einstellungen werden unwiderruflich gelöscht.' + syncHint + ' Erstelle vorher eine Sicherung, falls du die Daten behalten möchtest.', { title: 'Alle Daten löschen?', okLabel: 'Endgültig löschen', danger: true }))) return;
      await wipeAll(); toast('Alle Daten gelöscht'); location.hash = '#/home';
    } })))));

  // App
  const installBox = h('div');
  const drawInstall = () => {
    installBox.innerHTML = '';
    if (window.matchMedia('(display-mode: standalone)').matches) installBox.append(h('p', { class: 'small' }, '✓ Die App ist installiert.'));
    else if (window.dplInstallPrompt) installBox.append(btn('App installieren', { kind: 'primary', iconName: 'download', onClick: async () => { window.dplInstallPrompt.prompt(); await window.dplInstallPrompt.userChoice; window.dplInstallPrompt = null; drawInstall(); } }));
    else installBox.append(h('p', { class: 'small muted' }, 'Installation: im Browsermenü „Zum Startbildschirm hinzufügen“ bzw. „App installieren“ wählen.'));
  };
  drawInstall();
  root.append(card('App', h('div', {}, installBox, h('p', { class: 'small muted' }, `Dart Performance Lab · Version ${window.DPL_VERSION || ''} · funktioniert vollständig offline.`))));
}

const SYNC_LABEL = {
  loading: 'Verbinde …', idle: 'Bereit', syncing: 'Synchronisiere …', ok: 'Synchronisiert',
  error: 'Fehler', offline: 'Offline – wird nachgeholt', 'signed-out': 'Nicht angemeldet', off: 'Nicht eingerichtet',
};

function accountCard() {
  const box = h('div', { class: 'account' });
  const draw = () => {
    const st = cloudStatus();
    box.innerHTML = '';
    if (!cloudConfigured()) {
      box.append(h('p', { class: 'muted small' }, 'Die Anmeldung mit Google ist für diese Installation noch nicht eingerichtet. Deine Daten liegen lokal in diesem Browser.'));
      return;
    }
    if (!st.user) {
      box.append(...[
        h('p', { class: 'small' }, 'Melde dich mit Google an, um dein Profil und alle Daten auf allen Geräten (z. B. Handy und PC) gleich zu halten. Die App funktioniert weiterhin offline; Änderungen werden abgeglichen, sobald du online bist.'),
        btn(st.state === 'loading' ? 'Verbinde …' : 'Mit Google anmelden', { kind: 'primary', iconName: 'user', disabled: st.state === 'loading', onClick: async (ev) => {
          ev.currentTarget.disabled = true;
          try { await signIn(); } catch (e) { toast(e.message, 'error'); draw(); }
        } }),
        st.error ? h('p', { class: 'small fail-text mt' }, st.error) : null,
        h('p', { class: 'small muted mt' }, 'Beim ersten Anmelden werden die Daten dieses Geräts mit deinem Konto zusammengeführt – es geht nichts verloren.')].filter(Boolean));
      return;
    }
    const r = st.result;
    box.append(...[
      h('div', { class: 'account-row' },
        st.user.photo ? h('img', { class: 'avatar', src: st.user.photo, alt: '', referrerpolicy: 'no-referrer' }) : h('div', { class: 'avatar' }, icon('user', 20)),
        h('div', { class: 'grow' }, h('strong', {}, st.user.name || 'Angemeldet'), h('div', { class: 'small muted' }, st.user.email || '')),
        h('span', { class: `sync-pill ${st.state}` }, SYNC_LABEL[st.state] || st.state)),
      kv([
        ['Letzter Abgleich', st.lastSync ? fmtDateTime(st.lastSync) : '–'],
        r ? ['Zuletzt', `${r.pushed} hochgeladen · ${r.pulled} übernommen${r.conflicts ? ` · ${r.conflicts} Konflikte (neuere Änderung gewinnt)` : ''}`] : null,
      ]),
      st.error ? h('p', { class: 'small fail-text' }, st.error) : null,
      h('div', { class: 'row gap wrap' },
        btn('Jetzt synchronisieren', { small: true, iconName: 'refresh', disabled: st.state === 'syncing', onClick: async () => { const res = await syncNow(); if (res) toast('Synchronisiert'); } }),
        btn('Abmelden', { small: true, onClick: async () => {
          if (!(await confirmDialog('Du wirst auf diesem Gerät abgemeldet. Die Daten bleiben auf dem Gerät und in deinem Konto gespeichert.', { title: 'Abmelden?', okLabel: 'Abmelden' }))) return;
          await signOutCloud(); toast('Abgemeldet');
        } }))].filter(Boolean));
  };
  const onCloud = () => { if (!box.isConnected) { globalThis.removeEventListener('dpl:cloud', onCloud); return; } draw(); };
  globalThis.addEventListener('dpl:cloud', onCloud);
  draw();
  return card('Konto & Synchronisation', box);
}

function listEditor(title, items, placeholder, onSave) {
  const list = [...items];
  const box = h('div');
  const drawL = () => {
    box.innerHTML = '';
    list.forEach((it, i) => box.append(h('div', { class: 'routine-edit' }, h('span', { class: 'grow' }, it), iconBtn('trash', 'Entfernen', () => { list.splice(i, 1); onSave(list); }))));
    const inp = textInput('x', '', { placeholder });
    box.append(h('div', { class: 'routine-edit' }, inp, btn('Hinzufügen', { small: true, onClick: () => { const v = inp.value.trim(); if (v && !list.includes(v)) { list.push(v); onSave(list); } } })));
  };
  drawL();
  return card(title, box);
}
