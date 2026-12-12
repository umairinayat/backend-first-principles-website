/* Seventh batch of simulations: query planner, connection pool, replica lag, hot partitions, columnar, TCP congestion control, DNS TTL. */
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
  function fmtN(n) { return n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'k' : String(Math.round(n)); }

  /* ---------- Query planner ---------- */
  X.planner = function (root, H) {
    var sel = 1, covering = false, vis = H.el('div');
    var ROWS = 10e6, PAGES = 100000, SEQ = 1, RAND = 4, CPU = 0.01;
    slider(H, root, 'Rows matching WHERE:', 0, 100, 0.5, 1, function (v) { return v + '% (' + fmtN(ROWS * v / 100) + ' rows)'; }, function (v) { sel = v; draw(); });
    root.appendChild(vis);
    function draw() {
      var m = ROWS * sel / 100;
      var seq = PAGES * SEQ + ROWS * CPU;
      var idx = covering ? Math.max(1, m / 300) * SEQ + m * CPU : Math.min(m, PAGES * 3) * RAND + 4 + m * CPU;
      var win = idx < seq ? 'idx' : 'seq', mx = Math.max(seq, idx);
      function bar(v, cls, lab) { return '<div class="qp-row"><span>' + lab + '</span><div class="rs-bar"><i class="' + cls + '" style="width:' + Math.max(0.6, v / mx * 100) + '%"></i></div><b>' + fmtN(v) + '</b></div>'; }
      vis.innerHTML = '<pre class="qp-sql">SELECT ' + (covering ? 'customer_id, status' : '*') + ' FROM orders WHERE status = \'refunded\';   -- 10M rows, 100k pages</pre>' +
        bar(seq, win === 'seq' ? 'win' : '', 'Seq Scan') + bar(idx, win === 'idx' ? 'win' : '', covering ? 'Index Only Scan' : 'Index Scan') +
        '<div class="ann-stats">' + stat(win === 'idx' ? (covering ? 'Index Only Scan' : 'Index Scan') : 'Seq Scan', 'planner picks (lower estimated cost)', 'ok') + stat((Math.max(seq, idx) / Math.min(seq, idx)).toFixed(1) + '×', 'cost of the other plan') + '</div>' +
        cap('i', win === 'idx' ? 'Few rows match, so jumping straight to them through the index is far cheaper than reading 100k pages.' : 'So many rows match that the index would cause ' + fmtN(Math.min(m, PAGES * 3)) + ' random page reads, each ~4× the cost of a sequential one. Reading the whole table in order is cheaper.' + (covering ? '' : ' A covering index (one that contains every selected column) moves this crossover much higher.'));
    }
    H.controls(root, [H.sel([['n', 'SELECT * (needs table rows)'], ['c', 'SELECT indexed columns only (covering)']], function (v) { covering = v === 'c'; draw(); })]);
    draw();
  };

  /* ---------- Connection pool ---------- */
  X.connpool = function (root, H) {
    var pool = 10, rate = 600, timer = null, vis = H.el('div');
    slider(H, root, 'Pool size:', 2, 100, 1, 10, function (v) { return v + ' connections'; }, function (v) { pool = v; run(); });
    slider(H, root, 'Request rate:', 100, 2000, 50, 600, function (v) { return v + ' queries/s'; }, function (v) { rate = v; run(); });
    root.appendChild(vis);
    function model() {
      // DB has 8 cores; a query takes 10 ms alone. Too many concurrent queries contend for CPU and locks.
      var cores = 8, base = 10, need = rate * base / 1000;
      var over = need >= pool, active = over ? pool : Math.min(pool, need * 2);
      var factor = active > cores * 2 ? Math.pow(active / (cores * 2), 0.7) : 1, svc = base * factor;
      var capacity = pool / svc * 1000, util = Math.min(rate / capacity, 1);
      var wait = util >= 1 ? Infinity : svc * Math.pow(util, Math.sqrt(2 * (pool + 1)) - 1) / (pool * (1 - util));
      return { svc: svc, cap: capacity, util: rate / capacity, lat: util >= 1 ? Infinity : svc + wait, need: need, factor: factor };
    }
    function run() {
      clearInterval(timer); var m = model(), q = 0, t = 0, pts = [];
      timer = setInterval(function () {
        if (!alive(root) || t > 50) return clearInterval(timer);
        var served = Math.min(q + rate / 10, m.cap / 10); q = Math.max(0, q + rate / 10 - served); pts.push(q); t++; draw(m, pts);
      }, 60);
    }
    function draw(m, pts) {
      var busy = Math.min(pool, Math.ceil(m.need));
      var dots = ''; for (var i = 0; i < pool; i++) dots += '<i class="' + (i < busy ? 'b' : '') + '"></i>';
      var mx = Math.max(50, Math.max.apply(null, pts.concat([1])));
      var chart = '<svg viewBox="0 0 300 70" class="dp-chart"><polyline class="dp-line" points="' + pts.map(function (p, i) { return (i * 6) + ',' + (68 - p / mx * 62); }).join(' ') + '"/></svg>';
      vis.innerHTML = '<div class="cp"><div><h5>Pool (' + busy + ' busy of ' + pool + ')</h5><div class="cp-dots">' + dots + '</div></div><div><h5>Requests waiting for a connection</h5>' + chart + '</div></div><div class="ann-stats">' +
        stat(m.need.toFixed(1), 'connections needed (rate × 10 ms)') + stat(Math.round(m.cap) + '/s', 'max throughput of this pool') + stat(isFinite(m.lat) ? m.lat.toFixed(1) + ' ms' : 'timeouts', 'avg latency', isFinite(m.lat) && m.lat < 30 ? 'ok' : 'warn') + stat(m.svc.toFixed(1) + ' ms', 'query time inside DB') + '</div>' +
        cap('i', m.util >= 1 ? 'The pool is too small for this rate: requests queue in the app until they time out. Little’s law says you need about ' + Math.ceil(m.need) + ' connections plus headroom.' : m.factor > 1.05 ? 'Many connections, but the database has 8 cores: with this many connections queries compete for CPU and locks, so each query gets slower. Bigger is not better.' : 'A pool a bit above the Little’s-law requirement: queries run at full speed with little queueing.');
    }
    draw(model(), []); H.onVisible(root, run);
  };

  /* ---------- Replica lag ---------- */
  X.replicalag = function (root, H) {
    var strat = 'naive', lag = 2, t = 0, primary = 'Ali Khan', replica = 'Ali Khan', pending = [], lastWrite = -99, log = [], timer = null;
    var vis = H.el('div');
    slider(H, root, 'Replica lag:', 0, 5, 0.5, 2, function (v) { return v + ' s'; }, function (v) { lag = v; });
    root.appendChild(vis);
    function tick() { t = Math.round((t + 0.5) * 10) / 10; pending = pending.filter(function (p) { if (p.at <= t) { replica = p.v; return false; } return true; }); draw(); }
    function write() { var names = ['Ali Raza', 'Ali R. Khan', 'Ali Khan (Lahore)', 'Ali K.']; primary = names[Math.floor(Math.random() * names.length)]; pending.push({ v: primary, at: t + lag }); lastWrite = t; log.unshift(['t=' + t + 's  UPDATE name = "' + primary + '" on primary', 'n']); draw(); }
    function read() {
      var fromPrimary = strat === 'primary-after-write' ? t - lastWrite < 5 : strat === 'lsn' ? pending.length > 0 : false;
      var v = fromPrimary ? primary : replica, stale = v !== primary;
      log.unshift(['t=' + t + 's  reload profile → "' + v + '" from ' + (fromPrimary ? 'PRIMARY' : 'replica') + (stale ? '  ✕ stale! (user thinks the save failed)' : '  ✓'), stale ? 'err' : 'ok']); draw();
    }
    function draw() {
      log = log.slice(0, 7);
      vis.innerHTML = '<div class="wp"><div class="wp-box"><h5>Primary</h5><div>name = <b>' + H.esc(primary) + '</b></div></div><div class="wp-arrow">→ ' + lag + 's →</div><div class="wp-box"><h5>Replica</h5><div>name = <b>' + H.esc(replica) + '</b></div>' + (pending.length ? '<div class="wp-dirty">replaying…</div>' : '') + '</div><div class="ann-stats">' + stat('t = ' + t + ' s', 'clock') + '</div></div><div class="saga-log mono">' + log.map(function (l) { return '<div class="lg-' + l[1] + '">' + H.esc(l[0]) + '</div>'; }).join('') + '</div>' +
        cap('i', ({ naive: 'All reads go to the replica. Save, then reload immediately: you often see your old name.', 'primary-after-write': 'For 5 seconds after a user writes, their reads go to the primary (tracked in a cookie or session). Other users still read from replicas.', lsn: 'The app remembers the log position of the user’s last write and reads from the replica only once it has replayed past that position; otherwise it uses the primary.' })[strat]);
    }
    H.controls(root, [H.sel([['naive', 'Always read replica'], ['primary-after-write', 'Read primary for 5 s after a write'], ['lsn', 'Wait for replica to reach my LSN']], function (v) { strat = v; log = []; draw(); }), H.btn('Save new name', write, 'primary'), H.btn('Reload profile', read), H.btn('Save + reload', function () { write(); read(); })]);
    draw(); timer = setInterval(function () { if (!alive(root)) return clearInterval(timer); tick(); }, 500);
  };

  /* ---------- Hot partitions ---------- */
  X.hotpart = function (root, H) {
    var P = 8, hot = 60, salt = 1, mode = 'hash', vis = H.el('div');
    slider(H, root, 'Share of traffic to one celebrity key:', 0, 90, 5, 60, function (v) { return v + '%'; }, function (v) { hot = v; draw(); });
    slider(H, root, 'Salt the hot key into:', 1, 8, 1, 1, function (v) { return v === 1 ? 'no salting' : v + ' sub-keys'; }, function (v) { salt = v; draw(); });
    root.appendChild(vis);
    function draw() {
      var load = []; for (var i = 0; i < P; i++) load.push(0);
      var total = 10000, rest = total * (1 - hot / 100), hk = total * hot / 100;
      if (mode === 'time') { load[P - 1] += total; }
      else {
        for (i = 0; i < P; i++) load[i] += rest / P;
        var start = H.hash('user:taylor') % P;
        for (var s = 0; s < salt; s++) load[(start + s) % P] += hk / salt;
      }
      var mx = Math.max.apply(null, load), capP = 2500;
      vis.innerHTML = '<div class="hp">' + load.map(function (l, i) { return '<div class="hp-col"><div class="hp-bar"><i class="' + (l > capP ? 'bad' : '') + '" style="height:' + (l / Math.max(mx, capP) * 100) + '%"></i><em style="bottom:' + (capP / Math.max(mx, capP) * 100) + '%"></em></div><span>P' + (i + 1) + '</span><b>' + fmtN(l) + '/s</b></div>'; }).join('') + '</div>' +
        '<div class="ann-stats">' + stat((mx / (total / P)).toFixed(1) + '×', 'hottest partition vs fair share', mx > capP ? 'warn' : 'ok') + stat(salt > 1 && mode !== 'time' ? salt + ' reads' : '1 read', 'to read the hot key') + '</div>' +
        cap('i', mode === 'time' ? 'Partitioning by timestamp sends every new write to the newest partition: one partition takes 100% of writes. Use a hashed key, or prefix the time with a hash bucket.' : salt > 1 ? 'The celebrity key is written as taylor#0…taylor#' + (salt - 1) + ' across ' + salt + ' partitions. The cost: reading the full value means reading all ' + salt + ' sub-keys and merging.' : 'Hashing spreads normal keys evenly, but one key always lands on one partition. When ' + hot + '% of traffic is for that key, its partition exceeds capacity (dashed line) while others sit idle.');
    }
    H.controls(root, [H.sel([['hash', 'Partition key: hash(user_id)'], ['time', 'Partition key: created_at (time)']], function (v) { mode = v; draw(); })]);
    draw();
  };

  /* ---------- Row vs column storage ---------- */
  X.columnar = function (root, H) {
    var q = 'avg', vis = H.el('div'); root.appendChild(vis);
    var COLS = [['order_id', 8], ['customer_id', 8], ['created_at', 8], ['status', 10], ['country', 2], ['amount', 8], ['items_json', 300], ['address', 120]];
    var ROWS = 1e9;
    function draw() {
      var need = q === 'avg' ? ['amount', 'country'] : q === 'one' ? COLS.map(function (c) { return c[0]; }) : ['status', 'created_at'];
      var rowW = COLS.reduce(function (a, c) { return a + c[1]; }, 0);
      var rowBytes = q === 'one' ? rowW : rowW * ROWS;
      var compress = { order_id: 2, customer_id: 3, created_at: 6, status: 20, country: 30, amount: 3, items_json: 4, address: 4 };
      var colBytes = q === 'one' ? COLS.length * 64 * 1024 : COLS.filter(function (c) { return need.indexOf(c[0]) >= 0; }).reduce(function (a, c) { return a + c[1] * ROWS / compress[c[0]]; }, 0);
      function gb(b) { return b >= 1e9 ? (b / 1e9).toFixed(1) + ' GB' : b >= 1e6 ? (b / 1e6).toFixed(1) + ' MB' : b >= 1e3 ? (b / 1e3).toFixed(0) + ' KB' : b + ' B'; }
      var grid = function (kind) {
        var h = '<div class="cs-grid ' + kind + '">';
        for (var r = 0; r < 5; r++) { h += '<div class="cs-r">'; COLS.forEach(function (c) { var on = q === 'one' ? r === 2 : need.indexOf(c[0]) >= 0; var readK = kind === 'row' ? (q === 'one' ? r === 2 : true) : (q === 'one' ? true : on); h += '<i class="' + (on ? 'need ' : '') + (readK ? 'read' : '') + '" style="flex:' + Math.max(1, Math.log2(c[1])) + '" title="' + c[0] + '"></i>'; }); h += '</div>'; }
        return h + '</div>';
      };
      vis.innerHTML = '<pre class="qp-sql">' + ({ avg: 'SELECT country, AVG(amount) FROM orders GROUP BY country;   -- 1 billion rows', one: 'SELECT * FROM orders WHERE order_id = 812345;', cnt: 'SELECT COUNT(*) FROM orders WHERE status = \'shipped\' AND created_at > \'2026-11-01\';' })[q] + '</pre>' +
        '<div class="cs"><div><h5>Row store: data read</h5>' + grid('row') + '<b>' + gb(rowBytes) + '</b></div><div><h5>Column store: data read</h5>' + grid('col') + '<b>' + gb(colBytes) + '</b></div></div>' +
        '<div class="small muted">Columns: ' + COLS.map(function (c) { return c[0]; }).join(', ') + '. Dark = cells the query needs; outlined = cells actually read from disk.</div>' +
        cap('i', q === 'one' ? 'Fetching one whole order: the row store reads one page via the primary key. The column store must visit a block in every column file: worse for this OLTP access.' : 'The row store must read entire rows (including big JSON and address fields) to get two small columns. The column store reads only the needed columns, and repetitive values like status and country compress 20–30×: ' + Math.round(rowBytes / colBytes) + '× less data.');
    }
    H.controls(root, [H.sel([['avg', 'Analytics: average by country'], ['cnt', 'Analytics: filtered count'], ['one', 'OLTP: fetch one order']], function (v) { q = v; draw(); })]);
    draw();
  };

  /* ---------- TCP congestion window ---------- */
  X.cwnd = function (root, H) {
    var algo = 'reno', loss = 'periodic', timer = null, vis = H.el('div'); root.appendChild(vis);
    function simulate() {
      var cw = 1, ss = 64, out = [], BDP = 40, R = H.rng(9);
      for (var t = 0; t < 70; t++) {
        var lost = false, phase;
        if (algo === 'bbr') {
          if (t < 6) { cw = Math.min(cw * 2, BDP * 2); phase = 'startup'; } else if (t < 8) { cw = BDP; phase = 'drain'; } else { var cyc = t % 8; cw = cyc === 0 ? BDP * 1.25 : cyc === 1 ? BDP * 0.75 : BDP; phase = 'probe bw'; }
          if (loss === 'random' && R() < 0.1) phase += ' (loss ignored)';
          out.push({ cw: cw, ss: null, lost: false, phase: phase }); continue;
        }
        if (loss === 'periodic' && cw > BDP * 1.3) lost = true;
        if (loss === 'random' && R() < 0.06) lost = true;
        if (lost) { ss = Math.max(2, cw / 2); cw = ss; phase = 'loss: halve'; }
        else if (cw < ss) { cw = Math.min(cw * 2, ss); phase = 'slow start'; }
        else { cw += 1; phase = 'avoidance +1'; }
        out.push({ cw: cw, ss: ss, lost: lost, phase: phase });
      }
      return { pts: out, bdp: BDP };
    }
    function draw(k) {
      var s = simulate(), d = s.pts.slice(0, k), W = 600, Hh = 200, mx = 80;
      function y(v) { return Hh - v / mx * (Hh - 20); }
      var svg = '<svg viewBox="0 0 ' + W + ' ' + (Hh + 20) + '" class="as-svg"><line x1="0" x2="' + W + '" y1="' + y(s.bdp) + '" y2="' + y(s.bdp) + '" class="dp-thr"/><text x="' + (W - 4) + '" y="' + (y(s.bdp) + 14) + '" text-anchor="end" class="as-t">path capacity (bandwidth × RTT)</text>';
      svg += '<polyline class="as-cap" points="' + d.map(function (p, i) { return (i * W / 69).toFixed(1) + ',' + y(p.cw).toFixed(1); }).join(' ') + '"/>';
      d.forEach(function (p, i) { if (p.lost) svg += '<circle cx="' + (i * W / 69).toFixed(1) + '" cy="' + y(p.cw * 2).toFixed(1) + '" r="4" fill="#dc2626"/>'; });
      svg += '<text x="4" y="' + (Hh + 16) + '" class="as-t">round trips →   (red dots = packet loss)</text></svg>';
      var last = d[d.length - 1] || { phase: '' };
      var util = d.length ? d.reduce(function (a, p) { return a + Math.min(p.cw, s.bdp); }, 0) / (d.length * s.bdp) : 0;
      vis.innerHTML = svg + '<div class="ann-stats">' + stat(last.phase || '–', 'current phase') + stat(Math.round(util * 100) + '%', 'average link utilisation', util > 0.75 ? 'ok' : 'warn') + '</div>' +
        cap('i', algo === 'bbr' ? 'BBR measures bandwidth and minimum RTT and paces at that rate, briefly probing up and down. Random loss does not make it back off, so it keeps the link full on lossy wireless links.' : loss === 'random' ? 'Random loss (e.g. Wi-Fi) is not congestion, but Reno/CUBIC-style TCP halves the window each time anyway, so the link stays underused.' : 'Slow start doubles the window each RTT, then additive increase probes slowly; when the queue overflows, a loss halves the window. The result is the classic sawtooth.');
    }
    function run() { clearInterval(timer); var k = 0; timer = setInterval(function () { if (!alive(root) || k > 70) return clearInterval(timer); draw(++k); }, 50); }
    H.controls(root, [H.sel([['reno', 'Loss-based (Reno/CUBIC-style)'], ['bbr', 'Model-based (BBR-style)']], function (v) { algo = v; run(); }), H.sel([['periodic', 'Loss: only when queue overflows'], ['random', 'Loss: random 6% (wireless)']], function (v) { loss = v; run(); }), H.btn('▶ Replay', run, 'primary')]);
    draw(70); H.onVisible(root, run);
  };

  /* ---------- DNS TTL ---------- */
  X.dnsttl = function (root, H) {
    var ttl = 300, timer = null, vis = H.el('div');
    slider(H, root, 'TTL:', 30, 3600, 30, 300, function (v) { return v >= 60 ? (v / 60) + ' min' : v + ' s'; }, function (v) { ttl = v; run(); });
    root.appendChild(vis);
    function run() {
      clearInterval(timer);
      var R = H.rng(4), res = []; for (var i = 0; i < 60; i++) res.push({ fetched: -Math.floor(R() * ttl) });
      var t = 0, change = 0, step = Math.max(5, ttl / 40);
      timer = setInterval(function () {
        if (!alive(root)) return clearInterval(timer);
        res.forEach(function (r) { if (t - r.fetched >= ttl) r.fetched = t; });
        var moved = res.filter(function (r) { return r.fetched >= change; }).length;
        draw(res, t, moved);
        if (moved === res.length) clearInterval(timer);
        t += step;
      }, 80);
    }
    function draw(res, t, moved) {
      vis.innerHTML = '<div class="dt-grid">' + res.map(function (r) { var nw = r.fetched >= 0; return '<i class="' + (nw ? 'new' : 'old') + '" title="' + (nw ? 'new IP' : 'old IP cached') + '"></i>'; }).join('') + '</div>' +
        '<div class="ann-stats">' + stat(Math.round(t) + ' s', 'since the record changed') + stat(Math.round(moved / res.length * 100) + '%', 'resolvers using the new IP', moved === res.length ? 'ok' : 'warn') + stat((ttl >= 60 ? ttl / 60 + ' min' : ttl + ' s'), 'worst case to fully move') + '</div>' +
        cap('i', 'Each square is a resolver (ISP, office, phone) that cached the old answer at a different moment. They switch only when their own copy expires, so traffic drains gradually over one TTL. ' + (ttl >= 1800 ? 'With a long TTL, failover through DNS takes too long: lower it before planned changes.' : 'A short TTL moves traffic quickly at the cost of more DNS queries.'));
    }
    H.controls(root, [H.btn('▶ Change the A record', run, 'primary')]);
    var init = []; for (var i = 0; i < 60; i++) init.push({ fetched: -1 }); draw(init, 0, 0);
  };
})();
