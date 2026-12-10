/* Third batch of simulations: networking, security, data internals, resilience. */
(function () {
  'use strict';
  var X = window.SD_EXTRA = window.SD_EXTRA || {};
  function log(H, box, html, k) { box.prepend(H.el('div', { class: 'lg-' + (k || 'n') }, html)); while (box.children.length > 9) box.lastChild.remove(); }
  function alive(root) { return document.body.contains(root); }
  function slider(H, root, label, min, max, step, val, fmt, onch, before) {
    var row = H.el('div', { class: 'viz-row' }); row.appendChild(H.el('span', {}, label));
    var r = H.el('input', { type: 'range', min: min, max: max, step: step, value: val, class: 'vrange' }); row.appendChild(r);
    var t = H.el('strong', {}, fmt(+val)); row.appendChild(t);
    r.addEventListener('input', function () { t.textContent = fmt(+r.value); onch(+r.value); });
    if (before) root.insertBefore(row, before); else root.appendChild(row);
    return r;
  }

  /* ---------- OSI encapsulation ---------- */
  X.osi = function (root, H) {
    var L = [
      { n: 7, name: 'Application', proto: 'HTTP', hdr: null, data: 'GET /index.html Host: shop.com', note: 'The app produces an HTTP request. This is the payload every lower layer carries.' },
      { n: 6, name: 'Presentation', proto: 'TLS', hdr: null, enc: true, note: 'TLS encrypts the request (in practice TLS sits between layers 4 and 7). Lower layers only see ciphertext.' },
      { n: 5, name: 'Session', proto: 'session', hdr: null, note: 'Session management (connection reuse, resumption) is folded into TLS and the application today; no separate header.' },
      { n: 4, name: 'Transport', proto: 'TCP', hdr: 'TCP | src 51544 → dst 443 | seq 1001', note: 'TCP adds ports (which process) and sequence numbers (ordering, retransmission). The unit is a segment.' },
      { n: 3, name: 'Network', proto: 'IP', hdr: 'IP | 192.168.1.5 → 93.184.216.34 | TTL 64', note: 'IP adds source and destination addresses so routers can forward the packet across networks.' },
      { n: 2, name: 'Data link', proto: 'Ethernet', hdr: 'ETH | aa:bb:cc → router MAC', trailer: 'FCS', note: 'Ethernet frames the packet for the next hop only (MAC addresses) and adds a checksum trailer (FCS). Each router hop re-frames it.' },
      { n: 1, name: 'Physical', proto: 'bits', bits: true, note: 'The frame becomes electrical, optical or radio signals: 0100011101000101…' }];
    var depth = 0, dir = 'down';
    var vis = H.el('div'); root.appendChild(vis);
    function draw() {
      var shown = L.slice(0, depth), cur = shown[shown.length - 1];
      var segs = '';
      if (depth) {
        var parts = []; var enc = shown.some(function (l) { return l.enc; });
        parts.push('<span class="pk data">' + (enc ? '🔒 encrypted HTTP' : L[0].data) + '</span>');
        shown.forEach(function (l) { if (l.hdr) parts.unshift('<span class="pk h' + l.n + '">' + l.hdr + '</span>'); if (l.trailer) parts.push('<span class="pk h' + l.n + '">' + l.trailer + '</span>'); });
        segs = shown.some(function (l) { return l.bits; }) ? '<div class="pk-bits">' + '0100011101000101001000000010111101101001'.repeat(3) + '…</div>' : '';
        segs = '<div class="pk-row">' + parts.join('') + '</div>' + segs;
      }
      vis.innerHTML = '<div class="osi"><div class="osi-layers">' + L.map(function (l, i) { return '<div class="osi-l ' + (i < depth ? 'on' : '') + (i === depth - 1 ? ' cur' : '') + '"><b>' + l.n + '</b><span>' + l.name + '</span><em>' + l.proto + '</em></div>'; }).join('') + '</div><div class="osi-pk"><h5>' + (dir === 'down' ? 'Sender: wrapping on the way down' : 'Receiver: unwrapping on the way up') + '</h5>' + (segs || '<p class="muted">Press Step to pass the request down the stack.</p>') + (cur ? '<div class="viz-caption"><span class="cap-n">' + cur.n + '</span><span>' + cur.note + '</span></div>' : '') + '</div></div>';
    }
    function step() { if (dir === 'down') { if (depth < 7) depth++; else dir = 'up'; } else { if (depth > 1) depth--; else { dir = 'down'; depth = 0; } } draw(); }
    H.controls(root, [H.btn('Step ›', step, 'primary'), H.btn('Play all', function () { depth = 0; dir = 'down'; var n = 0; (function t() { if (!alive(root) || n++ > 14) return; step(); setTimeout(t, 900); })(); }), H.btn('↺ Reset', function () { depth = 0; dir = 'down'; draw(); })]);
    draw();
  };

  /* ---------- TCP vs UDP ---------- */
  X.tcpudp = function (root, H) {
    var loss = 0.2, plan, t = 0, timer = null, NP = 10;
    var vis = H.el('div');
    slider(H, root, 'Packet loss:', 0, 40, 5, 20, function (v) { return v + '%'; }, function (v) { loss = v / 100; });
    root.appendChild(vis);
    function mk() {
      var r = Math.random; plan = { tcp: [], udp: [] };
      for (var i = 0; i < NP; i++) {
        var s = i * 150, lat = 500 + r() * 300;
        var lostU = r() < loss; plan.udp.push({ i: i, tries: [{ s: s, lat: lat, lost: lostU }], arr: lostU ? null : s + lat });
        var tries = [], ts = s, arr = null;
        for (var k = 0; k < 6 && arr === null; k++) { var l2 = 500 + r() * 300, lost = k < 5 && r() < loss; tries.push({ s: ts, lat: l2, lost: lost }); if (!lost) arr = ts + l2; else ts = ts + 1400; }
        plan.tcp.push({ i: i, tries: tries, arr: arr });
      }
      var d = 0; plan.tcp.forEach(function (p) { d = Math.max(d, p.arr); p.deliv = d; });
      plan.end = Math.max.apply(null, plan.tcp.map(function (p) { return p.deliv; })) + 300;
    }
    function lane(ps, y, label) {
      var s = '<text x="10" y="' + (y - 34) + '" class="ln">' + label + '</text><line x1="60" y1="' + y + '" x2="600" y2="' + y + '" class="lane"/><text x="40" y="' + (y + 4) + '" class="end">S</text><text x="616" y="' + (y + 4) + '" class="end">R</text>';
      ps.forEach(function (p) { p.tries.forEach(function (tr, k) { var f = (t - tr.s) / tr.lat; if (f < 0) return; if (tr.lost) { if (f < 0.5) s += '<circle cx="' + (60 + f * 540) + '" cy="' + (y + (k ? 10 : -8)) + '" r="9" class="pkt ' + (k ? 'rt' : '') + '"/><text x="' + (60 + f * 540) + '" y="' + (y + (k ? 14 : -4)) + '" class="pn">' + p.i + '</text>'; else if (f < 0.9) s += '<text x="' + (60 + 0.5 * 540) + '" y="' + (y - 14) + '" class="lostx">✕' + p.i + '</text>'; return; } if (f < 1) s += '<circle cx="' + (60 + f * 540) + '" cy="' + (y + (k ? 10 : -8)) + '" r="9" class="pkt ' + (k ? 'rt' : '') + '"/><text x="' + (60 + f * 540) + '" y="' + (y + (k ? 14 : -4)) + '" class="pn">' + p.i + '</text>'; }); });
      return s;
    }
    function appRow(items, cls) { return '<div class="app-row">' + items.map(function (x) { return '<span class="' + (x.cls || cls) + '">' + x.t + '</span>'; }).join('') + '</div>'; }
    function draw() {
      var svg = '<svg viewBox="0 0 640 190" class="tu">' + lane(plan.tcp, 60, 'TCP: lost segments are retransmitted (blue), delivery waits for order') + lane(plan.udp, 150, 'UDP: lost datagrams are simply gone') + '</svg>';
      var tcpApp = plan.tcp.filter(function (p) { return p.deliv <= t; }).map(function (p) { return { t: p.i }; });
      var udpArr = plan.udp.filter(function (p) { return p.arr !== null && p.arr <= t; }).sort(function (a, b) { return a.arr - b.arr; }).map(function (p) { return { t: p.i }; });
      var waiting = plan.tcp.filter(function (p) { return p.arr <= t && p.deliv > t; }).length;
      var udpLost = plan.udp.filter(function (p) { return p.arr === null; }).length;
      var retx = plan.tcp.reduce(function (a, p) { return a + p.tries.length - 1; }, 0);
      vis.innerHTML = svg + '<div class="tu-app"><div><small>TCP application receives (always in order)</small>' + appRow(tcpApp, 'ok') + (waiting ? '<em class="noc">' + waiting + ' segment(s) arrived but are held back, waiting for a missing earlier one (head-of-line blocking)</em>' : '') + '</div><div><small>UDP application receives (arrival order, gaps allowed)</small>' + appRow(udpArr, 'u') + '</div></div>' +
        '<p class="viz-foot">t = ' + Math.round(t) + ' ms. TCP: all ' + NP + ' delivered in order, finished at <strong>' + Math.round(Math.max.apply(null, plan.tcp.map(function (p) { return p.deliv; }))) + ' ms</strong> after ' + retx + ' retransmission(s). UDP: <strong>' + (NP - udpLost) + ' of ' + NP + '</strong> arrived, last at ' + Math.round(Math.max.apply(null, plan.udp.map(function (p) { return p.arr || 0; }))) + ' ms.</p>';
    }
    function run() { clearInterval(timer); mk(); t = 0; timer = setInterval(function () { if (!alive(root)) return clearInterval(timer); t += 40; draw(); if (t > plan.end) { clearInterval(timer); } }, 40); }
    H.controls(root, [H.btn('▶ Send 10 packets', run, 'primary')]);
    mk(); t = plan.end; draw();
  };

  /* ---------- HTTP/1.1 vs 2 vs 3 head-of-line ---------- */
  X.hol = function (root, H) {
    var sizes = [3, 5, 2, 6, 4, 3], names = ['index.html', 'app.js', 'logo.svg', 'hero.jpg', 'styles.css', 'font.woff2'], RTT = 10, lossOn = true, lossAt = 5;
    var vis = H.el('div'); root.appendChild(vis);
    function interleave() { var rem = sizes.slice(), seq = [], i = 0; while (rem.some(function (x) { return x > 0; })) { if (rem[i] > 0) { seq.push(i); rem[i]--; } i = (i + 1) % sizes.length; } return seq; }
    function compute(proto, withLoss) { if (withLoss === undefined) withLoss = lossOn;
      var seq = proto === 'h1' ? [].concat.apply([], sizes.map(function (s, i) { return Array(s).fill(i); })) : interleave();
      var done = sizes.map(function () { return 0; }), lostStream = seq[lossAt];
      seq.forEach(function (st, j) {
        var t = j + 1;
        if (withLoss && j >= lossAt) { if (proto !== 'h3' || st === lostStream) t = Math.max(j, lossAt + RTT) + 1; }
        done[st] = Math.max(done[st], t);
      });
      return { done: done, seq: seq, lost: lostStream };
    }
    function draw() {
      var rows = [['h1', 'HTTP/1.1 (one connection)'], ['h2', 'HTTP/2 over TCP'], ['h3', 'HTTP/3 over QUIC']];
      var maxT = 40, html = '';
      rows.forEach(function (r) {
        var c = compute(r[0]), base = compute(r[0], false), total = Math.max.apply(null, c.done);
        html += '<div class="hol-p"><h5>' + r[1] + ' \u2014 page complete at t=' + total + '</h5>' + sizes.map(function (s, i) {
          var start = c.seq.indexOf(i), end = c.done[i], stalled = end > base.done[i];
          return '<div class="hol-r"><span>' + names[i] + '</span><div class="hol-track"><i class="' + (stalled ? 'stall' : '') + '" style="left:' + (start / maxT * 100) + '%;width:' + ((end - start) / maxT * 100) + '%"></i></div><b>' + end + (stalled ? ' <small class="noc">+' + (end - base.done[i]) + '</small>' : '') + '</b></div>';
        }).join('') + '</div>';
      });
      vis.innerHTML = html + '<p class="viz-foot">Time is measured in packet slots; a lost packet takes ' + RTT + ' slots to be retransmitted. ' + (lossOn ? 'Packet ' + (lossAt + 1) + ' is lost. HTTP/1.1 and HTTP/2 deliver bytes strictly in order over TCP, so <b>everything after the loss waits</b> (red). HTTP/3 only delays the one stream that lost a packet.' : 'Without loss, HTTP/2 and HTTP/3 multiplex all resources together, so small files finish early instead of queueing behind large ones.') + '</p>';
    }
    H.controls(root, [H.sel([['on', 'One packet lost'], ['off', 'No packet loss']], function (v) { lossOn = v === 'on'; draw(); }), H.btn('Lose a different packet', function () { lossAt = Math.floor(Math.random() * 16) + 2; lossOn = true; draw(); })]);
    draw();
  };

  /* ---------- Checksums ---------- */
  X.checksum = function (root, H) {
    var T = (function () { var t = []; for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t.push(c >>> 0); } return t; })();
    function crc(s) { var c = 0xFFFFFFFF; for (var i = 0; i < s.length; i++) c = T[(c ^ s.charCodeAt(i)) & 255] ^ (c >>> 8); return ((c ^ 0xFFFFFFFF) >>> 0).toString(16).padStart(8, '0'); }
    function sum(s) { var x = 0; for (var i = 0; i < s.length; i++) x = (x + s.charCodeAt(i)) & 255; return x.toString(16).padStart(2, '0'); }
    var sent = 'Transfer $100 to Alice', recv = sent, what = 'No corruption';
    var inp = H.el('input', { class: 'vtext', value: sent }); var vis = H.el('div');
    var row = H.el('div', { class: 'viz-controls' }); row.appendChild(H.el('span', { class: 'muted' }, 'Message:')); row.appendChild(inp); root.appendChild(row); root.appendChild(vis);
    inp.addEventListener('input', function () { sent = recv = inp.value; what = 'No corruption'; draw(); });
    function draw() {
      var diff = ''; for (var i = 0; i < Math.max(sent.length, recv.length); i++) diff += sent[i] === recv[i] ? H.esc(recv[i] || '') : '<mark>' + H.esc(recv[i] || '') + '</mark>';
      var s1 = sum(sent), s2 = sum(recv), c1 = crc(sent), c2 = crc(recv), changed = sent !== recv;
      function verdict(a, b) { return a === b ? (changed ? '<b class="noc">missed it ✕</b>' : '<b class="okc">match</b>') : '<b class="okc">detected ✓</b>'; }
      vis.innerHTML = '<div class="ck"><div><small>Sent</small><code>' + H.esc(sent) + '</code></div><div><small>Received (' + what + ')</small><code>' + diff + '</code></div></div><table class="ck-t"><thead><tr><th>Checksum</th><th>Sender computed</th><th>Receiver computed</th><th>Result</th></tr></thead><tbody><tr><td>8-bit sum of bytes</td><td><code>' + s1 + '</code></td><td><code>' + s2 + '</code></td><td>' + verdict(s1, s2) + '</td></tr><tr><td>CRC32</td><td><code>' + c1 + '</code></td><td><code>' + c2 + '</code></td><td>' + verdict(c1, c2) + '</td></tr></tbody></table><p class="viz-foot">A simple sum ignores byte order, so swapping two characters goes unnoticed; CRC32 catches it. Neither stops a deliberate attacker, who can recompute the checksum: use an HMAC or signature for that.</p>';
    }
    H.controls(root, [H.btn('Flip one bit', function () { var i = Math.floor(Math.random() * sent.length), b = 1 << Math.floor(Math.random() * 5); recv = sent.slice(0, i) + String.fromCharCode(sent.charCodeAt(i) ^ b) + sent.slice(i + 1); what = 'one bit flipped in transit'; draw(); }, 'primary'), H.btn('Swap two characters', function () { var i = sent.indexOf('1'), j = sent.indexOf('0'); if (i < 0 || j < 0) { i = 0; j = 1; } var a = sent.split(''); var tmp = a[i]; a[i] = a[j]; a[j] = tmp; recv = a.join(''); what = 'two characters swapped'; draw(); }), H.btn('↺ Reset', function () { recv = sent; what = 'No corruption'; draw(); })]);
    draw();
  };

  /* ---------- Batching: latency vs throughput ---------- */
  X.batching = function (root, H) {
    var lam = 2000, b = 32, F = 5, C = 0.02, LINGER = 50;
    var vis = H.el('div');
    var bs = [1, 2, 4, 8, 16, 32, 64, 128, 256];
    slider(H, root, 'Arrival rate:', 100, 6000, 100, lam, function (v) { return v + ' writes/s'; }, function (v) { lam = v; draw(); });
    slider(H, root, 'Max batch size:', 0, 8, 1, 5, function (v) { return bs[v] + ' items'; }, function (v) { b = bs[v]; draw(); });
    root.appendChild(vis);
    function model(bb) {
      var fill = bb / lam * 1000, eff = fill > LINGER ? Math.max(1, lam * LINGER / 1000) : bb, waitAvg = Math.min(fill, LINGER) / 2, flush = F + C * eff;
      var cap = eff / flush * 1000, over = lam > cap;
      return { eff: eff, lat: waitAvg + flush, cap: cap, over: over };
    }
    function draw() {
      var m = model(b), W = 560, Hh = 170;
      var pts = bs.map(function (x, i) { var mm = model(x); return { x: 40 + i * (W - 60) / 8, cap: mm.cap, lat: mm.lat, over: mm.over }; });
      var mc = Math.max.apply(null, pts.map(function (p) { return p.cap; })), ml = Math.max.apply(null, pts.map(function (p) { return p.lat; }));
      var yc = function (v) { return Hh - 25 - v / mc * (Hh - 45); }, yl = function (v) { return Hh - 25 - v / ml * (Hh - 45); };
      var s = '<svg viewBox="0 0 ' + W + ' ' + Hh + '" class="bt-ch"><line x1="40" y1="' + (Hh - 25) + '" x2="' + (W - 20) + '" y2="' + (Hh - 25) + '" class="axis"/>' +
        '<line x1="40" y1="' + yc(lam) + '" x2="' + (W - 20) + '" y2="' + yc(lam) + '" class="dem"/><text x="' + (W - 22) + '" y="' + (yc(lam) - 5) + '" class="demt">your load</text>' +
        '<polyline points="' + pts.map(function (p) { return p.x + ',' + yc(p.cap); }).join(' ') + '" class="capl"/><polyline points="' + pts.map(function (p) { return p.x + ',' + yl(p.lat); }).join(' ') + '" class="latl2"/>' +
        pts.map(function (p, i) { return '<text x="' + p.x + '" y="' + (Hh - 8) + '" class="axt" text-anchor="middle">' + bs[i] + '</text>' + (bs[i] === b ? '<circle cx="' + p.x + '" cy="' + yc(p.cap) + '" r="6" class="mk1"/><circle cx="' + p.x + '" cy="' + yl(p.lat) + '" r="6" class="mk2"/>' : ''); }).join('') + '</svg>';
      vis.innerHTML = s + '<div class="st-leg"><span><i class="lg-cap"></i>max throughput (writes/s)</span><span><i class="lg-lat"></i>average latency</span><span>x-axis: batch size</span></div>' +
        '<div class="hll-stats"><div><small>Items per flush</small><b>' + m.eff.toFixed(1) + '</b></div><div><small>Max throughput</small><b>' + Math.round(m.cap).toLocaleString() + '/s</b></div><div><small>Average latency</small><b>' + (m.over ? '∞' : m.lat.toFixed(1) + ' ms') + '</b></div><div><small>Status</small><b class="' + (m.over ? 'noc' : 'okc') + '">' + (m.over ? 'overloaded: queue grows' : 'keeping up') + '</b></div></div>' +
        '<p class="viz-foot">Each flush costs ' + F + ' ms (an fsync) plus ' + C + ' ms per item; a batch waits at most ' + LINGER + ' ms to fill. Batch size 1 caps you at about ' + Math.round(model(1).cap) + ' writes/s; bigger batches multiply throughput while adding a little latency.</p>';
    }
    draw();
  };

  /* ---------- JWT ---------- */
  X.jwt = function (root, H) {
    var enc = new TextEncoder();
    function b64u(bytes) { var s = ''; bytes.forEach(function (b) { s += String.fromCharCode(b); }); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
    function b64uStr(str) { return b64u(enc.encode(str)); }
    function decode(p) { try { p = p.replace(/-/g, '+').replace(/_/g, '/'); while (p.length % 4) p += '='; return decodeURIComponent(escape(atob(p))); } catch (e) { return '(invalid base64)'; } }
    async function sign(data, secret) { var k = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']); return b64u(new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(data)))); }
    var now = Math.floor(Date.now() / 1000);
    var payload = H.el('textarea', { class: 'vta', rows: 6 }); payload.value = JSON.stringify({ sub: 'user_42', name: 'Zara', role: 'viewer', iat: now, exp: now + 900 }, null, 2);
    var secret = H.el('input', { class: 'vtext', value: 'server-secret-key' });
    var tok = H.el('div', { class: 'jwt-tok' }), res = H.el('div', { class: 'bl-res' });
    var token = '';
    var grid = H.el('div', { class: 'jwt-g' });
    var left = H.el('div'); left.appendChild(H.el('small', {}, 'Payload (claims)')); left.appendChild(payload);
    var right = H.el('div'); right.appendChild(H.el('small', {}, 'Server secret (HS256)')); right.appendChild(secret); right.appendChild(H.el('p', { class: 'viz-foot' }, 'Header: {"alg":"HS256","typ":"JWT"}'));
    grid.appendChild(left); grid.appendChild(right); root.appendChild(grid);
    function show(t) { var p = t.split('.'); tok.innerHTML = '<span class="j1">' + p[0] + '</span>.<span class="j2">' + p[1] + '</span>.<span class="j3">' + (p[2] || '') + '</span>'; }
    if (!(window.crypto && crypto.subtle)) { root.appendChild(H.el('p', { class: 'muted' }, 'This demo needs the Web Crypto API (open the site over HTTPS or localhost).')); return; }
    async function doSign() { try { JSON.parse(payload.value); } catch (e) { res.className = 'bl-res bad'; res.textContent = 'Payload is not valid JSON.'; return; } var h = b64uStr('{"alg":"HS256","typ":"JWT"}'), p = b64uStr(JSON.stringify(JSON.parse(payload.value))); token = h + '.' + p + '.' + await sign(h + '.' + p, secret.value); show(token); res.className = 'bl-res'; res.innerHTML = 'Signed. Anyone can decode the middle part; only the secret holder could produce the last part.'; }
    async function verify() {
      if (!token) return; var p = token.split('.'), expect = await sign(p[0] + '.' + p[1], 'server-secret-key'), claims; try { claims = JSON.parse(decode(p[1])); } catch (e) { claims = {}; }
      var okSig = expect === p[2], expired = claims.exp && claims.exp < Math.floor(Date.now() / 1000);
      res.className = 'bl-res ' + (okSig && !expired ? 'good' : 'warn');
      res.innerHTML = '<b>Server verification</b> (with the real secret <code>server-secret-key</code>): signature ' + (okSig ? '<span class="okc">valid ✓</span>' : '<span class="noc">invalid ✕ → 401 Unauthorized</span>') + '; expiry ' + (claims.exp ? (expired ? '<span class="noc">expired ✕</span>' : '<span class="okc">valid until ' + new Date(claims.exp * 1000).toLocaleTimeString() + '</span>') : 'missing') + '. Decoded claims: <code>' + H.esc(decode(p[1])) + '</code>';
    }
    function tamper() { if (!token) return; var p = token.split('.'), c = JSON.parse(decode(p[1])); c.role = 'admin'; token = p[0] + '.' + b64uStr(JSON.stringify(c)) + '.' + p[2]; show(token); res.className = 'bl-res warn'; res.innerHTML = 'An attacker decoded the payload, changed <code>role</code> to <code>admin</code> and re-encoded it, keeping the old signature. Now press Verify.'; }
    root.appendChild(tok); H.controls(root, [H.btn('Sign token', doSign, 'primary'), H.btn('Tamper: make me admin', tamper), H.btn('Verify on server', verify, 'primary'), H.btn('Expire it', function () { var c = JSON.parse(payload.value); c.exp = Math.floor(Date.now() / 1000) - 60; payload.value = JSON.stringify(c, null, 2); doSign(); })]);
    root.appendChild(res); doSign();
  };

  /* ---------- B-tree ---------- */
  X.btree = function (root, H) {
    var MAX = 3, rootN, events = [], path = [];
    function leaf(n) { return !n.c.length; }
    function ins(n, k) {
      if (n.k.indexOf(k) !== -1) return null;
      if (leaf(n)) { n.k.push(k); n.k.sort(function (a, b) { return a - b; }); }
      else { var i = 0; while (i < n.k.length && k > n.k[i]) i++; var r = ins(n.c[i], k); if (r) { n.k.splice(i, 0, r.mid); n.c.splice(i, 1, r.l, r.r); } }
      if (n.k.length > MAX) { var mid = n.k[2], l = { k: n.k.slice(0, 2), c: n.c.slice(0, 3) }, rr = { k: n.k.slice(3), c: n.c.slice(3) }; events.push('Node [' + n.k.join(', ') + '] overflowed → split; <b>' + mid + '</b> moves up'); return { mid: mid, l: l, r: rr }; }
      return null;
    }
    function insert(k) { events = []; var r = ins(rootN, k); if (r) { rootN = { k: [r.mid], c: [r.l, r.r] }; events.push('Root split: the tree grows one level taller'); } log(H, lg, 'INSERT <b>' + k + '</b>' + (events.length ? ': ' + events.join('; ') : ': fits in its leaf'), events.length ? 'err' : 'ok'); path = []; draw(); }
    function search(k) { path = []; var n = rootN, cmp = 0, found = false; while (n) { path.push(n); var i = 0; while (i < n.k.length && k > n.k[i]) { i++; cmp++; } if (n.k[i] === k) { found = true; cmp++; break; } if (leaf(n)) break; n = n.c[i]; } log(H, lg, 'SEARCH <b>' + k + '</b>: ' + (found ? 'found' : 'not found') + ' after reading ' + path.length + ' node(s) (pages) and ' + cmp + ' key comparison(s)', found ? 'ok' : 'n'); draw(k); }
    var vis = H.el('div'); root.appendChild(vis); var lg = H.el('div', { class: 'viz-log' });
    function draw(hk) {
      var depthOf = function (n) { return leaf(n) ? 1 : 1 + depthOf(n.c[0]); }, D = depthOf(rootN), x = 0, pos = new Map();
      function lay(n, d) { var w = n.k.length * 30 + 12; if (leaf(n)) { pos.set(n, { x: x + w / 2, d: d, w: w }); x += w + 14; } else { n.c.forEach(function (c) { lay(c, d + 1); }); var a = pos.get(n.c[0]), b = pos.get(n.c[n.c.length - 1]); pos.set(n, { x: (a.x + b.x) / 2, d: d, w: w }); } }
      lay(rootN, 0); var W = Math.max(600, x), Hh = D * 70 + 20, s = '<svg viewBox="0 0 ' + W + ' ' + Hh + '" class="bt">';
      pos.forEach(function (p, n) { n.c.forEach(function (c) { var q = pos.get(c); s += '<line x1="' + p.x + '" y1="' + (p.d * 70 + 42) + '" x2="' + q.x + '" y2="' + (q.d * 70 + 18) + '" class="btl"/>'; }); });
      pos.forEach(function (p, n) { var y = p.d * 70 + 16, onP = path.indexOf(n) !== -1; s += '<g class="btn2 ' + (onP ? 'on' : '') + '"><rect x="' + (p.x - p.w / 2) + '" y="' + y + '" width="' + p.w + '" height="28" rx="6"/>' + n.k.map(function (k, i) { return '<text x="' + (p.x - p.w / 2 + 21 + i * 30) + '" y="' + (y + 19) + '" class="' + (k === hk ? 'hk' : '') + '">' + k + '</text>'; }).join('') + '</g>'; });
      vis.innerHTML = s + '</svg><p class="viz-foot">Height: <strong>' + D + '</strong> level(s). Each node holds at most ' + MAX + ' keys (real database pages hold hundreds). Every leaf is at the same depth.</p>';
    }
    var inp = H.el('input', { class: 'vnum', type: 'number', value: 42 });
    var row = H.el('div', { class: 'viz-controls' }); row.appendChild(inp); row.appendChild(H.btn('Insert', function () { insert(+inp.value); }, 'primary')); row.appendChild(H.btn('Search', function () { search(+inp.value); })); root.appendChild(row);
    H.controls(root, [H.btn('Insert random', function () { insert(Math.floor(Math.random() * 99) + 1); }), H.btn('Insert 1–15 in order', function () { rootN = { k: [], c: [] }; lg.innerHTML = ''; var i = 1; (function t() { if (i > 15 || !alive(root)) return; insert(i++); setTimeout(t, 350); })(); }), H.btn('↺ Reset', function () { rootN = { k: [], c: [] }; lg.innerHTML = ''; path = []; draw(); })]);
    root.appendChild(lg);
    rootN = { k: [], c: [] }; events = []; [50, 20, 80, 10, 30, 60, 90, 25, 70].forEach(function (k) { var r = ins(rootN, k); if (r) rootN = { k: [r.mid], c: [r.l, r.r] }; }); draw();
    log(H, lg, 'Insert keys and watch nodes split. Try inserting 1–15 in order: the tree only ever grows at the right edge.');
  };

  /* ---------- Deadlocks ---------- */
  X.deadlock = function (root, H) {
    var S = {
      dead: [
        { h: { A: 'T1' }, w: {}, t: 'T1: UPDATE accounts SET bal = bal - 50 WHERE id = \'A\'', n: 'T1 locks row A.' },
        { h: { A: 'T1', B: 'T2' }, w: {}, t: 'T2: UPDATE accounts SET bal = bal - 20 WHERE id = \'B\'', n: 'T2 locks row B.' },
        { h: { A: 'T1', B: 'T2' }, w: { T1: 'B' }, t: 'T1: UPDATE … WHERE id = \'B\'', n: 'T1 needs B, which T2 holds: T1 waits.', k: 'wait' },
        { h: { A: 'T1', B: 'T2' }, w: { T1: 'B', T2: 'A' }, t: 'T2: UPDATE … WHERE id = \'A\'', n: 'T2 needs A, which T1 holds. The wait-for graph now has a cycle: T1 → T2 → T1. Neither can ever proceed.', k: 'err', cyc: true },
        { h: { A: 'T1' }, w: {}, ab: 'T2', t: 'DB: ERROR: deadlock detected (T2 aborted)', n: 'After deadlock_timeout (1 s), Postgres finds the cycle and aborts one victim. T2 rolls back and releases B.', k: 'err' },
        { h: { A: 'T1', B: 'T1' }, w: {}, ab: 'T2', t: 'T1: (unblocks) … COMMIT', n: 'T1 gets B and commits. The application must retry T2.', k: 'ok' }],
      ordered: [
        { h: { A: 'T1' }, w: {}, t: 'T1: lock A (lowest id first)', n: 'Both transactions agree to lock rows in id order: A before B.' },
        { h: { A: 'T1' }, w: { T2: 'A' }, t: 'T2: lock A', n: 'T2 also starts with A and simply waits. It holds nothing, so no cycle is possible.', k: 'wait' },
        { h: { A: 'T1', B: 'T1' }, w: { T2: 'A' }, t: 'T1: lock B; COMMIT', n: 'T1 takes B and commits, releasing both locks.', k: 'ok' },
        { h: { A: 'T2', B: 'T2' }, w: {}, t: 'T2: lock A, lock B; COMMIT', n: 'T2 proceeds. Same work, no deadlock, no retries.', k: 'ok' }] };
    var sc = 'dead', i = 0; var vis = H.el('div'); root.appendChild(vis);
    function draw() {
      var st = S[sc], s = i ? st[i - 1] : { h: {}, w: {} };
      var pos = { T1: [110, 60], T2: [110, 190], A: [460, 60], B: [460, 190] };
      var g = '<svg viewBox="0 0 600 250" class="dl"><defs><marker id="dla' + root.dataset.uid + '" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="currentColor"/></marker></defs>';
      Object.keys(s.h).forEach(function (r) { var a = pos[r], b = pos[s.h[r]]; g += '<line x1="' + (a[0] - 55) + '" y1="' + a[1] + '" x2="' + (b[0] + 55) + '" y2="' + b[1] + '" class="hold" marker-end="url(#dla' + root.dataset.uid + ')"/><text x="' + ((a[0] + b[0]) / 2) + '" y="' + ((a[1] + b[1]) / 2 - 6) + '" class="dlt">held by</text>'; });
      Object.keys(s.w).forEach(function (tx) { var a = pos[tx], b = pos[s.w[tx]]; g += '<line x1="' + (a[0] + 55) + '" y1="' + (a[1] + 12) + '" x2="' + (b[0] - 55) + '" y2="' + (b[1] + 12) + '" class="waitl ' + (s.cyc ? 'cyc' : '') + '" marker-end="url(#dla' + root.dataset.uid + ')"/><text x="' + ((a[0] + b[0]) / 2) + '" y="' + ((a[1] + b[1]) / 2 + 26) + '" class="dlt w">waits for</text>'; });
      ['T1', 'T2'].forEach(function (t) { var p = pos[t]; g += '<g class="dln tx ' + (s.ab === t ? 'ab' : '') + '"><rect x="' + (p[0] - 55) + '" y="' + (p[1] - 22) + '" width="110" height="44" rx="22"/><text x="' + p[0] + '" y="' + (p[1] + 5) + '">' + t + (s.ab === t ? ' (aborted)' : '') + '</text></g>'; });
      ['A', 'B'].forEach(function (r) { var p = pos[r]; g += '<g class="dln row"><rect x="' + (p[0] - 55) + '" y="' + (p[1] - 22) + '" width="110" height="44" rx="6"/><text x="' + p[0] + '" y="' + (p[1] + 5) + '">row ' + r + '</text></g>'; });
      g += '</svg>';
      vis.innerHTML = g + '<div class="viz-caption ' + (s.k === 'err' ? 'c-err' : s.k === 'ok' ? 'c-ok' : '') + '">' + (i ? '<span class="cap-n">' + i + '</span><span><code>' + H.esc(s.t) + '</code><br>' + s.n + '</span>' : '<span class="muted">Two transfers run at once: T1 moves money A→B, T2 moves money B→A. Press Next step.</span>') + '</div>';
    }
    H.controls(root, [H.sel([['dead', 'Scenario: opposite lock order (deadlock)'], ['ordered', 'Scenario: consistent lock order']], function (v) { sc = v; i = 0; draw(); }), H.btn('Next step ›', function () { if (i < S[sc].length) i++; draw(); }, 'primary'), H.btn('↺ Reset', function () { i = 0; draw(); })]);
    draw();
  };

  /* ---------- Pagination ---------- */
  X.pagination = function (root, H) {
    var mode = 'offset', list, pages, off, cursor, next, orig;
    function reset() { list = []; for (var i = 120; i > 100; i--) list.push(i); orig = list.slice(); pages = []; off = 0; cursor = null; next = 121; draw(); }
    var vis = H.el('div'); root.appendChild(vis);
    function fetch() {
      var res, q;
      if (mode === 'offset') { res = list.slice(off, off + 5); q = 'SELECT * FROM posts ORDER BY id DESC LIMIT 5 OFFSET ' + off; off += 5; }
      else { res = list.filter(function (id) { return cursor === null || id < cursor; }).slice(0, 5); q = 'SELECT * FROM posts ' + (cursor === null ? '' : 'WHERE id &lt; ' + cursor + ' ') + 'ORDER BY id DESC LIMIT 5'; if (res.length) cursor = res[res.length - 1]; }
      pages.push({ ids: res, q: q }); draw();
    }
    function draw() {
      var seenCount = {}; pages.forEach(function (p) { p.ids.forEach(function (id) { seenCount[id] = (seenCount[id] || 0) + 1; }); });
      var seen = Object.keys(seenCount).map(Number), minSeen = Math.min.apply(null, seen), dup = seen.filter(function (id) { return seenCount[id] > 1; }).length;
      var skipped = orig.filter(function (id) { return list.indexOf(id) !== -1 && id >= minSeen && !seenCount[id]; });
      vis.innerHTML = '<div class="pg"><div class="pg-feed"><h5>Feed (newest first)</h5>' + list.map(function (id) { var c = seenCount[id], cls = id > 120 ? 'new' : c > 1 ? 'dup' : c ? 'seen' : skipped.indexOf(id) !== -1 ? 'skip' : ''; return '<span class="' + cls + '">#' + id + '</span>'; }).join('') + '</div><div class="pg-pages"><h5>Pages the client received</h5>' + (pages.length ? pages.map(function (p, i) { return '<div class="pg-p"><small>Page ' + (i + 1) + ': <code>' + p.q + '</code></small><div>' + p.ids.map(function (id) { return '<span class="' + (seenCount[id] > 1 ? 'dup' : 'seen') + '">#' + id + '</span>'; }).join('') + '</div></div>'; }).join('') : '<p class="muted">No pages yet.</p>') + '</div></div>' +
        '<p class="viz-foot"><span class="pgk seen">seen</span> <span class="pgk dup">seen twice (duplicate)</span> <span class="pgk skip">never shown (skipped)</span> <span class="pgk new">posted after you started</span> — duplicates: <strong>' + dup + '</strong>, skipped: <strong>' + skipped.length + '</strong>.</p>';
    }
    H.controls(root, [H.sel([['offset', 'Offset pagination'], ['cursor', 'Cursor (keyset) pagination']], function (v) { mode = v; reset(); }), H.btn('Load next page', fetch, 'primary'), H.btn('New post arrives', function () { list.unshift(next++); draw(); }), H.btn('A seen post is deleted', function () { var s = pages.length ? pages[0].ids.filter(function (id) { return list.indexOf(id) !== -1; }) : []; var v = s.length ? s[0] : list[0]; list.splice(list.indexOf(v), 1); draw(); }), H.btn('↺ Reset', reset)]);
    reset();
    root.appendChild(H.el('p', { class: 'viz-foot' }, 'Try: load page 1, add two new posts, load page 2 (duplicates under offset). Reset, load page 1, delete a seen post, load page 2 (a skipped post). Repeat with cursor pagination.'));
  };

  /* ---------- Log compaction ---------- */
  X.compaction = function (root, H) {
    var recs, off, SEG = 6, keys = ['user:1', 'user:2', 'user:3', 'cart:9'], vn;
    function reset() { recs = []; off = 0; vn = {}; for (var i = 0; i < 14; i++) add(); draw(); }
    function add(tomb) { var k = keys[Math.floor(Math.random() * keys.length)]; vn[k] = (vn[k] || 0) + 1; recs.push({ o: off++, k: k, v: tomb ? null : 'v' + vn[k], seg: null }); }
    var vis = H.el('div'); root.appendChild(vis); var lg = H.el('div', { class: 'viz-log' });
    function segments() { var segs = [], cur = []; recs.forEach(function (r) { cur.push(r); }); var closed = [], active; var n = recs.length, activeStart = Math.floor((off - 1) / SEG) * SEG; recs.forEach(function (r) { if (r.o >= activeStart) return; var idx = r.cleaned ? -1 : Math.floor(r.o / SEG); (closed[idx + 1] = closed[idx + 1] || []).push(r); }); active = recs.filter(function (r) { return r.o >= activeStart; }); return { closed: closed.filter(Boolean), active: active }; }
    function compact() {
      var sg = segments(), latest = {}; recs.forEach(function (r) { if (sg.active.indexOf(r) === -1) latest[r.k] = r.o; });
      var before = recs.length, closedRecs = [].concat.apply([], sg.closed), removed = 0, tombsDropped = 0;
      recs = recs.filter(function (r) { if (sg.active.indexOf(r) !== -1) return true; if (latest[r.k] !== r.o) { removed++; return false; } if (r.v === null && r.cleaned) { tombsDropped++; return false; } return true; });
      recs.forEach(function (r) { if (sg.active.indexOf(r) === -1) r.cleaned = true; });
      log(H, lg, 'Compacted closed segments: removed ' + removed + ' record(s) superseded by a newer value for the same key' + (tombsDropped ? ' and ' + tombsDropped + ' old tombstone(s)' : '') + '. Offsets are unchanged, so the cleaned segment has gaps. The active segment is never compacted.', 'ok'); draw();
    }
    function cell(r) { return '<span class="' + (r.v === null ? 'tomb' : '') + '"><small>' + r.o + '</small><b>' + r.k + '</b>' + (r.v === null ? 'null' : r.v) + '</span>'; }
    function draw() {
      var sg = segments(), state = {}; recs.forEach(function (r) { if (r.v === null) delete state[r.k]; else state[r.k] = r.v; });
      vis.innerHTML = '<div class="cp">' + sg.closed.map(function (s) { return '<div class="cp-seg ' + (s[0] && s[0].cleaned ? 'clean' : '') + '"><h5>' + (s[0] && s[0].cleaned ? 'Cleaned segment' : 'Closed segment') + '</h5><div>' + s.map(cell).join('') + '</div></div>'; }).join('') + '<div class="cp-seg active"><h5>Active segment (writes go here)</h5><div>' + sg.active.map(cell).join('') + '</div></div></div><p class="viz-foot">Current state a new consumer rebuilds by reading the log: <code>' + H.esc(JSON.stringify(state)) + '</code> · records stored: <strong>' + recs.length + '</strong> (offsets written: ' + off + ')</p>';
    }
    H.controls(root, [H.btn('Append update', function () { add(); draw(); }, 'primary'), H.btn('Append 6 updates', function () { for (var i = 0; i < 6; i++) add(); draw(); }), H.btn('Delete a key (tombstone)', function () { add(true); draw(); }), H.btn('Compact', compact, 'primary'), H.btn('↺ Reset', function () { lg.innerHTML = ''; reset(); })]);
    root.appendChild(lg); reset();
  };

  /* ---------- Split brain ---------- */
  X.splitbrain = function (root, H) {
    var mode = 'two', nodes, part = false, wn = 0;
    var vis = H.el('div'); root.appendChild(vis); var lg = H.el('div', { class: 'viz-log' });
    function reset() { nodes = (mode === 'two' ? ['A', 'B'] : ['A', 'B', 'C']).map(function (n, i) { return { n: n, role: i ? 'follower' : 'leader', data: ['x=0'] }; }); part = false; wn = 0; lg.innerHTML = ''; log(H, lg, mode === 'two' ? 'Two nodes: A is primary, B is standby.' : 'Three nodes: A is leader. A majority is 2 of 3.'); draw(); }
    function side(n) { return n.n === 'A' ? 'L' : 'R'; }
    function partition() {
      if (part) return; part = true;
      if (mode === 'two') { nodes[1].role = 'leader'; log(H, lg, 'Network cut between A and B. B stops hearing A and promotes itself. A cannot hear B either, so it keeps acting as primary. <b>Two primaries.</b>', 'err'); }
      else { nodes[0].role = 'stepped down'; nodes[1].role = 'leader'; log(H, lg, 'Network cut: A is alone (1 of 3, no majority) so it steps down and rejects writes. B and C (2 of 3) elect B as leader.', 'ok'); }
      draw();
    }
    function write(s) {
      var leader = nodes.filter(function (n) { return side(n) === s && n.role === 'leader'; })[0];
      var v = 'x=' + (++wn);
      if (!leader) { log(H, lg, 'Write ' + v + ' to the ' + (s === 'L' ? 'left (A)' : 'right') + ' side rejected: no leader with a quorum there.', 'ok'); return draw(); }
      nodes.forEach(function (n) { if (!part || side(n) === s) n.data.push(v); });
      log(H, lg, 'Write <b>' + v + '</b> accepted by ' + leader.n + (part ? ' (only its side of the partition sees it)' : ' and replicated'), part && mode === 'two' ? 'err' : 'ok'); draw();
    }
    function heal() {
      if (!part) return; part = false;
      if (mode === 'two') { var a = nodes[0].data, b = nodes[1].data, lost = a.filter(function (x) { return b.indexOf(x) === -1; }); nodes[0].data = b.slice(); nodes[0].role = 'follower'; log(H, lg, 'Network healed. The nodes have diverged; B is kept as primary and A’s writes <b>' + (lost.join(', ') || '(none)') + '</b> are discarded. ' + (lost.length ? 'Acknowledged data was lost.' : ''), lost.length ? 'err' : 'ok'); }
      else { nodes[0].data = nodes[1].data.slice(); nodes[0].role = 'follower'; log(H, lg, 'Network healed. A rejoins as a follower and copies the log from B. No conflicting writes were ever accepted.', 'ok'); }
      draw();
    }
    function draw() {
      vis.innerHTML = '<div class="sb">' + nodes.map(function (n, i) { return (part && i === 1 ? '<div class="sb-cut">✂ partition</div>' : '') + '<div class="sb-n ' + n.role.replace(' ', '-') + '"><b>Node ' + n.n + '</b><em>' + n.role + '</em><code>' + n.data.join(' → ') + '</code></div>'; }).join('') + '</div>';
    }
    H.controls(root, [H.sel([['two', '2 nodes, no quorum'], ['three', '3 nodes, majority quorum']], function (v) { mode = v; reset(); }), H.btn('Cut the network', partition, 'primary'), H.btn('Write via left side (A)', function () { write('L'); }), H.btn('Write via right side', function () { write('R'); }), H.btn('Heal', heal, 'primary')]);
    root.appendChild(lg); reset();
  };

  /* ---------- Phi accrual ---------- */
  X.phi = function (root, H) {
    var jitter = 150, thr = 8, hist = [], last = 0, next = 1000, t = 0, dead = false, hiccup = false, series = [], beats = [], fpPhi = 0, fpFix = 0, susPhi = false, susFix = false, timer;
    function erf(x) { var s = x < 0 ? -1 : 1; x = Math.abs(x); var a1 = 0.254829592, a2 = -0.284496736, a3 = 1.421413741, a4 = -1.453152027, a5 = 1.061405429, p = 0.3275911, tt = 1 / (1 + p * x); return s * (1 - (((((a5 * tt + a4) * tt) + a3) * tt + a2) * tt + a1) * tt * Math.exp(-x * x)); }
    function gauss() { return Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random()); }
    function phi(el) { if (hist.length < 3) return 0; var m = hist.reduce(function (a, b) { return a + b; }, 0) / hist.length, sd = Math.max(60, Math.sqrt(hist.reduce(function (a, b) { return a + (b - m) * (b - m); }, 0) / hist.length)); var p = 1 - 0.5 * (1 + erf((el - m) / (sd * Math.SQRT2))); return Math.min(16, -Math.log10(Math.max(p, 1e-16))); }
    var vis = H.el('div');
    slider(H, root, 'Network jitter:', 0, 450, 50, jitter, function (v) { return '±' + v + ' ms'; }, function (v) { jitter = v; });
    slider(H, root, 'Phi threshold:', 1, 12, 1, thr, function (v) { return v + ''; }, function (v) { thr = v; });
    root.appendChild(vis);
    for (var i = 0; i < 12; i++) hist.push(1000 + gauss() * jitter);
    function tick() {
      t += 100;
      if (!dead && t >= next) { var iv = t - last; if (last) { hist.push(iv); if (hist.length > 30) hist.shift(); } last = t; beats.push(t); next = t + Math.max(150, 1000 + gauss() * jitter) + (hiccup ? 2500 : 0); hiccup = false; }
      var el = t - last, p = phi(el), sp = p > thr, sf = el > 3000;
      if (sp && !susPhi && !dead) fpPhi++; if (sf && !susFix && !dead) fpFix++;
      susPhi = sp; susFix = sf;
      series.push({ t: t, p: p }); if (series.length > 150) series.shift(); beats = beats.filter(function (b) { return b > t - 15000; });
      draw(el, p);
    }
    function draw(el, p) {
      var W = 600, Hh = 170, x = function (tt) { return 30 + (tt - (t - 15000)) / 15000 * (W - 40); }, y = function (v) { return Hh - 20 - v / 16 * (Hh - 35); };
      var s = '<svg viewBox="0 0 ' + W + ' ' + Hh + '" class="phi"><line x1="30" y1="' + (Hh - 20) + '" x2="' + (W - 10) + '" y2="' + (Hh - 20) + '" class="axis"/><line x1="30" y1="' + y(thr) + '" x2="' + (W - 10) + '" y2="' + y(thr) + '" class="thr"/><text x="34" y="' + (y(thr) - 5) + '" class="thrt">threshold φ = ' + thr + '</text>' +
        beats.map(function (b) { return '<line x1="' + x(b) + '" y1="' + (Hh - 26) + '" x2="' + x(b) + '" y2="' + (Hh - 14) + '" class="beat"/>'; }).join('') +
        '<polyline points="' + series.map(function (q) { return x(q.t) + ',' + y(q.p); }).join(' ') + '" class="phil"/><text x="' + (W - 12) + '" y="' + (Hh - 4) + '" class="axt" text-anchor="end">now</text><text x="30" y="' + (Hh - 4) + '" class="axt">15 s ago</text></svg>';
      vis.innerHTML = s + '<div class="hll-stats"><div><small>Since last heartbeat</small><b>' + ((el || 0) / 1000).toFixed(1) + ' s</b></div><div><small>φ detector</small><b class="' + (susPhi ? 'noc' : 'okc') + '">φ = ' + (p || 0).toFixed(1) + (susPhi ? ' suspect' : ' alive') + '</b></div><div><small>Fixed 3 s timeout</small><b class="' + (susFix ? 'noc' : 'okc') + '">' + (susFix ? 'suspect' : 'alive') + '</b></div><div><small>False alarms (φ / fixed)</small><b>' + fpPhi + ' / ' + fpFix + '</b></div></div><p class="viz-foot">Ticks at the bottom are heartbeats (normally every ~1 s). φ rises the longer a heartbeat is overdue, relative to how irregular heartbeats have been recently. Raise the jitter, then trigger a hiccup: compare false alarms. Kill the node to see detection time.</p>';
    }
    H.controls(root, [H.btn('Kill node', function () { dead = true; }, 'primary'), H.btn('Revive', function () { dead = false; last = t; next = t + 1000; }), H.btn('Network hiccup (+2.5 s)', function () { hiccup = true; })]);
    H.onVisible(root, function () { timer = setInterval(function () { if (!alive(root)) return clearInterval(timer); tick(); }, 100); });
    draw(0, 0);
  };

  /* ---------- Power of two choices ---------- */
  X.p2c = function (root, H) {
    var n = 20, m = 400, seed = 1;
    var vis = H.el('div');
    slider(H, root, 'Requests:', 100, 3000, 100, m, function (v) { return v + ' to ' + n + ' servers'; }, function (v) { m = v; draw(); });
    root.appendChild(vis);
    function run(strat) { var r = H.rng(seed * 97 + 13), L = new Array(n).fill(0); for (var i = 0; i < m; i++) { var c; if (strat === 'rand') c = Math.floor(r() * n); else if (strat === 'two') { var a = Math.floor(r() * n), b = Math.floor(r() * n); c = L[a] <= L[b] ? a : b; } else { c = 0; for (var j = 1; j < n; j++) if (L[j] < L[c]) c = j; } L[c]++; } return L; }
    function draw() {
      var avg = m / n, html = '<div class="p2">';
      var res = [['rand', 'Random'], ['two', 'Power of two choices'], ['best', 'Least loaded (global knowledge)']].map(function (s) { return [s, run(s[0])]; });
      var mx = Math.max.apply(null, res.map(function (x) { return Math.max.apply(null, x[1]); }));
      res.forEach(function (x) { var L = x[1], top = Math.max.apply(null, L); html += '<div class="p2-c"><h5>' + x[0][1] + '</h5><div class="p2-bars">' + L.map(function (v) { return '<i style="height:' + (v / mx * 100) + '%" class="' + (v === top && top > Math.min.apply(null, L) ? 'top' : '') + '"></i>'; }).join('') + '<span class="avg" style="bottom:' + (avg / mx * 100) + '%"></span></div><p>Busiest server: <b>' + top + '</b> (average ' + avg.toFixed(0) + ', <b class="' + (top - avg > avg * 0.25 ? 'noc' : 'okc') + '">+' + (top - avg).toFixed(0) + '</b>)</p></div>'; });
      vis.innerHTML = html + '</div><p class="viz-foot">The dashed line is the average load. Random placement leaves some servers far busier than average; asking just two random servers and picking the less busy one nearly matches perfect global knowledge.</p>';
    }
    H.controls(root, [H.btn('Run again with new randomness', function () { seed++; draw(); }, 'primary')]);
    draw();
  };

  /* ---------- Backpressure ---------- */
  X.backpressure = function (root, H) {
    var P = 80, Cc = 50, mode = 'unbounded', q = 0, CAP = 100, OOM = 1500, stats, hist = [], timer, acc = 0, accC = 0;
    function reset() { q = 0; hist = []; stats = { prod: 0, cons: 0, drop: 0, crashes: 0, blocked: 0 }; }
    var vis = H.el('div');
    slider(H, root, 'Producer rate:', 10, 200, 10, P, function (v) { return v + ' msg/s (consumer: ' + Cc + '/s)'; }, function (v) { P = v; });
    root.appendChild(vis);
    function tick() {
      acc += P / 10; accC += Cc / 10;
      while (acc >= 1) { acc--; if (mode === 'unbounded') { q++; stats.prod++; } else if (q < CAP) { q++; stats.prod++; } else if (mode === 'drop') { stats.drop++; stats.prod++; } else { stats.blocked++; } }
      while (accC >= 1) { accC--; if (q > 0) { q--; stats.cons++; } }
      if (mode === 'unbounded' && q > OOM) { stats.crashes++; stats.drop += q; q = 0; }
      hist.push(q); if (hist.length > 120) hist.shift(); draw();
    }
    function draw() {
      var W = 600, Hh = 140, mx = mode === 'unbounded' ? OOM : CAP * 1.3, x = function (i) { return 30 + i * (W - 40) / 119; }, y = function (v) { return Hh - 18 - Math.min(v, mx) / mx * (Hh - 30); };
      var s = '<svg viewBox="0 0 ' + W + ' ' + Hh + '" class="bp"><line x1="30" y1="' + (Hh - 18) + '" x2="' + (W - 10) + '" y2="' + (Hh - 18) + '" class="axis"/><line x1="30" y1="' + y(mode === 'unbounded' ? OOM : CAP) + '" x2="' + (W - 10) + '" y2="' + y(mode === 'unbounded' ? OOM : CAP) + '" class="lim"/><text x="34" y="' + (y(mode === 'unbounded' ? OOM : CAP) - 5) + '" class="limt">' + (mode === 'unbounded' ? 'memory limit (process killed)' : 'queue bound = ' + CAP) + '</text><polyline points="' + hist.map(function (v, i) { return x(i) + ',' + y(v); }).join(' ') + '" class="ql"/></svg>';
      var lat = q / Cc;
      vis.innerHTML = s + '<div class="hll-stats"><div><small>Queue length</small><b>' + q + '</b></div><div><small>Wait for a new message</small><b class="' + (lat > 5 ? 'noc' : 'okc') + '">' + lat.toFixed(1) + ' s</b></div><div><small>' + (mode === 'block' ? 'Producer slowed (blocked sends)' : 'Dropped / lost') + '</small><b>' + (mode === 'block' ? stats.blocked : stats.drop) + '</b></div><div><small>Crashes (out of memory)</small><b class="' + (stats.crashes ? 'noc' : '') + '">' + stats.crashes + '</b></div></div><p class="viz-foot">' + (mode === 'unbounded' ? 'An unbounded queue hides overload: latency grows without limit, then the process runs out of memory and everything queued is lost.' : mode === 'block' ? 'Backpressure: when the queue is full the producer must wait, so it is slowed to the consumer’s pace. Nothing is lost and latency stays bounded.' : 'Load shedding: when the queue is full, new messages are dropped. Latency stays bounded; completeness is sacrificed.') + '</p>';
    }
    H.controls(root, [H.sel([['unbounded', 'Unbounded queue'], ['block', 'Bounded queue + block producer'], ['drop', 'Bounded queue + drop new messages']], function (v) { mode = v; reset(); })]);
    reset(); draw(); H.onVisible(root, function () { timer = setInterval(function () { if (!alive(root)) return clearInterval(timer); tick(); }, 100); });
  };
})();
