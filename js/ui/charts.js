// Leichtgewichtige, interaktive SVG-Diagramme (offline, ohne Bibliotheken)
import { dayNum, fromDayNum, fmtDate, fmt, isNum, monthLabel, debounce, esc, linreg } from '../core/util.js';

export const COLORS = { accent: '#10b981', blue: '#60a5fa', amber: '#f59e0b', violet: '#a78bfa', pink: '#f472b6', good: '#22c55e', bad: '#ef4444', muted: '#6b7280' };

function niceTicks(min, max, count = 4) {
  if (min === max) { min -= 1; max += 1; }
  const step0 = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(step0));
  const norm = step0 / mag;
  const step = (norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10) * mag;
  const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = lo; v <= hi + step * 1e-6; v += step) ticks.push(+v.toFixed(10));
  return { ticks, min: lo, max: hi };
}

function attach(el, draw) {
  el.classList.add('chart');
  draw();
  if (typeof ResizeObserver !== 'undefined') {
    let lastW = el.clientWidth;
    const ro = new ResizeObserver(debounce(() => {
      if (!el.isConnected) { ro.disconnect(); return; }
      if (Math.abs(el.clientWidth - lastW) > 4) { lastW = el.clientWidth; draw(); }
    }, 120));
    ro.observe(el);
  }
}

function tooltip(el) {
  let t = el.querySelector('.chart-tip');
  if (!t) { t = document.createElement('div'); t.className = 'chart-tip'; el.appendChild(t); }
  return {
    show(html, x, y) {
      t.innerHTML = html; t.style.display = 'block';
      const w = t.offsetWidth, W = el.clientWidth;
      t.style.left = Math.max(0, Math.min(W - w, x - w / 2)) + 'px';
      t.style.top = Math.max(0, y - t.offsetHeight - 10) + 'px';
    },
    hide() { t.style.display = 'none'; },
  };
}

/**
 * Liniendiagramm über Kalendertage.
 * opts: { series:[{name,color,points:[{x:'YYYY-MM-DD',y}],dashed,area,dots}], markers:[{x,label,color}],
 *         refLines:[{y,label,color}], height, decimals, unit, yMin, yMax }
 */
