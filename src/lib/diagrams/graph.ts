// Architecture / flow / state diagrams, laid out by ELK (Eclipse Layout Kernel) at build time.
import ELK from 'elkjs/lib/elk.bundled.js';
import { esc, textWidth, lines, arrowHead, svgOpen, roundedPath, TONES } from './util';
import { icon, family, iconName } from './icons';

interface GNode { order?: number; id: string; label: string; kind?: string; sub?: string; tone?: string; parent?: string; w: number; h: number; shape: string }
interface GGroup { order?: number; id: string; label: string; kind?: string; tone?: string; parent?: string }
interface GEdge { id: string; from: string; to: string; style: string; label?: string; tone?: string; main?: boolean }

const NODE = /^([\w.-]+)\s*:\s*(.+?)\s*(?:\[([\w-]+)\])?\s*(?:\((.+?)\))?\s*(?:\{(\w+)\})?$/;
const EDGE = /^([\w.,\s-]+?)\s*(<->|-->|->|~>|\.\.>|-x|=>|---)\s*([\w.,\s-]+?)\s*(?::\s*(.*?))?\s*(?:\{(\w+)\})?$/;
const GROUP = /^group\s+(?:([\w.-]+)\s+)?"([^"]*)"\s*(?:\[([\w-]+)\])?\s*(?:\{(\w+)\})?\s*\{$/;

export function parseGraph(code: string, mode: 'arch' | 'flow' | 'state') {
  const nodes = new Map<string, GNode>();
  const groups = new Map<string, GGroup>();
  const edges: GEdge[] = [];
  const stack: string[] = [];
  let direction = mode === 'state' ? 'RIGHT' : mode === 'flow' ? 'DOWN' : 'RIGHT';
  let explicitDir = false;
  let animate = false;
  let gid = 0;
  let order = 0;
  const sizeOf = (n: GNode) => {
    const k = iconName(n.kind);
    if (n.kind === 'start' || n.kind === 'end') { n.w = n.h = 22; n.shape = n.kind; return; }
    if (n.kind === 'decision') { const w = textWidth(n.label, 12.5, { bold: true }) + 54; n.w = Math.max(110, w); n.h = 64; n.shape = 'diamond'; return; }
    const iw = k ? 24 : 0;
    const lw = textWidth(n.label, 13, { bold: true });
    const sw = n.sub ? textWidth(n.sub, 11) : 0;
    n.w = Math.max(mode === 'state' ? 86 : 104, Math.max(lw + iw, sw) + 30);
    n.h = n.sub ? 52 : 38;
    n.shape = mode === 'state' || n.kind === 'state' ? 'pill' : k === 'db' ? 'cylinder' : k === 'queue' || k === 'stream' ? 'queue' : 'box';
    if (n.shape === 'cylinder') n.h += 12;
    if (n.shape === 'queue') n.w += 26; // room for the slot marks on the right
  };
  const ensure = (id: string) => {
    if (!nodes.has(id) && !groups.has(id)) { const n: GNode = { order: order++, id, label: id, parent: stack[stack.length - 1], w: 0, h: 0, shape: 'box' }; sizeOf(n); nodes.set(id, n); }
  };
  for (const { text } of lines(code)) {
    let m: RegExpMatchArray | null;
    if ((m = text.match(/^direction\s+(right|left|down|up|lr|rl|tb|td|bt)$/i))) {
      const d = m[1].toLowerCase();
      direction = { right: 'RIGHT', lr: 'RIGHT', left: 'LEFT', rl: 'LEFT', down: 'DOWN', tb: 'DOWN', td: 'DOWN', up: 'UP', bt: 'UP' }[d]!;
      explicitDir = true;
      continue;
    }
    if (text === 'animate') { animate = true; continue; }
    if ((m = text.match(GROUP))) {
      const id = m[1] || `g${++gid}`;
      groups.set(id, { order: order++, id, label: m[2], kind: m[3], tone: m[4], parent: stack[stack.length - 1] });
      stack.push(id);
      continue;
    }
    if (text === '}') { stack.pop(); continue; }
    if ((m = text.match(EDGE)) && !/^[\w.-]+\s*:/.test(text)) {
      const froms = m[1].split(',').map((s) => s.trim()).filter(Boolean);
      const tos = m[3].split(',').map((s) => s.trim()).filter(Boolean);
      const style = { '->': 'solid', '-->': 'dashed', '~>': 'async', '..>': 'async', '<->': 'both', '-x': 'blocked', '=>': 'secure', '---': 'line' }[m[2]]!;
      // "a, b, c -> d: label" draws three edges but one label, on the middle edge, so the fan reads as one flow.
      const pairs = froms.flatMap((f) => tos.map((t) => [f, t] as const));
      const labelAt = Math.floor((pairs.length - 1) / 2);
      pairs.forEach(([f, t], i) => {
        ensure(f); ensure(t);
        // {main} marks the main path: ELK keeps those edges straight, so side branches hang off a clean spine.
        edges.push({ id: `e${edges.length}`, from: f, to: t, style, label: (i === labelAt && m[4]) || undefined, main: m[5] === 'main', tone: m[5] && TONES.has(m[5]) ? m[5] : style === 'blocked' ? 'err' : undefined });
      });
      continue;
    }
    if ((m = text.match(NODE))) {
      const [, id, label, kind, sub, tone] = m;
      const prev = nodes.get(id);
      const n: GNode = { order: prev?.order ?? order++, id, label: label.replace(/^"(.*)"$/, '$1'), kind, sub, tone, parent: stack[stack.length - 1], w: 0, h: 0, shape: 'box' };
      sizeOf(n);
      nodes.set(id, n);
      continue;
    }
    throw new Error(`graph: cannot read line "${text}"`);
  }
  return { nodes, groups, edges, direction, explicitDir, animate };
}

