// Entry point: render a diagram fence (```sequence, ```arch, ```flow, ```state, ```stack,
// ```wire, ```timeline, ```chart, ```packet) to HTML at build time.
import { renderSequence } from './sequence';
import { renderGraph } from './graph';
import { renderStack } from './stack';
import { renderWire } from './wire';
import { renderTimeline } from './timeline';
import { renderChart } from './chart';
import { renderPacket } from './packet';
import { parseMeta } from './util';

export const DIAGRAM_TYPES = ['sequence', 'arch', 'flow', 'state', 'stack', 'wire', 'timeline', 'chart', 'packet'] as const;
export type DiagramType = (typeof DIAGRAM_TYPES)[number];

export async function renderDiagram(type: DiagramType, code: string, metaStr = ''): Promise<string> {
  const meta = parseMeta(metaStr);
  const title = typeof meta.title === 'string' ? meta.title : type;
  switch (type) {
    case 'sequence': return renderSequence(code, title);
    case 'arch': case 'flow': case 'state': return renderGraph(code, title, type);
    case 'stack': return renderStack(code, title, meta);
    case 'wire': return renderWire(code, title, meta);
    case 'timeline': return renderTimeline(code, title, meta);
    case 'chart': return renderChart(code, title, meta);
    case 'packet': return renderPacket(code, title, meta);
  }
}
