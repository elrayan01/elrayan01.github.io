/* Bowling Duel - game shell: layout, rendering, input, flow.
   Everything is drawn in code: no images, no audio files, no engine. */
(function () {
  'use strict';

  var C = window.BDCore;
  var SDK = window.BDSdk;
  var ALL_PINS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

  var canvas = document.getElementById('game');
  var ctx = canvas.getContext('2d');

  var W = 800, H = 600, DPR = 1;
  var V = {};                 // layout, recomputed on resize
  var S = null;               // game state
  var last = 0;
  var paused = false;

  var COL = {
    bg0: '#070b16', bg1: '#131e38', bg2: '#0a1122',
    lane0: '#e0bd8d', lane1: '#c99a63', lane2: '#b8864f',
    deck: '#a8763f',
    wood: 'rgba(90,54,20,0.22)',
    pin: '#fbfbf7', pinShade: '#d9d6cb', pinRed: '#e23b46',
    ball0: '#5b7bf5', ball1: '#24318f', ball2: '#0a1030',
    accent: '#39d3ff', accent2: '#ffcf4d',
    p1: '#39d3ff', p2: '#ff7a9c',
    text: '#eaf2ff', dim: 'rgba(234,242,255,0.55)'
  };

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function ease(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
  function rgba(hex, a) {
    var n = parseInt(hex.slice(1), 16);
    return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + a + ')';
  }

  /* ---------------- layout ---------------- */

  function layout() {
    var w = canvas.clientWidth || window.innerWidth;
    var h = canvas.clientHeight || window.innerHeight;
    DPR = Math.min(2, window.devicePixelRatio || 1);
    W = w; H = h;
    canvas.width = Math.round(w * DPR);
    canvas.height = Math.round(h * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

    var compact = w < 560;
    var boardH = clamp(Math.round(h * (compact ? 0.19 : 0.16)), compact ? 58 : 54, 128);
    var hudH = clamp(Math.round(h * 0.135), 46, 92);
    var K = 1.5;
    var topPad = boardH + Math.max(6, h * 0.012);
    var laneBottom = h - hudH - Math.round(h * 0.014);
    var nearHalf = Math.min(w * 0.455, (laneBottom - topPad) * 0.8);
    var laneTop = topPad;
    for (var it = 0; it < 4; it++) {
      var pinH = (nearHalf / (1 + K)) * 0.86;
      laneTop = topPad + pinH;
      var laneLen = laneBottom - laneTop;
      nearHalf = Math.min(w * 0.455, laneLen * 0.92);
    }
    var playH = Math.max(120, laneBottom - topPad);

    V = {
      w: w, h: h, compact: compact,
      board: { x: 0, y: 0, w: w, h: boardH },
      hud: { x: 0, y: h - hudH, w: w, h: hudH },
      play: { x: 0, y: topPad, w: w, h: playH },
      cx: w / 2,
      laneBottom: laneBottom,
      laneTop: laneTop,
      nearHalf: nearHalf,
      K: K,
      fs: clamp(Math.round(Math.min(w, h) / 30), 11, 26)
    };
    V.farHalf = V.nearHalf / (1 + V.K);
    V.laneLen = V.laneBottom - V.laneTop;
  }

  // lane (x in [-1,1], t in [0,1]) -> screen.
  // The last stretch of the lane is a pin-deck band: it gets extra screen depth so the
  // four rows of pins separate instead of collapsing into one flat row.
  var DECK_T = 0.86, DECK_DEPTH = 0.24;

  function proj(x, t) {
    var w = 1 / (1 + V.K * t);
    var norm;
    if (t <= DECK_T) {
      var u = t / DECK_T;
      var wu = 1 / (1 + V.K * u);
      norm = ((1 - wu) / (1 - 1 / (1 + V.K))) * (1 - DECK_DEPTH);
    } else {
      norm = (1 - DECK_DEPTH) + ((t - DECK_T) / (1 - DECK_T)) * DECK_DEPTH;
    }
    return {
      x: V.cx + x * V.nearHalf * w,
      y: V.laneBottom - V.laneLen * norm,
      s: V.nearHalf * w
    };
  }

  // filled band of the lane between two depths, edges sampled so the perspective curves
  function laneFill(t0, t1, steps, inset) {
    var i, t, p;
    ctx.beginPath();
    for (i = 0; i <= steps; i++) {
      t = t0 + (t1 - t0) * (i / steps);
      p = proj(-1 + (inset || 0), t);
      if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
    }
    for (i = steps; i >= 0; i--) {
      t = t0 + (t1 - t0) * (i / steps);
      p = proj(1 - (inset || 0), t);
      ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
  }

  function laneEdge(side, t0, t1, steps) {
    ctx.beginPath();
    for (var i = 0; i <= steps; i++) {
      var t = t0 + (t1 - t0) * (i / steps);
      var p = proj(side, t);
      if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
    }
  }

  /* ---------------- audio (synthesised) ---------------- */

  var audio = (function () {
    var actx = null, master = null, muted = false, rollSrc = null, rollGain = null;

    function ensure() {
      if (actx) return actx;
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try {
        actx = new AC();
        master = actx.createGain();
        master.gain.value = 0.5;
        master.connect(actx.destination);
      } catch (e) { actx = null; }
      return actx;
    }

    function noiseBuffer(seconds) {
      var n = Math.floor(actx.sampleRate * seconds);
      var buf = actx.createBuffer(1, n, actx.sampleRate);
      var d = buf.getChannelData(0);
      var lastV = 0;
      for (var i = 0; i < n; i++) {
        var white = Math.random() * 2 - 1;
        lastV = (lastV + 0.02 * white) / 1.02;
        d[i] = lastV * 3.2;
      }
      return buf;
    }

    function gate() {
      if (muted || SDK.muted || paused) return false;
      if (!ensure()) return false;
      if (actx.state === 'suspended') actx.resume();
      return true;
    }

    return {
      unlock: function () { if (ensure() && actx.state === 'suspended') actx.resume(); },
      setMuted: function (m) { muted = m; if (m) this.stopRoll(); },
      isMuted: function () { return muted; },
      click: function () {
        if (!gate()) return;
        var o = actx.createOscillator(), g = actx.createGain();
        o.type = 'triangle'; o.frequency.value = 640;
        g.gain.setValueAtTime(0.0001, actx.currentTime);
        g.gain.exponentialRampToValueAtTime(0.08, actx.currentTime + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + 0.09);
        o.connect(g); g.connect(master); o.start(); o.stop(actx.currentTime + 0.1);
      },
      startRoll: function () {
        if (!gate() || rollSrc) return;
        var src = actx.createBufferSource();
        src.buffer = noiseBuffer(1.2);
        src.loop = true;
        var f = actx.createBiquadFilter();
        f.type = 'lowpass'; f.frequency.value = 420; f.Q.value = 1.2;
        var g = actx.createGain();
        g.gain.value = 0.0001;
        g.gain.exponentialRampToValueAtTime(0.13, actx.currentTime + 0.15);
        src.connect(f); f.connect(g); g.connect(master);
        src.start();
        rollSrc = src; rollGain = g;
      },
      stopRoll: function () {
        if (!rollSrc) return;
        try {
          rollGain.gain.cancelScheduledValues(actx.currentTime);
          rollGain.gain.setValueAtTime(rollGain.gain.value, actx.currentTime);
          rollGain.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + 0.12);
          rollSrc.stop(actx.currentTime + 0.14);
        } catch (e) {}
        rollSrc = null; rollGain = null;
      },
      pinHit: function (power) {
        if (!gate()) return;
        var p = clamp(power, 0.15, 1);
        var src = actx.createBufferSource();
        src.buffer = noiseBuffer(0.18);
        var f = actx.createBiquadFilter();
        f.type = 'bandpass'; f.frequency.value = 1800 + 900 * p; f.Q.value = 1.1;
        var g = actx.createGain();
        g.gain.setValueAtTime(0.0001, actx.currentTime);
        g.gain.exponentialRampToValueAtTime(0.20 * p, actx.currentTime + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + 0.16);
        src.connect(f); f.connect(g); g.connect(master);
        src.start(); src.stop(actx.currentTime + 0.2);
      },
      strike: function () {
        if (!gate()) return;
        var notes = [523, 659, 784, 1046];
        notes.forEach(function (fq, i) {
          var o = actx.createOscillator(), g = actx.createGain();
          o.type = 'triangle'; o.frequency.value = fq;
          var t0 = actx.currentTime + i * 0.075;
          g.gain.setValueAtTime(0.0001, t0);
          g.gain.exponentialRampToValueAtTime(0.10, t0 + 0.02);
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.42);
          o.connect(g); g.connect(master); o.start(t0); o.stop(t0 + 0.45);
        });
      },
      spare: function () {
        if (!gate()) return;
        [523, 784].forEach(function (fq, i) {
          var o = actx.createOscillator(), g = actx.createGain();
          o.type = 'sine'; o.frequency.value = fq;
          var t0 = actx.currentTime + i * 0.09;
          g.gain.setValueAtTime(0.0001, t0);
          g.gain.exponentialRampToValueAtTime(0.09, t0 + 0.02);
          g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.3);
          o.connect(g); g.connect(master); o.start(t0); o.stop(t0 + 0.32);
        });
      }
    };
  })();

  /* ---------------- state ---------------- */

  function newPlayer(name, colour) {
    return { name: name, colour: colour, rolls: [], standing: ALL_PINS.slice(), done: false };
  }

  function newGame() {
    S = {
      phase: 'aim',            // aim | roll | deck | result | over | gate
      players: [newPlayer('P1', COL.p1), newPlayer('P2', COL.p2)],
      turn: 0,
      aimX: 0,
      power: 0,
      powerDir: 1,
      sweeping: false,
      hook: 0.28,
      shot: null,
      deck: null,
      trail: [],
      result: null,
      msg: '',
      msgT: 0,
      firstThrowAt: 0,
      overAt: 0,
      resultT: 0,
      gameT: 0,
      shots: 0,
      strikes: 0,
      hintAlpha: 1,
      winner: -1,
      timeScale: 1,
      muted: false,
      paused: false,
      lastPinSound: 0
    };
    S.standing = ALL_PINS.slice();
  }

  function playerFrames(p) { return C.scoreGame(p.rolls); }
  function currentFrameIndex(p) {
    var frames = C.computeFrames(p.rolls);
    for (var i = 0; i < 10; i++) {
      var f = frames[i];
      if (!f) return i;
      var complete = i === 9 ? f.complete : (f.strike || f.rolls.length === 2);
      if (!complete) return i;
    }
    return 9;
  }

  /* ---------------- drawing: scene ---------------- */

  function drawBackground() {
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, COL.bg0);
    g.addColorStop(0.45, COL.bg1);
    g.addColorStop(1, COL.bg2);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    var glow = ctx.createRadialGradient(V.cx, V.laneTop + 10, 4, V.cx, V.laneTop + 10, V.nearHalf * 1.7);
    glow.addColorStop(0, 'rgba(80,160,255,0.20)');
    glow.addColorStop(1, 'rgba(80,160,255,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
  }

  function drawLane() {
    var topL = proj(-1, 1), botL = proj(-1, 0);

    var wallGrad = ctx.createLinearGradient(0, V.play.y, 0, V.laneBottom);
    wallGrad.addColorStop(0, 'rgba(18,30,56,0.95)');
    wallGrad.addColorStop(1, 'rgba(8,13,26,0.95)');
    [-1, 1].forEach(function (side) {
      var inner = proj(side, 0), innerT = proj(side, 1);
      inner = { x: inner.x + side * V.nearHalf * 0.155, y: inner.y };
      innerT = { x: innerT.x + side * (V.nearHalf / (1 + V.K)) * 0.155, y: innerT.y };
      var outerX = side < 0 ? -20 : W + 20;
      ctx.beginPath();
      ctx.moveTo(inner.x, inner.y);
      ctx.lineTo(outerX, inner.y);
      ctx.lineTo(outerX, innerT.y);
      ctx.lineTo(innerT.x, innerT.y);
      ctx.closePath();
      ctx.fillStyle = wallGrad;
      ctx.fill();
      ctx.strokeStyle = 'rgba(57,211,255,0.18)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(inner.x, inner.y);
      ctx.lineTo(innerT.x, innerT.y);
      ctx.stroke();
    });

    var gw = V.nearHalf * 0.16;
    [-1, 1].forEach(function (side) {
      var a = proj(side, 0), b = proj(side, 1);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(a.x + side * gw, a.y);
      ctx.lineTo(b.x + side * gw * 0.30, b.y);
      ctx.lineTo(b.x, b.y);
      ctx.closePath();
      var gg = ctx.createLinearGradient(0, b.y, 0, a.y);
      gg.addColorStop(0, '#1b2438');
      gg.addColorStop(1, '#2a3550');
      ctx.fillStyle = gg;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx.lineWidth = 1;
      ctx.stroke();
    });

    ctx.beginPath();
    ctx.moveTo(botL.x, botL.y);
    ctx.lineTo(-botL.x, botL.y);
    ctx.lineTo(-botL.x, botL.y + V.play.h * 0.06);
    ctx.lineTo(botL.x, botL.y + V.play.h * 0.06);
    ctx.closePath();
    ctx.fillStyle = '#12203a';
    ctx.fill();

    laneFill(0, DECK_T, 16);
    var lg = ctx.createLinearGradient(0, topL.y, 0, botL.y);
    lg.addColorStop(0, COL.lane2);
    lg.addColorStop(0.5, COL.lane1);
    lg.addColorStop(1, COL.lane0);
    ctx.fillStyle = lg;
    ctx.fill();

    for (var i = -19; i <= 19; i++) {
      if (i === 0) continue;
      var x = i / 19;
      ctx.strokeStyle = i % 5 === 0 ? 'rgba(84,50,16,0.30)' : COL.wood;
      ctx.lineWidth = i % 5 === 0 ? 1.4 : 0.8;
      ctx.beginPath();
      for (var k = 0; k <= 8; k++) {
        var p = proj(x, (DECK_T * k) / 8);
        if (k === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
      }
      ctx.stroke();
    }

    ctx.save();
    laneFill(0, DECK_T, 16);
    ctx.clip();
    var sheen = ctx.createLinearGradient(botL.x, 0, -botL.x, 0);
    sheen.addColorStop(0, 'rgba(255,255,255,0.00)');
    sheen.addColorStop(0.42, 'rgba(255,255,255,0.10)');
    sheen.addColorStop(0.55, 'rgba(255,255,255,0.02)');
    sheen.addColorStop(1, 'rgba(0,0,0,0.10)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, V.play.y, W, V.play.h);
    ctx.restore();

    laneFill(DECK_T, 1, 6);
    var dg = ctx.createLinearGradient(0, proj(0, 1).y, 0, proj(0, DECK_T).y);
    dg.addColorStop(0, '#bd8b52');
    dg.addColorStop(1, '#c99a63');
    ctx.fillStyle = dg;
    ctx.fill();
    ctx.strokeStyle = 'rgba(70,42,16,0.35)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    var fl = proj(-1, 0.008), fr = proj(1, 0.008);
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = Math.max(2, V.nearHalf * 0.012);
    ctx.beginPath();
    ctx.moveTo(fl.x, fl.y);
    ctx.lineTo(fr.x, fr.y);
    ctx.stroke();

    for (var a = -3; a <= 3; a++) {
      var ap = proj(a * 0.145, 0.40);
      var sz = ap.s * 0.035;
      ctx.beginPath();
      ctx.moveTo(ap.x, ap.y - sz * 1.6);
      ctx.lineTo(ap.x + sz * 0.75, ap.y + sz * 0.6);
      ctx.lineTo(ap.x - sz * 0.75, ap.y + sz * 0.6);
      ctx.closePath();
      ctx.fillStyle = 'rgba(60,34,10,0.55)';
      ctx.fill();
    }

    var wt = proj(-1.25, 1), wr = proj(1.25, 1);
    var wallTop = V.play.y - 4;
    ctx.beginPath();
    ctx.moveTo(wt.x, wt.y);
    ctx.lineTo(wr.x, wr.y);
    ctx.lineTo(wr.x, wallTop);
    ctx.lineTo(wt.x, wallTop);
    ctx.closePath();
    var wg = ctx.createLinearGradient(0, wallTop, 0, wt.y);
    wg.addColorStop(0, '#0d1730');
    wg.addColorStop(1, '#1a2a4d');
    ctx.fillStyle = wg;
    ctx.fill();
    ctx.strokeStyle = 'rgba(57,211,255,0.22)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(wt.x, wt.y);
    ctx.lineTo(wr.x, wr.y);
    ctx.stroke();
  }

  function drawGuide() {
    if (S.phase !== 'aim' || !S.sweeping && S.shots > 0) {
      // still show a faint line while aiming
    }
    if (S.phase !== 'aim') return;
    var trace = C.traceShot({ startX: S.aimX, power: S.power, hook: S.hook });
    var pts = trace.points;
    var alpha = S.sweeping ? 0.85 : 0.4;
    ctx.save();
    ctx.lineCap = 'round';
    for (var i = 2; i < pts.length; i += 6) {
      var a = proj(pts[i - 2].x, pts[i - 2].y);
      var b = proj(pts[i].x, pts[i].y);
      var f = i / pts.length;
      ctx.strokeStyle = 'rgba(255,255,255,' + (alpha * (1 - f * 0.75)) + ')';
      ctx.lineWidth = Math.max(1.2, 3.2 * (1 - f * 0.6));
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    // target ring at the arrows
    var tgt = proj(pts[Math.min(pts.length - 1, Math.floor(pts.length * 0.62))].x, pts[Math.min(pts.length - 1, Math.floor(pts.length * 0.62))].y);
    ctx.strokeStyle = 'rgba(57,211,255,0.75)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(tgt.x, tgt.y, Math.max(4, tgt.s * 0.045), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  function pinShape(w, h) {
    var prof = [
      [0.00, 0.30], [0.10, 0.42], [0.22, 0.50], [0.36, 0.48], [0.52, 0.36],
      [0.64, 0.29], [0.74, 0.27], [0.83, 0.34], [0.92, 0.33], [1.00, 0.00]
    ];
    ctx.beginPath();
    ctx.moveTo(-prof[0][1] * w, -prof[0][0] * h);
    for (var i = 1; i < prof.length; i++) {
      var p = prof[i];
      ctx.lineTo(-p[1] * w, -p[0] * h);
    }
    for (var j = prof.length - 1; j >= 0; j--) {
      var q = prof[j];
      ctx.lineTo(q[1] * w, -q[0] * h);
    }
    ctx.closePath();
  }

  function drawPinAt(sx, sy, scale, angle, alpha) {
    var h = scale * 0.74, w = scale * 0.26;
    if (h < 2) return;
    ctx.save();
    ctx.translate(sx, sy);
    // shadow
    ctx.fillStyle = 'rgba(20,10,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(0, 0, w * 0.62, w * 0.26, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.rotate(angle);
    ctx.globalAlpha = alpha;
    pinShape(w, h);
    var g = ctx.createLinearGradient(-w * 0.5, 0, w * 0.5, 0);
    g.addColorStop(0, COL.pinShade);
    g.addColorStop(0.35, COL.pin);
    g.addColorStop(1, '#e8e6dc');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = 'rgba(60,50,30,0.35)';
    ctx.lineWidth = Math.max(0.6, w * 0.04);
    ctx.stroke();
    // neck stripes
    ctx.save();
    pinShape(w, h);
    ctx.clip();
    ctx.fillStyle = COL.pinRed;
    ctx.fillRect(-w, -h * 0.80, w * 2, h * 0.055);
    ctx.fillRect(-w, -h * 0.875, w * 2, h * 0.055);
    ctx.restore();
    ctx.restore();
  }

  function drawPins() {
    var list = [];
    if (S.deck) {
      for (var i = 0; i < S.deck.pins.length; i++) {
        var p = S.deck.pins[i];
        if (p.down && (S.deck.t - (p.downAt || 0)) > 0.5) continue;
        list.push({ x: p.x, y: p.y, angle: p.down ? p.spin : 0, down: p.down, alpha: 1 });
      }
    } else {
      for (var n = 0; n < C.PIN_SPOTS.length; n++) {
        var sp = C.PIN_SPOTS[n];
        if (S.standing.indexOf(sp.n) === -1) continue;
        list.push({ x: sp.x, y: sp.y, angle: 0, down: false, alpha: 1 });
      }
    }
    list.sort(function (a, b) { return b.y - a.y; });
    for (var k = 0; k < list.length; k++) {
      var it = list[k];
      var pr = proj(it.x, it.y);
      var angle = it.angle;
      var alpha = it.down ? 0.95 : 1;
      drawPinAt(pr.x, pr.y, pr.s, angle, alpha);
    }
  }

  function ballPos() {
    if (S.deck) return { x: S.deck.ball.x, y: S.deck.ball.y };
    if (S.shot) return { x: S.shot.x, y: S.shot.y };
    return { x: S.aimX, y: 0.012 };
  }

  function drawBall() {
    var b = ballPos();
    var pr = proj(b.x, b.y);
    var r = Math.max(3, pr.s * C.LANE.BALL_R);

    // trail
    for (var i = 0; i < S.trail.length; i++) {
      var t = S.trail[i];
      var tp = proj(t.x, t.y);
      var f = i / S.trail.length;
      var a = f * f * 0.11;
      ctx.fillStyle = 'rgba(150,190,255,' + a.toFixed(3) + ')';
      ctx.beginPath();
      ctx.arc(tp.x, tp.y, r * (0.16 + 0.34 * f), 0, Math.PI * 2);
      ctx.fill();
    }

    // shadow
    ctx.fillStyle = 'rgba(30,15,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(pr.x + r * 0.12, pr.y + r * 0.34, r * 0.95, r * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();

    var g = ctx.createRadialGradient(pr.x - r * 0.38, pr.y - r * 0.42, r * 0.12, pr.x, pr.y, r * 1.05);
    g.addColorStop(0, '#8fa6ff');
    g.addColorStop(0.35, COL.ball0);
    g.addColorStop(0.78, COL.ball1);
    g.addColorStop(1, COL.ball2);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(pr.x, pr.y, r, 0, Math.PI * 2);
    ctx.fill();

    // gloss
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath();
    ctx.ellipse(pr.x - r * 0.34, pr.y - r * 0.42, r * 0.26, r * 0.16, -0.6, 0, Math.PI * 2);
    ctx.fill();

    // finger holes (rotate with the roll so the ball reads as rolling)
    var spin = (S.shot ? S.shot.y * 26 : 0) + (S.deck ? S.deck.t * 20 : 0);
    for (var k = 0; k < 3; k++) {
      var a2 = spin + k * 2.1;
      var rr = r * 0.42;
      ctx.fillStyle = 'rgba(4,8,24,0.85)';
      ctx.beginPath();
      ctx.arc(pr.x + Math.cos(a2) * rr, pr.y + Math.sin(a2) * rr * 0.7, r * 0.12, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /* ---------------- drawing: HUD ---------------- */

  function roundRect(x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function marksFor(frame) {
    var out = [];
    var rolls = frame.rolls;
    for (var i = 0; i < rolls.length; i++) {
      var v = rolls[i];
      if (i === 0 && v === 10) out.push('X');
      else if (i === 1 && !frame.strike && frame.rolls[0] + v === 10) out.push('/');
      else if (i === 0 && v === 0) out.push('–');
      else out.push(String(v));
    }
    return out;
  }

  function drawBoardCompact() {
    var b = V.board, rowH = b.h / 2;
    ctx.save();
    var bg = ctx.createLinearGradient(0, 0, 0, b.h);
    bg.addColorStop(0, 'rgba(13,23,48,0.96)');
    bg.addColorStop(1, 'rgba(9,16,34,0.92)');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, b.h);
    ctx.strokeStyle = 'rgba(57,211,255,0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, b.h - 0.5);
    ctx.lineTo(W, b.h - 0.5);
    ctx.stroke();

    for (var pi = 0; pi < 2; pi++) {
      var p = S.players[pi];
      var sc = playerFrames(p);
      var y = pi * rowH;
      var active = S.turn === pi && S.phase !== 'over';
      if (active) {
        var hl = ctx.createLinearGradient(0, y, W, y);
        hl.addColorStop(0, rgba(p.colour, 0.20));
        hl.addColorStop(1, rgba(p.colour, 0.03));
        ctx.fillStyle = hl;
        ctx.fillRect(0, y, W, rowH);
      }
      ctx.fillStyle = p.colour;
      roundRect(6, y + rowH * 0.26, 30, rowH * 0.48, 6);
      ctx.fill();
      ctx.fillStyle = '#07101f';
      ctx.font = '800 ' + Math.max(10, rowH * 0.24).toFixed(0) + 'px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(p.name, 21, y + rowH * 0.5);

      var cur = currentFrameIndex(p);
      ctx.textAlign = 'left';
      ctx.fillStyle = active ? rgba(p.colour, 0.95) : 'rgba(234,242,255,0.45)';
      ctx.font = '700 ' + Math.max(10, rowH * 0.22).toFixed(0) + 'px system-ui, sans-serif';
      ctx.fillText('F' + (p.done ? 10 : cur + 1), 42, y + rowH * 0.34);

      var marks = [];
      sc.frames.forEach(function (f) { marks = marks.concat(marksFor(f)); });
      var strip = marks.slice(-6).join(' ');
      ctx.fillStyle = 'rgba(234,242,255,0.92)';
      ctx.font = '800 ' + Math.max(11, rowH * 0.30).toFixed(0) + 'px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(strip, 42, y + rowH * 0.72);

      var shown = 0;
      for (var q = sc.frames.length - 1; q >= 0; q--) {
        if (sc.frames[q].total !== null && sc.frames[q].total !== undefined) { shown = sc.frames[q].total; break; }
      }
      ctx.textAlign = 'right';
      ctx.fillStyle = p.colour;
      ctx.font = '800 ' + Math.max(15, rowH * 0.44).toFixed(0) + 'px system-ui, sans-serif';
      ctx.fillText(String(shown), W - 8, y + rowH * 0.52);
    }
    ctx.restore();
  }

  function drawBoard() {
    if (V.compact) { drawBoardCompact(); return; }
    var b = V.board;
    ctx.save();
    var bg = ctx.createLinearGradient(0, 0, 0, b.h);
    bg.addColorStop(0, 'rgba(13,23,48,0.96)');
    bg.addColorStop(1, 'rgba(9,16,34,0.92)');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, b.h);
    ctx.strokeStyle = 'rgba(57,211,255,0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, b.h - 0.5);
    ctx.lineTo(W, b.h - 0.5);
    ctx.stroke();

    var rowH = b.h / 2;
    var nameW = V.compact ? 34 : 56;
    var totalW = V.compact ? 42 : 70;
    var cellsW = W - nameW - totalW - 8;
    var cw = cellsW / 10;
    var fMain = Math.max(11, Math.min(V.fs * 0.92, cw * 0.46));
    var fSmall = Math.max(9, fMain * 0.72);

    for (var pi = 0; pi < 2; pi++) {
      var p = S.players[pi];
      var sc = playerFrames(p);
      var y = pi * rowH;
      var active = S.turn === pi && S.phase !== 'over';
      if (active) {
        var hl = ctx.createLinearGradient(0, y, W, y);
        hl.addColorStop(0, rgba(p.colour, 0.16));
        hl.addColorStop(1, rgba(p.colour, 0.02));
        ctx.fillStyle = hl;
        ctx.fillRect(0, y, W, rowH);
      }

      // name chip
      ctx.fillStyle = p.colour;
      roundRect(4, y + rowH * 0.18, nameW - 8, rowH * 0.64, 5);
      ctx.fill();
      ctx.fillStyle = '#07101f';
      ctx.font = '800 ' + Math.max(10, fMain * 0.9) + 'px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(p.name, 4 + (nameW - 8) / 2, y + rowH * 0.5 + 0.5);

      var curFrame = currentFrameIndex(p);

      for (var f = 0; f < 10; f++) {
        var fr = sc.frames[f] || { rolls: [], total: null };
        var x = nameW + f * cw;
        var isCur = active && f === curFrame && !p.done;
        ctx.fillStyle = isCur ? 'rgba(255,255,255,0.10)' : 'rgba(255,255,255,0.025)';
        ctx.fillRect(x + 0.5, y + 3, cw - 1, rowH - 6);
        ctx.strokeStyle = isCur ? rgba(p.colour, 0.85) : 'rgba(255,255,255,0.10)';
        ctx.lineWidth = isCur ? 1.6 : 1;
        ctx.strokeRect(x + 0.5, y + 3, cw - 1, rowH - 6);

        if (!V.compact) {
          ctx.fillStyle = 'rgba(234,242,255,0.45)';
          ctx.font = '600 ' + Math.max(9, fSmall * 0.8) + 'px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(String(f + 1), x + cw / 2, y + rowH * 0.17);
        }

        var marks = marksFor(fr);
        ctx.fillStyle = COL.text;
        ctx.font = '800 ' + (fMain * 0.98).toFixed(1) + 'px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
        ctx.textAlign = 'center';
        if (f === 9) {
          ctx.font = '800 ' + (fMain * 0.82).toFixed(1) + 'px system-ui, sans-serif';
          ctx.fillText(marks.join(' '), x + cw / 2, y + rowH * 0.47);
        } else {
          var mx = marks.length > 1 ? [x + cw * 0.3, x + cw * 0.7] : [x + cw / 2];
          for (var mi = 0; mi < marks.length && mi < 2; mi++) {
            ctx.fillText(marks[mi], mx[mi], y + rowH * 0.47);
          }
        }
        if (fr.total !== null && fr.total !== undefined) {
          ctx.fillStyle = 'rgba(234,242,255,0.62)';
          ctx.font = '700 ' + (fSmall * 0.92).toFixed(1) + 'px system-ui, sans-serif';
          ctx.fillText(String(fr.total), x + cw / 2, y + rowH * 0.80);
        }
      }

      // total
      ctx.fillStyle = p.colour;
      ctx.font = '800 ' + (fMain * 1.15).toFixed(1) + 'px system-ui, sans-serif';
      ctx.textAlign = 'right';
      var shown = 0;
      for (var q = sc.frames.length - 1; q >= 0; q--) {
        if (sc.frames[q].total !== null && sc.frames[q].total !== undefined) { shown = sc.frames[q].total; break; }
      }
      ctx.fillText(String(shown), W - 8, y + rowH * 0.52);
    }
    ctx.restore();
  }

  function drawHud() {
    var hd = V.hud;
    var barW = Math.min(V.play.w * (V.compact ? 0.66 : 0.56), 420);
    var barH = clamp(hd.h * 0.17, 9, 16);
    var barX = V.cx - barW / 2 - (V.compact ? 0 : 0);
    var barY = hd.y + hd.h * 0.46;

    ctx.save();
    // label
    ctx.fillStyle = COL.dim;
    ctx.font = '700 ' + Math.max(9, V.fs * 0.52) + 'px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('POWER', barX, barY - 5);

    // track
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    roundRect(barX, barY, barW, barH, barH / 2);
    ctx.fill();

    // fill
    var fillW = barW * clamp(S.power, 0, 1);
    if (fillW > 1) {
      var fg = ctx.createLinearGradient(barX, 0, barX + barW, 0);
      fg.addColorStop(0, '#2f6df6');
      fg.addColorStop(0.55, COL.accent);
      fg.addColorStop(1, COL.accent2);
      ctx.fillStyle = fg;
      roundRect(barX, barY, fillW, barH, barH / 2);
      ctx.fill();
    }

    // ticks
    for (var i = 1; i < 4; i++) {
      var tx = barX + (barW * i) / 4;
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.fillRect(tx, barY, 1, barH);
    }

    // marker
    if (S.phase === 'aim') {
      var mx = barX + barW * clamp(S.power, 0, 1);
      ctx.fillStyle = '#ffffff';
      roundRect(mx - Math.max(2, barH * 0.22), barY - 4, Math.max(4, barH * 0.44), barH + 8, 3);
      ctx.fill();
      ctx.shadowColor = 'rgba(255,255,255,0.7)';
      ctx.shadowBlur = 10;
      ctx.fill();
      ctx.shadowBlur = 0;
    }

    // hook chip
    var hookTxt = Math.abs(S.hook) < 0.08 ? 'STRAIGHT' : (S.hook > 0 ? 'HOOK ►' : '◄ HOOK');
    var chipW = Math.max(78, V.fs * 5.2);
    var chipX = barX + barW + 10;
    if (chipX + chipW > W - 8) chipX = W - chipW - 8;
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    roundRect(chipX, barY - 5, chipW, barH + 10, (barH + 10) / 2);
    ctx.fill();
    ctx.fillStyle = Math.abs(S.hook) < 0.08 ? COL.dim : COL.accent2;
    ctx.font = '700 ' + Math.max(9, V.fs * 0.52) + 'px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(hookTxt, chipX + chipW / 2, barY + barH / 2 + 0.5);

    // prompt
    var prompt = '';
    if (S.phase === 'aim') {
      prompt = S.shots === 0 ? 'Drag to aim · release to throw' : (S.players[S.turn].name + ' — drag to aim · release on the bar');
      if (V.compact) prompt = S.shots === 0 ? 'Drag · release to throw' : S.players[S.turn].name + ' — drag · release';
    } else if (S.phase === 'roll' || S.phase === 'deck') {
      prompt = '';
    }
    if (prompt && S.hintAlpha > 0.02) {
      ctx.globalAlpha = S.hintAlpha;
      ctx.fillStyle = 'rgba(234,242,255,0.72)';
      ctx.font = '600 ' + Math.max(11, V.fs * 0.66) + 'px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(prompt, V.cx, hd.y + hd.h * 0.20);
      ctx.globalAlpha = 1;
    }

    // mute button
    var ms = Math.max(26, Math.min(hd.h * 0.55, 34));
    var mx2 = 10, my2 = hd.y + hd.h - ms - 8;
    V.muteBtn = { x: mx2, y: my2, w: ms, h: ms };
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    roundRect(mx2, my2, ms, ms, 7);
    ctx.fill();
    var muted = S.muted || SDK.muted;
    ctx.strokeStyle = muted ? '#ff7a9c' : 'rgba(234,242,255,0.8)';
    ctx.fillStyle = muted ? '#ff7a9c' : 'rgba(234,242,255,0.8)';
    ctx.lineWidth = 1.6;
    var cxm = mx2 + ms / 2, cym = my2 + ms / 2, u = ms * 0.22;
    ctx.beginPath();
    ctx.moveTo(cxm - u, cym - u * 0.55);
    ctx.lineTo(cxm - u * 0.35, cym - u * 0.55);
    ctx.lineTo(cxm + u * 0.15, cym - u * 1.05);
    ctx.lineTo(cxm + u * 0.15, cym + u * 1.05);
    ctx.lineTo(cxm - u * 0.35, cym + u * 0.55);
    ctx.lineTo(cxm - u, cym + u * 0.55);
    ctx.closePath();
    ctx.fill();
    if (muted) {
      ctx.beginPath();
      ctx.moveTo(cxm + u * 0.5, cym - u * 0.6);
      ctx.lineTo(cxm + u * 1.1, cym + u * 0.6);
      ctx.moveTo(cxm + u * 1.1, cym - u * 0.6);
      ctx.lineTo(cxm + u * 0.5, cym + u * 0.6);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(cxm + u * 0.3, cym, u * 0.7, -0.8, 0.8);
      ctx.stroke();
    }
    ctx.restore();
  }

  /* ---------------- drawing: overlays ---------------- */

  function drawResult() {
    if (S.phase !== 'result' || !S.msg) return;
    var t = S.resultT;
    var pop = t < 0.16 ? ease(t / 0.16) : 1;
    var fade = t > 0.75 ? clamp(1 - (t - 0.75) / 0.3, 0, 1) : 1;
    var big = S.msg === 'STRIKE!' || S.msg === 'SPARE!';
    var size = Math.min(W * 0.16, H * 0.14) * (big ? 1 : 0.72);
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.translate(V.cx, V.play.y + V.play.h * 0.34);
    ctx.scale(0.85 + 0.15 * pop, 0.85 + 0.15 * pop);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '900 ' + size.toFixed(0) + 'px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
    ctx.lineWidth = Math.max(3, size * 0.09);
    ctx.strokeStyle = 'rgba(4,10,24,0.75)';
    ctx.strokeText(S.msg, 0, 0);
    ctx.fillStyle = big ? COL.accent2 : '#ffffff';
    ctx.fillText(S.msg, 0, 0);
    ctx.restore();
  }

  function drawGameOver() {
    if (S.phase !== 'over') return;
    ctx.save();
    ctx.fillStyle = 'rgba(4,9,20,0.78)';
    ctx.fillRect(0, 0, W, H);

    var pw = Math.min(W * 0.86, 460);
    var ph = Math.min(H * 0.7, 320);
    var px = V.cx - pw / 2, py = H / 2 - ph / 2;
    var g = ctx.createLinearGradient(0, py, 0, py + ph);
    g.addColorStop(0, 'rgba(24,38,70,0.98)');
    g.addColorStop(1, 'rgba(11,18,36,0.98)');
    ctx.fillStyle = g;
    roundRect(px, py, pw, ph, 18);
    ctx.fill();
    ctx.strokeStyle = 'rgba(57,211,255,0.35)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    var s0 = playerFrames(S.players[0]), s1 = playerFrames(S.players[1]);
    var t0 = s0.total || 0, t1 = s1.total || 0;
    var headline = t0 === t1 ? 'TIE GAME' : (t0 > t1 ? 'PLAYER 1 WINS' : 'PLAYER 2 WINS');
    var col = t0 === t1 ? COL.accent2 : (t0 > t1 ? COL.p1 : COL.p2);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = col;
    ctx.font = '900 ' + Math.min(pw * 0.085, 30).toFixed(0) + 'px system-ui, sans-serif';
    ctx.fillText(headline, V.cx, py + ph * 0.17);

    ctx.font = '800 ' + Math.min(pw * 0.13, 46).toFixed(0) + 'px system-ui, sans-serif';
    ctx.fillStyle = COL.p1;
    ctx.fillText(String(t0), V.cx - pw * 0.2, py + ph * 0.36);
    ctx.fillStyle = 'rgba(234,242,255,0.35)';
    ctx.font = '700 ' + Math.min(pw * 0.06, 22).toFixed(0) + 'px system-ui, sans-serif';
    ctx.fillText('–', V.cx, py + ph * 0.36);
    ctx.fillStyle = COL.p2;
    ctx.font = '800 ' + Math.min(pw * 0.13, 46).toFixed(0) + 'px system-ui, sans-serif';
    ctx.fillText(String(t1), V.cx + pw * 0.2, py + ph * 0.36);

    var stats = [];
    var st = 0;
    S.players.forEach(function (p) {
      playerFrames(p).frames.forEach(function (f) { if (f.strike) st++; });
    });
    stats.push(st + ' STRIKES');
    stats.push(S.shots + ' SHOTS');
    ctx.fillStyle = 'rgba(234,242,255,0.55)';
    ctx.font = '600 ' + Math.max(11, Math.min(pw * 0.045, 15)).toFixed(0) + 'px system-ui, sans-serif';
    ctx.fillText(stats.join('   ·   '), V.cx, py + ph * 0.50);

    var bw = Math.min(pw * 0.6, 240), bh = Math.max(42, ph * 0.17);
    var bx = V.cx - bw / 2, by = py + ph * 0.62;
    V.rematchBtn = { x: bx, y: by, w: bw, h: bh };
    var bg2 = ctx.createLinearGradient(bx, by, bx + bw, by + bh);
    bg2.addColorStop(0, '#2f6df6');
    bg2.addColorStop(1, '#39d3ff');
    ctx.fillStyle = bg2;
    roundRect(bx, by, bw, bh, bh / 2);
    ctx.fill();
    ctx.fillStyle = '#04101f';
    ctx.font = '900 ' + Math.min(bh * 0.46, 22).toFixed(0) + 'px system-ui, sans-serif';
    ctx.fillText('REMATCH', V.cx, by + bh / 2 + 1);

    ctx.fillStyle = 'rgba(234,242,255,0.42)';
    ctx.font = '600 ' + Math.max(10, Math.min(pw * 0.038, 13)).toFixed(0) + 'px system-ui, sans-serif';
    ctx.fillText('or press R', V.cx, by + bh + Math.max(14, ph * 0.07));
    ctx.restore();
  }

  function drawGate() {
    if (S.phase !== 'gate') return;
    ctx.save();
    ctx.fillStyle = 'rgba(4,9,20,0.82)';
    ctx.fillRect(0, 0, W, H);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    var g = ctx.createLinearGradient(V.cx - 160, 0, V.cx + 160, 0);
    g.addColorStop(0, COL.accent);
    g.addColorStop(1, COL.accent2);
    ctx.fillStyle = g;
    ctx.font = '900 ' + Math.min(W * 0.1, H * 0.1, 52).toFixed(0) + 'px system-ui, sans-serif';
    ctx.fillText('BOWLING DUEL', V.cx, H * 0.4);

    var bw = Math.min(W * 0.5, 220), bh = Math.max(46, H * 0.1);
    var bx = V.cx - bw / 2, by = H * 0.56;
    V.playBtn = { x: bx, y: by, w: bw, h: bh };
    ctx.fillStyle = '#39d3ff';
    roundRect(bx, by, bw, bh, bh / 2);
    ctx.fill();
    ctx.fillStyle = '#04101f';
    ctx.font = '900 ' + Math.min(bh * 0.44, 24).toFixed(0) + 'px system-ui, sans-serif';
    ctx.fillText('PLAY', V.cx, by + bh / 2 + 1);
    ctx.restore();
  }

  function render() {
    ctx.clearRect(0, 0, W, H);
    drawBackground();
    drawLane();
    drawGuide();
    drawPins();
    drawBall();
    drawBoard();
    drawHud();
    drawResult();
    drawGameOver();
    drawGate();
  }

  /* ---------------- flow ---------------- */

  var seed = (function () {
    var m = /[?&]seed=(\d+)/.exec(location.search);
    return m ? parseInt(m[1], 10) : (Date.now() % 100000);
  })();
  function rnd() {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  }

  function startTurn() {
    var p = S.players[S.turn];
    S.phase = 'aim';
    S.standing = p.standing.slice();
    S.power = 0;
    S.powerDir = 1;
    S.sweeping = false;
    S.shot = null;
    S.deck = null;
    S.trail = [];
    S.msg = '';
    S.resultT = 0;
    S.frameIndex = currentFrameIndex(p);
    var drift = (rnd() - 0.5) * (0.16 + 0.03 * S.frameIndex);
    S.hook = clamp(S.hook + drift, -0.8, 0.8);
    if (S.frameIndex === 0 && p.rolls.length === 0) S.hook = clamp(S.hook, -0.35, 0.35);
    S.sweepSpeed = 0.72 + 0.055 * S.frameIndex;
    S.lastDown = 0;
    S.downSeen = 0;
  }

  function beginSweep() {
    if (S.phase !== 'aim' || S.sweeping) return;
    S.sweeping = true;
    S.power = 0;
    S.powerDir = 1;
    S.hintAlpha = Math.max(0, S.hintAlpha - 0.35);
    audio.unlock();
    audio.click();
  }

  function throwBall() {
    if (S.phase !== 'aim' || !S.sweeping) return;
    S.sweeping = false;
    var power = Math.max(C.LANE.MIN_POWER, S.power);
    S.shot = C.createShot({ startX: S.aimX, power: power, hook: S.hook });
    S.phase = 'roll';
    S.trail = [];
    S.shots++;
    if (!S.firstThrowAt) S.firstThrowAt = performance.now();
    audio.startRoll();
    SDK.gameplayStart();
  }

  function knockedCount(deck) { return C.knocked(deck).length; }

  function applyRoll(count, standingBefore) {
    var p = S.players[S.turn];
    var frameBefore = currentFrameIndex(p);
    p.rolls.push(count);
    var frameAfter = currentFrameIndex(p);
    p.done = C.playerDone(p.rolls);
    if (p.done) {
      p.standing = [];
    } else if (frameAfter !== frameBefore || count === standingBefore) {
      p.standing = ALL_PINS.slice();       // new frame, strike or spare: fresh rack
    } else {
      p.standing = p.standing.filter(function (n) { return S.lastKnocked.indexOf(n) === -1; });
    }
  }

  function finishRoll() {
    var standingBefore = S.standing.length;
    var down = C.knocked(S.deck);
    S.lastKnocked = down;
    var count = down.length;
    S.phase = 'result';
    S.resultT = 0;

    if (count === 10 && standingBefore === 10) {
      S.msg = 'STRIKE!'; audio.strike(); SDK.happy('strike');
    } else if (count === standingBefore && standingBefore > 0) {
      S.msg = 'SPARE!'; audio.spare(); SDK.happy('spare');
    } else if (count === 0) {
      S.msg = S.shot && S.shot.gutter ? 'GUTTER' : 'MISS';
    } else {
      S.msg = count + (count === 1 ? ' PIN' : ' PINS');
    }
    applyRoll(count, standingBefore);
  }

  function nextPlayerIndex() {
    var cands = [];
    for (var i = 0; i < 2; i++) if (!S.players[i].done) cands.push(i);
    if (!cands.length) return -1;
    cands.sort(function (a, b) {
      var d = S.players[a].rolls.length - S.players[b].rolls.length;
      return d !== 0 ? d : a - b;
    });
    return cands[0];
  }

  function advance() {
    var nxt = nextPlayerIndex();
    if (nxt === -1) {
      S.phase = 'over';
      S.overAt = performance.now();
      SDK.gameplayStop();
      SDK.sad('game_over');
      return;
    }
    S.turn = nxt;
    startTurn();
  }

  function rematch() {
    var wasOver = S.phase === 'over';
    S.phase = 'wait';           // block input while an ad may play
    var restart = function () {
      newGame();
      startTurn();
    };
    if (wasOver) {
      SDK.ad('midgame').then(restart, restart);
    } else {
      restart();
    }
  }

  /* ---------------- input ---------------- */

  var drag = { active: false, x: 0, moved: 0 };

  function hit(btn, x, y) {
    return btn && x >= btn.x && x <= btn.x + btn.w && y >= btn.y && y <= btn.y + btn.h;
  }

  function pointerPos(e) {
    var r = canvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  function onDown(e) {
    var pos = pointerPos(e);
    audio.unlock();

    if (hit(V.muteBtn, pos.x, pos.y)) {
      S.muted = !(S.muted || SDK.muted) ? true : false;
      audio.setMuted(S.muted);
      audio.click();
      return;
    }
    if (S.phase === 'gate') {
      if (hit(V.playBtn, pos.x, pos.y)) {
        S.phase = 'wait';
        SDK.ad('midgame').then(function () { newGame(); startTurn(); }, function () { newGame(); startTurn(); });
      }
      return;
    }
    if (S.phase === 'over') {
      if (hit(V.rematchBtn, pos.x, pos.y)) { audio.click(); rematch(); }
      return;
    }
    if (S.phase !== 'aim') return;

    drag.active = true;
    drag.x = pos.x;
    drag.moved = 0;
    beginSweep();
    e.preventDefault();
  }

  function onMove(e) {
    if (!drag.active || S.phase !== 'aim') return;
    var pos = pointerPos(e);
    var dx = pos.x - drag.x;
    drag.x = pos.x;
    drag.moved += Math.abs(dx);
    S.aimX = clamp(S.aimX + (dx / V.nearHalf) * 0.55, -0.78, 0.78);
    e.preventDefault();
  }

  function onUp(e) {
    if (!drag.active) return;
    drag.active = false;
    if (S.phase === 'aim' && S.sweeping) throwBall();
    e.preventDefault();
  }

  function onKey(e) {
    if (e.repeat) return;
    var k = e.key;
    if (k === 'ArrowLeft' || k === 'a' || k === 'A') {
      S.aimX = clamp(S.aimX - 0.05, -0.78, 0.78); e.preventDefault();
    } else if (k === 'ArrowRight' || k === 'd' || k === 'D') {
      S.aimX = clamp(S.aimX + 0.05, -0.78, 0.78); e.preventDefault();
    } else if (k === ' ' || k === 'Spacebar') {
      e.preventDefault();
      if (S.phase === 'aim' && !S.sweeping) { beginSweep(); }
      else if (S.phase === 'aim' && S.sweeping) { throwBall(); }
      else if (S.phase === 'over') { rematch(); }
    } else if (k === 'r' || k === 'R') {
      if (S.phase === 'over') rematch();
    } else if (k === 'm' || k === 'M') {
      S.muted = !S.muted;
      audio.setMuted(S.muted);
    }
  }

  /* ---------------- loop ---------------- */

  function update(dt) {
    S.gameT += dt;
    if (S.hintAlpha > 0 && S.shots > 0) S.hintAlpha = Math.max(0, S.hintAlpha - dt * 0.8);

    if (S.phase === 'aim' && S.sweeping) {
      S.power += S.powerDir * S.sweepSpeed * dt;
      if (S.power >= 1) { S.power = 1; S.powerDir = -1; }
      if (S.power <= 0) { S.power = 0; S.powerDir = 1; }
    }

    if (S.phase === 'roll' && S.shot) {
      var before = S.shot.y;
      C.stepShot(S.shot, dt);
      if (S.shot.y - before > 0) {
        S.trail.push({ x: S.shot.x, y: S.shot.y });
        if (S.trail.length > 26) S.trail.shift();
      }
      if (S.shot.done) {
        audio.stopRoll();
        var gx = S.shot.gutter ? (S.shot.x > 0 ? 1.28 : -1.28) : S.shot.x;
        S.deck = C.createDeck(S.standing, { x: gx, vx: S.shot.gutter ? 0 : S.shot.vx, vy: S.shot.vy });
        S.phase = 'deck';
        S.downSeen = 0;
      }
    }

    if (S.phase === 'deck' && S.deck) {
      C.stepDeck(S.deck, dt);
      var dn = knockedCount(S.deck);
      if (dn > S.downSeen) {
        S.downSeen = dn;
        audio.pinHit(0.45 + 0.55 * Math.min(1, dn / 6));
      }
      if (S.deck.settled) finishRoll();
    }

    if (S.phase === 'result') {
      S.resultT += dt;
      if (S.resultT > 0.9) advance();
    }
  }

  function frame(ts) {
    if (!last) last = ts;
    var dt = Math.min(0.05, (ts - last) / 1000);
    last = ts;
    if (!paused && !SDK.inAd) update(dt * (S.timeScale || 1));
    render();
    requestAnimationFrame(frame);
  }

  function onResize() {
    layout();
  }

  /* ---------------- boot ---------------- */

  function boot() {
    layout();
    newGame();
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    canvas.addEventListener('pointerdown', onDown, { passive: false });
    canvas.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp, { passive: false });
    window.addEventListener('pointercancel', onUp, { passive: false });
    window.addEventListener('keydown', onKey);
    window.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    SDK.onPause(function () { paused = true; audio.stopRoll(); });
    SDK.onResume(function () { paused = false; last = 0; });
    SDK.onMute(function () { if (SDK.muted) audio.setMuted(true); });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { paused = true; audio.stopRoll(); }
      else { paused = false; last = 0; }
    });

    SDK.init().then(function () {
      SDK.ready();
      if (SDK.needsStartGate()) {
        S.phase = 'gate';
      } else {
        startTurn();
      }
      requestAnimationFrame(frame);
    }).catch(function () {
      startTurn();
      requestAnimationFrame(frame);
    });

    // exposed for the automated play tests
    window.__bd = {
      state: function () {
        return {
          phase: S.phase, turn: S.turn, aimX: S.aimX, power: S.power, hook: S.hook,
          shots: S.shots, frame: currentFrameIndex(S.players[S.turn]),
          rolls: [S.players[0].rolls.slice(), S.players[1].rolls.slice()],
          totals: [playerFrames(S.players[0]).total, playerFrames(S.players[1]).total],
          standing: S.standing.slice(), msg: S.msg, platform: SDK.platform,
          durationMs: S.firstThrowAt && S.overAt ? Math.round(S.overAt - S.firstThrowAt) : null,
          view: { w: V.w, h: V.h, nearHalf: V.nearHalf, boardH: V.board.h, hudY: V.hud.y }
        };
      },
      forceThrow: function (aim, power) {
        if (S.phase !== 'aim') return false;
        S.aimX = aim; S.power = power; S.sweeping = true;
        throwBall();
        return true;
      },
      setHook: function (h) { S.hook = h; },
      autoPlay: function (speed) {
        S.timeScale = speed || 1;
        return new Promise(function (resolve) {
          var iv = setInterval(function () {
            if (S.phase === 'over') { clearInterval(iv); resolve(window.__bd.state()); return; }
            if (S.phase === 'aim') {
              var i = S.shots;
              var aims = [0.12, 0.16, 0.10, 0.18, 0.14, 0.08];
              var pw = [0.55, 0.62, 0.5, 0.58, 0.66, 0.52];
              S.aimX = aims[i % aims.length];
              S.hook = i % 3 === 0 ? 0.1 : (i % 3 === 1 ? -0.12 : 0.2);
              S.power = pw[i % pw.length];
              S.sweeping = true;
              throwBall();
            }
          }, 40);
        });
      }
    };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
