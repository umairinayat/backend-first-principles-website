// Small rehype plugins for lesson content. No dependencies beyond github-slugger.
import GithubSlugger from 'github-slugger';

function walk(node, fn, parent = null) {
  fn(node, parent);
  if (node.children) for (const c of [...node.children]) walk(c, fn, node);
}
const textOf = (n) => (n.type === 'text' ? n.value : (n.children || []).map(textOf).join(''));
const isEl = (n, ...tags) => n && n.type === 'element' && (!tags.length || tags.includes(n.tagName));

/** Prefix root-relative links and images with the site base path. */
export function rehypeBase({ base = '/' } = {}) {
  const b = base.replace(/\/$/, '');
  const fix = (v) => (typeof v === 'string' && v.startsWith('/') && !v.startsWith('//') && b && !v.startsWith(b + '/') ? b + v : v);
  return (tree) => {
    if (!b) return;
    walk(tree, (n) => {
      if (n.type !== 'element') return;
      if (n.properties?.href) n.properties.href = fix(n.properties.href);
      if (n.properties?.src) n.properties.src = fix(n.properties.src);
    });
  };
}

/**
 * Stable heading ids, a hover anchor, and the "Going deeper" heading style.
 * Concept pages list their concepts in frontmatter ({ id, title }) and link to #id from the page header and
 * the course index. The heading keeps its own id (the table of contents uses it); an empty anchor carrying
 * the concept id goes right before it.
 */
export function rehypeHeadings() {
  const norm = (t) => t.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  return (tree, file) => {
    const slugger = new GithubSlugger();
    const concepts = file?.data?.astro?.frontmatter?.concepts || [];
    const byTitle = new Map(concepts.map((c) => [norm(c.title), c.id]));
    walk(tree, (n, parent) => {
      if (!isEl(n, 'h2', 'h3')) return;
      const text = textOf(n).trim();
      if (!n.properties.id) n.properties.id = slugger.slug(text);
      const alias = n.tagName === 'h2' && byTitle.get(norm(text));
      if (alias && alias !== n.properties.id && parent) {
        parent.children.splice(parent.children.indexOf(n), 0, { type: 'element', tagName: 'span', properties: { id: alias, className: ['anchor-alias'] }, children: [] });
        byTitle.delete(norm(text));
      }
      const m = n.tagName === 'h2' && text.match(/^Going deeper:\s*/i);
      if (m) {
        n.properties.className = [...(n.properties.className || []), 'gd'];
        // strip the prefix from the first text node and add a tag
        const first = n.children.find((c) => c.type === 'text');
        if (first) first.value = first.value.replace(/^Going deeper:\s*/i, '');
        n.children.unshift({ type: 'element', tagName: 'span', properties: { className: ['gd-tag'] }, children: [{ type: 'text', value: 'Going deeper' }] });
      }
      n.children.unshift({ type: 'element', tagName: 'a', properties: { className: ['anchor'], href: '#' + n.properties.id, ariaHidden: 'true', tabIndex: -1 }, children: [] });
    });
  };
}

/** Wrap tables so they scroll on small screens. */
export function rehypeTables() {
  return (tree) => {
    walk(tree, (n, parent) => {
      if (!isEl(n, 'table') || !parent || (isEl(parent, 'div') && (parent.properties.className || []).includes('table-wrap'))) return;
      const i = parent.children.indexOf(n);
      parent.children[i] = { type: 'element', tagName: 'div', properties: { className: ['table-wrap'] }, children: [n] };
    });
  };
}

/** Open external links in a new tab, safely. */
export function rehypeExternalLinks() {
  return (tree) => {
    walk(tree, (n) => {
      if (!isEl(n, 'a')) return;
      const href = String(n.properties.href || '');
      if (/^https?:\/\//.test(href)) { n.properties.target = '_blank'; n.properties.rel = ['noopener', 'noreferrer']; }
    });
  };
}
