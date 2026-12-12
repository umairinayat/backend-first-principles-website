// 16×16 line icons for diagram nodes. Stroke colour comes from CSS (.dg-ico).
const I: Record<string, string> = {
  browser: '<rect x="1.5" y="2.5" width="13" height="11" rx="1.8"/><path d="M1.5 5.8h13"/><circle cx="3.6" cy="4.15" r=".45" class="f"/><circle cx="5.2" cy="4.15" r=".45" class="f"/>',
  mobile: '<rect x="4" y="1.5" width="8" height="13" rx="1.6"/><path d="M7 12.3h2"/>',
  user: '<circle cx="8" cy="5.2" r="2.8"/><path d="M2.8 14.2c.6-2.8 2.7-4.3 5.2-4.3s4.6 1.5 5.2 4.3"/>',
  server: '<rect x="2" y="2" width="12" height="5" rx="1.2"/><rect x="2" y="9" width="12" height="5" rx="1.2"/><circle cx="4.6" cy="4.5" r=".5" class="f"/><circle cx="4.6" cy="11.5" r=".5" class="f"/><path d="M8 4.5h3.6M8 11.5h3.6"/>',
  service: '<path d="M8 1.6 13.6 4.8v6.4L8 14.4 2.4 11.2V4.8Z"/><path d="M8 8v6.3M8 8l5.5-3.1M8 8 2.5 4.9"/>',
  lb: '<circle cx="3" cy="8" r="1.6"/><circle cx="13" cy="3" r="1.6"/><circle cx="13" cy="8" r="1.6"/><circle cx="13" cy="13" r="1.6"/><path d="M4.6 8h6.8M4.4 7.2 11.5 3.6M4.4 8.8l7.1 3.6"/>',
  db: '<ellipse cx="8" cy="3.6" rx="5.5" ry="2"/><path d="M2.5 3.6v8.8c0 1.1 2.5 2 5.5 2s5.5-.9 5.5-2V3.6M2.5 8c0 1.1 2.5 2 5.5 2s5.5-.9 5.5-2"/>',
  cache: '<path d="M9.2 1.5 3.5 9h4l-.9 5.5L12.5 7h-4Z"/>',
  queue: '<rect x="1.5" y="4.5" width="3.4" height="7" rx=".8"/><rect x="6.3" y="4.5" width="3.4" height="7" rx=".8"/><rect x="11.1" y="4.5" width="3.4" height="7" rx=".8"/>',
  stream: '<path d="M1.5 4.5h10M1.5 8h13M1.5 11.5h8"/><path d="m11.5 6 3 2-3 2"/>',
  cdn: '<circle cx="8" cy="8" r="6.3"/><path d="M1.8 8h12.4M8 1.7c-2.2 2.2-2.2 10.4 0 12.6M8 1.7c2.2 2.2 2.2 10.4 0 12.6"/>',
  storage: '<path d="M2.3 4h11.4l-1.3 9.6a1 1 0 0 1-1 .9H4.6a1 1 0 0 1-1-.9Z"/><ellipse cx="8" cy="4" rx="5.7" ry="1.6"/>',
  function: '<path d="M4 14 8.3 2.8M7 7.3 12 14M3.3 2.8h3.4"/>',
  worker: '<circle cx="8" cy="8" r="2.3"/><path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M3.4 12.6l1.4-1.4M11.2 4.8l1.4-1.4"/>',
  dns: '<path d="M8 14.5s4.8-4.2 4.8-8A4.8 4.8 0 0 0 3.2 6.5c0 3.8 4.8 8 4.8 8Z"/><circle cx="8" cy="6.4" r="1.7"/>',
  firewall: '<path d="M8 1.5 13.5 3.6v4.1c0 3.2-2.3 5.7-5.5 6.8-3.2-1.1-5.5-3.6-5.5-6.8V3.6Z"/><path d="m5.6 8 1.7 1.7 3.2-3.4"/>',
  gateway: '<rect x="1.5" y="3" width="13" height="10" rx="2"/><path d="M4.5 8h7M9 5.5 11.5 8 9 10.5"/>',
  external: '<path d="M4.6 12.5h7.2a3 3 0 0 0 .4-6 4.1 4.1 0 0 0-8-.5 3.3 3.3 0 0 0 .4 6.5Z"/>',
  monitor: '<rect x="1.5" y="2" width="13" height="12" rx="1.6"/><path d="m3.8 10.6 2.8-3 2.3 2 3.3-4.2"/>',
  search: '<circle cx="7" cy="7" r="4.4"/><path d="m10.3 10.3 3.7 3.7"/>',
  auth: '<circle cx="5.2" cy="10.8" r="2.9"/><path d="M7.3 8.7 13.8 2.2M11.2 4.8l1.8 1.8M9.6 6.4l1.4 1.4"/>',
  container: '<path d="M8 1.6 14 5v6L8 14.4 2 11V5Z"/><path d="M2 5l6 3.4L14 5M8 8.4v6"/>',
  cron: '<circle cx="8" cy="8.5" r="5.8"/><path d="M8 5.2v3.6l2.3 1.4M5.3 1.5h5.4"/>',
  email: '<rect x="1.5" y="3.2" width="13" height="9.6" rx="1.4"/><path d="m2 4 6 4.8L14 4"/>',
  payment: '<rect x="1.5" y="3.2" width="13" height="9.6" rx="1.6"/><path d="M1.5 6.5h13M4 10.2h3"/>',
  ai: '<path d="M8 1.5c.5 3.2 1.8 4.6 5 5.1-3.2.5-4.5 1.9-5 5.1-.5-3.2-1.8-4.6-5-5.1 3.2-.5 4.5-1.9 5-5.1Z"/><path d="M13 11.2c.2 1.2.7 1.8 1.8 2-1.1.2-1.6.8-1.8 2-.2-1.2-.7-1.8-1.8-2 1.1-.2 1.6-.8 1.8-2Z"/>',
  file: '<path d="M3.5 1.5h6l3 3v10h-9Z"/><path d="M9.5 1.5v3h3M5.5 8h5M5.5 10.8h5"/>',
  lock: '<rect x="2.8" y="7" width="10.4" height="7.5" rx="1.6"/><path d="M5 7V5a3 3 0 0 1 6 0v2"/>',
  chat: '<path d="M2 3.5h12v7.5H7.2L4 13.8V11H2Z"/>',
  code: '<path d="m5.5 4.5-3.5 3.5 3.5 3.5M10.5 4.5 14 8l-3.5 3.5"/>',
  terminal: '<rect x="1.5" y="2.5" width="13" height="11" rx="1.6"/><path d="m4 6 2.2 2L4 10M8 10.5h4"/>',
  cloud: '<path d="M4.6 12.5h7.2a3 3 0 0 0 .4-6 4.1 4.1 0 0 0-8-.5 3.3 3.3 0 0 0 .4 6.5Z"/>',
  attacker: '<circle cx="8" cy="6" r="4.2"/><path d="M5.8 5.4h1.2M9 5.4h1.2M6 8.4c1.2.8 2.8.8 4 0M3.5 14.5c.8-1.7 2.5-2.6 4.5-2.6s3.7.9 4.5 2.6"/>',
  disk: '<rect x="1.8" y="3" width="12.4" height="10" rx="1.6"/><circle cx="11.3" cy="10.2" r=".7" class="f"/><path d="M4 6h8"/>',
  memory: '<rect x="1.5" y="4" width="13" height="8" rx="1"/><path d="M4 4v8M7 4v8M10 4v8M13 4v8M4 1.8v2.2M7 1.8v2.2M10 1.8v2.2M4 12v2.2M7 12v2.2M10 12v2.2"/>',
  cpu: '<rect x="3.5" y="3.5" width="9" height="9" rx="1"/><rect x="6" y="6" width="4" height="4"/><path d="M6 1.5v2M10 1.5v2M6 12.5v2M10 12.5v2M1.5 6h2M1.5 10h2M12.5 6h2M12.5 10h2"/>',
  thread: '<path d="M2 4h12M2 8h12M2 12h12"/><circle cx="5" cy="4" r="1" class="f"/><circle cx="10" cy="8" r="1" class="f"/><circle cx="7" cy="12" r="1" class="f"/>',
  webhook: '<circle cx="5" cy="11.2" r="2.2"/><circle cx="11.5" cy="11.2" r="2.2"/><circle cx="8.2" cy="4.4" r="2.2"/><path d="M7.2 11.2h2.1M6.2 9.3 7.4 6.3M10.6 9.3 9.3 6.3"/>',
};
const ALIAS: Record<string, string> = {
  api: 'service', app: 'server', svc: 'service', microservice: 'service', postgres: 'db', mysql: 'db', database: 'db', sql: 'db',
  redis: 'cache', memcached: 'cache', kafka: 'stream', topic: 'stream', log: 'stream', mq: 'queue', sqs: 'queue', rabbitmq: 'queue',
  s3: 'storage', bucket: 'storage', blob: 'storage', lambda: 'function', serverless: 'function', job: 'worker', consumer: 'worker',
  waf: 'firewall', shield: 'firewall', proxy: 'gateway', 'api-gateway': 'gateway', ingress: 'gateway', idp: 'auth', oauth: 'auth', key: 'auth',
  k8s: 'container', pod: 'container', docker: 'container', scheduler: 'cron', clock: 'cron', smtp: 'email', card: 'payment', llm: 'ai', model: 'ai',
  client: 'browser', web: 'browser', phone: 'mobile', person: 'user', metrics: 'monitor', grafana: 'monitor', elasticsearch: 'search', index: 'search',
  edge: 'cdn', internet: 'cdn', third: 'external', saas: 'external', doc: 'file', secret: 'lock', vault: 'lock', sms: 'chat', ws: 'chat', shell: 'terminal',
  hacker: 'attacker', ram: 'memory', heap: 'memory', process: 'cpu', core: 'cpu',
};
export const iconName = (k?: string) => (k ? (I[k] ? k : ALIAS[k] && I[ALIAS[k]] ? ALIAS[k] : undefined) : undefined);
export function icon(kind: string | undefined, x: number, y: number, size = 16): string {
  const n = iconName(kind);
  if (!n) return '';
  const s = size / 16;
  return `<g class="dg-ico" transform="translate(${x.toFixed(1)},${y.toFixed(1)}) scale(${s})">${I[n]}</g>`;
}

/** Visual family of a node kind, used for colour. */
export function family(kind?: string): string {
  const n = iconName(kind) ?? kind ?? '';
  if (['browser', 'mobile', 'user'].includes(n)) return 'client';
  if (['db', 'storage', 'disk', 'search'].includes(n)) return 'data';
  if (['cache', 'memory'].includes(n)) return 'cache';
  if (['queue', 'stream', 'webhook', 'cron'].includes(n)) return 'async';
  if (['cdn', 'lb', 'gateway', 'dns', 'firewall'].includes(n)) return 'edge';
  if (['external', 'cloud', 'email', 'payment', 'chat'].includes(n)) return 'external';
  if (['attacker'].includes(n)) return 'danger';
  if (['ai'].includes(n)) return 'ai';
  return 'compute';
}
