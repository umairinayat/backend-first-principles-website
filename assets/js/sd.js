/* System Design Visualized: animated flows and interactive simulations. No dependencies. */
(function () {
  'use strict';
  var REDUCED = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var SVGNS = 'http://www.w3.org/2000/svg';
  function el(tag, attrs, html) { var e = document.createElement(tag); for (var k in attrs || {}) e.setAttribute(k, attrs[k]); if (html != null) e.innerHTML = html; return e; }
  function sv(tag, attrs) { var e = document.createElementNS(SVGNS, tag); for (var k in attrs || {}) e.setAttribute(k, attrs[k]); return e; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function hash(str, seed) { var h = 2166136261 ^ (seed || 0); for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; return h >>> 0; }
  function rng(seed) { return function () { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }
  function controls(parent, buttons) { var bar = el('div', { class: 'viz-controls' }); buttons.forEach(function (b) { bar.appendChild(b); }); parent.appendChild(bar); return bar; }
  function btn(label, fn, cls) { var b = el('button', { type: 'button', class: 'vbtn ' + (cls || '') }, label); b.addEventListener('click', fn); return b; }
  function sel(options, fn) { var s = el('select', { class: 'vsel' }); options.forEach(function (o) { var op = el('option', { value: o[0] }, o[1]); s.appendChild(op); }); s.addEventListener('change', function () { fn(s.value); }); return s; }
  function onVisible(node, fn) {
    if (!('IntersectionObserver' in window)) return fn();
    var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { io.disconnect(); fn(); } }); }, { threshold: 0.35 }); io.observe(node);
  }

  /* ================= FLOW ENGINE ================= */
  function flow(root, cfg) {
    var nodes = {}, maxY = 0, maxX = 0;
    cfg.nodes.forEach(function (n) {
      var w = Math.max(96, n[1].length * 7.2 + 26);
      nodes[n[0]] = { id: n[0], label: n[1], x: n[2], y: n[3], kind: n[4] || 'svc', w: w, h: 46 };
      maxY = Math.max(maxY, n[3]); maxX = Math.max(maxX, n[2] + w / 2);
    });
    var W = Math.max(800, maxX + 20), H = maxY + 50;
    var scen = 0, idx = 0, playing = false, timer = null, busy = false;
    var tabs = el('div', { class: 'viz-tabs' });
    if (cfg.scenarios.length > 1) cfg.scenarios.forEach(function (s, i) {
      var t = btn(esc(s.name), function () { scen = i; reset(); [].forEach.call(tabs.children, function (c, j) { c.classList.toggle('on', j === i); }); }, i === 0 ? 'tab on' : 'tab'); tabs.appendChild(t);
    });
    root.appendChild(tabs);
    var svg = sv('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'flow-svg', role: 'img' });
    var defs = sv('defs'); ['n', 'ok', 'err', 'async'].forEach(function (k) { var m = sv('marker', { id: 'ah-' + k + root.dataset.uid, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }); m.appendChild(sv('path', { d: 'M0,0 L10,5 L0,10 z', class: 'ah ah-' + k })); defs.appendChild(m); });
    svg.appendChild(defs);
    var trails = sv('g'), gnodes = sv('g'), live = sv('g');
    svg.appendChild(trails); svg.appendChild(gnodes); svg.appendChild(live);
    Object.keys(nodes).forEach(function (k) {
      var n = nodes[k], g = sv('g', { class: 'fnode k-' + n.kind, 'data-id': k });
      if (n.kind === 'db') {
        var x = n.x - n.w / 2, y = n.y - n.h / 2;
        g.appendChild(sv('path', { d: 'M' + x + ',' + (y + 7) + ' a' + n.w / 2 + ',7 0 0,0 ' + n.w + ',0 v' + (n.h - 14) + ' a' + n.w / 2 + ',7 0 0,1 -' + n.w + ',0 z', class: 'nb' }));
        g.appendChild(sv('ellipse', { cx: n.x, cy: y + 7, rx: n.w / 2, ry: 7, class: 'nb top' }));
      } else if (n.kind === 'queue') {
        g.appendChild(sv('rect', { x: n.x - n.w / 2, y: n.y - n.h / 2, width: n.w, height: n.h, rx: 6, class: 'nb' }));
        for (var i = 1; i < 4; i++) g.appendChild(sv('line', { x1: n.x + n.w / 2 - i * 9, y1: n.y - n.h / 2 + 5, x2: n.x + n.w / 2 - i * 9, y2: n.y + n.h / 2 - 5, class: 'qline' }));
      } else {
        g.appendChild(sv('rect', { x: n.x - n.w / 2, y: n.y - n.h / 2, width: n.w, height: n.h, rx: n.kind === 'client' ? 23 : 10, class: 'nb' }));
      }
      var t = sv('text', { x: n.x - (n.kind === 'queue' ? 12 : 0), y: n.y + 5, class: 'nl' }); t.textContent = n.label; g.appendChild(t);
      gnodes.appendChild(g); n.g = g;
    });
    root.appendChild(svg);
    var cap = el('div', { class: 'viz-caption' }); root.appendChild(cap);
    var playB = btn('▶ Play', function () { playing ? pause() : play(); }, 'primary');
    var stepB = btn('Step ›', function () { pause(); step(); });
    var resetB = btn('↺ Reset', function () { reset(); });
    var counter = el('span', { class: 'viz-count' });
    controls(root, [playB, stepB, resetB, counter]);

    function steps() { return cfg.scenarios[scen].steps; }
    function upd() { counter.textContent = idx + ' / ' + steps().length; }
    function edgePoint(n, tx, ty) {
      var dx = tx - n.x, dy = ty - n.y; if (!dx && !dy) return [n.x, n.y];
      var s = Math.min((n.w / 2 + 3) / Math.abs(dx || 1e-9), (n.h / 2 + 3) / Math.abs(dy || 1e-9));
      return [n.x + dx * s, n.y + dy * s];
    }
    function setCap(i, note, kind) { cap.innerHTML = '<span class="cap-n">' + i + '</span>' + (note ? esc(note) : '<span class="muted">…</span>'); cap.className = 'viz-caption c-' + (kind || 'n'); }
    function step(done) {
      if (busy) return;
      var st = steps()[idx]; if (!st) { if (done) done(); return; }
      idx++; upd();
      while (live.firstChild) live.removeChild(live.firstChild);
      if (st[0] === '!') {
        var n = nodes[st[1]]; n.g.classList.remove('s-down', 's-hot', 's-ok');
        if (st[2] !== 'reset') n.g.classList.add('s-' + st[2]);
        n.g.classList.add('pulse'); setTimeout(function () { n.g.classList.remove('pulse'); }, 700);
        setCap(idx, st[3], st[2] === 'down' ? 'err' : st[2] === 'ok' ? 'ok' : 'n');
        if (done) setTimeout(done, REDUCED ? 200 : 900); return;
      }
      var a = nodes[st[0]], b = nodes[st[1]], kind = st[4] || 'n';
      var off = st[0] < st[1] ? -7 : 7, ang = Math.atan2(b.y - a.y, b.x - a.x), ox = -Math.sin(ang) * off, oy = Math.cos(ang) * off;
      var p1 = edgePoint(a, b.x, b.y), p2 = edgePoint(b, a.x, a.y);
      var x1 = p1[0] + ox, y1 = p1[1] + oy, x2 = p2[0] + ox, y2 = p2[1] + oy;
      var line = sv('line', { x1: x1, y1: y1, x2: x1, y2: y1, class: 'fl k-' + kind, 'marker-end': 'url(#ah-' + kind + root.dataset.uid + ')' });
      trails.appendChild(line);
      var dot = sv('circle', { r: 6, cx: x1, cy: y1, class: 'fdot k-' + kind }); live.appendChild(dot);
      var lg = sv('g', { class: 'flabel' }), lt = sv('text', { x: 0, y: 0 }); lt.textContent = st[2] || '';
      var lr = sv('rect', { rx: 5 }); lg.appendChild(lr); lg.appendChild(lt); if (st[2]) live.appendChild(lg);
      var bb = st[2] ? lt.getBBox() : { width: 0, height: 0 };
      lr.setAttribute('width', bb.width + 12); lr.setAttribute('height', 20); lr.setAttribute('x', -bb.width / 2 - 6); lr.setAttribute('y', -14); lt.setAttribute('x', -bb.width / 2);
      var mx = (x1 + x2) / 2 + ox * 2.4, my = (y1 + y2) / 2 + oy * 2.4 - 4; lg.setAttribute('transform', 'translate(' + mx + ',' + my + ')');
      setCap(idx, st[3], kind);
      var dur = REDUCED ? 1 : 850, t0 = performance.now(); busy = true;
      (function frame(now) {
        var p = Math.min(1, (now - t0) / dur), e = p < .5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
        var cx = x1 + (x2 - x1) * e, cy = y1 + (y2 - y1) * e;
        dot.setAttribute('cx', cx); dot.setAttribute('cy', cy); line.setAttribute('x2', cx); line.setAttribute('y2', cy);
        if (p < 1) requestAnimationFrame(frame);
        else { busy = false; dot.remove(); line.classList.add('done'); b.g.classList.add('pulse'); setTimeout(function () { b.g.classList.remove('pulse'); }, 500); if (done) setTimeout(done, REDUCED ? 200 : 650); }
      })(t0);
    }
    function play() {
      if (idx >= steps().length) reset();
      playing = true; playB.textContent = '❚❚ Pause';
      (function next() { if (!playing) return; if (idx >= steps().length) { pause(); cap.innerHTML += ' <span class="muted">(finished — press Play to replay)</span>'; return; } step(next); })();
    }
    function pause() { playing = false; playB.textContent = '▶ Play'; }
    function reset() {
      pause(); idx = 0; upd(); while (trails.firstChild) trails.removeChild(trails.firstChild); while (live.firstChild) live.removeChild(live.firstChild);
      Object.keys(nodes).forEach(function (k) { nodes[k].g.classList.remove('s-down', 's-hot', 's-ok'); });
      cap.className = 'viz-caption'; cap.innerHTML = '<span class="muted">Press Play to animate, or Step to go one message at a time.</span>';
    }
    reset();
    onVisible(root, function () { if (!REDUCED) play(); });
  }

  /* ================= SIMULATIONS ================= */
  var SIMS = {};

  SIMS.latency = function (root) {
    var data = [['L1 cache reference', 0.5], ['Branch mispredict', 5], ['L2 cache reference', 7], ['Mutex lock/unlock', 25], ['Main memory reference', 100], ['Compress 1 KB (fast codec)', 3000], ['Send 1 KB over 1 Gbps', 10000], ['SSD random read', 150000], ['Read 1 MB sequentially from memory', 250000], ['Round trip in same datacenter', 500000], ['Read 1 MB sequentially from SSD', 1000000], ['HDD disk seek', 10000000], ['Read 1 MB sequentially from HDD', 20000000], ['Packet: California → Netherlands → California', 150000000]];
    function fmt(ns) { return ns < 1000 ? ns + ' ns' : ns < 1e6 ? (ns / 1e3) + ' µs' : (ns / 1e6) + ' ms'; }
    var max = Math.log10(150000000 * 2), min = Math.log10(0.25);
    var html = '<div class="lat">' + data.map(function (d) { var w = (Math.log10(d[1]) - min) / (max - min) * 100; return '<div class="lat-row"><span class="lat-l">' + d[0] + '</span><span class="lat-bar"><i style="width:' + w.toFixed(1) + '%"></i></span><span class="lat-v">' + fmt(d[1]) + '</span></div>'; }).join('') + '</div><p class="viz-foot">Classic figures popularised by Jeff Dean and Peter Norvig; modern hardware differs, but the orders of magnitude still hold. Scale is logarithmic: each step right is roughly 10× slower.</p>';
    root.innerHTML = html;
    var t = el('div', { class: 'lat-human' });
    t.innerHTML = '<strong>Human scale:</strong> if a memory reference took 1 second, an SSD read would take ~25 minutes, a same-datacenter round trip ~1.4 hours, and a transatlantic round trip ~17 days.';
    root.appendChild(t);
  };

  SIMS.estimate = function (root) {
    var f = [['dau', 'Daily active users', 10000000], ['act', 'Requests per user per day', 20], ['ratio', 'Reads per write', 10], ['size', 'Average write size (KB)', 2], ['resp', 'Average response size (KB)', 10], ['years', 'Retention (years)', 5], ['peak', 'Peak / average factor', 3]];
    var form = el('div', { class: 'est-form' });
    f.forEach(function (x) { var l = el('label', {}, '<span>' + x[1] + '</span>'); var i = el('input', { type: 'number', min: 0, value: x[2], 'data-k': x[0] }); l.appendChild(i); form.appendChild(l); i.addEventListener('input', calc); });
    var out = el('div', { class: 'est-out' }); root.appendChild(form); root.appendChild(out);
    function v(k) { return +form.querySelector('[data-k="' + k + '"]').value || 0; }
    function n(x) { if (x >= 1e12) return (x / 1e12).toFixed(1) + ' T'; if (x >= 1e9) return (x / 1e9).toFixed(1) + ' B'; if (x >= 1e6) return (x / 1e6).toFixed(1) + ' M'; if (x >= 1e3) return (x / 1e3).toFixed(1) + ' k'; return x.toFixed(x < 10 ? 1 : 0); }
    function bytes(kb) { var b = kb * 1024; var u = ['B', 'KB', 'MB', 'GB', 'TB', 'PB', 'EB'], i = 0; while (b >= 1024 && i < u.length - 1) { b /= 1024; i++; } return b.toFixed(1) + ' ' + u[i]; }
    function calc() {
      var total = v('dau') * v('act'), writes = total / (v('ratio') + 1), reads = total - writes;
      var wq = writes / 86400, rq = reads / 86400, pk = (wq + rq) * v('peak');
      var day = writes * v('size'), all = day * 365 * v('years');
      var rows = [['Total requests / day', n(total)], ['Write QPS (average)', n(wq) + '/s'], ['Read QPS (average)', n(rq) + '/s'], ['Peak QPS', n(pk) + '/s'], ['New storage / day', bytes(day)], ['Storage over retention', bytes(all) + ' (×3 with replication: ' + bytes(all * 3) + ')'], ['Egress bandwidth (average)', bytes(rq * v('resp')) + '/s'], ['Servers at ~1,000 req/s each (peak)', Math.ceil(pk / 1000) + '']];
      out.innerHTML = '<table><tbody>' + rows.map(function (r) { return '<tr><td>' + r[0] + '</td><td><strong>' + r[1] + '</strong></td></tr>'; }).join('') + '</tbody></table><p class="viz-foot">QPS = requests per day ÷ 86,400. Change any input to recalculate.</p>';
    }
    calc();
  };

  SIMS.nines = function (root) {
    var opts = [['0.99', '99% (two nines)'], ['0.999', '99.9% (three nines)'], ['0.9995', '99.95%'], ['0.9999', '99.99% (four nines)'], ['0.99999', '99.999% (five nines)']];
    var box = el('div', { class: 'nines' }), out = el('div');
    var s = sel(opts, calc); s.value = '0.999';
    var comp = el('div', { class: 'est-form' });
    comp.innerHTML = '<label><span>Component availability (%)</span><input type="number" step="0.01" value="99.9" data-k="c"></label><label><span>Components in series</span><input type="number" min="1" max="20" value="3" data-k="s"></label><label><span>Redundant copies in parallel</span><input type="number" min="1" max="5" value="2" data-k="p"></label>';
    comp.addEventListener('input', calc);
    var c2 = el('div', { class: 'est-out' });
    box.appendChild(el('div', { class: 'viz-row' }, '<span>Target:</span>')); box.firstChild.appendChild(s); box.appendChild(out); box.appendChild(el('h4', {}, 'Composition')); box.appendChild(comp); box.appendChild(c2); root.appendChild(box);
    function dur(min) { if (min >= 1440) return (min / 1440).toFixed(1) + ' days'; if (min >= 60) return (min / 60).toFixed(1) + ' hours'; if (min >= 1) return min.toFixed(1) + ' min'; return (min * 60).toFixed(1) + ' s'; }
    function calc() {
      var a = +s.value, d = 1 - a;
      out.innerHTML = '<table><thead><tr><th>Period</th><th>Allowed downtime</th></tr></thead><tbody>' + [['Year', 525960], ['Month (30 d)', 43200], ['Week', 10080], ['Day', 1440]].map(function (p) { return '<tr><td>' + p[0] + '</td><td><strong>' + dur(p[1] * d) + '</strong></td></tr>'; }).join('') + '</tbody></table>';
      var c = +comp.querySelector('[data-k=c]').value / 100, ns = +comp.querySelector('[data-k=s]').value, np = +comp.querySelector('[data-k=p]').value;
      var ser = Math.pow(c, ns), par = 1 - Math.pow(1 - c, np), both = Math.pow(par, ns);
      c2.innerHTML = '<table><tbody><tr><td>' + ns + ' components in series</td><td><strong>' + (ser * 100).toFixed(4) + '%</strong></td></tr><tr><td>' + np + ' redundant copies of one component</td><td><strong>' + (par * 100).toFixed(6) + '%</strong></td></tr><tr><td>' + ns + ' tiers, each with ' + np + ' redundant copies</td><td><strong>' + (both * 100).toFixed(5) + '%</strong></td></tr></tbody></table>';
    }
    calc();
  };

  SIMS.cap = function (root) {
    var st = { v1: 1, v2: 1, part: false, mode: 'CP' };
    var wrap = el('div', { class: 'cap' });
    root.appendChild(wrap);
    var log = el('div', { class: 'viz-log' });
    var modeS = sel([['CP', 'Choose consistency (CP)'], ['AP', 'Choose availability (AP)']], function (m) { st.mode = m; msg('Mode: ' + m + '.'); render(); });
    var partB = btn('Cut the network', function () { st.part = !st.part; if (!st.part && st.v1 !== st.v2) { var v = Math.max(st.v1, st.v2); st.v1 = st.v2 = v; msg('Partition healed: replicas sync to x = ' + v + '.', 'ok'); } else msg(st.part ? 'Partition! N1 and N2 cannot talk.' : 'Network restored.', st.part ? 'err' : 'ok'); render(); });
    function render() {
      partB.textContent = st.part ? 'Heal the network' : 'Cut the network';
      wrap.innerHTML = '<svg viewBox="0 0 700 170" class="cap-svg"><g class="cnode"><rect x="60" y="45" width="170" height="80" rx="12"/><text x="145" y="80">Node N1</text><text x="145" y="105" class="big">x = ' + st.v1 + '</text></g><g class="cnode"><rect x="470" y="45" width="170" height="80" rx="12"/><text x="555" y="80">Node N2</text><text x="555" y="105" class="big">x = ' + st.v2 + '</text></g><line x1="235" y1="85" x2="465" y2="85" class="' + (st.part ? 'cut' : 'link') + '"/>' + (st.part ? '<text x="350" y="70" class="cutx">✕ partition</text>' : '<text x="350" y="70" class="linkt">replication</text>') + '</svg>';
    }
    function msg(t, k) { var p = el('div', { class: 'lg-' + (k || 'n') }, esc(t)); log.prepend(p); }
    var wB = btn('Write x+1 to N1', function () {
      if (!st.part) { st.v1++; st.v2 = st.v1; msg('Write x = ' + st.v1 + ' to N1, replicated to N2. Everyone agrees.', 'ok'); }
      else if (st.mode === 'CP') msg('CP: N1 cannot reach N2 to replicate, so it refuses the write (error / unavailable).', 'err');
      else { st.v1++; msg('AP: N1 accepts x = ' + st.v1 + ' locally. N2 does not know yet.', 'ok'); }
      render();
    });
    var rB = btn('Read x from N2', function () {
      if (st.part && st.mode === 'CP') msg('CP: N2 cannot confirm it has the latest value, so it returns an error.', 'err');
      else if (st.v2 !== st.v1) msg('AP: N2 answers x = ' + st.v2 + ', but the latest is ' + st.v1 + '. Stale read!', 'err');
      else msg('N2 returns x = ' + st.v2 + ' (latest).', 'ok');
    });
    render();
    controls(root, [modeS, partB, wB, rB]); root.appendChild(log);
    msg('Try: cut the network, then write to N1 and read from N2 in each mode.');
  };

  SIMS.lb = function (root) {
    var N = 4, servers = [], mode = 'rr', rr = 0, running = false, tick = null, served = 0, seed = rng(7);
    for (var i = 0; i < N; i++) servers.push({ active: [], peak: 0, total: 0 });
    var grid = el('div', { class: 'lb-grid' }); root.appendChild(grid);
    var stats = el('div', { class: 'viz-foot' });
    var modeS = sel([['rr', 'Round robin'], ['lc', 'Least connections'], ['rand', 'Random']], function (m) { mode = m; clear(); });
    var runB = btn('▶ Start traffic', function () { running ? stop() : start(); }, 'primary');
    controls(root, [modeS, runB, btn('↺ Reset', clear)]); root.appendChild(stats);
    function pick() { if (mode === 'rr') return rr++ % N; if (mode === 'rand') return Math.floor(seed() * N); var b = 0; servers.forEach(function (s, i) { if (s.active.length < servers[b].active.length) b = i; }); return b; }
    function send() {
      var heavy = seed() < 0.3, dur = heavy ? 3200 : 600, s = servers[pick()];
      var job = { heavy: heavy, end: performance.now() + dur }; s.active.push(job); s.total++; s.peak = Math.max(s.peak, s.active.length); served++;
      render();
    }
    function render() {
      var now = performance.now();
      servers.forEach(function (s) { s.active = s.active.filter(function (j) { return j.end > now; }); });
      grid.innerHTML = servers.map(function (s, i) { return '<div class="lb-s"><div class="lb-h">Server ' + 'ABCD'[i] + '</div><div class="lb-stack">' + s.active.map(function (j) { return '<i class="' + (j.heavy ? 'heavy' : '') + '"></i>'; }).join('') + '</div><div class="lb-n">' + s.active.length + ' active · peak ' + s.peak + '</div></div>'; }).join('');
      var peaks = servers.map(function (s) { return s.peak; });
      stats.innerHTML = 'Requests sent: <strong>' + served + '</strong> · worst peak on one server: <strong>' + Math.max.apply(null, peaks) + '</strong> concurrent. Dark blocks are slow (3 s) requests, light blocks fast (0.6 s). Lower worst peak = better balancing.';
    }
    function start() { running = true; runB.textContent = '❚❚ Stop traffic'; tick = setInterval(function () { send(); }, 260); (function loop() { if (!running) return; render(); requestAnimationFrame(loop); })(); }
    function stop() { running = false; runB.textContent = '▶ Start traffic'; clearInterval(tick); }
    function clear() { stop(); rr = 0; served = 0; seed = rng(7); servers.forEach(function (s) { s.active = []; s.peak = 0; s.total = 0; }); render(); }
    render();
  };

  SIMS.ratelimit = function (root) {
    var algo = 'tb', events = [], tokens = 5, last = performance.now(), CAP = 5, RATE = 1, WIN = 5000, LIMIT = 5;
    var vis = el('div', { class: 'rl' }); root.appendChild(vis);
    var algoS = sel([['tb', 'Token bucket (5 tokens, +1/s)'], ['fw', 'Fixed window (5 per 5 s)'], ['sw', 'Sliding window (5 per 5 s)']], function (a) { algo = a; events = []; tokens = CAP; });
    controls(root, [algoS, btn('Send 1 request', function () { req(); }, 'primary'), btn('Burst of 8', function () { for (var i = 0; i < 8; i++) setTimeout(req, i * 80); })]);
    function refill() { var now = performance.now(); tokens = Math.min(CAP, tokens + (now - last) / 1000 * RATE); last = now; }
    function req() {
      var now = performance.now(), ok;
      if (algo === 'tb') { refill(); ok = tokens >= 1; if (ok) tokens -= 1; }
      else if (algo === 'fw') { var w = Math.floor(now / WIN); ok = events.filter(function (e) { return e.ok && Math.floor(e.t / WIN) === w; }).length < LIMIT; }
      else { ok = events.filter(function (e) { return e.ok && e.t > now - WIN; }).length < LIMIT; }
      events.push({ t: now, ok: ok });
    }
    (function loop() {
      if (!document.body.contains(root)) return;
      var now = performance.now(); refill();
      events = events.filter(function (e) { return e.t > now - 10000; });
      var ticks = events.map(function (e) { var x = 100 - (now - e.t) / 100; return '<i class="' + (e.ok ? 'ok' : 'no') + '" style="left:' + x + '%"></i>'; }).join('');
      var extra = '';
      if (algo === 'tb') { extra = '<div class="rl-bucket">Bucket: ' + Array.from({ length: CAP }, function (_, i) { return '<b class="' + (i < Math.floor(tokens) ? 'full' : '') + '"></b>'; }).join('') + ' <span>' + tokens.toFixed(1) + ' tokens</span></div>'; }
      else if (algo === 'fw') { var start = Math.floor(now / WIN) * WIN, used = events.filter(function (e) { return e.ok && e.t >= start; }).length; extra = '<div class="rl-bucket">Current window: ' + used + ' / ' + LIMIT + ' used · resets in ' + ((start + WIN - now) / 1000).toFixed(1) + ' s</div>'; }
      else { var used2 = events.filter(function (e) { return e.ok && e.t > now - WIN; }).length; extra = '<div class="rl-bucket">Last 5 s: ' + used2 + ' / ' + LIMIT + ' requests</div>'; }
      var acc = events.filter(function (e) { return e.ok; }).length;
      vis.innerHTML = extra + '<div class="rl-track">' + ticks + '<span class="rl-now">now</span><span class="rl-ago">10 s ago</span></div><div class="viz-foot">Last 10 s: <strong class="okc">' + acc + ' accepted</strong>, <strong class="noc">' + (events.length - acc) + ' rejected (429)</strong></div>';
      requestAnimationFrame(loop);
    })();
  };

  SIMS.index = function (root) {
    var wrap = el('div'); root.appendChild(wrap);
    var r = el('input', { type: 'range', min: 3, max: 9, step: 1, value: 6, class: 'vrange' });
    var row = el('div', { class: 'viz-row' }, '<span>Table size:</span>'); row.appendChild(r); var lbl = el('strong'); row.appendChild(lbl);
    root.insertBefore(row, wrap); r.addEventListener('input', draw);
    function draw() {
      var n = Math.pow(10, +r.value), fan = 200, levels = Math.max(1, Math.ceil(Math.log(n) / Math.log(fan)));
      lbl.textContent = n.toLocaleString() + ' rows';
      var scanW = 100, idxW = Math.max(0.6, levels / (n / 2) * 100);
      wrap.innerHTML = '<div class="idx"><div class="idx-row"><span>Full table scan</span><span class="lat-bar"><i style="width:' + scanW + '%"></i></span><span>~' + (n / 2).toLocaleString() + ' rows checked (average)</span></div><div class="idx-row"><span>B-tree index</span><span class="lat-bar"><i class="good" style="width:' + idxW + '%"></i></span><span>' + levels + ' page reads (fan-out ~200)</span></div></div><div class="btree">' + Array.from({ length: levels }, function (_, i) { return '<div class="bt-level"><span>Level ' + (i + 1) + '</span>' + Array.from({ length: Math.min(6, Math.pow(3, i)) }, function () { return '<b></b>'; }).join('') + (i ? '<em>…</em>' : '') + '</div>'; }).join('') + '</div><p class="viz-foot">Each B-tree page holds hundreds of keys, so the tree stays only a few levels deep. A lookup reads one page per level.</p>';
    }
    draw();
  };

  SIMS.replication = function (root) {
    var st = { mode: 'async', lag: 1500, leader: 0, f: [0, 0], waiting: false };
    var vis = el('div'); root.appendChild(vis); var log = el('div', { class: 'viz-log' });
    var modeS = sel([['async', 'Asynchronous replication'], ['sync', 'Synchronous replication']], function (m) { st.mode = m; });
    var lag = el('input', { type: 'range', min: 200, max: 4000, step: 100, value: 1500, class: 'vrange' }); lag.addEventListener('input', function () { st.lag = +lag.value; render(); });
    var lagRow = el('div', { class: 'viz-row' }, '<span>Replication lag:</span>'); lagRow.appendChild(lag); var lagT = el('strong'); lagRow.appendChild(lagT);
    function msg(t, k) { log.prepend(el('div', { class: 'lg-' + (k || 'n') }, esc(t))); }
    function render() {
      lagT.textContent = (st.lag / 1000).toFixed(1) + ' s';
      vis.innerHTML = '<div class="rep"><div class="rep-n leader"><small>Leader</small><b>v' + st.leader + '</b></div><div class="rep-arrows">→</div><div class="rep-col">' + st.f.map(function (v, i) { return '<div class="rep-n ' + (v < st.leader ? 'stale' : '') + '"><small>Follower ' + (i + 1) + '</small><b>v' + v + '</b>' + (v < st.leader ? '<em>behind</em>' : '') + '</div>'; }).join('') + '</div></div>' + (st.waiting ? '<div class="rep-wait">Client waiting for followers to confirm…</div>' : '');
    }
    var wB = btn('Write (new version)', function () {
      if (st.waiting) return;
      var v = ++st.leader, t0 = performance.now(); msg('Client writes v' + v + ' to the leader.');
      var delays = [st.lag * (0.6 + Math.random() * 0.4), st.lag];
      if (st.mode === 'sync') st.waiting = true; else msg('Async: leader acknowledges immediately (' + 5 + ' ms).', 'ok');
      var done = 0;
      delays.forEach(function (d, i) { setTimeout(function () { st.f[i] = Math.max(st.f[i], v); done++; if (st.mode === 'sync' && done === 2) { st.waiting = false; msg('Sync: both followers confirmed; client acknowledged after ' + Math.round(performance.now() - t0) + ' ms.', 'ok'); } render(); }, d); });
      render();
    }, 'primary');
    var rB = btn('Read from follower 1', function () { if (st.f[0] < st.leader) msg('Follower 1 returns v' + st.f[0] + ' but the latest is v' + st.leader + ': stale read.', 'err'); else msg('Follower 1 returns v' + st.f[0] + ' (up to date).', 'ok'); });
    root.appendChild(lagRow); controls(root, [modeS, wB, rB]); root.appendChild(log); render();
    msg('Write, then immediately read from follower 1. Then switch to synchronous and compare.');
  };

  SIMS.quorum = function (root) {
    var form = el('div', { class: 'viz-row q-form' }), vis = el('div'); root.appendChild(form); root.appendChild(vis);
    var vals = { N: 3, W: 2, R: 2 };
    ['N', 'W', 'R'].forEach(function (k) { var l = el('label', {}, k + ' '); var i = el('input', { type: 'number', min: 1, max: 7, value: vals[k] }); i.addEventListener('input', function () { vals[k] = Math.max(1, Math.min(7, +i.value || 1)); draw(); }); l.appendChild(i); form.appendChild(l); });
    function draw() {
      var N = vals.N, W = Math.min(vals.W, N), R = Math.min(vals.R, N), ok = W + R > N;
      var cells = '';
      for (var i = 0; i < N; i++) { var w = i < W, r = i >= N - R; cells += '<div class="q-n ' + (w ? 'w' : '') + ' ' + (r ? 'r' : '') + ' ' + (w && r ? 'both' : '') + '"><small>Replica ' + (i + 1) + '</small><b>' + (w ? 'v2' : 'v1') + '</b>' + (r ? '<em>read</em>' : '') + '</div>'; }
      vis.innerHTML = '<div class="q-row">' + cells + '</div><div class="q-res ' + (ok ? 'good' : 'bad') + '">' + (ok ? 'W + R = ' + (W + R) + ' > N = ' + N + ': every read set overlaps a replica with the latest write (v2).' : 'W + R = ' + (W + R) + ' ≤ N = ' + N + ': a read can miss every up-to-date replica and return stale v1.') + '</div><p class="viz-foot">Writes still succeed with up to <strong>' + (N - W) + '</strong> replicas down; reads with up to <strong>' + (N - R) + '</strong> down. The write went to the first W replicas; the read asks the last R.</p>';
    }
    draw();
  };

  SIMS.sharding = function (root) {
    var S = 4, mode = 'range', counts = [0, 0, 0, 0], nextId = 0, seed = rng(3);
    var vis = el('div'); root.appendChild(vis);
    var modeS = sel([['range', 'Range partitioning (by ID range)'], ['hash', 'Hash partitioning (hash(id) mod 4)']], function (m) { mode = m; reset(); });
    function shard(id) { return mode === 'range' ? Math.min(S - 1, Math.floor(id / 250)) : hash(String(id)) % S; }
    function ins(id) { counts[shard(id)]++; }
    function reset() { counts = [0, 0, 0, 0]; nextId = 0; for (var i = 0; i < 200; i++) ins(Math.floor(seed() * 1000)); nextId = 900; draw(); }
    function draw() {
      var max = Math.max.apply(null, counts.concat([1]));
      vis.innerHTML = '<div class="shards">' + counts.map(function (c, i) { var label = mode === 'range' ? 'IDs ' + i * 250 + '–' + (i * 250 + 249 + (i === 3 ? '+' : '')) : 'hash mod 4 = ' + i; return '<div class="shard"><div class="sh-bar"><i style="height:' + (c / max * 100) + '%" class="' + (c === max && c > 1.5 * (counts.reduce(function (a, b) { return a + b; }, 0) / 4) ? 'hot' : '') + '"></i></div><b>' + c + '</b><small>Shard ' + (i + 1) + '<br>' + label + '</small></div>'; }).join('') + '</div><p class="viz-foot">New users get ever-increasing IDs. Under range partitioning they all land on the last shard (a hot spot); hashing spreads them evenly but makes range scans hit every shard.</p>';
    }
    controls(root, [modeS, btn('Insert 100 new sign-ups (sequential IDs)', function () { for (var i = 0; i < 100; i++) ins(nextId++); draw(); }, 'primary'), btn('Insert 100 random IDs', function () { for (var i = 0; i < 100; i++) ins(Math.floor(seed() * 1000)); draw(); }), btn('↺ Reset', reset)]);
    reset();
  };

  SIMS.hashring = function (root) {
    var names = ['A', 'B', 'C', 'D'], pool = ['E', 'F', 'G', 'H', 'I'], vnodes = false, keys = [], prevOwner = {}, moved = null;
    for (var i = 0; i < 30; i++) keys.push('key' + i);
    var svgWrap = el('div', { class: 'ring-wrap' }); root.appendChild(svgWrap);
    var info = el('div', { class: 'viz-foot' });
    var COLORS = ['#B5452E', '#2F6FA3', '#3B8A55', '#9A6A12', '#7A4B9A', '#1F8A8A', '#B23A78', '#5A6B2E', '#C2571A'];
    function pos(s) { return hash(s, 99) % 360; }
    function points() { var p = []; names.forEach(function (n) { var reps = vnodes ? 4 : 1; for (var r = 0; r < reps; r++) p.push({ node: n, a: pos(n + (r ? '#' + r : '')) }); }); return p.sort(function (a, b) { return a.a - b.a; }); }
    function owner(k, pts) { var a = pos(k); for (var i = 0; i < pts.length; i++) if (pts[i].a >= a) return pts[i].node; return pts[0].node; }
    function color(n) { return COLORS[(n.charCodeAt(0) - 65) % COLORS.length]; }
    function draw() {
      var pts = points(), cx = 190, cy = 190, R = 150, s = '<svg viewBox="0 0 380 380" class="ring"><circle cx="190" cy="190" r="150" class="ring-c"/>';
      var cnt = {}; names.forEach(function (n) { cnt[n] = 0; });
      keys.forEach(function (k) { var a = pos(k) * Math.PI / 180, o = owner(k, pts); cnt[o]++; var mv = moved && moved.indexOf(k) !== -1; s += '<circle cx="' + (cx + Math.sin(a) * (R - 18)) + '" cy="' + (cy - Math.cos(a) * (R - 18)) + '" r="' + (mv ? 6 : 4.5) + '" fill="' + color(o) + '" class="' + (mv ? 'moved' : '') + '"><title>' + k + ' → ' + o + '</title></circle>'; });
      pts.forEach(function (p) { var a = p.a * Math.PI / 180, x = cx + Math.sin(a) * R, y = cy - Math.cos(a) * R; s += '<g><circle cx="' + x + '" cy="' + y + '" r="13" fill="' + color(p.node) + '"/><text x="' + x + '" y="' + (y + 4) + '" class="rn">' + p.node + '</text></g>'; });
      s += '<text x="190" y="185" class="rc">' + names.length + ' nodes</text><text x="190" y="205" class="rc2">' + keys.length + ' keys</text></svg>';
      var legend = '<div class="ring-legend">' + names.map(function (n) { return '<span><i style="background:' + color(n) + '"></i>' + n + ': ' + cnt[n] + ' keys</span>'; }).join('') + '</div>';
      svgWrap.innerHTML = s + legend;
    }
    function snapshot() { var pts = points(), m = {}; keys.forEach(function (k) { m[k] = owner(k, pts); }); return m; }
    function modCount(nOld, nNew) { var c = 0; keys.forEach(function (k) { if (hash(k, 5) % nOld !== hash(k, 5) % nNew) c++; }); return c; }
    function change(fn, label) {
      var before = snapshot(), nOld = names.length; fn(); var after = snapshot(), nNew = names.length;
      moved = keys.filter(function (k) { return before[k] !== after[k]; });
      info.innerHTML = label + ': <strong>' + moved.length + ' of ' + keys.length + '</strong> keys moved on the ring (highlighted). With hash(key) mod N, going from ' + nOld + ' to ' + nNew + ' servers would move <strong>' + modCount(nOld, nNew) + ' of ' + keys.length + '</strong>.';
      draw();
    }
    controls(root, [btn('Add a node', function () { if (!pool.length) return; change(function () { names.push(pool.shift()); }, 'Added a node'); }, 'primary'), btn('Remove a node', function () { if (names.length < 2) return; change(function () { pool.unshift(names.pop()); }, 'Removed a node'); }), btn('Toggle virtual nodes', function () { vnodes = !vnodes; moved = null; info.innerHTML = 'Virtual nodes ' + (vnodes ? 'on: each server owns 4 points, so key counts even out.' : 'off: one point per server, so ranges can be very uneven.'); draw(); })]);
    root.appendChild(info); info.innerHTML = 'Each key belongs to the next node clockwise. Add or remove a node to see how few keys move.'; draw();
  };

  SIMS.lru = function (root) {
    var CAP = 4, policy = 'LRU', cache = [], hits = 0, miss = 0, t = 0;
    var vis = el('div'); root.appendChild(vis); var log = el('div', { class: 'viz-log' });
    var polS = sel([['LRU', 'LRU (least recently used)'], ['LFU', 'LFU (least frequently used)'], ['FIFO', 'FIFO (first in, first out)']], function (p) { policy = p; reset(); });
    function msg(s, k) { log.prepend(el('div', { class: 'lg-' + (k || 'n') }, s)); }
    function access(k) {
      t++; var e = cache.filter(function (x) { return x.k === k; })[0];
      if (e) { hits++; e.last = t; e.freq++; msg('<b>' + k + '</b>: hit', 'ok'); }
      else {
        miss++; var ev = '';
        if (cache.length >= CAP) {
          var victim = cache.slice().sort(function (a, b) { if (policy === 'LRU') return a.last - b.last; if (policy === 'LFU') return a.freq - b.freq || a.last - b.last; return a.ins - b.ins; })[0];
          cache = cache.filter(function (x) { return x !== victim; }); ev = ', evicted <b>' + victim.k + '</b>';
        }
        cache.push({ k: k, last: t, freq: 1, ins: t }); msg('<b>' + k + '</b>: miss' + ev, 'err');
      }
      draw();
    }
    function draw() {
      var order = cache.slice().sort(function (a, b) { if (policy === 'LRU') return b.last - a.last; if (policy === 'LFU') return b.freq - a.freq || b.last - a.last; return b.ins - a.ins; });
      var slots = ''; for (var i = 0; i < CAP; i++) { var e = order[i]; slots += '<div class="slot ' + (e ? '' : 'empty') + (i === order.length - 1 && order.length === CAP ? ' next' : '') + '">' + (e ? '<b>' + e.k + '</b><small>' + (policy === 'LFU' ? 'used ' + e.freq + '×' : policy === 'LRU' ? 'last t=' + e.last : 'in t=' + e.ins) + '</small>' : '<small>empty</small>') + '</div>'; }
      var total = hits + miss;
      vis.innerHTML = '<div class="slots-l">' + (policy === 'FIFO' ? 'newest' : policy === 'LRU' ? 'most recent' : 'most used') + '</div><div class="slots">' + slots + '</div><div class="slots-l r">next to evict →</div><p class="viz-foot">Capacity 4 · hit ratio <strong>' + (total ? Math.round(hits / total * 100) : 0) + '%</strong> (' + hits + ' hits, ' + miss + ' misses)</p>';
    }
    function reset() { cache = []; hits = miss = t = 0; log.innerHTML = ''; draw(); }
    var keysRow = el('div', { class: 'viz-controls' }); 'ABCDEF'.split('').forEach(function (k) { keysRow.appendChild(btn(k, function () { access(k); }, 'key')); });
    keysRow.appendChild(btn('Play pattern A B C A D E A B', function () { reset(); 'ABCADEAB'.split('').forEach(function (k, i) { setTimeout(function () { access(k); }, i * 450); }); }));
    root.appendChild(keysRow); controls(root, [polS, btn('↺ Reset', reset)]); root.appendChild(log); draw();
  };

  SIMS.bloom = function (root) {
    var M = 24, K = 3, bits = new Array(M).fill(0), set = [];
    var vis = el('div'); root.appendChild(vis);
    var inp = el('input', { type: 'text', class: 'vtext', placeholder: 'type a word', value: 'kafka' });
    var res = el('div', { class: 'bl-res' });
    function idx(w) { var o = []; for (var i = 0; i < K; i++) o.push(hash(w.toLowerCase(), i * 7919) % M); return o; }
    function draw(hl, ok) { vis.innerHTML = '<div class="bits">' + bits.map(function (b, i) { var h = hl && hl.indexOf(i) !== -1; return '<div class="bit ' + (b ? 'on' : '') + (h ? (b ? ' hit' : ' miss') : '') + '"><b>' + b + '</b><small>' + i + '</small></div>'; }).join('') + '</div><p class="viz-foot">Added: ' + (set.length ? set.map(esc).join(', ') : 'nothing yet') + '</p>'; }
    function add(w) { if (!w) return; var h = idx(w); h.forEach(function (i) { bits[i] = 1; }); if (set.indexOf(w) === -1) set.push(w); draw(h); res.className = 'bl-res'; res.innerHTML = 'Added <b>' + esc(w) + '</b>: set bits ' + h.join(', ') + '.'; }
    function check(w) { if (!w) return; var h = idx(w), all = h.every(function (i) { return bits[i]; }); draw(h); var real = set.indexOf(w) !== -1; res.className = 'bl-res ' + (all ? (real ? 'good' : 'warn') : 'bad'); res.innerHTML = all ? (real ? '<b>' + esc(w) + '</b>: probably present (bits ' + h.join(', ') + ' are all 1). Correct.' : '<b>' + esc(w) + '</b>: bits ' + h.join(', ') + ' are all 1, so the filter says "probably present", but it was never added: a <strong>false positive</strong>.') : '<b>' + esc(w) + '</b>: at least one bit is 0, so it is <strong>definitely not</strong> in the set.'; }
    ['redis', 'postgres', 'nginx', 'docker', 'react'].forEach(function (w) { idx(w).forEach(function (i) { bits[i] = 1; }); set.push(w); });
    var row = el('div', { class: 'viz-controls' }); row.appendChild(inp); row.appendChild(btn('Check', function () { check(inp.value.trim()); }, 'primary')); row.appendChild(btn('Add', function () { add(inp.value.trim()); })); row.appendChild(btn('Clear', function () { bits.fill(0); set = []; draw(); res.innerHTML = ''; }));
    root.appendChild(row); root.appendChild(res); draw(); res.innerHTML = '24 bits, 3 hash functions, 5 words pre-loaded. Try checking words you did not add; with this many bits set, some will be false positives.';
  };

  SIMS.inverted = function (root) {
    var docs = ['Redis is an in-memory cache and message broker', 'Postgres is a relational database with full-text search', 'Kafka is a distributed log for event streaming', 'Elasticsearch builds an inverted index for search', 'A cache sits in front of a database to speed up reads'];
    var stop = ['is', 'an', 'a', 'and', 'with', 'for', 'in', 'of', 'to', 'up', 'the'];
    function toks(s) { return s.toLowerCase().replace(/[^a-z0-9\s-]/g, '').split(/\s+/).filter(function (t) { return t && stop.indexOf(t) === -1; }); }
    var index = {}; docs.forEach(function (d, i) { toks(d).forEach(function (t) { (index[t] = index[t] || []); if (index[t].indexOf(i) === -1) index[t].push(i); }); });
    var inp = el('input', { type: 'search', class: 'vtext', value: 'cache database', placeholder: 'search…' });
    var out = el('div', { class: 'inv' }); var row = el('div', { class: 'viz-controls' }); row.appendChild(inp); root.appendChild(row); root.appendChild(out);
    inp.addEventListener('input', draw);
    function draw() {
      var q = toks(inp.value), scores = docs.map(function () { return 0; });
      q.forEach(function (t) { (index[t] || []).forEach(function (d) { scores[d]++; }); });
      var ranked = docs.map(function (d, i) { return { i: i, s: scores[i] }; }).filter(function (x) { return x.s; }).sort(function (a, b) { return b.s - a.s; });
      var terms = Object.keys(index).sort();
      out.innerHTML = '<div class="inv-cols"><div><h5>Inverted index (term → docs)</h5><div class="inv-terms">' + terms.map(function (t) { return '<span class="' + (q.indexOf(t) !== -1 ? 'hl' : '') + '">' + t + ' <em>' + index[t].map(function (d) { return 'D' + (d + 1); }).join(',') + '</em></span>'; }).join('') + '</div></div><div><h5>Results</h5>' + (ranked.length ? ranked.map(function (r) { return '<div class="inv-doc"><b>D' + (r.i + 1) + '</b> <small>' + r.s + ' term' + (r.s > 1 ? 's' : '') + ' matched</small><br>' + esc(docs[r.i]) + '</div>'; }).join('') : '<p class="muted">No documents match.</p>') + '</div></div><p class="viz-foot">Query terms after removing stop words: ' + (q.join(', ') || '—') + '. Real engines also stem words and rank with BM25.</p>';
    }
    draw();
  };

  SIMS.geohash = function (root) {
    var level = 3, seed = rng(11), pts = [], click = null;
    for (var i = 0; i < 70; i++) pts.push([seed(), seed()]);
    var wrap = el('div', { class: 'geo' }); root.appendChild(wrap);
    var r = el('input', { type: 'range', min: 1, max: 5, value: 3, class: 'vrange' }); r.addEventListener('input', function () { level = +r.value; draw(); });
    var row = el('div', { class: 'viz-row' }, '<span>Precision (prefix length):</span>'); row.appendChild(r); var lt = el('strong'); row.appendChild(lt); root.insertBefore(row, wrap);
    var info = el('div', { class: 'viz-foot' }); root.appendChild(info);
    function code(x, y, L) { var s = ''; for (var i = 0; i < L; i++) { var q = Math.pow(2, i + 1), cx = Math.min(q - 1, Math.floor(x * q)) % 2, cy = Math.min(q - 1, Math.floor(y * q)) % 2; s += (cy * 2 + cx); } return s; }
    function draw() {
      var n = Math.pow(2, level), S = 360, cs = S / n; lt.textContent = level + ' → ' + n + '×' + n + ' cells';
      var s = '<svg viewBox="0 0 ' + S + ' ' + S + '" class="geo-svg">';
      var near = [];
      if (click) { var gx = Math.floor(click[0] * n), gy = Math.floor(click[1] * n); for (var dx = -1; dx <= 1; dx++) for (var dy = -1; dy <= 1; dy++) { var x = gx + dx, y = gy + dy; if (x < 0 || y < 0 || x >= n || y >= n) continue; s += '<rect x="' + x * cs + '" y="' + y * cs + '" width="' + cs + '" height="' + cs + '" class="' + (dx || dy ? 'nb8' : 'me') + '"/>'; near.push(x + ',' + y); } }
      for (var i = 1; i < n; i++) s += '<line x1="' + i * cs + '" y1="0" x2="' + i * cs + '" y2="' + S + '" class="gl"/><line x1="0" y1="' + i * cs + '" x2="' + S + '" y2="' + i * cs + '" class="gl"/>';
      var found = 0;
      pts.forEach(function (p) { var inN = near.indexOf(Math.floor(p[0] * n) + ',' + Math.floor(p[1] * n)) !== -1; if (inN) found++; s += '<circle cx="' + p[0] * S + '" cy="' + p[1] * S + '" r="' + (inN ? 5 : 3.5) + '" class="' + (inN ? 'drv hit' : 'drv') + '"/>'; });
      if (click) s += '<circle cx="' + click[0] * S + '" cy="' + click[1] * S + '" r="7" class="rider"/>';
      if (level <= 3) for (var a = 0; a < n; a++) for (var b = 0; b < n; b++) s += '<text x="' + (a * cs + 4) + '" y="' + (b * cs + 12) + '" class="gc">' + code((a + .5) / n, (b + .5) / n, level) + '</text>';
      s += '</svg>'; wrap.innerHTML = s;
      info.innerHTML = click ? 'Rider cell <strong>' + code(click[0], click[1], level) + '</strong>: searched it plus its 8 neighbours and found <strong>' + found + '</strong> drivers (of 70). Higher precision means smaller cells and fewer candidates.' : 'Click anywhere to place a rider. Cell codes share prefixes when cells are nested (simplified base-4; real geohash uses base-32).';
      wrap.querySelector('svg').addEventListener('click', function (e) { var b = this.getBoundingClientRect(); click = [(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height]; draw(); });
    }
    draw();
  };

  SIMS.kafka = function (root) {
    var P = 3, parts = [[], [], []], offsets = [0, 0, 0], consumers = 2, keyN = 0, timer;
    var vis = el('div'); root.appendChild(vis);
    var cS = sel([['1', '1 consumer'], ['2', '2 consumers'], ['3', '3 consumers'], ['4', '4 consumers']], function (v) { consumers = +v; draw(); }); cS.value = '2';
    var KEYS = ['user-1', 'user-2', 'user-3', 'user-4', 'user-5', 'user-6'];
    function assign(p) { return p % consumers; }
    function send(n) { for (var i = 0; i < n; i++) { var k = KEYS[keyN++ % KEYS.length], p = hash(k, 3) % P; parts[p].push(k); } draw(); }
    function draw() {
      var html = '<div class="kf">';
      for (var p = 0; p < P; p++) {
        var c = assign(p), lag = parts[p].length - offsets[p];
        html += '<div class="kf-row"><div class="kf-h">Partition ' + p + '</div><div class="kf-log">' + parts[p].slice(-14).map(function (k, j) { var off = parts[p].length - Math.min(14, parts[p].length) + j; return '<span class="' + (off < offsets[p] ? 'read' : '') + '" title="offset ' + off + '">' + k.replace('user-', 'u') + '</span>'; }).join('') + '</div><div class="kf-c c' + c + '">Consumer ' + (c + 1) + '<small>offset ' + offsets[p] + ' · lag ' + lag + '</small></div></div>';
      }
      var idle = consumers > P ? '<p class="viz-foot warn">Consumer ' + consumers + ' is idle: a group cannot use more consumers than partitions.</p>' : '';
      vis.innerHTML = html + '</div>' + idle + '<p class="viz-foot">Messages with the same key always go to the same partition, so each user’s events stay in order. Each partition is read by exactly one consumer in the group.</p>';
    }
    timer = setInterval(function () { if (!document.body.contains(root)) return clearInterval(timer); var ch = false; for (var p = 0; p < P; p++) if (offsets[p] < parts[p].length) { offsets[p]++; ch = true; } if (ch) draw(); }, 900);
    controls(root, [btn('Produce 1 message', function () { send(1); }, 'primary'), btn('Produce 10', function () { send(10); }), cS]);
    send(6);
  };

  SIMS.raft = function (root) {
    var N = 5, nodes = [], tickMs = 50, timer, msgs = [];
    function newTimeout() { return 1500 + Math.random() * 1500; }
    for (var i = 0; i < N; i++) nodes.push({ id: i, state: 'follower', term: 0, vt: -1, votes: 0, left: newTimeout(), alive: true, hb: 0 });
    var wrap = el('div'); root.appendChild(wrap); var log = el('div', { class: 'viz-log' });
    function msg(t, k) { log.prepend(el('div', { class: 'lg-' + (k || 'n') }, t)); while (log.children.length > 8) log.lastChild.remove(); }
    function pos(i) { var a = -Math.PI / 2 + i * 2 * Math.PI / N; return [200 + Math.cos(a) * 130, 170 + Math.sin(a) * 130]; }
    function send(from, to, type) { msgs.push({ from: from, to: to, type: type, t: 0 }); }
    function leader() { return nodes.filter(function (n) { return n.alive && n.state === 'leader'; })[0]; }
    function tick() {
      nodes.forEach(function (n) {
        if (!n.alive) return;
        if (n.state === 'leader') { n.hb -= tickMs; if (n.hb <= 0) { n.hb = 500; nodes.forEach(function (m) { if (m !== n) send(n.id, m.id, 'hb'); }); } return; }
        n.left -= tickMs;
        if (n.left <= 0) { n.state = 'candidate'; n.term++; n.vt = n.term; n.votes = 1; n.left = newTimeout(); msg('Node ' + (n.id + 1) + ' timed out → candidate for term ' + n.term + '.', 'n'); nodes.forEach(function (m) { if (m !== n) send(n.id, m.id, 'vote?'); }); }
      });
      msgs.forEach(function (m) { m.t += tickMs / 400; });
      msgs.filter(function (m) { return m.t >= 1; }).forEach(function (m) {
        var to = nodes[m.to], from = nodes[m.from]; if (!to.alive) return;
        if (m.type === 'hb') { if (from.term >= to.term) { to.term = from.term; to.state = 'follower'; to.left = newTimeout(); } }
        else if (m.type === 'vote?') { if (from.state === 'candidate' && (from.term > to.term || (from.term === to.term && to.vt !== to.term))) { to.term = from.term; to.state = 'follower'; to.vt = from.term; to.left = newTimeout(); send(to.id, from.id, 'yes'); } }
        else if (m.type === 'yes') { if (to.state === 'candidate' && to.term === from.term) { to.votes++; if (to.votes >= 3) { to.state = 'leader'; to.hb = 0; msg('<b>Node ' + (to.id + 1) + ' wins with ' + to.votes + ' votes and becomes leader for term ' + to.term + '.</b>', 'ok'); nodes.forEach(function (o) { if (o !== to && o.alive) { if (o.state === 'leader') o.state = 'follower'; } }); } } }
      });
      msgs = msgs.filter(function (m) { return m.t < 1; });
      draw();
    }
    function draw() {
      var s = '<svg viewBox="0 0 400 340" class="raft">';
      msgs.forEach(function (m) { var a = pos(m.from), b = pos(m.to), x = a[0] + (b[0] - a[0]) * m.t, y = a[1] + (b[1] - a[1]) * m.t; s += '<circle cx="' + x + '" cy="' + y + '" r="' + (m.type === 'hb' ? 4 : 5) + '" class="rm ' + (m.type === 'hb' ? 'hb' : m.type === 'yes' ? 'yes' : 'req') + '"/>'; });
      nodes.forEach(function (n) { var p = pos(n.id), frac = n.state === 'leader' ? 1 : Math.max(0, n.left / 3000); s += '<g class="rn ' + n.state + (n.alive ? '' : ' dead') + '" data-i="' + n.id + '"><circle cx="' + p[0] + '" cy="' + p[1] + '" r="34" class="rb"/>' + (n.alive && n.state !== 'leader' ? '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="40" class="rt" style="stroke-dasharray:' + (frac * 251).toFixed(0) + ' 251"/>' : '') + '<text x="' + p[0] + '" y="' + (p[1] - 4) + '" class="r1">Node ' + (n.id + 1) + '</text><text x="' + p[0] + '" y="' + (p[1] + 12) + '" class="r2">' + (n.alive ? n.state + ' · T' + n.term : 'down') + '</text></g>'; });
      s += '</svg>'; wrap.innerHTML = s;
      [].forEach.call(wrap.querySelectorAll('.rn'), function (g) { g.addEventListener('click', function () { var n = nodes[+g.dataset.i]; n.alive = !n.alive; if (n.alive) { n.state = 'follower'; n.left = newTimeout(); msg('Node ' + (n.id + 1) + ' restarted as a follower.'); } else msg('Node ' + (n.id + 1) + ' crashed.', 'err'); }); });
    }
    controls(root, [btn('Kill the leader', function () { var l = leader(); if (l) { l.alive = false; msg('Leader (node ' + (l.id + 1) + ') crashed. Followers stop receiving heartbeats…', 'err'); } }, 'primary'), btn('Revive all', function () { nodes.forEach(function (n) { if (!n.alive) { n.alive = true; n.state = 'follower'; n.left = newTimeout(); } }); msg('All nodes back online.'); })]);
    root.appendChild(log);
    var hint = el('p', { class: 'viz-foot' }, 'The ring around each follower is its election timer. Heartbeats (small dots) from the leader reset it. Click any node to crash or restart it; with 3 of 5 down, no leader can be elected.'); root.appendChild(hint);
    draw(); onVisible(root, function () { timer = setInterval(function () { if (!document.body.contains(root)) return clearInterval(timer); tick(); }, tickMs); });
  };

  SIMS.snowflake = function (root) {
    var EPOCH = 1704067200000n, seq = 0, lastMs = 0n;
    var form = el('div', { class: 'viz-row' }, '<span>Machine ID (0–1023):</span>'); var mid = el('input', { type: 'number', min: 0, max: 1023, value: 42, class: 'vnum' }); form.appendChild(mid);
    var out = el('div', { class: 'sf' }); root.appendChild(form); root.appendChild(out); var list = el('div', { class: 'viz-log' });
    function gen() {
      var ms = BigInt(Date.now()); if (ms === lastMs) seq = (seq + 1) & 4095; else seq = 0; lastMs = ms;
      var m = BigInt(Math.max(0, Math.min(1023, +mid.value || 0))), ts = ms - EPOCH;
      var id = (ts << 22n) | (m << 12n) | BigInt(seq);
      var bin = id.toString(2).padStart(64, '0');
      out.innerHTML = '<div class="sf-id">' + id.toString() + '</div><div class="sf-bits"><span class="b0" title="sign">' + bin.slice(0, 1) + '</span><span class="b1" title="timestamp">' + bin.slice(1, 42) + '</span><span class="b2" title="machine">' + bin.slice(42, 52) + '</span><span class="b3" title="sequence">' + bin.slice(52) + '</span></div><div class="sf-leg"><span class="b0">1 bit sign</span><span class="b1">41 bits: ' + ts + ' ms since 2024-01-01</span><span class="b2">10 bits: machine ' + m + '</span><span class="b3">12 bits: sequence ' + seq + '</span></div>';
      list.prepend(el('div', {}, id.toString())); while (list.children.length > 6) list.lastChild.remove();
    }
    controls(root, [btn('Generate ID', gen, 'primary'), btn('Generate 5 quickly', function () { for (var i = 0; i < 5; i++) gen(); })]);
    root.appendChild(el('p', { class: 'viz-foot' }, 'IDs generated in the same millisecond differ only in the sequence. Because the timestamp is in the high bits, IDs sort by creation time. 41 bits of milliseconds last about 69 years.'));
    root.appendChild(list); gen();
  };

  SIMS.backoff = function (root) {
    var mode = 'fixed';
    var vis = el('div'); root.appendChild(vis);
    var mS = sel([['fixed', 'Fixed 1 s retries'], ['exp', 'Exponential backoff (no jitter)'], ['jitter', 'Exponential backoff + full jitter']], function (m) { mode = m; draw(); });
    controls(root, [mS]);
    function draw() {
      var r = rng(21), B = 60, BW = 0.5, CAP = 5, buckets = new Array(B).fill(0), fails = new Array(B).fill(0), done = 0, ev = [];
      for (var c = 0; c < 20; c++) ev.push({ t: 0, a: 0 });
      for (var b = 0; b < B; b++) {
        var now = ev.filter(function (e) { return Math.floor(e.t / BW) === b; });
        ev = ev.filter(function (e) { return Math.floor(e.t / BW) !== b; });
        buckets[b] = now.length;
        var overloaded = now.length > CAP * 1.4;
        now.forEach(function (e, k) {
          var ok = !overloaded && k < CAP;
          if (ok) { done++; return; }
          fails[b]++;
          var base = mode === 'fixed' ? 1 : Math.min(8, Math.pow(2, e.a));
          var wait = mode === 'jitter' ? Math.max(0.05, r() * base) : base;
          ev.push({ t: Math.max((b + 1) * BW, b * BW + wait), a: e.a + 1 });
        });
      }
      var max = Math.max.apply(null, buckets.concat([CAP * 2])), W = B * 11 + 40;
      var bars = buckets.map(function (v, i) { var h = v / max * 150, hf = fails[i] / max * 150; return '<rect x="' + (i * 11 + 30) + '" y="' + (170 - h) + '" width="9" height="' + h + '" class="okb"/><rect x="' + (i * 11 + 30) + '" y="' + (170 - hf) + '" width="9" height="' + hf + '" class="over"/>'; }).join('');
      var capY = 170 - CAP / max * 150;
      vis.innerHTML = '<svg viewBox="0 0 ' + W + ' 200" class="bo"><line x1="30" y1="' + capY + '" x2="' + (B * 11 + 30) + '" y2="' + capY + '" class="cap"/><text x="34" y="' + (capY - 6) + '" class="capt">server capacity</text>' + bars + '<line x1="30" y1="170" x2="' + (B * 11 + 30) + '" y2="170" class="axis"/><text x="30" y="190" class="axt">0 s</text><text x="' + (B * 11 + 30) + '" y="190" class="axt" text-anchor="end">30 s</text></svg><p class="viz-foot">20 clients fail at the same moment and keep retrying. Blue = requests served, red = requests that failed because the recovering server was overloaded. <strong>' + done + ' of 20</strong> clients succeeded within 30 s. ' + (mode === 'fixed' ? 'Fixed retries arrive in synchronised waves that keep the server overloaded.' : mode === 'exp' ? 'Backoff spaces the waves out, but clients still retry in lockstep, so every wave overloads the server.' : 'Jitter randomises each wait, spreading retries into a level the server can absorb.') + '</p>';
    }
    draw();
  };

  SIMS.circuit = function (root) {
    var state = 'closed', fail = 20, window_ = [], openUntil = 0, timer, stats = { ok: 0, err: 0, fast: 0 };
    var vis = el('div'); root.appendChild(vis); var log = el('div', { class: 'viz-log' });
    var r = el('input', { type: 'range', min: 0, max: 100, value: 20, class: 'vrange' }); r.addEventListener('input', function () { fail = +r.value; });
    var row = el('div', { class: 'viz-row' }, '<span>Downstream failure rate:</span>'); row.appendChild(r); var ft = el('strong'); row.appendChild(ft);
    root.insertBefore(row, vis); root.appendChild(log);
    function msg(t, k) { log.prepend(el('div', { class: 'lg-' + (k || 'n') }, t)); while (log.children.length > 7) log.lastChild.remove(); }
    function req() {
      var now = performance.now();
      if (state === 'open') { if (now >= openUntil) { state = 'half-open'; msg('Cool-down over → half-open: letting one trial request through.'); } else { stats.fast++; draw(); return; } }
      var ok = Math.random() * 100 >= fail;
      if (state === 'half-open') { if (ok) { state = 'closed'; window_ = []; msg('Trial succeeded → circuit <b>closed</b>.', 'ok'); } else { state = 'open'; openUntil = now + 3000; msg('Trial failed → <b>open</b> again for 3 s.', 'err'); } }
      else { window_.push(ok); if (window_.length > 10) window_.shift(); var f = window_.filter(function (x) { return !x; }).length; if (f >= 5) { state = 'open'; openUntil = now + 3000; msg(f + ' of the last 10 calls failed → circuit <b>open</b> for 3 s. Calls now fail fast.', 'err'); } }
      ok ? stats.ok++ : stats.err++; draw();
    }
    function draw() {
      ft.textContent = fail + '%';
      vis.innerHTML = '<div class="cb">' + ['closed', 'open', 'half-open'].map(function (s) { return '<div class="cb-s ' + (s === state ? 'on ' : '') + s + '"><b>' + s.toUpperCase() + '</b><small>' + (s === 'closed' ? 'calls pass, failures counted' : s === 'open' ? 'fail fast, no calls' : 'one trial call') + '</small></div>'; }).join('<span class="cb-a">⇄</span>') + '</div><p class="viz-foot">Calls: <strong class="okc">' + stats.ok + ' ok</strong>, <strong class="noc">' + stats.err + ' failed</strong>, <strong>' + stats.fast + ' rejected instantly</strong> while open (saving threads and giving the dependency time to recover).</p>';
    }
    draw(); msg('Drag the failure rate above 50% to trip the breaker, then lower it to watch recovery.');
    onVisible(root, function () { timer = setInterval(function () { if (!document.body.contains(root)) return clearInterval(timer); req(); }, 350); });
  };

  var HELP = { el: el, sv: sv, btn: btn, sel: sel, controls: controls, esc: esc, hash: hash, rng: rng, onVisible: onVisible };
  var EXTRA = window.SD_EXTRA || {};
  Object.keys(EXTRA).forEach(function (k) { SIMS[k] = function (root) { EXTRA[k](root, HELP); }; });
  /* ================= INIT ================= */
  var uid = 0;
  document.querySelectorAll('.viz').forEach(function (root) {
    root.dataset.uid = String(++uid);
    try {
      if (root.dataset.viz === 'flow') flow(root, JSON.parse(root.querySelector('script').textContent));
      else if (SIMS[root.dataset.viz]) SIMS[root.dataset.viz](root);
    } catch (e) { root.innerHTML = '<p class="muted">This visualization could not load.</p>'; if (window.console) console.error(e); }
  });
})();
