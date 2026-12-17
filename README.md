# First Principles

**Engineering courses by Umair Inayat**

A static site that hosts several courses side by side. Today it holds:

- **Backend Engineering from First Principles**: 7 modules, 30 chapters and an epilogue.
- **System Design, Visualized**: 136 building blocks with animated flows and simulations, and 62 case studies.
- **AI Security for LLM Applications**: 6 modules plus 9 case studies covering prompt injection, RAG security, agents and MCP, guardrails, production security and incident response.

Every chapter has diagrams that are drawn from text at build time (sequence, architecture, flow, state, layers, annotated wire messages, timelines, charts and packet layouts), code in Node.js, Python and Go, self-check questions, quizzes and a glossary. Search runs in the browser with Pagefind.

Built with [Astro](https://astro.build), MDX, [Expressive Code](https://expressive-code.com) and [ELK](https://eclipse.dev/elk/) for graph layout.

## Run it locally

Requires Node.js 22.23.4 or newer (Node 24 recommended).

```bash
npm install
npm run dev        # http://localhost:4321/backend-first-principles-website/
```

```bash
npm run build      # static site in dist/, plus the Pagefind search index
npm run preview    # serve dist/ to check the production build
```

Search only works after `npm run build`, because the index is built from the finished pages.

## Where things live

```
src/site.config.ts              Site name, author, tagline: change them here
src/content/courses/<id>.yaml   One file per course: title, modules, lesson order
src/content/lessons/<id>/       The course's lessons, one .mdx file each
src/content/lessons/<id>/modules/<module>.mdx   Optional module overview pages
src/components/mdx/             Components you can use in any lesson
src/lib/diagrams/               The diagram engine (text in, SVG out, at build time)
src/pages/authoring/            The author's guide: every component and diagram type, with examples
public/                         Images and static files, copied as they are
.github/workflows/deploy.yml    Builds and publishes to GitHub Pages
```

## Add a course

1. Create `src/content/courses/<course-id>.yaml`:

   ```yaml
   title: "Databases"
   titleEm: "from the Inside"        # optional, shown in italics
   order: 3                          # position on the home page
   status: published                 # or draft, or coming-soon
   level: "Intermediate"
   tagline: "One line for the course card."
   description: "A paragraph for the course page."
   accent: "#3D5A80"                 # optional accent colour
   modules:
     - slug: storage
       title: "How data is stored"
       summary: "Pages, rows and indexes"
       lessons:
         - pages-and-rows
         - b-trees
   ```

2. Add one `.mdx` file per lesson in `src/content/lessons/<course-id>/`, named after the entries in `lessons:` (for example `pages-and-rows.mdx`).

3. Run `npm run dev`. The course appears on the home page, at `/<course-id>/`, with its own sidebar, search scope, progress tracking and previous/next links.

The order of `modules` and `lessons` in the YAML decides the order everywhere on the site. Set `overview: true` on a module and add `src/content/lessons/<course-id>/modules/<module-slug>.mdx` to give it an overview page.

## Write a lesson

````mdx
---
title: "B-Trees"
subtitle: "How an index finds one row among millions"
navTitle: "B-Trees"            # optional short name for the sidebar
kind: chapter
number: 2
module: storage
summary: "Why databases use B-trees, and what a lookup costs."
---

<Outcomes>

- Explain why a B-tree lookup touches only a handful of pages.

</Outcomes>

## A lookup, page by page

```sequence title="Finding id = 42"
Q: Query [server]
R: Root page
L: Leaf page
Q -> R: id 42?
R --> Q: go to page 7
Q -> L: id 42?
L --> Q: row at offset 3 {ok}
```

<Callout kind="production">

Watch out for index bloat after mass deletes.

</Callout>
````

Components need no imports. Open **`/authoring/`** on the dev server for the full author's guide: every component, every diagram type with its source and the result, and the rules for writing MDX safely. The main ones:

| Component | Use it for |
| --- | --- |
| `<Outcomes>` | What the reader will be able to do |
| `<Callout kind="note \| tip \| warning \| production \| interview \| try">` | Asides |
| `<Tabs>` / `<Tab label="Node.js">` | The same code in several languages; the reader's choice is remembered |
| `<Compare>` | Two things side by side |
| `<MCQ>` | A multiple-choice check with an explanation |
| `<Quiz>` / `<Question>` | Self-check questions with hidden answers |
| `<KeyPoints>` | The recap at the end |
| `<Reading>` | Further reading links |

Diagram fences: `sequence`, `arch`, `flow`, `state`, `stack`, `wire`, `timeline`, `chart` and `packet`. They render to SVG at build time, follow the light and dark themes, and open full screen with a click.

## Publish

The included workflow builds the site and deploys it to GitHub Pages on every push to `main`.

One-time setup in the repository: **Settings → Pages → Build and deployment → Source: GitHub Actions**.

The site is built for `https://<user>.github.io/<repo>/`. To host it at a domain root instead (a custom domain, Netlify, Vercel, Cloudflare Pages), build with `BASE_PATH=/` and `SITE_URL=https://your-domain`:

```bash
BASE_PATH=/ SITE_URL=https://example.com npm run build
```

On Netlify, Vercel or Cloudflare Pages, set the build command to `npm run build`, the output directory to `dist`, and add those two environment variables.

## Notes

- Reading progress and completed lessons are stored in the reader's browser (localStorage). Progress from the old site carries over.
- Old URLs (`/chapters/…html`, `/modules/…html`, `/system-design/…html`) redirect to the new pages.

© 2026 Umair Inayat. All rights reserved.
