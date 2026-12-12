// Client behaviour for every page. No framework: small, fast, progressive.
const $ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector<T>(s);
const $$ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => Array.from(r.querySelectorAll<T>(s));
const BASE = document.body.dataset.base || '/';
const store = {
  get<T>(k: string, d: T): T { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : d; } catch { return d; } },
  set(k: string, v: unknown) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
};

// ---------- theme ----------
$('#themeBtn')?.addEventListener('click', () => {
  const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem('bfp-theme', t); } catch { /* ignore */ }
});

// ---------- mobile nav ----------
$('#menuBtn')?.addEventListener('click', () => document.body.classList.toggle('nav-open'));
$('#scrim')?.addEventListener('click', () => document.body.classList.remove('nav-open'));
document.addEventListener('click', (e) => {
  const sw = $<HTMLDetailsElement>('.course-switch');
  if (sw?.open && !(e.target as Element).closest('.course-switch')) sw.open = false;
});

// ---------- progress ----------
let done: string[] = store.get('fp-done', []);
(function migrateLegacy() {
  if (store.get('fp-migrated', false)) return;
  const legacy: Record<string, string> = JSON.parse(document.body.dataset.legacy || '{}');
  const old: number[] = store.get('bfp-done', []);
  if (Object.keys(legacy).length) {
    for (const n of old) if (legacy[n] && !done.includes(legacy[n])) done.push(legacy[n]);
    const steps: Record<string, boolean> = store.get('bfp-steps', {});
    const now: Record<string, boolean> = store.get('fp-steps', {});
    for (const [k, v] of Object.entries(steps)) now['backend-' + k] = v;
    store.set('fp-steps', now);
    store.set('fp-done', done);
    store.set('fp-migrated', true);
  }
})();
const isDone = (id: string) => done.includes(id);
function renderProgress() {
  for (const el of $$('[data-lesson]')) {
    const id = el.dataset.lesson!;
    if (el.classList.contains('mark-done')) {
      el.classList.toggle('is-done', isDone(id));
      el.textContent = isDone(id) ? '✓ Completed' : 'Mark as complete';
    } else el.classList.toggle('done', isDone(id));
  }
  const count = (attr: string) => (el: HTMLElement) => { const ids = (el.getAttribute(attr) || '').split(',').filter(Boolean); return [ids.filter(isDone).length, ids.length]; };
  for (const el of $$('[data-progress]')) {
    const [k, n] = count('data-progress')(el);
    const bar = $<HTMLElement>('.sc-bar i', el);
    const txt = $('.sc-text', el);
    if (bar) bar.style.width = (n ? (k / n) * 100 : 0) + '%';
    if (txt) txt.textContent = k ? `${k}/${n}` : '';
    if (el.classList.contains('mod-progress')) el.textContent = k ? `${k}/${n} done` : '';
  }
  for (const el of $$('[data-progress-bar]')) { const [k, n] = count('data-progress-bar')(el); el.style.width = (n ? (k / n) * 100 : 0) + '%'; }
  for (const el of $$('[data-progress-text]')) { const [k, n] = count('data-progress-text')(el); el.textContent = `${k} of ${n} lessons completed`; }
}
document.addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLElement>('.mark-done');
  if (!b) return;
  const id = b.dataset.lesson!;
  done = isDone(id) ? done.filter((x) => x !== id) : [...done, id];
  store.set('fp-done', done);
  renderProgress();
});
renderProgress();

// remember where the reader is, per course
const course = document.body.dataset.course;
const active = $<HTMLAnchorElement>('.sidebar a.active');
type Last = Record<string, { url: string; title: string; at: number }>;
const last: Last = store.get('fp-last', {});
if (course && active && document.body.classList.contains('lesson')) {
  last[course] = { url: location.pathname, title: $('.t', active)?.textContent || document.title, at: Date.now() };
  store.set('fp-last', last);
}
for (const b of $$<HTMLAnchorElement>('[data-continue]')) {
  const l = last[b.dataset.continue!];
  if (l) { b.href = l.url; b.textContent = `Continue: ${l.title}`; }
}
const recent = Object.values(last).sort((a, b) => b.at - a.at)[0];
for (const b of $$<HTMLAnchorElement>('[data-continue-any]')) if (recent) { b.href = recent.url; b.textContent = `Continue: ${recent.title}`; }

// project checklists
const steps: Record<string, boolean> = store.get('fp-steps', {});
for (const ol of $$('[data-steps]')) {
  $$<HTMLInputElement>('.step-check', ol).forEach((c, i) => {
    const key = `${ol.dataset.steps}-s${i}`;
    c.checked = !!steps[key];
    c.addEventListener('change', () => { steps[key] = c.checked; store.set('fp-steps', steps); });
  });
}