const elk = new ELK();

/**
 * ELK starts every edge drawn from a group at one corner of the group's border, so they all seem to come from
 * the first child. Move each one along the border towards its target (keeping them at least 14px apart) and
 * re-bend its first leg. Handles the usual shapes: a straight leg, or out–across–in. Edges into a group are
 * handled the same way at their last leg.
 */
function spreadGroupEdges(gid: string, box: { x: number; y: number; w: number; h: number }, allEdges: any[]) {
  type P = { x: number; y: number };
  // pts always run from the group's border outwards; sec is written back when we are done
  const ends: { sec: any; pts: P[]; atStart: boolean; vertical: boolean }[] = [];
  for (const e of allEdges) {
    const sec = e.sections?.length === 1 ? e.sections[0] : undefined;
    if (!sec) continue;
    const pts: P[] = [sec.startPoint, ...(sec.bendPoints || []), sec.endPoint];
    for (const atStart of [true, false]) {
      if ((atStart ? e.sources?.[0] : e.targets?.[0]) !== gid) continue;
      const p = atStart ? pts[0] : pts[pts.length - 1];
      const onH = Math.abs(p.y - box.y) < 1 || Math.abs(p.y - (box.y + box.h)) < 1;
      const onV = Math.abs(p.x - box.x) < 1 || Math.abs(p.x - (box.x + box.w)) < 1;
      if (onH === onV) continue;
      ends.push({ sec, pts: atStart ? pts : [...pts].reverse(), atStart, vertical: onH });
    }
  }
  for (const vertical of [true, false]) {
    const list = ends.filter((d) => d.vertical === vertical);
    if (!list.length) continue;
    const a: 'x' | 'y' = vertical ? 'x' : 'y'; // along the border
    const b: 'x' | 'y' = vertical ? 'y' : 'x'; // away from it
    const lo = box[a] + 16, hi = box[a] + (vertical ? box.w : box.h) - 16, GAP = 14;
    // Edges whose target lies within the border's span go straight to it. Edges heading off to the side
    // take the nearest end of the border, stepping aside for the straight ones.
    const want = list.map((d) => ({ d, t: d.pts[d.pts.length - 1][a], v: 0 }));
    const straight = want.filter((w) => w.t >= lo && w.t <= hi).sort((p, q) => p.t - q.t);
    straight.forEach((w, i) => (w.v = i ? Math.max(w.t, straight[i - 1].v + GAP) : w.t));
    const taken = straight.map((w) => w.v);
    for (const w of want.filter((x) => x.t < lo).sort((p, q) => q.t - p.t)) {
      let v = lo;
      while (taken.some((u) => Math.abs(u - v) < GAP)) v = Math.min(...taken.filter((u) => Math.abs(u - v) < GAP)) - GAP;
      if (v < box[a] + 8) { v = lo; while (taken.some((u) => Math.abs(u - v) < GAP)) v += GAP; }
      w.v = v; taken.push(v);
    }
    for (const w of want.filter((x) => x.t > hi).sort((p, q) => p.t - q.t)) {
      let v = hi;
      while (taken.some((u) => Math.abs(u - v) < GAP)) v = Math.max(...taken.filter((u) => Math.abs(u - v) < GAP)) + GAP;
      if (v > hi + 8) { v = hi; while (taken.some((u) => Math.abs(u - v) < GAP)) v -= GAP; }
      w.v = v; taken.push(v);
    }
    const at = (v: number, w: number): P => (a === 'x' ? { x: v, y: w } : { x: w, y: v });
    for (const { d, v } of want) {
      const pts = d.pts, end = pts[pts.length - 1];
      let next: P[] | undefined;
      if (pts.length === 2 && Math.abs(pts[0][a] - end[a]) < 1) {
        // a straight leg stays straight when the new spot lines up with the target; otherwise it gets a dog-leg
        if (Math.abs(v - end[a]) < 1) next = [at(v, pts[0][b]), end];
        else { const mid = (pts[0][b] + end[b]) / 2; next = [at(v, pts[0][b]), at(v, mid), at(end[a], mid), end]; }
      } else if (pts.length >= 4 && Math.abs(pts[0][a] - pts[1][a]) < 1 && Math.abs(pts[1][b] - pts[2][b]) < 1) {
        // out, across, then on: slide the first leg, and drop the dog-leg when it lines up with the leg after it
        next = Math.abs(v - pts[2][a]) < 1 ? [at(v, pts[0][b]), ...pts.slice(3)] : [at(v, pts[0][b]), at(v, pts[1][b]), ...pts.slice(2)];
      }
      if (!next) continue;
      const fixed = d.atStart ? next : next.reverse();
      d.sec.startPoint = fixed[0];
      d.sec.bendPoints = fixed.slice(1, -1);
      d.sec.endPoint = fixed[fixed.length - 1];
    }
  }
}

