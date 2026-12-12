/** Tiny inline formatter for short strings passed as props: `code`, **bold**, *em*. */
export function inlineMd(s: string): string {
  // JSX attribute strings decode entities, but strings inside {[...]} arrays do not: decode the common ones here.
  s = s.replace(/&(quot|apos|#39|lt|gt|amp);/g, (_, e) => ({ quot: '"', apos: "'", '#39': "'", lt: '<', gt: '>', amp: '&' } as Record<string, string>)[e]);
  const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
  return s
    .split(/(`[^`]+`)/g)
    .map((part) =>
      part.startsWith('`') && part.endsWith('`') && part.length > 1
        ? `<code>${esc(part.slice(1, -1))}</code>`
        : esc(part)
            .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
            .replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>')
    )
    .join('');
}
