import { parse } from 'node-html-parser';
import fs from 'fs'; import path from 'path';
const root = process.argv[2];
const dirs = ['chapters','modules','system-design'];
const counts = {}; const parents = {};
for (const d of [...dirs, '.']) {
  for (const f of fs.readdirSync(path.join(root,d)).filter(f=>f.endsWith('.html'))) {
    const doc = parse(fs.readFileSync(path.join(root,d,f),'utf8'));
    const main = doc.querySelector('main'); if (!main) continue;
    const walk = (n, depth) => { for (const c of n.childNodes) { if (c.nodeType!==1) continue;
      const key = `${d}:${c.rawTagName}${c.classList.length? '.'+[...c.classList.values()].join('.') : ''}`;
      counts[key]=(counts[key]||0)+1; walk(c, depth+1);} };
    walk(main,0);
  }
}
Object.entries(counts).sort((a,b)=>a[0].localeCompare(b[0])).forEach(([k,v])=>console.log(v,k));
