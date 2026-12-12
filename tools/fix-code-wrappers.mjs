// Removes the <code>…</code> wrapper the HTML migration left inside fenced code blocks.
// Usage: node tools/fix-code-wrappers.mjs <file-or-dir>...
import fs from 'node:fs';
import path from 'node:path';

const walk = (p) => fs.statSync(p).isDirectory()
  ? fs.readdirSync(p).flatMap((n) => walk(path.join(p, n)))
  : p.endsWith('.mdx') ? [p] : [];

let files = 0, blocks = 0;
for (const f of process.argv.slice(2).flatMap(walk)) {
  const src = fs.readFileSync(f, 'utf8');
  let n = 0;
  const out = src.replace(/^([ \t]*)(`{3,}|~{3,})([^\n]*)\n([\s\S]*?)\n\1\2[ \t]*$/gm, (all, ind, fence, info, body) => {
    const fixed = body.replace(/^([ \t]*)<code>/, '$1').replace(/<\/code>([ \t]*)$/, '$1');
    if (fixed === body) return all;
    n++;
    return `${ind}${fence}${info}\n${fixed}\n${ind}${fence}`;
  });
  if (n) { fs.writeFileSync(f, out); files++; blocks += n; }
}
console.log(`fixed ${blocks} code blocks in ${files} files`);
