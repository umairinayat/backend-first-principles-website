// Sequence diagrams: participants with lifelines, messages with real payload details,
// notes, dividers, delays, UML fragments (loop/alt/opt/par) and timing brackets.
import { esc, textWidth, lines, arrowHead, svgOpen, TONES } from './util';
import { icon, family } from './icons';

interface Participant { id: string; label: string; kind?: string; sub?: string; w: number; x: number; col: number }
type Item =
  | { t: 'msg'; from: string; to: string; style: 'req' | 'reply' | 'async' | 'lost' | 'secure'; label: string; details: string[]; tone?: string }
  | { t: 'note'; over: string[]; side?: 'left' | 'right'; lines: string[]; tone?: string }
  | { t: 'divider'; label: string }
  | { t: 'delay'; label: string }
  | { t: 'space'; h: number }
  | { t: 'frag'; kind: string; label: string }
  | { t: 'else'; label: string }
  | { t: 'end' }
  | { t: 'bracket'; label: string }
  | { t: 'endbracket' };

const ARROW = /^([\w.-]+)\s*(-->|->>|->|~>|-x|=>)\s*([\w.-]+)\s*(?::\s*(.*))?$/;
const PART = /^(?:participant\s+|actor\s+)?([\w.-]+)\s*:\s*(.+?)\s*(?:\[([\w-]+)\])?\s*(?:\((.+)\))?$/;

function toneOf(s: string): { text: string; tone?: string } {
  const m = s.match(/\s*\{(\w+)\}\s*$/);
  if (m && TONES.has(m[1])) return { text: s.slice(0, m.index).trim(), tone: m[1] };
  return { text: s.trim() };
}

export function parseSequence(code: string) {
  const parts: Participant[] = [];
  const items: Item[] = [];
  const opts = { autonumber: false, mirror: false };
  const ensure = (id: string) => {
    if (!parts.find((p) => p.id === id)) parts.push({ id, label: id, w: 0, x: 0, col: parts.length });
  };
  const L = lines(code);
  for (let i = 0; i < L.length; i++) {
    const { text, indent } = L[i];
    let m: RegExpMatchArray | null;
    if (text === 'autonumber') { opts.autonumber = true; continue; }
    if (text === 'mirror') { opts.mirror = true; continue; }
    if ((m = text.match(ARROW))) {
      const [, from, arrow, to, rest = ''] = m;
      ensure(from); ensure(to);
      const { text: label, tone } = toneOf(rest);
      const details: string[] = [];
      while (L[i + 1] && L[i + 1].indent > indent && !ARROW.test(L[i + 1].text)) details.push(L[++i].raw.slice(indent).replace(/^\s{2,4}/, ''));
      const style = arrow === '-->' ? 'reply' : arrow === '~>' ? 'async' : arrow === '-x' ? 'lost' : arrow === '=>' ? 'secure' : 'req';
      items.push({ t: 'msg', from, to, style, label, details, tone: tone ?? (style === 'lost' ? 'err' : undefined) });
      continue;
    }
    if ((m = text.match(/^note\s+(over|left of|right of)\s+([\w.,\s-]+?)\s*:\s*(.*)$/i))) {
      const over = m[2].split(',').map((s) => s.trim());
      over.forEach(ensure);
      const { text: first, tone } = toneOf(m[3]);
      const ls = [first];
      while (L[i + 1] && L[i + 1].indent > indent && !ARROW.test(L[i + 1].text)) ls.push(L[++i].text);
      items.push({ t: 'note', over, side: m[1].startsWith('left') ? 'left' : m[1].startsWith('right') ? 'right' : undefined, lines: ls, tone });
      continue;
    }
    if ((m = text.match(/^==\s*(.*?)\s*==$/))) { items.push({ t: 'divider', label: m[1] }); continue; }
    if ((m = text.match(/^\.\.\.\s*(.*?)\s*(?:\.\.\.)?$/))) { items.push({ t: 'delay', label: m[1] }); continue; }
    if ((m = text.match(/^space(?:\s+(\d+))?$/))) { items.push({ t: 'space', h: +(m[1] || 14) }); continue; }
    if ((m = text.match(/^(loop|alt|opt|par|critical|break|region)\b\s*(.*)$/i))) { items.push({ t: 'frag', kind: m[1].toLowerCase(), label: m[2] }); continue; }
    if ((m = text.match(/^(else|and)\b\s*(.*)$/i))) { items.push({ t: 'else', label: m[2] }); continue; }
    if (text === 'end') { items.push({ t: 'end' }); continue; }
    if ((m = text.match(/^bracket\s+(.*)$/i))) { items.push({ t: 'bracket', label: m[1] }); continue; }
    if (/^end\s*bracket$/i.test(text) || text === 'endbracket') { items.push({ t: 'endbracket' }); continue; }
    if ((m = text.match(PART))) {
      const [, id, label, kind, sub] = m;
      const ex = parts.find((p) => p.id === id);
      const lbl = label.replace(/^"(.*)"$/, '$1');
      if (ex) Object.assign(ex, { label: lbl, kind, sub });
      else parts.push({ id, label: lbl, kind, sub, w: 0, x: 0, col: parts.length });
      continue;
    }
    throw new Error(`sequence: cannot read line "${text}"`);
  }
  return { parts, items, opts };
}

