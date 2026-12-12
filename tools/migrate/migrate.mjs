// One-off migration: old static HTML site -> Astro content collections.
// Usage: node tools/migrate/migrate.mjs <old-site-root>
import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'node-html-parser';
import { makeSerializer, decode, escAttr } from './mdx.mjs';

const OLD = path.resolve(process.argv[2] || '.');
const ROOT = path.resolve('.');
const OUT_LESSONS = path.join(ROOT, 'src/content/lessons');
const OUT_COURSES = path.join(ROOT, 'src/content/courses');
const OUT_DATA = path.join(ROOT, 'src/data');
const read = (p) => parse(fs.readFileSync(path.join(OLD, p), 'utf8'));
const write = (p, s) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, s); };
const yq = (s) => JSON.stringify(s); // JSON strings are valid YAML scalars

// ---------- slugs ----------
const CHAPTER_SLUGS = {
  1: 'walk-the-path', 2: 'what-is-a-backend', 3: 'why-first-principles', 4: 'roadmap',
  5: 'http', 6: 'routing', 7: 'serialization', 8: 'authentication-and-authorization',
  9: 'validation-and-transformation', 10: 'controllers-services-repositories', 11: 'rest-api-design',
  12: 'databases-postgres', 13: 'caching', 14: 'task-queues', 15: 'full-text-search',
  16: 'error-handling', 17: 'configuration', 18: 'observability', 19: 'graceful-shutdown',
  20: 'security', 21: 'scaling-part-1', 22: 'scaling-part-2', 23: 'concurrency',
  24: 'object-storage-part-1', 25: 'object-storage-part-2', 26: 'testing',
  27: 'twelve-factor-app', 28: 'openapi', 29: 'webhooks', 30: 'devops', 31: 'epilogue',
};
const MODULE_SLUGS = {
  'module-1-foundations': 'foundations', 'module-2-request-lifecycle': 'request-lifecycle',
  'module-3-apis-and-data': 'apis-and-data', 'module-4-production-readiness': 'production-readiness',
  'module-5-security-scale-concurrency': 'security-scale-concurrency',
  'module-6-storage-and-testing': 'storage-and-testing', 'module-7-architecture-and-delivery': 'architecture-and-delivery',
};
const chapterFiles = fs.readdirSync(path.join(OLD, 'chapters')).filter((f) => f.endsWith('.html')).sort();
const chapterNum = (f) => (f === 'epilogue.html' ? 31 : parseInt(f, 10));
const chapterByFile = Object.fromEntries(chapterFiles.map((f) => [f, CHAPTER_SLUGS[chapterNum(f)]]));

const sdFiles = fs.readdirSync(path.join(OLD, 'system-design')).filter((f) => f.endsWith('.html'));
const sdDoc = Object.fromEntries(sdFiles.map((f) => [f, read('system-design/' + f)]));
const isCase = (f) => !!sdDoc[f].querySelector('article.sd-case');
const isConcepts = (f) => !!sdDoc[f].querySelector('.sd-list');

// old path (relative to site root) -> new route
const routeOf = {};
routeOf['index.html'] = '/backend/';
routeOf['glossary.html'] = '/glossary/';
for (const f of chapterFiles) routeOf['chapters/' + f] = `/backend/${chapterByFile[f]}/`;
for (const [f, s] of Object.entries(MODULE_SLUGS)) routeOf[`modules/${f}.html`] = `/backend/modules/${s}/`;
for (const f of sdFiles) {
  const base = f.replace(/\.html$/, '');
  if (f === 'index.html') routeOf['system-design/index.html'] = '/system-design/';
  else if (f === 'case-studies.html') routeOf['system-design/case-studies.html'] = '/system-design/cases/';
  else if (isCase(f)) routeOf['system-design/' + f] = `/system-design/cases/${base}/`;
  else routeOf['system-design/' + f] = `/system-design/${base}/`;
}

