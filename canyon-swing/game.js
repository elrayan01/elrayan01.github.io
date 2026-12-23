/* Canyon Swing - a one-button rope-swing distance runner.
 * Plain canvas 2D + vanilla JS. No libraries, no external requests.
 * All art and audio are generated in code at runtime.
 */
(function () {
  'use strict';

  var canvas = document.getElementById('game');
  var ctx = canvas.getContext('2d', { alpha: false });

  var W = 1, H = 1, DPR = 1;
  var view = { scale: 1, w: 900, h: 560 };

  // Touch devices get touch wording in the menu hint, desktop gets keys.
  var touchInput = false;
  function detectTouch() {
    touchInput = ('ontouchstart' in window) ||
      (navigator.maxTouchPoints || 0) > 0 ||
      !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  }

  function resize() {
    detectTouch();
    var r = canvas.parentElement.getBoundingClientRect();
    W = Math.max(1, Math.round(r.width || window.innerWidth));
    H = Math.max(1, Math.round(r.height || window.innerHeight));
    DPR = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    canvas.width = Math.round(W * DPR);
    canvas.height = Math.round(H * DPR);
    // Portrait gets a tighter horizontal window so the runner stays readable.
    var baseW = W < H ? 640 : 900;
    var baseH = 560;
    var s = Math.min(W / baseW, H / baseH);
    view.scale = s;
    view.w = W / s;
    view.h = H / s;
  }

  // ---------------------------------------------------------------- storage
  var STORE_KEY = 'canyonswing.v1';
  function loadStore() {
    try {
      var raw = window.localStorage.getItem(STORE_KEY);
      if (!raw) return { best: 0, muted: false };
      var o = JSON.parse(raw);
      return { best: Math.max(0, o.best | 0), muted: !!o.muted };
    } catch (e) { return { best: 0, muted: false }; }
  }
  function saveStore() {
    try { window.localStorage.setItem(STORE_KEY, JSON.stringify(store)); } catch (e) {}
  }
  var store = loadStore();

  // ------------------------------------------------------------------ audio
  var Audio = {
    ctx: null, master: null, muted: store.muted, ready: false,
    ensure: function () {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') { try { this.ctx.resume(); } catch (e) {} }
        return this.ctx;
      }
      try {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        this.ctx = new AC();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : 0.5;
        this.master.connect(this.ctx.destination);
        this.ready = true;
      } catch (e) { this.ctx = null; }
      return this.ctx;
    },
    now: function () { return this.ctx ? this.ctx.currentTime : 0; },
    setMuted: function (m) {
      this.muted = !!m;
      if (this.master) {
        try { this.master.gain.setTargetAtTime(this.muted ? 0 : 0.5, this.now(), 0.02); } catch (e) {}
      }
      store.muted = this.muted; saveStore();
      GamePixAdapter.setMuted(this.muted);
    },
    suspend: function () {
      if (this.ctx && this.ctx.state === 'running') { try { this.ctx.suspend(); } catch (e) {} }
    },
    resume: function () {
      if (this.ctx && this.ctx.state === 'suspended' && !this.muted) { try { this.ctx.resume(); } catch (e) {} }
    },
    tone: function (type, f0, f1, dur, vol, delay) {
      var c = this.ensure(); if (!c || this.muted) return;
      var t = c.currentTime + (delay || 0);
      var o = c.createOscillator(), g = c.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f0, t);
      if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(Math.max(0.001, vol), t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(this.master);
      o.start(t); o.stop(t + dur + 0.02);
    },
    noise: function (dur, vol, f0, f1, q, delay) {
      var c = this.ensure(); if (!c || this.muted) return;
      var t = c.currentTime + (delay || 0);
      var n = Math.floor(c.sampleRate * dur);
      var buf = c.createBuffer(1, Math.max(1, n), c.sampleRate);
      var d = buf.getChannelData(0);
      for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
      var src = c.createBufferSource(); src.buffer = buf;
      var bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = q || 1.2;
      bp.frequency.setValueAtTime(f0, t);
      if (f1) bp.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur);
      var g = c.createGain();
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(bp); bp.connect(g); g.connect(this.master);
      src.start(t); src.stop(t + dur + 0.02);
    },
    swing: function () { this.noise(0.28, 0.30, 1500, 320, 0.9); this.tone('sine', 220, 90, 0.18, 0.10); },
    release: function () { this.tone('triangle', 700, 1500, 0.16, 0.13); this.noise(0.22, 0.16, 900, 2600, 1.4); },
    coin: function () { this.tone('square', 1046, 1046, 0.07, 0.09); this.tone('square', 1568, 1568, 0.10, 0.08, 0.06); },
    land: function () { this.noise(0.12, 0.18, 260, 120, 0.8); },
    death: function () { this.tone('sawtooth', 320, 70, 0.55, 0.16); this.noise(0.4, 0.20, 700, 90, 0.7); },
    click: function () { this.tone('square', 620, 620, 0.045, 0.10); }
  };

  // ------------------------------------------------------------------ tuning
  var G = 1550;              // gravity (world units / s^2)
  var RUN0 = 300, RUN1 = 470; // auto-run speed at start / at max distance
  var PUMP = 600;           // tangential thrust while the rope is held
  var MAXSPEED = 980;
  var R = 15;                // runner radius
  var ANCHOR_RANGE = 600;    // how far ahead the rope can reach
  var MIN_ROPE = 110;
  var DEATH_Y = 1500;
  var METERS = 0.1;          // world units -> displayed metres

  // ------------------------------------------------------------------- world
  var world = { ledges: [], anchors: [], coins: [], genX: 0, lastY: 0, gap: 0 };

  function resetWorld() {
    world.ledges = [{ x0: -1200, x1: 660, y: 0 }];
    world.anchors = [];
    world.coins = [];
    world.genX = 660;
    world.lastY = 0;
    world.gap = 0;
  }

  function genAhead(untilX) {
    while (world.genX < untilX) {
      var i = world.gap++;
      var d = Math.min(1, i / 34);                                  // difficulty 0..1
      var gap = 165 + d * 175 + Math.random() * 45;                 // 190 -> 500
      var lw = 560 - d * 180 + Math.random() * 90;                  // 460 -> 210
      var ny = world.lastY + (Math.random() * 2 - 1) * (25 + d * 65);
      ny = Math.max(-110, Math.min(170, ny));
      var start = world.genX, end = start + gap;
      var count = gap > 360 ? 2 : 1;
      for (var k = 0; k < count; k++) {
        world.anchors.push({
          x: start + gap * (0.42 + Math.random() * 0.16) + (count > 1 ? (k - 0.5) * gap * 0.42 : 0),
          y: -385 - Math.random() * 55 - d * 55,
          seed: Math.random()
        });
      }
      var cn = 3 + (Math.random() * 3 | 0);
      for (var c = 0; c < cn; c++) {
        var t = (c + 0.5) / cn;
        world.coins.push({
          x: start + gap * t,
          y: -235 - Math.sin(t * Math.PI) * 85,
          taken: false, seed: Math.random()
        });
      }
      world.ledges.push({ x0: end, x1: end + lw, y: ny });
      world.genX = end + lw;
      world.lastY = ny;
    }
  }

  function ledgeAt(x) {
    for (var i = world.ledges.length - 1; i >= 0; i--) {
      var L = world.ledges[i];
      if (x >= L.x0 && x <= L.x1) return L;
    }
    return null;
  }

  // ------------------------------------------------------------------ player
  var player = { x: 0, y: -R, vx: 0, vy: 0, grounded: true, rope: null, cooldown: 0 };
  var run = { speed: RUN0, maxX: 0, coins: 0, time: 0, best: store.best };
  var state = 'menu';        // menu | play | paused | dead
  var deadAt = 0;
  var flash = 0;             // hit-flash timer
  var cam = { x: -200, y: -300 };

  function resetPlayer() {
    player.x = 0; player.y = -R; player.vx = RUN0; player.vy = 0;
    player.grounded = true; player.rope = null; player.cooldown = 0;
    run.speed = RUN0; run.maxX = 0; run.coins = 0; run.time = 0;
    cam.x = 0 - view.w * 0.34;
    cam.y = -view.h * 0.42;
  }

  function nearestAnchor() {
    var best = null, bestD = 1e9;
    for (var i = 0; i < world.anchors.length; i++) {
      var a = world.anchors[i];
      var dx = a.x - player.x;
      if (dx < -40) continue;                       // already behind us
      var dy = a.y - player.y;
      if (dy > -60) continue;                       // must be above the runner
      var dist = Math.sqrt(dx * dx + dy * dy);
      if (dist > ANCHOR_RANGE || dist < 90) continue;
      if (dist < bestD) { bestD = dist; best = a; }
    }
    return best;
  }

  function attach() {
    if (player.rope || player.cooldown > 0) return false;
    var a = nearestAnchor();
    if (!a) return false;
    var dx = player.x - a.x, dy = player.y - a.y;
    var d = Math.sqrt(dx * dx + dy * dy);
    player.rope = { anchor: a, len: Math.max(300, d) };
    Audio.swing();
    burst(player.x, player.y, 6, 90, '#ffd9a0');
    return true;
  }

  function detach() {
    if (!player.rope) return;
    player.rope = null;
    player.cooldown = 0.14;
    // a small launch kick so releasing always feels rewarding
    var sp = Math.sqrt(player.vx * player.vx + player.vy * player.vy) || 1;
    var boost = 40 + Math.min(70, sp * 0.07);
    player.vx += (player.vx / sp) * boost;
    player.vy += (player.vy / sp) * boost;
    Audio.release();
    burst(player.x, player.y, 8, 130, '#ffe9c4');
  }

  function clampSpeed() {
    var sp = Math.sqrt(player.vx * player.vx + player.vy * player.vy);
    if (sp > MAXSPEED) { player.vx *= MAXSPEED / sp; player.vy *= MAXSPEED / sp; }
  }

  // --------------------------------------------------------------- particles
  var parts = [];
  function burst(x, y, n, spd, color) {
    for (var i = 0; i < n; i++) {
      var a = Math.random() * Math.PI * 2, s = spd * (0.35 + Math.random());
      parts.push({ x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
        life: 0.35 + Math.random() * 0.5, max: 0.85, color: color, r: 1.6 + Math.random() * 2.6 });
    }
  }
  function updateParts(dt) {
    for (var i = parts.length - 1; i >= 0; i--) {
      var p = parts[i];
      p.life -= dt;
      if (p.life <= 0) { parts.splice(i, 1); continue; }
      p.vy += 900 * dt; p.vx *= 0.98; p.vy *= 0.98;
      p.x += p.vx * dt; p.y += p.vy * dt;
    }
  }

  // ------------------------------------------------------------------ physics
  function stepPhysics(dt) {
    player.cooldown = Math.max(0, player.cooldown - dt);
    run.time += dt;
    run.speed = RUN0 + Math.min(1, run.maxX / 9000) * (RUN1 - RUN0);

    if (player.grounded) {
      var L = ledgeAt(player.x);
      if (!L) { player.grounded = false; player.vy = 0; }
      else {
        player.x += run.speed * dt;
        player.y = L.y - R;
        player.vx = run.speed; player.vy = 0;
        if (player.x > L.x1) { player.grounded = false; }
      }
    } else if (player.rope) {
      var a = player.rope.anchor;
      player.vy += G * dt;
      var rx = player.x - a.x, ry = player.y - a.y;
      var rl = Math.sqrt(rx * rx + ry * ry) || 1;
      var tx = -ry / rl, ty = rx / rl;
      if (ry > 0) {
        var tan = player.vx * tx + player.vy * ty;
        var dir = tan >= 0 ? 1 : -1;
        player.vx += tx * dir * PUMP * dt;
        player.vy += ty * dir * PUMP * dt;
      } else {
        // above the anchor the swing bleeds energy: keeps the arc a pendulum
        var damp = Math.pow(0.985, dt * 120);
        player.vx *= damp; player.vy *= damp;
      }
      player.x += player.vx * dt;
      player.y += player.vy * dt;
      rx = player.x - a.x; ry = player.y - a.y;
      rl = Math.sqrt(rx * rx + ry * ry) || 1;
      if (rl > player.rope.len) {
        var nx = rx / rl, ny = ry / rl;
        player.x = a.x + nx * player.rope.len;
        player.y = a.y + ny * player.rope.len;
        var vr = player.vx * nx + player.vy * ny;
        if (vr > 0) { player.vx -= nx * vr; player.vy -= ny * vr; }
      }
      player.rope.len = Math.max(260, player.rope.len - 14 * dt);
      clampSpeed();
    } else {
      player.vy += G * dt;
      var prevFeet = player.y + R;
      player.x += player.vx * dt;
      player.y += player.vy * dt;
      var feet = player.y + R;
      if (player.vy > 0) {
        var land = ledgeAt(player.x);
        var crossed = !!land && prevFeet <= land.y + 1 && feet >= land.y;
        if (!crossed) {
          // forgiving catch on the near lip of the next ledge
          for (var li = 0; li < world.ledges.length; li++) {
            var LL = world.ledges[li];
            if (player.x > LL.x0 - 40 && player.x < LL.x0 + 26 && feet > LL.y - 80 && feet < LL.y + 45) {
              land = LL; crossed = true; player.x = LL.x0 + 10; break;
            }
          }
        }
        if (crossed) {
          player.y = land.y - R;
          player.grounded = true;
          player.vy = 0;
          player.vx = run.speed;
          player.rope = null;
          player.cooldown = 0.1;
          Audio.land();
          burst(player.x, land.y, 7, 110, '#c9a37a');
        }
      }
      clampSpeed();
    }

    // coins
    for (var i = 0; i < world.coins.length; i++) {
      var c = world.coins[i];
      if (c.taken) continue;
      var dx = c.x - player.x, dy = c.y - player.y;
      if (dx * dx + dy * dy < 46 * 46) {
        c.taken = true; run.coins++; Audio.coin();
        burst(c.x, c.y, 8, 120, '#ffe07a');
      }
    }

    if (player.x > run.maxX) run.maxX = player.x;
    if (player.y > DEATH_Y) die();

    // keep the course generated ahead of the runner
    genAhead(player.x + view.w * 1.8);
    if (world.ledges.length > 40) {
      var cut = player.x - view.w * 3;
      world.ledges = world.ledges.filter(function (L) { return L.x1 > cut; });
      world.anchors = world.anchors.filter(function (A) { return A.x > cut; });
      world.coins = world.coins.filter(function (C) { return C.x > cut && !C.taken; });
    }
  }

  function updateCamera(dt) {
    var tx = player.x - view.w * (state === 'menu' ? 0.13 : 0.34);
    var ty = -150 - view.h * 0.5;                       // frames the anchors and the ledges
    if (player.y > 40) ty = player.y - view.h * 0.42;   // follow a fall into the chasm
    if (player.y < -330) ty = Math.min(ty, player.y - view.h * 0.22);
    ty = Math.max(-1400, Math.min(700, ty));
    var k = 1 - Math.exp(-6 * dt);
    cam.x += (tx - cam.x) * k;
    cam.y += (ty - cam.y) * k;
  }

  // -------------------------------------------------------------- game state
  function startRun() {
    resetWorld();
    resetPlayer();
    parts.length = 0;
    genAhead(player.x + view.w * 2);
    state = 'play';
    Audio.ensure();
    Audio.click();
    GamePixAdapter.gameplayStarted();
    flash = 0;
  }

  function die() {
    if (state !== 'play') return;
    state = 'dead';
    deadAt = performance.now();
    player.rope = null;
    // snap the view back to the canyon so the game-over screen reads as a place
    cam.x = player.x - view.w * 0.34;
    cam.y = -150 - view.h * 0.5;
    Audio.death();
    burst(player.x, player.y, 22, 260, '#ff9b6a');
    var m = Math.floor(run.maxX * METERS);
    if (m > store.best) { store.best = m; saveStore(); }
    GamePixAdapter.gameplayEnded();
    GamePixAdapter.submitScore(m);
  }

  function pauseGame() {
    if (state !== 'play') return;
    state = 'paused';
    Audio.suspend();
  }
  function resumeGame() {
    if (state !== 'paused') return;
    state = 'play';
    Audio.resume();
  }

  function meters() { return Math.floor(run.maxX * METERS); }

  // --------------------------------------------------------------- rendering
  var FONT = '"Trebuchet MS","Segoe UI",system-ui,-apple-system,sans-serif';

  function screenSpace() { ctx.setTransform(DPR, 0, 0, DPR, 0, 0); }
  function worldSpace() {
    var s = view.scale * DPR;
    ctx.setTransform(s, 0, 0, s, -cam.x * s, -cam.y * s);
  }
  function text(str, x, y, size, weight, color, align, alpha) {
    ctx.globalAlpha = alpha === undefined ? 1 : alpha;
    ctx.fillStyle = color;
    ctx.font = weight + ' ' + size + 'px ' + FONT;
    ctx.textAlign = align || 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(str, x, y);
    ctx.globalAlpha = 1;
  }
  function roundRect(x, y, w, h, r) {
    var rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function mesaH(x, seed) {
    var a = Math.sin(x * 0.0021 + seed) * 0.5 + 0.5;
    var b = Math.sin(x * 0.0057 + seed * 2.3) * 0.5 + 0.5;
    var c = Math.sin(x * 0.0131 + seed * 4.7) * 0.5 + 0.5;
    var h = 0.55 * a + 0.30 * b + 0.15 * c;
    return Math.round(h * 7) / 7;
  }

  function ridge(baseY, amp, color, par, seed, alpha) {
    var off = cam.x * par;
    ctx.beginPath();
    ctx.moveTo(-20, H + 10);
    for (var sx = -20; sx <= W + 20; sx += 5) {
      var wx = (sx + off) * 1.0;
      ctx.lineTo(sx, baseY - mesaH(wx, seed) * amp);
    }
    ctx.lineTo(W + 20, H + 10);
    ctx.closePath();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  var HORIZON = -130;

  function drawSky(t) {
    var hy = (HORIZON - cam.y) * view.scale;   // screen y of the canyon rim
    var skyH = Math.max(hy, 40);
    var g = ctx.createLinearGradient(0, 0, 0, skyH);
    g.addColorStop(0, '#150c24');
    g.addColorStop(0.35, '#3a1a3f');
    g.addColorStop(0.62, '#7d3040');
    g.addColorStop(0.82, '#c9614a');
    g.addColorStop(1, '#f2a267');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, skyH + 2);

    ctx.fillStyle = '#fff4d8';
    for (var i = 0; i < 52; i++) {
      var sx = ((i * 971 + 131) % 1000) / 1000 * W;
      var sy = ((i * 613 + 47) % 1000) / 1000 * skyH * 0.72;
      var tw = 0.30 + 0.35 * Math.sin(t * 1.6 + i);
      ctx.globalAlpha = Math.max(0, tw * (1 - sy / (skyH * 0.95)));
      ctx.fillRect(sx, sy, 1.8, 1.8);
    }
    ctx.globalAlpha = 1;

    var sunX = W * 0.74, sunY = skyH - Math.min(W, H) * 0.055, sunR = Math.min(W, H) * 0.075;
    var sg = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, sunR * 5);
    sg.addColorStop(0, 'rgba(255,232,180,0.95)');
    sg.addColorStop(0.14, 'rgba(255,190,125,0.55)');
    sg.addColorStop(0.45, 'rgba(240,130,90,0.16)');
    sg.addColorStop(1, 'rgba(240,120,90,0)');
    ctx.fillStyle = sg;
    ctx.fillRect(sunX - sunR * 5, sunY - sunR * 5, sunR * 10, sunR * 10);
    ctx.fillStyle = '#ffeec4';
    ctx.beginPath(); ctx.arc(sunX, sunY, sunR, 0, 6.2832); ctx.fill();

    // layered mesas sitting on the canyon rim
    ridge(skyH + 2, Math.max(60, skyH * 0.30), '#5c2745', 0.05, 1.7, 0.85);
    ridge(skyH + 2, Math.max(45, skyH * 0.22), '#40193a', 0.12, 4.3, 0.9);
    ridge(skyH + 2, Math.max(30, skyH * 0.15), '#2a1030', 0.24, 8.1, 0.95);

    var hz = ctx.createLinearGradient(0, skyH - H * 0.22, 0, skyH + 6);
    hz.addColorStop(0, 'rgba(255,175,120,0)');
    hz.addColorStop(1, 'rgba(255,180,130,0.22)');
    ctx.fillStyle = hz;
    ctx.fillRect(0, skyH - H * 0.22, W, H * 0.22 + 6);
  }

  function drawVoid() {
    var top = HORIZON, bot = 2200;
    var g = ctx.createLinearGradient(0, top, 0, top + 900);
    g.addColorStop(0, '#4a2038');
    g.addColorStop(0.14, '#2d1330');
    g.addColorStop(0.45, '#180b1e');
    g.addColorStop(1, '#0a0512');
    ctx.fillStyle = g;
    var x0 = cam.x - 260, x1 = cam.x + view.w + 260;
    ctx.fillRect(x0, top, x1 - x0, bot - top);

    // far canyon wall just under the rim
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.moveTo(x0, top + 420);
    for (var x = x0; x <= x1; x += 14) {
      ctx.lineTo(x, top + 60 + mesaH(x * 2.3, 3.4) * 190);
    }
    ctx.lineTo(x1, top + 420);
    ctx.closePath();
    ctx.fillStyle = '#25122c';
    ctx.fill();
    ctx.globalAlpha = 1;

    // mist in the depths
    var m = ctx.createLinearGradient(0, top + 150, 0, top + 520);
    m.addColorStop(0, 'rgba(255,150,110,0)');
    m.addColorStop(0.55, 'rgba(255,140,110,0.10)');
    m.addColorStop(1, 'rgba(255,140,110,0)');
    ctx.fillStyle = m;
    ctx.fillRect(x0, top + 150, x1 - x0, 370);
  }

  function drawLedge(L) {
    var x0 = L.x0, x1 = L.x1, y = L.y;
    if (x1 < cam.x - 200 || x0 > cam.x + view.w + 200) return;
    var w = x1 - x0, h = 520;
    var g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, '#6b3d45');
    g.addColorStop(0.18, '#4d2935');
    g.addColorStop(0.5, '#2a1526');
    g.addColorStop(1, '#150a19');
    ctx.fillStyle = g;
    var jag = (L.x0 % 97) / 97;
    ctx.beginPath();
    ctx.moveTo(x0, y);
    ctx.lineTo(x1, y);
    ctx.lineTo(x1 - 8, y + 70 + jag * 40);
    ctx.lineTo(x1 - 34, y + 150 + jag * 60);
    ctx.lineTo(x1 - 22, y + 260);
    ctx.lineTo(x1 - 46, y + 380);
    ctx.lineTo(x1 - 60, y + h);
    ctx.lineTo(x0 + 54, y + h);
    ctx.lineTo(x0 + 38, y + 360);
    ctx.lineTo(x0 + 14, y + 240);
    ctx.lineTo(x0 + 26, y + 130);
    ctx.closePath();
    ctx.fill();

    // strata
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.lineTo(x1 - 60, y + h); ctx.lineTo(x0 + 54, y + h);
    ctx.closePath();
    ctx.clip();
    ctx.strokeStyle = 'rgba(255,170,120,0.055)';
    ctx.lineWidth = 2;
    for (var i = 1; i < 9; i++) {
      var yy = y + i * 46 + Math.sin(L.x0 + i) * 7;
      ctx.beginPath();
      ctx.moveTo(x0, yy);
      ctx.lineTo(x1, yy + 6);
      ctx.stroke();
    }
    ctx.restore();

    // sunlit top edge
    var tg = ctx.createLinearGradient(0, y - 4, 0, y + 13);
    tg.addColorStop(0, '#ffcf95');
    tg.addColorStop(1, '#a35f43');
    ctx.fillStyle = tg;
    ctx.fillRect(x0, y - 3, w, 12);
    ctx.fillStyle = 'rgba(255,240,210,0.85)';
    ctx.fillRect(x0, y - 4, w, 2.5);

    // edge shadow + scrub
    ctx.fillStyle = 'rgba(20,8,20,0.55)';
    ctx.fillRect(x0, y + 9, w, 5);
    for (var s = 0; s < w; s += 46) {
      var bx = x0 + 14 + ((s * 37) % Math.max(1, w - 24));
      var bh = 6 + ((s * 13) % 9);
      ctx.fillStyle = 'rgba(30,52,38,0.95)';
      ctx.beginPath();
      ctx.moveTo(bx, y - 2);
      ctx.lineTo(bx + 3, y - 2 - bh);
      ctx.lineTo(bx + 6, y - 2);
      ctx.closePath();
      ctx.fill();
    }
    // right edge glow (where the drop starts)
    ctx.strokeStyle = 'rgba(255,190,130,0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x1 - 1, y - 2); ctx.lineTo(x1 - 1, y + 24); ctx.stroke();
  }

  function drawAnchor(a, t, active) {
    var pulse = 0.5 + 0.5 * Math.sin(t * 2.4 + a.seed * 9);
    // chain up into the haze
    ctx.strokeStyle = 'rgba(180,160,150,0.45)';
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 9]);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y - 620);
    ctx.lineTo(a.x, a.y - 18);
    ctx.stroke();
    ctx.setLineDash([]);

    // stone block the ring hangs from
    var bg = ctx.createLinearGradient(a.x - 16, a.y - 34, a.x + 16, a.y);
    bg.addColorStop(0, '#6a4a48');
    bg.addColorStop(1, '#33202c');
    ctx.fillStyle = bg;
    roundRect(a.x - 16, a.y - 36, 32, 26, 6);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,214,160,0.55)';
    ctx.fillRect(a.x - 16, a.y - 36, 32, 2);

    // glow ring
    var g = ctx.createRadialGradient(a.x, a.y - 2, 1, a.x, a.y - 2, 40 + pulse * 10);
    g.addColorStop(0, 'rgba(255,205,120,' + (active ? 0.55 : 0.30) + ')');
    g.addColorStop(1, 'rgba(255,170,90,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(a.x, a.y - 2, 50, 0, 6.2832); ctx.fill();

    ctx.strokeStyle = active ? '#ffe3a8' : '#d8a86a';
    ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.arc(a.x, a.y - 2, 11, 0, 6.2832); ctx.stroke();
    ctx.strokeStyle = 'rgba(90,50,40,0.8)';
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(a.x, a.y - 2, 11, 0, 6.2832); ctx.stroke();
  }

  function drawCoin(c, t) {
    var spin = Math.abs(Math.cos(t * 3.1 + c.seed * 7));
    var rx = 3 + 9 * spin, ry = 11;
    ctx.save();
    ctx.translate(c.x, c.y);
    var g = ctx.createRadialGradient(-3, -4, 1, 0, 0, 14);
    g.addColorStop(0, '#fff3c4');
    g.addColorStop(0.6, '#ffc94d');
    g.addColorStop(1, '#c8862a');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.ellipse(0, 0, Math.max(1.5, rx), ry, 0, 0, 6.2832); ctx.fill();
    ctx.strokeStyle = 'rgba(120,70,20,0.75)';
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.ellipse(0, 0, Math.max(1.5, rx), ry, 0, 0, 6.2832); ctx.stroke();
    if (spin > 0.45) {
      ctx.fillStyle = 'rgba(255,255,235,0.75)';
      ctx.beginPath(); ctx.ellipse(-rx * 0.25, -ry * 0.28, Math.max(0.8, rx * 0.22), ry * 0.34, 0, 0, 6.2832); ctx.fill();
    }
    ctx.restore();
  }

  function drawRope() {
    var r = player.rope; if (!r) return;
    var a = r.anchor;
    var dx = player.x - a.x, dy = player.y - a.y;
    var d = Math.sqrt(dx * dx + dy * dy);
    var sag = Math.max(0, r.len - d) * 0.55;
    var mx = (a.x + player.x) / 2, my = (a.y - 2 + player.y) / 2 + sag;
    ctx.strokeStyle = 'rgba(20,10,16,0.5)';
    ctx.lineWidth = 4.6;
    ctx.beginPath(); ctx.moveTo(a.x, a.y - 2); ctx.quadraticCurveTo(mx, my, player.x, player.y); ctx.stroke();
    ctx.strokeStyle = '#efdcb4';
    ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(a.x, a.y - 2); ctx.quadraticCurveTo(mx, my, player.x, player.y); ctx.stroke();
  }

  function drawRunner(t) {
    var px = player.x, py = player.y;
    var sp = Math.sqrt(player.vx * player.vx + player.vy * player.vy);
    var tilt = 0;
    if (!player.grounded) tilt = Math.max(-0.55, Math.min(0.55, Math.atan2(player.vy, Math.abs(player.vx) + 40) * 0.4));

    // speed streaks
    if (sp > 620 && !player.grounded) {
      ctx.strokeStyle = 'rgba(255,220,180,' + Math.min(0.4, (sp - 620) / 2400) + ')';
      ctx.lineWidth = 1.6;
      for (var i = 0; i < 3; i++) {
        var oy = -8 + i * 9;
        var len = 16 + i * 7;
        ctx.beginPath();
        ctx.moveTo(px - player.vx * 0.03 - len, py + oy);
        ctx.lineTo(px - player.vx * 0.03, py + oy);
        ctx.stroke();
      }
    }

    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(tilt);
    ctx.scale(1.28, 1.28);

    // scarf
    var flap = Math.sin(t * 9) * 3;
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.moveTo(-2, -12);
    ctx.quadraticCurveTo(-16, -12 + flap, -26, -6 + flap * 1.4);
    ctx.quadraticCurveTo(-15, -4 + flap, -2, -5);
    ctx.closePath();
    ctx.fill();

    // legs
    var legPhase = t * 15;
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#2b2440';
    ctx.lineWidth = 6;
    if (player.grounded) {
      var l1 = Math.sin(legPhase) * 8, l2 = Math.sin(legPhase + Math.PI) * 8;
      ctx.beginPath(); ctx.moveTo(-1, 6); ctx.lineTo(-1 + l1, 14); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(1, 6); ctx.lineTo(1 + l2, 14); ctx.stroke();
    } else {
      ctx.beginPath(); ctx.moveTo(-2, 5); ctx.lineTo(-8, 12); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(2, 5); ctx.lineTo(8, 11); ctx.stroke();
    }

    // backpack
    ctx.fillStyle = '#3c3358';
    roundRect(-12, -12, 9, 15, 3); ctx.fill();

    // torso
    var tg = ctx.createLinearGradient(-8, -14, 8, 8);
    tg.addColorStop(0, '#ff8a5c');
    tg.addColorStop(1, '#d34a37');
    ctx.fillStyle = tg;
    roundRect(-8, -14, 16, 22, 6); ctx.fill();
    ctx.strokeStyle = 'rgba(255,225,190,0.45)';
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(-7, -12); ctx.lineTo(-7, 4); ctx.stroke();

    // arms
    ctx.strokeStyle = '#f0c39a';
    ctx.lineWidth = 5;
    if (player.rope) {
      var a = player.rope.anchor;
      var ang = Math.atan2(a.y - py, a.x - px) - tilt;
      ctx.beginPath();
      ctx.moveTo(0, -8);
      ctx.lineTo(Math.cos(ang) * 15, -8 + Math.sin(ang) * 15);
      ctx.stroke();
    } else {
      var armP = player.grounded ? Math.sin(legPhase + Math.PI) * 7 : 6;
      ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(armP, 0); ctx.stroke();
    }

    // head + goggles
    ctx.fillStyle = '#f6cba4';
    ctx.beginPath(); ctx.arc(1, -20, 7.4, 0, 6.2832); ctx.fill();
    ctx.fillStyle = '#2a1b2e';
    ctx.beginPath(); ctx.arc(0.5, -22.5, 7.4, Math.PI * 1.06, Math.PI * 1.98); ctx.fill();
    ctx.fillStyle = '#7ee0ff';
    roundRect(1.5, -21.5, 7.5, 4.6, 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.fillRect(3, -21, 2, 1.4);
    ctx.restore();
  }

  function drawParts() {
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life / 0.55));
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.2832); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // -------------------------------------------------------------------- HUD
  var buttons = { mute: { x: 0, y: 0, r: 20 }, pause: { x: 0, y: 0, r: 20 } };

  function layoutButtons() {
    var r = Math.max(16, Math.min(24, Math.min(W, H) * 0.035));
    buttons.mute.r = r; buttons.pause.r = r;
    buttons.mute.x = W - r * 1.6; buttons.mute.y = r * 1.6;
    buttons.pause.x = W - r * 1.6 - (r * 2.4); buttons.pause.y = r * 1.6;
  }

  function drawSpeakerIcon(x, y, r, muted) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = '#ffe9c4';
    ctx.beginPath();
    ctx.moveTo(-r * 0.45, -r * 0.2);
    ctx.lineTo(-r * 0.15, -r * 0.2);
    ctx.lineTo(r * 0.15, -r * 0.52);
    ctx.lineTo(r * 0.15, r * 0.52);
    ctx.lineTo(-r * 0.15, r * 0.2);
    ctx.lineTo(-r * 0.45, r * 0.2);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#ffe9c4';
    ctx.lineWidth = Math.max(1.6, r * 0.09);
    if (muted) {
      ctx.beginPath();
      ctx.moveTo(r * 0.3, -r * 0.34); ctx.lineTo(r * 0.72, r * 0.34);
      ctx.moveTo(r * 0.72, -r * 0.34); ctx.lineTo(r * 0.3, r * 0.34);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(r * 0.15, 0, r * 0.42, -0.9, 0.9);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(r * 0.15, 0, r * 0.66, -0.9, 0.9);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawPauseIcon(x, y, r, playing) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = '#ffe9c4';
    if (playing) {
      roundRect(-r * 0.34, -r * 0.5, r * 0.24, r, 2); ctx.fill();
      roundRect(r * 0.1, -r * 0.5, r * 0.24, r, 2); ctx.fill();
    } else {
      ctx.beginPath();
      ctx.moveTo(-r * 0.28, -r * 0.5);
      ctx.lineTo(r * 0.52, 0);
      ctx.lineTo(-r * 0.28, r * 0.5);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function drawButton(c, icon) {
    ctx.fillStyle = 'rgba(24,12,26,0.45)';
    ctx.beginPath(); ctx.arc(c.x, c.y, c.r * 1.25, 0, 6.2832); ctx.fill();
    ctx.strokeStyle = 'rgba(255,220,180,0.28)';
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.arc(c.x, c.y, c.r * 1.25, 0, 6.2832); ctx.stroke();
    icon();
  }

  function drawHUD() {
    var pad = Math.max(14, Math.min(28, W * 0.03));
    var big = Math.max(26, Math.min(46, Math.min(W, H) * 0.075));
    text(meters() + ' m', pad, pad + big, big, 'bold', '#fff4dc', 'left');
    text('BEST ' + store.best + ' m', pad + 2, pad + big + big * 0.52, big * 0.42, 'bold', 'rgba(255,225,190,0.72)', 'left');
    if (run.coins > 0) {
      var cy = pad + big + big * 1.1;
      ctx.fillStyle = '#ffc94d';
      ctx.beginPath(); ctx.arc(pad + big * 0.2, cy - big * 0.14, big * 0.2, 0, 6.2832); ctx.fill();
      ctx.strokeStyle = 'rgba(120,70,20,0.8)'; ctx.lineWidth = 1.4; ctx.stroke();
      text('x' + run.coins, pad + big * 0.5, cy, big * 0.44, 'bold', 'rgba(255,235,180,0.85)', 'left');
    }
    drawButton(buttons.mute, function () { drawSpeakerIcon(buttons.mute.x, buttons.mute.y, buttons.mute.r, Audio.muted); });
    drawButton(buttons.pause, function () { drawPauseIcon(buttons.pause.x, buttons.pause.y, buttons.pause.r, true); });
  }

  // --------------------------------------------------------------- overlays
  function drawPlayButton(t) {
    var bw = Math.min(W * 0.62, 300), bh = Math.min(78, Math.max(56, H * 0.11));
    var bx = W / 2 - bw / 2, by = H * 0.52;
    var pulse = 1 + Math.sin(t * 2.6) * 0.012;
    ctx.save();
    ctx.translate(W / 2, by + bh / 2);
    ctx.scale(pulse, pulse);
    ctx.translate(-W / 2, -(by + bh / 2));
    var g = ctx.createLinearGradient(bx, by, bx, by + bh);
    g.addColorStop(0, '#ffb454');
    g.addColorStop(1, '#e8642f');
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    roundRect(bx + 3, by + 5, bw, bh, bh / 2); ctx.fill();
    ctx.fillStyle = g;
    roundRect(bx, by, bw, bh, bh / 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,245,220,0.85)';
    ctx.lineWidth = 2;
    roundRect(bx, by, bw, bh, bh / 2); ctx.stroke();
    text('PLAY', W / 2, by + bh * 0.68, bh * 0.42, 'bold', '#2a1206', 'center');
    ctx.restore();
    return { x: bx, y: by, w: bw, h: bh };
  }

  var menuBtn = null;

  function drawMenu(t) {
    var vg = ctx.createLinearGradient(0, 0, 0, H);
    vg.addColorStop(0, 'rgba(12,6,20,0.86)');
    vg.addColorStop(0.34, 'rgba(12,6,20,0.42)');
    vg.addColorStop(0.62, 'rgba(12,6,20,0.30)');
    vg.addColorStop(1, 'rgba(8,4,14,0.80)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);

    var titleSize = Math.min(W * 0.13, H * 0.15);
    ctx.save();
    ctx.translate(W / 2, H * 0.25);
    ctx.rotate(-0.02);
    text('CANYON', 0, 0, titleSize, 'bold', 'rgba(0,0,0,0.45)', 'center');
    text('CANYON', -3, -4, titleSize, 'bold', '#ffe2ad', 'center');
    text('SWING', 0, titleSize * 0.82, titleSize, 'bold', 'rgba(0,0,0,0.45)', 'center');
    text('SWING', -3, titleSize * 0.82 - 4, titleSize, 'bold', '#ff9a5c', 'center');
    ctx.restore();

    text('one button · one rope · no floor', W / 2, H * 0.25 + titleSize * 1.55, Math.max(12, titleSize * 0.20), 'normal', 'rgba(255,235,210,0.75)', 'center');

    menuBtn = drawPlayButton(t);

    var y = menuBtn.y + menuBtn.h + Math.max(18, H * 0.045);
    var fs = Math.max(12, Math.min(17, Math.min(W, H) * 0.032));
    text('HOLD  throw the rope and swing', W / 2, y, fs, 'bold', '#ffd9a0', 'center');
    text('RELEASE  let go and fly', W / 2, y + fs * 1.6, fs, 'bold', '#ffd9a0', 'center');
    text(touchInput ? 'Tap and hold anywhere  ·  Tap to retry' : 'Space / mouse to hold  ·  P pause  ·  M mute', W / 2, y + fs * 3.3, fs * 0.86, 'normal', 'rgba(255,225,195,0.68)', 'center');
    if (store.best > 0) text('BEST  ' + store.best + ' m', W / 2, y + fs * 4.9, fs * 1.05, 'bold', '#fff1cf', 'center');
  }

  function drawDead(t) {
    ctx.fillStyle = 'rgba(10,5,16,0.62)';
    ctx.fillRect(0, 0, W, H);
    var big = Math.min(W * 0.19, H * 0.20);
    text('RUN OVER', W / 2, H * 0.30, Math.min(W * 0.075, H * 0.08), 'bold', 'rgba(255,200,160,0.85)', 'center');
    text(meters() + ' m', W / 2, H * 0.30 + big * 1.1, big, 'bold', '#fff3d8', 'center');
    var m = meters();
    if (m >= store.best && m > 0) {
      text('NEW BEST!', W / 2, H * 0.30 + big * 1.62, Math.min(W * 0.05, H * 0.05), 'bold', '#ffd166', 'center');
    } else {
      text('BEST ' + store.best + ' m', W / 2, H * 0.30 + big * 1.62, Math.min(W * 0.05, H * 0.05), 'bold', 'rgba(255,225,190,0.7)', 'center');
    }
    var canRetry = performance.now() - deadAt > 260;
    var a = canRetry ? 0.55 + 0.45 * Math.sin(t * 5) : 0.25;
    text('TAP TO RETRY', W / 2, H * 0.74, Math.min(W * 0.055, H * 0.055), 'bold', '#ffb877', 'center', a);
    text('coins  ' + run.coins, W / 2, H * 0.82, Math.max(11, Math.min(W, H) * 0.028), 'normal', 'rgba(255,230,200,0.6)', 'center');
  }

  function drawPaused() {
    ctx.fillStyle = 'rgba(10,5,16,0.6)';
    ctx.fillRect(0, 0, W, H);
    text('PAUSED', W / 2, H * 0.46, Math.min(W * 0.11, H * 0.11), 'bold', '#fff0d0', 'center');
    text('tap or press space to resume', W / 2, H * 0.54, Math.max(12, Math.min(W, H) * 0.033), 'normal', 'rgba(255,225,190,0.7)', 'center');
  }

  // ----------------------------------------------------------------- render
  function render(t) {
    screenSpace();
    drawSky(t);

    worldSpace();
    drawVoid();
    var i;
    for (i = 0; i < world.ledges.length; i++) drawLedge(world.ledges[i]);
    var target = (state === 'play' && !player.rope) ? nearestAnchor() : null;
    for (i = 0; i < world.anchors.length; i++) {
      var a = world.anchors[i];
      if (a.x < cam.x - 150 || a.x > cam.x + view.w + 150) continue;
      drawAnchor(a, t, a === target || (player.rope && player.rope.anchor === a));
    }
    for (i = 0; i < world.coins.length; i++) {
      var c = world.coins[i];
      if (c.taken || c.x < cam.x - 80 || c.x > cam.x + view.w + 80) continue;
      drawCoin(c, t);
    }
    drawRope();
    if (state !== 'menu' || true) drawRunner(t);
    drawParts();

    // foreground vignette rocks
    screenSpace();
    var vg = ctx.createRadialGradient(W / 2, H * 0.5, Math.min(W, H) * 0.35, W / 2, H * 0.5, Math.max(W, H) * 0.78);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(6,3,12,0.55)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);

    layoutButtons();
    if (state === 'menu') drawButton(buttons.mute, function () { drawSpeakerIcon(buttons.mute.x, buttons.mute.y, buttons.mute.r, Audio.muted); });
    if (state === 'play' || state === 'paused') drawHUD();
    if (state === 'menu') drawMenu(t);
    if (state === 'dead') { drawDead(t); }
    if (state === 'paused') drawPaused();
  }

  // ------------------------------------------------------------------ input
  var input = { held: false };

  function press() {
    Audio.ensure();
    if (state === 'menu') {
      if (menuBtn) {
        var mx = input.x || 0, my = input.y || 0;
        startRun();
      } else startRun();
      input.held = true;
      return;
    }
    if (state === 'dead') {
      if (performance.now() - deadAt > 260) { startRun(); input.held = true; }
      return;
    }
    if (state === 'paused') { resumeGame(); return; }
    input.held = true;
    if (!player.rope) attach();
  }

  function release() {
    input.held = false;
    if (state === 'play' && player.rope) detach();
  }

  function toggleMute() {
    Audio.ensure();
    Audio.setMuted(!Audio.muted);
    Audio.click();
  }

  function pointerPos(e) {
    var r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left), y: (e.clientY - r.top) };
  }

  function hitButton(p, c) {
    var dx = p.x - c.x, dy = p.y - c.y;
    return dx * dx + dy * dy < (c.r * 1.5) * (c.r * 1.5);
  }

  canvas.addEventListener('pointerdown', function (e) {
    e.preventDefault();
    var p = pointerPos(e);
    input.x = p.x; input.y = p.y;
    try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
    if (hitButton(p, buttons.mute)) { toggleMute(); return; }
    if (hitButton(p, buttons.pause) && state === 'play') { Audio.click(); pauseGame(); return; }
    if (state === 'paused' && !hitButton(p, buttons.pause)) { Audio.click(); resumeGame(); return; }
    press();
  }, { passive: false });

  canvas.addEventListener('pointerup', function (e) { e.preventDefault(); release(); }, { passive: false });
  canvas.addEventListener('pointercancel', function () { release(); });
  canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });

  window.addEventListener('keydown', function (e) {
    if (e.code === 'Space' || e.key === ' ') {
      e.preventDefault();
      if (!e.repeat) press();
    } else if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') {
      if (state === 'play') pauseGame(); else if (state === 'paused') resumeGame();
    } else if (e.key === 'm' || e.key === 'M') {
      toggleMute();
    } else if (e.key === 'Enter' && (state === 'menu' || state === 'dead')) {
      press();
    }
  });
  window.addEventListener('keyup', function (e) {
    if (e.code === 'Space' || e.key === ' ') { e.preventDefault(); release(); }
  });

  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', resize);

  // portal / browser tab visibility: pause gameplay and audio
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      release();
      if (state === 'play') pauseGame();
      Audio.suspend();
    }
  });
  window.addEventListener('blur', function () {
    release();
    if (state === 'play') pauseGame();
  });
  GamePixAdapter.onPause(function () { release(); if (state === 'play') pauseGame(); });
  GamePixAdapter.onResume(function () { if (state === 'paused') resumeGame(); });

  // ------------------------------------------------------------------- loop
  var last = 0, acc = 0, time = 0;
  var FIXED = 1 / 120;

  function frame(now) {
    if (!last) last = now;
    var dt = (now - last) / 1000;
    last = now;
    if (dt > 0.25) dt = 0.25;
    time += dt;

    if (state === 'play') {
      acc += dt;
      var guard = 0;
      while (acc >= FIXED && guard++ < 40) { stepPhysics(FIXED); acc -= FIXED; }
      updateParts(dt);
      updateCamera(dt);
      if (input.held && !player.rope && !player.grounded) attach();
    } else if (state === 'menu') {
      updateParts(dt);
      updateCamera(dt);
      genAhead(player.x + view.w * 2.2);
    } else {
      updateParts(dt);
      if (state === 'paused') updateCamera(dt);   // a death freezes the view where it landed
    }

    render(time);
    requestAnimationFrame(frame);
  }

  // ------------------------------------------------------------------- boot
  resize();
  resetWorld();
  resetPlayer();
  genAhead(1600);
  GamePixAdapter.init();
  GamePixAdapter.loadingStarted();
  requestAnimationFrame(frame);
  GamePixAdapter.loadingCompleted();

  // test hook (read-only state + input simulation, used by the automated checks)
  window.__cs = {
    state: function () {
      return {
        mode: state, x: Math.round(player.x), y: Math.round(player.y),
        vx: Math.round(player.vx), vy: Math.round(player.vy),
        grounded: player.grounded, attached: !!player.rope,
        ropeLen: player.rope ? Math.round(player.rope.len) : 0,
        anchorX: player.rope ? Math.round(player.rope.anchor.x) : 0,
        anchorY: player.rope ? Math.round(player.rope.anchor.y) : 0,
        meters: meters(), best: store.best, coins: run.coins,
        cam: { x: Math.round(cam.x), y: Math.round(cam.y) }, muted: Audio.muted, touch: touchInput, view: { w: Math.round(view.w), h: Math.round(view.h), scale: view.scale }
      };
    },
    press: press, release: release,
    restart: function () { startRun(); },
    consts: { G: G, R: R, MAXSPEED: MAXSPEED, ANCHOR_RANGE: ANCHOR_RANGE, RUN0: RUN0, RUN1: RUN1 },
    anchorsAhead: function () {
      var out = [];
      for (var i = 0; i < world.anchors.length; i++) {
        var a = world.anchors[i];
        if (a.x > player.x - 40) out.push({ x: Math.round(a.x), y: Math.round(a.y) });
      }
      return out.slice(0, 4);
    },
    ledgesAhead: function () {
      var out = [];
      for (var i = 0; i < world.ledges.length; i++) {
        var L = world.ledges[i];
        if (L.x1 > player.x) out.push({ x0: Math.round(L.x0), x1: Math.round(L.x1), y: Math.round(L.y) });
      }
      return out.slice(0, 3);
    }
  };
})();
