/* Advanced simulations. Registered on window.SD_EXTRA and initialised by sd.js. */
(function () {
  'use strict';
  var X = window.SD_EXTRA = window.SD_EXTRA || {};
  function log(H, box, html, k) { box.prepend(H.el('div', { class: 'lg-' + (k || 'n') }, html)); while (box.children.length > 9) box.lastChild.remove(); }
  function alive(root) { return document.body.contains(root); }

  /* ---------- LSM tree ---------- */
  X.lsm = function (root, H) {
    var mem = {}, L0 = [], L1 = [], ver = 0, MEMCAP = 4, stats = { flush: 0, compact: 0, bytesWritten: 0, userWrites: 0 };
    var vis = H.el('div', { class: 'lsm' }); root.appendChild(vis);
    var lg = H.el('div', { class: 'viz-log' });
    var keys = 'abcdefgh'.split('');
    var inp = H.el('input', { class: 'vtext short', value: 'c', maxlength: 1 });
    function sorted(o) { return Object.keys(o).sort().map(function (k) { return [k, o[k]]; }); }
    function write(k, v) {
      mem[k] = v; stats.userWrites++; stats.bytesWritten++;
      log(H, lg, (v === null ? 'DELETE ' : 'PUT ') + '<b>' + k + '</b>' + (v === null ? ' (tombstone)' : ' = v' + v) + ' → WAL + memtable');
      if (Object.keys(mem).length >= MEMCAP) flush();
      draw();
    }
    function flush() {
      if (!Object.keys(mem).length) return;
      var t = sorted(mem); L0.unshift(t); stats.bytesWritten += t.length; stats.flush++; mem = {};
      log(H, lg, 'Memtable full → flushed as SSTable #' + stats.flush + ' (' + t.length + ' sorted keys) to L0', 'ok');
      if (L0.length > 3) { log(H, lg, 'L0 has 4 tables → automatic compaction'); compact(); }
    }
    function compact() {
      if (!L0.length) return;
      var m = {}; L1.forEach(function (e) { m[e[0]] = e[1]; });
      for (var i = L0.length - 1; i >= 0; i--) L0[i].forEach(function (e) { m[e[0]] = e[1]; });
      var before = L0.reduce(function (a, t) { return a + t.length; }, 0) + L1.length, dropped = 0;
      Object.keys(m).forEach(function (k) { if (m[k] === null) { delete m[k]; dropped++; } });
      L1 = sorted(m); L0 = []; stats.compact++; stats.bytesWritten += L1.length;
      log(H, lg, 'Compaction merged ' + before + ' entries into ' + L1.length + ' in L1 (kept newest versions, dropped ' + dropped + ' tombstones)', 'ok');
    }
    function read(k) {
      var steps = [], found = null, where = '';
      if (k in mem) { found = mem[k]; where = 'memtable'; steps.push(['memtable', 'hit']); }
      else {
        steps.push(['memtable', 'miss']);
        for (var i = 0; i < L0.length && !where; i++) {
          var e = L0[i].filter(function (x) { return x[0] === k; })[0];
          if (e) { found = e[1]; where = 'L0 table ' + (i + 1); steps.push(['L0#' + (i + 1), 'hit']); } else steps.push(['L0#' + (i + 1), 'bloom: skip']);
        }
        if (!where) { var e2 = L1.filter(function (x) { return x[0] === k; })[0]; if (e2) { found = e2[1]; where = 'L1'; steps.push(['L1', 'hit']); } else steps.push(['L1', 'bloom: skip']); }
      }
      var path = steps.map(function (s) { return '<span class="lp ' + (s[1] === 'hit' ? 'h' : '') + '">' + s[0] + ': ' + s[1] + '</span>'; }).join(' → ');
      var res = !where ? 'not found' : found === null ? 'deleted (tombstone in ' + where + ')' : 'v' + found + ' from ' + where;
      log(H, lg, 'GET <b>' + k + '</b>: ' + path + ' ⇒ <b>' + res + '</b> (' + steps.length + ' places checked)', where && found !== null ? 'ok' : 'n');
      draw(k);
    }
    function tbl(t, hl, cls) { return '<div class="sst ' + (cls || '') + '">' + (t.length ? t.map(function (e) { return '<span class="' + (e[0] === hl ? 'hl ' : '') + (e[1] === null ? 'tomb' : '') + '">' + e[0] + (e[1] === null ? '†' : '<small>v' + e[1] + '</small>') + '</span>'; }).join('') : '<em>empty</em>') + '</div>'; }
    function draw(hl) {
      vis.innerHTML = '<div class="lsm-tier"><div class="lsm-l">Memory<br><small>memtable (sorted, ' + MEMCAP + ' max)</small></div>' + tbl(sorted(mem), hl, 'mem') + '</div>' +
        '<div class="lsm-tier"><div class="lsm-l">Disk L0<br><small>newest first, may overlap</small></div><div class="sst-row">' + (L0.length ? L0.map(function (t) { return tbl(t, hl); }).join('') : '<em class="muted">no tables</em>') + '</div></div>' +
        '<div class="lsm-tier"><div class="lsm-l">Disk L1<br><small>compacted, one version per key</small></div>' + tbl(L1, hl, 'l1') + '</div>' +
        '<p class="viz-foot">Flushes: ' + stats.flush + ' · compactions: ' + stats.compact + ' · write amplification ≈ <strong>' + (stats.userWrites ? (stats.bytesWritten / stats.userWrites).toFixed(2) : '1.00') + '×</strong> (entries written to memory and disk per user write). † = tombstone.</p>';
    }
    H.controls(root, [H.btn('Write random key', function () { write(keys[Math.floor(Math.random() * keys.length)], ++ver); }, 'primary'), H.btn('Write 8 keys', function () { for (var i = 0; i < 8; i++) write(keys[Math.floor(Math.random() * keys.length)], ++ver); }), H.btn('Delete random key', function () { write(keys[Math.floor(Math.random() * keys.length)], null); }), H.btn('Flush now', function () { flush(); draw(); }), H.btn('Compact', function () { compact(); draw(); })]);
    var r2 = H.el('div', { class: 'viz-controls' }); r2.appendChild(H.el('span', { class: 'muted' }, 'Read key (a–h):')); r2.appendChild(inp); r2.appendChild(H.btn('GET', function () { read(inp.value.trim().toLowerCase()); }, 'primary')); root.appendChild(r2);
    root.appendChild(lg); for (var i = 0; i < 10; i++) write(keys[i % 8], ++ver); draw();
  };

  /* ---------- WAL and recovery ---------- */
  X.wal = function (root, H) {
    var mem = {}, disk = {}, wal = [], lsn = 0, ckpt = 0, crashed = false, walOn = true;
    var vis = H.el('div'); root.appendChild(vis); var lg = H.el('div', { class: 'viz-log' });
    var keys = ['acct:1', 'acct:2', 'acct:3', 'acct:4'];
    function kv(o, cls) { var ks = Object.keys(o).sort(); return ks.length ? ks.map(function (k) { return '<div class="kvr ' + (cls && cls[k] ? cls[k] : '') + '"><span>' + k + '</span><b>' + o[k] + '</b></div>'; }).join('') : '<em class="muted">empty</em>'; }
    function draw(hlLsn) {
      var dirty = {}; Object.keys(mem).forEach(function (k) { if (mem[k] !== disk[k]) dirty[k] = 'dirty'; });
      vis.innerHTML = '<div class="wal3"><div class="walp"><h5>Buffer pool (RAM)</h5>' + (crashed ? '<div class="crash">⚠ lost in crash</div>' : kv(mem, dirty)) + '<small>orange = dirty page, not yet on disk</small></div>' +
        '<div class="walp"><h5>Write-ahead log (disk)' + (walOn ? '' : ' — disabled') + '</h5><div class="wlog">' + (wal.length ? wal.map(function (r) { return '<div class="wr ' + (r.lsn <= ckpt ? 'old ' : '') + (r.lsn === hlLsn ? 'hl' : '') + '">LSN ' + r.lsn + ': SET ' + r.k + ' = ' + r.v + '</div>'; }).join('') : '<em class="muted">empty</em>') + '</div><small>checkpoint at LSN ' + ckpt + ' (greyed records are no longer needed)</small></div>' +
        '<div class="walp"><h5>Data files (disk)</h5>' + kv(disk) + '<small>written at checkpoints</small></div></div>';
    }
    function write() {
      if (crashed) return log(H, lg, 'Database is down. Recover first.', 'err');
      var k = keys[Math.floor(Math.random() * keys.length)], v = Math.floor(Math.random() * 900) + 100;
      if (walOn) { wal.push({ lsn: ++lsn, k: k, v: v }); log(H, lg, 'SET ' + k + ' = ' + v + ': log record LSN ' + lsn + ' appended and fsynced, then page changed in memory. Client gets OK.', 'ok'); }
      else log(H, lg, 'SET ' + k + ' = ' + v + ': changed in memory only (no WAL). Client gets OK.', 'n');
      mem[k] = v; draw(lsn);
    }
    function checkpoint() { if (crashed) return; Object.keys(mem).forEach(function (k) { disk[k] = mem[k]; }); ckpt = lsn; log(H, lg, 'Checkpoint: dirty pages written to data files; replay can start after LSN ' + ckpt + '.', 'ok'); draw(); }
    function crash() { if (crashed) return; crashed = true; mem = {}; log(H, lg, '💥 Power failure! Everything in RAM is gone.', 'err'); draw(); }
    function recover() {
      if (!crashed) return log(H, lg, 'Nothing to recover: the database is running.');
      mem = JSON.parse(JSON.stringify(disk)); crashed = false; log(H, lg, 'Restart: load data files (state as of checkpoint LSN ' + ckpt + ').');
      var todo = wal.filter(function (r) { return r.lsn > ckpt; }), i = 0; draw();
      if (!todo.length) { log(H, lg, walOn ? 'No log records after the checkpoint. Recovery complete.' : 'No WAL: writes after the last checkpoint are permanently lost.', walOn ? 'ok' : 'err'); return; }
      (function next() { if (i >= todo.length) { log(H, lg, 'Redo complete: replayed ' + todo.length + ' record(s). No acknowledged write was lost.', 'ok'); draw(); return; } var r = todo[i++]; mem[r.k] = r.v; log(H, lg, 'Redo LSN ' + r.lsn + ': SET ' + r.k + ' = ' + r.v); draw(r.lsn); setTimeout(next, 650); })();
    }
    var walS = H.sel([['on', 'WAL enabled'], ['off', 'WAL disabled (unsafe)']], function (v) { walOn = v === 'on'; log(H, lg, walOn ? 'WAL enabled.' : 'WAL disabled: writes only live in memory until a checkpoint.', walOn ? 'ok' : 'err'); });
    H.controls(root, [H.btn('Write', write, 'primary'), H.btn('Checkpoint', checkpoint), H.btn('Crash', crash), H.btn('Recover', recover, 'primary'), walS]);
    root.appendChild(lg); log(H, lg, 'Try: write a few times, checkpoint, write more, crash, recover. Then disable the WAL and repeat.'); draw();
  };

  /* ---------- MVCC isolation scenarios ---------- */
  X.mvcc = function (root, H) {
    var common = {
      lost: { title: 'Lost update: two requests increment a counter (starts at 10)', setup: 'counter = 10', steps: [['T1', 'BEGIN; SELECT count → 10', 'T1 reads the committed value 10.'], ['T2', 'BEGIN; SELECT count → 10', 'T2 also reads 10 (its snapshot is the same).'], ['T1', 'UPDATE counters SET count = 11', 'T1 writes a new row version (11), visible only to itself, and takes the row lock.'], ['T2', 'UPDATE counters SET count = 11', 'T2 tries to update the same row and blocks on T1’s lock.', 'wait'], ['T1', 'COMMIT', 'Version 11 becomes visible; the lock is released.', 'ok']] },
      skew: { title: 'Write skew: Alice and Bob are both on call; at least one must stay', setup: 'on_call: Alice = true, Bob = true', steps: [['T1', 'BEGIN; SELECT count(*) WHERE on_call → 2', 'Alice’s request checks the rule: 2 doctors on call, so she may leave.'], ['T2', 'BEGIN; SELECT count(*) WHERE on_call → 2', 'Bob’s request checks at the same moment and also sees 2.'], ['T1', "UPDATE doctors SET on_call = false WHERE name = 'Alice'", 'T1 updates Alice’s row.'], ['T2', "UPDATE doctors SET on_call = false WHERE name = 'Bob'", 'T2 updates Bob’s row: a different row, so no lock conflict.'], ['T1', 'COMMIT', 'Alice is off call.', 'ok']] }
    };
    var endings = {
      lost: { rc: [['T2', '(unblocks) UPDATE 1', 'Read Committed re-runs the UPDATE on the newest version, but the value 11 was computed by the application from its stale read.', 'err'], ['T2', 'COMMIT', 'Final value <b>11</b>. Two increments, one lost: a <b>lost update</b>.', 'err']], rr: [['T2', '(unblocks) ERROR: could not serialize access due to concurrent update', 'Under Repeatable Read (snapshot isolation), Postgres sees the row changed after T2’s snapshot and aborts T2.', 'err'], ['T2', 'ROLLBACK; retry → SELECT 11; UPDATE 12; COMMIT', 'The application retries with a fresh snapshot. Final value <b>12</b>: correct.', 'ok']], ser: [['T2', '(unblocks) ERROR: could not serialize access', 'Serializable also aborts T2.', 'err'], ['T2', 'retry → SELECT 11; UPDATE 12; COMMIT', 'Final value <b>12</b>: correct, at the cost of one retry.', 'ok']] },
      skew: { rc: [['T2', 'COMMIT', 'Commits. <b>Nobody is on call</b>: the invariant is broken.', 'err']], rr: [['T2', 'COMMIT', 'Snapshot isolation only stops two writes to the <i>same</i> row. These are different rows, so both commit: <b>write skew</b>. Nobody is on call.', 'err']], ser: [['T2', 'COMMIT → ERROR: could not serialize access due to read/write dependencies', 'Serializable Snapshot Isolation notices each transaction read data the other changed, and aborts one.', 'err'], ['T2', 'retry → SELECT count → 1; refuse request', 'On retry Bob sees only one doctor on call and is told he must stay. Invariant kept.', 'ok']] }
    };
    var fixes = { lost: 'Fixes at any level: <code>UPDATE counters SET count = count + 1</code> (atomic), <code>SELECT … FOR UPDATE</code>, or an optimistic version check.', skew: 'Fixes: SERIALIZABLE with retries, <code>SELECT … FOR UPDATE</code> on all rows the check reads, or a constraint/materialised row that both transactions must update.' };
    var scen = 'lost', lvl = 'rc', idx = 0;
    var vis = H.el('div', { class: 'mv' }); root.appendChild(vis);
    function steps() { return common[scen].steps.concat(endings[scen][lvl]); }
    function draw() {
      var st = steps(), shown = st.slice(0, idx);
      var rows = shown.map(function (s, i) { var cell = '<div class="mv-c ' + (s[3] || '') + (i === idx - 1 ? ' cur' : '') + '"><code>' + s[1] + '</code></div>'; return '<div class="mv-r"><div class="mv-t">' + (i + 1) + '</div>' + (s[0] === 'T1' ? cell + '<div></div>' : '<div></div>' + cell) + '</div>'; }).join('');
      var cur = shown[shown.length - 1];
      vis.innerHTML = '<div class="mv-h"><b>' + common[scen].title + '</b><span>Start: ' + common[scen].setup + '</span></div><div class="mv-r mv-head"><div></div><div>Transaction T1</div><div>Transaction T2</div></div>' + rows +
        '<div class="viz-caption ' + (cur ? 'c-' + (cur[3] === 'err' ? 'err' : cur[3] === 'ok' ? 'ok' : 'n') : '') + '">' + (cur ? '<span class="cap-n">' + idx + '</span><span>' + cur[2] + '</span>' : '<span class="muted">Press Next step to run the two transactions side by side.</span>') + '</div>' +
        (idx === st.length ? '<p class="viz-foot">' + fixes[scen] + '</p>' : '');
    }
    var sS = H.sel([['lost', 'Scenario: lost update'], ['skew', 'Scenario: write skew']], function (v) { scen = v; idx = 0; draw(); });
    var lS = H.sel([['rc', 'Read Committed'], ['rr', 'Repeatable Read (snapshot)'], ['ser', 'Serializable']], function (v) { lvl = v; idx = 0; draw(); });
    H.controls(root, [sS, lS, H.btn('Next step ›', function () { if (idx < steps().length) idx++; draw(); }, 'primary'), H.btn('Run all', function () { idx = 0; (function n() { if (idx < steps().length) { idx++; draw(); setTimeout(n, 700); } })(); }), H.btn('↺ Reset', function () { idx = 0; draw(); })]);
    draw();
  };

  /* ---------- Merkle tree ---------- */
  X.merkle = function (root, H) {
    var A = [], B; for (var i = 0; i < 8; i++) A.push('v' + (i + 1)); B = A.slice();
    var marks = {}, compared = 0, diffLeaves = [];
    var vis = H.el('div'); root.appendChild(vis); var lg = H.el('div', { class: 'viz-log' });
    function h(s) { return ('0000' + (H.hash(s, 17) % 65536).toString(16)).slice(-4); }
    function tree(d) { var lv = [d.map(function (v, i) { return h('k' + i + '=' + v); })]; while (lv[lv.length - 1].length > 1) { var p = lv[lv.length - 1], n = []; for (var i = 0; i < p.length; i += 2) n.push(h(p[i] + p[i + 1])); lv.push(n); } return lv; }
    function svgTree(lv, data, side) {
      var W = 330, s = '<svg viewBox="0 0 ' + W + ' 250" class="mk">';
      for (var L = lv.length - 1; L >= 0; L--) {
        var y = 20 + (lv.length - 1 - L) * 55, n = lv[L].length;
        lv[L].forEach(function (hv, i) {
          var x = (i + 0.5) * W / n, key = L + '-' + i, m = marks[key];
          if (L > 0) { var c1 = (2 * i + 0.5) * W / (n * 2), c2 = (2 * i + 1.5) * W / (n * 2), yc = y + 55; s += '<line x1="' + x + '" y1="' + (y + 11) + '" x2="' + c1 + '" y2="' + (yc - 11) + '" class="mkl"/><line x1="' + x + '" y1="' + (y + 11) + '" x2="' + c2 + '" y2="' + (yc - 11) + '" class="mkl"/>'; }
          s += '<g class="mkn ' + (m || '') + '"><rect x="' + (x - 19) + '" y="' + (y - 11) + '" width="38" height="22" rx="5"/><text x="' + x + '" y="' + (y + 4) + '">' + hv + '</text></g>';
          if (L === 0) s += '<text x="' + x + '" y="' + (y + 30) + '" class="mkk">k' + i + '</text><text x="' + x + '" y="' + (y + 44) + '" class="mkv">' + data[i] + '</text>';
        });
      }
      return s + '</svg>';
    }
    function draw() { var ta = tree(A), tb = tree(B); vis.innerHTML = '<div class="mk2"><div><h5>Replica A</h5>' + svgTree(ta, A, 'a') + '</div><div><h5>Replica B</h5>' + svgTree(tb, B, 'b') + '</div></div><p class="viz-foot">Root A <code>' + ta[3][0] + '</code> vs root B <code>' + tb[3][0] + '</code>. Hash comparisons in last run: <strong>' + compared + '</strong> (comparing every key would need 8).</p>'; }
    function change() { var i = Math.floor(Math.random() * 8); B[i] = 'v' + (Math.floor(Math.random() * 90) + 10); marks = {}; compared = 0; log(H, lg, 'Replica B changed k' + i + ' to ' + B[i] + ' (a missed write).'); draw(); }
    function compare() {
      marks = {}; compared = 0; diffLeaves = []; var ta = tree(A), tb = tree(B), frontier = [[3, 0]], level = 3;
      (function step() {
        var next = [];
        frontier.forEach(function (p) { compared++; var same = ta[p[0]][p[1]] === tb[p[0]][p[1]]; marks[p[0] + '-' + p[1]] = same ? 'same' : 'diff'; if (!same) { if (p[0] === 0) diffLeaves.push(p[1]); else next.push([p[0] - 1, p[1] * 2], [p[0] - 1, p[1] * 2 + 1]); } });
        draw(); log(H, lg, 'Level ' + (3 - level) + ': compared ' + frontier.length + ' hash(es); ' + next.length / 2 + ' differ.');
        level--; frontier = next;
        if (frontier.length) setTimeout(step, 700); else log(H, lg, diffLeaves.length ? 'Found differing key(s): ' + diffLeaves.map(function (i) { return 'k' + i; }).join(', ') + ' after ' + compared + ' comparisons. Only those keys need syncing.' : 'Roots match: replicas are identical (1 comparison).', diffLeaves.length ? 'err' : 'ok');
      })();
    }
    function repair() { if (!diffLeaves.length) return log(H, lg, 'Run Compare first.'); diffLeaves.forEach(function (i) { B[i] = A[i]; }); log(H, lg, 'Copied ' + diffLeaves.length + ' key(s) from A to B. Roots now match.', 'ok'); diffLeaves = []; marks = {}; draw(); }
    H.controls(root, [H.btn('Change a key on B', change), H.btn('Compare trees', compare, 'primary'), H.btn('Repair', repair)]);
    root.appendChild(lg); draw(); log(H, lg, 'Both replicas start identical. Change a key on B, then compare.');
  };

  /* ---------- HyperLogLog ---------- */
  X.hll = function (root, H) {
    var M = 256, P = 8, reg = new Array(M).fill(0), n = 0, ALPHA = 0.7213 / (1 + 1.079 / 256);
    var vis = H.el('div'); root.appendChild(vis);
    function add(k) { for (var i = 0; i < k; i++) { var h = H.hash('user-' + (n++), 3); var j = h >>> (32 - P), w = (h << P) >>> 0; var r = w === 0 ? 32 - P + 1 : Math.clz32(w) + 1; if (r > reg[j]) reg[j] = r; } draw(); }
    function est() { var s = 0, z = 0; reg.forEach(function (r) { s += Math.pow(2, -r); if (!r) z++; }); var e = ALPHA * M * M / s; if (e <= 2.5 * M && z) e = M * Math.log(M / z); return e; }
    function draw() {
      var e = est(), err = n ? (e - n) / n * 100 : 0, mx = Math.max.apply(null, reg.concat([1]));
      vis.innerHTML = '<div class="hll-bars">' + reg.map(function (r, i) { return '<i title="register ' + i + ': ' + r + '" style="height:' + (r / mx * 100) + '%"></i>'; }).join('') + '</div>' +
        '<div class="hll-stats"><div><small>True distinct items</small><b>' + n.toLocaleString() + '</b></div><div><small>HyperLogLog estimate</small><b>' + Math.round(e).toLocaleString() + '</b></div><div><small>Error</small><b class="' + (Math.abs(err) > 25 ? 'noc' : 'okc') + '">' + (n ? (err > 0 ? '+' : '') + err.toFixed(1) + '%' : '—') + '</b></div><div><small>Memory</small><b>' + M + ' registers ≈ 160 bytes</b></div></div>' +
        '<p class="viz-foot">Each bar is one register: the longest run of leading zeros seen among items hashed to it. With 256 registers the typical error is about 6.5%; Redis uses 16,384 registers for ~0.81%. Storing ' + n.toLocaleString() + ' IDs exactly would take ~' + Math.max(1, Math.round(n * 16 / 1024)).toLocaleString() + ' KB.</p>';
    }
    H.controls(root, [H.btn('+100 items', function () { add(100); }, 'primary'), H.btn('+1,000', function () { add(1000); }), H.btn('+100,000', function () { add(100000); }), H.btn('↺ Reset', function () { reg.fill(0); n = 0; draw(); })]);
    draw();
  };

  /* ---------- Count-Min Sketch ---------- */
  X.cms = function (root, H) {
    var D = 3, W = 12, grid, truth, words = ['kafka', 'redis', 'postgres', 'docker', 'nginx', 'react', 'golang', 'rust', 'grpc', 'linux', 'aws', 'kubernetes', 'python', 'java'];
    var weights = words.map(function (_, i) { return 1 / Math.pow(i + 1, 1.1); });
    function reset() { grid = []; for (var d = 0; d < D; d++) grid.push(new Array(W).fill(0)); truth = {}; }
    function col(w, d) { return H.hash(w, d * 131 + 7) % W; }
    function pick() { var s = weights.reduce(function (a, b) { return a + b; }, 0), r = Math.random() * s; for (var i = 0; i < words.length; i++) { r -= weights[i]; if (r <= 0) return words[i]; } return words[0]; }
    function stream(k) { for (var i = 0; i < k; i++) { var w = pick(); truth[w] = (truth[w] || 0) + 1; for (var d = 0; d < D; d++) grid[d][col(w, d)]++; } draw(q.value); }
    function estimate(w) { var m = Infinity; for (var d = 0; d < D; d++) m = Math.min(m, grid[d][col(w, d)]); return m; }
    var vis = H.el('div'); root.appendChild(vis);
    var q = H.sel(words.map(function (w) { return [w, 'Query: ' + w]; }), function (w) { draw(w); });
    function draw(w) {
      var mx = Math.max.apply(null, grid.map(function (r) { return Math.max.apply(null, r); }).concat([1]));
      var html = '<div class="cms">' + grid.map(function (row, d) { return '<div class="cms-r"><span>hash ' + (d + 1) + '</span>' + row.map(function (v, c) { var hl = w && col(w, d) === c; return '<i class="' + (hl ? 'hl' : '') + '" style="background:rgba(122,46,31,' + (0.08 + v / mx * 0.8).toFixed(2) + ')">' + v + '</i>'; }).join('') + '</div>'; }).join('') + '</div>';
      var top = Object.keys(truth).map(function (k) { return [k, truth[k], estimate(k)]; }).sort(function (a, b) { return b[2] - a[2]; }).slice(0, 6);
      var e = w ? estimate(w) : 0, t = w ? (truth[w] || 0) : 0;
      html += '<div class="cms-q">' + (w ? '<b>' + w + '</b>: estimate <b>' + e + '</b> = min(' + grid.map(function (r, d) { return r[col(w, d)]; }).join(', ') + '), true count <b>' + t + '</b>' + (e > t ? ' <span class="noc">(over-counted by ' + (e - t) + ' from collisions)</span>' : ' <span class="okc">(exact)</span>') : '') + '</div>';
      html += '<table class="cms-top"><thead><tr><th>Top items (by sketch)</th><th>Estimate</th><th>True</th></tr></thead><tbody>' + top.map(function (r) { return '<tr><td>' + r[0] + '</td><td>' + r[2] + '</td><td>' + r[1] + '</td></tr>'; }).join('') + '</tbody></table><p class="viz-foot">3 rows × 12 counters = 36 numbers, no matter how many distinct words stream past. Highlighted cells are the query’s counters; the minimum is the estimate.</p>';
      vis.innerHTML = html;
    }
    H.controls(root, [H.btn('Stream 100 words', function () { stream(100); }, 'primary'), H.btn('Stream 1,000', function () { stream(1000); }), q, H.btn('↺ Reset', function () { reset(); draw(q.value); })]);
    reset(); stream(200);
  };

  /* ---------- Erasure coding (XOR parity) ---------- */
  X.erasure = function (root, H) {
    var data = [0x4B, 0xA3, 0x17, 0xE2], failed = [false, false, false, false, false], rebuilt = -1;
    var vis = H.el('div'); root.appendChild(vis); var lg = H.el('div', { class: 'viz-log' });
    function parity() { return data.reduce(function (a, b) { return a ^ b; }, 0); }
    function bin(v) { return ('00000000' + v.toString(2)).slice(-8); }
    function hex(v) { return '0x' + ('0' + v.toString(16).toUpperCase()).slice(-2); }
    function blocks() { return data.concat([parity()]); }
    function draw() {
      var b = blocks();
      vis.innerHTML = '<div class="ec">' + b.map(function (v, i) { return '<button type="button" class="ec-b ' + (i === 4 ? 'par ' : '') + (failed[i] ? 'dead ' : '') + (rebuilt === i ? 'rebuilt' : '') + '" data-i="' + i + '"><small>' + (i === 4 ? 'Parity P' : 'Disk D' + (i + 1)) + '</small><b>' + (failed[i] ? '✕' : hex(v)) + '</b><code>' + (failed[i] ? '????????' : bin(v)) + '</code></button>'; }).join('') + '</div><p class="viz-foot">P = D1 ⊕ D2 ⊕ D3 ⊕ D4. Click a disk to fail it. Overhead: 1 extra block per 4 (25%) instead of 200% for triple replication.</p>';
      [].forEach.call(vis.querySelectorAll('.ec-b'), function (el) { el.addEventListener('click', function () { var i = +el.dataset.i; failed[i] = !failed[i]; rebuilt = -1; log(H, lg, (failed[i] ? 'Disk ' + (i === 4 ? 'P' : 'D' + (i + 1)) + ' failed.' : 'Disk restored.'), failed[i] ? 'err' : 'ok'); draw(); }); });
    }
    function rebuild() {
      var dead = failed.map(function (f, i) { return f ? i : -1; }).filter(function (i) { return i >= 0; });
      if (!dead.length) return log(H, lg, 'All disks healthy. Fail one first.');
      if (dead.length > 1) return log(H, lg, dead.length + ' disks failed. One XOR parity block can only rebuild one; you need Reed–Solomon with ' + dead.length + ' parity blocks (e.g. 4+2) for this.', 'err');
      var i = dead[0], b = blocks(), others = b.map(function (v, j) { return j; }).filter(function (j) { return j !== i; });
      var v = others.reduce(function (a, j) { return a ^ b[j]; }, 0);
      log(H, lg, 'Rebuild ' + (i === 4 ? 'P' : 'D' + (i + 1)) + ' = ' + others.map(function (j) { return (j === 4 ? 'P' : 'D' + (j + 1)) + '(' + bin(b[j]) + ')'; }).join(' ⊕ ') + ' = <b>' + bin(v) + '</b> (' + hex(v) + ')', 'ok');
      failed[i] = false; rebuilt = i; draw();
    }
    H.controls(root, [H.btn('Rebuild failed disk', rebuild, 'primary'), H.btn('Write new data', function () { data = data.map(function () { return Math.floor(Math.random() * 256); }); failed.fill(false); rebuilt = -1; log(H, lg, 'New data written; parity recomputed.'); draw(); })]);
    root.appendChild(lg); draw();
  };

  /* ---------- Raft log replication ---------- */
  X.raftlog = function (root, H) {
    var N = 5, nodes = [], commit = 0, cmd = 0, TERM = 3;
    for (var i = 0; i < N; i++) nodes.push({ log: [], alive: true, match: 0 });
    var vis = H.el('div'); root.appendChild(vis); var lg = H.el('div', { class: 'viz-log' });
    var leader = nodes[0];
    function updateCommit() {
      var L = leader.log.length;
      for (var idx = L; idx > commit; idx--) { var c = 1; for (var j = 1; j < N; j++) if (nodes[j].alive && nodes[j].match >= idx) c++; if (c >= 3) { log(H, lg, 'Entry ' + idx + (idx - commit > 1 ? ' (and earlier)' : '') + ' stored on ' + c + ' of 5 nodes → <b>committed</b> and applied.', 'ok'); commit = idx; break; } }
    }
    function replicate(j) {
      var f = nodes[j]; if (!f.alive) return;
      setTimeout(function () {
        if (!f.alive || !alive(root)) return;
        if (f.log.length < leader.log.length) { var missing = leader.log.length - f.log.length; f.log = leader.log.slice(); f.match = f.log.length; if (missing > 1) log(H, lg, 'Follower ' + (j + 1) + ' caught up ' + missing + ' entries.'); }
        f.match = f.log.length; updateCommit(); draw();
      }, 300 + Math.random() * 600);
    }
    function append() {
      cmd++; leader.log.push({ t: TERM, c: 'x=' + cmd }); log(H, lg, 'Client → leader: <b>x=' + cmd + '</b>. Leader appends entry ' + leader.log.length + ' and sends AppendEntries.');
      for (var j = 1; j < N; j++) replicate(j); draw();
    }
    setInterval(function () { if (!alive(root)) return; for (var j = 1; j < N; j++) if (nodes[j].alive && nodes[j].log.length < leader.log.length) replicate(j); }, 1500);
    function draw() {
      var maxL = Math.max(8, leader.log.length);
      vis.innerHTML = '<div class="rl2">' + nodes.map(function (n, j) {
        var cells = ''; for (var k = 0; k < maxL; k++) { var e = n.log[k]; cells += '<span class="' + (e ? (k < commit ? 'c' : 'u') : 'e') + '">' + (e ? e.c : '') + '</span>'; }
        return '<div class="rl2-r ' + (n.alive ? '' : 'dead') + '" data-j="' + j + '"><div class="rl2-n">' + (j === 0 ? '★ Leader' : 'Follower ' + (j + 1)) + '<small>' + (n.alive ? (j === 0 ? 'term ' + TERM : 'has ' + n.log.length + ' entries') : 'crashed') + '</small></div><div class="rl2-log">' + cells + '</div></div>';
      }).join('') + '</div><p class="viz-foot">Commit index: <strong>' + commit + '</strong>. Green = committed (on a majority), yellow = appended but not yet safe. Click a follower to crash or restart it. With 3 nodes down, new entries never commit.</p>';
      [].forEach.call(vis.querySelectorAll('.rl2-r'), function (r) { r.addEventListener('click', function () { var j = +r.dataset.j; if (!j) { log(H, lg, 'This demo keeps the leader alive; see the election simulation above for leader failure.'); return; } var n = nodes[j]; n.alive = !n.alive; log(H, lg, 'Follower ' + (j + 1) + (n.alive ? ' restarted; the leader will catch it up.' : ' crashed.'), n.alive ? 'ok' : 'err'); if (n.alive) replicate(j); draw(); }); });
    }
    H.controls(root, [H.btn('Client write', append, 'primary'), H.btn('Write 3', function () { append(); setTimeout(append, 250); setTimeout(append, 500); })]);
    root.appendChild(lg); draw(); log(H, lg, 'Send writes, then crash followers 2, 3 and 4 and write again.');
  };

  /* ---------- Vector clocks ---------- */
  X.vclock = function (root, H) {
    var R = ['A', 'B', 'C'], st, lww = false, clock = 0;
    function reset() { st = R.map(function () { return { vals: [{ v: 'start', vc: [0, 0, 0], ts: 0 }] }; }); }
    var vis = H.el('div'); root.appendChild(vis); var lg = H.el('div', { class: 'viz-log' });
    function cmp(a, b) { var le = true, ge = true; for (var i = 0; i < 3; i++) { if (a[i] > b[i]) le = false; if (a[i] < b[i]) ge = false; } return le && ge ? 'eq' : le ? 'lt' : ge ? 'gt' : 'cc'; }
    function vcs(v) { return '[' + v.join(',') + ']'; }
    function update(i) {
      var cur = st[i].vals, vc = [0, 0, 0]; cur.forEach(function (x) { for (var k = 0; k < 3; k++) vc[k] = Math.max(vc[k], x.vc[k]); }); vc[i]++;
      var v = R[i].toLowerCase() + vc[i]; clock += 1 + Math.random() * 2;
      st[i].vals = [{ v: v, vc: vc, ts: (i === 1 ? clock - 2.5 : clock) }];
      log(H, lg, 'Write on ' + R[i] + ': value <b>' + v + '</b>, clock ' + vcs(vc) + (cur.length > 1 ? ' (resolved ' + cur.length + ' siblings)' : '')); draw();
    }
    function sync(a, b) {
      var incoming = st[a].vals, mine = st[b].vals, out = mine.slice(), msgs = [];
      incoming.forEach(function (x) {
        var keep = true;
        out = out.filter(function (y) { var c = cmp(x.vc, y.vc); if (c === 'gt') { msgs.push(vcs(x.vc) + ' > ' + vcs(y.vc) + ': ' + x.v + ' replaces ' + y.v); return false; } if (c === 'lt' || c === 'eq') { keep = false; if (c === 'lt') msgs.push(vcs(x.vc) + ' < ' + vcs(y.vc) + ': ' + x.v + ' is older, ignored'); } return true; });
        if (keep) out.push(x);
      });
      if (out.length > 1 && lww) { out.sort(function (p, q) { return q.ts - p.ts; }); var lost = out.slice(1).map(function (x) { return x.v; }); msgs.push('Concurrent! Last-write-wins keeps <b>' + out[0].v + '</b> (latest timestamp) and silently discards <b class="noc">' + lost.join(', ') + '</b>'); out = [out[0]]; }
      else if (out.filter(function (x) { return true; }).length > 1) msgs.push('<b>Concurrent</b> versions (neither clock dominates): keeping both as siblings for the app to merge');
      st[b].vals = out;
      log(H, lg, 'Sync ' + R[a] + ' → ' + R[b] + ': ' + (msgs.join('; ') || 'nothing new'), msgs.join('').indexOf('Concurrent') !== -1 || msgs.join('').indexOf('discards') !== -1 ? 'err' : 'ok'); draw();
    }
    function draw() {
      vis.innerHTML = '<div class="vc">' + st.map(function (r, i) { return '<div class="vc-n"><h5>Replica ' + R[i] + '</h5>' + r.vals.map(function (x) { return '<div class="vc-v ' + (r.vals.length > 1 ? 'sib' : '') + '"><b>' + x.v + '</b><code>' + vcs(x.vc) + '</code></div>'; }).join('') + (r.vals.length > 1 ? '<small class="noc">' + r.vals.length + ' siblings</small>' : '') + '</div>'; }).join('') + '</div><p class="viz-foot">Clock entries are [A, B, C]. Replica B’s wall clock runs 2.5 units slow, so under last-write-wins its writes tend to lose even when they are newer.</p>';
    }
    var row = H.el('div', { class: 'viz-controls' });
    R.forEach(function (r, i) { row.appendChild(H.btn('Write on ' + r, function () { update(i); }, 'primary')); });
    root.appendChild(row);
    H.controls(root, [H.btn('Sync A→B', function () { sync(0, 1); }), H.btn('Sync B→A', function () { sync(1, 0); }), H.btn('Sync B→C', function () { sync(1, 2); }), H.btn('Sync C→A', function () { sync(2, 0); }), H.sel([['vc', 'Resolve: keep siblings (vector clocks)'], ['lww', 'Resolve: last-write-wins']], function (v) { lww = v === 'lww'; }), H.btn('↺ Reset', function () { reset(); lg.innerHTML = ''; draw(); })]);
    root.appendChild(lg); reset(); draw(); log(H, lg, 'Try: write on A, sync A→B (B learns it). Then write on A and on B separately and sync: they are concurrent.');
  };

  /* ---------- CRDT G-Counter vs naive ---------- */
  X.crdt = function (root, H) {
    var R = ['A', 'B', 'C'], g, naive, total, part;
    function reset() { g = R.map(function () { return [0, 0, 0]; }); naive = [0, 0, 0]; total = 0; part = true; }
    var vis = H.el('div'); root.appendChild(vis); var lg = H.el('div', { class: 'viz-log' });
    function inc(i, k) { for (var n = 0; n < k; n++) { g[i][i]++; naive[i]++; total++; } draw(); }
    function merge() {
      var m = [0, 0, 0]; g.forEach(function (v) { for (var k = 0; k < 3; k++) m[k] = Math.max(m[k], v[k]); }); g = g.map(function () { return m.slice(); });
      var nm = Math.max.apply(null, naive); naive = naive.map(function () { return nm; });
      var cv = m.reduce(function (a, b) { return a + b; }, 0);
      log(H, lg, 'Merged all replicas. G-Counter = ' + cv + ' (true total ' + total + ') ' + (cv === total ? '<span class="okc">✓ converged correctly</span>' : '') + '. Naive counter = ' + nm + (nm !== total ? ' <span class="noc">✕ lost ' + (total - nm) + ' increments</span>' : ''), cv === total && nm === total ? 'ok' : 'err');
      draw();
    }
    function draw() {
      vis.innerHTML = '<div class="crdt">' + R.map(function (r, i) { var sum = g[i].reduce(function (a, b) { return a + b; }, 0); return '<div class="cr-n"><h5>Replica ' + r + '</h5><div class="cr-row"><span>G-Counter</span><code>{A:' + g[i][0] + ', B:' + g[i][1] + ', C:' + g[i][2] + '}</code><b>= ' + sum + '</b></div><div class="cr-row"><span>Naive int</span><code>' + naive[i] + '</code><b>= ' + naive[i] + '</b></div></div>'; }).join('') + '</div><p class="viz-foot">True number of likes: <strong>' + total + '</strong>. Each replica only increments its own slot; merging takes the max per slot, so merges can happen in any order, any number of times.</p>';
    }
    var row = H.el('div', { class: 'viz-controls' });
    R.forEach(function (r, i) { row.appendChild(H.btn('+1 on ' + r, function () { inc(i, 1); }, 'primary')); row.appendChild(H.btn('+5 on ' + r, function () { inc(i, 5); })); });
    root.appendChild(row);
    H.controls(root, [H.btn('Merge replicas', merge), H.btn('↺ Reset', function () { reset(); lg.innerHTML = ''; draw(); })]);
    root.appendChild(lg); reset(); draw(); log(H, lg, 'The replicas are partitioned. Like a post on several replicas, then merge.');
  };

  /* ---------- Gossip ---------- */
  X.gossip = function (root, H) {
    var Nn = 64, fan = 2, loss = 0, inf, round, hist, timer = null;
    var vis = H.el('div'); root.appendChild(vis);
    var fr = H.el('input', { type: 'range', min: 1, max: 4, value: 2, class: 'vrange' }), lr = H.el('input', { type: 'range', min: 0, max: 60, step: 10, value: 0, class: 'vrange' });
    var row = H.el('div', { class: 'viz-row' }); row.appendChild(H.el('span', {}, 'Fan-out:')); row.appendChild(fr); var ft = H.el('strong'); row.appendChild(ft); row.appendChild(H.el('span', {}, '  Message loss:')); row.appendChild(lr); var lt = H.el('strong'); row.appendChild(lt);
    root.insertBefore(row, vis);
    fr.addEventListener('input', function () { fan = +fr.value; reset(); }); lr.addEventListener('input', function () { loss = +lr.value / 100; reset(); });
    function reset() { clearInterval(timer); timer = null; inf = new Array(Nn).fill(-1); inf[0] = 0; round = 0; hist = [1]; draw(); }
    function step() {
      round++; var newly = [];
      inf.forEach(function (r, i) { if (r >= 0 && r < round) for (var f = 0; f < fan; f++) { var j = Math.floor(Math.random() * Nn); if (Math.random() >= loss && inf[j] < 0 && newly.indexOf(j) === -1) newly.push(j); } });
      newly.forEach(function (j) { inf[j] = round; });
      hist.push(inf.filter(function (r) { return r >= 0; }).length); draw();
      if (hist[hist.length - 1] === Nn || round >= 25) { clearInterval(timer); timer = null; }
    }
    function draw() {
      ft.textContent = fan; lt.textContent = Math.round(loss * 100) + '%';
      var cnt = hist[hist.length - 1];
      var grid = '<div class="gs-grid">' + inf.map(function (r, i) { return '<i class="' + (r < 0 ? '' : r === round && round > 0 ? 'new' : 'on') + '" title="node ' + i + (r >= 0 ? ', informed in round ' + r : '') + '"></i>'; }).join('') + '</div>';
      var W = 300, Hh = 150, pts = hist.map(function (v, i) { return (20 + i * (W - 30) / 25) + ',' + (Hh - 15 - v / Nn * (Hh - 30)); }).join(' ');
      var ref = Math.ceil(Math.log(Nn) / Math.log(fan + 1)), rx = 20 + ref * (W - 30) / 25;
      var chart = '<svg viewBox="0 0 ' + W + ' ' + Hh + '" class="gs-ch"><line x1="20" y1="' + (Hh - 15) + '" x2="' + (W - 10) + '" y2="' + (Hh - 15) + '" class="axis"/><line x1="' + rx + '" y1="10" x2="' + rx + '" y2="' + (Hh - 15) + '" class="ref"/><text x="' + (rx + 3) + '" y="20" class="reft">≈log(n)</text><polyline points="' + pts + '" class="gl2"/><text x="20" y="' + (Hh - 2) + '" class="axt">round 0</text><text x="' + (W - 10) + '" y="' + (Hh - 2) + '" class="axt" text-anchor="end">25</text></svg>';
      vis.innerHTML = '<div class="gs">' + grid + '<div>' + chart + '<p class="viz-foot">Round <strong>' + round + '</strong>: <strong>' + cnt + ' / ' + Nn + '</strong> nodes informed. ' + (cnt === Nn ? 'Everyone knows after ' + round + ' rounds.' : '') + '</p></div></div>';
    }
    H.controls(root, [H.btn('▶ Spread rumor', function () { reset(); timer = setInterval(function () { if (!alive(root)) return clearInterval(timer); step(); }, 650); }, 'primary'), H.btn('One round', function () { step(); }), H.btn('↺ Reset', reset)]);
    reset();
  };

  /* ---------- Cache stampede ---------- */
  X.stampede = function (root, H) {
    var mode = 'naive', reqs = [], T = 1600, t = 0, timer = null;
    var vis = H.el('div'); root.appendChild(vis);
    function plan() {
      var n = 50; reqs = [];
      var dbConc = mode === 'naive' ? n : 1, dbLat = Math.round(200 * (1 + (dbConc - 1) / 8));
      for (var i = 0; i < n; i++) {
        var s = Math.round(i * 2);
        if (mode === 'naive') reqs.push({ s: s, e: s + dbLat, kind: 'db' });
        else if (mode === 'sf') reqs.push(i === 0 ? { s: 0, e: 200, kind: 'db' } : { s: s, e: 200 + 2, kind: 'wait' });
        else reqs.push({ s: s, e: s + 2, kind: 'stale' });
      }
      if (mode === 'swr') reqs.refresh = { s: 0, e: 200 };
    }
    function stats() {
      var dbq = mode === 'naive' ? 50 : 1, lat = reqs.map(function (r) { return r.e - r.s; }), mx = Math.max.apply(null, lat), avg = lat.reduce(function (a, b) { return a + b; }, 0) / lat.length;
      return { dbq: dbq, mx: mx, avg: Math.round(avg) };
    }
    function draw() {
      var dbNow = reqs.filter(function (r) { return r.kind === 'db' && t >= r.s && t < r.e; }).length + (reqs.refresh && t < reqs.refresh.e ? 1 : 0);
      var dots = reqs.map(function (r) { var c = t < r.s ? 'idle' : t < r.e ? r.kind : 'done' + (r.kind === 'stale' ? ' stale' : ''); return '<i class="' + c + '"></i>'; }).join('');
      var s = stats();
      vis.innerHTML = '<div class="st"><div class="st-dots">' + dots + '</div><div class="st-db"><small>Database queries in flight</small><div class="lat-bar"><i style="width:' + (dbNow / 50 * 100) + '%"></i></div><b>' + dbNow + '</b></div></div>' +
        '<div class="st-leg"><span><i class="db"></i>querying database</span><span><i class="wait"></i>waiting for the one rebuild</span><span><i class="done"></i>served</span><span><i class="done stale"></i>served stale value</span></div>' +
        '<p class="viz-foot">t = ' + Math.min(t, T) + ' ms. Result: <strong>' + s.dbq + '</strong> database quer' + (s.dbq > 1 ? 'ies' : 'y') + ', average latency <strong>' + s.avg + ' ms</strong>, worst <strong>' + s.mx + ' ms</strong>. ' + (mode === 'naive' ? 'All 50 misses hit the database at once; it slows down under the load, so every request waits.' : mode === 'sf' ? 'One request rebuilds the value; the other 49 wait for it instead of hammering the database.' : 'Everyone gets the old value instantly while one background refresh runs.') + '</p>';
    }
    function run() { clearInterval(timer); plan(); t = 0; draw(); timer = setInterval(function () { if (!alive(root)) return clearInterval(timer); t += 40; draw(); if (t >= Math.max.apply(null, reqs.map(function (r) { return r.e; })) + 80) clearInterval(timer); }, 40); }
    H.controls(root, [H.sel([['naive', 'No protection'], ['sf', 'Single-flight (request coalescing)'], ['swr', 'Stale-while-revalidate']], function (m) { mode = m; run(); }), H.btn('▶ Expire hot key + 50 requests', run, 'primary')]);
    plan(); t = 0; draw();
  };

  /* ---------- Tail latency & hedging ---------- */
  X.tail = function (root, H) {
    var N = 10, p = 1, hedge = false;
    var vis = H.el('div');
    var nr = H.el('input', { type: 'range', min: 1, max: 100, value: 10, class: 'vrange' }), pr = H.el('input', { type: 'range', min: 0.2, max: 5, step: 0.2, value: 1, class: 'vrange' });
    var row = H.el('div', { class: 'viz-row' }); row.appendChild(H.el('span', {}, 'Fan-out N:')); row.appendChild(nr); var nt = H.el('strong'); row.appendChild(nt); row.appendChild(H.el('span', {}, '  Backend slow %:')); row.appendChild(pr); var pt = H.el('strong'); row.appendChild(pt);
    root.appendChild(row); root.appendChild(vis);
    nr.addEventListener('input', function () { N = +nr.value; draw(); }); pr.addEventListener('input', function () { p = +pr.value; draw(); });
    function sample(r) { return r() < p / 100 ? 800 + r() * 400 : 8 + r() * 12 + (r() < 0.2 ? r() * 20 : 0); }
    function draw() {
      nt.textContent = N; pt.textContent = p + '%';
      var r = H.rng(5), lats = [], extra = 0, REQ = 2000;
      for (var q = 0; q < REQ; q++) { var mx = 0; for (var i = 0; i < N; i++) { var l = sample(r); if (hedge && l > 40) { extra++; l = Math.min(l, 40 + sample(r)); } if (l > mx) mx = l; } lats.push(mx); }
      lats.sort(function (a, b) { return a - b; });
      var pc = function (x) { return lats[Math.min(lats.length - 1, Math.floor(x / 100 * lats.length))]; };
      var rows = [['p50', pc(50)], ['p90', pc(90)], ['p99', pc(99)], ['p99.9', pc(99.9)]], mxv = 1300;
      var theo = (1 - Math.pow(1 - p / 100, N)) * 100, slow = lats.filter(function (x) { return x > 300; }).length / REQ * 100;
      var bins = new Array(26).fill(0); lats.forEach(function (x) { bins[Math.min(25, Math.floor(x / 50))]++; }); var bm = Math.max.apply(null, bins);
      var hist = '<svg viewBox="0 0 560 120" class="tl-h">' + bins.map(function (b, i) { var h = b ? Math.max(2, Math.log(b + 1) / Math.log(bm + 1) * 95) : 0; return '<rect x="' + (10 + i * 21) + '" y="' + (100 - h) + '" width="18" height="' + h + '" class="' + (i >= 6 ? 'over' : 'okb') + '"/>'; }).join('') + '<line x1="10" y1="100" x2="556" y2="100" class="axis"/><text x="10" y="115" class="axt">0 ms</text><text x="556" y="115" class="axt" text-anchor="end">1.3 s</text><text x="280" y="115" class="axt" text-anchor="middle">latency (log-scaled counts)</text></svg>';
      vis.innerHTML = '<div class="tl">' + rows.map(function (x) { return '<div class="tl-r"><span>' + x[0] + '</span><span class="lat-bar"><i class="' + (x[1] > 300 ? '' : 'good') + '" style="width:' + Math.min(100, x[1] / mxv * 100) + '%"></i></span><b>' + Math.round(x[1]) + ' ms</b></div>'; }).join('') + '</div>' + hist +
        '<p class="viz-foot">2,000 simulated user requests, each waiting for all ' + N + ' backend calls. Slow requests: <strong>' + slow.toFixed(1) + '%</strong> ' + (hedge ? '' : '(theory: 1 − (1 − ' + (p / 100) + ')^' + N + ' = ' + theo.toFixed(1) + '%)') + '. ' + (hedge ? 'Hedging sent backup calls after 40 ms for <strong>' + (extra / (REQ * N) * 100).toFixed(1) + '%</strong> of calls, almost eliminating the tail.' : 'Turn on hedging to send a backup call when one is slower than 40 ms.') + '</p>';
    }
    H.controls(root, [H.sel([['off', 'No hedging'], ['on', 'Hedged requests (backup after 40 ms)']], function (v) { hedge = v === 'on'; draw(); })]);
    draw();
  };

  /* ---------- Queueing (M/M/c) ---------- */
  X.queue = function (root, H) {
    var MU = 10, lam = 7, C = 1, q = [], servers, done = [], t = 0, timer, busyTime = 0;
    var vis = H.el('div');
    var lr = H.el('input', { type: 'range', min: 1, max: 29, value: 7, class: 'vrange' });
    var row = H.el('div', { class: 'viz-row' }); row.appendChild(H.el('span', {}, 'Arrivals λ (req/s):')); row.appendChild(lr); var ltx = H.el('strong'); row.appendChild(ltx);
    root.appendChild(row); root.appendChild(vis);
    function exp(rate) { return -Math.log(1 - Math.random()) / rate; }
    var nextArr = 0;
    function reset() { q = []; servers = []; for (var i = 0; i < C; i++) servers.push(null); done = []; t = 0; busyTime = 0; nextArr = exp(lam); draw(); }
    lr.addEventListener('input', function () { lam = +lr.value; reset(); });
    function tick(dt) {
      var end = t + dt;
      while (true) {
        var nextDep = Infinity, si = -1; servers.forEach(function (s, i) { if (s && s.end < nextDep) { nextDep = s.end; si = i; } });
        var ev = Math.min(nextArr, nextDep); if (ev > end) break;
        servers.forEach(function (s) { if (s) busyTime += Math.min(s.end, ev) - Math.max(t, s.start); });
        t = ev;
        if (ev === nextArr) { q.push({ arr: t }); nextArr = t + exp(lam); }
        else { done.push(t - servers[si].arr); if (done.length > 400) done.shift(); servers[si] = null; }
        servers.forEach(function (s, i) { if (!s && q.length) { var c = q.shift(); servers[i] = { arr: c.arr, start: t, end: t + exp(MU) }; } });
      }
      servers.forEach(function (s) { if (s) busyTime += end - Math.max(t, s.start); });
      servers.forEach(function (s) { if (s) s.start = end; });
      t = end;
    }
    function draw() {
      var rho = lam / (C * MU), avgW = done.length ? done.reduce(function (a, b) { return a + b; }, 0) / done.length : 0;
      ltx.textContent = lam + ' → utilization ' + Math.round(rho * 100) + '%' + (rho >= 1 ? ' (overloaded!)' : '');
      var theory = C === 1 && lam < MU ? 1 / (MU - lam) : null;
      var curve = '', W = 300, Hh = 140;
      for (var k = 1; k < 99; k++) { var r = k / 100, w = 1 / (MU * (1 - r)); curve += (20 + r * (W - 30)) + ',' + Math.max(8, Hh - 15 - Math.min(w / 2, 1) * (Hh - 25)) + ' '; }
      var mx = 20 + Math.min(rho, 0.99) * (W - 30), wv = 1 / (MU * (1 - Math.min(rho, 0.99))), my = Math.max(8, Hh - 15 - Math.min(wv / 2, 1) * (Hh - 25));
      vis.innerHTML = '<div class="qs"><div><div class="qs-line"><span class="qs-q">' + q.slice(0, 40).map(function () { return '<i></i>'; }).join('') + (q.length > 40 ? '<em>+' + (q.length - 40) + '</em>' : '') + '</span><span class="qs-arrow">→</span><span class="qs-s">' + servers.map(function (s) { return '<b class="' + (s ? 'busy' : '') + '">server</b>'; }).join('') + '</span></div>' +
        '<div class="hll-stats"><div><small>In queue</small><b>' + q.length + '</b></div><div><small>Avg time in system (measured)</small><b>' + Math.round(avgW * 1000) + ' ms</b></div><div><small>M/M/1 theory W = 1/(μ−λ)</small><b>' + (theory ? Math.round(theory * 1000) + ' ms' : C > 1 ? 'n/a (c>1)' : '∞') + '</b></div><div><small>Little’s law L = λW</small><b>' + (lam * avgW).toFixed(1) + '</b></div></div></div>' +
        '<svg viewBox="0 0 ' + W + ' ' + Hh + '" class="gs-ch"><line x1="20" y1="' + (Hh - 15) + '" x2="' + (W - 10) + '" y2="' + (Hh - 15) + '" class="axis"/><polyline points="' + curve + '" class="gl2"/><circle cx="' + mx + '" cy="' + my + '" r="6" class="qdot"/><text x="20" y="' + (Hh - 2) + '" class="axt">0%</text><text x="' + (W - 10) + '" y="' + (Hh - 2) + '" class="axt" text-anchor="end">100% utilization</text><text x="24" y="14" class="axt">waiting time</text></svg></div>' +
        '<p class="viz-foot">Service rate μ = 10 req/s per server (100 ms average), random (exponential) arrivals and service times; the simulation runs at 1× real time. Push λ towards 10 with one server and watch the queue explode; then add servers.</p>';
    }
    H.controls(root, [H.sel([['1', '1 server'], ['2', '2 servers'], ['3', '3 servers']], function (v) { C = +v; reset(); })]);
    reset(); H.onVisible(root, function () { timer = setInterval(function () { if (!alive(root)) return clearInterval(timer); tick(0.1); draw(); }, 100); });
  };

  /* ---------- Adaptive concurrency (AIMD) ---------- */
  X.aimd = function (root, H) {
    var mode = 'adaptive', cap = 40, demand = 70, limit = 10, hist = [], timer, BASE = 50;
    var vis = H.el('div'); root.appendChild(vis);
    function lat(inflight) { return inflight <= cap ? BASE * (1 + 0.15 * inflight / cap) : BASE * Math.pow(inflight / cap, 2.5); }
    function step() {
      var L = mode === 'fixed' ? 100 : limit, inflight = Math.min(demand, L), l = lat(inflight);
      if (mode === 'adaptive') { if (l < BASE * 1.3) limit = Math.min(150, limit + 2); else limit = Math.max(4, Math.floor(limit * 0.75)); }
      hist.push({ L: L, cap: cap, l: l, rej: Math.max(0, demand - L) }); if (hist.length > 90) hist.shift(); draw();
    }
    function draw() {
      var W = 600, Hh = 190, xs = function (i) { return 30 + i * (W - 40) / 89; }, ys = function (v) { return Hh - 20 - v / 150 * (Hh - 35); }, yl = function (v) { return Hh - 20 - Math.min(v, 600) / 600 * (Hh - 35); };
      var pl = hist.map(function (h, i) { return xs(i) + ',' + ys(h.L); }).join(' '), pc = hist.map(function (h, i) { return xs(i) + ',' + ys(h.cap); }).join(' '), pt = hist.map(function (h, i) { return xs(i) + ',' + yl(h.l); }).join(' ');
      var last = hist[hist.length - 1] || { L: 0, l: 0, rej: 0 };
      vis.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + Hh + '" class="aimd"><line x1="30" y1="' + (Hh - 20) + '" x2="' + (W - 10) + '" y2="' + (Hh - 20) + '" class="axis"/><polyline points="' + pc + '" class="cap"/><polyline points="' + pt + '" class="latl"/><polyline points="' + pl + '" class="lim"/></svg>' +
        '<div class="st-leg"><span><i class="lg-lim"></i>concurrency limit</span><span><i class="lg-cap"></i>real server capacity</span><span><i class="lg-lat"></i>latency (scaled)</span></div>' +
        '<div class="hll-stats"><div><small>Limit</small><b>' + Math.round(last.L) + '</b></div><div><small>Server capacity</small><b>' + cap + '</b></div><div><small>Latency</small><b class="' + (last.l > 150 ? 'noc' : 'okc') + '">' + Math.round(last.l) + ' ms</b></div><div><small>Rejected fast (429)</small><b>' + last.rej + '/' + demand + '</b></div></div>';
    }
    H.controls(root, [H.sel([['adaptive', 'Adaptive limit (AIMD)'], ['fixed', 'Fixed limit (100)']], function (m) { mode = m; limit = 10; hist = []; }), H.btn('Degrade server (capacity 40 → 15)', function () { cap = 15; }, 'primary'), H.btn('Restore capacity', function () { cap = 40; }), H.btn('Traffic spike', function () { demand = demand === 70 ? 140 : 70; })]);
    root.appendChild(H.el('p', { class: 'viz-foot' }, 'Demand is 70 concurrent requests. The adaptive limit climbs by 2 per tick while latency stays near 50 ms and drops by 25% when it rises: the classic sawtooth. A fixed limit of 100 lets latency explode when the server degrades.'));
    H.onVisible(root, function () { timer = setInterval(function () { if (!alive(root)) return clearInterval(timer); step(); }, 250); });
    draw();
  };

  /* ---------- Stream windows & watermarks ---------- */
  X.windows = function (root, H) {
    var lateness = 3, events, pt = 0, timer = null, WIN = 10, END = 60;
    function gen() { var r = H.rng(9); events = []; for (var i = 0; i < 42; i++) { var et = r() * END, d = r() < 0.18 ? 5 + r() * 10 : r() * 2.5; events.push({ et: et, at: et + d, state: 'pending' }); } events.sort(function (a, b) { return a.at - b.at; }); }
    var vis = H.el('div');
    var lr = H.el('input', { type: 'range', min: 0, max: 12, value: 3, class: 'vrange' });
    var row = H.el('div', { class: 'viz-row' }); row.appendChild(H.el('span', {}, 'Allowed lateness:')); row.appendChild(lr); var lt = H.el('strong'); row.appendChild(lt);
    root.appendChild(row); root.appendChild(vis);
    lr.addEventListener('input', function () { lateness = +lr.value; reset(); });
    function reset() { clearInterval(timer); timer = null; gen(); pt = 0; draw(); }
    function draw() {
      lt.textContent = lateness + ' s';
      var maxSeen = -Infinity; events.forEach(function (e) { if (e.at <= pt) maxSeen = Math.max(maxSeen, e.et); });
      var wm = maxSeen - lateness;
      var wins = []; for (var w = 0; w < END; w += WIN) wins.push({ s: w, e: w + WIN, closed: wm >= w + WIN, count: 0, late: 0 });
      var closedAt = {};
      events.forEach(function (e) { if (e.at > pt) return; var wi = Math.floor(e.et / WIN); var wmAtArrival = -Infinity; events.forEach(function (o) { if (o.at < e.at) wmAtArrival = Math.max(wmAtArrival, o.et); }); wmAtArrival -= lateness; e.state = wmAtArrival >= (wi + 1) * WIN ? 'late' : 'ok'; if (e.state === 'ok') wins[wi].count++; else wins[wi].late++; });
      var W = 620, x = function (t) { return 20 + t / END * (W - 40); }, s = '<svg viewBox="0 0 ' + W + ' 200" class="sw">';
      wins.forEach(function (w, i) { s += '<rect x="' + x(w.s) + '" y="20" width="' + (x(w.e) - x(w.s) - 2) + '" height="120" class="' + (w.closed ? 'wc' : 'wo') + '"/><text x="' + ((x(w.s) + x(w.e)) / 2) + '" y="155" class="wt">' + (w.closed ? '✓ ' + w.count : 'open · ' + w.count) + '</text><text x="' + ((x(w.s) + x(w.e)) / 2) + '" y="170" class="wl">' + (w.late ? w.late + ' late' : '') + '</text>'; });
      var stack = {};
      events.forEach(function (e) { if (e.at > pt) return; var b = Math.floor(e.et); stack[b] = (stack[b] || 0) + 1; s += '<circle cx="' + x(e.et) + '" cy="' + (130 - stack[b] * 11) + '" r="4.5" class="ev ' + e.state + '"/>'; });
      if (isFinite(wm) && wm > 0) s += '<line x1="' + x(Math.min(wm, END)) + '" y1="10" x2="' + x(Math.min(wm, END)) + '" y2="145" class="wm"/><text x="' + x(Math.min(wm, END)) + '" y="10" class="wmt">watermark ' + wm.toFixed(1) + ' s</text>';
      s += '<text x="20" y="192" class="axt">event time 0 s</text><text x="' + (W - 20) + '" y="192" class="axt" text-anchor="end">60 s</text></svg>';
      var arrived = events.filter(function (e) { return e.at <= pt; }), lateN = arrived.filter(function (e) { return e.state === 'late'; }).length;
      vis.innerHTML = s + '<p class="viz-foot">Processing time: <strong>' + pt.toFixed(1) + ' s</strong>. Events arrive up to 15 s late. A window closes (✓) once the watermark passes its end; events for a closed window are <span class="noc">late (red)</span>: ' + lateN + ' of ' + arrived.length + ' so far. More allowed lateness = fewer dropped events but results arrive later.</p>';
    }
    H.controls(root, [H.btn('▶ Play stream', function () { reset(); timer = setInterval(function () { if (!alive(root)) return clearInterval(timer); pt += 0.5; draw(); if (pt > 80) { clearInterval(timer); timer = null; } }, 90); }, 'primary'), H.btn('↺ Reset', reset)]);
    gen(); pt = 80; draw();
  };
})();