export function renderSequence(code: string, title = 'Sequence diagram'): string {
  const { parts, items, opts } = parseSequence(code);
  const byId = new Map(parts.map((p) => [p.id, p]));
  const LABEL = 13, DET = 11.2, LH_DET = 15.5;

  // ---- participant sizes
  for (const p of parts) {
    const iw = p.kind ? 22 : 0;
    p.w = Math.max(104, Math.max(textWidth(p.label, LABEL, { bold: true }) + iw, p.sub ? textWidth(p.sub, 11) : 0) + 30);
  }
  // ---- horizontal positions
  const x: number[] = [];
  parts.forEach((p, i) => { x[i] = i === 0 ? p.w / 2 : x[i - 1] + Math.max(150, (parts[i - 1].w + p.w) / 2 + 36); });
  const widen = (i: number, j: number, need: number) => {
    const have = x[j] - x[i];
    if (have >= need) return;
    const extra = (need - have) / (j - i);
    for (let k = i + 1; k < x.length; k++) x[k] += extra * Math.min(k - i, j - i);
  };
  let rightExtra = 0;
  for (const it of items) {
    if (it.t === 'msg') {
      const a = byId.get(it.from)!.col, b = byId.get(it.to)!.col;
      const lw = textWidth(it.label, LABEL, { bold: it.style !== 'reply' }) + (opts.autonumber ? 26 : 0);
      const dw = it.details.length ? Math.max(...it.details.map((d) => textWidth(d, DET, { mono: true }))) + 22 : 0;
      const need = Math.max(lw, dw) + 40;
      // A self-message loops out to the right, or to the left on the last lane, so it never widens the diagram
      // past its outer participants when there is a neighbour to borrow the gap from.
      if (a === b) { if (a + 1 < x.length) widen(a, a + 1, Math.max(lw, dw) + 70); else if (a > 0) widen(a - 1, a, Math.max(lw, dw) + 58); else rightExtra = Math.max(rightExtra, Math.max(lw, dw) + 60); }
      else widen(Math.min(a, b), Math.max(a, b), need);
    } else if (it.t === 'note' && !it.side && it.over.length > 1) {
      const cols = it.over.map((id) => byId.get(id)!.col);
      const w = Math.max(...it.lines.map((l) => textWidth(l, 12.5))) + 28;
      widen(Math.min(...cols), Math.max(...cols), w - 40);
    }
  }
  parts.forEach((p, i) => (p.x = x[i]));

  // ---- vertical layout
  let minX = Math.min(...parts.map((p) => p.x - p.w / 2)), maxX = Math.max(...parts.map((p) => p.x + p.w / 2)) + rightExtra;
  const headH = parts.some((p) => p.sub) ? 52 : 40;
  let y = headH + 26;
  const out: string[] = []; // messages, notes
  const back: string[] = []; // frames
  const frames: { kind: string; label: string; y0: number; cols: Set<number>; elses: { y: number; label: string }[]; depth: number; xl?: number; xr?: number }[] = [];
  const brackets: { label: string; y0: number; depth: number }[] = [];
  const bracketOut: { label: string; y0: number; y1: number; depth: number }[] = [];
  const delays: { y0: number; y1: number }[] = [];
  let n = 0;

  const touch = (cols: number[]) => frames.forEach((f) => cols.forEach((c) => f.cols.add(c)));

  for (const it of items) {
    if (it.t === 'msg') {
      const a = byId.get(it.from)!, b = byId.get(it.to)!;
      touch([a.col, b.col]);
      n++;
      const cls = `m m-${it.style}${it.tone ? ' tone-' + it.tone : ''}`;
      if (a === b && a.col === parts.length - 1 && a.col > 0) {
        // Last lane: mirror the loop to the left of the lifeline.
        y += 4;
        const tx = a.x - 44;
        out.push(`<g class="${cls}">`);
        if (opts.autonumber) out.push(num(a.x + 1, y + 8, n));
        out.push(`<text class="m-label" x="${tx}" y="${y + 12}" text-anchor="end">${esc(it.label)}</text>`);
        const reach = tx - Math.max(textWidth(it.label, LABEL, { bold: true }), ...it.details.map((d) => textWidth(d, DET, { mono: true }) + 22)) - 8;
        frames.forEach((f) => (f.xl = Math.min(f.xl ?? Infinity, reach)));
        let yy = y + 18;
        if (it.details.length) {
          const dw = Math.max(...it.details.map((d) => textWidth(d, DET, { mono: true }))) + 20;
          out.push(details(it.details, tx - dw + 10, yy, 'start', dw));
          yy += it.details.length * LH_DET + 10;
        }
        const top = y + 4, bot = Math.max(yy, y + 30);
        out.push(`<path class="m-line" d="M${a.x},${top} H${a.x - 26} V${bot} H${a.x - 5}"/>`);
        out.push(arrowHead({ x: a.x - 26, y: bot }, { x: a.x - 3, y: bot }, 8, it.style === 'reply' || it.style === 'async', 'm-head'));
        out.push('</g>');
        y = bot + 16;
        continue;
      }
      if (a === b) {
        const lx = a.x + 10;
        y += 4;
        out.push(`<g class="${cls}">`);
        if (opts.autonumber) out.push(num(a.x - 1, y + 8, n));
        out.push(`<text class="m-label" x="${lx + 34}" y="${y + 12}">${esc(it.label)}</text>`);
        let yy = y + 18;
        if (it.details.length) { out.push(details(it.details, lx + 34, yy, 'start')); yy += it.details.length * LH_DET + 10; }
        const top = y + 4, bot = Math.max(yy, y + 30);
        out.push(`<path class="m-line" d="M${a.x},${top} H${a.x + 26} V${bot} H${a.x + 5}"/>`);
        out.push(arrowHead({ x: a.x + 26, y: bot }, { x: a.x + 3, y: bot }, 8, it.style === 'reply' || it.style === 'async', 'm-head'));
        out.push('</g>');
        maxX = Math.max(maxX, lx + 34 + Math.max(textWidth(it.label, LABEL, { bold: true }), ...it.details.map((d) => textWidth(d, DET, { mono: true }) + 22)));
        frames.forEach((f) => (f.xr = Math.max(f.xr ?? -Infinity, lx + 34 + Math.max(textWidth(it.label, LABEL, { bold: true }), ...it.details.map((d) => textWidth(d, DET, { mono: true }) + 22)) + 8)));
        y = bot + 16;
        continue;
      }
      const left = Math.min(a.x, b.x), right = Math.max(a.x, b.x), mid = (left + right) / 2;
      y += 4;
      const labelY = y + 12;
      out.push(`<g class="${cls}">`);
      out.push(`<text class="m-label" x="${mid}" y="${labelY}" text-anchor="middle">${esc(it.label)}</text>`);
      let yy = labelY + 8;
      if (it.details.length) {
        const dw = Math.max(...it.details.map((d) => textWidth(d, DET, { mono: true }))) + 20;
        const dx = Math.max(left + 14, mid - dw / 2);
        out.push(details(it.details, dx + 10, yy + 2, 'start', dw));
        yy += it.details.length * LH_DET + 12;
      }
      const ay = yy + 8;
      const dir = b.x > a.x ? 1 : -1;
      const x1 = a.x + dir * 2, x2 = b.x - dir * 3;
      if (it.style === 'lost') {
        const xe = b.x - dir * 30;
        out.push(`<path class="m-line" d="M${x1},${ay} H${xe}"/>`);
        out.push(`<path class="m-x" d="M${xe - 6},${ay - 6} L${xe + 6},${ay + 6} M${xe - 6},${ay + 6} L${xe + 6},${ay - 6}"/>`);
      } else {
        out.push(`<path class="m-line" d="M${x1},${ay} H${x2}"/>`);
        out.push(arrowHead({ x: x1, y: ay }, { x: x2, y: ay }, 9, it.style === 'reply' || it.style === 'async', 'm-head'));
        if (it.style === 'secure') out.push(icon('lock', mid - 7, ay - 7, 14).replace('dg-ico', 'dg-ico m-lock'));
      }
      if (opts.autonumber) out.push(num(a.x + dir * 13, ay, n));
      out.push('</g>');
      y = ay + 16;
    } else if (it.t === 'note') {
      const cols = it.over.map((id) => byId.get(id)!);
      const tw = Math.max(...it.lines.map((l) => textWidth(l, 12.5))) + 26;
      let x0: number, w: number;
      if (it.side === 'left') { w = Math.min(Math.max(tw, 80), 240); x0 = cols[0].x - 12 - w; }
      else if (it.side === 'right') { w = Math.min(Math.max(tw, 80), 240); x0 = cols[0].x + 12; }
      else {
        const l = Math.min(...cols.map((c) => c.x)), r = Math.max(...cols.map((c) => c.x));
        w = Math.max(tw, r - l + 40);
        x0 = (l + r) / 2 - w / 2;
      }
      touch(cols.map((c) => c.col));
      const h = it.lines.length * 17 + 14;
      y += 4;
      out.push(`<g class="note${it.tone ? ' tone-' + it.tone : ''}"><rect x="${x0}" y="${y}" width="${w}" height="${h}" rx="6"/>`);
      it.lines.forEach((l, k) => out.push(`<text x="${x0 + w / 2}" y="${y + 19 + k * 17}" text-anchor="middle">${esc(l)}</text>`));
      out.push('</g>');
      minX = Math.min(minX, x0); maxX = Math.max(maxX, x0 + w);
      y += h + 14;
    } else if (it.t === 'divider') {
      y += 6;
      const lw = textWidth(it.label, 11.5, { bold: true }) + 22;
      out.push(`<g class="divider"><path d="M${minX - 6},${y + 10} H${maxX + 6}"/><rect x="${(minX + maxX) / 2 - lw / 2}" y="${y}" width="${lw}" height="20" rx="10"/><text x="${(minX + maxX) / 2}" y="${y + 14}" text-anchor="middle">${esc(it.label)}</text></g>`);
      y += 34;
    } else if (it.t === 'delay') {
      const y0 = y;
      y += 34;
      delays.push({ y0, y1: y });
      if (it.label) out.push(`<text class="delay-t" x="${(minX + maxX) / 2}" y="${y0 + 21}" text-anchor="middle">${esc(it.label)}</text>`);
    } else if (it.t === 'space') y += it.h;
    else if (it.t === 'frag') { y += 6; frames.push({ kind: it.kind, label: it.label, y0: y, cols: new Set(), elses: [], depth: frames.length }); y += 30; }
    else if (it.t === 'else') { const f = frames[frames.length - 1]; if (f) { y += 4; f.elses.push({ y, label: it.label }); y += 24; } }
    else if (it.t === 'end') {
      const f = frames.pop();
      if (!f) continue;
      y += 6;
      const cols = f.cols.size ? [...f.cols] : parts.map((p) => p.col);
      const pad = 22 + (frames.length ? 0 : 6) - f.depth * 0;
      const inner = 14 * (2 - Math.min(f.depth, 2));
      let l = Math.min(...cols.map((c) => parts[c].x - parts[c].w / 2)) - 4 + f.depth * 10 - inner + 10;
      let r = Math.max(...cols.map((c) => parts[c].x + parts[c].w / 2)) + 4 - f.depth * 10 + inner - 10;
      void pad;
      const tag = f.kind.toUpperCase();
      const tw = textWidth(tag, 10.5, { bold: true }) + 16;
      // The frame holds its self-messages and is wide enough for its own [label] and [else] labels. It grows
      // leftwards first, so a frame on the last lane does not widen the diagram.
      if (f.xl !== undefined) l = Math.min(l, f.xl);
      if (f.xr !== undefined) r = Math.max(r, f.xr);
      const labelNeed = Math.max(f.label ? tw + 8 + textWidth(`[${f.label}]`, 12) + 12 : tw + 12, ...f.elses.map((e) => (e.label ? textWidth(`[${e.label}]`, 12) + 24 : 0)));
      if (r - l < labelNeed) {
        const floor = Math.min(...parts.map((p) => p.x - p.w / 2)) - 4;
        const shift = Math.min(labelNeed - (r - l), Math.max(0, l - floor));
        l -= shift;
        r = Math.max(r, l + labelNeed);
      }
      { const outer = frames[frames.length - 1]; if (outer) { outer.xl = Math.min(outer.xl ?? Infinity, l - 10); outer.xr = Math.max(outer.xr ?? -Infinity, r + 10); } }
      let s = `<g class="frag frag-${f.kind}"><rect class="frag-box" x="${l}" y="${f.y0}" width="${r - l}" height="${y - f.y0}" rx="6"/>`;
      s += `<path class="frag-tag" d="M${l},${f.y0 + 6} a6,6 0 0 1 6,-6 H${l + tw} V${f.y0 + 14} L${l + tw - 7},${f.y0 + 21} H${l} Z"/>`;
      s += `<text class="frag-k" x="${l + 8}" y="${f.y0 + 14.5}">${tag}</text>`;
      if (f.label) s += `<text class="frag-l" x="${l + tw + 8}" y="${f.y0 + 15}">[${esc(f.label)}]</text>`;
      for (const e of f.elses) {
        s += `<path class="frag-sep" d="M${l},${e.y} H${r}"/>`;
        if (e.label) s += `<text class="frag-l" x="${l + 10}" y="${e.y + 16}">[${esc(e.label)}]</text>`;
      }
      back.push(s + '</g>');
      minX = Math.min(minX, l); maxX = Math.max(maxX, r);
      y += 12;
    } else if (it.t === 'bracket') brackets.push({ label: it.label, y0: y, depth: brackets.length });
    else if (it.t === 'endbracket') { const b = brackets.pop(); if (b) bracketOut.push({ ...b, y1: y - 6 }); }
  }
  const bottom = y + 6;

  // ---- lifelines (broken where a delay is)
  const life: string[] = [];
  for (const p of parts) {
    let d = '', from = headH;
    for (const dl of delays) { d += `M${p.x},${from} V${dl.y0} `; from = dl.y1; }
    d += `M${p.x},${from} V${bottom}`;
    life.push(`<path class="ln" d="${d}"/>`);
    for (const dl of delays) life.push(`<path class="ln ln-gap" d="M${p.x},${dl.y0} V${dl.y1}"/>`);
  }

  // ---- timing brackets on the right
  const bx = maxX + 18;
  const br = bracketOut.map((b) => {
    const xx = bx + b.depth * 14;
    const tw = textWidth(b.label, 12, { bold: true });
    maxX = Math.max(maxX, xx + 12 + tw + 6);
    return `<g class="bracket"><path d="M${xx - 6},${b.y0} H${xx} V${b.y1} H${xx - 6}"/><text x="${xx + 8}" y="${(b.y0 + b.y1) / 2 + 4}">${esc(b.label)}</text></g>`;
  });

  // ---- participant boxes
  const head = (yTop: number) =>
    parts
      .map((p) => {
        const iw = p.kind ? 22 : 0;
        const lw = textWidth(p.label, LABEL, { bold: true });
        const cx = p.x - (lw + iw) / 2;
        let s = `<g class="part fam-${family(p.kind)}"><rect x="${p.x - p.w / 2}" y="${yTop}" width="${p.w}" height="${headH}" rx="10"/>`;
        if (p.kind) s += icon(p.kind, cx, yTop + (p.sub ? 11 : 12), 16);
        s += `<text class="p-label" x="${cx + iw}" y="${yTop + (p.sub ? 22 : 25)}">${esc(p.label)}</text>`;
        if (p.sub) s += `<text class="p-sub" x="${p.x}" y="${yTop + 40}" text-anchor="middle">${esc(p.sub)}</text>`;
        return s + '</g>';
      })
      .join('');

  const PAD = 10;
  const vbX = minX - PAD, W = maxX - minX + PAD * 2;
  const H = bottom + (opts.mirror ? headH + 4 : 0) + PAD;
  const svg = svgOpen(W, H, title, 'dg-seq').replace(/viewBox="0 0 /, `viewBox="${vbX.toFixed(1)} 0 `);
  return (
    svg +
    `<g class="frags">${back.reverse().join('')}</g><g class="lifelines">${life.join('')}</g>${br.join('')}<g class="msgs">${out.join('')}</g>${head(0)}${opts.mirror ? head(bottom) : ''}</svg>`
  );

  function num(cx: number, cy: number, k: number) {
    return `<g class="num"><circle cx="${cx}" cy="${cy}" r="8.5"/><text x="${cx}" y="${cy + 3.6}" text-anchor="middle">${k}</text></g>`;
  }
  function details(ds: string[], x0: number, y0: number, _anchor: string, w?: number) {
    const width = w ?? Math.max(...ds.map((d) => textWidth(d, DET, { mono: true }))) + 20;
    let s = `<g class="det"><rect x="${x0 - 10}" y="${y0}" width="${width}" height="${ds.length * LH_DET + 8}" rx="5"/>`;
    ds.forEach((d, k) => {
      const m = d.match(/^([\w-]+:)(\s.*)?$/);
      const body = m ? `<tspan class="hk">${esc(m[1])}</tspan>${esc(m[2] ?? '')}` : esc(d);
      s += `<text x="${x0}" y="${y0 + 15 + k * LH_DET}" xml:space="preserve">${body}</text>`;
    });
    return s + '</g>';
  }
}
