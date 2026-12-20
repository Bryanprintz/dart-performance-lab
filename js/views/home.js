// Startseite: Überblick, Bestleistungen, A-Game-Einschätzung
import { loadAll } from '../core/repo.js';
import { buildUnits, aggregate, inRange, aGame, personalRecords, daySeries } from '../core/stats.js';
import { runCoach } from '../coach/coach.js';
import { evaluateGoal } from '../core/goals.js';
import { fmt, fmtInt, fmtDate, todayStr, addDays, isNum, monthLabel, weekday } from '../core/util.js';
import { h, pageHeader, iconBtn, card, emptyState, btn, statTile, icon, badge } from '../ui/ui.js';
import { ring, lineChart, COLORS } from '../ui/charts.js';
import { SOURCES, categoryOf } from '../core/models.js';

export async function render(root) {
  const data = await loadAll();
  const all = buildUnits(data);
  const name = data.settings.profile.name;
  root.append(pageHeader(name ? `Hallo ${name}` : 'Dart Performance Lab', {
    sub: 'Dein Leistungsüberblick',
    actions: [iconBtn('upload', 'Scolia-CSV importieren', () => (location.hash = '#/import')), iconBtn('image', 'Screenshot einlesen', () => (location.hash = '#/screenshot')), iconBtn('plus', 'Spiel erfassen', () => (location.hash = '#/games/new'))],
  }));

  if (!all.length) {
    root.append(card(null, emptyState('dart', 'Willkommen im Dart Performance Lab', 'Importiere deine Scolia-Statistiken oder erfasse dein erstes Spiel. Alle Daten bleiben lokal auf deinem Gerät.', [
      btn('Scolia-CSV importieren', { kind: 'primary', iconName: 'upload', onClick: () => (location.hash = '#/import') }),
      btn('Spiel erfassen', { iconName: 'plus', onClick: () => (location.hash = '#/games/new') }),
    ])));
    if (!data.settings.profile.name) root.append(card('Profil', h('p', { class: 'muted' }, 'Lege dein Spielerprofil und deine Ziele an.'), { action: btn('Profil', { small: true, onClick: () => (location.hash = '#/profile') }) }));
    return;
  }

  const today = todayStr();
  const ag = aGame(all, today, { games: data.games });

  // ---------- A-Game ----------
  if (ag.ok) {
    const ringColor = ag.level === 'a' ? COLORS.accent : ag.level === 'b' ? '#34d399' : ag.level === 'c' ? COLORS.amber : COLORS.bad;
    const text = `Dein A-Game ist der Durchschnitt deiner ${ag.topN} besten Einheiten (${ag.windowLabel}, nach Darts gewichtet): ${fmt(ag.A, 1)}. ` +
      `Das ist dein bestes Niveau – nicht konstant, aber wiederholbar. ` +
      `In deinen letzten ${ag.currentN} Einheiten spielst du im Schnitt ${fmt(ag.current, 1)}, also ${fmt(ag.ratio * 100, 0)} % davon` +
      (ag.gap > 0 ? ` (${fmt(ag.gap, 1)} Punkte Abstand).` : '.') +
      ` In der A-Zone (ab ${fmt(ag.zone, 1)}) warst du in ${ag.aHits} der letzten ${ag.aHitsN} Einheiten.`;
    const parts = [];
    if (ag.freq) parts.push(ag.freq.diff >= 5 ? `Du erreichst dein A-Game immer öfter: ${fmt(ag.freq.before, 0)} % → ${fmt(ag.freq.after, 0)} % deiner Einheiten in der A-Zone.`
      : ag.freq.diff <= -5 ? `Du erreichst dein A-Game seltener: ${fmt(ag.freq.before, 0)} % → ${fmt(ag.freq.after, 0)} % deiner Einheiten in der A-Zone.`
      : `Du erreichst dein A-Game etwa gleich oft (${fmt(ag.freq.after, 0)} % deiner Einheiten).`);
    if (ag.aTrend) parts.push(ag.aTrend.diff >= 0.5 ? `Dein Spitzenniveau steigt: ${fmt(ag.aTrend.before, 1)} → ${fmt(ag.aTrend.after, 1)}.` : ag.aTrend.diff <= -0.5 ? `Dein Spitzenniveau sinkt: ${fmt(ag.aTrend.before, 1)} → ${fmt(ag.aTrend.after, 1)}.` : 'Dein Spitzenniveau ist stabil.');
    const trendTxt = parts.length ? parts.join(' ') : null;
    const topList = [...ag.top].sort((a, b) => b.avg3 - a.avg3).map((u) => `${fmtDate(u.date)} ${fmt(u.avg3, 1)}`).join(' · ');
    root.append(h('section', { class: `card agame level-${ag.level}` },
      h('div', { class: 'agame-top' },
        h('div', { class: 'agame-ring', html: ring(ag.ratio, { size: 128, color: ringColor, label: fmt(ag.current, 1), sub: 'aktuell' }) }),
        h('div', { class: 'agame-info' },
          h('div', { class: 'eyebrow' }, 'Einschätzung A-Game'),
          h('h2', {}, ag.title),
          h('div', { class: 'levels' },
            level('A-Game', ag.A, 'a'), level('Normal (B)', ag.B, 'b'), level('Schwach (C)', ag.C, 'c')))),
      h('p', { class: 'agame-text' }, text),
      trendTxt ? h('p', { class: 'agame-text muted' }, trendTxt) : null,
      (isNum(ag.aF9) || isNum(ag.aCo) || ag.legs) ? h('div', { class: 'row gap wrap' },
        isNum(ag.aF9) ? badge(`First 9 an A-Tagen: ${fmt(ag.aF9, 1)}`) : null,
        isNum(ag.aCo) ? badge(`Checkout an A-Tagen: ${fmt(ag.aCo, 1)} %`) : null,
        ag.legs ? badge(`Leg-A-Game (beste ${ag.legs.top} Legs): ${fmt(ag.legs.A, 1)}`) : null) : null,
      h('div', { class: 'foot-note' }, `Deine besten Einheiten: ${topList}. Grundlage: ${ag.n} Einheiten mit mind. 45 Darts (Scolia-Tage und manuelle Spiele)` +
        (ag.legs ? `, dazu ${ag.legs.n} erfasste Einzel-Legs (letzte 20 Legs: Ø ${fmt(ag.legs.recent, 1)}).` : '. Erfasst du Spiele mit einzelnen Legs, kommt ein Leg-A-Game aus deinen besten 20 Legs dazu.'))));
  } else {
    root.append(card('Einschätzung A-Game', h('p', { class: 'muted' }, `Für eine A-Game-Einschätzung werden mindestens ${ag.need} Einheiten mit Average benötigt (aktuell ${ag.n}).`)));
  }

  // ---------- Kennzahlen ----------
  const last30 = inRange(all, addDays(today, -29), today);
  const prev30 = inRange(all, addDays(today, -59), addDays(today, -30));
  const A = aggregate(last30), P = aggregate(prev30), T = aggregate(all);
  const d = (a, p) => (isNum(a) && isNum(p) ? a - p : null);
  root.append(h('h2', { class: 'section-title' }, 'Letzte 30 Tage'));
  root.append(h('div', { class: 'tiles' },
    statTile({ label: '3-Dart-Average', value: A.avg3?.value, method: A.avg3?.method, delta: d(A.avg3?.value, P.avg3?.value), spark: daySeries(last30, 'avg3').map((p) => p.value), n: A.avg3?.n, onClick: () => goAnalysis('avg3') }),
    statTile({ label: 'First 9', value: A.first9?.value, method: A.first9?.method, delta: d(A.first9?.value, P.first9?.value), spark: daySeries(last30, 'first9').map((p) => p.value), onClick: () => goAnalysis('first9') }),
    statTile({ label: 'Checkout', value: A.checkout?.value, unit: '%', method: A.checkout?.method, delta: d(A.checkout?.value, P.checkout?.value), spark: daySeries(last30, 'checkout').map((p) => p.value), onClick: () => goAnalysis('checkout') }),
    statTile({ label: 'Darts', value: A.darts, decimals: 0, delta: d(A.darts, P.darts), empty: '–' }),
  ));

  root.append(h('h2', { class: 'section-title' }, 'Gesamt'));
  root.append(h('div', { class: 'stats-strip' },
    strip('Average', fmt(T.avg3?.value, 1), T.avg3?.method !== 'weighted'),
    strip('First 9', fmt(T.first9?.value, 1), true),
    strip('Checkout', isNum(T.checkout?.value) ? fmt(T.checkout.value, 1) + ' %' : '–', T.checkout?.method !== 'weighted'),
    strip('Darts', fmtInt(T.darts)),
    strip('Spiele', fmtInt(T.games)),
    strip('180er', fmtInt(T.s180)),
    strip('Aktive Tage', fmtInt(T.days)),
  ));

  // Verlauf (Monatsüberblick)
  const series = daySeries(all, 'avg3').map((p) => ({ x: p.date, y: p.value }));
  if (series.length >= 2) {
    const chartEl = h('div');
    root.append(card('Average-Verlauf', chartEl, { action: btn('Analyse', { small: true, onClick: () => goAnalysis('avg3') }) }));
    lineChart(chartEl, {
      series: [{ name: 'Tages-Average', color: COLORS.accent, points: series, area: true }],
      refLines: ag.ok ? [{ y: ag.A, label: 'A-Game', color: COLORS.amber }] : [],
      height: 180,
    });
  }

  // ---------- Bestleistungen ----------
  const recs = personalRecords(all, data.settings.analysis?.minDartsRecord || 90);
  if (recs.length) {
    root.append(card('Meine besten Leistungen', h('div', { class: 'records' }, ...recs.map((r) =>
      h('div', { class: 'record' },
        icon('trophy', 18),
        h('div', { class: 'record-main' }, h('div', { class: 'record-label' }, r.label), h('div', { class: 'record-date muted' }, r.monthKey ? monthLabel(r.monthKey, true) : (r.note && r.id === 'week' ? `${r.note} ${fmtDate(r.date)}` : `${fmtDate(r.date)}${r.note ? ' · ' + r.note : ''}`))),
        h('div', { class: 'record-value' }, fmt(r.value, r.decimals) + (r.unitLabel || '')))))));
  }

  // ---------- Coach ----------
  const coach = runCoach(data, today);
  const w = coach.answers.weakness;
  root.append(card('Coach', h('div', { class: 'coach-mini' },
    h('div', { class: 'coach-row' }, h('span', { class: 'eyebrow' }, 'Größte Schwäche'), h('strong', {}, w ? w.title : 'Keine eindeutige Schwäche erkennbar')),
    h('div', { class: 'coach-row' }, h('span', { class: 'eyebrow' }, 'Empfohlener Fokus'), h('strong', {}, coach.answers.nextFocus.title.replace('Schwerpunkt: ', ''))),
    coach.answers.improved[0] ? h('div', { class: 'coach-row good' }, h('span', { class: 'eyebrow' }, 'Verbessert'), h('strong', {}, coach.answers.improved[0].title)) : null,
  ), { action: btn('Zum Coach', { small: true, onClick: () => { location.hash = '#/training/coach'; } }) }));

  // ---------- Ziele ----------
  const goals = data.goals.filter((g) => !g.archived).slice(0, 3);
  if (goals.length) {
    root.append(card('Aktuelle Ziele', h('div', { class: 'goal-list' }, ...goals.map((g) => goalRow(evaluateGoal(g, data, today)))), { action: btn('Alle', { small: true, onClick: () => (location.hash = '#/training/goals') }) }));
  }

  // ---------- Letzte Aktivität ----------
  const recent = [...all].reverse().slice(0, 6);
  root.append(card('Letzte Aktivität', h('div', { class: 'list' }, ...recent.map((u) => activityRow(u, data.settings)))));
}

