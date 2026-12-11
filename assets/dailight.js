/*
 * Dailight: draws a river for a piece of work and names its type.
 *
 * A piece of work is five stages: ideas, research, code, visuals, words.
 * Ideas, research and words are the main stem: every piece has them.
 * Code and visuals are tributaries: they are drawn only when the piece has them.
 * Each stage has a role for the AI, 0 to 4, or null if the work has no such stage:
 *   0 unseen · 1 advised · 2 edited · 3 co-made · 4 made
 *
 * Markup:
 *   <div data-river="0,4,4,4,0"></div>            the small mark
 *   <div data-river="0,4,4,4,0" data-full></div>  the river with labels
 *   <span data-type="0,4,4,4,0"></span>           the type name, e.g. "Its code, my words"
 *   <div data-legend></div>                       the depth legend
 *   <div data-typology></div>                     one card per type
 *   <div data-time="2520,360,540,4300"></div>     time ring: seconds writing, prompting, Claude working, editor open
 *   <div data-tokens="48,160099,1045836,30157,3.98" data-model="Claude Fable 5.2"></div>
 *                                                 tokens: new in, cache writes, cache reads, out, list-price dollars
 * Use "n" for a stage the work does not have: data-river="0,0,n,n,1".
 * Four values are read as the earlier order (ideas, code, figures, words), with research not recorded.
 */
