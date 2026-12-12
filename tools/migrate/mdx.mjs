// HTML -> MDX serializer used by the one-off migration.
// Converts the hand-built HTML of the old site into MDX that uses the
// components registered in src/components/mdx/index.ts.
import { parse } from 'node-html-parser';

export const decode = (s) =>
  s
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, '&');

// Escape text so MDX shows it literally.
export function escText(s) {
  return s
    .replace(/\\/g, '\\\\')
    .replace(/([*[\]{}<>`~])/g, '\\$1')
    .replace(/(^|[^\p{L}\p{N}])_|_(?=[^\p{L}\p{N}]|$)/gu, (m) => m.replace('_', '\\_'))
    .replace(/&(?=[a-zA-Z#][a-zA-Z0-9]*;)/g, '&amp;');
}

// Escape for a JSX attribute string in double quotes.
export const escAttr = (s) => s.replace(/\\/g, '\\\\').replace(/"/g, '&quot;').replace(/\n/g, ' ');

const isEl = (n) => n.nodeType === 1;
const tag = (n) => (n.rawTagName || '').toLowerCase();
const cls = (n) => (isEl(n) ? [...n.classList.values()] : []);
const has = (n, c) => isEl(n) && n.classList.contains(c);

export function makeSerializer(ctx) {
  // ctx.link(href) -> new href ; ctx.img(src) -> new src
  function wrapMark(inner, mark, htmlTag, prevChar, nextChar) {
    if (!inner.trim()) return inner;
    const lead = inner.match(/^\s*/)[0], trail = inner.match(/\s*$/)[0];
    const core = inner.trim();
    const punctStart = /^[^\p{L}\p{N}\s]/u.test(core), punctEnd = /[^\p{L}\p{N}\s]$/u.test(core);
    const alnumBefore = lead === '' && /[\p{L}\p{N}]/u.test(prevChar || ''), alnumAfter = trail === '' && /[\p{L}\p{N}]/u.test(nextChar || '');
    if ((punctStart && alnumBefore) || (punctEnd && alnumAfter) || core.includes('\n')) return `${lead}<${htmlTag}>${core}</${htmlTag}>${trail}`;
    return `${lead}${mark}${core}${mark}${trail}`;
  }

  function codeSpan(text) {
    const t = text.replace(/\n/g, ' ');
    let fence = '`';
    while (t.includes(fence)) fence += '`';
    const pad = t.startsWith('`') || t.endsWith('`') ? ' ' : '';
    return fence + pad + t + pad + fence;
  }

  function inline(node, opts = {}) {
    const parts = [];
    const kids = node.childNodes;
    for (let i = 0; i < kids.length; i++) {
      const c = kids[i];
      if (c.nodeType === 3) {
        let t = decode(c.rawText);
        t = t.replace(/\s+/g, ' ');
        parts.push(opts.raw ? t : escText(t));
        continue;
      }
      if (!isEl(c)) continue;
      const tg = tag(c);
      const prev = parts.join('').slice(-1);
      const nextNode = kids[i + 1];
      const next = nextNode && nextNode.nodeType === 3 ? decode(nextNode.rawText)[0] : '';
      if (tg === 'strong' || tg === 'b') parts.push(wrapMark(inline(c, opts), '**', 'strong', prev, next));
      else if (tg === 'em' || tg === 'i') parts.push(wrapMark(inline(c, opts), '*', 'em', prev, next));
      else if (tg === 'code') parts.push(codeSpan(decode(c.text)));
      else if (tg === 'a') {
        if (has(c, 'anchor')) continue;
        const href = ctx.link(decode(c.getAttribute('href') || ''));
        const text = inline(c, opts).trim();
        parts.push(`[${text}](${href.replace(/\)/g, '%29').replace(/ /g, '%20')})`);
      } else if (tg === 'br') parts.push('<br />');
      else if (tg === 'small') parts.push(`<small>${inline(c, opts)}</small>`);
      else if (tg === 'sup' || tg === 'sub' || tg === 'kbd' || tg === 'mark') parts.push(`<${tg}>${inline(c, opts)}</${tg}>`);
      else if (tg === 'span' && has(c, 'tick')) continue;
      else parts.push(inline(c, opts));
    }
    return parts.join('');
  }

  const clean = (s) => s.replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').trim();

  function guessLang(title, code) {
    const t = title.toLowerCase();
    const c = code.trim();
    if (/^(get|post|put|patch|delete|head|options) \/\S*( http\/\d)/im.test(c) || /^http\/[12]/i.test(c)) return 'http';
    if (t.includes('endpoints')) return 'http';
    if (/terraform/.test(t) || /^resource "/m.test(c)) return 'hcl';
    if (/systemd/.test(t) || /^\[Unit\]/m.test(c)) return 'ini';
    if (/nginx/.test(t)) return 'nginx';
    if (/caddyfile/.test(t)) return 'caddyfile';
    if (/procfile/.test(t)) return 'yaml';
    if (/^FROM \S+/m.test(c) && /^(RUN|COPY|CMD|WORKDIR)/m.test(c)) return 'dockerfile';
    if (/^\s*(package main|func |import \()/m.test(c) || /\bfunc \w*\(/.test(c) && /:=/.test(c) || /\bin go\b|\(go\b|go’s| go$/.test(t)) return 'go';
    if (/^\s*(select|create|insert|update|alter|with|begin|explain|delete from|drop)\b/im.test(c) && !/=>|const |function/.test(c)) return 'sql';
    if (/^\s*(apiVersion|kind|name|on|jobs|steps|services|version|rules|paths|openapi|components|info):/m.test(c) && !/[;{}]\s*$/m.test(c)) return 'yaml';
    if (/^\s*[\[{]/.test(c) && /"\w+"\s*:/.test(c) && !/\b(const|let|function)\b/.test(c)) return 'json';
    if (/^\s*\$ |^\s*(curl|aws|docker|kubectl|npm|git|psql|redis-cli|openssl|go test|npx) /m.test(c)) return 'bash';
    if (/^\s*(def |from \w+ import|import \w+$|class \w+\(|async def )/m.test(c)) return 'python';
    if (/\b(interface|type)\s+\w+\s*[={]|: (string|number|boolean)\b|<\w+>\(|z\.object|ts-rest/.test(c) || /zod|typescript|ts-rest/.test(t)) return 'ts';
    if (/\b(const|let|var|function|=>|require\(|import .* from|await|async)\b/.test(c)) return 'js';
    return 'text';
  }

  function codeFigure(fig) {
    const title = decode(fig.querySelector('.code-bar span')?.text || '').trim();
    const code = decode(fig.querySelector('pre')?.text || '').replace(/\s+$/, '');
    const lang = guessLang(title, code);
    let fence = '```';
    while (code.includes(fence)) fence += '`';
    const meta = title ? ` title="${title.replace(/"/g, "'")}"` : '';
    return `${fence}${lang}${meta}\n${code}\n${fence}`;
  }

  function table(node) {
    const t = node.querySelector('table');
    const rows = t.querySelectorAll('tr');
    const hasHead = !!t.querySelector('thead');
    const cell = (td) => clean(inline(td)).replace(/\|/g, '\\|').replace(/\n/g, ' ') || ' ';
    const out = [];
    const cells = rows.map((r) => r.childNodes.filter((c) => isEl(c) && (tag(c) === 'td' || tag(c) === 'th')).map(cell));
    const width = Math.max(...cells.map((r) => r.length));
    let head = hasHead ? cells.shift() : Array(width).fill(' ');
    while (head.length < width) head.push(' ');
    out.push(`| ${head.join(' | ')} |`);
    out.push(`| ${head.map(() => '---').join(' | ')} |`);
    for (const r of cells) { while (r.length < width) r.push(' '); out.push(`| ${r.join(' | ')} |`); }
    const md = out.join('\n');
    return hasHead ? md : `<KeyValue>\n\n${md}\n\n</KeyValue>`;
  }

  function list(node, depth = 0) {
    const ordered = tag(node) === 'ol';
    const items = node.childNodes.filter((c) => isEl(c) && tag(c) === 'li');
    const indent = '   '.repeat(depth);
    return items
      .map((li, i) => {
        const marker = ordered ? `${i + 1}.` : '-';
        const inl = [], nested = [];
        let run = null;
        const flush = () => { if (run) { inl.push(inline(run)); run = null; } };
        for (const c of li.childNodes) {
          if (isEl(c) && (tag(c) === 'ul' || tag(c) === 'ol')) { flush(); nested.push(list(c, depth + 1)); }
          else if (isEl(c) && tag(c) === 'p') { flush(); inl.push(inline(c)); }
          else { if (!run) run = parse('<x></x>').firstChild; run.appendChild(c.clone()); }
        }
        flush();
        let line = `${indent}${marker} ${clean(inl.join(' ')).replace(/\n/g, ' ')}`;
        if (nested.length) line += '\n' + nested.join('\n');
        return line;
      })
      .join('\n');
  }

  // Block-level serialization of a container's children.
  function blocks(node, opts = {}) {
    const out = [];
    const kids = node.childNodes.filter(isEl);
    for (let i = 0; i < kids.length; i++) {
      const c = kids[i];
      const tg = tag(c), cl = cls(c);
      const custom = opts.custom && opts.custom(c, i, kids, out);
      if (custom === null) continue; // handled & skip
      if (typeof custom === 'string') { out.push(custom); continue; }
      if (typeof custom === 'number') { i = custom; continue; }
      if (custom && typeof custom === 'object') { out.push(custom.md); i = custom.skipTo; continue; }
      if (/^h[1-6]$/.test(tg)) {
        const lvl = +tg[1];
        out.push(`${'#'.repeat(lvl)} ${clean(inline(c))}`);
      } else if (tg === 'p') {
        const txt = clean(inline(c));
        if (txt) out.push(txt);
      } else if (tg === 'ul' || tg === 'ol') {
        if (cl.includes('pc')) out.push(prosCons(c));
        else if (cl.includes('checklist')) out.push(`<Outcomes>\n\n${list(c)}\n\n</Outcomes>`);
        else if (cl.includes('links')) out.push(`<Reading>\n\n${linksList(c)}\n\n</Reading>`);
        else out.push(list(c));
      } else if (tg === 'div' && cl.includes('table-wrap')) out.push(table(c));
      else if (tg === 'table') { const w = parse('<div></div>').firstChild; w.appendChild(c.clone()); out.push(table(w)); }
      else if (tg === 'figure' && cl.includes('diagram')) {
        const img = c.querySelector('img');
        const cap = decode(c.querySelector('figcaption')?.text || img.getAttribute('alt') || '').replace(/^Figure\s+[\dA-Z]+\.\d+\s*[—–-]\s*/, '').trim();
        out.push(`<Figure src="${ctx.img(img.getAttribute('src'))}" caption="${escAttr(cap)}" />`);
      } else if (tg === 'figure' && cl.includes('code')) out.push(codeFigure(c));
      else if (tg === 'pre') {
        const fig = parse(`<figure class="code"><pre>${c.innerHTML}</pre></figure>`).firstChild; out.push(codeFigure(fig));
      } else if (tg === 'aside' && cl.includes('note')) {
        const title = decode(c.querySelector('.note-title')?.text || '').trim();
        const body = blocks(c, { custom: (n) => (has(n, 'note-title') ? null : undefined) });
        const kind = /interview/i.test(title) ? 'interview' : /warning|careful|danger|mistake|pitfall|never/i.test(title) ? 'warning' : /tip|advice|rule of thumb/i.test(title) ? 'tip' : 'note';
        out.push(`<Callout kind="${kind}"${title ? ` title="${escAttr(title)}"` : ''}>\n\n${body}\n\n</Callout>`);
      } else if (tg === 'div' && cl.includes('gd-label')) {
        out.push(`## Going deeper: ${clean(inline(c.querySelector('h2')))}`);
      } else if (tg === 'blockquote' && cl.includes('pull')) {
        const q = clean(inline(c.querySelector('p'))).replace(/^“|”$/g, '');
        const cite = decode(c.querySelector('cite')?.text || '').replace(/^—\s*/, '').trim();
        out.push(`<PullQuote${cite ? ` cite="${escAttr(cite)}"` : ''}>${q}</PullQuote>`);
      } else if (tg === 'blockquote') {
        out.push(blocks(c).split('\n').map((l) => (l ? '> ' + l : '>')).join('\n'));
      } else if (tg === 'div' && cl.includes('ornament')) out.push('<Ornament />');
      else if (tg === 'div' && cl.includes('viz')) out.push(viz(c));
      else if (tg === 'div' && cl.includes('sd-cols')) out.push(columns(c));
      else if (tg === 'details' && (cl.includes('qa') || cl.includes('answers'))) {
        const q = clean(inline(c.querySelector('summary')));
        const body = blocks(c, { custom: (n) => (tag(n) === 'summary' ? null : undefined) });
        out.push(`<QA q="${escAttr(q.replace(/\\([*[\]{}<>`~_\\])/g, '$1'))}">\n\n${body}\n\n</QA>`);
      } else if (tg === 'dl') out.push(definitions(c));
      else if (tg === 'div' || tg === 'section' || tg === 'article') out.push(blocks(c, opts));
      else if (tg === 'hr') out.push('<Ornament />');
      else if (tg === 'script') continue;
      else out.push(clean(inline(c)));
    }
    return out.filter(Boolean).join('\n\n');
  }

  function prosCons(ul) {
    const items = ul.childNodes.filter((c) => isEl(c) && tag(c) === 'li');
    const lines = items.map((li) => {
      const k = has(li, 'pro') ? 'Pro' : has(li, 'con') ? 'Con' : 'Pro';
      return `  <${k}>${clean(inline(li)).replace(/\n/g, ' ')}</${k}>`;
    });
    return `<ProsCons>\n${lines.join('\n')}\n</ProsCons>`;
  }

  function linksList(ul) {
    return ul.childNodes
      .filter((c) => isEl(c) && tag(c) === 'li')
      .map((li) => {
        const a = li.querySelector('a');
        const host = decode(li.querySelector('.host')?.text || '').trim();
        const href = ctx.link(decode(a.getAttribute('href')));
        return `- [${clean(inline(a))}](${href})${host ? ` — ${escText(host)}` : ''}`;
      })
      .join('\n');
  }

  function definitions(dl) {
    const pairs = [];
    const walk = (n) => {
      for (const c of n.childNodes.filter(isEl)) {
        if (tag(c) === 'dt') pairs.push([clean(inline(c)), '']);
        else if (tag(c) === 'dd') pairs[pairs.length - 1][1] = clean(inline(c));
        else walk(c);
      }
    };
    walk(dl);
    return `<Definitions>\n${pairs.map(([t, d]) => `  <Term name="${escAttr(t.replace(/\\([*[\]{}<>`~_\\])/g, '$1'))}">${d}</Term>`).join('\n')}\n</Definitions>`;
  }

  function columns(div) {
    const cols = div.childNodes.filter(isEl);
    return `<Columns>\n${cols.map((col) => `<div>\n\n${blocks(col)}\n\n</div>`).join('\n')}\n</Columns>`;
  }

  function viz(div) {
    const kind = div.getAttribute('data-viz');
    const script = div.querySelector('script');
    if (script) {
      const json = JSON.parse(script.rawText);
      return `<Viz kind="${kind}" spec={${JSON.stringify(json)}} />`;
    }
    const rest = div.innerHTML.trim();
    if (rest) throw new Error('viz with inner HTML: ' + kind);
    return `<Viz kind="${kind}" />`;
  }

  return { inline, blocks, clean, list, table };
}