let cidCounter = 0;
export function lineChart(el, opts) {
  const d = opts.decimals ?? 1;
  if (!el.dataset.cid) el.dataset.cid = 'c' + (++cidCounter);
  attach(el, () => {
    const series = opts.series.filter((s) => s.points?.length);
    if (!series.length) { el.innerHTML = `<div class="chart-empty">${esc(opts.empty || 'Keine Daten im gewählten Zeitraum')}</div>`; return; }
    const W = Math.max(260, el.clientWidth || 320), H = opts.height || 210;
    const pad = { l: 38, r: 12, t: 18, b: 26 };
    const pts = series.flatMap((s) => s.points);
    let x0 = Math.min(...pts.map((p) => dayNum(p.x))), x1 = Math.max(...pts.map((p) => dayNum(p.x)));
    if (x0 === x1) { x0 -= 1; x1 += 1; }
    const ys = [...pts.map((p) => p.y), ...(opts.refLines || []).map((r) => r.y)].filter(isNum);
    let lo = opts.yMin ?? Math.min(...ys), hi = opts.yMax ?? Math.max(...ys);
    const padY = (hi - lo) * 0.08 || 1;
    if (opts.yMin == null) lo -= padY;
    if (opts.yMax == null) hi += padY;
    if (opts.yMin == null && Math.min(...ys) >= 0 && lo < 0) lo = 0;
    const nt = niceTicks(lo, hi, H > 180 ? 4 : 3);
    const sx = (n) => pad.l + ((n - x0) / (x1 - x0)) * (W - pad.l - pad.r);
    const sy = (v) => pad.t + (1 - (v - nt.min) / (nt.max - nt.min)) * (H - pad.t - pad.b);
    let svg = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(opts.label || 'Diagramm')}">`;
    svg += '<defs>' + series.map((s, i) => `<linearGradient id="g${i}${el.dataset.cid || ''}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${s.color}" stop-opacity=".28"/><stop offset="100%" stop-color="${s.color}" stop-opacity="0"/></linearGradient>`).join('') + '</defs>';
    for (const t of nt.ticks) svg += `<line class="grid" x1="${pad.l}" x2="${W - pad.r}" y1="${sy(t)}" y2="${sy(t)}"/><text class="axis" x="${pad.l - 6}" y="${sy(t) + 3.5}" text-anchor="end">${fmt(t, Math.abs(nt.ticks[1] - nt.ticks[0]) < 1 ? 1 : 0)}</text>`;
    // X-Achse
    const span = x1 - x0;
    if (span > 120) {
      let cur = fromDayNum(x0).slice(0, 7);
      const months = [];
      for (let n = x0; n <= x1; n++) { const m = fromDayNum(n).slice(0, 7); if (m !== cur || n === x0) { months.push({ n, m }); cur = m; } }
      const every = Math.ceil(months.length / Math.max(2, Math.floor(W / 70)));
      months.filter((_, i) => i % every === 0).forEach(({ n, m }) => { svg += `<text class="axis" x="${sx(n)}" y="${H - 8}" text-anchor="middle">${monthLabel(m)}</text>`; });
    } else {
      const count = Math.max(2, Math.min(6, Math.floor(W / 70)));
      for (let i = 0; i <= count; i++) { const n = Math.round(x0 + (span * i) / count); svg += `<text class="axis" x="${sx(n)}" y="${H - 8}" text-anchor="${i === 0 ? 'start' : i === count ? 'end' : 'middle'}">${fmtDate(fromDayNum(n), false)}</text>`; }
    }
    for (const r of opts.refLines || []) {
      if (!isNum(r.y)) continue;
      svg += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${sy(r.y)}" y2="${sy(r.y)}" stroke="${r.color || COLORS.muted}" stroke-dasharray="4 4" stroke-width="1"/><text class="axis" x="${W - pad.r}" y="${sy(r.y) - 4}" text-anchor="end" fill="${r.color || COLORS.muted}">${esc(r.label || '')}</text>`;
    }
    const markers = (opts.markers || []).filter((m) => { const n = dayNum(m.x); return n >= x0 && n <= x1; });
    for (const m of markers) {
      const x = sx(dayNum(m.x));
      svg += `<line x1="${x}" x2="${x}" y1="${pad.t - 6}" y2="${H - pad.b}" stroke="${m.color || COLORS.violet}" stroke-dasharray="3 3" stroke-width="1.2"/><circle cx="${x}" cy="${pad.t - 8}" r="4" fill="${m.color || COLORS.violet}"/>`;
    }
    series.forEach((s, i) => {
      const sp = [...s.points].sort((a, b) => a.x.localeCompare(b.x));
      const path = sp.map((p, j) => `${j ? 'L' : 'M'}${sx(dayNum(p.x)).toFixed(1)},${sy(p.y).toFixed(1)}`).join('');
      if (s.area) svg += `<path d="${path}L${sx(dayNum(sp[sp.length - 1].x))},${H - pad.b}L${sx(dayNum(sp[0].x))},${H - pad.b}Z" fill="url(#g${i}${el.dataset.cid || ''})"/>`;
      svg += `<path class="line" d="${path}" stroke="${s.color}" ${s.dashed ? 'stroke-dasharray="5 4"' : ''} stroke-width="${s.width || 2}"/>`;
      if (s.dots !== false && sp.length <= 90) for (const p of sp) svg += `<circle cx="${sx(dayNum(p.x))}" cy="${sy(p.y)}" r="${s.width ? 2 : 2.6}" fill="${s.color}"/>`;
    });
    svg += `<line class="guide" x1="0" x2="0" y1="${pad.t}" y2="${H - pad.b}" style="display:none"/>`;
    svg += `<rect class="hit" x="${pad.l}" y="0" width="${W - pad.l - pad.r}" height="${H}" fill="transparent"/></svg>`;
    el.innerHTML = svg;
    const tip = tooltip(el);
    const svgEl = el.querySelector('svg'), guide = el.querySelector('.guide');
    const xs = [...new Set([...pts.map((p) => dayNum(p.x)), ...markers.map((m) => dayNum(m.x))])].sort((a, b) => a - b);
    const onMove = (ev) => {
      const r = svgEl.getBoundingClientRect();
      const px = ((ev.clientX - r.left) / r.width) * W;
      let best = xs[0];
      for (const n of xs) if (Math.abs(sx(n) - px) < Math.abs(sx(best) - px)) best = n;
      const ds = fromDayNum(best);
      let html = `<b>${fmtDate(ds)}</b>`;
      for (const s of series) {
        const p = s.points.find((q) => q.x === ds);
        if (p) html += `<div><i style="background:${s.color}"></i>${esc(s.name)}: <b>${fmt(p.y, d)}${opts.unit || ''}</b>${p.note ? ` <span class="muted">${esc(p.note)}</span>` : ''}</div>`;
      }
      for (const m of markers.filter((q) => q.x === ds)) html += `<div class="tip-marker"><i style="background:${m.color || COLORS.violet}"></i>${esc(m.label)}</div>`;
      guide.style.display = '';
      guide.setAttribute('x1', sx(best)); guide.setAttribute('x2', sx(best));
      tip.show(html, (sx(best) / W) * r.width, (pad.t / H) * r.height + 10);
    };
    svgEl.addEventListener('pointermove', onMove);
    svgEl.addEventListener('pointerdown', onMove);
    svgEl.addEventListener('pointerleave', () => { tip.hide(); guide.style.display = 'none'; });
  });
}