// ---------- reading progress + toc ----------
const prog = $('#readProgress');
const tocLinks = $$<HTMLAnchorElement>('.toc a');
const heads = tocLinks.map((l) => document.getElementById(decodeURIComponent(l.hash.slice(1)))).filter(Boolean) as HTMLElement[];
let ticking = false;
function onScroll() {
  ticking = false;
  const h = document.documentElement, max = h.scrollHeight - h.clientHeight;
  if (prog) prog.style.width = (max > 0 ? (h.scrollTop / max) * 100 : 0) + '%';
  let cur: string | null = null;
  for (const el of heads) if (el.getBoundingClientRect().top < 140) cur = el.id;
  tocLinks.forEach((l) => l.classList.toggle('current', decodeURIComponent(l.hash.slice(1)) === cur));
}
document.addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
onScroll();
// keep the active sidebar item in view
const side = $('#sidebar');
if (active && side) side.scrollTop = active.offsetTop - side.clientHeight / 2;

// ---------- tabs (language switcher) ----------
for (const tabs of $$('[data-tabs]')) {
  const group = tabs.dataset.tabs!;
  const panels = $$(':scope > .tab-panels > .tab-panel', tabs);
  const list = $(':scope > .tab-list', tabs)!;
  panels.forEach((p, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.role = 'tab'; b.textContent = p.dataset.label || `Tab ${i + 1}`; b.dataset.label = p.dataset.label;
    b.addEventListener('click', () => { selectTab(group, p.dataset.label!); store.set('fp-tab-' + group, p.dataset.label); });
    list.appendChild(b);
  });
}
function selectTab(group: string, label: string) {
  for (const tabs of $$(`[data-tabs="${group}"]`)) {
    const panels = $$(':scope > .tab-panels > .tab-panel', tabs);
    const has = panels.some((p) => p.dataset.label === label);
    const pick = has ? label : panels[0]?.dataset.label;
    panels.forEach((p) => (p.hidden = p.dataset.label !== pick));
    $$<HTMLButtonElement>(':scope > .tab-list > button', tabs).forEach((b) => b.setAttribute('aria-selected', String(b.dataset.label === pick)));
  }
}
for (const g of new Set($$('[data-tabs]').map((t) => t.dataset.tabs!))) selectTab(g, store.get('fp-tab-' + g, ''));

// ---------- quizzes ----------
for (const q of $$('[data-quiz]')) {
  const b = $<HTMLButtonElement>('[data-quiz-all]', q)!;
  b.addEventListener('click', () => {
    const ds = $$<HTMLDetailsElement>('details', q);
    const open = !ds.every((d) => d.open);
    ds.forEach((d) => (d.open = open));
    b.textContent = open ? 'Hide all' : 'Reveal all';
  });
}
for (const m of $$('[data-mcq]')) {
  const ans = Number(m.dataset.answer);
  m.addEventListener('click', (e) => {
    const o = (e.target as Element).closest<HTMLButtonElement>('.mcq-opt');
    if (!o || m.classList.contains('answered')) return;
    m.classList.add('answered');
    const i = Number(o.dataset.i);
    o.classList.add(i === ans ? 'right' : 'wrong');
    $$('.mcq-opt', m)[ans]?.classList.add('right');
    const why = $('.mcq-why', m);
    if (why) { why.hidden = false; why.insertAdjacentHTML('afterbegin', `<strong class="${i === ans ? 'ok' : 'no'}">${i === ans ? 'Correct.' : 'Not quite.'}</strong> `); }
  });
}

// ---------- diagrams: mark shrunken ones, open any of them full screen ----------
const markScaled = () => {
  for (const box of $$('.dg-box')) {
    const svg = $<SVGSVGElement>('svg.dg-svg', box);
    const natural = svg ? Number(svg.getAttribute('width')) : 0;
    box.classList.toggle('is-scaled', !!svg && svg.getBoundingClientRect().width < natural * 0.92);
  }
};
markScaled();
addEventListener('resize', markScaled, { passive: true });
let dgDialog: HTMLDialogElement | null = null;
document.addEventListener('click', (e) => {
  const btn = (e.target as Element).closest<HTMLButtonElement>('[data-dg-zoom]');
  if (!btn) return;
  const fig = btn.closest('figure');
  const svg = fig?.querySelector('svg.dg-svg');
  if (!fig || !svg) return;
  if (!dgDialog) {
    dgDialog = document.createElement('dialog');
    dgDialog.className = 'dg-dialog';
    dgDialog.innerHTML = '<div class="dg-dialog-bar"><strong></strong><button type="button" data-close>Close <kbd>Esc</kbd></button></div><div class="dg-dialog-body"></div>';
    dgDialog.addEventListener('click', (ev) => {
      if (ev.target === dgDialog || (ev.target as Element).closest('[data-close]')) dgDialog!.close();
    });
    document.body.append(dgDialog);
  }
  $('strong', dgDialog)!.textContent = fig.querySelector('figcaption')?.textContent || svg.getAttribute('aria-label') || 'Diagram';
  $('.dg-dialog-body', dgDialog)!.replaceChildren(svg.cloneNode(true));
  dgDialog.showModal();
});

