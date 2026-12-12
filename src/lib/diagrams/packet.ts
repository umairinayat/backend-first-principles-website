// Bit/byte layouts in the style of RFC diagrams: TCP headers, HTTP/2 frames, WebSocket frames…
//   0-15: Source port
//   16-31: Destination port
import { esc, textWidth, lines, svgOpen, TONES } from './util';

interface Field { a: number; b: number; label: string; tone?: string }

export function renderPacket(code: string, title = 'Packet layout', meta: Record<string, string | true> = {}): string {
  const fields: Field[] = lines(code).map(({ text }) => {
    const m = text.match(/^(\d+)(?:\s*-\s*(\d+))?\s*:\s*(.+?)\s*(?:\{(\w+)\})?$/);
    if (!m) throw new Error(`packet: cannot read line "${text}"`);
    return { a: +m[1], b: m[2] ? +m[2] : +m[1], label: m[3], tone: m[4] && TONES.has(m[4]) ? m[4] : undefined };
  });
  const per = Number(meta.bits) || 32;
  const unitName = meta.unit === 'byte' ? 'byte' : 'bit';
  const cell = per <= 16 ? 38 : 19.5, rowH = 40, top = 22, left = 34;
  const total = Math.max(...fields.map((f) => f.b)) + 1;
  const rows = Math.ceil(total / per);
  const W = left + per * cell + 6, H = top + rows * rowH + 6;
  let s = svgOpen(W, H, title, 'dg-packet');
  for (let i = 0; i < per; i++) if (per <= 16 || i % 4 === 0 || i === per - 1) s += `<text class="ruler" x="${left + i * cell + cell / 2}" y="14" text-anchor="middle">${i}</text>`;
  for (let r = 0; r < rows; r++) s += `<text class="ruler off" x="${left - 6}" y="${top + r * rowH + rowH / 2 + 4}" text-anchor="end">${r * per}</text>`;
  for (const f of fields) {
    for (let r = Math.floor(f.a / per); r <= Math.floor(f.b / per); r++) {
      const a = Math.max(f.a, r * per) - r * per, b = Math.min(f.b, r * per + per - 1) - r * per;
      const x = left + a * cell, w = (b - a + 1) * cell, y = top + r * rowH;
      const bits = f.b - f.a + 1;
      s += `<g class="field${f.tone ? ' tone-' + f.tone : ''}"><rect x="${x + 1}" y="${y + 1}" width="${w - 2}" height="${rowH - 2}" rx="4"/>`;
      const label = textWidth(f.label, 12) + 8 < w ? f.label : textWidth(f.label, 10) + 6 < w ? f.label : f.label.slice(0, Math.max(1, Math.floor(w / 7))) + '…';
      const small = textWidth(f.label, 12) + 8 >= w;
      s += `<text class="f-label${small ? ' sm' : ''}" x="${x + w / 2}" y="${y + rowH / 2 + (w > 60 ? 0 : 4)}" text-anchor="middle">${esc(label)}<title>${esc(f.label)} (${bits} ${unitName}${bits > 1 ? 's' : ''})</title></text>`;
      if (w > 60) s += `<text class="f-bits" x="${x + w / 2}" y="${y + rowH / 2 + 13}" text-anchor="middle">${bits} ${unitName}${bits > 1 ? 's' : ''}</text>`;
      s += '</g>';
    }
  }
  return s + '</svg>';
}