function ctxFor(fileRel) {
  const dir = path.posix.dirname(fileRel);
  return {
    link(href) {
      if (!href || /^(https?:|mailto:|#)/.test(href)) return href;
      const [p, hash] = href.split('#');
      const abs = path.posix.normalize(path.posix.join(dir, p));
      const r = routeOf[abs];
      if (!r) { console.warn('  unmapped link', fileRel, href); return href; }
      return r + (hash ? '#' + hash : '');
    },
    img(src) {
      const abs = path.posix.normalize(path.posix.join(dir, src));
      return '/img/backend/' + path.posix.basename(abs);
    },
  };
}

// ---------- home: modules ----------
const home = read('index.html');
const modules = home.querySelectorAll('a.mod-card').map((a) => {
  const file = a.getAttribute('href').replace('modules/', '').replace('.html', '');
  return {
    slug: MODULE_SLUGS[file],
    title: decode(a.querySelector('h3').text),
    summary: decode(a.querySelector('p').text),
    chapters: a.querySelectorAll('li').map((li) => +li.getAttribute('data-ch')),
  };
});

// ---------- chapters ----------
function quizFrom(kids, i, S) {
  // kids[i] is h2#check-your-understanding, then <ol>, then <details class="answers">
  const ol = kids[i + 1], det = kids[i + 2];
  if (!ol || ol.rawTagName !== 'ol' || !det || !det.classList.contains('answers')) return null;
  const qs = ol.querySelectorAll(':scope > li').map((li) => S.clean(S.inline(li)));
  const answers = {};
  let cur = null;
  for (const p of det.childNodes.filter((n) => n.nodeType === 1 && n.rawTagName !== 'summary')) {
    const first = p.querySelector('strong');
    const m = first && /^(\d+)\.$/.test(first.text.trim()) ? +first.text.trim().slice(0, -1) : null;
    if (m) { cur = m; first.remove(); answers[cur] = [S.clean(S.inline(p))]; }
    else if (cur) answers[cur].push(S.blocks(parse(`<div>${p.toString()}</div>`).firstChild));
  }
  const raw = (s) => s.replace(/\\([*[\]{}<>`~_\\])/g, '$1');
  const items = qs.map((q, k) => `<Question q="${escAttr(raw(q))}">\n\n${(answers[k + 1] || ['']).join('\n\n')}\n\n</Question>`);
  return { md: `## Check Your Understanding\n\n<Quiz>\n\n${items.join('\n\n')}\n\n</Quiz>`, next: i + 2 };
}

const chapterMeta = [];
for (const f of chapterFiles) {
  const rel = 'chapters/' + f;
  const doc = read(rel);
  const S = makeSerializer(ctxFor(rel));
  const n = chapterNum(f);
  const slug = chapterByFile[f];
  const head = doc.querySelector('header.chapter-head');
  const h1 = head.querySelector('h1');
  const sub = h1.querySelector('span');
  const subtitle = sub ? decode(sub.text).trim() : '';
  if (sub) sub.remove();
  const title = decode(h1.text).trim();
  const epi = head.querySelector('blockquote.epigraph');
  const epigraph = epi ? { quote: decode(epi.querySelector('p').text).trim().replace(/^“|”$/g, ''), cite: decode(epi.querySelector('cite')?.text || '').replace(/^—\s*/, '').trim() } : null;
  const blurb = decode(head.querySelector('.blurb')?.text || '').trim();
  const mod = modules.find((m) => m.chapters.includes(n));
  const body = S.blocks(doc.querySelector('article.prose'), {
    custom: (node, i, kids) => {
      if (node.rawTagName === 'h2' && node.getAttribute('id') === 'check-your-understanding') {
        const q = quizFrom(kids, i, S);
        if (q) return { md: q.md, skipTo: q.next };
      }
      return undefined;
    },
  });
  const md = body;
  const fm = [
    '---',
    `title: ${yq(title)}`,
    subtitle ? `subtitle: ${yq(subtitle)}` : null,
    `kind: chapter`,
    n === 31 ? `number: 0` : `number: ${n}`,
    `module: ${mod.slug}`,
    `summary: ${yq(blurb)}`,
    epigraph ? `epigraph:\n  quote: ${yq(epigraph.quote)}\n  cite: ${yq(epigraph.cite)}` : null,
    `legacyId: ${n}`,
    '---',
  ].filter(Boolean).join('\n');
  write(path.join(OUT_LESSONS, 'backend', slug + '.mdx'), `${fm}\n\n${md}\n`);
  chapterMeta.push({ n, slug, title, subtitle });
  console.log('chapter', n, slug);
}

// ---------- module pages ----------
for (const [file, slug] of Object.entries(MODULE_SLUGS)) {
  const rel = `modules/${file}.html`;
  const doc = read(rel);
  const S = makeSerializer(ctxFor(rel));
  const head = doc.querySelector('header.module-head');
  const mod = modules.find((m) => m.slug === slug);
  let stepIdx = 0;
  const modNum = modules.indexOf(mod) + 1;
  const body = S.blocks(doc.querySelector('article.prose'), {
    custom: (node, i, kids) => {
      if (node.rawTagName === 'h2' && node.getAttribute('id') === 'chapters') return i + 1; // regenerated by layout
      if (node.rawTagName === 'ol' && node.classList.contains('steps')) {
        const steps = node.querySelectorAll('li').map((li) => `  <Step>${S.clean(S.inline(li.querySelector('span') || li))}</Step>`);
        return `<ProjectSteps id="backend-m${modNum}">\n${steps.join('\n')}\n</ProjectSteps>`;
      }
      return undefined;
    },
  });
  const fm = ['---', `title: ${yq(mod.title)}`, `kind: module`, `module: ${slug}`, `summary: ${yq(decode(head.querySelector('.tagline').text).trim())}`, '---'].join('\n');
  write(path.join(OUT_LESSONS, 'backend', 'modules', slug + '.mdx'), `${fm}\n\n${body.replace('## Overview', '## Overview')}\n`);
  console.log('module', slug, stepIdx);
}

// ---------- system design ----------
const sdIndex = sdDoc['index.html'];
const sdCats = sdIndex.querySelectorAll('.sd-cat').map((cat) => {
  const a = cat.querySelector('a.sd-cat-h');
  return {
    file: a.getAttribute('href'),
    part: decode(a.querySelector('.mod-num').text),
    title: decode(a.querySelector('h3').text),
    summary: decode(a.querySelector('p').text),
    concepts: cat.querySelectorAll('li a').map((x) => ({
      id: x.getAttribute('href').split('#')[1],
      title: decode(x.text.replace(x.querySelector('.badge')?.text || '', '')).trim(),
      type: x.querySelector('.badge')?.classList.contains('b-sim') ? 'interactive' : x.querySelector('.badge')?.classList.contains('b-ref') ? 'reference' : 'flow',
    })),
  };
});
const sdCases = sdIndex.querySelectorAll('.ch-cards.wide a.ch-card').map((a, i) => ({
  file: a.getAttribute('href'),
  level: a.getAttribute('data-level'),
  title: decode(a.querySelector('h3').text).replace(/^Design /, ''),
  summary: decode(a.querySelector('p').text),
  n: i + 1,
}));

sdCats.forEach((cat, idx) => {
  const rel = 'system-design/' + cat.file;
  const doc = sdDoc[cat.file];
  const S = makeSerializer(ctxFor(rel));
  const sections = doc.querySelectorAll('section.sd-concept');
  const parts = sections.map((sec) => {
    const out = S.blocks(sec, {
      custom: (node) => {
        if (node.classList.contains('sd-sum')) return `<Lead>${S.clean(S.inline(node))}</Lead>`;
        if (node.classList.contains('sd-use')) { const s = node.querySelector('strong'); s && s.remove(); return `<UseWhen>${S.clean(S.inline(node))}</UseWhen>`; }
        if (node.classList.contains('sd-rel')) return `<Related>${S.clean(S.inline(node)).replace(/^In the book:\s*/, '')}</Related>`;
        return undefined;
      },
    });
    return out;
  });
  const tagline = decode(doc.querySelector('.tagline')?.text || cat.summary).trim();
  const fm = [
    '---',
    `title: ${yq(cat.title)}`,
    `kind: concepts`,
    `number: ${idx + 1}`,
    `module: building-blocks`,
    `summary: ${yq(tagline)}`,
    `concepts:`,
    ...cat.concepts.map((c) => `  - { id: ${yq(c.id)}, title: ${yq(c.title)}, type: ${c.type} }`),
    '---',
  ].join('\n');
  write(path.join(OUT_LESSONS, 'system-design', cat.file.replace('.html', '.mdx')), `${fm}\n\n${parts.join('\n\n')}\n`);
  console.log('sd concepts', cat.file, sections.length);
});

for (const c of sdCases) {
  const rel = 'system-design/' + c.file;
  const doc = sdDoc[c.file];
  const S = makeSerializer(ctxFor(rel));
  const main = doc.querySelector('main');
  const chunks = [];
  for (const node of main.childNodes.filter((n) => n.nodeType === 1)) {
    if (node.classList.contains('sd-case')) chunks.push(S.blocks(node, {
      custom: (n) => (n.rawTagName === 'p' && /^Press Play to follow/.test(n.text) ? null : undefined),
    }));
    else if (node.classList.contains('viz')) chunks.push(S.blocks(parse(`<div>${node.toString()}</div>`).firstChild));
  }
  const tagline = decode(doc.querySelector('.tagline')?.text || c.summary).trim();
  const fm = ['---', `title: ${yq(c.title)}`, `kind: case`, `number: ${c.n}`, `level: ${c.level.toLowerCase()}`, `module: cases-${c.level.toLowerCase()}`, `summary: ${yq(tagline)}`, '---'].join('\n');
  write(path.join(OUT_LESSONS, 'system-design', 'cases', c.file.replace('.html', '.mdx')), `${fm}\n\n${chunks.join('\n\n')}\n`);
}
console.log('sd cases', sdCases.length);

// SD hub -> interview framework guide
{
  const rel = 'system-design/index.html';
  const S = makeSerializer(ctxFor(rel));
  const fw = sdIndex.querySelector('ol.framework');
  const steps = fw.querySelectorAll('li').map((li) => {
    const t = decode(li.querySelector('strong').text), time = decode(li.querySelector('div span')?.text || '');
    return `  <Phase title="${escAttr(t)}" time="${escAttr(time)}">${S.clean(S.inline(li.querySelector('p')))}</Phase>`;
  });
  const hint = decode(fw.parentNode.querySelector('p.hint')?.text || '').trim();
  const flow = S.blocks(parse(`<div>${sdIndex.querySelector('.sd-hub-demo .viz').toString()}</div>`).firstChild);
  const reading = sdIndex.querySelectorAll('section').find((s) => /Keep learning/.test(s.text));
  const readingMd = reading ? S.blocks(reading, { custom: (n) => (n.rawTagName === 'h2' ? '## Keep learning: open-source guides' : undefined) }) : '';
  const body = `## Start here: the life of a request\n\nEvery design in this course is an elaboration of one picture. Press **Play** and follow a single request from the browser to the database and back.\n\n${flow}\n\n## How to approach a system design interview\n\n<Framework>\n${steps.join('\n')}\n</Framework>\n\n${hint}\n\n${readingMd}`;
  const fm = ['---', `title: "Start Here: The Interview Framework"`, `kind: guide`, `module: start`, `summary: "The life of a request, and a 45-minute plan you can use for any system design interview or design document."`, '---'].join('\n');
  write(path.join(OUT_LESSONS, 'system-design', 'interview-framework.mdx'), `${fm}\n\n${body}\n`);
}

// ---------- courses ----------
const backendYaml = `title: "Backend Engineering"
titleEm: "from First Principles"
order: 1
status: published
level: "Beginner to advanced"
tagline: "The story and philosophy behind the systems that run the internet."
description: "Thirty chapters that take you from a single HTTP request to a fleet of containers, explained one principle at a time. Language-agnostic: the same ideas apply whether you write Go, Node.js, Python, Java or Rust."
cover: "/img/cover.png"
accent: "#8C3420"
icon: "server"
legacyProgress: true
modules:
${modules
  .map(
    (m) => `  - slug: ${m.slug}
    title: ${yq(m.title)}
    summary: ${yq(m.summary)}
    overview: true
    lessons:
${m.chapters.map((n) => `      - ${CHAPTER_SLUGS[n]}`).join('\n')}`
  )
  .join('\n')}
`;
write(path.join(OUT_COURSES, 'backend.yaml'), backendYaml);

const lv = (l) => sdCases.filter((c) => c.level === l).map((c) => `      - cases/${c.file.replace('.html', '')}`).join('\n');
const sdYaml = `title: "System Design"
titleEm: "Visualized"
order: 2
status: published
level: "Intermediate to advanced"
tagline: "136 building blocks and 62 case studies, each with an animated flow or an interactive simulation."
description: "Press Play, change the settings, break things, and watch what happens. Load balancers, consistent hashing, rate limiters, Raft elections, Kafka partitions, sagas and more, then 62 real systems designed end to end."
accent: "#2F5D62"
icon: "network"
modules:
  - slug: start
    title: "Start here"
    summary: "The life of a request and the interview framework"
    lessons:
      - interview-framework
  - slug: building-blocks
    title: "Building blocks"
    summary: "136 concepts in 20 parts"
    lessons:
${sdCats.map((c) => `      - ${c.file.replace('.html', '')}`).join('\n')}
  - slug: cases-easy
    title: "Case studies: Easy"
    summary: "Classic warm-up designs"
    lessons:
${lv('Easy')}
  - slug: cases-medium
    title: "Case studies: Medium"
    summary: "Real products, real trade-offs"
    lessons:
${lv('Medium')}
  - slug: cases-hard
    title: "Case studies: Hard"
    summary: "Planet-scale systems"
    lessons:
${lv('Hard')}
`;
write(path.join(OUT_COURSES, 'system-design.yaml'), sdYaml);

// ---------- glossary ----------
const gl = read('glossary.html');
const terms = gl.querySelectorAll('.g-item').map((it) => {
  const a = it.querySelector('a.g-src');
  const href = a ? ctxFor('glossary.html').link(a.getAttribute('href')) : null;
  if (a) a.remove();
  return { term: decode(it.querySelector('dt').text).trim(), definition: decode(it.querySelector('dd').text).trim(), course: 'backend', href, source: a ? decode(a.text).trim() : null };
});
write(path.join(OUT_DATA, 'glossary.json'), JSON.stringify(terms, null, 1));

// ---------- redirects ----------
write(path.join(OUT_DATA, 'redirects.json'), JSON.stringify(routeOf, null, 1));
console.log('glossary', terms.length, 'redirects', Object.keys(routeOf).length);

// ---------- assets ----------
const cp = (a, b) => { fs.mkdirSync(path.dirname(b), { recursive: true }); fs.copyFileSync(a, b); };
for (const f of fs.readdirSync(path.join(OLD, 'assets/img'))) {
  if (f.endsWith('.png') && f !== 'cover.png') cp(path.join(OLD, 'assets/img', f), path.join(ROOT, 'public/img/backend', f));
}
cp(path.join(OLD, 'assets/img/cover.png'), path.join(ROOT, 'public/img/cover.png'));
cp(path.join(OLD, 'assets/img/favicon.svg'), path.join(ROOT, 'public/favicon.svg'));
for (const f of fs.readdirSync(path.join(OLD, 'assets/js')).filter((f) => f.startsWith('sd'))) cp(path.join(OLD, 'assets/js', f), path.join(ROOT, 'public/sd', f));
console.log('done');
