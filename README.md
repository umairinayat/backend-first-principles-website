# Backend Engineering from First Principles

**by Umair Inayat**

The complete course as a static website: 7 modules, 30 chapters and an epilogue, a visual System Design guide, with diagrams, code samples, self-check questions, module projects, interview questions, a glossary and full-text search.

## What is inside

```
index.html            Home page: cover, progress, modules
modules/              7 module pages (overview, outcomes, key concepts,
                      cheat sheet, hands-on project, exercises,
                      interview questions, further reading)
chapters/             31 chapter pages
glossary.html         Every glossary term, linked to its chapter
system-design/        System Design, Visualized: overview and interview
                      framework, 20 concept pages (136 concepts with
                      animated flows and interactive simulations)
                      and 62 case studies (Easy/Medium/Hard)
404.html              Not-found page
assets/css/style.css  Styles (light and dark themes)
assets/js/app.js      Search, progress tracking, theme, table of contents
assets/js/sd.js       Animation engine and simulations for system design
assets/js/sd-adv2.js  Networking, security, database-internals and resilience simulations
assets/js/sd-adv.js   Advanced simulations (LSM, WAL, MVCC, Raft log, CRDTs…)
assets/js/search-index.js  Search data
assets/img/           Diagrams, cover and favicon
```

No build step and no dependencies: every file is plain HTML, CSS and JavaScript.

## Run it locally

Open `index.html` directly, or serve the folder (recommended, so search loads the same way it will online):

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

## Publish it

**GitHub Pages**

```bash
git init
git add .
git commit -m "Backend Engineering from First Principles"
git branch -M main
git remote add origin https://github.com/<your-username>/<repo>.git
git push -u origin main
```

Then in the repository: Settings → Pages → Build and deployment → Source: *Deploy from a branch*, Branch: `main`, folder `/ (root)`. The `.nojekyll` file is already included.

**Netlify / Vercel / Cloudflare Pages**: import the repository and leave the build command empty; the publish directory is the repository root.

## Notes

- Reading progress, completed chapters and project checklists are stored in the reader's browser (localStorage).
- Fonts load from Google Fonts; the site falls back to system fonts if they are blocked.

© 2026 Umair Inayat. All rights reserved.
