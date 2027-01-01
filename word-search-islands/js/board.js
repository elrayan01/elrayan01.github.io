/* Word Search Islands - grid canvas: layout, drawing, touch/mouse selection */
(function (global) {
  'use strict';
  var E = global.WSI_ENGINE;

  var B = {
    canvas: null,
    ctx: null,
    board: null,
    found: {},          // word -> { cells, at }
    sel: [],
    anchor: null,
    dragging: false,
    hint: null,         // { word, cells, until }
    size: 0,            // css px of the square
    cell: 0,
    dpr: 1,
    palette: null,
    raf: 0,
    onFound: null,
    onComplete: null,
    onTick: null,
    onMiss: null
  };

  var ANG = { E: 0, SE: Math.PI / 4, S: Math.PI / 2, SW: 3 * Math.PI / 4, W: Math.PI, NW: -3 * Math.PI / 4, N: -Math.PI / 2, NE: -Math.PI / 4 };
  var DIRS = E.DIRS;
  var DIR_ORDER = E.DIR_ORDER;

  function init(canvas) {
    B.canvas = canvas;
    B.ctx = canvas.getContext('2d');
    canvas.addEventListener('pointerdown', onDown, { passive: false });
    canvas.addEventListener('pointermove', onMove, { passive: false });
    canvas.addEventListener('pointerup', onUp, { passive: false });
    canvas.addEventListener('pointercancel', onUp, { passive: false });
    canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  }

  function setPalette(p) { B.palette = p; }

  function setBoard(board, solvedWords) {
    B.board = board;
    B.found = {};
    B.sel = [];
    B.anchor = null;
    B.dragging = false;
    B.hint = null;
    (solvedWords || []).forEach(function (w) {
      var p = board.placements.filter(function (x) { return x.word === w; })[0];
      if (p) B.found[w] = { cells: p.cells, at: 0 };
    });
    layout();
  }

  function layout() {
    if (!B.board || !B.canvas) return;
    var stage = B.canvas.parentElement;
    var w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    var s = Math.floor(Math.min(w, h)) - 1;
    if (s < 140) s = Math.max(120, Math.min(w, h));
    B.size = s;
    B.cell = s / B.board.size;
    B.dpr = Math.min(global.devicePixelRatio || 1, 3);
    B.canvas.style.width = s + 'px';
    B.canvas.style.height = s + 'px';
    B.canvas.width = Math.round(s * B.dpr);
    B.canvas.height = Math.round(s * B.dpr);
    B.ctx.setTransform(B.dpr, 0, 0, B.dpr, 0, 0);
    render();
  }

  function center(r, c) {
    return { x: (c + 0.5) * B.cell, y: (r + 0.5) * B.cell };
  }

  function rr(ctx, x, y, w, h, rad) {
    var r = Math.min(rad, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function render() {
    var ctx = B.ctx, b = B.board;
    if (!ctx || !b) return;
    var cell = B.cell, size = b.size, p = B.palette;
    var now = (global.performance && performance.now) ? performance.now() : Date.now();
    ctx.clearRect(0, 0, B.size, B.size);

    // tiles + letters
    for (var r = 0; r < size; r++) {
      for (var c = 0; c < size; c++) {
        var x = c * cell, y = r * cell;
        var gap = Math.max(1, cell * 0.055);
        rr(ctx, x + gap, y + gap, cell - gap * 2, cell - gap * 2, cell * 0.2);
        ctx.fillStyle = ((r + c) % 2 === 0) ? p.tile : p.tile2;
        ctx.fill();
        ctx.fillStyle = p.letter;
        ctx.font = '600 ' + Math.round(cell * 0.52) + 'px Georgia, "Times New Roman", serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(b.grid[r][c], x + cell / 2, y + cell / 2 + cell * 0.03);
      }
    }

    // hint pulse
    if (B.hint) {
      if (now > B.hint.until) {
        B.hint = null;
      } else {
        var ph = 0.5 + 0.5 * Math.sin(now / 220);
        ctx.save();
        // wash the hinted cells
        B.hint.cells.forEach(function (cl) {
          var x = cl.c * cell, y = cl.r * cell, gap = Math.max(1, cell * 0.055);
          rr(ctx, x + gap, y + gap, cell - gap * 2, cell - gap * 2, cell * 0.2);
          ctx.fillStyle = hexA(p.accent, 0.16 + 0.24 * ph);
          ctx.fill();
        });
        // dark under-stroke, then the accent line on top so it reads on light tiles
        var path = function () {
          ctx.beginPath();
          B.hint.cells.forEach(function (cl, i) {
            var pt = center(cl.r, cl.c);
            if (i === 0) ctx.moveTo(pt.x, pt.y); else ctx.lineTo(pt.x, pt.y);
          });
        };
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        path();
        ctx.strokeStyle = 'rgba(18,30,40,.30)';
        ctx.lineWidth = Math.max(4, cell * 0.26);
        ctx.stroke();
        path();
        ctx.strokeStyle = hexA(p.accent, 0.75 + 0.25 * ph);
        ctx.lineWidth = Math.max(2.5, cell * 0.13);
        ctx.stroke();
        ctx.restore();
      }
    }

    // found words
    Object.keys(B.found).forEach(function (w) {
      var f = B.found[w];
      var grow = f.at ? Math.min(1, (now - f.at) / 260) : 1;
      drawLine(ctx, f.cells, p.accent, cell, grow, 0.95);
    });

    // live selection
    if (B.sel.length) {
      ctx.save();
      B.sel.forEach(function (cl) {
        var x = cl.c * cell, y = cl.r * cell;
        var gap = Math.max(1, cell * 0.055);
        rr(ctx, x + gap, y + gap, cell - gap * 2, cell - gap * 2, cell * 0.2);
        ctx.fillStyle = hexA(p.accent, 0.3);
        ctx.fill();
      });
      ctx.restore();
      drawLine(ctx, B.sel, p.accent, cell, 1, 0.55);
    }
  }

  function drawLine(ctx, cells, color, cell, grow, alpha) {
    if (!cells || cells.length < 2) return;
    var a = center(cells[0].r, cells[0].c);
    var z = center(cells[cells.length - 1].r, cells[cells.length - 1].c);
    var ex = a.x + (z.x - a.x) * grow;
    var ey = a.y + (z.y - a.y) * grow;
    ctx.save();
    ctx.strokeStyle = hexA(color, alpha);
    ctx.lineWidth = Math.max(2, cell * 0.16);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(ex, ey);
    ctx.stroke();
    if (grow >= 1) {
      ctx.fillStyle = hexA(color, alpha);
      [a, z].forEach(function (pt) {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, Math.max(1.5, cell * 0.09), 0, Math.PI * 2);
        ctx.fill();
      });
    }
    ctx.restore();
  }

  function hexA(hex, a) {
    var h = hex.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }

  function cellFromEvent(e) {
    var rect = B.canvas.getBoundingClientRect();
    var x = e.clientX - rect.left;
    var y = e.clientY - rect.top;
    var c = Math.floor(x / B.cell);
    var r = Math.floor(y / B.cell);
    if (r < 0 || c < 0 || r >= B.board.size || c >= B.board.size) return null;
    return { r: r, c: c };
  }

  function maxSteps(dir, r, c) {
    var d = DIRS[dir];
    var n = 0;
    while (true) {
      var rr2 = r + d[0] * (n + 1), cc = c + d[1] * (n + 1);
      if (rr2 < 0 || rr2 >= B.board.size || cc < 0 || cc >= B.board.size) break;
      n++;
      if (n > B.board.size) break;
    }
    return n;
  }

  function computeSelection(clientX, clientY) {
    var a = B.anchor;
    if (!a) return [];
    var rect = B.canvas.getBoundingClientRect();
    var ac = center(a.r, a.c);
    var dx = (clientX - rect.left - ac.x) / B.cell;
    var dy = (clientY - rect.top - ac.y) / B.cell;
    if (Math.hypot(dx, dy) < 0.5) return [{ r: a.r, c: a.c }];
    var ang = Math.atan2(dy, dx);
    var best = 'E', bestd = 1e9;
    for (var i = 0; i < DIR_ORDER.length; i++) {
      var dk = DIR_ORDER[i];
      var da = Math.abs(normAngle(ang - ANG[dk]));
      if (da < bestd) { bestd = da; best = dk; }
    }
    var u = DIRS[best];
    var proj = dx * u[1] + dy * u[0];
    var steps = Math.round(proj);
    if (steps < 0) steps = 0;
    var mx = maxSteps(best, a.r, a.c);
    if (steps > mx) steps = mx;
    var out = [];
    for (var s = 0; s <= steps; s++) out.push({ r: a.r + u[0] * s, c: a.c + u[1] * s });
    return out;
  }

  function normAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  function wordFor(cells) {
    if (!B.board || cells.length < 3) return null;
    var s = '', rev = '';
    for (var i = 0; i < cells.length; i++) s += B.board.grid[cells[i].r][cells[i].c];
    rev = s.split('').reverse().join('');
    var hit = null;
    B.board.placements.forEach(function (p) {
      if (B.found[p.word]) return;
      if (p.word === s || p.word === rev) hit = p.word;
    });
    return hit;
  }

  function commit() {
    var w = wordFor(B.sel);
    if (!w) return false;
    var cells = B.sel.slice();
    B.found[w] = { cells: cells, at: (global.performance ? performance.now() : Date.now()) };
    B.sel = [];
    B.anchor = null;
    B.dragging = false;
    if (B.onFound) B.onFound(w, B.found[w].cells);
    startLoop();
    var done = Object.keys(B.found).length >= B.board.placements.length;
    if (done && B.onComplete) {
      setTimeout(function () { B.onComplete(); }, 320);
    }
    return true;
  }

  function onDown(e) {
    if (!B.board) return;
    var cl = cellFromEvent(e);
    if (!cl) return;
    e.preventDefault();
    try { B.canvas.setPointerCapture(e.pointerId); } catch (err) {}
    B.anchor = cl;
    B.sel = [cl];
    B.dragging = true;
    B.hint = null;
    if (B.onTick) B.onTick();
    render();
    startLoop();
  }

  function onMove(e) {
    if (!B.dragging || !B.anchor) return;
    e.preventDefault();
    B.sel = computeSelection(e.clientX, e.clientY);
    render();
    if (wordFor(B.sel)) commit();
  }

  function onUp(e) {
    if (!B.dragging) return;
    e.preventDefault();
    // the finger can lift without a final move event: settle the selection here
    if (B.anchor) B.sel = computeSelection(e.clientX, e.clientY);
    var ok = commit();
    if (!ok) {
      if (B.sel.length > 2 && B.onMiss) B.onMiss();
      B.sel = [];
      B.anchor = null;
      B.dragging = false;
      render();
    }
  }

  function startLoop() {
    if (B.raf) return;
    var tick = function () {
      B.raf = 0;
      render();
      var now = (global.performance ? performance.now() : Date.now());
      var busy = B.dragging || !!B.hint;
      Object.keys(B.found).forEach(function (w) { if (B.found[w].at && now - B.found[w].at < 300) busy = true; });
      if (busy) B.raf = global.requestAnimationFrame(tick);
    };
    B.raf = global.requestAnimationFrame(tick);
  }

  function showHint(word) {
    if (!B.board) return false;
    var p = B.board.placements.filter(function (x) { return x.word === word; })[0];
    if (!p) return false;
    B.hint = { word: word, cells: p.cells, until: (global.performance ? performance.now() : Date.now()) + 3200 };
    startLoop();
    return true;
  }

  function resize() { layout(); }

  // expose the live state object itself so callbacks and state stay one thing
  B.init = init;
  B.setPalette = setPalette;
  B.setBoard = setBoard;
  B.render = render;
  B.resize = resize;
  B.showHint = showHint;
  B.state = B;
  global.WSI_BOARD = B;
})(typeof window !== 'undefined' ? window : globalThis);