/** Balkendiagramm. opts: { items:[{label,value,color,note}], decimals, unit, height, zeroBased } */
export function barChart(el, opts) {
  const d = opts.decimals ?? 1;
  attach(el, () => {
    const items = opts.items.filter((i) => isNum(i.value));
    if (!items.length) { el.innerHTML = `<div class="chart-empty">${esc(opts.empty || 'Keine Daten')}</div>`; return; }
    const W = Math.max(260, el.clientWidth || 320), H = opts.height || 190;
    const pad = { l: 38, r: 8, t: 14, b: 30 };
    const vals = items.map((i) => i.value);
    let lo = Math.min(0, ...vals), hi = Math.max(0, ...vals);
    if (opts.zeroBased === false) { lo = Math.min(...vals) * 0.95; hi = Math.max(...vals) * 1.02; }
    const nt = niceTicks(lo, hi, 4);
    const sy = (v) => pad.t + (1 - (v - nt.min) / (nt.max - nt.min)) * (H - pad.t - pad.b);
    const bw = (W - pad.l - pad.r) / items.length;
    let svg = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img">`;
    for (const t of nt.ticks) svg += `<line class="grid" x1="${pad.l}" x2="${W - pad.r}" y1="${sy(t)}" y2="${sy(t)}"/><text class="axis" x="${pad.l - 6}" y="${sy(t) + 3.5}" text-anchor="end">${fmt(t, 0)}</text>`;
    const base = sy(Math.max(nt.min, 0));
    const labelEvery = Math.ceil(items.length / Math.max(3, Math.floor(W / 46)));
    items.forEach((it, i) => {
      const x = pad.l + i * bw + bw * 0.15, w = bw * 0.7;
      const y = sy(it.value);
      svg += `<rect class="bar" data-i="${i}" x="${x}" y="${Math.min(y, base)}" width="${Math.max(1, w)}" height="${Math.max(1, Math.abs(base - y))}" rx="3" fill="${it.color || COLORS.accent}"/>`;
      if (i % labelEvery === 0) svg += `<text class="axis" x="${x + w / 2}" y="${H - 10}" text-anchor="middle">${esc(it.label)}</text>`;
    });
    svg += '</svg>';
    el.innerHTML = svg;
    const tip = tooltip(el);
    el.querySelectorAll('.bar').forEach((b) => {
      const show = () => {
        const it = items[+b.dataset.i];
        const r = el.querySelector('svg').getBoundingClientRect(), br = b.getBoundingClientRect();
        tip.show(`<b>${esc(it.full || it.label)}</b><div>${fmt(it.value, d)}${opts.unit || ''}${it.note ? ` <span class="muted">${esc(it.note)}</span>` : ''}</div>`, br.left - r.left + br.width / 2, br.top - r.top);
      };
      b.addEventListener('pointerenter', show);
      b.addEventListener('pointerdown', show);
      b.addEventListener('pointerleave', () => tip.hide());
    });
  });
}

