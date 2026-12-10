/* Sixth batch of simulations: GPU memory, speculative decoding, HNSW, pipeline parallelism, event sourcing, TrueTime, retry storms, load shedding. */
(function () {
  'use strict';
  var X = window.SD_EXTRA = window.SD_EXTRA || {};
  function cap(n, t) { return '<div class="viz-caption"><span class="cap-n">' + n + '</span><span>' + t + '</span></div>'; }
  function alive(root) { return document.body.contains(root); }
  function stat(v, l, cls) { return '<div class="' + (cls || '') + '"><b>' + v + '</b><span>' + l + '</span></div>'; }
  function slider(H, root, label, min, max, step, val, fmt, onch) {
    var row = H.el('div', { class: 'viz-row' }); row.appendChild(H.el('span', {}, label));
    var r = H.el('input', { type: 'range', min: min, max: max, step: step, value: val, class: 'vrange' }); row.appendChild(r);
    var t = H.el('strong', {}, fmt(+val)); row.appendChild(t);
    r.addEventListener('input', function () { t.textContent = fmt(+r.value); onch(+r.value); });
    root.appendChild(row); return r;
  }

  /* ---------- GPU memory planner ---------- */
  X.gpumem = function (root, H) {
    var M = { s: { n: '8B', p: 8, L: 32, kv: 8, hd: 128 }, m: { n: '70B', p: 70, L: 80, kv: 8, hd: 128 }, l: { n: '405B', p: 405, L: 126, kv: 8, hd: 128 } };
    var st = { m: 'm', b: 2, ctx: 8192, users: 16, gpu: 80 };
    var vis = H.el('div');
    H.controls(root, [H.sel([['m', 'Model: 70B (80 layers)'], ['s', 'Model: 8B (32 layers)'], ['l', 'Model: 405B (126 layers)']], function (v) { st.m = v; draw(); }), H.sel([['2', 'FP16 / BF16 (2 bytes)'], ['1', 'FP8 / INT8 (1 byte)'], ['0.5', 'INT4 (0.5 bytes)']], function (v) { st.b = +v; draw(); }), H.sel([['80', 'GPU: 80 GB (H100)'], ['141', 'GPU: 141 GB (H200)'], ['24', 'GPU: 24 GB (consumer)']], function (v) { st.gpu = +v; draw(); })]);
    slider(H, root, 'Context length:', 10, 17, 1, 13, function (v) { return (Math.pow(2, v) / 1024) + 'k tokens'; }, function (v) { st.ctx = Math.pow(2, v); draw(); });
    slider(H, root, 'Concurrent sequences:', 1, 128, 1, 16, function (v) { return v; }, function (v) { st.users = v; draw(); });
    root.appendChild(vis);
    function draw() {
      var m = M[st.m], w = m.p * st.b, kvTok = 2 * m.L * m.kv * m.hd * 2 / 1e9 * 1e3 /* MB */, kv = kvTok * st.ctx * st.users / 1e3, over = (w + kv) * 0.15, tot = w + kv + over;
      var g = Math.ceil(tot / st.gpu), gp = Math.pow(2, Math.ceil(Math.log2(Math.max(1, g)))), scale = Math.max(tot, gp * st.gpu);
      function bar(v, cls, lab) { return '<div class="gm-seg ' + cls + '" style="width:' + (v / scale * 100).toFixed(2) + '%" title="' + lab + '">' + (v / scale > 0.08 ? lab : '') + '</div>'; }
      var ticks = ''; for (var i = 1; i < gp; i++) ticks += '<i style="left:' + (i * st.gpu / scale * 100).toFixed(2) + '%"></i>';
      vis.innerHTML = '<div class="gm-bar">' + bar(w, 'w', 'weights ' + w.toFixed(0) + ' GB') + bar(kv, 'k', 'KV cache ' + kv.toFixed(0) + ' GB') + bar(over, 'o', 'overhead') + ticks + '</div><div class="gm-scale">GPU boundaries every ' + st.gpu + ' GB</div>' +
        '<div class="ann-stats">' + stat(w.toFixed(0) + ' GB', 'weights (' + m.n + ' × ' + st.b + ' B)') + stat((kvTok).toFixed(2) + ' MB', 'KV cache per token') + stat(kv.toFixed(0) + ' GB', 'KV cache total') + stat(gp + ' GPU' + (gp > 1 ? 's' : ''), 'needed (' + tot.toFixed(0) + ' GB incl. ~15% overhead)', gp > 8 ? 'warn' : 'ok') + '</div>' +
        cap('i', 'KV per token = 2 × ' + m.L + ' layers × ' + m.kv + ' KV heads × ' + m.hd + ' dims × 2 bytes. ' + (kv > w ? 'Here the KV cache is bigger than the weights: long contexts and many users, not model size, are driving the GPU count.' : 'Weights dominate; quantising them (INT8/INT4) is the biggest lever.') + (gp > 8 ? ' More than 8 GPUs means spanning servers (pipeline parallelism), which is slower.' : '') + ' GPU counts are rounded to a power of two for tensor parallelism.');
    }
    draw();
  };

  /* ---------- Speculative decoding ---------- */
  X.specdec = function (root, H) {
    var k = 4, a = 0.7, timer = null, out = [], passes = 0, drafts = 0, run = 0;
    var WORDS = 'The quick fix is to add an index on user id so the query stops scanning the whole table and returns in a few milliseconds instead of seconds'.split(' ');
    var vis = H.el('div');
    slider(H, root, 'Draft length k:', 1, 8, 1, 4, function (v) { return v + ' tokens'; }, function (v) { k = v; reset(); });
    slider(H, root, 'Acceptance rate:', 0.3, 0.95, 0.05, 0.7, function (v) { return Math.round(v * 100) + '%'; }, function (v) { a = v; reset(); });
    root.appendChild(vis);
    var R;
    function reset() { clearTimeout(timer); out = []; passes = 0; drafts = 0; R = H.rng(3); draw(null); }
    function step() {
      if (out.length >= WORDS.length) return false;
      var acc = 0; while (acc < k && R() < a) acc++;
      var prop = []; for (var i = 0; i < k && out.length + i < WORDS.length; i++) prop.push({ w: WORDS[out.length + i], ok: i < acc });
      var bonus = out.length + acc < WORDS.length ? WORDS[out.length + acc] : null;
      passes++; drafts += k;
      var last = { prop: prop, acc: Math.min(acc, prop.length), bonus: bonus };
      prop.slice(0, last.acc).forEach(function (p) { out.push({ w: p.w, c: 'acc', pass: passes }); });
      if (bonus) out.push({ w: bonus, c: 'tgt', pass: passes });
      draw(last); return true;
    }
    function draw(last) {
      var exp = a === 1 ? k + 1 : (1 - Math.pow(a, k + 1)) / (1 - a);
      var pr = last ? '<div class="sd-prop">Draft proposed: ' + last.prop.map(function (p, i) { return '<span class="' + (i < last.acc ? 'acc' : 'rej') + '">' + p.w + '</span>'; }).join(' ') + (last.bonus ? ' → large model adds <span class="tgt">' + last.bonus + '</span>' : '') + '</div>' : '<div class="sd-prop muted">Press Run. Green = draft tokens accepted, red = rejected, blue = token from the large model.</div>';
      vis.innerHTML = pr + '<div class="sd-out">' + out.map(function (o) { return '<span class="' + o.c + ' p' + (o.pass % 2) + '">' + o.w + '</span>'; }).join(' ') + '</div><div class="ann-stats">' + stat(out.length + '/' + WORDS.length, 'tokens generated') + stat(passes, 'large-model passes (normal decoding: ' + out.length + ')') + stat(passes ? (out.length / passes).toFixed(2) + '×' : '–', 'tokens per pass (speed-up)', 'ok') + stat(exp.toFixed(2) + '×', 'expected from formula') + '</div>' +
        cap('i', 'Each pass costs one large-model forward pass, whether it yields 1 token or k + 1. Higher acceptance (a better-matched draft) means more tokens per pass. Longer drafts help only while acceptance stays high.');
    }
    function play() { reset(); (function t() { if (!alive(root)) return; if (step()) timer = setTimeout(t, 500); })(); }
    H.controls(root, [H.btn('▶ Run', play, 'primary'), H.btn('Step', function () { clearTimeout(timer); step(); }), H.btn('↺ Reset', reset)]);
    reset();
  };

  /* ---------- HNSW ---------- */
  X.hnsw = function (root, H) {
    var R = H.rng(21), P = [], NL = 3, Mn = 4, ef = 4, q = { x: 520, y: 260 };
    for (var i = 0; i < 120; i++) { var lv = 0, u = R(); if (u < 0.2) lv = 1; if (u < 0.04) lv = 2; P.push({ x: 15 + R() * 610, y: 15 + R() * 310, lv: lv }); }
    P[0].lv = 2;
    function d(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
    var links = [];
    for (var L = 0; L < NL; L++) { links.push({}); var ids = P.map(function (p, i) { return i; }).filter(function (i) { return P[i].lv >= L; }); ids.forEach(function (i) { links[L][i] = ids.filter(function (j) { return j !== i; }).sort(function (a, b) { return d(P[i], P[a]) - d(P[i], P[b]); }).slice(0, L ? 3 : Mn); }); ids.forEach(function (i) { links[L][i].forEach(function (j) { if (links[L][j].indexOf(i) < 0) links[L][j].push(i); }); }); }
    var entry = 0;
    var layerShow = 'all', vis = H.el('div');
    function search() {
      var path = [], visited = {}, cur = entry, cnt = 0;
      for (var L = NL - 1; L >= 1; L--) { var moved = true; while (moved) { moved = false; links[L][cur].forEach(function (j) { if (!visited[j]) { visited[j] = 1; cnt++; } if (d(P[j], q) < d(P[cur], q)) { path.push([cur, j, L]); cur = j; moved = true; } }); } }
      var cand = [cur], best = [cur], seen = {}; seen[cur] = 1;
      while (cand.length) { cand.sort(function (a, b) { return d(P[a], q) - d(P[b], q); }); var c = cand.shift(); if (best.length >= ef && d(P[c], q) > d(P[best[best.length - 1]], q)) break;
        links[0][c].forEach(function (j) { if (seen[j]) return; seen[j] = 1; visited[j] = 1; cnt++; best.push(j); best.sort(function (a, b) { return d(P[a], q) - d(P[b], q); }); best = best.slice(0, ef); cand.push(j); path.push([c, j, 0]); }); }
      var exact = P.map(function (p, i) { return i; }).sort(function (a, b) { return d(P[a], q) - d(P[b], q); })[0];
      return { path: path, visited: visited, cnt: cnt, found: best[0], exact: exact };
    }
    var COLL = ['#94a3b8', '#2563eb', '#dc2626'];
    function draw() {
      var r = search(), s = '<svg viewBox="0 0 640 340" class="ann-svg">';
      for (var L = 0; L < NL; L++) { if (layerShow !== 'all' && +layerShow !== L) continue; Object.keys(links[L]).forEach(function (i) { links[L][i].forEach(function (j) { if (+i < j) s += '<line x1="' + P[i].x + '" y1="' + P[i].y + '" x2="' + P[j].x + '" y2="' + P[j].y + '" stroke="' + COLL[L] + '" stroke-width="' + (L ? 1.6 : 0.7) + '" opacity="' + (L ? 0.55 : 0.35) + '"/>'; }); }); }
      r.path.forEach(function (e) { s += '<line x1="' + P[e[0]].x + '" y1="' + P[e[0]].y + '" x2="' + P[e[1]].x + '" y2="' + P[e[1]].y + '" stroke="' + (e[2] ? COLL[e[2]] : '#16a34a') + '" stroke-width="3"/>'; });
      P.forEach(function (p, i) { s += '<circle cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="' + (p.lv === 2 ? 7 : p.lv ? 5 : 3.5) + '" fill="' + (i === r.found ? '#16a34a' : r.visited[i] ? '#f59e0b' : COLL[p.lv]) + '"' + (i === entry ? ' stroke="#111" stroke-width="2"' : '') + '/>'; });
      s += '<circle cx="' + q.x + '" cy="' + q.y + '" r="8" fill="#111"/><text x="' + q.x + '" y="' + (q.y - 13) + '" text-anchor="middle" class="ann-qt">query</text></svg>';
      vis.innerHTML = s + '<div class="ann-stats">' + stat(r.cnt, 'distance computations (of 120)') + stat(r.found === r.exact ? 'yes' : 'no', 'found the true nearest', r.found === r.exact ? 'ok' : 'warn') + '</div>' + cap('i', 'Big red dots live on layer 2, blue on layer 1, grey only on layer 0. The search starts at the outlined entry point, takes long hops on upper layers (red/blue path), then refines on layer 0 (green). Orange = nodes whose distance was computed. Click to move the query; raise efSearch if it misses.');
    }
    root.addEventListener('click', function (e) { var sv = e.target.closest('svg.ann-svg'); if (!sv) return; var b = sv.getBoundingClientRect(); q = { x: Math.round((e.clientX - b.left) / b.width * 640), y: Math.round((e.clientY - b.top) / b.height * 340) }; draw(); });
    root.appendChild(vis);
    slider(H, root, 'efSearch:', 1, 16, 1, 4, function (v) { return v; }, function (v) { ef = v; draw(); });
    H.controls(root, [H.sel([['all', 'Show all layers'], ['2', 'Layer 2 only'], ['1', 'Layer 1 only'], ['0', 'Layer 0 only']], function (v) { layerShow = v; draw(); }), H.btn('Random query', function () { q = { x: 20 + Math.round(Math.random() * 600), y: 20 + Math.round(Math.random() * 300) }; draw(); }, 'primary')]);
    draw();
  };

  /* ---------- Pipeline parallelism bubble ---------- */
  X.pipeline = function (root, H) {
    var S = 4, m = 1, vis = H.el('div'); root.appendChild(vis);
    function draw() {
      // GPipe: forward all micro-batches, then backward (backward takes 2 units)
      var slots = [], T = 0;
      for (var s = 0; s < S; s++) for (var i = 0; i < m; i++) slots.push({ s: s, t: s + i, len: 1, b: i, f: true });
      var fEnd = S + m - 1;
      for (s = S - 1; s >= 0; s--) for (i = 0; i < m; i++) slots.push({ s: s, t: fEnd + (S - 1 - s) * 2 + i * 2, len: 2, b: i, f: false });
      slots.forEach(function (x) { T = Math.max(T, x.t + x.len); });
      var busy = S * m * 3, total = S * T, bub = 1 - busy / total, u = 560 / T;
      var COL = ['#2563eb', '#16a34a', '#d97706', '#9333ea', '#db2777', '#0891b2', '#65a30d', '#dc2626'];
      var svg = '<svg viewBox="0 0 640 ' + (S * 34 + 24) + '" class="pp-svg">';
      for (s = 0; s < S; s++) svg += '<text x="0" y="' + (s * 34 + 22) + '" class="lb-lab">GPU ' + (s + 1) + '</text><rect x="70" y="' + (s * 34 + 4) + '" width="560" height="28" fill="none" stroke="#e2e8f0"/>';
      slots.forEach(function (x) { svg += '<rect x="' + (70 + x.t * u) + '" y="' + (x.s * 34 + 4) + '" width="' + (x.len * u - 1) + '" height="28" rx="3" fill="' + COL[x.b % COL.length] + '" opacity="' + (x.f ? 0.95 : 0.55) + '"/>' + (u > 18 ? '<text x="' + (70 + x.t * u + x.len * u / 2) + '" y="' + (x.s * 34 + 22) + '" class="pp-t">' + (x.f ? 'F' : 'B') + (x.b + 1) + '</text>' : ''); });
      svg += '<text x="70" y="' + (S * 34 + 20) + '" class="lb-lab">time → (F = forward, B = backward; empty space = idle GPU)</text></svg>';
      vis.innerHTML = svg + '<div class="ann-stats">' + stat(Math.round(bub * 100) + '%', 'bubble (idle GPU time)', bub > 0.4 ? 'warn' : 'ok') + stat(Math.round((S - 1) / (m + S - 1) * 100) + '%', 'formula (S − 1)/(m + S − 1)') + stat(T, 'time units per step') + '</div>' +
        cap('i', m === 1 ? 'One big batch: GPU 4 waits for GPUs 1–3 to finish, then the backward pass waits in reverse. Most of the time most GPUs are idle.' : 'Splitting the batch into ' + m + ' micro-batches lets stages overlap like an assembly line. More micro-batches shrink the bubble (schedules like 1F1B also cut memory).');
    }
    H.controls(root, [H.sel([['1', '1 micro-batch'], ['2', '2 micro-batches'], ['4', '4 micro-batches'], ['8', '8 micro-batches']], function (v) { m = +v; draw(); }), H.sel([['4', '4 pipeline stages'], ['2', '2 stages'], ['8', '8 stages']], function (v) { S = +v; draw(); })]);
    draw();
  };

  /* ---------- Event sourcing ---------- */
  X.eventsource = function (root, H) {
    var ev = [['AccountOpened', 0, 'Mon 09:00'], ['Deposited', 5000, 'Mon 10:12'], ['Withdrew', -1200, 'Tue 14:30'], ['Deposited', 800, 'Wed 11:05'], ['Withdrew', -3000, 'Thu 18:40'], ['Deposited', 2500, 'Fri 09:15']];
    var upto = ev.length, snap = null, vis = H.el('div'); root.appendChild(vis);
    var rng = slider(H, root, 'Replay up to event:', 0, ev.length, 1, ev.length, function (v) { return '#' + v; }, function (v) { upto = v; draw(); });
    function draw(note) {
      var bal = 0, start = 0, applied = 0;
      if (snap && snap.at <= upto) { bal = snap.bal; start = snap.at; }
      for (var i = start; i < upto; i++) { bal += ev[i][1]; applied++; }
      vis.innerHTML = '<div class="es"><div class="es-log">' + ev.map(function (e, i) { return '<div class="es-e ' + (i < upto ? (i < start ? 'snap' : 'on') : 'off') + '"><b>#' + (i + 1) + '</b> ' + e[0] + (e[1] ? ' <em>' + (e[1] > 0 ? '+' : '') + e[1] + '</em>' : '') + '<span>' + e[2] + '</span></div>' + (snap && snap.at === i + 1 ? '<div class="es-snap">📸 snapshot: balance ' + snap.bal + '</div>' : ''); }).join('') + '</div><div class="es-state"><h5>State after replay</h5><div class="es-bal">Rs ' + bal.toLocaleString() + '</div><div class="small">as of ' + (upto ? ev[upto - 1][2] : 'the beginning') + '</div><div class="small">events applied: <b>' + applied + '</b>' + (start ? ' (started from snapshot at #' + start + ')' : ' (from the start)') + '</div></div></div>' +
        cap('i', note || 'Drag the slider to time-travel: state is always recomputed by replaying events. Add events, then take a snapshot so later replays start from it instead of event #1.');
    }
    H.controls(root, [H.btn('+ Deposit 1,000', function () { ev.push(['Deposited', 1000, 'Sat ' + (10 + ev.length) + ':00']); upto = ev.length; rng.max = ev.length; rng.value = upto; rng.dispatchEvent(new Event('input')); draw('New fact appended. Nothing was updated in place.'); }, 'primary'), H.btn('+ Withdraw 500', function () { ev.push(['Withdrew', -500, 'Sat ' + (10 + ev.length) + ':30']); upto = ev.length; rng.max = ev.length; rng.value = upto; rng.dispatchEvent(new Event('input')); draw('Withdrawal appended as a new event.'); }), H.btn('📸 Snapshot now', function () { var b = 0; for (var i = 0; i < upto; i++) b += ev[i][1]; snap = { at: upto, bal: b }; draw('Snapshot saved at event #' + upto + '. Replays from here only apply newer events.'); }), H.btn('Correct #3 (reversal)', function () { ev.push(['WithdrawalReversed', 1200, 'Sat ' + (10 + ev.length) + ':45']); upto = ev.length; rng.max = ev.length; rng.value = upto; rng.dispatchEvent(new Event('input')); draw('Mistakes are fixed with a compensating event; event #3 stays in history for auditors.'); })]);
    draw();
  };

  /* ---------- TrueTime commit wait ---------- */
  X.truetime = function (root, H) {
    var eps = 4, vis = H.el('div');
    slider(H, root, 'Clock uncertainty ε:', 1, 10, 1, 4, function (v) { return '±' + v + ' ms'; }, function (v) { eps = v; draw(); });
    root.appendChild(vis);
    function draw() {
      var t0 = 10, s = t0 + eps, done = s + eps, sc = 560 / 40;
      function x(t) { return 40 + t * sc; }
      var svg = '<svg viewBox="0 0 640 210" class="tt-svg"><line x1="40" y1="170" x2="600" y2="170" class="tt-axis"/>';
      for (var t = 0; t <= 40; t += 5) svg += '<line x1="' + x(t) + '" y1="166" x2="' + x(t) + '" y2="174" class="tt-axis"/><text x="' + x(t) + '" y="190" text-anchor="middle" class="tt-lab">' + t + ' ms</text>';
      svg += '<rect x="' + x(t0 - eps) + '" y="30" width="' + (2 * eps * sc) + '" height="26" class="tt-int"/><text x="' + x(t0) + '" y="22" text-anchor="middle" class="tt-lab">TT.now() at commit = [' + (t0 - eps) + ', ' + (t0 + eps) + ']</text>';
      svg += '<line x1="' + x(s) + '" y1="25" x2="' + x(s) + '" y2="170" class="tt-s"/><text x="' + (x(s) + 6) + '" y="80" text-anchor="start" class="tt-lab b">s = latest = ' + s + '</text>';
      svg += '<rect x="' + x(t0) + '" y="100" width="' + (2 * eps * sc) + '" height="24" class="tt-wait"/><text x="' + (x(t0) + eps * sc) + '" y="117" text-anchor="middle" class="tt-lab w">commit wait ' + (2 * eps) + ' ms</text>';
      svg += '<rect x="' + x(done - eps) + '" y="135" width="' + (2 * eps * sc) + '" height="20" class="tt-int2"/><text x="' + (x(done + eps) + 6) + '" y="150" text-anchor="start" class="tt-lab">TT.now() when earliest &gt; s → visible</text></svg>';
      vis.innerHTML = svg + '<div class="ann-stats">' + stat(2 * eps + ' ms', 'added to every write commit') + stat('guaranteed', 'later transactions get later timestamps', 'ok') + '</div>' + cap('i', 'The real time is somewhere inside the uncertainty interval. Choosing s = latest and waiting until even the earliest possible time is past s guarantees that s is in the past everywhere before anyone can see the write. Shrinking ε (better clocks) directly shrinks write latency.');
    }
    draw();
  };

  /* ---------- Retry storm ---------- */
  X.retrystorm = function (root, H) {
    var layers = 3, tries = 3, mode = 'all', vis = H.el('div');
    slider(H, root, 'Layers in call chain:', 2, 5, 1, 3, function (v) { return v; }, function (v) { layers = v; draw(); });
    slider(H, root, 'Attempts per layer:', 1, 5, 1, 3, function (v) { return v; }, function (v) { tries = v; draw(); });
    root.appendChild(vis);
    function draw() {
      var loads = [], L = 1000;
      for (var i = 0; i < layers; i++) {
        loads.push(Math.round(L));
        var retries = (mode === 'all' || (mode === 'edge' && i === 0)) ? tries : 1;
        if (mode === 'budget') retries = 1.1; // up to 10% extra
        L = L * retries;
      }
      var mx = Math.max.apply(null, loads), names = ['Edge / gateway', 'Service A', 'Service B', 'Service C', 'Database'];
      vis.innerHTML = '<div class="rs">' + loads.map(function (v, i) { var last = i === layers - 1; return '<div class="rs-row"><span>' + (last ? names[4] + ' (failing)' : names[i]) + '</span><div class="rs-bar"><i class="' + (last ? 'bad' : '') + '" style="width:' + Math.max(1, v / mx * 100) + '%"></i></div><b>' + v.toLocaleString() + '/s</b></div>'; }).join('') + '</div><div class="ann-stats">' + stat((loads[layers - 1] / 1000).toFixed(1) + '×', 'load on the failing service', loads[layers - 1] > 2000 ? 'warn' : 'ok') + '</div>' +
        cap('i', ({ all: 'Every layer retries ' + tries + '× when the call below fails. The failing service receives ' + tries + '^' + (layers - 1) + ' = ' + Math.pow(tries, layers - 1) + '× its normal traffic exactly when it is least able to handle it.', edge: 'Only the outermost layer retries; inner layers fail fast. Amplification is capped at ' + tries + '×.', budget: 'Retry budget: each client may add retries worth at most 10% of its normal requests. Total amplification stays near 1.1× per layer, no matter how bad things get.' })[mode]);
    }
    H.controls(root, [H.sel([['all', 'Every layer retries'], ['edge', 'Retry only at the edge'], ['budget', 'Retry budget (10%)']], function (v) { mode = v; draw(); })]);
    draw();
  };

  /* ---------- Load shedding ---------- */
  X.loadshed = function (root, H) {
    var mode = 'none', timer = null, vis = H.el('div'); root.appendChild(vis);
    function simulate() {
      var CAPY = 100, TO = 10, q = [], out = [];
      for (var t = 0; t < 80; t++) {
        var arr = t >= 20 && t < 60 ? 150 : 80;
        for (var i = 0; i < arr; i++) q.push(t);
        var shed = 0;
        if (mode === 'shed') { var max = CAPY * 2; if (q.length > max) { shed = q.length - max; q.splice(0, shed); } }
        if (mode === 'lifo') { var keep = CAPY * 2; if (q.length > keep) { shed = q.length - keep; q.splice(0, shed); } }
        var good = 0, wasted = 0;
        for (i = 0; i < CAPY && q.length; i++) { var a = mode === 'lifo' ? q.pop() : q.shift(); if (t - a < TO) good++; else wasted++; }
        var wait = q.length ? Math.round(q.length / CAPY * 100) : 0;
        out.push({ arr: arr, good: good, wasted: wasted, shed: shed, wait: wait });
      }
      return out;
    }
    function draw(k) {
      var d = simulate().slice(0, k), W = 600, Hh = 160;
      function pts(f, m) { return d.map(function (p, i) { return (i * W / 79).toFixed(1) + ',' + (Hh - f(p) / m * (Hh - 14)).toFixed(1); }).join(' '); }
      var good = d.reduce(function (a, p) { return a + p.good; }, 0), wasted = d.reduce(function (a, p) { return a + p.wasted; }, 0), shed = d.reduce(function (a, p) { return a + p.shed; }, 0);
      vis.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + Hh + '" class="as-svg"><text x="4" y="12" class="as-t">per second: arrivals (orange), goodput = useful responses (green), wasted work on timed-out requests (red)</text><polyline class="as-load" points="' + pts(function (p) { return p.arr; }, 170) + '"/><polyline class="ls-good" points="' + pts(function (p) { return p.good; }, 170) + '"/><polyline class="as-lat" points="' + pts(function (p) { return p.wasted; }, 170) + '"/></svg>' +
        '<div class="ann-stats">' + stat(good.toLocaleString(), 'successful responses', 'ok') + stat(wasted.toLocaleString(), 'served too late (wasted)', wasted ? 'warn' : 'ok') + stat(shed.toLocaleString(), 'rejected fast with 503') + '</div>' +
        cap('i', ({ none: 'No shedding: from second 20 the queue grows without limit. Waits exceed the 10-second client timeout, so the server spends its whole capacity answering requests nobody is waiting for: goodput collapses to zero even though the server is 100% busy.', shed: 'Bounded queue: excess requests are rejected immediately. The server stays busy with requests that can still succeed, so goodput stays at capacity and recovers instantly when the spike ends.', lifo: 'Bounded queue + LIFO: newest requests are served first, so the ones served are the ones whose clients are still waiting. Same goodput, with lower latency for the requests that do succeed.' })[mode]);
    }
    function run() { clearInterval(timer); var k = 0; timer = setInterval(function () { if (!alive(root) || k > 80) return clearInterval(timer); draw(++k); }, 50); }
    H.controls(root, [H.sel([['none', 'No load shedding'], ['shed', 'Shed: bounded queue (FIFO)'], ['lifo', 'Shed: bounded queue (LIFO)']], function (v) { mode = v; run(); }), H.btn('▶ Replay', run, 'primary')]);
    draw(80); H.onVisible(root, run);
  };
})();
