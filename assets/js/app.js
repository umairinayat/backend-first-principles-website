(function () {
  'use strict';
  var root = document.body.dataset.root || '';
  var store = {
    get: function (k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  };

  // ----- theme -----
  var themeBtn = document.getElementById('themeBtn');
  if (!store.get('bfp-theme-set', false) && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches) document.documentElement.dataset.theme = 'dark';
  themeBtn && themeBtn.addEventListener('click', function () {
    var t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = t;
    try { localStorage.setItem('bfp-theme', t); } catch (e) {}
    store.set('bfp-theme-set', true);
  });

  // ----- mobile nav -----
  var menuBtn = document.getElementById('menuBtn'), scrim = document.getElementById('scrim');
  menuBtn && menuBtn.addEventListener('click', function () { document.body.classList.toggle('nav-open'); });
  scrim && scrim.addEventListener('click', function () { document.body.classList.remove('nav-open'); });

  // ----- progress tracking -----
  var done = store.get('bfp-done', []);
  function isDone(n) { return done.indexOf(n) !== -1; }
  function render() {
    document.querySelectorAll('[data-ch]').forEach(function (el) {
      var n = +el.dataset.ch;
      if (el.classList.contains('mark-done')) {
        el.classList.toggle('is-done', isDone(n));
        el.textContent = isDone(n) ? '✓ Completed' : 'Mark as complete';
      } else el.classList.toggle('done', isDone(n));
    });
    document.querySelectorAll('.mod-progress').forEach(function (el) {
      var chs = el.dataset.mod.split(',').map(Number);
      var k = chs.filter(isDone).length;
      el.textContent = k ? k + '/' + chs.length + ' done' : '';
    });
    var bar = document.getElementById('overallBar'), txt = document.getElementById('overallText');
    if (bar) { bar.style.width = (done.length / 31 * 100) + '%'; txt.textContent = done.length + ' of 31 chapters completed'; }
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest('.mark-done');
    if (!b) return;
    var n = +b.dataset.ch;
    done = isDone(n) ? done.filter(function (x) { return x !== n; }) : done.concat(n);
    store.set('bfp-done', done); render();
  });
  render();

  // remember last chapter, offer "continue"
  if (document.body.classList.contains('chapter')) {
    var a = document.querySelector('.sidebar a.active');
    if (a) store.set('bfp-last', { url: 'chapters/' + a.getAttribute('href').split('/').pop(), title: a.querySelector('.t').textContent });
  }
  var cont = document.getElementById('continueBtn'), last = store.get('bfp-last', null);
  if (cont && last) { cont.href = root + last.url; cont.textContent = 'Continue: ' + last.title; }

  // project step checkboxes
  var steps = store.get('bfp-steps', {});
  document.querySelectorAll('.step-check').forEach(function (c) {
    c.checked = !!steps[c.dataset.key];
    c.addEventListener('change', function () { steps[c.dataset.key] = c.checked; store.set('bfp-steps', steps); });
  });

  // ----- reading progress + toc highlight -----
  var prog = document.getElementById('readProgress');
  var tocLinks = Array.prototype.slice.call(document.querySelectorAll('.toc a'));
  var heads = tocLinks.map(function (l) { return document.getElementById(l.getAttribute('href').slice(1)); }).filter(Boolean);
  function onScroll() {
    var h = document.documentElement, max = h.scrollHeight - h.clientHeight;
    if (prog) prog.style.width = (max > 0 ? h.scrollTop / max * 100 : 0) + '%';
    var cur = null;
    heads.forEach(function (el) { if (el.getBoundingClientRect().top < 140) cur = el.id; });
    tocLinks.forEach(function (l) { l.classList.toggle('current', l.getAttribute('href') === '#' + cur); });
  }
  document.addEventListener('scroll', onScroll, { passive: true }); onScroll();

  // ----- copy code -----
  document.addEventListener('click', function (e) {
    var b = e.target.closest('.copy');
    if (!b) return;
    var code = b.closest('figure').querySelector('code').innerText;
    var ok = function () { b.textContent = 'Copied'; setTimeout(function () { b.textContent = 'Copy'; }, 1400); };
    if (navigator.clipboard) navigator.clipboard.writeText(code).then(ok, function () {});
  });

  // ----- glossary filter -----
  var gf = document.getElementById('glossFilter');
  gf && gf.addEventListener('input', function () {
    var q = gf.value.trim().toLowerCase();
    document.querySelectorAll('.g-item').forEach(function (it) { it.style.display = !q || it.textContent.toLowerCase().indexOf(q) !== -1 ? '' : 'none'; });
    document.querySelectorAll('.glossary h2').forEach(function (h) {
      var dl = h.nextElementSibling, any = Array.prototype.some.call(dl.children, function (c) { return c.style.display !== 'none'; });
      h.style.display = dl.style.display = any ? '' : 'none';
    });
  });

  // ----- search -----
  var input = document.getElementById('searchInput'), box = document.getElementById('searchResults');
  var loaded = false, sel = -1;
  function load(cb) {
    if (loaded) return cb();
    var s = document.createElement('script'); s.src = root + 'assets/js/search-index.js';
    s.onload = function () { loaded = true; cb(); }; document.head.appendChild(s);
  }
  function escH(s) { return s.replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function search(q) {
    var terms = q.toLowerCase().split(/\s+/).filter(function (t) { return t.length > 1; });
    if (!terms.length) { box.hidden = true; return; }
    var res = [];
    (window.SEARCH_INDEX || []).forEach(function (d) {
      var s = d.s.toLowerCase(), t = d.t.toLowerCase(), score = 0, all = true;
      terms.forEach(function (w) {
        var inS = s.indexOf(w) !== -1, n = t.split(w).length - 1;
        if (!inS && !n) all = false;
        score += (inS ? 12 : 0) + Math.min(n, 8);
      });
      if (all) res.push({ d: d, score: score });
    });
    res.sort(function (a, b) { return b.score - a.score; });
    res = res.slice(0, 12);
    if (!res.length) { box.innerHTML = '<div class="empty">No results for “' + escH(q) + '”</div>'; box.hidden = false; return; }
    var re = new RegExp('(' + terms.map(function (t) { return t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('|') + ')', 'gi');
    box.innerHTML = res.map(function (r) {
      var t = r.d.t, i = t.toLowerCase().indexOf(terms[0]); i = Math.max(0, i - 60);
      var snip = (i > 0 ? '…' : '') + t.slice(i, i + 170) + '…';
      return '<a href="' + root + r.d.u + '"><div class="r-c">' + escH(r.d.c) + '</div><div class="r-s">' + escH(r.d.s).replace(re, '<mark>$1</mark>') + '</div><div class="r-t">' + escH(snip).replace(re, '<mark>$1</mark>') + '</div></a>';
    }).join('');
    box.hidden = false; sel = -1;
  }
  if (input) {
    var timer;
    input.addEventListener('focus', function () { load(function () {}); });
    input.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(function () { load(function () { search(input.value); }); }, 120); });
    input.addEventListener('keydown', function (e) {
      var items = box.querySelectorAll('a');
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault(); sel = Math.max(0, Math.min(items.length - 1, sel + (e.key === 'ArrowDown' ? 1 : -1)));
        items.forEach(function (a, i) { a.classList.toggle('sel', i === sel); });
      } else if (e.key === 'Enter' && items[sel > -1 ? sel : 0]) { location.href = items[sel > -1 ? sel : 0].href; }
      else if (e.key === 'Escape') { box.hidden = true; input.blur(); }
    });
    document.addEventListener('click', function (e) { if (!e.target.closest('.search')) box.hidden = true; });
    document.addEventListener('keydown', function (e) {
      if (e.key === '/' && document.activeElement.tagName !== 'INPUT') { e.preventDefault(); input.focus(); }
    });
  }
})();
