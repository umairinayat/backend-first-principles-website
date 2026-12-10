/* Fifth batch of simulations: ANN search, LLM batching, saga, 2PC, cache write policies, eviction, deployments, autoscaling. */
(function () {
  'use strict';
  var X = window.SD_EXTRA = window.SD_EXTRA || {};
  function cap(n, t) { return '<div class="viz-caption"><span class="cap-n">' + n + '</span><span>' + t + '</span></div>'; }
  function alive(root) { return document.body.contains(root); }
  function slider(H, root, label, min, max, step, val, fmt, onch) {
    var row = H.el('div', { class: 'viz-row' }); row.appendChild(H.el('span', {}, label));
    var r = H.el('input', { type: 'range', min: min, max: max, step: step, value: val, class: 'vrange' }); row.appendChild(r);
    var t = H.el('strong', {}, fmt(+val)); row.appendChild(t);
    r.addEventListener('input', function () { t.textContent = fmt(+r.value); onch(+r.value); });
    root.appendChild(row); return r;
  }

  /* ---------- Vector search: brute force vs IVF ---------- */
  X.ann = function (root, H) {
    var R = H.rng(7), P = [], K = 5, NC = 8, nprobe = 2, cents = [], q = { x: 300, y: 170 }, mode = 'ivf';
    var blobs = [[90, 80], [210, 260], [330, 70], [480, 220], [560, 90], [150, 170], [420, 300], [600, 280]];
    for (var i = 0; i < 400; i++) { var b = blobs[i % blobs.length], a = R() * 6.283, r = Math.sqrt(R()) * 70; P.push({ x: Math.max(8, Math.min(632, b[0] + Math.cos(a) * r)), y: Math.max(8, Math.min(332, b[1] + Math.sin(a) * r)) }); }
    // k-means
    for (i = 0; i < NC; i++) cents.push({ x: P[i * 37].x, y: P[i * 37].y });
    for (var it = 0; it < 10; it++) {
      P.forEach(function (p) { var bi = 0, bd = 1e9; cents.forEach(function (c, j) { var d = (p.x - c.x) * (p.x - c.x) + (p.y - c.y) * (p.y - c.y); if (d < bd) { bd = d; bi = j; } }); p.c = bi; });
      cents.forEach(function (c, j) { var s = P.filter(function (p) { return p.c === j; }); if (s.length) { c.x = s.reduce(function (a, p) { return a + p.x; }, 0) / s.length; c.y = s.reduce(function (a, p) { return a + p.y; }, 0) / s.length; } });
    }
    var COL = ['#2563eb', '#16a34a', '#d97706', '#9333ea', '#db2777', '#0891b2', '#65a30d', '#dc2626'];
    function d2(a, b) { return (a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y); }
    var vis = H.el('div'); root.appendChild(vis);
    function draw() {
      var exact = P.map(function (p, i) { return i; }).sort(function (a, b) { return d2(P[a], q) - d2(P[b], q); }).slice(0, K);
      var probed = cents.map(function (c, j) { return j; }).sort(function (a, b) { return d2(cents[a], q) - d2(cents[b], q); }).slice(0, nprobe);
      var cand = mode === 'ivf' ? P.map(function (p, i) { return i; }).filter(function (i) { return probed.indexOf(P[i].c) >= 0; }) : P.map(function (p, i) { return i; });
      var found = cand.slice().sort(function (a, b) { return d2(P[a], q) - d2(P[b], q); }).slice(0, K);
      var recall = found.filter(function (i) { return exact.indexOf(i) >= 0; }).length;
      var s = '<svg viewBox="0 0 640 340" class="ann-svg" role="img" aria-label="Vectors in 2D">';
      P.forEach(function (p, i) {
        var inC = mode !== 'ivf' || probed.indexOf(p.c) >= 0, f = found.indexOf(i) >= 0, ex = exact.indexOf(i) >= 0;
        s += '<circle cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="' + (f ? 6 : 3.2) + '" fill="' + COL[p.c] + '" opacity="' + (inC ? 0.9 : 0.15) + '"' + (f ? ' stroke="#111" stroke-width="2"' : '') + '/>';
        if (ex && !f) s += '<circle cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="8" fill="none" stroke="#dc2626" stroke-width="2" stroke-dasharray="3 2"/>';
      });
      if (mode === 'ivf') cents.forEach(function (c, j) { s += '<g><rect x="' + (c.x - 6) + '" y="' + (c.y - 6) + '" width="12" height="12" fill="' + COL[j] + '" stroke="#fff" stroke-width="2" transform="rotate(45 ' + c.x + ' ' + c.y + ')" opacity="' + (probed.indexOf(j) >= 0 ? 1 : 0.35) + '"/></g>'; });
      s += '<g class="ann-q"><circle cx="' + q.x + '" cy="' + q.y + '" r="9" fill="#111"/><text x="' + q.x + '" y="' + (q.y - 14) + '" text-anchor="middle">query</text></g></svg>';
      var work = cand.length + (mode === 'ivf' ? NC : 0);
      vis.innerHTML = s + '<div class="ann-stats"><div><b>' + work + '</b><span>distance computations</span></div><div><b>' + Math.round(400 / work * 10) / 10 + '×</b><span>less work than brute force</span></div><div class="' + (recall === K ? 'ok' : 'warn') + '"><b>' + recall + '/' + K + '</b><span>recall@5</span></div></div>' +
        cap('i', mode === 'ivf' ? 'IVF searched only the ' + nprobe + ' closest cluster' + (nprobe > 1 ? 's' : '') + ' (diamonds are centroids). Dashed red rings = true neighbours it missed because they sit in an unsearched cluster. Raise nprobe for recall, lower it for speed.' : 'Brute force compares the query with all 400 vectors: perfect recall, but the cost grows linearly with the dataset.');
    }
    root.addEventListener('click', function (e) { var sv = e.target.closest('svg.ann-svg'); if (!sv) return; var r = sv.getBoundingClientRect(); q = { x: Math.round((e.clientX - r.left) / r.width * 640), y: Math.round((e.clientY - r.top) / r.height * 340) }; draw(); });
    slider(H, root, 'nprobe (clusters searched):', 1, 8, 1, 2, function (v) { return v + ' of 8'; }, function (v) { nprobe = v; draw(); });
    H.controls(root, [H.sel([['ivf', 'IVF index (approximate)'], ['brute', 'Brute force (exact)']], function (v) { mode = v; draw(); }), H.btn('Random query', function () { q = { x: 20 + Math.round(Math.random() * 600), y: 20 + Math.round(Math.random() * 300) }; draw(); }, 'primary')]);
    root.appendChild(H.el('p', { class: 'muted small' }, 'Click anywhere on the plot to move the query. Real embeddings have hundreds of dimensions; 2D just makes the idea visible.'));
    root.insertBefore(vis, root.firstChild); draw();
  };

  /* ---------- LLM static vs continuous batching ---------- */
  X.llmbatch = function (root, H) {
    var SLOTS = 4, mode = 'cont', timer = null;
    var vis = H.el('div'); root.appendChild(vis);
    function reqs() { var R = H.rng(11), a = []; for (var i = 0; i < 14; i++) a.push({ id: i + 1, arr: Math.floor(i * 2.2), len: 3 + Math.floor(R() * (R() < 0.3 ? 22 : 8)) }); return a; }
    var st;
    function reset() { st = { t: 0, q: [], slots: [], done: [], all: reqs(), busy: 0, idle: 0, hist: [] }; for (var i = 0; i < SLOTS; i++) st.slots.push(null); }
    function tick() {
      var s = st;
      s.all.forEach(function (r) { if (r.arr === s.t) s.q.push({ id: r.id, len: r.len, left: r.len, arr: r.arr }); });
      var empty = s.slots.every(function (x) { return !x; });
      if (mode === 'cont' || empty) for (var i = 0; i < SLOTS; i++) if (!s.slots[i] && s.q.length) { s.slots[i] = s.q.shift(); s.slots[i].start = s.t; }
      var col = [];
      for (i = 0; i < SLOTS; i++) { var r = s.slots[i]; if (r && r.left > 0) { r.left--; s.busy++; col.push(r.id); if (r.left === 0) { r.end = s.t + 1; s.done.push(r); if (mode === 'cont') s.slots[i] = null; } } else { s.idle++; col.push(0); } }
      if (mode === 'static' && s.slots.every(function (x) { return !x || x.left === 0; })) for (i = 0; i < SLOTS; i++) s.slots[i] = null;
      s.hist.push(col); if (s.hist.length > 60) s.hist.shift(); s.t++;
    }
    var COL = ['#2563eb', '#16a34a', '#d97706', '#9333ea', '#db2777', '#0891b2', '#65a30d', '#dc2626', '#4f46e5', '#0d9488', '#ca8a04', '#c026d3', '#ea580c', '#475569'];
    function draw() {
      var s = st, cw = 11, svg = '<svg viewBox="0 0 ' + (60 * cw + 70) + ' ' + (SLOTS * 26 + 24) + '" class="lb-svg">';
      for (var i = 0; i < SLOTS; i++) svg += '<text x="0" y="' + (i * 26 + 18) + '" class="lb-lab">slot ' + (i + 1) + '</text>';
      s.hist.forEach(function (col, x) { col.forEach(function (id, y) { svg += '<rect x="' + (60 + x * cw) + '" y="' + (y * 26 + 4) + '" width="' + (cw - 1) + '" height="22" rx="2" fill="' + (id ? COL[(id - 1) % COL.length] : 'none') + '" stroke="' + (id ? 'none' : '#cbd5e1') + '" stroke-dasharray="2 2"/>'; }); });
      svg += '</svg>';
      var lat = s.done.length ? Math.round(s.done.reduce(function (a, r) { return a + (r.end - r.arr); }, 0) / s.done.length * 10) / 10 : 0;
      var util = s.busy + s.idle ? Math.round(s.busy / (s.busy + s.idle) * 100) : 0;
      vis.innerHTML = '<div class="lb-legend">Each column is one decode step on the GPU; each colour is a request generating tokens. Empty dashed boxes are wasted GPU slots.</div>' + svg +
        '<div class="ann-stats"><div><b>' + s.t + '</b><span>steps</span></div><div><b>' + s.done.length + '/14</b><span>requests finished</span></div><div><b>' + util + '%</b><span>slot utilisation</span></div><div><b>' + lat + '</b><span>avg steps arrival → done</span></div><div><b>' + s.q.length + '</b><span>waiting in queue</span></div></div>' +
        cap(mode === 'cont' ? '↻' : '▮', mode === 'cont' ? 'Continuous batching: as soon as a request finishes, a waiting one takes its slot on the very next step.' : 'Static batching: the batch is locked until its longest request finishes. Short requests’ slots sit idle and new arrivals wait.');
    }
    function stop() { clearInterval(timer); timer = null; }
    function run() { stop(); reset(); draw(); timer = setInterval(function () { if (!alive(root)) return stop(); tick(); draw(); if (st.done.length === 14) stop(); }, 120); }
    H.controls(root, [H.sel([['cont', 'Continuous batching'], ['static', 'Static batching']], function (v) { mode = v; run(); }), H.btn('▶ Run', run, 'primary'), H.btn('Step', function () { stop(); if (st.done.length < 14) { tick(); draw(); } })]);
    reset(); draw(); H.onVisible(root, run);
  };

  /* ---------- Saga with compensation ---------- */
  X.saga = function (root, H) {
    var S = [['Create order', 'Cancel order'], ['Reserve stock', 'Release stock'], ['Charge card', 'Refund card'], ['Book courier', 'Cancel courier'], ['Send confirmation email', '(cannot be undone, so it runs last)']];
    var fail = 2, log = [], state = [], timer = null;
    var vis = H.el('div'); root.appendChild(vis);
    function draw(note) {
      vis.innerHTML = '<div class="saga">' + S.map(function (s, i) { var st = state[i] || 'todo'; return '<div class="sg sg-' + st + '"><b>' + (i + 1) + '</b><span>' + s[0] + '</span><em>' + ({ todo: 'pending', run: 'running…', ok: 'done ✓', fail: 'failed ✕', comp: 'compensating…', undone: 'undone ↺ (' + s[1] + ')' })[st] + '</em></div>'; }).join('<i class="sg-arrow">→</i>') + '</div><div class="saga-log">' + log.map(function (l) { return '<div class="lg-' + l[1] + '">' + l[0] + '</div>'; }).join('') + '</div>' + (note ? cap('i', note) : '');
    }
    function stop() { clearTimeout(timer); timer = null; }
    function run() {
      stop(); state = []; log = []; var seq = [];
      for (var i = 0; i < S.length; i++) { seq.push([i, 'run']); if (i === fail) { seq.push([i, 'fail']); for (var j = i - 1; j >= 0; j--) { seq.push([j, 'comp']); seq.push([j, 'undone']); } break; } seq.push([i, 'ok']); }
      var k = 0;
      (function nx() {
        if (!alive(root)) return;
        if (k >= seq.length) { draw(fail < S.length ? 'Saga aborted. Every completed step was compensated in reverse order, so the system is consistent again (the customer was refunded and the stock released).' : 'Saga completed: all five local transactions committed.'); return; }
        var e = seq[k++], i = e[0]; state[i] = e[1];
        if (e[1] === 'ok') log.unshift([S[i][0] + ' committed', 'ok']);
        if (e[1] === 'fail') log.unshift([S[i][0] + ' FAILED', 'err']);
        if (e[1] === 'undone') log.unshift([S[i][1] + ' (compensation for step ' + (i + 1) + ')', 'warn']);
        draw(); timer = setTimeout(nx, 450);
      })();
    }
    H.controls(root, [H.sel([['2', 'Fail at: Charge card'], ['1', 'Fail at: Reserve stock'], ['3', 'Fail at: Book courier'], ['9', 'No failure']], function (v) { fail = +v; run(); }), H.btn('▶ Run saga', run, 'primary')]);
    draw('Choose which step fails, then run the saga.');
  };

  /* ---------- Two-phase commit ---------- */
  X.twopc = function (root, H) {
    var scen = 'ok', i = 0, steps;
    var vis = H.el('div'); root.appendChild(vis);
    function plan() {
      var base = { c: 'idle', p: ['idle', 'idle', 'idle'], msg: null };
      function S(o) { var s = JSON.parse(JSON.stringify(base)); Object.assign(s, o); base = s; return s; }
      steps = [S({ note: 'Coordinator starts a transaction across three database shards: debit A (shard 1), credit B (shard 2), write audit row (shard 3).' }),
        S({ c: 'preparing', msg: 'PREPARE', note: 'Phase 1: the coordinator sends PREPARE to all participants.' })];
      if (scen === 'no') {
        steps.push(S({ p: ['yes', 'no', 'yes'], msg: 'votes', note: 'Shard 2 votes NO (a constraint failed). Shards 1 and 3 wrote their changes durably, locked rows and voted YES.' }));
        steps.push(S({ c: 'aborted', msg: 'ABORT', p: ['aborted', 'aborted', 'aborted'], note: 'One NO is enough: the coordinator logs ABORT and tells everyone. Locks are released; nothing changed anywhere. Atomicity holds.' }));
      } else {
        steps.push(S({ p: ['yes', 'yes', 'yes'], msg: 'votes', note: 'All three vote YES. A YES is a promise: the participant must be able to commit even after a crash, so it holds its locks.' }));
        if (scen === 'crash') {
          steps.push(S({ c: 'crashed', msg: null, p: ['in doubt', 'in doubt', 'in doubt'], note: 'The coordinator crashes before sending the decision. Participants voted YES, so they cannot commit or abort on their own: they are IN DOUBT and keep holding locks. Other transactions touching those rows now block.' }));
          steps.push(S({ c: 'recovering', note: 'Minutes later the coordinator restarts and reads its log. No COMMIT record was written, so the outcome is ABORT (if it had logged COMMIT, it would resend COMMIT).' }));
          steps.push(S({ c: 'aborted', msg: 'ABORT', p: ['aborted', 'aborted', 'aborted'], note: 'Participants finally release their locks. This blocking window is why systems like Spanner replicate the coordinator with Paxos/Raft.' }));
        } else steps.push(S({ c: 'committed', msg: 'COMMIT', p: ['committed', 'committed', 'committed'], note: 'Phase 2: the coordinator durably logs COMMIT (the point of no return), then tells everyone. Each participant commits and releases its locks.' }));
      }
      i = 0;
    }
    function draw() {
      var s = steps[i], cls = function (v) { return /yes|committed/.test(v) ? 'ok' : /no|aborted|crashed/.test(v) ? 'err' : /doubt|prep|recover/.test(v) ? 'warn' : ''; };
      var svg = '<svg viewBox="0 0 640 230" class="tpc-svg"><g class="tpc-n ' + cls(s.c) + '"><rect x="230" y="10" width="180" height="56" rx="10"/><text x="320" y="34">Coordinator</text><text x="320" y="54" class="st">' + s.c + '</text></g>';
      [110, 320, 530].forEach(function (x, j) {
        svg += '<line x1="320" y1="66" x2="' + x + '" y2="160" class="tpc-l' + (s.msg ? ' on' : '') + '"/>';
        svg += '<g class="tpc-n ' + cls(s.p[j]) + '"><rect x="' + (x - 85) + '" y="160" width="170" height="56" rx="10"/><text x="' + x + '" y="184">Shard ' + (j + 1) + '</text><text x="' + x + '" y="204" class="st">' + s.p[j] + '</text></g>';
      });
      if (s.msg) svg += '<text x="320" y="118" class="tpc-msg">' + s.msg + '</text>';
      vis.innerHTML = svg + '</svg>' + cap(i + 1, s.note);
    }
    H.controls(root, [H.sel([['ok', 'Happy path'], ['no', 'A participant votes NO'], ['crash', 'Coordinator crashes after votes']], function (v) { scen = v; plan(); draw(); }), H.btn('Step ›', function () { if (i < steps.length - 1) i++; draw(); }, 'primary'), H.btn('↺ Reset', function () { plan(); draw(); })]);
    plan(); draw();
  };

  /* ---------- Cache write policies ---------- */
  X.writepolicy = function (root, H) {
    var pol = 'through', cache = {}, dirty = {}, db = { x: 1 }, v = 1, lat = [], lost = 0, notes = [];
    var vis = H.el('div'); root.appendChild(vis);
    function draw(note) {
      if (note) notes.unshift(note); notes = notes.slice(0, 5);
      var avg = lat.length ? Math.round(lat.reduce(function (a, b) { return a + b; }, 0) / lat.length) : 0;
      vis.innerHTML = '<div class="wp"><div class="wp-box cache"><h5>Cache</h5>' + (('x' in cache) ? '<div>x = <b>' + cache.x + '</b>' + (dirty.x ? ' <span class="wp-dirty">dirty</span>' : '') + '</div>' : '<div class="muted">(empty)</div>') + '</div><div class="wp-arrow">⇄</div><div class="wp-box db"><h5>Database</h5><div>x = <b>' + db.x + '</b></div></div><div class="ann-stats"><div><b>' + avg + ' ms</b><span>avg write latency</span></div><div class="' + (lost ? 'warn' : 'ok') + '"><b>' + lost + '</b><span>writes lost</span></div></div></div><div class="saga-log">' + notes.map(function (n) { return '<div class="lg-' + n[1] + '">' + n[0] + '</div>'; }).join('') + '</div>';
    }
    function write() {
      v++;
      if (pol === 'through') { cache.x = v; db.x = v; lat.push(12); draw(['write x=' + v + ': cache and DB updated together (12 ms).', 'ok']); }
      else if (pol === 'back') { cache.x = v; dirty.x = 1; lat.push(1); draw(['write x=' + v + ': cache only, marked dirty (1 ms). DB is behind.', 'warn']); }
      else { delete cache.x; db.x = v; lat.push(11); draw(['write x=' + v + ': DB updated, cache entry invalidated (11 ms).', 'ok']); }
    }
    function read() {
      if ('x' in cache) draw(['read x → ' + cache.x + ' (cache hit, 1 ms)', 'ok']);
      else { cache.x = db.x; draw(['read x → cache miss, loaded ' + db.x + ' from DB (10 ms)', 'warn']); }
    }
    function flush() { if (dirty.x) { db.x = cache.x; delete dirty.x; draw(['background flush: DB now x=' + db.x, 'ok']); } else draw(['nothing to flush', 'n']); }
    function crash() { var had = dirty.x; if (had) lost += cache.x - db.x; cache = {}; dirty = {}; draw(had ? ['cache node crashed: unflushed writes are gone; DB still says x=' + db.x + '. Data loss!', 'err'] : ['cache node crashed: it restarts empty. DB is intact, the next read just misses.', 'warn']); }
    H.controls(root, [H.sel([['through', 'Write-through'], ['back', 'Write-back'], ['around', 'Write-around']], function (p) { pol = p; cache = { x: db.x }; dirty = {}; lat = []; lost = 0; notes = []; draw(['switched to ' + p, 'n']); }), H.btn('Write x', write, 'primary'), H.btn('Read x', read), H.btn('Flush', flush), H.btn('💥 Crash cache', crash)]);
    cache.x = 1; draw(['Try: write a few times, then crash the cache. Repeat with each policy.', 'n']);
  };

  /* ---------- Eviction policies compared ---------- */
  X.evict = function (root, H) {
    var CAP = 4, work = 'zipf', vis = H.el('div'); root.appendChild(vis);
    function stream() {
      var R = H.rng(5), a = [], i;
      if (work === 'zipf') for (i = 0; i < 60; i++) { var u = R(); a.push(u < 0.4 ? 'A' : u < 0.6 ? 'B' : u < 0.72 ? 'C' : u < 0.8 ? 'D' : 'EFGHIJKLMN'[Math.floor(R() * 10)]); }
      else if (work === 'scan') { for (i = 0; i < 20; i++) a.push('ABC'[Math.floor(R() * 3)]); 'PQRSTUVW'.split('').forEach(function (k) { a.push(k); }); for (i = 0; i < 20; i++) a.push('ABC'[Math.floor(R() * 3)]); }
      else { for (i = 0; i < 25; i++) a.push('ABCD'[Math.floor(R() * 4)]); for (i = 0; i < 25; i++) a.push('WXYZ'[Math.floor(R() * 4)]); }
      return a;
    }
    function sim(pol, s) {
      var c = [], freq = {}, hits = 0, trace = [];
      s.forEach(function (k, t) {
        freq[k] = (freq[k] || 0) + 1; var e = c.filter(function (x) { return x.k === k; })[0], hit = !!e;
        if (hit) { hits++; e.last = t; e.f++; }
        else { if (c.length >= CAP) { var v; if (pol === 'FIFO') v = c.reduce(function (a, b) { return a.ins < b.ins ? a : b; }); else if (pol === 'LRU') v = c.reduce(function (a, b) { return a.last < b.last ? a : b; }); else v = c.reduce(function (a, b) { return a.f < b.f || (a.f === b.f && a.last < b.last) ? a : b; }); c.splice(c.indexOf(v), 1); } c.push({ k: k, ins: t, last: t, f: 1 }); }
        trace.push(hit);
      });
      return { hits: hits, trace: trace, final: c.map(function (x) { return x.k; }).sort().join(' ') };
    }
    function draw() {
      var s = stream(), res = ['FIFO', 'LRU', 'LFU'].map(function (p) { var r = sim(p, s); r.p = p; return r; });
      var best = Math.max.apply(null, res.map(function (r) { return r.hits; }));
      vis.innerHTML = '<div class="ev-stream">' + s.map(function (k) { return '<i>' + k + '</i>'; }).join('') + '</div>' + res.map(function (r) {
        return '<div class="ev-row' + (r.hits === best ? ' best' : '') + '"><b>' + r.p + '</b><div class="ev-trace">' + r.trace.map(function (h) { return '<i class="' + (h ? 'h' : 'm') + '"></i>'; }).join('') + '</div><span>' + Math.round(r.hits / s.length * 100) + '% hits</span><em>ends with: ' + r.final + '</em></div>';
      }).join('') + cap('i', ({ zipf: 'Skewed popularity (A, B, C, D are hot): LFU protects the hot keys best; FIFO keeps evicting them just because they are old.', scan: 'Hot set A–C, then a one-off scan of P–W. LRU flushes the hot keys to make room for scanned keys it never sees again; LFU ignores the scan.', shift: 'Popularity shifts from A–D to W–Z halfway through. LFU clings to the old favourites (high counts), while LRU adapts immediately.' })[work] + ' Green = hit, grey = miss. Cache holds ' + CAP + ' items.');
    }
    H.controls(root, [H.sel([['zipf', 'Workload: skewed popularity'], ['scan', 'Workload: hot set + scan'], ['shift', 'Workload: trend shift']], function (v) { work = v; draw(); }), H.sel([['4', 'Cache size 4'], ['3', 'Cache size 3'], ['6', 'Cache size 6']], function (v) { CAP = +v; draw(); })]);
    draw();
  };

  /* ---------- Deployment strategies ---------- */
  X.deploy = function (root, H) {
    var strat = 'canary', timer = null, t, servers, err, users, ph, traffic;
    var vis = H.el('div'); root.appendChild(vis);
    function reset() { t = 0; servers = []; for (var i = 0; i < 10; i++) servers.push({ v: 1, env: 'blue' }); err = []; users = 0; ph = 'ready'; traffic = { v2: 0 }; }
    function frac() { if (strat === 'bluegreen') return traffic.v2; var n = servers.filter(function (s) { return s.v === 2 && s.env !== 'green'; }).length; return n / servers.filter(function (s) { return s.env !== 'green'; }).length; }
    function step() {
      t++;
      if (strat === 'rolling') { if (ph === 'ready') ph = 'rolling'; if (ph === 'rolling') { var k = servers.filter(function (s) { return s.v === 1; }); k.slice(0, 2).forEach(function (s) { s.v = 2; }); if (t >= 4 && frac() >= 0.6) ph = 'detect'; } else if (ph === 'detect') { servers.forEach(function (s) { s.v = 1; }); ph = 'rolledback'; } }
      else if (strat === 'bluegreen') { if (ph === 'ready') { for (var i = 0; i < 10; i++) servers.push({ v: 2, env: 'green' }); ph = 'green-up'; } else if (ph === 'green-up') { traffic.v2 = 1; ph = 'switched'; } else if (ph === 'switched') { traffic.v2 = 0; ph = 'rolledback'; } else if (ph === 'rolledback') { servers = servers.filter(function (s) { return s.env !== 'green'; }); ph = 'done'; } }
      else { if (ph === 'ready') { servers[0].v = 2; ph = 'canary'; } else if (ph === 'canary' && t >= 3) { servers[0].v = 1; ph = 'rolledback'; } }
      var f = frac(); err.push(Math.round(0.5 + f * 30)); users += f * 1000;
    }
    function draw() {
      var f = frac();
      var srv = servers.map(function (s) { return '<div class="dp-s v' + s.v + (s.env === 'green' ? ' green' : '') + '">v' + s.v + '</div>'; }).join('');
      var mx = 32, chart = '<svg viewBox="0 0 300 90" class="dp-chart"><line x1="0" y1="' + (90 - 2 / mx * 80) + '" x2="300" y2="' + (90 - 2 / mx * 80) + '" class="dp-thr"/><polyline points="' + err.map(function (e, i) { return (i * 300 / 8) + ',' + (90 - e / mx * 80); }).join(' ') + '" class="dp-line"/></svg>';
      var notes = { rolling: { ready: 'Rolling: replace 2 servers at a time.', rolling: 'Each batch of v2 servers takes its share of traffic. The bug affects more users with every batch.', detect: 'Error alarm fires at ~60% rollout.', rolledback: 'Rolled back by rolling forward the old version. Many users saw errors on the way.' },
        bluegreen: { ready: 'Blue-green: the live fleet is blue (v1).', 'green-up': 'Start a full green fleet with v2 (double capacity for a while). No user traffic yet.', switched: 'Flip the load balancer: 100% of traffic to green. The bug hits everyone at once…', rolledback: '…but rollback is instant: flip back to blue.', done: 'Tear down green. Fast recovery, but the blast radius was 100% for a short time.' },
        canary: { ready: 'Canary: give v2 to one server (10% of traffic).', canary: 'Automated analysis compares the canary’s error rate with the v1 baseline.', rolledback: 'Canary errors are far above baseline, so it is rolled back automatically. Only ~10% of traffic for a few minutes saw the bug.' } };
      vis.innerHTML = '<div class="dp"><div><h5>Fleet' + (strat === 'bluegreen' ? ' (blue + green)' : '') + '</h5><div class="dp-fleet">' + srv + '</div><p class="small">Traffic on v2: <b>' + Math.round(f * 100) + '%</b></p></div><div><h5>Error rate (%) vs alert threshold</h5>' + chart + '</div><div class="ann-stats"><div class="' + (users > 500 ? 'warn' : 'ok') + '"><b>' + Math.round(users).toLocaleString() + '</b><span>requests that hit the bug</span></div></div></div>' + cap(t, (notes[strat][ph] || ''));
    }
    function stop() { clearInterval(timer); timer = null; }
    function run() { stop(); reset(); draw(); var n = 0; timer = setInterval(function () { if (!alive(root) || n++ > 7 || ph === 'done' || (ph === 'rolledback' && strat !== 'bluegreen')) { stop(); return; } step(); draw(); }, 900); }
    H.controls(root, [H.sel([['canary', 'Canary'], ['rolling', 'Rolling'], ['bluegreen', 'Blue-green']], function (v) { strat = v; stop(); reset(); draw(); }), H.btn('▶ Deploy buggy v2', run, 'primary'), H.btn('Step', function () { stop(); if (ph !== 'done') { step(); draw(); } })]);
    reset(); draw();
  };

  /* ---------- Autoscaling ---------- */
  X.autoscale = function (root, H) {
    var mode = 'reactive', timer = null;
    var vis = H.el('div'); root.appendChild(vis);
    function simulate() {
      var T = 60, load = [], cap = [], lat = [], pending = [], n = mode === 'buffer' ? 6 : 4, PER = 100, out = [];
      for (var t = 0; t < T; t++) {
        var L = t < 15 ? 300 : t < 40 ? 900 : 400; if (t >= 15 && t < 18) L = 300 + (t - 14) * 200;
        if (mode === 'scheduled' && t === 10) for (var k = 0; k < 6; k++) pending.push(t + 4);
        pending = pending.filter(function (r) { if (r <= t) { n++; return false; } return true; });
        var util = L / (n * PER), target = 0.6;
        if (t % 2 === 0 && util > 0.7) { var want = Math.ceil(L / (PER * target)) - n - pending.length; for (k = 0; k < want; k++) pending.push(t + 5); }
        if (t % 6 === 0 && util < 0.4 && n > (mode === 'buffer' ? 6 : 4)) n--;
        var u = Math.min(util, 1.5), l = u < 0.7 ? 50 : u < 1 ? 50 + (u - 0.7) * 500 : 200 + (u - 1) * 1600;
        out.push({ L: L, c: n * PER, lat: Math.min(1000, Math.round(l)), drop: Math.max(0, L - n * PER) });
      }
      return out;
    }
    function draw(k) {
      var d = simulate().slice(0, k), W = 600, Hh = 150, mx = 1500;
      function pts(f, m) { return d.map(function (p, i) { return (i * W / 59).toFixed(1) + ',' + (Hh - f(p) / m * (Hh - 10)).toFixed(1); }).join(' '); }
      var dropped = d.reduce(function (a, p) { return a + p.drop; }, 0), slow = d.filter(function (p) { return p.lat > 300; }).length, avgN = d.length ? d.reduce(function (a, p) { return a + p.c; }, 0) / d.length / 100 : 0;
      vis.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + (Hh * 2 + 20) + '" class="as-svg"><text x="4" y="12" class="as-t">requests/s: load (orange) vs capacity (blue)</text><polyline class="as-cap" points="' + pts(function (p) { return p.c; }, mx) + '"/><polyline class="as-load" points="' + pts(function (p) { return p.L; }, mx) + '"/>' +
        '<g transform="translate(0,' + (Hh + 20) + ')"><text x="4" y="12" class="as-t">p99 latency (ms)</text><polyline class="as-lat" points="' + pts(function (p) { return p.lat; }, 1000) + '"/></g></svg>' +
        '<div class="ann-stats"><div class="' + (dropped ? 'warn' : 'ok') + '"><b>' + dropped.toLocaleString() + '</b><span>requests over capacity</span></div><div class="' + (slow ? 'warn' : 'ok') + '"><b>' + slow + '</b><span>minutes with p99 &gt; 300 ms</span></div><div><b>' + avgN.toFixed(1) + '</b><span>avg servers (cost)</span></div></div>' +
        cap('i', ({ reactive: 'Reactive target tracking from 4 servers: the spike arrives at minute 15, the scaler reacts, but new servers need ~5 minutes to boot. Latency spikes in between.', buffer: 'Keep 6 servers minimum (headroom): the start of the spike is absorbed while scaling catches up, at the price of always paying for extra servers.', scheduled: 'Scheduled scale-out at minute 10 (you knew the sale started at 15): capacity is ready before the load arrives.' })[mode]);
    }
    function run() { clearInterval(timer); var k = 0; timer = setInterval(function () { if (!alive(root) || k > 60) return clearInterval(timer); draw(++k); }, 60); }
    H.controls(root, [H.sel([['reactive', 'Reactive only'], ['buffer', 'Reactive + headroom'], ['scheduled', 'Scheduled scale-out']], function (v) { mode = v; run(); }), H.btn('▶ Replay', run, 'primary')]);
    draw(60); H.onVisible(root, run);
  };
})();
