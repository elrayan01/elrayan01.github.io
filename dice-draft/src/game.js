/* Dice Draft - game shell: layout, state, input, rules glue. */
(function () {
  'use strict';
  var Core = window.DiceDraftCore, Art = window.DiceDraftArt, P = Art.P;
  var LEVELS = 40;
  // One verified seed per level (see tools/gen-levels.js and out/proof.txt).
  var SEEDS = ['dd-0-0','dd-1-0','dd-2-0','dd-3-1','dd-4-1','dd-5-1','dd-6-3','dd-7-4','dd-8-11','dd-9-1','dd-10-7','dd-11-11','dd-12-12','dd-13-7','dd-14-0','dd-15-3','dd-16-6','dd-17-0','dd-18-1','dd-19-9','dd-20-0','dd-21-15','dd-22-18','dd-23-9','dd-24-3','dd-25-5','dd-26-0','dd-27-24','dd-28-1','dd-29-19','dd-30-4','dd-31-14','dd-32-12','dd-33-19','dd-34-7','dd-35-4','dd-36-29','dd-37-261','dd-38-5','dd-39-1'];

  var canvas, ctx, dpr = 1;
  var W = 640, H = 480, VW = 640, VH = 480, S = 1, OX = 0, OY = 0;
  var G = null;             // layout geometry
  var mode = 'menu';        // menu | play | clear | over
  var level = 0;
  var game = null;          // core state
  var anims = [];
  var hover = -1, cursor = -1, now = 0, started = false;
  var shakeT = 0, hintT = 0, placedOrder = [];
  var progress = { unlocked: 0, best: 0 };
  var buttons = [];

  // ---------- persistence ----------
  function loadProgress() {
    try {
      var raw = localStorage.getItem('dd.progress');
      if (raw) {
        var p = JSON.parse(raw);
        if (p && typeof p.unlocked === 'number') progress.unlocked = Math.max(0, Math.min(LEVELS - 1, p.unlocked | 0));
        if (p && typeof p.best === 'number') progress.best = Math.max(0, Math.min(LEVELS, p.best | 0));
      }
    } catch (e) { /* storage blocked: play anyway */ }
  }
  function saveProgress() {
    try { localStorage.setItem('dd.progress', JSON.stringify(progress)); } catch (e) {}
  }

  // ---------- layout ----------
  function layout() {
    var wide = W / H > 1.12;
    VW = wide ? 640 : 360; VH = wide ? 480 : 640;
    S = Math.min(W / VW, H / VH);
    OX = (W - VW * S) / 2; OY = (H - VH * S) / 2;
    if (wide) {
      var cell = 54, gap = 5, bx = 20, by = 86;
      var bs = cell * 6 + gap * 5;
      G = {
        wide: true, cell: cell, gap: gap,
        board: { x: bx, y: by, w: bs, h: bs },
        panel: { x: bx + bs + 18, y: by, w: 640 - (bx + bs + 18) - 20, h: bs },
        queue: [], queueSize: 34, queueGap: 9,
        hint: { x: bx, y: by + bs + 6, w: bs, h: 26 }
      };
      var qx = G.panel.x + 24, qy = G.panel.y + 102;
      for (var i = 0; i < 4; i++) G.queue.push({ x: qx, y: qy + i * (G.queueSize + G.queueGap), s: G.queueSize });
      G.restart = { x: G.panel.x + 22, y: G.panel.y + G.panel.h - 58, w: G.panel.w - 44, h: 42 };
    } else {
      var cell2 = 48, gap2 = 5, bx2 = 23, by2 = 96;
      var bs2 = cell2 * 6 + gap2 * 5;
      G = {
        wide: false, cell: cell2, gap: gap2,
        board: { x: bx2, y: by2, w: bs2, h: bs2 },
        panel: { x: bx2, y: by2 + bs2 + 40, w: bs2, h: 640 - (by2 + bs2 + 40) - 12 },
        queue: [], queueSize: 38, queueGap: 11,
        hint: { x: bx2, y: by2 + bs2 + 8, w: bs2, h: 26 }
      };
      var qx2 = G.panel.x + 14, qy2 = G.panel.y + 62;
      for (var j = 0; j < 4; j++) G.queue.push({ x: qx2 + j * (G.queueSize + G.queueGap), y: qy2, s: G.queueSize });
      G.restart = { x: G.panel.x + G.panel.w - 112, y: G.panel.y + G.panel.h - 46, w: 98, h: 34 };
    }
  }
  function cellRect(c) {
    var r = (c / 6) | 0, col = c % 6;
    return {
      x: G.board.x + col * (G.cell + G.gap),
      y: G.board.y + r * (G.cell + G.gap),
      s: G.cell
    };
  }
  function cellCenter(c) { var r = cellRect(c); return { x: r.x + r.s / 2, y: r.y + r.s / 2 }; }
  function cellAt(vx, vy) {
    var relX = vx - G.board.x, relY = vy - G.board.y;
    if (relX < 0 || relY < 0) return -1;
    var col = Math.floor(relX / (G.cell + G.gap)), row = Math.floor(relY / (G.cell + G.gap));
    if (col < 0 || col > 5 || row < 0 || row > 5) return -1;
    if (relX - col * (G.cell + G.gap) > G.cell) return -1;
    if (relY - row * (G.cell + G.gap) > G.cell) return -1;
    return row * 6 + col;
  }
  function inRect(vx, vy, r) { return r && vx >= r.x && vx <= r.x + r.w && vy >= r.y && vy <= r.y + r.h; }

  // ---------- game flow ----------
  function startLevel(i) {
    level = Math.max(0, Math.min(LEVELS - 1, i));
    var lv = Core.genLevel(SEEDS[level], level, LEVELS);
    game = Core.createState(lv);
    anims = [];
    placedOrder = [];
    hover = -1; cursor = -1;
    mode = 'play';
    if (level === 0) hintT = 5.5;
    if (!started) { started = true; }
    if (window.GP) window.GP.gameStart();
  }
  function legalSet() {
    if (!game) return {};
    var out = {};
    var lm = Core.legalMoves(game);
    for (var i = 0; i < lm.length; i++) out[lm[i]] = true;
    return out;
  }
  function tryPlace(cell) {
    if (mode !== 'play' || !game) return false;
    var before = game.aliveCount;
    var ev = Core.place(game, cell);
    if (!ev) { shakeT = 0.22; return false; }
    placedOrder.push(cell);
    anims.push({ kind: 'die', cell: cell, t: 0 });
    for (var i = 0; i < ev.killed.length; i++) anims.push({ kind: 'death', cell: ev.killed[i].cell, t: 0 });
    if (ev.killed.length && !ev.won && window.GP) window.GP.happy('monster_cleared');
    hover = -1;
    if (ev.won) {
      progress.best = Math.max(progress.best, level + 1);
      progress.unlocked = Math.max(progress.unlocked, Math.min(LEVELS - 1, level + 1));
      saveProgress();
      mode = 'clear';
      anims.push({ kind: 'win', t: 0 });
      if (window.GP) window.GP.happy('level_complete');
    } else if (ev.stuck || Core.legalMoves(game).length === 0) {
      mode = 'over';
      if (window.GP) window.GP.sad('trapped');
    }
    return true;
  }
  function nextLevel() {
    var go = function () { startLevel(level + 1); };
    if (window.GP && level % 3 === 2) { window.GP.interstitial(4200).then(go); }
    else go();
  }
  function retry() {
    var go = function () { startLevel(level); };
    if (window.GP) { window.GP.interstitial(4200).then(go); } else go();
  }

  // ---------- input ----------
  function toVirtual(clientX, clientY) {
    var r = canvas.getBoundingClientRect();
    return { x: (clientX - r.left - OX) / S, y: (clientY - r.top - OY) / S };
  }
  function pointerAt(clientX, clientY, click) {
    var v = toVirtual(clientX, clientY);
    if (mode === 'menu') {
      if (click && inRect(v.x, v.y, menuButton())) { startLevel(Math.min(progress.unlocked, LEVELS - 1)); }
      return;
    }
    if (mode === 'clear') {
      if (click && inRect(v.x, v.y, overlayButton())) nextLevel();
      return;
    }
    if (mode === 'over') {
      if (click && inRect(v.x, v.y, overlayButton())) retry();
      return;
    }
    if (click && inRect(v.x, v.y, G.restart)) { startLevel(level); return; }
    var c = cellAt(v.x, v.y);
    hover = c;
    if (click && c >= 0) tryPlace(c);
  }
  function menuButton() {
    return G && G.wide ? { x: VW / 2 - 100, y: 306, w: 200, h: 56 } : { x: VW / 2 - 92, y: 356, w: 184, h: 54 };
  }
  function overlayButton() {
    return G && G.wide ? { x: VW / 2 - 96, y: 300, w: 192, h: 54 } : { x: VW / 2 - 88, y: 372, w: 176, h: 52 };
  }

  function bindInput() {
    canvas.addEventListener('pointermove', function (e) {
      var v = toVirtual(e.clientX, e.clientY);
      if (mode === 'play') hover = cellAt(v.x, v.y);
      else hover = -1;
      canvas.style.cursor = (mode === 'play' && hover >= 0 && legalSet()[hover]) ? 'pointer' : 'default';
    });
    canvas.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      pointerAt(e.clientX, e.clientY, true);
    });
    canvas.addEventListener('pointerleave', function () { hover = -1; });
    window.addEventListener('keydown', function (e) {
      var k = e.key;
      if (mode === 'menu' && (k === 'Enter' || k === ' ')) { e.preventDefault(); startLevel(Math.min(progress.unlocked, LEVELS - 1)); return; }
      if (mode === 'clear' && (k === 'Enter' || k === ' ')) { e.preventDefault(); nextLevel(); return; }
      if (mode === 'over' && (k === 'Enter' || k === ' ')) { e.preventDefault(); retry(); return; }
      if (mode !== 'play') return;
      if (k === 'r' || k === 'R') { startLevel(level); return; }
      var lm = Core.legalMoves(game);
      if (k === 'ArrowLeft' || k === 'ArrowRight' || k === 'ArrowUp' || k === 'ArrowDown') {
        e.preventDefault();
        if (cursor < 0) cursor = lm.length ? lm[0] : 0;
        else {
          var p = Core.rc(cursor), best = -1, bestD = 1e9;
          for (var i = 0; i < lm.length; i++) {
            var q = Core.rc(lm[i]);
            var dx = q.c - p.c, dy = q.r - p.r;
            var ok = (k === 'ArrowLeft' && dx < 0) || (k === 'ArrowRight' && dx > 0) ||
                     (k === 'ArrowUp' && dy < 0) || (k === 'ArrowDown' && dy > 0);
            if (!ok) continue;
            var d = Math.abs(dx) + Math.abs(dy);
            if (d < bestD) { bestD = d; best = lm[i]; }
          }
          if (best >= 0) cursor = best;
        }
        return;
      }
      if (k === 'Enter' || k === ' ') {
        e.preventDefault();
        var target = cursor >= 0 ? cursor : (lm.length ? lm[0] : -1);
        if (target >= 0) { tryPlace(target); cursor = -1; }
      }
    });
  }

  // ---------- boot ----------
  function resize() {
    var host = document.getElementById('stage');
    W = Math.max(240, host.clientWidth || window.innerWidth);
    H = Math.max(240, host.clientHeight || window.innerHeight);
    dpr = Math.min(3, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    layout();
  }
  function init() {
    canvas = document.getElementById('game');
    ctx = canvas.getContext('2d');
    resize();
    window.addEventListener('resize', function () { resize(); });
    window.addEventListener('orientationchange', function () { setTimeout(resize, 120); });
    loadProgress();
    bindInput();
    if (window.GP) {
      window.GP.loading(20);
      window.GP.onPause(function () { paused = true; });
      window.GP.onResume(function () { paused = false; });
    }
    layout();
    if (window.GP) window.GP.loading(60);
    requestAnimationFrame(loop);
    var boot = document.getElementById('boot');
    if (boot) { boot.classList.add('hide'); setTimeout(function () { boot.parentNode && boot.parentNode.removeChild(boot); }, 400); }
    if (window.GP) { window.GP.loading(100); window.GP.loaded(); }
  }
  var paused = false, last = 0;

  function loop(ts) {
    var dt = last ? Math.min(0.05, (ts - last) / 1000) : 0.016;
    last = ts;
    if (!paused) { now += dt; update(dt); }
    render();
    requestAnimationFrame(loop);
  }
  function update(dt) {
    if (shakeT > 0) shakeT = Math.max(0, shakeT - dt);
    if (hintT > 0) hintT = Math.max(0, hintT - dt);
    for (var i = anims.length - 1; i >= 0; i--) {
      anims[i].t += dt;
      if (anims[i].t > 0.9) anims.splice(i, 1);
    }
  }

  // ---------- rendering ----------
  function setFont(px, weight) {
    ctx.font = (weight || 700) + ' ' + Math.round(px) + 'px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
  }
  function text(str, x, y, px, color, align, weight) {
    setFont(px, weight);
    ctx.fillStyle = color;
    ctx.textAlign = align || 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(str, x, y);
  }
  function spaced(str, x, y, px, color, align, tracking, weight) {
    setFont(px, weight);
    ctx.fillStyle = color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    var total = 0, i;
    for (i = 0; i < str.length; i++) total += ctx.measureText(str[i]).width + tracking;
    total -= tracking;
    var cx = align === 'center' ? x - total / 2 : (align === 'right' ? x - total : x);
    for (i = 0; i < str.length; i++) {
      ctx.fillText(str[i], cx, y);
      cx += ctx.measureText(str[i]).width + tracking;
    }
    return total;
  }

  function render() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    drawBackdrop();
    ctx.save();
    ctx.translate(OX, OY);
    ctx.scale(S, S);
    if (shakeT > 0) {
      var m = shakeT * 9;
      ctx.translate(Math.sin(now * 90) * m, Math.cos(now * 77) * m * 0.6);
    }
    if (mode === 'menu') drawMenu();
    else { drawHeader(); drawBoard(); drawPanel(); }
    if (mode === 'clear') drawClear();
    if (mode === 'over') drawOver();
    ctx.restore();
  }

  function drawBackdrop() {
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#12172A');
    g.addColorStop(0.55, P.ink);
    g.addColorStop(1, '#090C16');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    var r = Math.max(W, H) * 0.7;
    var rg = ctx.createRadialGradient(W * 0.5, H * 0.34, 0, W * 0.5, H * 0.34, r);
    rg.addColorStop(0, 'rgba(124,95,176,0.18)');
    rg.addColorStop(1, 'rgba(124,95,176,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, W, H);
  }

  function panelBox(x, y, w, h, r) {
    ctx.save();
    ctx.fillStyle = 'rgba(8,10,20,0.45)';
    Art.roundRect(ctx, x + 3, y + 5, w, h, r);
    ctx.fill();
    ctx.fillStyle = P.panel;
    Art.roundRect(ctx, x, y, w, h, r);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }

  function drawHeader() {
    var y = G.wide ? 34 : 38;
    spaced('DICE DRAFT', G.wide ? 22 : VW / 2, y, G.wide ? 20 : 19, P.ivory, G.wide ? 'left' : 'center', 3.2, 800);
    if (G.wide) {
      text('LEVEL ' + (level + 1) + ' / ' + LEVELS, VW - 22, y, 15, P.amber, 'right', 700);
      text('dice never move', 22, y + 22, 11.5, 'rgba(143,151,190,0.85)', 'left', 500);
    } else {
      text('LEVEL ' + (level + 1) + ' / ' + LEVELS, VW / 2, y + 24, 13, P.amber, 'center', 700);
    }
  }

  function drawBoard() {
    var b = G.board;
    panelBox(b.x - 10, b.y - 10, b.w + 20, b.h + 20, 18);
    var legal = legalSet();
    var lm = Core.legalMoves(game);
    var i, c;
    for (c = 0; c < 36; c++) {
      var r = cellRect(c);
      var alt = (((c / 6) | 0) + (c % 6)) % 2 === 0;
      Art.drawCell(ctx, r.x, r.y, r.s, { alt: alt, legal: !!legal[c] && !game.filled[c], hot: hover === c || cursor === c });
    }
    // path line through the dice already placed
    if (placedOrder.length > 1) {
      var pts = [];
      for (i = 0; i < placedOrder.length; i++) pts.push(cellCenter(placedOrder[i]));
      Art.drawPath(ctx, pts, G.cell);
    }
    // dice
    for (i = 0; i < placedOrder.length; i++) {
      c = placedOrder[i];
      var rc = cellRect(c), pad = rc.s * 0.10;
      var pop = 1;
      for (var a = 0; a < anims.length; a++) {
        if (anims[a].kind === 'die' && anims[a].cell === c) {
          var k = Math.min(1, anims[a].t / 0.18);
          pop = 1 + (1 - k) * 0.28;
        }
      }
      var sz = (rc.s - pad * 2) * pop;
      var off = (rc.s - sz) / 2;
      Art.drawDie(ctx, rc.x + off, rc.y + off, sz, game.dice[i], {});
    }
    // monsters
    for (i = 0; i < game.mon.length; i++) {
      var m = game.mon[i];
      var mr = cellRect(m.cell);
      var fade = 1, scale = 1, dead = !m.alive;
      for (var a2 = 0; a2 < anims.length; a2++) {
        if (anims[a2].kind === 'death' && anims[a2].cell === m.cell) {
          var kk = Math.min(1, anims[a2].t / 0.42);
          fade = 1 - kk; scale = 1 + kk * 0.25;
        }
      }
      if (dead && fade <= 0.02) continue;
      var stuck = m.alive && !canReach(m);
      Art.drawMonster(ctx, mr.x, mr.y, mr.s, m, {
        dead: dead, fade: fade, scale: scale, t: now,
        progress: m.alive ? Math.min(1, m.sum / m.value) : 1,
        danger: stuck
      });
    }
    // ghost preview of the die you are about to commit
    if (mode === 'play' && hover >= 0 && legal[hover]) {
      var hr = cellRect(hover), hp = hr.s * 0.10;
      Art.drawDie(ctx, hr.x + hp, hr.y + hp, hr.s - hp * 2, game.dice[game.placed], { alpha: 0.45, flat: true });
    }
    if (mode === 'play' && level === 0 && hintT > 0) {
      var msg = game.placed === 0 ? 'Tap any empty tile to drop the first die' : 'Each new die must touch the last one';
      var alpha = Math.min(1, hintT) * 0.9;
      ctx.save();
      ctx.globalAlpha = alpha;
      var hh = G.hint;
      ctx.fillStyle = 'rgba(91,217,168,0.12)';
      Art.roundRect(ctx, hh.x, hh.y, hh.w, hh.h, 13);
      ctx.fill();
      text(msg, hh.x + hh.w / 2, hh.y + hh.h / 2 + 1, 12, P.mint, 'center', 600);
      ctx.restore();
    }
  }

  function canReach(m) {
    var nb = Core.neighbors(m.cell);
    for (var i = 0; i < nb.length; i++) if (!Core.occupied(game, nb[i])) return true;
    return false;
  }

  function drawQueue(x, y, size, gap, vertical) {
    var q = Core.nextDice(game, 4);
    for (var i = 0; i < 4; i++) {
      var dx = vertical ? x : x + i * (size + gap);
      var dy = vertical ? y + i * (size + gap) : y;
      if (i === 0) {
        ctx.save();
        ctx.strokeStyle = P.amber;
        ctx.lineWidth = 2.5;
        Art.roundRect(ctx, dx - 5, dy - 5, size + 10, size + 10, size * 0.34);
        ctx.stroke();
        ctx.restore();
      }
      Art.drawDie(ctx, dx, dy, size, q[i], { dim: i > 0, flat: false });
    }
  }

  function drawPanel() {
    var p = G.panel;
    panelBox(p.x, p.y, p.w, p.h, 16);
    var left = game.aliveCount;
    if (G.wide) {
      text('MONSTERS', p.x + 20, p.y + 26, 10.5, P.lav, 'left', 700);
      text('DICE', p.x + 118, p.y + 26, 10.5, P.lav, 'left', 700);
      text(String(left), p.x + 20, p.y + 52, 28, left ? P.coral : P.mint, 'left', 800);
      text(String(game.placed), p.x + 118, p.y + 52, 28, P.ivory, 'left', 800);
      spaced('NEXT UP', p.x + 24, p.y + 88, 10.5, P.lav, 'left', 2, 700);
      drawQueue(G.queue[0].x, G.queue[0].y, G.queueSize, G.queueGap, true);
      drawButton(G.restart, 'RESTART', false);
    } else {
      text('MONSTERS', p.x + 16, p.y + 24, 10, P.lav, 'left', 700);
      text(String(left), p.x + 16, p.y + 46, 22, left ? P.coral : P.mint, 'left', 800);
      text('DICE', p.x + 108, p.y + 24, 10, P.lav, 'left', 700);
      text(String(game.placed), p.x + 108, p.y + 46, 22, P.ivory, 'left', 800);
      spaced('NEXT', p.x + 178, p.y + 24, 10, P.lav, 'left', 1.6, 700);
      drawQueue(G.queue[0].x, G.queue[0].y, G.queueSize, G.queueGap, false);
      drawButton(G.restart, 'RESTART', false);
    }
  }

  function drawButton(r, label, primary) {
    ctx.save();
    var g = ctx.createLinearGradient(r.x, r.y, r.x, r.y + r.h);
    if (primary) { g.addColorStop(0, P.amber); g.addColorStop(1, P.amberD); }
    else { g.addColorStop(0, P.panel2); g.addColorStop(1, '#1A2137'); }
    ctx.fillStyle = g;
    Art.roundRect(ctx, r.x, r.y, r.w, r.h, Math.min(14, r.h / 2));
    ctx.fill();
    ctx.strokeStyle = primary ? 'rgba(255,255,255,0.35)' : 'rgba(255,255,255,0.10)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    spaced(label, r.x + r.w / 2, r.y + r.h / 2 + 1, Math.min(14, r.h * 0.34), primary ? '#241A05' : P.ivory, 'center', 1.6, 800);
    ctx.restore();
  }

  function drawMenu() {
    var cy = G.wide ? 112 : 128;
    spaced('DICE DRAFT', VW / 2, cy, G.wide ? 44 : 38, P.ivory, 'center', 6, 800);
    text('Roll dice onto a grid of monsters.', VW / 2, cy + 34, 14, P.lav, 'center', 500);
    text('Every die stays where it lands.', VW / 2, cy + 54, 14, P.lav, 'center', 500);
    // decorative trio
    var by = cy + 74, s = G.wide ? 54 : 50;
    var trio = [
      { k: 'mon', v: 5, x: VW / 2 - s * 1.6 },
      { k: 'die', v: 4, x: VW / 2 - s * 0.5 },
      { k: 'die', v: 3, x: VW / 2 + s * 0.6 },
      { k: 'mon', v: 4, x: VW / 2 + s * 1.7 }
    ];
    for (var i = 0; i < trio.length; i++) {
      var t = trio[i];
      if (t.k === 'mon') Art.drawMonster(ctx, t.x, by, s, { value: t.v, sum: 0 }, { progress: 0, t: now });
      else Art.drawDie(ctx, t.x, by, s, t.v, {});
    }
    text('Dice land in a chain. A monster dies when the dice', VW / 2, by + s + 34, 12, 'rgba(143,151,190,0.95)', 'center', 500);
    text('around it add up to its number.', VW / 2, by + s + 52, 12, 'rgba(143,151,190,0.95)', 'center', 500);
    var btn = menuButton();
    drawButton(btn, 'PLAY', true);
    var unlocked = Math.min(LEVELS, progress.unlocked + 1);
    text(unlocked > 1 ? 'Resume at level ' + unlocked : 'Level 1 of ' + LEVELS, VW / 2, btn.y + btn.h + 26, 12.5, 'rgba(143,151,190,0.9)', 'center', 600);
  }

  function dimOverlay(a) {
    ctx.fillStyle = 'rgba(9,12,22,' + a + ')';
    ctx.fillRect(0, 0, VW, VH);
  }
  function overlayCard(h, title, sub, color) {
    var w = Math.min(VW - 40, 380), x = VW / 2 - w / 2, y = G.wide ? 168 : 214;
    panelBox(x, y, w, h, 18);
    spaced(title, VW / 2, y + 46, G.wide ? 28 : 26, color, 'center', 4, 800);
    if (sub) text(sub, VW / 2, y + 80, 13, P.lav, 'center', 500);
    return { x: x, y: y, w: w, h: h };
  }
  function drawClear() {
    dimOverlay(0.62);
    var card = overlayCard(184, 'CLEARED', 'Dice used: ' + game.placed, P.mint);
    var b = overlayButton();
    b.y = card.y + 118;
    drawButton(b, level + 1 >= LEVELS ? 'PLAY AGAIN' : 'NEXT LEVEL', true);
  }
  function drawOver() {
    dimOverlay(0.62);
    var why = game.aliveCount + (game.aliveCount === 1 ? ' monster left' : ' monsters left');
    var card = overlayCard(184, 'BOXED IN', 'No tile left to drop a die. ' + why + '.', P.coral);
    var b = overlayButton();
    b.y = card.y + 118;
    drawButton(b, 'TRY AGAIN', true);
  }

  window.DD = { start: init, screenOf: function (vx, vy) { return { x: OX + vx * S, y: OY + vy * S }; }, screenRect: function (r) { var a = { x: OX + r.x * S, y: OY + r.y * S }; return { x: a.x + r.w * S / 2, y: a.y + r.h * S / 2 }; }, menuBtn: menuButton, overlayBtn: overlayButton, cellCenter: cellCenter, legal: function () { return Core.legalMoves(game); }, placedOrder: function () { return placedOrder.slice(); }, getMode: function () { return mode; }, startLevel: startLevel, tryPlace: tryPlace, state: function () { return { mode: mode, level: level, game: game, progress: progress }; }, layout: function () { return G; } };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
