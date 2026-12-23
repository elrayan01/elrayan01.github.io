/* Dice Draft - palette and drawing primitives. Shared by the game and by the
   icon / cover renderer so the store art comes out of the same code. */
(function (root) {
  'use strict';
  var P = {
    ink: '#0E1220', deep: '#151A2C', panel: '#1B2136', panel2: '#232B45',
    cell: '#28314F', cellAlt: '#222B47', edge: '#3A4670',
    ivory: '#F5EEDC', ivorySh: '#CEC2A5', pip: '#141A2A',
    amber: '#F4B942', amberD: '#C08A1B',
    mint: '#5BD9A8', coral: '#EE6C5B',
    plum: '#7C5FB0', plumD: '#54407E', lav: '#8F97BE', white: '#FFFFFF'
  };

  function roundRect(ctx, x, y, w, h, r) {
    var rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }

  var PIP_MAP = {
    1: [[1, 1]],
    2: [[0, 0], [2, 2]],
    3: [[0, 0], [1, 1], [2, 2]],
    4: [[0, 0], [2, 0], [0, 2], [2, 2]],
    5: [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]],
    6: [[0, 0], [2, 0], [0, 1], [2, 1], [0, 2], [2, 2]]
  };

  // A die. (x,y) is the top-left of its box, s the box size.
  function drawDie(ctx, x, y, s, value, o) {
    o = o || {};
    var lift = o.lift || 0;
    var r = s * 0.26;
    ctx.save();
    if (o.alpha !== undefined) ctx.globalAlpha = o.alpha;
    // shadow
    if (!o.flat) {
      ctx.fillStyle = 'rgba(6,8,18,0.45)';
      roundRect(ctx, x + s * 0.06, y + s * 0.10 + lift, s * 0.92, s * 0.92, r);
      ctx.fill();
    }
    // body
    var g = ctx.createLinearGradient(x, y, x, y + s);
    if (o.dim) { g.addColorStop(0, '#B9B2A0'); g.addColorStop(1, '#8E8878'); }
    else { g.addColorStop(0, P.ivory); g.addColorStop(1, P.ivorySh); }
    ctx.fillStyle = g;
    roundRect(ctx, x, y - lift, s, s, r);
    ctx.fill();
    ctx.lineWidth = Math.max(1, s * 0.045);
    ctx.strokeStyle = o.edge || 'rgba(255,255,255,0.55)';
    ctx.stroke();
    // pips
    var pips = PIP_MAP[value] || PIP_MAP[1];
    var inset = s * 0.26, step = (s - inset * 2) / 2, pr = s * 0.075;
    ctx.fillStyle = o.pip || P.pip;
    for (var i = 0; i < pips.length; i++) {
      var cx = x + inset + pips[i][0] * step;
      var cy = y - lift + inset + pips[i][1] * step;
      ctx.beginPath();
      ctx.arc(cx, cy, pr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // A monster tile. (x,y) top-left, s box size. m = {value, sum}, opts.progress 0..1
  function drawMonster(ctx, x, y, s, m, o) {
    o = o || {};
    var t = o.t || 0, dead = o.dead, danger = o.danger;
    var sc = o.scale === undefined ? 1 : o.scale;
    ctx.save();
    ctx.translate(x + s / 2, y + s / 2);
    ctx.scale(sc, sc);
    ctx.translate(-s / 2, -s / 2);
    var pad = s * 0.05, w = s - pad * 2, r = s * 0.28;
    if (dead) ctx.globalAlpha = Math.max(0, o.fade === undefined ? 1 : o.fade);

    // body
    var body = ctx.createLinearGradient(0, pad, 0, pad + w);
    body.addColorStop(0, danger ? P.coral : P.plum);
    body.addColorStop(1, danger ? '#B84C40' : P.plumD);
    ctx.fillStyle = body;
    roundRect(ctx, pad, pad + s * 0.02, w, w, r);
    ctx.fill();
    // top sheen
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    roundRect(ctx, pad + w * 0.12, pad + s * 0.07, w * 0.76, w * 0.30, r * 0.7);
    ctx.fill();

    // eyes
    var ey = pad + w * 0.40, ex = w * 0.27, er = s * 0.062;
    ctx.fillStyle = P.ivory;
    ctx.beginPath(); ctx.arc(pad + ex, ey, er, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(pad + w - ex, ey, er, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = P.pip;
    ctx.beginPath(); ctx.arc(pad + ex, ey + er * 0.15, er * 0.45, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(pad + w - ex, ey + er * 0.15, er * 0.45, 0, Math.PI * 2); ctx.fill();

    // value shield
    var bw = w * 0.46, bh = w * 0.30, bx = pad + (w - bw) / 2, by = pad + w * 0.60;
    ctx.fillStyle = P.amber;
    roundRect(ctx, bx, by, bw, bh, bh * 0.34);
    ctx.fill();
    ctx.fillStyle = P.pip;
    ctx.font = '700 ' + Math.round(bh * 0.74) + 'px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(m.value), bx + bw / 2, by + bh / 2 + bh * 0.04);

    // progress arc around the tile when partially damaged
    if (!dead && o.progress > 0) {
      var cx = s / 2, cy = s / 2, rad = s * 0.46;
      ctx.lineWidth = Math.max(1.5, s * 0.055);
      ctx.strokeStyle = 'rgba(91,217,168,0.9)';
      ctx.beginPath();
      ctx.arc(cx, cy, rad, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, o.progress));
      ctx.stroke();
    }
    ctx.restore();
  }

  // Board cell background
  function drawCell(ctx, x, y, s, o) {
    o = o || {};
    var r = s * 0.18;
    ctx.fillStyle = o.alt ? P.cellAlt : P.cell;
    roundRect(ctx, x + 1.5, y + 1.5, s - 3, s - 3, r);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.045)';
    ctx.lineWidth = 1;
    ctx.stroke();
    if (o.legal) {
      ctx.save();
      ctx.strokeStyle = o.hot ? P.mint : 'rgba(91,217,168,0.55)';
      ctx.lineWidth = o.hot ? 3 : 2;
      roundRect(ctx, x + 3, y + 3, s - 6, s - 6, r * 0.9);
      ctx.stroke();
      ctx.fillStyle = o.hot ? 'rgba(91,217,168,0.16)' : 'rgba(91,217,168,0.07)';
      ctx.fill();
      ctx.restore();
    }
  }

  function drawPath(ctx, pts, s, o) {
    if (pts.length < 2) return;
    o = o || {};
    ctx.save();
    ctx.strokeStyle = o.color || 'rgba(244,185,66,0.75)';
    ctx.lineWidth = Math.max(2, s * 0.075);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();
    ctx.restore();
  }

  var API = { P: P, roundRect: roundRect, drawDie: drawDie, drawMonster: drawMonster, drawCell: drawCell, drawPath: drawPath, PIP_MAP: PIP_MAP };
  root.DiceDraftArt = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