(function () {
  var NS = 'http://www.w3.org/2000/svg';
  var DEPTH = ['#f0e6c0', '#bfe0cf', '#7cc4d1', '#3d93c4', '#1f4f9c'];
  var BANK = '#a8a18a', INK = '#1d1d1b', MUTED = '#66655f', RULE = '#dcd8cc', PAPER = '#fbfaf6';
  var STAGES = ['Ideas', 'Research', 'Code', 'Visuals', 'Words'];
  var MAIN = [0, 1, 4], TRIBS = [2, 3];
  var ROLES = ['unseen', 'advised', 'edited', 'co-made', 'made'];
  var ROLE_NOTES = ['never saw it', 'commented', 'changed a draft', 'back and forth', 'made it'];
  var SANS = '-apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif';

  var W = 1080, H = 384, X0 = 70, X1 = 790, MID = 160;
  var BOUNDS = [0, 300, 552, W];           // where one reach of the main stem hands over to the next
  var CENTERS = [185, 350, 672];           // label positions for ideas, research, words
  var REPORT_X = 890;
  // Tributaries: a source, two control points, and the x where each meets the main stem.
  var TRIB = {
    2: { p: [[286, 22], [352, 26], [384, 112]], join: 412, label: [274, 24] },      // code, from the north bank
    3: { p: [[470, 302], [528, 298], [546, 204]], join: 566, label: [458, 300] }    // visuals, from the south bank
  };
  var uid = 0;

  // ---- The typology. First rule that matches wins. ----
  var TYPES = [
    { name: 'All mine', eg: [0, 0, null, null, 0], rule: 'No model saw any of it.' },
    { name: 'My words, its ear', eg: [0, 0, null, null, 1], rule: 'AI read it and commented. Every change was made by hand.' },
    { name: 'My words, its scissors', eg: [0, 0, null, null, 2], rule: 'AI cut and tightened a draft that was already written.' },
    { name: 'Its code, my words', eg: [0, 0, 4, 4, 0], rule: 'AI built the code and visuals. The telling stayed human.' },
    { name: 'My code, its words', eg: [0, 0, 0, 1, 4], rule: 'The analysis was done by hand. AI wrote it up.' },
    { name: 'My idea, its build', eg: [0, 4, 4, 4, 3], rule: 'The question is human. Most of what follows is AI.' },
    { name: 'Our idea, its build', eg: [3, 4, 4, 4, 4], rule: 'AI was in the room when the idea took shape, then built it.' },
    { name: 'All its', eg: [4, 4, 4, 4, 4], rule: 'AI from the first spring to the sea. A human pressed go and signed it.' },
    { name: 'Mixed water', eg: [1, 2, 3, 0, 2], rule: 'Fits none of the above, until it earns a name.' }
  ];

  // Rivers written before research existed have four values: ideas, code, figures, words.
  function norm(v) { v = v || []; return v.length === 4 ? [v[0], null, v[1], v[2], v[3]] : [0, 1, 2, 3, 4].map(function (i) { return v[i] == null ? null : v[i]; }); }

  // These rules were written for four stages. Research counts toward "all mine" and "all its"; it has no rules of its own yet.
  function classify(v) {
    v = norm(v);
    var present = v.filter(function (x) { return x != null; });
    if (!present.length) return 'Not declared';
    var max = Math.max.apply(null, present), min = Math.min.apply(null, present);
    var making = [v[2], v[3]].filter(function (x) { return x != null; });
    var makeMax = making.length ? Math.max.apply(null, making) : -1;
    var makeMin = making.length ? Math.min.apply(null, making) : -1;
    var ideas = v[0] == null ? 0 : v[0], words = v[4] == null ? -1 : v[4];

    if (max === 0) return 'All mine';
    if (min === 4) return 'All its';
    if (makeMax <= 1 && ideas <= 1) {
      if (words >= 3 && making.length) return 'My code, its words';
      if (words === 2) return 'My words, its scissors';
      if (max === 1) return 'My words, its ear';
    }
    if (makeMin >= 3) {
      if (words <= 2) return ideas <= 1 ? 'Its code, my words' : 'Mixed water';
      return ideas <= 1 ? 'My idea, its build' : 'Our idea, its build';
    }
    return 'Mixed water';
  }

  // ---- Drawing ----
  function el(name, attrs, parent) {
    var e = document.createElementNS(NS, name);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  }
  function smooth(a, b, x) { var t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
  function tt(x) { return (x - X0) / (X1 - X0); }
  // Centreline: drops out of the headwaters, meanders more as it grows, straightens into the delta.
  function cy(x) {
    var t = tt(x), calm = 1 - smooth(0.84, 1, t);
    return MID - 78 * Math.pow(1 - t, 3) + calm * ((14 + 36 * t) * Math.sin(t * 15.5 + 0.6) + 6 * Math.sin(t * 33 + 1.3));
  }
  function ww(x) { return 6 + 34 * Math.pow(tt(x), 0.85); }
  function polar(r, deg) { var a = deg * Math.PI / 180; return [X1 + r * Math.cos(a), MID + r * Math.sin(a)]; }
  function P(p) { return p[0].toFixed(1) + ' ' + p[1].toFixed(1); }
  function roleOf(x) { return x == null ? 'not in this piece' : ROLES[x]; }
  function shown(v) { return [0, 1, 2, 3, 4].filter(function (i) { return MAIN.indexOf(i) >= 0 || v[i] != null; }); }
  function describe(v) {
    v = norm(v);
    return classify(v) + '. ' + shown(v).map(function (i) { return STAGES[i] + ': ' + roleOf(v[i]); }).join('. ') + '.';
  }
  // A band of water along a line of points, as wide as wd(k) at point k.
  function ribbon(pts, wd) {
    var top = [], bot = [];
    pts.forEach(function (p, k) {
      var a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)];
      var dx = b[0] - a[0], dy = b[1] - a[1], n = Math.sqrt(dx * dx + dy * dy) || 1, hw = wd(k) / 2;
      top.push((p[0] + dy / n * hw).toFixed(1) + ' ' + (p[1] - dx / n * hw).toFixed(1));
      bot.push((p[0] - dy / n * hw).toFixed(1) + ' ' + (p[1] + dx / n * hw).toFixed(1));
    });
    return 'M' + top.join(' L') + ' L' + bot.reverse().join(' L') + ' Z';
  }
  function tribPath(i) {
    var t = TRIB[i], a = t.p[0], b = t.p[1], c = t.p[2], d = [t.join, cy(t.join)], pts = [], N = 26;
    for (var k = 0; k <= N; k++) {
      var u = k / N, m = 1 - u;
      pts.push([m * m * m * a[0] + 3 * m * m * u * b[0] + 3 * m * u * u * c[0] + u * u * u * d[0],
                m * m * m * a[1] + 3 * m * m * u * b[1] + 3 * m * u * u * c[1] + u * u * u * d[1]]);
    }
    return ribbon(pts, function (k) { return 5.5 + 11 * Math.pow(k / N, 0.8); });
  }

  function river(v, full) {
    v = norm(v);
    var id = 'dl' + (uid++);
    var s = el('svg', { viewBox: full ? '0 0 ' + W + ' ' + H : '0 6 1000 318', role: 'img', 'aria-label': describe(v) });
    el('title', {}, s).textContent = describe(v);
    var defs = el('defs', {}, s);

    // Dry gravel bed for a main-stem stage the work does not have.
    var pat = el('pattern', { id: id + 'd', width: 7, height: 7, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(28)' }, defs);
    el('rect', { width: 7, height: 7, fill: PAPER }, pat);
    el('circle', { cx: 2, cy: 2, r: 0.9, fill: BANK }, pat);
    el('circle', { cx: 5.5, cy: 5.2, r: 0.6, fill: BANK }, pat);
    var dry = 'url(#' + id + 'd)';
    function paint(x) { return x == null ? dry : DEPTH[x]; }

    // Water colour along the main stem: one colour per reach, blended where they meet.
    var g = el('linearGradient', { id: id, gradientUnits: 'userSpaceOnUse', x1: 0, y1: 0, x2: W, y2: 0 }, defs);
    function stop(x, lv) { el('stop', { offset: x / W, 'stop-color': lv == null ? PAPER : DEPTH[lv] }, g); }
    stop(0, v[MAIN[0]]);
    for (var i = 1; i < 3; i++) { stop(BOUNDS[i] - 16, v[MAIN[i - 1]]); stop(BOUNDS[i] + 16, v[MAIN[i]]); }
    stop(W, v[MAIN[2]]);
    var trunk = 'url(#' + id + ')';

    // The delta plain: the finished report, where the streams come apart again.
    var c0 = polar(196, -46), c1 = polar(196, 46);
    el('path', { d: 'M' + (X1 - 10) + ' ' + MID + ' L' + P(c0) + ' A196 196 0 0 1 ' + P(c1) + ' Z', fill: '#f3efe3' }, s);
    el('path', { d: 'M' + P(c0) + ' A196 196 0 0 1 ' + P(c1), fill: 'none', stroke: BANK, 'stroke-width': 1, 'stroke-dasharray': '2 5', opacity: 0.7 }, s);
    if (full) {
      [[50, 36], [36, 25], [21, 13]].forEach(function (r) {
        el('ellipse', { cx: 36, cy: 74, rx: r[0], ry: r[1], transform: 'rotate(-18 36 74)', fill: 'none', stroke: RULE, 'stroke-width': 1 }, s);
      });
    }

    // Everything that carries water is drawn twice: a bank line, then the water on top.
    var strokes = [];
    var sy = cy(X0);
    [[14, 38, 46, 52, 3.5], [5, 98, 40, 104, 4.5], [26, 142, 54, 120, 3.5]].forEach(function (h) {
      strokes.push({ d: 'M' + h[0] + ' ' + h[1] + ' Q' + h[2] + ' ' + h[3] + ' ' + (X0 + 4) + ' ' + sy.toFixed(1), w: h[4], paint: paint(v[0]) });
    });
    // Delta channels, one per stage the piece has, each splitting once before the coast.
    var chan = shown(v), n = chan.length, spread = n >= 5 ? 36 : n === 4 ? 33 : 25;
    var fan = chan.map(function (_, k) { return -spread + 2 * spread * k / (n - 1); });
    var cw = n >= 5 ? 11.5 : 14, fork = n >= 5 ? 5 : 6.5;
    fan.forEach(function (a, k) {
      var cm = [X1 + 58, MID + 24 * Math.sin(a * Math.PI / 180)], ink = paint(v[chan[k]]);
      strokes.push({ d: 'M' + (X1 - 8) + ' ' + MID + ' Q' + P(cm) + ' ' + P(polar(112, a)), w: cw, paint: ink });
      [-fork, fork].forEach(function (dv) {
        strokes.push({ d: 'M' + P(polar(104, a)) + ' Q' + P(polar(146, a)) + ' ' + P(polar(184, a + dv)), w: cw * 0.54, paint: ink });
      });
    });

    var line = [];
    for (var x = X0; x <= X1; x += 3) line.push([x, cy(x)]);
    var stem = ribbon(line, function (k) { return ww(line[k][0]); });
    var clip = el('clipPath', { id: id + 'c' }, defs);
    el('path', { d: stem }, clip);
    var tribs = TRIBS.filter(function (i) { return v[i] != null; }).map(function (i) { return { i: i, d: tribPath(i) }; });

    strokes.forEach(function (p) { el('path', { d: p.d, fill: 'none', stroke: BANK, 'stroke-width': p.w + 2, 'stroke-linecap': 'round' }, s); });
    tribs.forEach(function (t) { el('path', { d: t.d, fill: BANK, stroke: BANK, 'stroke-width': 2, 'stroke-linejoin': 'round' }, s); });
    el('path', { d: stem, fill: BANK, stroke: BANK, 'stroke-width': 2, 'stroke-linejoin': 'round' }, s);
    el('circle', { cx: X1 - 2, cy: MID, r: ww(X1) / 2 + 0.5, fill: BANK }, s);
    strokes.forEach(function (p) { el('path', { d: p.d, fill: 'none', stroke: p.paint, 'stroke-width': p.w, 'stroke-linecap': 'round' }, s); });
    tribs.forEach(function (t) {
      var w = el('path', { d: t.d, fill: DEPTH[v[t.i]] }, s);
      el('title', {}, w).textContent = STAGES[t.i] + ': ' + roleOf(v[t.i]);
    });
    el('path', { d: stem, fill: trunk }, s);
    for (var q = 0; q < 3; q++) {
      if (v[MAIN[q]] == null) el('rect', { x: BOUNDS[q], y: 0, width: BOUNDS[q + 1] - BOUNDS[q], height: H, fill: dry, 'clip-path': 'url(#' + id + 'c)' }, s);
    }
    // The apex, where the main stem breaks into the delta.
    el('circle', { cx: X1 - 2, cy: MID, r: ww(X1) / 2 - 0.5, fill: paint(v[4]) }, s);

    function label(x, y, text, size, bold, anchor) {
      var t = el('text', { x: x, y: y, 'text-anchor': anchor || 'middle', 'font-size': size, 'font-family': SANS, fill: bold ? INK : MUTED }, s);
      if (bold) { t.setAttribute('font-weight', 600); t.setAttribute('letter-spacing', 1.3); }
      t.textContent = text;
    }
    for (var j = 0; j < 3; j++) {
      var st = MAIN[j];
      if (full) {
        var cx = CENTERS[j];
        el('path', { d: 'M' + cx + ' ' + (cy(cx) + ww(cx) / 2 + 9) + ' V334', stroke: MUTED, 'stroke-width': 0.8, opacity: 0.5 }, s);
        label(cx, 354, STAGES[st].toUpperCase(), 16, true);
        label(cx, 376, v[st] == null ? 'dry' : ROLES[v[st]], 17, false);
      }
      var hit = el('rect', { x: BOUNDS[j], y: cy(CENTERS[j]) - 60, width: (j < 2 ? BOUNDS[j + 1] : X1) - BOUNDS[j], height: 120, fill: 'transparent', 'clip-path': 'url(#' + id + 'c)' }, s);
      el('title', {}, hit).textContent = STAGES[st] + ': ' + roleOf(v[st]);
    }
    if (full) {
      tribs.forEach(function (t) {
        var at = TRIB[t.i].label;
        label(at[0], at[1], STAGES[t.i].toUpperCase(), 16, true, 'end');
        label(at[0], at[1] + 21, ROLES[v[t.i]], 17, false, 'end');
      });
      fan.forEach(function (a, k) { var end = polar(203, a); label(end[0], end[1] + 4.5, STAGES[chan[k]].toLowerCase(), 13.5, false, 'start'); });
      el('path', { d: 'M' + REPORT_X + ' ' + (MID + 96) + ' V334', stroke: MUTED, 'stroke-width': 0.8, opacity: 0.5 }, s);
      label(REPORT_X, 354, 'REPORT', 16, true);
      label(REPORT_X, 376, 'every stream, side by side', 17, false);
    }
    return s;
  }

  // ---- Page helpers ----
  function parse(str) { return str.split(',').map(function (x) { x = x.trim(); return x === 'n' || x === '' ? null : +x; }); }

  function ticks() {
    var tk = document.createElement('div'); tk.className = 'dl-ticks';
    MAIN.map(function (i) { return STAGES[i]; }).concat(['Report']).forEach(function (st, i) {
      var sp = document.createElement('span');
      sp.style.left = ((i < 3 ? [185, 425, 672][i] : REPORT_X) / 1000 * 100) + '%';
      sp.textContent = st; tk.appendChild(sp);
    });
    return tk;
  }

  function legend(node) {
    node.classList.add('dl-legend');
    ROLES.forEach(function (r, i) {
      var d = document.createElement('div'); d.className = 'step' + (i === 4 ? ' last' : '');
      d.innerHTML = '<div class="sw" style="background:' + DEPTH[i] + '"></div><b>' + r.charAt(0).toUpperCase() + r.slice(1) + '</b>' + ROLE_NOTES[i];
      node.appendChild(d);
    });
    var dry = document.createElement('div'); dry.className = 'step dry';
    dry.innerHTML = '<div class="sw"></div><b>Dry reach</b>stage not in this piece';
    node.appendChild(dry);
  }

  function typology(node) {
    node.classList.add('dl-grid');
    TYPES.forEach(function (t) {
      var c = document.createElement('div'); c.className = 'dl-cell';
      var name = document.createElement('div'); name.className = 'dl-type'; name.textContent = t.name; c.appendChild(name);
      c.appendChild(river(t.eg, false));
      c.appendChild(ticks());
      var r = document.createElement('p'); r.className = 'dl-rule'; r.textContent = t.rule; c.appendChild(r);
      node.appendChild(c);
    });
  }

  function init() {
    document.querySelectorAll('[data-river]').forEach(function (n) { n.appendChild(river(parse(n.dataset.river), n.hasAttribute('data-full'))); });
    document.querySelectorAll('[data-type]').forEach(function (n) { n.textContent = classify(parse(n.dataset.type)); });
    document.querySelectorAll('[data-depth]').forEach(function (n) { n.style.background = DEPTH[+n.dataset.depth]; });
    document.querySelectorAll('[data-legend]').forEach(legend);
    document.querySelectorAll('[data-typology]').forEach(typology);
    document.querySelectorAll('[data-time]').forEach(function (n) { n.appendChild(clock(parse(n.dataset.time), { estimated: n.hasAttribute('data-estimated') })); });
    document.querySelectorAll('[data-tokens]').forEach(function (n) { n.appendChild(tokens(parse(n.dataset.tokens), { model: n.dataset.model || '', estimated: n.hasAttribute('data-estimated') })); });
  }

  // ---- Time: who spent how long ----
  // clock([writing, prompting, claude, open], { estimated }) -> a ring and its key.
  // All values are seconds. "open" is how long the author had the editor in front of them;
  // whatever part of it was not typing is drawn dry, like a reach with no water in it.
  var TIME = [
    { label: 'You, writing', color: '#9a6a16' },
    { label: 'You, prompting', color: '#d9a441' },
    { label: 'You, editor open, not typing', color: null },
    { label: 'Claude, working', color: '#1f4f9c' }
  ];
  function span(s) {
    s = Math.round(s);
    if (s < 30) return s ? 'under 1 min' : '0 min';
    var m = Math.round(s / 60);
    return m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min';
  }
  function clock(v, opts) {
    opts = opts || {};
    var w = +v[0] || 0, pr = +v[1] || 0, cl = +v[2] || 0, open = Math.max(+v[3] || 0, w + pr);
    var parts = [w, pr, open - w - pr, cl], total = open + cl;
    var box = document.createElement('div'); box.className = 'dl-clock';
    if (total < 1) { var none = document.createElement('p'); none.className = 'note'; none.textContent = 'No time recorded yet.'; box.appendChild(none); return box; }

    var S = 168, C = S / 2, R1 = 78, R0 = 50, id = 'dlc' + (++uid);
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + S + ' ' + S); svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'Time spent. ' + TIME.map(function (t, i) { return t.label + ': ' + span(parts[i]); }).join('. ') + '.');
    svg.innerHTML = '<defs><pattern id="' + id + '" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="' + PAPER + '"/><circle cx="3" cy="3" r="0.9" fill="' + BANK + '"/></pattern></defs>';

    // Give a sliver its due: anything above zero gets at least four degrees.
    var MIN = 4 * Math.PI / 180, ang = parts.map(function (x) { return x > 0 ? Math.max(MIN, x / total * 2 * Math.PI) : 0; });
    var sum = ang.reduce(function (a, b) { return a + b; }, 0), big = Math.max.apply(null, ang);
    ang = ang.map(function (a) { return a === big ? a - (sum - 2 * Math.PI) : a; });
    var at = -Math.PI / 2;
    function pt(r, a) { return (C + r * Math.cos(a)).toFixed(2) + ' ' + (C + r * Math.sin(a)).toFixed(2); }
    ang.forEach(function (a, i) {
      if (!a) return;
      var a0 = at, a1 = at + Math.min(a, 2 * Math.PI - 0.0001), large = a > Math.PI ? 1 : 0; at += a;
      var path = document.createElementNS(NS, 'path');
      path.setAttribute('d', 'M' + pt(R1, a0) + 'A' + R1 + ' ' + R1 + ' 0 ' + large + ' 1 ' + pt(R1, a1) + 'L' + pt(R0, a1) + 'A' + R0 + ' ' + R0 + ' 0 ' + large + ' 0 ' + pt(R0, a0) + 'Z');
      path.setAttribute('fill', TIME[i].color || 'url(#' + id + ')');
      path.setAttribute('stroke', PAPER); path.setAttribute('stroke-width', '2'); path.setAttribute('stroke-linejoin', 'round');
      var tip = document.createElementNS(NS, 'title'); tip.textContent = TIME[i].label + ': ' + span(parts[i]); path.appendChild(tip);
      svg.appendChild(path);
    });
    var ring = document.createElementNS(NS, 'circle');      // a bank line, so the dry part still has an edge
    ring.setAttribute('cx', C); ring.setAttribute('cy', C); ring.setAttribute('r', R1); ring.setAttribute('fill', 'none'); ring.setAttribute('stroke', BANK); ring.setAttribute('stroke-width', '0.8');
    svg.appendChild(ring);
    function mid(y, text, size, weight, fill) {
      var t = document.createElementNS(NS, 'text'); t.setAttribute('x', C); t.setAttribute('y', y); t.setAttribute('text-anchor', 'middle');
      t.setAttribute('font-family', SANS); t.setAttribute('font-size', size); t.setAttribute('font-weight', weight); t.setAttribute('fill', fill); t.textContent = text; svg.appendChild(t);
    }
    mid(C - 4, span(open), 15, 600, INK); mid(C + 12, 'you', 11, 400, MUTED);
    mid(C + 30, span(cl) + ' Claude', 10.5, 400, MUTED);
    box.appendChild(svg);

    var key = document.createElement('div'); key.className = 'dl-clock-key';
    TIME.forEach(function (t, i) {
      var row = document.createElement('div');
      var sw = document.createElement('i'); if (t.color) sw.style.background = t.color; else sw.className = 'dry';
      var name = document.createElement('span'); name.textContent = t.label;
      var val = document.createElement('b'); val.textContent = span(parts[i]);
      row.appendChild(sw); row.appendChild(name); row.appendChild(val); key.appendChild(row);
    });
    var note = document.createElement('p'); note.className = 'note';
    note.textContent = 'Measured by the editor: typing counts as writing or prompting for 30 seconds after a keystroke.' + (opts.estimated ? ' Time before the editor kept a clock is estimated from the log.' : '');
    key.appendChild(note);
    box.appendChild(key);
    return box;
  }

  // ---- Tokens: how much the model read and wrote, and what that would cost at list price ----
  // tokens([newIn, cacheWrite, cacheRead, out, dollars], { model, estimated }) -> a short table.
  function big(n) { n = +n || 0; return n >= 1e6 ? (n / 1e6).toFixed(n >= 1e7 ? 1 : 2).replace(/\.?0+$/, '') + 'M' : n >= 1e4 ? Math.round(n / 1e3) + 'k' : n >= 1e3 ? (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'k' : String(Math.round(n)); }
  function money(d) { d = +d || 0; return d >= 100 ? '$' + Math.round(d) : d >= 0.995 ? '$' + d.toFixed(2) : d > 0 ? (d < 0.01 ? 'under 1¢' : Math.round(d * 100) + '¢') : '$0'; }
  function tokens(v, opts) {
    opts = opts || {};
    var fresh = (+v[0] || 0) + (+v[1] || 0), reread = +v[2] || 0, out = +v[3] || 0, cost = v[4];
    var box = document.createElement('div'); box.className = 'dl-tokens';
    if (fresh + reread + out < 1) { var none = document.createElement('p'); none.className = 'note'; none.textContent = 'No tokens recorded.'; box.appendChild(none); return box; }
    function cell(value, name, sub) {
      var c = document.createElement('div'); c.className = 'dl-stat';
      var b = document.createElement('b'); b.textContent = value; c.appendChild(b);
      var s = document.createElement('span'); s.textContent = name; c.appendChild(s);
      if (sub) { var m = document.createElement('small'); m.textContent = sub; c.appendChild(m); }
      box.appendChild(c);
    }
    cell(big(fresh + reread), 'tokens in', big(fresh) + ' new, ' + big(reread) + ' re-read');
    cell(big(out), 'tokens out', 'what the model wrote, with its thinking');
    if (cost != null) cell(money(cost), 'at list price', 'what the API would charge' + (opts.model ? ' for ' + opts.model : ''));
    var note = document.createElement('p'); note.className = 'note';
    note.textContent = 'A token is about three-quarters of a word. A model re-reads the whole conversation at every step, which is why far more goes in than comes out.' + (opts.estimated ? ' Counted afterwards from the model\'s own session file.' : '');
    box.appendChild(note);
    return box;
  }

  window.Dailight = { river: river, classify: classify, clock: clock, tokens: tokens, span: span, big: big, money: money, norm: norm, TYPES: TYPES, STAGES: STAGES, MAIN: MAIN, ROLES: ROLES, DEPTH: DEPTH };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
