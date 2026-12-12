// Small, honest charts: line charts for latency over time, horizontal bars for comparisons.
//   chart line   ->  x: 1 2 3 4      p50: 12 13 12 14      p99: 80 95 90 240 {err}
//   chart bar    ->  L1 cache reference: 1      Main memory: 100 {warn}
import { esc, textWidth, lines, svgOpen, niceStep, fmt, TONES } from './util';

interface Series { name: string; values: number[]; tone?: string }

function parse(code: string) {
  let xs: string[] = [];
  const series: Series[] = [];
  for (const { text } of lines(code)) {
    // Split at the last colon, so labels may contain colons ("HTTP/1.1: keep-alive: 120").
    const m = text.match(/^(.+)\s*:\s*([^:]+?)\s*(?:\{(\w+)\})?$/);
    if (!m) throw new Error(`chart: cannot read line "${text}"`);
    const name = m[1].trim(), vals = m[2].trim();
    if (name === 'x') { xs = vals.split(/\s+/); continue; }
    series.push({ name, values: vals.split(/\s+/).map(Number), tone: m[3] && TONES.has(m[3]) ? m[3] : undefined });
  }
  return { xs, series };
}

const fmtUnit = (v: number, unit: string) => {
  if (unit === 'ns') {
    if (v >= 1e9) return fmt(+(v / 1e9).toPrecision(3)) + ' s';
    if (v >= 1e6) return fmt(+(v / 1e6).toPrecision(3)) + ' ms';
    if (v >= 1e3) return fmt(+(v / 1e3).toPrecision(3)) + ' µs';
    return fmt(v) + ' ns';
  }
  return fmt(v) + (unit ? ' ' + unit : '');
};

export function renderChart(code: string, title = 'Chart', meta: Record<string, string | true> = {}): string {
  const type = meta.bar ? 'bar' : 'line';
  const { xs, series } = parse(code);
  const unit = typeof meta.unit === 'string' ? meta.unit : '';
  const log = meta.scale === 'log';
  return type === 'bar' ? bars(series, title, unit, log) : line(xs, series, title, unit, meta);
}

function bars(series: Series[], title: string, unit: string, log: boolean): string {
  const vals = series.map((s) => s.values[0]);
  const labelW = Math.max(...series.map((s) => textWidth(s.name, 13))) + 20;
  // The value label sits after the bar: keep room for the widest one so the longest bar never pushes it out.
  const valW = Math.max(...vals.map((v) => fmtUnit(v, unit).length)) * 7 + 16; // monospace, 11.5px
  const plotW = Math.max(300, Math.min(420, 640 - labelW - valW)), rowH = 30, W = labelW + plotW + valW, H = series.length * rowH + 12;
  const max = Math.max(...vals), min = Math.min(...vals.filter((v) => v > 0));
  const scale = (v: number) => (log ? (Math.log10(Math.max(v, min / 2)) - Math.log10(min / 2)) / (Math.log10(max) - Math.log10(min / 2)) : v / max) * plotW;
  let s = svgOpen(W, H, title, 'dg-chart dg-bars');
  series.forEach((sr, i) => {
    const y = 6 + i * rowH, v = sr.values[0], w = Math.max(3, scale(v));
    s += `<g class="bar${sr.tone ? ' tone-' + sr.tone : ''}"><text class="b-label" x="${labelW - 10}" y="${y + rowH / 2 + 4}" text-anchor="end">${esc(sr.name)}</text><rect x="${labelW}" y="${y + 5}" width="${w}" height="${rowH - 10}" rx="4"/><text class="b-val" x="${labelW + w + 7}" y="${y + rowH / 2 + 4}">${esc(fmtUnit(v, unit))}</text></g>`;
  });
  if (log) s += `<text class="note" x="${W - 4}" y="${H - 2}" text-anchor="end">log scale: each step right is ×10</text>`;
  return s + '</svg>';
}

function line(xs: string[], series: Series[], title: string, unit: string, meta: Record<string, string | true>): string {
  const n = Math.max(...series.map((s) => s.values.length));
  const labels = xs.length ? xs : Array.from({ length: n }, (_, i) => String(i + 1));
  const all = series.flatMap((s) => s.values);
  const maxV = Math.max(...all) * 1.08;
  const step = niceStep(maxV, 5);
  const top = Math.ceil(maxV / step) * step;
  const L = 52, T = 30, plotW = Number(meta.width) || 560, plotH = 220, legendH = 28;
  const W = L + plotW + 20, H = T + plotH + 34 + legendH;
  const X = (i: number) => L + (n === 1 ? plotW / 2 : (i / (n - 1)) * plotW);
  const Y = (v: number) => T + plotH - (v / top) * plotH;
  let s = svgOpen(W, H, title, 'dg-chart dg-line');
  for (let v = 0; v <= top + 1e-9; v += step) s += `<path class="grid" d="M${L},${Y(v)} H${L + plotW}"/><text class="ax-t" x="${L - 8}" y="${Y(v) + 4}" text-anchor="end">${fmt(v)}</text>`;
  // the y unit sits over the axis numbers; a long one starts at the left edge instead of running off it
  if (unit) s += textWidth(unit, 11) <= L - 10
    ? `<text class="unit" x="${L - 8}" y="${T - 16}" text-anchor="end">${esc(unit)}</text>`
    : `<text class="unit" x="4" y="${T - 16}">${esc(unit)}</text>`;
  const every = Math.ceil(n / 12);
  labels.forEach((lb, i) => { if (i % every === 0) s += `<text class="ax-t" x="${X(i)}" y="${T + plotH + 18}" text-anchor="middle">${esc(lb)}</text>`; });
  if (meta.x) s += `<text class="unit" x="${L + plotW}" y="${T + plotH + 32}" text-anchor="end">${esc(String(meta.x))}</text>`;
  series.forEach((sr, k) => {
    const pts = sr.values.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`);
    const cls = `series s${k}${sr.tone ? ' tone-' + sr.tone : ''}`;
    if (meta.area) s += `<path class="${cls} area" d="M${X(0)},${Y(0)} L${pts.join(' L')} L${X(sr.values.length - 1)},${Y(0)} Z"/>`;
    s += `<path class="${cls} ln" d="M${pts.join(' L')}"/>`;
    sr.values.forEach((v, i) => (s += `<circle class="${cls} dot" cx="${X(i)}" cy="${Y(v)}" r="3"><title>${esc(sr.name)} · ${esc(labels[i] ?? '')}: ${esc(fmtUnit(v, unit))}</title></circle>`));
  });
  let lx = L;
  series.forEach((sr, k) => {
    s += `<g class="legend series s${k}${sr.tone ? ' tone-' + sr.tone : ''}"><path class="ln" d="M${lx},${H - 10} h18"/><text x="${lx + 24}" y="${H - 6}">${esc(sr.name)}</text></g>`;
    lx += textWidth(sr.name, 12) + 50;
  });
  return s + '</svg>';
}
