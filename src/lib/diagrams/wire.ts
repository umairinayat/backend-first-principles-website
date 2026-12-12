// Annotated wire-level messages: an exact HTTP request, a JWT, a log line, an SQL plan…
// Each line can carry a margin note: two spaces, then "# note". A line that is only "  # note" (indented) is an
// empty line with a note. Notes written as "^" join the line above into one bracket. Write \# for a literal "#"
// (YAML comments, Prometheus "# HELP" lines).
import { esc } from './util';

interface Group { lines: string[]; note?: string }

function parse(code: string): Group[] {
  const raw = code.replace(/\r/g, '').replace(/^\n+|\s+$/g, '').split('\n');
  const groups: Group[] = [];
  const LIT = '\u0000';
  for (const rawLine of raw) {
    const line = rawLine.replace(/\\#/g, LIT);
    const m = line.match(/^(.*?)\s{2,}#\s?(.*)$/);
    const content = (m ? (m[1].trim() === '' ? '' : m[1].replace(/\s+$/, '')) : line).replace(/\u0000/g, '#');
    const note = m ? m[2].replace(/\u0000/g, '#').trim() : undefined;
    if (note === '^' && groups.length) groups[groups.length - 1].lines.push(content);
    else if (note) groups.push({ lines: [content], note });
    else if (groups.length && !groups[groups.length - 1].note && content !== '') groups[groups.length - 1].lines.push(content);
    else groups.push({ lines: [content] });
  }
  return groups;
}

const METHOD = /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS|CONNECT|TRACE)(\s+)(\S+)(\s+)(HTTP\/[\d.]+)$/;
const STATUS = /^(HTTP\/[\d.]+)(\s+)(\d{3})(\s*)(.*)$/;
const HEADER = /^([A-Za-z][\w-]*)(:)(\s*)(.*)$/;
const PSEUDO = /^(:[a-z]+)(:?\s+)(.*)$/;

function json(s: string): string {
  return esc(s).replace(/(&quot;(?:[^&]|&(?!quot;))*?&quot;)(\s*:)?|(\b-?\d+(?:\.\d+)?\b)|\b(true|false|null)\b/g, (m, str, colon, num, kw) => {
    if (str) return colon ? `<span class="t-key">${str}</span>${colon}` : `<span class="t-str">${str}</span>`;
    if (num) return `<span class="t-num">${num}</span>`;
    if (kw) return `<span class="t-kw">${kw}</span>`;
    return m;
  });
}

function http(line: string, state: { body: boolean }, noted = false): string {
  if (state.body) return /^\s*[[{"]/.test(line) || /^\s+"/.test(line) || /^\s*[}\]]/.test(line) ? json(line) : esc(line);
  // The empty line ends the headers. Label it, unless the author's own note already does.
  if (line === '') { state.body = true; return `<span class="t-crlf">␍␊${noted ? '' : '  (empty line: headers end, body begins)'}</span>`; }
  let m: RegExpMatchArray | null;
  const prefix = line.match(/^([<>*]\s)/);
  if (prefix) return `<span class="t-dir">${esc(prefix[1])}</span>` + http(line.slice(2), state, noted);
  if ((m = line.match(METHOD))) return `<span class="t-method">${m[1]}</span>${m[2]}<span class="t-path">${esc(m[3])}</span>${m[4]}<span class="t-ver">${m[5]}</span>`;
  if ((m = line.match(STATUS))) {
    const c = m[3][0];
    return `<span class="t-ver">${m[1]}</span>${m[2]}<span class="t-status s${c}">${m[3]}</span>${m[4]}<span class="t-reason">${esc(m[5])}</span>`;
  }
  if ((m = line.match(PSEUDO))) return `<span class="t-hname">${esc(m[1])}</span>${esc(m[2])}<span class="t-hval">${esc(m[3])}</span>`;
  if ((m = line.match(HEADER))) return `<span class="t-hname">${esc(m[1])}</span>${m[2]}${m[3]}<span class="t-hval">${esc(m[4])}</span>`;
  return esc(line);
}

export function renderWire(code: string, title = 'Message', meta: Record<string, string | true> = {}): string {
  const lang = String(meta.lang || (meta.http ? 'http' : meta.json ? 'json' : 'text'));
  const crlf = !!meta.crlf;
  const groups = parse(code);
  const state = { body: false };
  const hasNotes = groups.some((g) => g.note);
  const label = meta.label ? `<div class="w-bar"><span class="w-dots"><i></i><i></i><i></i></span><span class="w-label">${esc(String(meta.label))}</span>${meta.dir ? `<span class="w-dir">${esc(String(meta.dir))}</span>` : ''}</div>` : '';
  let n = 0;
  const rows = groups
    .map((g) => {
      const code = g.lines
        .map((l) => {
          n++;
          const html = lang === 'http' ? http(l, state, !!g.note) : lang === 'json' ? json(l) : esc(l) || ' ';
          const end = crlf && lang === 'http' && !(state.body && !html.includes('t-crlf')) ? '<span class="t-eol">␍␊</span>' : '';
          return `<span class="w-ln"><span class="w-n">${n}</span><span class="w-c">${html || ' '}${end}</span></span>`;
        })
        .join('');
      return `<div class="w-row${g.note ? ' has-note' : ''}${g.lines.length > 1 ? ' multi' : ''}"><div class="w-code">${code}</div>${hasNotes ? `<div class="w-note">${g.note ? `<span>${esc(g.note).replace(/`([^`]+)`/g, '<code>$1</code>')}</span>` : ''}</div>` : ''}</div>`;
    })
    .join('');
  return `<div class="wire${hasNotes ? ' with-notes' : ''} lang-${lang}" role="group" aria-label="${esc(title)}">${label}<div class="w-body">${rows}</div></div>`;
}
