/* Fourth batch of simulations: Redis playground, crypto basics, SQL joins, Git graph. */
(function () {
  'use strict';
  var X = window.SD_EXTRA = window.SD_EXTRA || {};
  function cap(H, n, t) { return '<div class="viz-caption"><span class="cap-n">' + n + '</span><span>' + t + '</span></div>'; }

  /* ---------- Redis playground ---------- */
  X.redis = function (root, H) {
    var db = {}, exp = {}, clock = 0;
    function now() { return clock; }
    function alive(k) { if (exp[k] != null && exp[k] <= now()) { delete db[k]; delete exp[k]; } return k in db; }
    function type(k) { var v = db[k]; return Array.isArray(v) ? (v.z ? 'zset' : 'list') : v instanceof Set ? 'set' : typeof v === 'object' ? 'hash' : 'string'; }
    function want(k, t) { if (alive(k) && type(k) !== t) throw 'WRONGTYPE Operation against a key holding the wrong kind of value'; }
    var C = {
      SET: function (a) { if (a.length < 2) throw 'ERR wrong number of arguments'; if (a[2] && a[2].toUpperCase() === 'NX' && alive(a[0])) return '(nil)'; db[a[0]] = a[1]; delete exp[a[0]]; var i = a.map(function (x) { return x.toUpperCase(); }).indexOf('EX'); if (i > 0) exp[a[0]] = now() + (+a[i + 1]); return 'OK'; },
      GET: function (a) { if (!alive(a[0])) return '(nil)'; want(a[0], 'string'); return '"' + db[a[0]] + '"'; },
      INCR: function (a) { var v = alive(a[0]) ? +db[a[0]] : 0; if (isNaN(v)) throw 'ERR value is not an integer'; db[a[0]] = String(v + 1); return '(integer) ' + (v + 1); },
      DEL: function (a) { var n = 0; a.forEach(function (k) { if (alive(k)) { delete db[k]; delete exp[k]; n++; } }); return '(integer) ' + n; },
      EXPIRE: function (a) { if (!alive(a[0])) return '(integer) 0'; exp[a[0]] = now() + (+a[1]); return '(integer) 1'; },
      TTL: function (a) { if (!alive(a[0])) return '(integer) -2'; return '(integer) ' + (exp[a[0]] == null ? -1 : exp[a[0]] - now()); },
      LPUSH: function (a) { want(a[0], 'list'); if (!alive(a[0])) db[a[0]] = []; a.slice(1).forEach(function (v) { db[a[0]].unshift(v); }); return '(integer) ' + db[a[0]].length; },
      RPOP: function (a) { if (!alive(a[0])) return '(nil)'; want(a[0], 'list'); var v = db[a[0]].pop(); if (!db[a[0]].length) delete db[a[0]]; return '"' + v + '"'; },
      LRANGE: function (a) { if (!alive(a[0])) return '(empty array)'; var l = db[a[0]], e = +a[2]; if (e < 0) e = l.length + e; return l.slice(+a[1], e + 1).map(function (v, i) { return (i + 1) + ') "' + v + '"'; }).join('\n') || '(empty array)'; },
      HSET: function (a) { want(a[0], 'hash'); if (!alive(a[0])) db[a[0]] = {}; var n = 0; for (var i = 1; i + 1 < a.length; i += 2) { if (!(a[i] in db[a[0]])) n++; db[a[0]][a[i]] = a[i + 1]; } return '(integer) ' + n; },
      HGETALL: function (a) { if (!alive(a[0])) return '(empty array)'; var h = db[a[0]], o = [], i = 1; Object.keys(h).forEach(function (k) { o.push((i++) + ') "' + k + '"', (i++) + ') "' + h[k] + '"'); }); return o.join('\n'); },
      SADD: function (a) { want(a[0], 'set'); if (!alive(a[0])) db[a[0]] = new Set(); var n = 0; a.slice(1).forEach(function (v) { if (!db[a[0]].has(v)) { db[a[0]].add(v); n++; } }); return '(integer) ' + n; },
      SMEMBERS: function (a) { if (!alive(a[0])) return '(empty array)'; return Array.from(db[a[0]]).map(function (v, i) { return (i + 1) + ') "' + v + '"'; }).join('\n'); },
      ZADD: function (a) { want(a[0], 'zset'); if (!alive(a[0])) { db[a[0]] = []; db[a[0]].z = 1; } var z = db[a[0]], n = 0; for (var i = 1; i + 1 < a.length; i += 2) { var m = a[i + 1], s = +a[i], f = z.filter(function (e) { return e.m === m; })[0]; if (f) f.s = s; else { z.push({ m: m, s: s }); n++; } } z.sort(function (x, y) { return x.s - y.s || (x.m < y.m ? -1 : 1); }); return '(integer) ' + n; },
      ZINCRBY: function (a) { want(a[0], 'zset'); if (!alive(a[0])) { db[a[0]] = []; db[a[0]].z = 1; } var z = db[a[0]], f = z.filter(function (e) { return e.m === a[2]; })[0]; if (!f) { f = { m: a[2], s: 0 }; z.push(f); } f.s += +a[1]; z.sort(function (x, y) { return x.s - y.s; }); return '"' + f.s + '"'; },
      ZREVRANGE: function (a) { if (!alive(a[0])) return '(empty array)'; var z = db[a[0]].slice().reverse(), e = +a[2]; if (e < 0) e = z.length + e; var ws = (a[3] || '').toUpperCase() === 'WITHSCORES', o = [], i = 1; z.slice(+a[1], e + 1).forEach(function (x) { o.push((i++) + ') "' + x.m + '"'); if (ws) o.push((i++) + ') "' + x.s + '"'); }); return o.join('\n') || '(empty array)'; },
      KEYS: function () { return Object.keys(db).filter(alive).map(function (k, i) { return (i + 1) + ') "' + k + '"'; }).join('\n') || '(empty array)'; },
      FLUSHALL: function () { db = {}; exp = {}; return 'OK'; }
    };
    var out = H.el('pre', { class: 'rds-out' }), state = H.el('div', { class: 'rds-keys' });
    var wrap = H.el('div', { class: 'rds' }); var left = H.el('div'); left.appendChild(out);
    var form = H.el('form', { class: 'rds-in' }); var inp = H.el('input', { type: 'text', class: 'vtext', placeholder: 'Type a command, e.g. SET user:1 alice EX 30', 'aria-label': 'Redis command', spellcheck: 'false', autocomplete: 'off' });
    form.appendChild(H.el('span', {}, 'redis&gt;')); form.appendChild(inp); form.appendChild(H.btn('Run', function () {}, 'primary')); form.lastChild.type = 'submit';
    left.appendChild(form); wrap.appendChild(left); wrap.appendChild(state); root.appendChild(wrap);
    function parse(s) { var m = s.match(/"[^"]*"|\S+/g) || []; return m.map(function (x) { return x.replace(/^"|"$/g, ''); }); }
    function run(line) {
      var p = parse(line); if (!p.length) return; var c = p[0].toUpperCase(), r;
      try { if (!C[c]) throw "ERR unknown command '" + p[0] + "' (this playground supports: " + Object.keys(C).join(' ') + ')'; r = C[c](p.slice(1)); } catch (e) { r = '(error) ' + e; }
      out.textContent += 'redis> ' + line + '\n' + r + '\n'; out.scrollTop = out.scrollHeight; draw();
    }
    function draw() {
      var ks = Object.keys(db).filter(alive);
      state.innerHTML = '<h5>Keyspace (clock: ' + clock + 's)</h5>' + (ks.length ? ks.map(function (k) {
        var t = type(k), v = db[k], body;
        if (t === 'string') body = H.esc(v);
        else if (t === 'list') body = v.map(function (x) { return '<i>' + H.esc(x) + '</i>'; }).join('');
        else if (t === 'set') body = Array.from(v).map(function (x) { return '<i>' + H.esc(x) + '</i>'; }).join('');
        else if (t === 'zset') body = v.slice().reverse().map(function (x) { return '<i>' + H.esc(x.m) + ' <b>' + x.s + '</b></i>'; }).join('');
        else body = Object.keys(v).map(function (f) { return '<i>' + H.esc(f) + ': ' + H.esc(v[f]) + '</i>'; }).join('');
        var ttl = exp[k] != null ? '<span class="rds-ttl">TTL ' + (exp[k] - clock) + 's</span>' : '';
        return '<div class="rds-k"><div><code>' + H.esc(k) + '</code><span class="rds-t t-' + t + '">' + t + '</span>' + ttl + '</div><div class="rds-v">' + body + '</div></div>';
      }).join('') : '<p class="muted">Empty. Run a command or a recipe.</p>');
    }
    form.addEventListener('submit', function (e) { e.preventDefault(); var v = inp.value.trim(); if (v) run(v); inp.value = ''; });
    var R = {
      cache: ['SET product:42 "{name:lamp,price:30}" EX 10', 'GET product:42', 'TTL product:42'],
      rate: ['INCR rl:alice:12:01', 'EXPIRE rl:alice:12:01 60', 'INCR rl:alice:12:01', 'INCR rl:alice:12:01', 'TTL rl:alice:12:01'],
      board: ['ZADD lb 120 ana 95 bo 140 cy', 'ZINCRBY lb 50 bo', 'ZREVRANGE lb 0 2 WITHSCORES'],
      queue: ['LPUSH jobs email:1 email:2 email:3', 'RPOP jobs', 'LRANGE jobs 0 -1'],
      session: ['HSET sess:9f2 user 42 role admin', 'EXPIRE sess:9f2 1800', 'HGETALL sess:9f2'],
      lock: ['SET lock:order:7 worker-A NX EX 15', 'SET lock:order:7 worker-B NX EX 15', 'GET lock:order:7']
    };
    var recipeNotes = { cache: 'Cache-aside: store with a TTL so stale entries expire on their own.', rate: 'Fixed-window rate limit: one counter per user per minute, expiring after the window.', board: 'Sorted set leaderboard: ZINCRBY updates a score in O(log n); ZREVRANGE reads the top N.', queue: 'List as queue: producers LPUSH, workers RPOP (BRPOP blocks while empty).', session: 'Session as a hash with a 30-minute expiry.', lock: 'Lock with SET NX EX: worker B fails because A holds it. The TTL frees it if A crashes.' };
    var note = H.el('div');
    H.controls(root, [H.sel([['cache', 'Recipe: cache with TTL'], ['rate', 'Recipe: rate limiter'], ['board', 'Recipe: leaderboard'], ['queue', 'Recipe: job queue'], ['session', 'Recipe: session hash'], ['lock', 'Recipe: lock with NX']], function (v) { cur = v; }), H.btn('Run recipe', function () { R[cur].forEach(run); note.innerHTML = cap(H, 'i', recipeNotes[cur]); }, 'primary'), H.btn('+10s clock', function () { clock += 10; out.textContent += '… 10 seconds pass\n'; draw(); }), H.btn('FLUSHALL', function () { run('FLUSHALL'); })]);
    var cur = 'cache'; root.appendChild(note);
    out.textContent = '# A tiny Redis emulator running in your browser. Try the recipes or type commands.\n'; draw();
  };

  /* ---------- Encoding vs encryption vs hashing ---------- */
  X.cryptobasics = function (root, H) {
    var inp = H.el('input', { type: 'text', class: 'vtext', value: 'transfer $100 to bob', 'aria-label': 'Message' });
    var row = H.el('div', { class: 'viz-row' }); row.appendChild(H.el('span', {}, 'Message:')); row.appendChild(inp); root.appendChild(row);
    var vis = H.el('div', { class: 'cb-grid' }); root.appendChild(vis);
    var key = null, prevHash = null, S = window.crypto && window.crypto.subtle;
    function hex(buf) { return Array.from(new Uint8Array(buf)).map(function (b) { return b.toString(16).padStart(2, '0'); }).join(''); }
    function b64(bytes) { var s = ''; bytes.forEach(function (b) { s += String.fromCharCode(b); }); return btoa(s); }
    function bitsDiff(a, b) { var n = 0; for (var i = 0; i < a.length; i += 2) { var x = parseInt(a.substr(i, 2), 16) ^ parseInt(b.substr(i, 2), 16); while (x) { n += x & 1; x >>= 1; } } return n; }
    function card(t, cls, v, n) { return '<div class="cb ' + cls + '"><h5>' + t + '</h5><code>' + v + '</code><p>' + n + '</p></div>'; }
    async function go() {
      var msg = inp.value, bytes = new TextEncoder().encode(msg), enc = b64(bytes), html = '';
      html += card('Encoding: Base64', 'e', H.esc(enc), 'Anyone can reverse it: atob() gives back <b>' + H.esc(msg) + '</b>. No key, no secrecy.');
      if (!S) { vis.innerHTML = html + '<p class="muted">Web Crypto is unavailable here (needs https or localhost).</p>'; return; }
      if (!key) key = await S.generateKey({ name: 'AES-GCM', length: 128 }, true, ['encrypt', 'decrypt']);
      var iv = crypto.getRandomValues(new Uint8Array(12)), ct = await S.encrypt({ name: 'AES-GCM', iv: iv }, key, bytes);
      var pt = new TextDecoder().decode(await S.decrypt({ name: 'AES-GCM', iv: iv }, key, ct));
      var tampered = new Uint8Array(ct.slice(0)), tamperMsg = ''; tampered[0] ^= 1;
      try { await S.decrypt({ name: 'AES-GCM', iv: iv }, key, tampered); tamperMsg = 'decrypted?!'; } catch (e) { tamperMsg = 'rejected (auth tag mismatch)'; }
      html += card('Encryption: AES-128-GCM', 'x', hex(ct).slice(0, 64) + '…', 'Random IV, so it’s different every time. With the key: <b>' + H.esc(pt) + '</b>. Flip one ciphertext bit: <b>' + tamperMsg + '</b>.');
      var h = hex(await S.digest('SHA-256', bytes)), d = prevHash ? bitsDiff(h, prevHash) : null;
      html += card('Hashing: SHA-256', 'h', h, 'Same input, same 256-bit output, and it can’t be reversed.' + (d != null ? ' Versus the previous input: <b>' + d + ' of 256 bits changed</b> (avalanche effect).' : ' Change one character to see about half the bits flip.'));
      prevHash = h; vis.innerHTML = html;
    }
    var t; inp.addEventListener('input', function () { clearTimeout(t); t = setTimeout(go, 200); });
    H.controls(root, [H.btn('New AES key', function () { key = null; go(); }), H.btn('Change one letter', function () { var v = inp.value; if (v) { var c = v.charCodeAt(v.length - 1); inp.value = v.slice(0, -1) + String.fromCharCode(c === 122 ? 121 : c + 1); go(); } }, 'primary')]);
    go();
  };

  /* ---------- SQL join algorithms ---------- */
  X.sqljoin = function (root, H) {
    var users = [[1, 'ana'], [2, 'bo'], [3, 'cy'], [4, 'di']], orders = [[101, 1, 30], [102, 3, 12], [103, 1, 8], [104, 5, 50], [105, 3, 20]];
    var alg = 'nested', kind = 'inner', steps = [], i = 0, timer = null;
    var vis = H.el('div'); root.appendChild(vis);
    function plan() {
      steps = []; var res = [], matched = {}, cmp = 0;
      function emit(u, o, note, probe) { if (o) { res.push([u[1], o[0], o[2]]); matched[u[0]] = 1; } steps.push({ u: u && u[0], o: o && o[0], probe: probe, note: note, res: res.slice(), cmp: cmp, hit: !!o }); }
      if (alg === 'nested') {
        users.forEach(function (u) { orders.forEach(function (o) { cmp++; if (o[1] === u[0]) emit(u, o, 'users.id ' + u[0] + ' = orders.user_id ' + o[1] + ': match, emit row.'); else steps.push({ u: u[0], o: o[0], note: 'Compare user ' + u[0] + ' with order ' + o[0] + ' (user_id ' + o[1] + '): no match.', res: res.slice(), cmp: cmp }); });
          if (kind === 'left' && !matched[u[0]]) { res.push([u[1], 'NULL', 'NULL']); steps.push({ u: u[0], note: 'LEFT JOIN: user ' + u[1] + ' had no orders, so emit it with NULLs.', res: res.slice(), cmp: cmp }); } });
      } else if (alg === 'hash') {
        var ht = {}; orders.forEach(function (o) { (ht[o[1]] = ht[o[1]] || []).push(o); cmp++; steps.push({ o: o[0], build: true, note: 'Build phase: hash order ' + o[0] + ' into bucket user_id=' + o[1] + '.', res: [], cmp: cmp, ht: JSON.parse(JSON.stringify(ht)) }); });
        users.forEach(function (u) { cmp++; var b = ht[u[0]] || []; if (b.length) b.forEach(function (o) { res.push([u[1], o[0], o[2]]); }); else if (kind === 'left') res.push([u[1], 'NULL', 'NULL']);
          steps.push({ u: u[0], probe: u[0], note: 'Probe: look up user_id=' + u[0] + ' in one step, ' + (b.length ? b.length + ' match(es).' : 'no match' + (kind === 'left' ? ', emit with NULLs (LEFT).' : '.')), res: res.slice(), cmp: cmp, ht: ht, hit: b.length > 0 }); });
      } else {
        var so = orders.slice().sort(function (a, b) { return a[1] - b[1]; }), p = 0;
        users.forEach(function (u) { var any = false;
          while (p < so.length && so[p][1] < u[0]) { cmp++; steps.push({ u: u[0], o: so[p][0], note: 'Order ' + so[p][0] + ' has user_id ' + so[p][1] + ' &lt; ' + u[0] + ': advance the orders pointer.', res: res.slice(), cmp: cmp }); p++; }
          var q = p; while (q < so.length && so[q][1] === u[0]) { cmp++; res.push([u[1], so[q][0], so[q][2]]); any = true; steps.push({ u: u[0], o: so[q][0], note: 'Both sorted: user ' + u[0] + ' = order user_id ' + so[q][1] + ', emit.', res: res.slice(), cmp: cmp, hit: true }); q++; }
          if (q < so.length) cmp++; p = q; if (!any) { if (kind === 'left') res.push([u[1], 'NULL', 'NULL']); steps.push({ u: u[0], note: 'No orders for user ' + u[0] + (kind === 'left' ? ': emit with NULLs (LEFT).' : ': move on.'), res: res.slice(), cmp: cmp }); } });
      }
      steps.push({ done: true, note: 'Done: ' + res.length + ' rows after ' + cmp + ' comparisons/lookups. ' + ({ nested: 'Nested loop = 4 × 5 = 20 comparisons; it grows as n × m.', hash: 'Hash join = build 5 + probe 4 = 9 operations; it grows as n + m.', merge: 'Merge join walks both sorted inputs once, n + m, but needs sorted input (an index or a sort step).' })[alg], res: res, cmp: cmp });
      i = 0;
    }
    function tbl(name, cols, rows, hl, pk) { return '<table class="sj"><caption>' + name + '</caption><tr>' + cols.map(function (c) { return '<th>' + c + '</th>'; }).join('') + '</tr>' + rows.map(function (r) { return '<tr class="' + (r[0] === hl ? (pk ? 'hit' : 'cur') : '') + '">' + r.map(function (c) { return '<td>' + c + '</td>'; }).join('') + '</tr>'; }).join('') + '</table>'; }
    function draw() {
      var s = steps[Math.max(0, i - 1)] || { note: 'Press Step or Play. SELECT u.name, o.id, o.total FROM users u ' + kind.toUpperCase() + ' JOIN orders o ON o.user_id = u.id', res: [], cmp: 0 };
      var ord = alg === 'merge' ? orders.slice().sort(function (a, b) { return a[1] - b[1]; }) : orders;
      var mid = '';
      if (alg === 'hash' && s.ht) mid = '<div class="sj-ht"><h5>Hash table on orders.user_id</h5>' + Object.keys(s.ht).map(function (k) { return '<div class="' + (+k === s.probe ? 'hit' : '') + '"><b>' + k + '</b> → ' + s.ht[k].map(function (o) { return o[0]; }).join(', ') + '</div>'; }).join('') + '</div>';
      vis.innerHTML = '<div class="sj-wrap">' + tbl('users', ['id', 'name'], users, s.u, s.hit) + tbl('orders' + (alg === 'merge' ? ' (sorted by user_id)' : ''), ['id', 'user_id', 'total'], ord, s.o, s.hit) + mid + tbl('result', ['name', 'order', 'total'], s.res, null) + '</div><div class="sj-cmp">Operations so far: <b>' + s.cmp + '</b></div>' + cap(H, i ? i : '·', s.note);
    }
    function step() { if (i < steps.length) i++; draw(); }
    function stop() { clearInterval(timer); timer = null; }
    H.controls(root, [H.sel([['nested', 'Nested loop'], ['hash', 'Hash join'], ['merge', 'Merge join']], function (v) { alg = v; stop(); plan(); draw(); }), H.sel([['inner', 'INNER JOIN'], ['left', 'LEFT JOIN']], function (v) { kind = v; stop(); plan(); draw(); }), H.btn('Step ›', function () { stop(); step(); }, 'primary'), H.btn('Play', function () { stop(); timer = setInterval(function () { if (!document.body.contains(root) || i >= steps.length) return stop(); step(); }, 500); }), H.btn('↺ Reset', function () { stop(); plan(); draw(); })]);
    plan(); draw();
  };

  /* ---------- Git merge vs rebase ---------- */
  X.gitgraph = function (root, H) {
    var mode = 'start', vis = H.el('div'); root.appendChild(vis);
    var notes = {
      start: 'main has A, B, and then C (a teammate’s commit). Your feature branch forked at B and has D and E. Pick how to integrate.',
      merge: 'git merge feature: Git creates merge commit M with two parents (C and E). History is preserved exactly; nothing is rewritten, so this is safe on shared branches.',
      rebase: 'git rebase main (on feature), then fast-forward main: D and E are replayed on top of C as new commits D′ and E′ with new hashes. The history is linear; the old D and E are abandoned.',
      squash: 'git merge --squash: all feature work becomes one new commit S on main. Clean history, but the individual commits are lost from main.'
    };
    function c(x, y, l, cls) { return '<g class="gg-c ' + (cls || '') + '"><circle cx="' + x + '" cy="' + y + '" r="15"/><text x="' + x + '" y="' + (y + 4) + '">' + l + '</text></g>'; }
    function ln(x1, y1, x2, y2, cls) { return '<line class="gg-l ' + (cls || '') + '" x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '"/>'; }
    function lab(x, y, t, cls) { return '<text class="gg-lab ' + (cls || '') + '" x="' + x + '" y="' + y + '">' + t + '</text>'; }
    function draw() {
      var s = '', M = 70, F = 160;
      s += ln(60, M, 160, M) + ln(160, M, 260, M) + c(60, M, 'A') + c(160, M, 'B');
      if (mode === 'rebase') {
        s += c(260, M, 'C') + ln(260, M, 360, M, 'new') + ln(360, M, 460, M, 'new') + c(360, M, 'D′', 'new') + c(460, M, 'E′', 'new') + lab(490, M + 4, 'main, feature', 'b');
        s += ln(160, M, 260, F, 'old') + ln(260, F, 360, F, 'old') + c(260, F, 'D', 'old') + c(360, F, 'E', 'old') + lab(390, F + 4, 'abandoned (new hashes above)', 'old');
      } else {
        s += c(260, M, 'C') + ln(160, M, 260, F) + ln(260, F, 360, F) + c(260, F, 'D', 'f') + c(360, F, 'E', 'f');
        if (mode === 'merge') s += ln(260, M, 460, M, 'new') + ln(360, F, 460, M, 'new') + c(460, M, 'M', 'new') + lab(490, M + 4, 'main', 'b') + lab(390, F + 4, 'feature', 'f');
        else if (mode === 'squash') s += ln(260, M, 460, M, 'new') + c(460, M, 'S', 'new') + lab(490, M + 4, 'main (D+E squashed)', 'b') + lab(390, F + 4, 'feature (can delete)', 'f');
        else s += lab(290, M + 4, 'main', 'b') + lab(390, F + 4, 'feature', 'f');
      }
      var log = { start: ['C main: fix header', 'B add cart', 'A init'], merge: ['M Merge branch feature', 'E feature: tests', 'D feature: api', 'C main: fix header', 'B …'], rebase: ['E′ feature: tests', 'D′ feature: api', 'C main: fix header', 'B …'], squash: ['S feature: api + tests', 'C main: fix header', 'B …'] }[mode];
      vis.innerHTML = '<div class="gg"><svg viewBox="0 0 640 210" role="img" aria-label="Commit graph">' + s + '</svg><div class="gg-log"><h5>git log --oneline main</h5>' + log.map(function (l) { return '<code>' + l + '</code>'; }).join('') + '</div></div>' + cap(H, mode === 'start' ? '·' : '✓', notes[mode]);
    }
    H.controls(root, [H.btn('git merge', function () { mode = 'merge'; draw(); }, 'primary'), H.btn('git rebase', function () { mode = 'rebase'; draw(); }, 'primary'), H.btn('squash merge', function () { mode = 'squash'; draw(); }), H.btn('↺ Reset', function () { mode = 'start'; draw(); })]);
    draw();
  };
})();