/** Streudiagramm mit optionaler Regressionsgerade. opts: { points:[{x,y,label}], xLabel, yLabel, regression } */
export function scatterChart(el, opts) {
  attach(el, () => {
    const pts = opts.points.filter((p) => isNum(p.x) && isNum(p.y));
    if (!pts.length) { el.innerHTML = `<div class="chart-empty">${esc(opts.empty || 'Keine Daten')}</div>`; return; }
    const W = Math.max(260, el.clientWidth || 320), H = opts.height || 210;
    const pad = { l: 38, r: 12, t: 12, b: 34 };
    const xt = niceTicks(Math.min(...pts.map((p) => p.x)), Math.max(...pts.map((p) => p.x)), 4);
    const yt = niceTicks(Math.min(...pts.map((p) => p.y)), Math.max(...pts.map((p) => p.y)), 4);
    const sx = (v) => pad.l + ((v - xt.min) / (xt.max - xt.min)) * (W - pad.l - pad.r);
    const sy = (v) => pad.t + (1 - (v - yt.min) / (yt.max - yt.min)) * (H - pad.t - pad.b);
    let svg = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img">`;
    for (const t of yt.ticks) svg += `<line class="grid" x1="${pad.l}" x2="${W - pad.r}" y1="${sy(t)}" y2="${sy(t)}"/><text class="axis" x="${pad.l - 6}" y="${sy(t) + 3.5}" text-anchor="end">${fmt(t, 0)}</text>`;
    for (const t of xt.ticks) svg += `<text class="axis" x="${sx(t)}" y="${H - 18}" text-anchor="middle">${fmt(t, 0)}</text>`;
    svg += `<text class="axis" x="${(W + pad.l) / 2}" y="${H - 3}" text-anchor="middle">${esc(opts.xLabel || '')}</text>`;
    if (opts.regression && pts.length >= 3) {
      const lr = linreg(pts.map((p) => p.x), pts.map((p) => p.y));
      if (lr) svg += `<line x1="${sx(xt.min)}" y1="${sy(lr.intercept + lr.slope * xt.min)}" x2="${sx(xt.max)}" y2="${sy(lr.intercept + lr.slope * xt.max)}" stroke="${COLORS.amber}" stroke-dasharray="5 4" stroke-width="1.5"/>`;
    }
    pts.forEach((p, i) => { svg += `<circle class="dot" data-i="${i}" cx="${sx(p.x)}" cy="${sy(p.y)}" r="5" fill="${p.color || COLORS.accent}" fill-opacity=".75"/>`; });
    svg += '</svg>';
    el.innerHTML = svg;
    const tip = tooltip(el);
    el.querySelectorAll('.dot').forEach((c) => {
      const show = () => {
        const p = pts[+c.dataset.i];
        const r = el.querySelector('svg').getBoundingClientRect(), cr = c.getBoundingClientRect();
        tip.show(`${p.label ? `<b>${esc(p.label)}</b>` : ''}<div>${esc(opts.xLabel || 'x')}: ${fmt(p.x, opts.xDecimals ?? 1)}</div><div>${esc(opts.yLabel || 'y')}: ${fmt(p.y, 1)}</div>`, cr.left - r.left + 5, cr.top - r.top);
      };
      c.addEventListener('pointerenter', show);
      c.addEventListener('pointerdown', show);
      c.addEventListener('pointerleave', () => tip.hide());
    });
  });
}

export function sparkline(values, { width = 90, height = 26, color = COLORS.accent } = {}) {
  const v = values.filter(isNum);
  if (v.length < 2) return '';
  const lo = Math.min(...v), hi = Math.max(...v), span = hi - lo || 1;
  const pts = v.map((y, i) => `${((i / (v.length - 1)) * (width - 4) + 2).toFixed(1)},${(height - 3 - ((y - lo) / span) * (height - 6)).toFixed(1)}`);
  const last = pts[pts.length - 1].split(',');
  return `<svg class="spark" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" aria-hidden="true"><polyline points="${pts.join(' ')}" fill="none" stroke="${color}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${last[0]}" cy="${last[1]}" r="2.4" fill="${color}"/></svg>`;
}

export function ring(pct, { size = 120, stroke = 10, color = COLORS.accent, label = '', sub = '' } = {}) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(1, pct || 0));
  return `<svg class="ring" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" stroke="rgba(255,255,255,.08)" stroke-width="${stroke}" fill="none"/><circle class="ring-fg" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke="${color}" stroke-width="${stroke}" fill="none" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - p)}" transform="rotate(-90 ${size / 2} ${size / 2})"/><text x="50%" y="48%" text-anchor="middle" class="ring-label">${esc(label)}</text><text x="50%" y="66%" text-anchor="middle" class="ring-sub">${esc(sub)}</text></svg>`;
}