export async function renderGraph(code: string, title = 'Diagram', mode: 'arch' | 'flow' | 'state' = 'arch', dirOverride?: string): Promise<string> {
  const parsed = parseGraph(code, mode);
  const { nodes, groups, edges, animate } = parsed;
  const direction = dirOverride ?? parsed.direction;
  const LABEL_H = 18;
  const labelW = (e: GEdge) => textWidth(e.label || '', 11.5) + 14 + (e.style === 'secure' ? 15 : 0);
  // Left-to-right layouts: ELK would give every edge label its own layer, which roughly doubles the
  // width. Instead we widen the gap between layers to fit the longest label and place labels ourselves.
  const ownLabels = direction === 'RIGHT' || direction === 'LEFT';
  const maxLabel = Math.max(0, ...edges.filter((e) => e.label).map(labelW));
  const betweenLayers = ownLabels ? Math.max(mode === 'state' ? 60 : 56, maxLabel + 34) : mode === 'flow' ? 46 : 64;
  const spacing = {
    'elk.layered.spacing.nodeNodeBetweenLayers': String(betweenLayers),
    'elk.spacing.nodeNode': '30',
    'elk.spacing.edgeNode': '18',
    'elk.spacing.edgeEdge': mode === 'state' ? '18' : '12',
    'elk.spacing.edgeLabel': '4',
    'elk.layered.spacing.edgeNodeBetweenLayers': '18',
    'elk.layered.spacing.edgeEdgeBetweenLayers': '12',
  };
  // Children keep the order they were written in: ELK uses it to break ties and keep the layout stable.
  const kids = (parent?: string): any[] => [
    ...[...groups.values()].filter((g) => g.parent === parent).map((g) => ({
      order: g.order,
      id: g.id,
      // The label is drawn by us in the top padding. Passing it to ELK as a node label makes ELK reserve
      // a strip beside the children in vertical layouts; a minimum width is all the label needs.
      layoutOptions: {
        ...spacing,
        'elk.padding': '[top=38,left=18,bottom=18,right=18]',
        'elk.nodeSize.constraints': '[MINIMUM_SIZE]',
        'elk.nodeSize.minimum': `(${Math.ceil(textWidth(g.label.toUpperCase(), 11.5, { bold: true }) + g.label.length * 0.46 + (g.kind ? 48 : 30))}, 60)`,
      },
      children: kids(g.id),
    })),
    ...[...nodes.values()].filter((n) => n.parent === parent).map((n) => ({ order: n.order, id: n.id, width: n.w, height: n.h })),
  ].sort((a, b) => a.order - b.order).map(({ order: _, ...c }) => c);
  const graph = {
    id: 'root',
    layoutOptions: {
      'elk.algorithm': 'layered',
      'elk.direction': direction,
      'elk.edgeRouting': 'ORTHOGONAL',
      'elk.hierarchyHandling': 'INCLUDE_CHILDREN',
      'elk.json.edgeCoords': 'ROOT',
      'elk.json.shapeCoords': 'ROOT',
      ...spacing,
      'elk.layered.cycleBreaking.strategy': 'DEPTH_FIRST',
      'elk.layered.nodePlacement.strategy': 'NETWORK_SIMPLEX',
      'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
      'elk.layered.crossingMinimization.forceNodeModelOrder': 'false',
      'elk.edgeLabels.inline': 'false',
      'elk.layered.edgeLabels.sideSelection': 'SMART_UP',
      'elk.padding': '[top=8,left=8,bottom=8,right=8]',
    },
    children: kids(undefined),
    edges: edges.map((e) => ({
      id: e.id,
      ...(e.main ? { layoutOptions: { 'elk.layered.priority.straightness': '20', 'elk.layered.priority.direction': '20' } } : {}),
      sources: [e.from],
      targets: [e.to],
      labels: e.label && !ownLabels ? [{ text: e.label, width: labelW(e), height: LABEL_H }] : [],
    })),
  };
  const res: any = await elk.layout(graph as any);

  type Box0 = { x: number; y: number; w: number; h: number };
  const pos = new Map<string, { x: number; y: number; w: number; h: number; label?: any }>();
  const walk = (n: any) => { for (const c of n.children || []) { pos.set(c.id, { x: c.x, y: c.y, w: c.width, h: c.height, label: c.labels?.[0] }); walk(c); } };
  walk(res);

  const depthOf = (g: GGroup): number => (g.parent ? 1 + depthOf(groups.get(g.parent)!) : 0);
  // ELK puts a group's border where its edges leave it, often a whole layer gap past the last child, which
  // shows as an empty band inside the box. Trim each group (innermost first) to what it holds: its children,
  // and the edges and edge labels that stay inside it. Edges drawn to or from the group itself are moved onto
  // the new border.
  {
    const parentOf = (id: string) => nodes.get(id)?.parent ?? groups.get(id)?.parent;
    const inside = (id: string, gid: string): boolean => { for (let p = parentOf(id); p; p = groups.get(p)?.parent) if (p === gid) return true; return false; };
    const allEdges: any[] = [];
    const gather = (n: any) => { for (const e of n.edges || []) allEdges.push(e); for (const c of n.children || []) gather(c); };
    gather(res);
    for (const g of [...groups.values()].sort((a, b) => depthOf(b) - depthOf(a))) {
      const p = pos.get(g.id);
      if (!p) continue;
      const boxes: Box0[] = [...nodes.values(), ...groups.values()].filter((c) => c.parent === g.id).map((c) => pos.get(c.id)!).filter(Boolean);
      for (const e of allEdges) {
        const src = edges.find((x) => x.id === e.id);
        if (!src || !inside(src.from, g.id) || !inside(src.to, g.id)) continue;
        for (const sec of e.sections || []) for (const pt of [sec.startPoint, ...(sec.bendPoints || []), sec.endPoint]) boxes.push({ x: pt.x, y: pt.y, w: 0, h: 0 });
        for (const l of e.labels || []) if (l.x !== undefined) boxes.push({ x: l.x, y: l.y, w: l.width, h: l.height });
      }
      if (!boxes.length) continue;
      const x1 = Math.min(...boxes.map((b) => b.x)) - 18, y1 = Math.min(...boxes.map((b) => b.y)) - 38;
      const x2 = Math.max(...boxes.map((b) => b.x + b.w)) + 18, y2 = Math.max(...boxes.map((b) => b.y + b.h)) + 18;
      const minW = Math.ceil(textWidth(g.label.toUpperCase(), 11.5, { bold: true }) + g.label.length * 0.46 + (g.kind ? 48 : 30));
      let nx = Math.max(p.x, x1), nr = Math.min(p.x + p.w, x2);
      if (nr - nx < minW) { const grow = minW - (nr - nx); nx = Math.max(p.x, nx - grow / 2); nr = Math.min(p.x + p.w, nx + minW); }
      const ny = Math.max(p.y, y1), nb = Math.min(p.y + p.h, y2);
      pos.set(g.id, { ...p, x: nx, y: ny, w: nr - nx, h: nb - ny });
      // An endpoint on the old border moves straight across to the new one, which keeps its segment orthogonal.
      const snap = (pt: { x: number; y: number }) => {
        if (Math.abs(pt.y - (p.y + p.h)) < 1) pt.y = nb; else if (Math.abs(pt.y - p.y) < 1) pt.y = ny;
        else if (Math.abs(pt.x - (p.x + p.w)) < 1) pt.x = nr; else if (Math.abs(pt.x - p.x) < 1) pt.x = nx;
      };
      for (const e of allEdges) {
        const src = edges.find((x) => x.id === e.id);
        const secs = e.sections || [];
        if (!src || !secs.length) continue;
        if (src.from === g.id) snap(secs[0].startPoint);
        if (src.to === g.id) snap(secs[secs.length - 1].endPoint);
      }
      spreadGroupEdges(g.id, { x: nx, y: ny, w: nr - nx, h: nb - ny }, allEdges);
    }
  }

  const W = res.width;
  let H = res.height;
  const parts: string[] = [];
  // groups, outermost first
  for (const g of [...groups.values()].sort((a, b) => depthOf(a) - depthOf(b))) {
    const p = pos.get(g.id)!;
    parts.push(`<g class="grp depth-${depthOf(g)}${g.tone ? ' tone-' + g.tone : ''}"><rect x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" rx="12"/>`);
    const ik = iconName(g.kind);
    if (ik) parts.push(icon(g.kind, p.x + 12, p.y + 10, 14));
    parts.push(`<text class="grp-l" x="${p.x + (ik ? 32 : 14)}" y="${p.y + 21}">${esc(g.label)}</text></g>`);
  }
  // edges
  const resEdges: any[] = [];
  const collect = (n: any) => { for (const e of n.edges || []) resEdges.push(e); for (const c of n.children || []) collect(c); };
  collect(res);
  const edgeSvg: string[] = [], labelSvg: string[] = [];
  type Box = { x: number; y: number; w: number; h: number };
  const hit = (a: Box, b: Box, pad = 3) => a.x < b.x + b.w + pad && b.x < a.x + a.w + pad && a.y < b.y + b.h + pad && b.y < a.y + a.h + pad;
  const nodeBoxes: Box[] = [...nodes.keys()].map((id) => pos.get(id)!).filter(Boolean);
  const placed: Box[] = [];
  /** Put a label on the edge's longest horizontal run, sliding it along until it clears nodes and other labels. */
  const placeLabel = (pts: { x: number; y: number }[], w: number): Box => {
    const segs = pts.slice(1).map((p, i) => ({ a: pts[i], b: p }))
      .map((s) => ({ ...s, horiz: Math.abs(s.a.y - s.b.y) < 0.5, len: Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y) }))
      .sort((s, t) => Number(t.horiz) - Number(s.horiz) || t.len - s.len);
    // Tier 0 sits on the line; tiers 1 and 2 sit just beside it (used when parallel edges crowd the line).
    const cands: Box[] = [];
    for (const tier of [0, 1, 2]) for (const s of segs) {
      const minX = Math.min(s.a.x, s.b.x), maxX = Math.max(s.a.x, s.b.x);
      const minY = Math.min(s.a.y, s.b.y), maxY = Math.max(s.a.y, s.b.y);
      if (s.horiz) {
        const y = s.a.y - LABEL_H / 2 + (tier === 1 ? -(LABEL_H / 2 + 3) : tier === 2 ? LABEL_H / 2 + 3 : 0);
        for (const cx of [(minX + maxX) / 2, minX + 6 + w / 2, maxX - 6 - w / 2, minX + (maxX - minX) / 3, minX + (2 * (maxX - minX)) / 3]) cands.push({ x: cx - w / 2, y, w, h: LABEL_H });
      } else {
        const x = s.a.x - w / 2 + (tier === 1 ? w / 2 + 5 : tier === 2 ? -(w / 2 + 5) : 0);
        for (const cy of [(minY + maxY) / 2, minY + 4 + LABEL_H / 2, maxY - 4 - LABEL_H / 2]) cands.push({ x, y: cy - LABEL_H / 2, w, h: LABEL_H });
      }
    }
    const best = cands.find((c) => !nodeBoxes.some((n) => hit(c, n)) && !placed.some((p) => hit(c, p, 2)))
      ?? cands.find((c) => !nodeBoxes.some((n) => hit(c, n))) ?? cands[0];
    placed.push(best);
    return best;
  };
  const labelBox = (e: GEdge, lb: Box) => {
    const secure = e.style === 'secure';
    let s = `<g class="e-label${e.tone ? ' tone-' + e.tone : ''}${secure ? ' e-secure' : ''}"><rect x="${lb.x}" y="${lb.y}" width="${lb.w}" height="${lb.h}" rx="9"/>`;
    if (secure) s += icon('lock', lb.x + 6, lb.y + 3, 12).replace('dg-ico', 'dg-ico m-lock');
    s += `<text x="${lb.x + (secure ? 15 : 0) + (lb.w - (secure ? 15 : 0)) / 2}" y="${lb.y + 12.8}" text-anchor="middle">${esc(e.label!)}</text></g>`;
    return s;
  };
  for (const re of resEdges) {
    const e = edges.find((x) => x.id === re.id)!;
    const sec = re.sections?.[0];
    if (!sec) continue;
    const pts = [sec.startPoint, ...(sec.bendPoints || []), sec.endPoint];
    const cls = `edge e-${e.style}${e.tone ? ' tone-' + e.tone : ''}${animate && e.style !== 'line' ? ' flowing' : ''}`;
    let s = `<g class="${cls}"><path class="e-line" d="${roundedPath(pts, 9)}"/>`;
    const last = pts[pts.length - 1], prev = pts[pts.length - 2];
    if (e.style === 'blocked') {
      const mx = (prev.x + last.x) / 2, my = (prev.y + last.y) / 2;
      s += `<path class="e-x" d="M${mx - 5},${my - 5} L${mx + 5},${my + 5} M${mx - 5},${my + 5} L${mx + 5},${my - 5}"/>`;
      s += arrowHead(prev, last, 8, false, 'e-head');
    } else if (e.style !== 'line') s += arrowHead(prev, last, 8.5, e.style === 'async' || e.style === 'dashed', 'e-head');
    if (e.style === 'both') s += arrowHead(pts[1], pts[0], 8.5, false, 'e-head');
    s += '</g>';
    edgeSvg.push(s);
    if (e.label) {
      const lb = re.labels?.[0];
      const box = lb ? { x: lb.x, y: lb.y, w: lb.width, h: lb.height } : placeLabel(pts, labelW(e));
      labelSvg.push(labelBox(e, box));
    }
  }
  // nodes
  const nodeSvg: string[] = [];
  for (const n of nodes.values()) {
    const p = pos.get(n.id)!;
    const fam = family(n.kind);
    const cls = `node shape-${n.shape} fam-${fam}${n.tone ? ' tone-' + n.tone : ''}`;
    let s = `<g class="${cls}">`;
    const { x, y, w, h } = p;
    if (n.shape === 'start') s += `<circle class="nb" cx="${x + w / 2}" cy="${y + h / 2}" r="9"/>`;
    else if (n.shape === 'end') s += `<circle class="nb-ring" cx="${x + w / 2}" cy="${y + h / 2}" r="10"/><circle class="nb" cx="${x + w / 2}" cy="${y + h / 2}" r="6"/>`;
    else if (n.shape === 'diamond') s += `<path class="nb" d="M${x + w / 2},${y} L${x + w},${y + h / 2} L${x + w / 2},${y + h} L${x},${y + h / 2} Z"/>`;
    else if (n.shape === 'cylinder') {
      const ry = 6;
      s += `<path class="nb" d="M${x},${y + ry} A${w / 2},${ry} 0 0 1 ${x + w},${y + ry} V${y + h - ry} A${w / 2},${ry} 0 0 1 ${x},${y + h - ry} Z"/>`;
      s += `<path class="nb-rim" d="M${x},${y + ry} A${w / 2},${ry} 0 0 0 ${x + w},${y + ry}"/>`;
    } else if (n.shape === 'pill') s += `<rect class="nb" x="${x}" y="${y}" width="${w}" height="${h}" rx="${h / 2}"/>`;
    else if (n.shape === 'queue') {
      s += `<rect class="nb" x="${x}" y="${y}" width="${w}" height="${h}" rx="8"/>`;
      for (let k = 1; k <= 3; k++) s += `<path class="nb-slot" d="M${x + w - 8 - k * 7},${y + 5} V${y + h - 5}"/>`;
    } else s += `<rect class="nb" x="${x}" y="${y}" width="${w}" height="${h}" rx="9"/>`;
    if (n.shape !== 'start' && n.shape !== 'end') {
      const hasIcon = !!iconName(n.kind) && n.shape !== 'diamond';
      const iw = hasIcon ? 24 : 0;
      const lw = textWidth(n.label, 13, { bold: true });
      const off = n.shape === 'cylinder' ? 6 : 0;
      const tw = n.shape === 'queue' ? w - 26 : w; // text area (queues keep their slot marks clear)
      const cx = x + tw / 2 - (lw + iw) / 2;
      const ly = y + off + (n.sub ? h / 2 - 3 : h / 2 + 4.5);
      if (hasIcon) s += icon(n.kind, cx, ly - 12.5, 16);
      s += `<text class="nl" x="${cx + iw}" y="${ly}">${esc(n.label)}</text>`;
      if (n.sub) s += `<text class="ns" x="${x + tw / 2}" y="${ly + 16}" text-anchor="middle">${esc(n.sub)}</text>`;
    } else if (n.label && n.label !== n.id && !/^(start|end)$/i.test(n.label)) {
      // A caption under a start/end point ("order placed"). The words start and end add nothing to the symbol.
      s += `<text class="ns" x="${x + w / 2}" y="${y + h + 14}" text-anchor="middle">${esc(n.label)}</text>`;
      H = Math.max(H, y + h + 22);
    }
    nodeSvg.push(s + '</g>');
  }
  const out = `${svgOpen(W, H, title, `dg-graph dg-${mode}`)}${parts.join('')}<g class="edges">${edgeSvg.join('')}</g>${nodeSvg.join('')}<g class="labels">${labelSvg.join('')}</g></svg>`;
  // Too wide for the text column and the author picked no direction: try top-down and keep it if it is
  // narrower and not too tall.
  if (!dirOverride && !parsed.explicitDir && mode !== 'flow' && W > 760) {
    const alt = await renderGraph(code, title, mode, 'DOWN');
    const [, aw, ah] = alt.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/) ?? [];
    if (+aw < W && +ah <= 1100) return alt;
  }
  return out;
}
