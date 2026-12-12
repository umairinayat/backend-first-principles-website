// Shared helpers for build-time SVG diagrams.

export const esc = (s: unknown) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

// Approximate advance widths (in em) for IBM Plex Sans. Good enough to size boxes without a DOM.
const NARROW = new Set("ilj.,:;'|!`()[]{} ".split(''));
const SEMI = new Set('frtI-/"*'.split(''));
const WIDE = new Set('mwMW@%'.split(''));
export function textWidth(text: string, size = 13, opts: { mono?: boolean; bold?: boolean } = {}): number {
  if (opts.mono) return [...text].length * size * 0.6;
  let em = 0;
  for (const ch of text) {
    if (NARROW.has(ch)) em += 0.27;
    else if (SEMI.has(ch)) em += 0.36;
    else if (WIDE.has(ch)) em += 0.86;
    else if (/[A-Z]/.test(ch)) em += 0.66;
    else if (/[0-9]/.test(ch)) em += 0.58;
    else if (/[a-z]/.test(ch)) em += 0.53;
    else if (ch.charCodeAt(0) > 0x2000) em += 0.75; // arrows, symbols
    else em += 0.55;
  }
  return em * size * (opts.bold ? 1.05 : 1);
}

/** Deterministic short id, so markers and gradients don't clash between diagrams on one page. */
export function hashId(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return 'd' + (h >>> 0).toString(36);
}

/** Split a DSL source into trimmed, non-comment lines, keeping indentation info. */
export function lines(code: string): { text: string; indent: number; raw: string }[] {
  return code
    .replace(/\r/g, '')
    .split('\n')
    .map((raw) => ({ raw, text: raw.trim(), indent: raw.length - raw.trimStart().length }))
    .filter((l) => l.text && !l.text.startsWith('%%'));
}

/** "nice" axis step: 1, 2, 2.5 or 5 times a power of ten. */
export function niceStep(range: number, target = 6): number {
  const raw = range / target;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}

export const fmt = (n: number) => (Math.abs(n) >= 1000 ? n.toLocaleString('en-US') : String(+n.toFixed(2)));

/** Rounded orthogonal polyline as an SVG path. */
export function roundedPath(pts: { x: number; y: number }[], r = 8): string {
  if (pts.length < 2) return '';
  let d = `M${pts[0].x},${pts[0].y}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const p0 = pts[i - 1], p1 = pts[i], p2 = pts[i + 1];
    const d1 = Math.hypot(p1.x - p0.x, p1.y - p0.y), d2 = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    const rr = Math.min(r, d1 / 2, d2 / 2);
    const a = { x: p1.x - ((p1.x - p0.x) / d1) * rr, y: p1.y - ((p1.y - p0.y) / d1) * rr };
    const b = { x: p1.x + ((p2.x - p1.x) / d2) * rr, y: p1.y + ((p2.y - p1.y) / d2) * rr };
    d += ` L${a.x},${a.y} Q${p1.x},${p1.y} ${b.x},${b.y}`;
  }
  const last = pts[pts.length - 1];
  return d + ` L${last.x},${last.y}`;
}

/** Filled triangle arrowhead pointing from `from` to `to`, tip at `to`. */
export function arrowHead(from: { x: number; y: number }, to: { x: number; y: number }, size = 9, open = false, cls = 'dg-head'): string {
  const ang = Math.atan2(to.y - from.y, to.x - from.x);
  const a1 = ang + Math.PI - 0.42, a2 = ang + Math.PI + 0.42;
  const p1 = { x: to.x + size * Math.cos(a1), y: to.y + size * Math.sin(a1) };
  const p2 = { x: to.x + size * Math.cos(a2), y: to.y + size * Math.sin(a2) };
  if (open) return `<path class="${cls} open" d="M${p1.x.toFixed(1)},${p1.y.toFixed(1)} L${to.x},${to.y} L${p2.x.toFixed(1)},${p2.y.toFixed(1)}"/>`;
  return `<path class="${cls}" d="M${to.x},${to.y} L${p1.x.toFixed(1)},${p1.y.toFixed(1)} L${p2.x.toFixed(1)},${p2.y.toFixed(1)} Z"/>`;
}

export function svgOpen(w: number, h: number, title: string, extraClass = ''): string {
  const W = Math.ceil(w), H = Math.ceil(h);
  return `<svg class="dg-svg ${extraClass}" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" style="--w:${W}px;--ar:${(W / H).toFixed(3)}" role="img" aria-label="${esc(title)}" xmlns="http://www.w3.org/2000/svg"><title>${esc(title)}</title>`;
}

/** Parse `key=value key2="quoted value" flag` options from a fence meta string. */
export function parseMeta(meta: string): Record<string, string | true> {
  const out: Record<string, string | true> = {};
  const re = /(\w[\w-]*)(?:=(?:"([^"]*)"|'([^']*)'|(\S+)))?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(meta))) out[m[1]] = m[2] ?? m[3] ?? m[4] ?? true;
  return out;
}

export type Tone = 'neutral' | 'accent' | 'ok' | 'warn' | 'err' | 'info' | 'muted';
export const TONES = new Set(['neutral', 'accent', 'ok', 'warn', 'err', 'info', 'muted']);
