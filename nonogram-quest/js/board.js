/* Nonogram Quest - the grid: drawing and touch/mouse painting */
(function () {
  var NQ = window.NQ;

  var C = {
    panel: '#fffdf7',
    panelEdge: '#e6d8bb',
    cell: '#fffdf7',
    line: '#dccfb3',
    lineBold: '#b6a483',
    fill: '#3a2f27',
    fillEdge: '#2b221b',
    mark: '#b7a68a',
    clue: '#4a3f33',
    clueDone: '#c8bca4',
    band: 'rgba(120,96,60,0.10)'
  };

  function Board(canvas, stage) {
    this.canvas = canvas;
    this.stage = stage;
    this.ctx = canvas.getContext('2d');
    this.puzzle = null;
    this.cells = null;
    this.cell = 20;
    this.gridX = 0;
    this.gridY = 0;
    this.W = 1;
    this.H = 1;
    this.active = null;
    this.handlers = {};
    this.stroke = null;
    this.bindPointer();
  }

  Board.prototype.set = function (p, cells) {
    this.puzzle = p;
    this.cells = cells;
    this.active = null;
    this.resize();
  };

  Board.prototype.resize = function () {
    if (!this.puzzle) return;
    var rect = this.stage.getBoundingClientRect();
    var W = Math.max(140, Math.floor(rect.width));
    var H = Math.max(140, Math.floor(rect.height));
    var p = this.puzzle;
    var cols = p.w + p.rowClueMax;
    var rows = p.h + p.colClueMax;
    var cell = Math.floor(Math.min((W - 12) / cols, (H - 12) / rows));
    cell = Math.max(9, cell);
    var cw = cols * cell, ch = rows * cell;
    this.cell = cell;
    this.gridX = Math.floor((W - cw) / 2) + p.rowClueMax * cell;
    this.gridY = Math.floor((H - ch) / 2) + p.colClueMax * cell;
    this.panelX = this.gridX - p.rowClueMax * cell;
    this.panelY = this.gridY - p.colClueMax * cell;
    this.panelW = cw;
    this.panelH = ch;

    var dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    this.W = W; this.H = H;
    this.canvas.width = Math.round(W * dpr);
    this.canvas.height = Math.round(H * dpr);
    this.canvas.style.width = W + 'px';
    this.canvas.style.height = H + 'px';
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.draw();
  };

  function roundRect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  Board.prototype.draw = function () {
    var p = this.puzzle;
    if (!p) return;
    var ctx = this.ctx, cell = this.cell, r, c, i;
    var gx = this.gridX, gy = this.gridY;

    ctx.clearRect(0, 0, this.W, this.H);

    /* panel behind clues and grid */
    ctx.fillStyle = C.panel;
    ctx.strokeStyle = C.panelEdge;
    ctx.lineWidth = 1;
    roundRect(ctx, this.panelX - 4.5, this.panelY - 4.5, this.panelW + 9, this.panelH + 9, Math.max(6, cell * 0.5));
    ctx.fill();
    ctx.stroke();

    /* active band */
    if (this.active) {
      ctx.fillStyle = C.band;
      ctx.fillRect(gx, gy + this.active.r * cell, p.w * cell, cell);
      ctx.fillRect(gx + this.active.c * cell, gy, cell, p.h * cell);
    }

    /* cells */
    for (r = 0; r < p.h; r++) {
      for (c = 0; c < p.w; c++) {
        var v = this.cells[r * p.w + c];
        var x = gx + c * cell, y = gy + r * cell;
        ctx.fillStyle = C.cell;
        ctx.fillRect(x, y, cell, cell);
        if (v === 1) {
          ctx.fillStyle = C.fill;
          var pad = Math.max(0.5, cell * 0.06);
          roundRect(ctx, x + pad, y + pad, cell - pad * 2, cell - pad * 2, Math.max(1, cell * 0.16));
          ctx.fill();
        } else if (v === 2) {
          ctx.strokeStyle = C.mark;
          ctx.lineWidth = Math.max(1.2, cell * 0.11);
          ctx.lineCap = 'round';
          var m = cell * 0.28;
          ctx.beginPath();
          ctx.moveTo(x + m, y + m); ctx.lineTo(x + cell - m, y + cell - m);
          ctx.moveTo(x + cell - m, y + m); ctx.lineTo(x + m, y + cell - m);
          ctx.stroke();
        }
      }
    }

    /* grid lines */
    for (c = 0; c <= p.w; c++) {
      var bold = c % 5 === 0;
      ctx.strokeStyle = bold ? C.lineBold : C.line;
      ctx.lineWidth = bold ? 1.6 : 1;
      var lx = Math.round(gx + c * cell) + 0.5;
      ctx.beginPath(); ctx.moveTo(lx, gy); ctx.lineTo(lx, gy + p.h * cell); ctx.stroke();
    }
    for (r = 0; r <= p.h; r++) {
      var boldR = r % 5 === 0;
      ctx.strokeStyle = boldR ? C.lineBold : C.line;
      ctx.lineWidth = boldR ? 1.6 : 1;
      var ly = Math.round(gy + r * cell) + 0.5;
      ctx.beginPath(); ctx.moveTo(gx, ly); ctx.lineTo(gx + p.w * cell, ly); ctx.stroke();
    }

    /* clues */
    ctx.textBaseline = 'middle';
    for (r = 0; r < p.h; r++) {
      var rc = p.rowClues[r];
      var done = NQ.rowDone(p, this.cells, r);
      ctx.fillStyle = done ? C.clueDone : C.clue;
      ctx.textAlign = 'center';
      for (i = 0; i < rc.length; i++) {
        var n = rc[i];
        var fs = Math.round(cell * (n > 9 ? 0.44 : 0.58));
        ctx.font = '600 ' + fs + 'px -apple-system, "Segoe UI", Roboto, system-ui, sans-serif';
        var cx = gx - (rc.length - i) * cell + cell / 2;
        ctx.fillText(String(n), cx, gy + r * cell + cell / 2 + 0.5);
      }
    }
    for (c = 0; c < p.w; c++) {
      var cc = p.colClues[c];
      var doneC = NQ.colDone(p, this.cells, c);
      ctx.fillStyle = doneC ? C.clueDone : C.clue;
      ctx.textAlign = 'center';
      for (i = 0; i < cc.length; i++) {
        var n2 = cc[i];
        var fs2 = Math.round(cell * (n2 > 9 ? 0.44 : 0.58));
        ctx.font = '600 ' + fs2 + 'px -apple-system, "Segoe UI", Roboto, system-ui, sans-serif';
        var cy = gy - (cc.length - i) * cell + cell / 2;
        ctx.fillText(String(n2), gx + c * cell + cell / 2, cy + 0.5);
      }
    }
  };

  /* ---------- painting ---------- */
  Board.prototype.cellAt = function (clientX, clientY) {
    var rect = this.canvas.getBoundingClientRect();
    var x = clientX - rect.left, y = clientY - rect.top;
    var c = Math.floor((x - this.gridX) / this.cell);
    var r = Math.floor((y - this.gridY) / this.cell);
    if (c < 0 || r < 0 || c >= this.puzzle.w || r >= this.puzzle.h) return null;
    return { r: r, c: c };
  };

  Board.prototype.paint = function (r, c, value) {
    var i = r * this.puzzle.w + c;
    if (this.cells[i] === value) return false;
    this.stroke.push({ i: i, prev: this.cells[i] });
    this.cells[i] = value;
    return true;
  };

  Board.prototype.bindPointer = function () {
    var self = this;
    var dragging = false;
    var mode = 0;
    var last = null;

    function start(e) {
      if (!self.puzzle) return;
      var hit = self.cellAt(e.clientX, e.clientY);
      if (!hit) return;
      dragging = true;
      last = hit;
      self.stroke = [];
      var cur = self.cells[hit.r * self.puzzle.w + hit.c];
      var tool = self.handlers.tool ? self.handlers.tool() : 'fill';
      var want = tool === 'mark' ? 2 : 1;
      mode = cur === want ? 0 : want;
      self.active = { r: hit.r, c: hit.c };
      self.paint(hit.r, hit.c, mode);
      self.draw();
      if (self.handlers.onPaint) self.handlers.onPaint(mode);
      if (e.pointerId != null && self.canvas.setPointerCapture) {
        try { self.canvas.setPointerCapture(e.pointerId); } catch (err) {}
      }
      e.preventDefault();
    }

    function move(e) {
      if (!dragging) return;
      var hit = self.cellAt(e.clientX, e.clientY);
      if (!hit) return;
      var changed = false;
      if (last && hit.r === last.r) {
        var from = Math.min(last.c, hit.c), to = Math.max(last.c, hit.c);
        for (var c = from; c <= to; c++) if (self.paint(hit.r, c, mode)) changed = true;
      } else if (last && hit.c === last.c) {
        var fromR = Math.min(last.r, hit.r), toR = Math.max(last.r, hit.r);
        for (var r = fromR; r <= toR; r++) if (self.paint(r, hit.c, mode)) changed = true;
      } else if (self.paint(hit.r, hit.c, mode)) {
        changed = true;
      }
      last = hit;
      self.active = { r: hit.r, c: hit.c };
      if (changed) {
        self.draw();
        if (self.handlers.onPaint) self.handlers.onPaint(mode);
      } else {
        self.draw();
      }
      e.preventDefault();
    }

    function end(e) {
      if (!dragging) return;
      dragging = false;
      self.active = null;
      var stroke = self.stroke || [];
      self.stroke = null;
      self.draw();
      if (stroke.length && self.handlers.onStrokeEnd) self.handlers.onStrokeEnd(stroke);
    }

    this.canvas.addEventListener('pointerdown', start, { passive: false });
    this.canvas.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    this.canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  };

  Board.prototype.redraw = function () { this.draw(); };

  NQ.Board = Board;
})();
