// Turns diagram code fences into <Diagram> components, before Expressive Code sees them.
//   ```sequence title="Preflighted CORS request"
//   B: Browser [browser]
//   B -> S: OPTIONS /items/9
//   ```
const TYPES = new Set(['sequence', 'arch', 'flow', 'state', 'stack', 'wire', 'timeline', 'chart', 'packet']);

function visit(node, fn, parent) {
  fn(node, parent);
  if (node.children) for (const c of [...node.children]) visit(c, fn, node);
}

export function remarkDiagrams() {
  return (tree) => {
    visit(tree, (node, parent) => {
      if (node.type !== 'code' || !TYPES.has(node.lang) || !parent) return;
      const attr = (name, value) => ({ type: 'mdxJsxAttribute', name, value });
      const jsx = {
        type: 'mdxJsxFlowElement',
        name: 'Diagram',
        attributes: [attr('type', node.lang), attr('code', node.value), attr('meta', node.meta || '')],
        children: [],
        position: node.position,
      };
      parent.children[parent.children.indexOf(node)] = jsx;
    });
  };
}