function level(label, v, cls) {
  return h('div', { class: `lvl lvl-${cls}` }, h('span', {}, label), h('b', {}, fmt(v, 1)));
}
function strip(label, value, approx = false) {
  return h('div', { class: 'strip-item' }, h('div', { class: 'strip-value' }, value, approx && value !== '–' ? h('span', { class: 'approx', title: 'Aus aggregierten Tageswerten genähert' }, '≈') : null), h('div', { class: 'strip-label' }, label));
}
function goAnalysis(metric) {
  import('../state.js').then(({ setState }) => { setState({ analysisMetric: metric, analysisTab: 'trend' }); location.hash = '#/analysis'; });
}

export function goalRow(ev) {
  const g = ev.goal;
  const pct = isNum(ev.progress) ? Math.round(ev.progress * 100) : 0;
  return h('div', { class: 'goal-row', onclick: () => (location.hash = '#/training/goals') },
    h('div', { class: 'goal-row-head' }, h('span', {}, g.title), ev.achieved ? h('span', { class: 'badge good' }, 'erreicht') : h('span', { class: 'muted small' }, isNum(ev.current) ? `${fmt(ev.current, ev.decimals)}${ev.unit} / ${fmt(ev.target, ev.decimals)}${ev.unit}` : '')),
    h('div', { class: 'progress' }, h('div', { class: 'progress-bar', style: { width: pct + '%' } })));
}

export function activityRow(u, settings) {
  const isGame = u.type === 'game';
  const cat = isGame ? categoryOf(settings, u.category)?.label : (SOURCES[u.source]?.short + ' · Tageswert');
  return h('a', { class: 'list-item', href: isGame ? `#/games/${u.key}` : `#/games?day=${u.date}` },
    h('div', { class: 'li-date' }, h('b', {}, fmtDate(u.date, false)), h('span', {}, weekday(u.date))),
    h('div', { class: 'li-main' },
      h('div', { class: 'li-title' }, isGame ? (u.opponent ? `vs. ${u.opponent}` : cat) : `${u.games ?? '?'} Spiel${u.games === 1 ? '' : 'e'} · ${fmtInt(u.darts)} Darts`),
      h('div', { class: 'li-sub' }, isGame ? [cat, u.legsWon != null ? ` · ${u.legsWon}:${u.legsLost}` : ''].join('') : cat)),
    h('div', { class: 'li-value' }, h('b', {}, fmt(u.avg3, 1)), h('span', {}, 'Avg')));
}
