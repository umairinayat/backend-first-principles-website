// Timelines: network waterfalls (DNS → TCP → TLS → TTFB), threads and event loops, deploy phases.
// Row syntax:  Label | 0-28 dns "28 ms", 40-90 io
// Marker:      mark 120 "deadline" {err}
import { esc, textWidth, lines, svgOpen, niceStep, fmt, TONES } from './util';

interface Seg { a: number; b: number; kind: string; label?: string }
interface Row { label: string; segs: Seg[]; sub?: string }
interface Mark { at: number; label: string; tone?: string }

function parse(code: string) {
  const rows: Row[] = [];
  const marks: Mark[] = [];
  for (const { text } of lines(code)) {
    let m: RegExpMatchArray | null;
    if ((m = text.match(/^mark\s+([\d.]+)\s*(?:"([^"]*)")?\s*(?:\{(\w+)\})?$/))) { marks.push({ at: +m[1], label: m[2] || '', tone: m[3] && TONES.has(m[3]) ? m[3] : undefined }); continue; }
    const [labelPart, segPart = ''] = text.split('|').map((s) => s.trim());
    const segs: Seg[] = [];
    for (const raw of segPart.split(/,(?=\s*[\d.]+\s*-)/)) {
      const s = raw.trim().match(/^([\d.]+)\s*-\s*([\d.]+)\s*([\w-]+)?\s*(?:"([^"]*)")?$/);
      if (s) segs.push({ a: +s[1], b: +s[2], kind: s[3] || 'cpu', label: s[4] });
      else if (raw.trim()) throw new Error(`timeline: cannot read segment "${raw}"`);
    }
    const lm = labelPart.match(/^(.*?)\s*\((.+)\)$/);
    rows.push({ label: lm ? lm[1] : labelPart, sub: lm ? lm[2] : undefined, segs });
  }
  return { rows, marks };
}

export function renderTimeline(code: string, title = 'Timeline', meta: Record<string, string | true> = {}): string {
  const { rows, marks } = parse(code);
  const unit = typeof meta.unit === 'string' ? meta.unit : 'ms';
  const end = Math.max(...rows.flatMap((r) => r.segs.map((s) => s.b)), ...marks.map((m) => m.at));
  // Calendar axes (unit="year") start at the first year and print 2010, not 2,010. from= overrides the start.
  const years = /year/i.test(unit);
  const first = Math.min(...rows.flatMap((r) => r.segs.map((s) => s.a)), ...marks.map((m) => m.at));
  const start = meta.from !== undefined ? Number(meta.from) : years ? first : Math.min(0, first);
  const num = years ? (v: number) => String(+v.toFixed(2)) : fmt;
  const labelW = Math.max(...rows.map((r) => Math.max(textWidth(r.label, 13, { bold: true }), r.sub ? textWidth(r.sub, 11) : 0))) + 26;
  // Lesson columns are ~640px wide: size the plot so the whole chart fits there unless width= is given.
  const plotW = Number(meta.width) || Math.max(360, Math.min(540, 664 - labelW - 24));
  const rowH = rows.some((r) => r.sub) ? 40 : 32, W = labelW + plotW + 24;
  const X = (v: number) => labelW + ((v - start) / (end - start || 1)) * plotW;
  // The unit sits on the axis line, left of the first tick, so the strip above the rows stays free for mark
  // labels. Too long for the label column: it goes top right as before.
  const unitW = textWidth(unit, 11), unitLow = unitW + 22 <= labelW - 6;
  // Mark labels sit right of their line, or left when the right is blocked (the edge, the unit, an earlier
  // label). When both sides are blocked the label moves up a line, and the chart grows to make room.
  const tiers: [number, number][][] = [unitLow ? [] : [[W - unitW - 12, W]]];
  const free = (a: number, b: number, t: number) => a >= 0 && b <= W && (tiers[t] || []).every(([c, d]) => b <= c || a >= d);
  const placed = new Map<Mark, { left: boolean; tier: number }>();
  for (const m of [...marks].sort((a, b) => a.at - b.at)) {
    if (!m.label) continue;
    const lw = textWidth(m.label, 11, { bold: true }) + 2, x = X(m.at);
    const right: [number, number] = [x + 5, x + 5 + lw], left: [number, number] = [x - 5 - lw, x - 5];
    let pick: { left: boolean; tier: number } | undefined;
    for (let t = 0; t < 3 && !pick; t++) {
      if (free(...right, t)) pick = { left: false, tier: t };
      else if (free(...left, t)) pick = { left: true, tier: t };
    }
    pick ??= { left: right[1] > W, tier: 0 }; // nothing fits: at least keep it inside the chart
    (tiers[pick.tier] ??= []).push(pick.left ? left : right);
    placed.set(m, pick);
  }
  const top = 30 + 14 * (tiers.length - 1), H = top + rows.length * rowH + 30;
  const step = niceStep(end - start, 7);
  let s = svgOpen(W, H, title, 'dg-timeline');
  // grid + axis
  for (let v = Math.ceil(start / step) * step; v <= end + 1e-9; v += step) {
    s += `<path class="grid" d="M${X(v)},${top - 6} V${H - 24}"/><text class="ax-t" x="${X(v)}" y="${H - 8}" text-anchor="middle">${num(v)}</text>`;
  }
  s += unitLow
    ? `<text class="unit" x="${labelW - 22}" y="${H - 8}" text-anchor="end">${esc(unit)}</text>`
    : `<text class="unit" x="${W - 4}" y="${top - 14}" text-anchor="end">${esc(unit)}</text>`;
  rows.forEach((r, i) => {
    const y = top + i * rowH;
    s += `<g class="row"><rect class="row-bg" x="0" y="${y}" width="${W}" height="${rowH}" rx="6"/>`;
    s += `<text class="r-label" x="12" y="${y + (r.sub ? rowH / 2 - 1 : rowH / 2 + 4.5)}">${esc(r.label)}</text>`;
    if (r.sub) s += `<text class="r-sub" x="12" y="${y + rowH / 2 + 13}">${esc(r.sub)}</text>`;
    const sorted = [...r.segs].sort((p, q) => p.a - q.a);
    for (const g of r.segs) {
      const x0 = X(g.a), x1 = Math.max(X(g.b), x0 + 2.5);
      const next = sorted.find((o) => o !== g && o.a >= g.b);
      const prev = [...sorted].reverse().find((o) => o !== g && o.b <= g.a);
      const room = (next ? X(next.a) : labelW + plotW + 20) - x1;
      const roomLeft = x0 - (prev ? X(prev.b) : labelW);
      const bh = rowH - 14;
      s += `<rect class="seg k-${esc(g.kind)}" x="${x0}" y="${y + 7}" width="${x1 - x0}" height="${bh}" rx="4"><title>${esc(r.label)}: ${num(g.a)}–${num(g.b)} ${esc(unit)}${g.label ? ' · ' + esc(g.label) : ''}</title></rect>`;
      if (g.label) {
        const tw = textWidth(g.label, 11.5);
        if (tw + 10 < x1 - x0) s += `<text class="seg-t in k-${esc(g.kind)}" x="${(x0 + x1) / 2}" y="${y + rowH / 2 + 4}" text-anchor="middle">${esc(g.label)}</text>`;
        // Outside the bar: right of it if that clears the next bar, else left of it if that clears the previous
        // one. With no room on either side the label stays in the tooltip.
        else if (tw + 8 <= room) s += `<text class="seg-t out" x="${x1 + 5}" y="${y + rowH / 2 + 4}">${esc(g.label)}</text>`;
        else if (tw + 8 <= roomLeft) s += `<text class="seg-t out" x="${x0 - 5}" y="${y + rowH / 2 + 4}" text-anchor="end">${esc(g.label)}</text>`;
      }
    }
    s += '</g>';
  });
  for (const m of [...marks].sort((a, b) => a.at - b.at)) {
    const pl = placed.get(m), x = X(m.at);
    // a raised label's line runs up to it
    const label = pl ? `<text x="${pl.left ? x - 5 : x + 5}" y="${top - 12 - 14 * pl.tier}"${pl.left ? ' text-anchor="end"' : ''}>${esc(m.label)}</text>` : '';
    s += `<g class="mark${m.tone ? ' tone-' + m.tone : ''}"><path d="M${x},${top - 8 - 14 * (pl?.tier || 0)} V${H - 24}"/>${label}</g>`;
  }
  return s + '</svg>';
}
