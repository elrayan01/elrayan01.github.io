/* Flip Limit - drawing. Everything is drawn in code; no images, no fonts,
 * no external files. The same primitives draw the store art (tools/art.js).
 */
(function (root) {
  'use strict';
  var R = root.FlipCore.RULES;

  var C = {
    bg0: '#070c19',
    bg1: '#111d38',
    wall: '#141d3a',
    wallTop: '#2f4a86',
    wallLine: '#3f63b0',
    panel: '#0a1124',
    spike: '#ff4d6d',
    spikeDark: '#8f1734',
    orb: '#ffcf5c',
    orbCore: '#fff4cf',
    player: '#4de3ff',
    playerDark: '#0a7f99',
    eye: '#04121c',
    door: '#5ef2a4',
    doorDark: '#0f5a3a',
    ink: '#e6efff',
    dim: '#7c8db3',
    danger: '#ff5470'
  };

  // HUD band, wall slabs and corridor, derived from the rules so the drawing
  // can never drift from the physics.
  var LAY = {
    hudTop: 0,
    hudBot: R.CEIL_Y - 54,
    ceilTop: R.CEIL_Y - 54,
    corridorTop: R.CEIL_Y,
    corridorBot: R.FLOOR_Y,
    floorBot: R.FLOOR_Y + 54,
    viewBot: R.VIEW_H
  };

  var DUST = [];
  (function () {
    var seed = 1337;
    function rnd() { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }
    for (var i = 0; i < 70; i++) {
      DUST.push({ x: rnd() * 900, y: LAY.corridorTop + 12 + rnd() * (LAY.corridorBot - LAY.corridorTop - 24), r: 0.6 + rnd() * 1.6, a: 0.12 + rnd() * 0.4 });
    }
  })();

  function rr(ctx, x, y, w, h, r) {
    var rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }

  function background(ctx, w, h, t) {
    var g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, C.bg1);
    g.addColorStop(0.55, C.bg0);
    g.addColorStop(1, '#04070f');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.globalAlpha = 0.10;
    ctx.strokeStyle = '#3d5ea8';
    ctx.lineWidth = 1;
    var off = ((t || 0) * 18) % 96;
    for (var x = -96 + off; x < w + 96; x += 96) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    ctx.restore();
  }

  function corridor(ctx, level, camX, t) {
    var top = LAY.corridorTop, bot = LAY.corridorBot;

    // tunnel interior
    var g = ctx.createLinearGradient(0, top, 0, bot);
    g.addColorStop(0, 'rgba(64,104,196,0.20)');
    g.addColorStop(0.5, 'rgba(9,16,34,0.10)');
    g.addColorStop(1, 'rgba(64,104,196,0.20)');
    ctx.fillStyle = g;
    ctx.fillRect(0, top, R.VIEW_W, bot - top);

    // parallax dust so the corridor reads as moving
    ctx.save();
    for (var i = 0; i < DUST.length; i++) {
      var d = DUST[i];
      var dx = ((d.x - camX * 0.45) % 900 + 900) % 900 - 40;
      if (dx < -10 || dx > R.VIEW_W + 10) continue;
      ctx.globalAlpha = d.a;
      ctx.fillStyle = '#9fc4ff';
      ctx.beginPath();
      ctx.arc(dx, d.y, d.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // wall slabs
    ctx.fillStyle = C.wall;
    ctx.fillRect(0, LAY.ceilTop, R.VIEW_W, top - LAY.ceilTop);
    ctx.fillRect(0, bot, R.VIEW_W, LAY.floorBot - bot);
    // bright edges
    ctx.fillStyle = C.wallTop;
    ctx.fillRect(0, top - 7, R.VIEW_W, 7);
    ctx.fillRect(0, bot, R.VIEW_W, 7);
    // dark panels above and below, so the frame is closed
    ctx.fillStyle = C.panel;
    ctx.fillRect(0, 0, R.VIEW_W, LAY.ceilTop);
    ctx.fillRect(0, LAY.floorBot, R.VIEW_W, LAY.viewBot - LAY.floorBot);

    // scrolling ribs give the speed away
    ctx.save();
    ctx.globalAlpha = 0.35;
    ctx.fillStyle = C.wallLine;
    var rib = 150, start = -(camX % rib);
    for (var x = start; x < R.VIEW_W + rib; x += rib) {
      ctx.fillRect(x, top - 40, 3, 33);
      ctx.fillRect(x, bot + 8, 3, 33);
    }
    ctx.restore();
    ctx.save();
    ctx.globalAlpha = 0.18;
    ctx.fillStyle = '#6f8fd6';
    ctx.fillRect(0, top - 2, R.VIEW_W, 2);
    ctx.fillRect(0, bot, R.VIEW_W, 2);
    ctx.restore();

    // pits: holes cut through a wall
    level.pits.forEach(function (p) {
      var sx = p.x - camX;
      if (sx > R.VIEW_W + 40 || sx + p.len < -40) return;
      var y = p.w === 0 ? bot : LAY.ceilTop;
      var h = p.w === 0 ? 54 : top - LAY.ceilTop;
      ctx.fillStyle = '#01030a';
      ctx.fillRect(sx, y, p.len, h);
      ctx.save();
      ctx.beginPath();
      ctx.rect(sx, y, p.len, h);
      ctx.clip();
      ctx.globalAlpha = 0.20;
      ctx.strokeStyle = C.danger;
      ctx.lineWidth = 7;
      for (var k = -60; k < p.len + 60; k += 20) {
        ctx.beginPath();
        ctx.moveTo(sx + k, y + h);
        ctx.lineTo(sx + k + h, y);
        ctx.stroke();
      }
      ctx.restore();
      ctx.globalAlpha = 1;
      ctx.fillStyle = C.danger;
      ctx.fillRect(sx, p.w === 0 ? y : y + h - 3, p.len, 3);
    });

    // spikes
    level.spikes.forEach(function (s) {
      var sx = s.x - camX;
      if (sx > R.VIEW_W + 60 || sx + s.len < -60) return;
      var base = s.w === 0 ? bot : top;
      var dir = s.w === 0 ? -1 : 1;
      var n = Math.max(2, Math.round(s.len / 22));
      var w = s.len / n;
      for (var i2 = 0; i2 < n; i2++) {
        var x0 = sx + i2 * w;
        ctx.beginPath();
        ctx.moveTo(x0, base);
        ctx.lineTo(x0 + w / 2, base + dir * R.SPIKE_H);
        ctx.lineTo(x0 + w, base);
        ctx.closePath();
        var gg = ctx.createLinearGradient(x0, base, x0, base + dir * R.SPIKE_H);
        gg.addColorStop(0, C.spikeDark);
        gg.addColorStop(1, C.spike);
        ctx.fillStyle = gg;
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,140,165,0.9)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    });

    // inner shadow so the tunnel reads as a tube
    var sh1 = ctx.createLinearGradient(0, top, 0, top + 34);
    sh1.addColorStop(0, 'rgba(2,5,12,0.85)');
    sh1.addColorStop(1, 'rgba(2,5,12,0)');
    ctx.fillStyle = sh1;
    ctx.fillRect(0, top, R.VIEW_W, 34);
    var sh2 = ctx.createLinearGradient(0, bot - 34, 0, bot);
    sh2.addColorStop(0, 'rgba(2,5,12,0)');
    sh2.addColorStop(1, 'rgba(2,5,12,0.85)');
    ctx.fillStyle = sh2;
    ctx.fillRect(0, bot - 34, R.VIEW_W, 34);

    // HUD divider
    ctx.fillStyle = 'rgba(120,150,215,0.25)';
    ctx.fillRect(0, LAY.hudBot - 1, R.VIEW_W, 1);
  }

  function door(ctx, level, camX, t, active) {
    var x0 = level.length - R.EXIT_ZONE - camX;
    if (x0 > R.VIEW_W + 40) return;
    var onFloor = level.exitWall === 0;
    var y = onFloor ? R.FLOOR_Y : R.CEIL_Y;
    var h = 78, dir = onFloor ? -1 : 1;
    ctx.save();
    ctx.globalAlpha = active ? 1 : 0.8;
    var g = ctx.createLinearGradient(0, y, 0, y + dir * h);
    g.addColorStop(0, C.door);
    g.addColorStop(1, C.doorDark);
    ctx.fillStyle = g;
    rr(ctx, x0, onFloor ? y - h : y, R.EXIT_ZONE, h, 10);
    ctx.fill();
    ctx.strokeStyle = '#d6ffee';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.globalAlpha = 0.85;
    ctx.strokeStyle = '#06301f';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    var cx = x0 + R.EXIT_ZONE / 2;
    for (var i = 0; i < 2; i++) {
      var yy = y + dir * (h * 0.36 + i * 16);
      ctx.beginPath();
      ctx.moveTo(cx - 15, yy);
      ctx.lineTo(cx, yy + dir * 10);
      ctx.lineTo(cx + 15, yy);
      ctx.stroke();
    }
    ctx.restore();
  }

  function orbs(ctx, level, camX, mask, t) {
    level.orbs.forEach(function (o, i) {
      if (mask & (1 << i)) return;
      var x = o.x - camX;
      if (x < -40 || x > R.VIEW_W + 40) return;
      var y = o.w === 0 ? R.FLOOR_Y - 36 : R.CEIL_Y + 36;
      var pulse = 1 + 0.08 * Math.sin(t * 4 + i);
      ctx.save();
      ctx.globalAlpha = 0.20;
      ctx.fillStyle = C.orb;
      ctx.beginPath();
      ctx.arc(x, y, 21 * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      var g = ctx.createRadialGradient(x - 3, y - 4, 2, x, y, 12);
      g.addColorStop(0, C.orbCore);
      g.addColorStop(1, C.orb);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, 12 * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.6)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
    });
  }

  function player(ctx, s, camX, t) {
    var x = s.x - camX, y = s.y;
    var airborne = s.wall === -1;
    for (var i = 0; i < s.trail.length; i++) {
      var p = s.trail[i];
      var a = (i + 1) / s.trail.length;
      ctx.globalAlpha = a * 0.20;
      ctx.fillStyle = C.player;
      ctx.beginPath();
      ctx.arc(p.x - camX, p.y, 11 * a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    ctx.save();
    ctx.translate(x, y);
    var spin = airborne ? (s.airSteps / R.FALL_STEPS) * Math.PI * 0.6 * (s.airFrom === 0 ? -1 : 1) : 0;
    ctx.rotate(spin);
    var g = ctx.createLinearGradient(0, -16, 0, 16);
    g.addColorStop(0, '#b6f7ff');
    g.addColorStop(1, C.player);
    ctx.fillStyle = g;
    rr(ctx, -15, -15, 30, 30, 9);
    ctx.fill();
    ctx.strokeStyle = C.playerDark;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = C.eye;
    ctx.beginPath();
    ctx.arc(2, -3, 3.6, 0, Math.PI * 2);
    ctx.arc(10, -3, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (!airborne) {
      ctx.globalAlpha = 0.30;
      ctx.strokeStyle = C.player;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(x, y + (s.wall === 0 ? 15 : -15), 18, 5, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  // The flip budget is the loudest thing on screen.
  function hud(ctx, s, level, t) {
    ctx.save();
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = C.dim;
    ctx.font = '700 15px system-ui, -apple-system, "Segoe UI", Arial, sans-serif';
    ctx.fillText('LEVEL', 18, 24);
    ctx.fillStyle = C.ink;
    ctx.font = '800 26px system-ui, -apple-system, "Segoe UI", Arial, sans-serif';
    ctx.fillText(level.id + ' / 40', 74, 24);

    var got = 0, all = level.orbs.length;
    for (var i = 0; i < all; i++) if (s.orbs & (1 << i)) got++;
    ctx.fillStyle = C.orb;
    ctx.beginPath();
    ctx.arc(27, 58, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = got === all ? C.orb : C.dim;
    ctx.font = '800 21px system-ui, -apple-system, "Segoe UI", Arial, sans-serif';
    ctx.fillText(got + ' / ' + all, 42, 58);

    var left = Math.max(0, level.budget - s.flips);
    var r = 12, gap = 30;
    var totalW = level.budget * gap;
    var startX = R.VIEW_W - 18 - totalW + gap / 2;
    var low = left <= 1;
    var pulse = low ? 0.55 + 0.45 * Math.sin(t * 8) : 1;
    ctx.textAlign = 'right';
    ctx.fillStyle = low ? C.danger : C.dim;
    ctx.globalAlpha = low ? pulse : 1;
    ctx.font = '800 14px system-ui, -apple-system, "Segoe UI", Arial, sans-serif';
    ctx.fillText(left === 0 ? 'NO FLIPS LEFT' : 'FLIPS LEFT', R.VIEW_W - 18, 18);
    ctx.globalAlpha = 1;

    for (var k = 0; k < level.budget; k++) {
      var cx = startX + k * gap, cy = 50;
      var alive = k < left;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      if (alive) {
        var gg = ctx.createRadialGradient(cx - 3, cy - 4, 2, cx, cy, r);
        gg.addColorStop(0, '#e6feff');
        gg.addColorStop(1, low ? '#ff8fa2' : C.player);
        ctx.fillStyle = gg;
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.8)';
        ctx.lineWidth = 2;
        ctx.stroke();
      } else {
        ctx.fillStyle = 'rgba(120,140,180,0.10)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(140,165,210,0.45)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function playfield(ctx, s, level, camX, t) {
    background(ctx, R.VIEW_W, R.VIEW_H, t);
    corridor(ctx, level, camX, t);
    var px = s.x - camX, py = s.y;
    var gl = ctx.createRadialGradient(px, py, 6, px, py, 190);
    gl.addColorStop(0, 'rgba(77,227,255,0.16)');
    gl.addColorStop(1, 'rgba(77,227,255,0)');
    ctx.fillStyle = gl;
    ctx.fillRect(px - 190, py - 190, 380, 380);
    door(ctx, level, camX, t, s.wall === level.exitWall);
    orbs(ctx, level, camX, s.orbs, t);
    player(ctx, s, camX, t);
    var vg = ctx.createRadialGradient(R.VIEW_W / 2, R.VIEW_H / 2, 300, R.VIEW_W / 2, R.VIEW_H / 2, 540);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.28)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, R.VIEW_W, R.VIEW_H);
    hud(ctx, s, level, t);
  }

  root.FlipRender = {
    C: C,
    LAY: LAY,
    rr: rr,
    background: background,
    corridor: corridor,
    door: door,
    orbs: orbs,
    player: player,
    hud: hud,
    playfield: playfield
  };
})(window);
