// @ts-check
import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import expressiveCode from 'astro-expressive-code';
import { rehypeBase, rehypeHeadings, rehypeTables, rehypeExternalLinks } from './src/lib/rehype.mjs';
import { remarkDiagrams } from './src/lib/remark-diagrams.mjs';

// GitHub Pages serves this repository under /backend-first-principles-website/.
// Override with BASE_PATH=/ when hosting at a domain root (Netlify, Vercel, a custom domain).
const base = process.env.BASE_PATH ?? '/backend-first-principles-website/';
const site = process.env.SITE_URL ?? 'https://umairinayat.github.io';

export default defineConfig({
  site,
  base,
  trailingSlash: 'always',
  build: { format: 'directory' },
  integrations: [
    expressiveCode(), // options: ec.config.mjs
    mdx(),
  ],
  markdown: {
    remarkPlugins: [remarkDiagrams],
    rehypePlugins: [[rehypeBase, { base }], rehypeHeadings, rehypeTables, rehypeExternalLinks],
  },
  vite: {
    build: { assetsInlineLimit: 0 },
  },
});
