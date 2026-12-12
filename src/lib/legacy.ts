// Pages for every URL of the old static site, so links and bookmarks keep working.
import redirects from '../data/redirects.json';
import { withBase } from './courses';

const map = redirects as Record<string, string>;
export function legacyPaths(folder: string) {
  return Object.entries(map)
    .filter(([from]) => from.startsWith(folder + '/') && from !== 'system-design/index.html')
    .map(([from, to]) => ({ params: { file: from.slice(folder.length + 1).replace(/\.html$/, '') }, props: { to: to === '/system-design/cases/' ? '/system-design/#case-studies' : to } }));
}
export function redirectPage(to: string): Response {
  const url = withBase(to);
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Moved</title><link rel="canonical" href="${url}"><meta name="robots" content="noindex"><meta http-equiv="refresh" content="0; url=${url}"><script>location.replace(${JSON.stringify(url)} + location.hash)</script></head><body><p>This page moved to <a href="${url}">${url}</a>.</p></body></html>`;
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