// ---------- case-study level filter ----------
for (const f of $$('.lvl-filter')) {
  f.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('button');
    if (!b) return;
    $$('button', f).forEach((x) => x.classList.toggle('on', x === b));
    const lv = b.dataset.level;
    for (const c of $$<HTMLElement>('.ch-cards.wide .ch-card')) c.hidden = !!lv && c.dataset.level !== lv;
  });
}

// ---------- glossary filter ----------
const gf = $<HTMLInputElement>('#glossFilter');
gf?.addEventListener('input', () => {
  const q = gf.value.trim().toLowerCase();
  for (const it of $$('.g-item')) it.style.display = !q || it.textContent!.toLowerCase().includes(q) ? '' : 'none';
  for (const h of $$('.glossary h2')) {
    const dl = h.nextElementSibling as HTMLElement;
    const any = Array.from(dl.children).some((c) => (c as HTMLElement).style.display !== 'none');
    h.style.display = dl.style.display = any ? '' : 'none';
  }
});

// ---------- search (Pagefind) ----------
const dlg = $<HTMLDialogElement>('#searchDialog');
const input = $<HTMLInputElement>('#searchInput');
const results = $('#searchResults');
let pagefind: any = null, filter = '', sel = -1, seq = 0;
async function loadPagefind() {
  if (pagefind) return pagefind;
  try {
    pagefind = await import(/* @vite-ignore */ `${BASE}pagefind/pagefind.js`);
    await pagefind.options({ baseUrl: BASE, excerptLength: 22 });
    pagefind.init();
  } catch {
    pagefind = false;
  }
  return pagefind;
}
function openSearch() {
  if (!dlg) return;
  const cur = $('.course-switch .cs-label')?.textContent?.trim();
  const btn = $$<HTMLButtonElement>('.sd-filters button').find((b) => b.dataset.filter === cur);
  if (btn && !dlg.open) { $$('.sd-filters button').forEach((b) => b.classList.toggle('on', b === btn)); filter = cur || ''; }
  dlg.showModal();
  input?.focus();
  input?.select();
  loadPagefind();
}
$('#searchBtn')?.addEventListener('click', openSearch);
document.addEventListener('keydown', (e) => {
  const typing = /INPUT|TEXTAREA|SELECT/.test((document.activeElement as HTMLElement)?.tagName || '');
  if ((e.key === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !typing)) { e.preventDefault(); openSearch(); }
});
dlg?.addEventListener('click', (e) => { if (e.target === dlg || (e.target as Element).closest('[data-close]')) dlg.close(); });
$('.sd-filters')?.addEventListener('click', (e) => {
  const b = (e.target as Element).closest<HTMLButtonElement>('button');
  if (!b) return;
  $$('.sd-filters button').forEach((x) => x.classList.toggle('on', x === b));
  filter = b.dataset.filter || '';
  runSearch();
});
let timer: number | undefined;
input?.addEventListener('input', () => { clearTimeout(timer); timer = window.setTimeout(runSearch, 90); });
input?.addEventListener('keydown', (e) => {
  const items = $$<HTMLAnchorElement>('a', results!);
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    sel = Math.max(0, Math.min(items.length - 1, sel + (e.key === 'ArrowDown' ? 1 : -1)));
    items.forEach((a, i) => a.classList.toggle('sel', i === sel));
    items[sel]?.scrollIntoView({ block: 'nearest' });
  } else if (e.key === 'Enter' && items.length) location.href = items[sel > -1 ? sel : 0].href;
});
const escH = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
async function runSearch() {
  if (!results || !input) return;
  const q = input.value.trim();
  const my = ++seq;
  if (!q) { results.innerHTML = '<p class="sd-empty">Type to search every lesson, concept and case study.</p>'; return; }
  const pf = await loadPagefind();
  if (my !== seq) return;
  if (!pf) { results.innerHTML = '<p class="sd-empty">Search is available on the built site (<code>npm run build</code>, then <code>npm run preview</code>).</p>'; return; }
  const res = await pf.search(q, filter ? { filters: { course: filter } } : {});
  if (my !== seq) return;
  const top = await Promise.all(res.results.slice(0, 10).map((r: any) => r.data()));
  if (my !== seq) return;
  sel = -1;
  if (!top.length) { results.innerHTML = `<p class="sd-empty">No results for “${escH(q)}”.</p>`; return; }
  results.innerHTML = top
    .map((d: any) => {
      const subs = (d.sub_results || []).filter((s: any) => s.url !== d.url).slice(0, 3);
      return `<div class="sr"><a class="sr-main" href="${d.url}"><span class="sr-course">${escH(d.filters?.course?.[0] || '')}</span><span class="sr-title">${escH(d.meta?.title || '')}</span><span class="sr-ex">${d.excerpt}</span></a>${subs
        .map((s: any) => `<a class="sr-sub" href="${s.url}"><span class="sr-title">↳ ${escH(s.title)}</span><span class="sr-ex">${s.excerpt}</span></a>`)
        .join('')}</div>`;
    })
    .join('');
}
