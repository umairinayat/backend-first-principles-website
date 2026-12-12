// Layer stacks (OSI, request pipelines, storage hierarchies) and nested "onion" layers.
import { esc, textWidth, lines, svgOpen, arrowHead, TONES } from './util';

interface Layer { tag?: string; label: string; note?: string; tone?: string }

function parse(code: string): Layer[] {
  return lines(code).map(({ text }) => {
    let tone: string | undefined;
    const tm = text.match(/\s*\{(\w+)\}\s*$/);
    let t = text;
    if (tm && TONES.has(tm[1])) { tone = tm[1]; t = text.slice(0, tm.index).trim(); }
    const f = t.split('|').map((s) => s.trim());
    if (f.length >= 3) return { tag: f[0], label: f[1], note: f.slice(2).join(' | '), tone };
    if (f.length === 2) return { label: f[0], note: f[1], tone };
    return { label: f[0], tone };
  });
}

export function renderStack(code: string, title = 'Layers', meta: Record<string, string | true> = {}): string {
  const layers = parse(code);
  if (meta.variant === 'nested') return nested(layers, title, meta);
  const flow = meta.flow;
  const hasTag = layers.some((l) => l.tag);
  const rowH = 46, gap = 6, tagW = hasTag ? Math.max(44, ...layers.map((l) => (l.tag || '').length * 7.3 + 22)) : 0;
  const labelW = Math.max(...layers.map((l) => textWidth(l.label, 14, { bold: true }))) + 30;
  const noteW = Math.max(0, ...layers.map((l) => textWidth(l.note || '', 12.5))) + 24;
  const [down, up] = flow ? String(flow === true ? 'Sender|Receiver' : flow).split('|') : [];
  const side = flow ? 56 : 0;
  // The arrow labels sit above the stack, aligned to the outer edges, so they can be wider than their column.
  const capW = (t?: string) => (t ? textWidth(t.toUpperCase(), 11, { bold: true }) + t.length * 0.66 : 0);
  const W = Math.max(side * 2 + tagW + Math.max(labelW + noteW, 280), capW(down) + capW(up) + 40);
  const H = layers.length * (rowH + gap) - gap + (flow ? 26 : 0);
  let s = svgOpen(W, H, title, 'dg-stack');
  const top = flow ? 22 : 0;
  layers.forEach((l, i) => {
    const y = top + i * (rowH + gap);
    const x = side;
    const w = W - side * 2;
    s += `<g class="layer${l.tone ? ' tone-' + l.tone : ''}"><rect x="${x}" y="${y}" width="${w}" height="${rowH}" rx="9"/>`;
    if (hasTag) s += `<rect class="tag" x="${x}" y="${y}" width="${tagW}" height="${rowH}" rx="9"/><path class="tag-cut" d="M${x + tagW - 9},${y} h9 v${rowH} h-9"/><text class="tag-t" x="${x + tagW / 2}" y="${y + rowH / 2 + 4.5}" text-anchor="middle">${esc(l.tag || '')}</text>`;
    s += `<text class="l-label" x="${x + tagW + 16}" y="${y + rowH / 2 + 5}">${esc(l.label)}</text>`;
    if (l.note) s += `<text class="l-note" x="${x + w - 16}" y="${y + rowH / 2 + 4.5}" text-anchor="end">${esc(l.note)}</text>`;
    s += '</g>';
  });
  if (flow) {
    const y0 = top + 4, y1 = H - 8;
    s += `<g class="flow-arrow"><path d="M${side / 2},${y0} V${y1}"/>${arrowHead({ x: side / 2, y: y0 }, { x: side / 2, y: y1 }, 9)}<text x="4" y="13">${esc(down)}</text></g>`;
    if (up) s += `<g class="flow-arrow"><path d="M${W - side / 2},${y1} V${y0}"/>${arrowHead({ x: W - side / 2, y: y1 }, { x: W - side / 2, y: y0 }, 9)}<text x="${W - 4}" y="13" text-anchor="end">${esc(up)}</text></g>`;
  }
  return s + '</svg>';
}

function nested(layers: Layer[], title: string, meta: Record<string, string | true>): string {
  // Outermost first. Each layer wraps the next one, like middleware around a handler.
  const n = layers.length;
  const inset = 22, labelH = 30;
  const coreW = Math.max(220, textWidth(layers[n - 1].label, 15, { bold: true }) + 60, ...layers.map((l) => textWidth(l.note || '', 12) + 40));
  // A ring's label (left) and note (right) share one line, so each ring must be wide enough for both.
  const ringNeed = layers.slice(0, -1).map((l, i) => textWidth(l.label, 12.5, { bold: true }) + 0.3 * l.label.length + (l.note ? textWidth(l.note, 12.5) + 24 : 0) + 28 + 2 * i * inset + 4);
  const W = Math.max(coreW + inset * 2 * (n - 1) + 4, ...ringNeed);
  const coreH = 66 + (layers[n - 1].note ? 14 : 0);
  const H = coreH + (n - 1) * (labelH + inset) + 4;
  let s = svgOpen(W, H, title, 'dg-stack dg-nested');
  layers.forEach((l, i) => {
    const x = 2 + i * inset, y = 2 + i * labelH;
    const w = W - 4 - i * inset * 2, h = H - 4 - i * (labelH + inset);
    const core = i === n - 1;
    s += `<g class="ring${core ? ' core' : ''}${l.tone ? ' tone-' + l.tone : ''}" style="--i:${i}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${16 - Math.min(i, 3) * 2}"/>`;
    if (core) {
      s += `<text class="l-label" x="${x + w / 2}" y="${y + h / 2 + (l.note ? -2 : 5)}" text-anchor="middle">${esc(l.label)}</text>`;
      if (l.note) s += `<text class="l-note" x="${x + w / 2}" y="${y + h / 2 + 16}" text-anchor="middle">${esc(l.note)}</text>`;
    } else {
      s += `<text class="l-label sm" x="${x + 14}" y="${y + 20}">${esc(l.label)}</text>`;
      if (l.note) s += `<text class="l-note" x="${x + w - 14}" y="${y + 20}" text-anchor="end">${esc(l.note)}</text>`;
    }
    s += '</g>';
  });
  if (meta.arrows) {
    s += `<g class="onion-arrows"><path d="M${W / 2 - 40},4 V${H - 4}"/><path d="M${W / 2 + 40},${H - 4} V4"/></g>`;
  }
  return s + '</svg>';
}
