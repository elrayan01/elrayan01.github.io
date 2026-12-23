/* Flip Limit - game shell: loop, input, screens, progress, SDK wiring. */
(function () {
  'use strict';
  var core = window.FlipCore;
  var R = core.RULES;
  var REN = window.FlipRender;
  var SDK = window.FlipSdk;
  var LEVELS = window.LEVELS;
  var C = REN.C;

  var canvas = document.getElementById('game');
  var ctx = canvas.getContext('2d', { alpha: false });
  var dpr = 1, cw = 0, ch = 0;

  var SAVE_KEY = 'fl.limit.v1';
  var save = loadSave();

  var screen = 'boot';        // boot | menu | ready | play | clear | fail | done | ad
  var level = null;
  var s = null;
  var camX = 0;
  var t = 0;                  // seconds, for animation only
  var acc = 0;
  var last = 0;
  var paused = false;
  var userPaused = false;
  var pendingFlipAt = -1;
  var wasAir = false;
  var runs = 0;
  var started = false;        // gameStart already sent
  var lastStars = 0;
  var lastResult = null;
  var screenChangedAt = 0;
  var bootFrames = 0;
  var frameNo = 0;
  var stepHooks = [];
  var speedMul = 1;

  function loadSave() {
    try {
      var raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return { max: 1, stars: {}, flips: {} };
      var d = JSON.parse(raw);
      return { max: d.max || 1, stars: d.stars || {}, flips: d.flips || {} };
    } catch (e) { return { max: 1, stars: {}, flips: {} }; }
  }
  function storeSave() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {}
  }
  function totalStars() {
    var n = 0;
    for (var k in save.stars) if (Object.prototype.hasOwnProperty.call(save.stars, k)) n += save.stars[k];
    return n;
  }

  // ---------- layout ----------
  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    cw = Math.max(1, window.innerWidth);
    ch = Math.max(1, window.innerHeight);
    canvas.width = Math.round(cw * dpr);
    canvas.height = Math.round(ch * dpr);
    canvas.style.width = cw + 'px';
    canvas.style.height = ch + 'px';
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', function () { setTimeout(resize, 60); });

  function frameTransform() {
    var scale = Math.min(cw / R.VIEW_W, ch / R.VIEW_H);
    var ox = (cw - R.VIEW_W * scale) / 2;
    var oy = (ch - R.VIEW_H * scale) / 2;
    return { scale: scale, ox: ox, oy: oy };
  }

  // ---------- level flow ----------
  function startLevel(id) {
    level = LEVELS[Math.max(0, Math.min(LEVELS.length - 1, id - 1))];
    s = core.createState(level);
    camX = 0;
    acc = 0;
    pendingFlipAt = -1;
    wasAir = false;
    paused = false;
    userPaused = false;
    screen = 'play';
    screenChangedAt = performance.now();
    if (!started) { started = true; SDK.gameStart(); }
  }

  function gotoReady() {
    level = LEVELS[nextLevelId() - 1];
    s = core.createState(level);
    camX = 0;
    screen = 'ready';
    screenChangedAt = performance.now();
  }

  function nextLevelId() {
    return Math.min(LEVELS.length, Math.max(1, save.max));
  }

  function afterRun() {
    // interstitial between runs only, and it can never hold the game up
    if (runs >= 2 && SDK.inPlayer()) {
      screen = 'ad';
      screenChangedAt = performance.now();
      SDK.interstitial(4500).then(function () { gotoReady(); });
    } else {
      gotoReady();
    }
  }

  function winLevel() {
    runs++;
    var got = 0, all = level.orbs.length;
    for (var i = 0; i < all; i++) if (s.orbs & (1 << i)) got++;
    var stars = 1;
    if (got === all) stars = 2;
    if (got === all && s.flips <= level.parOrbFlips) stars = 3;
    lastStars = stars;
    lastResult = { flips: s.flips, orbs: got, all: all, stars: stars, reason: '' };
    var key = String(level.id);
    if (!save.stars[key] || save.stars[key] < stars) save.stars[key] = stars;
    if (!save.flips[key] || save.flips[key] > s.flips) save.flips[key] = s.flips;
    if (level.id + 1 > save.max && level.id < LEVELS.length) save.max = level.id + 1;
    storeSave();
    SDK.happy(stars === 3 ? 'perfect_level' : 'level_clear');
    screen = level.id >= LEVELS.length ? 'done' : 'clear';
    screenChangedAt = performance.now();
  }

  function loseLevel() {
    runs++;
    lastResult = { flips: s.flips, orbs: 0, all: level.orbs.length, stars: 0, reason: s.reason };
    SDK.sad(s.reason === 'spikes' ? 'spikes' : s.reason === 'pit' ? 'fell_through' : 'missed_exit');
    screen = 'fail';
    screenChangedAt = performance.now();
  }

  // ---------- input ----------
  function press() {
    var now = performance.now();
    if (now - screenChangedAt < 220) return;
    if (screen === 'boot' || screen === 'ad') return;
    if (screen === 'menu') { gotoReady(); return; }
    if (screen === 'ready') { startLevel(nextLevelId()); return; }
    if (screen === 'clear') { if (level.id >= LEVELS.length) { screen = 'done'; } else { save.max = Math.max(save.max, level.id + 1); storeSave(); afterRun(); } return; }
    if (screen === 'fail') { afterRun(); return; }
    if (screen === 'done') { save.max = 1; storeSave(); screen = 'menu'; screenChangedAt = now; return; }
    if (screen === 'play') {
      if (userPaused) { userPaused = false; return; }
      if (core.flip(s, level)) {
        pendingFlipAt = -1;
      } else if (s.wall === core.AIR) {
        pendingFlipAt = now;      // buffered: fires on landing
      }
    }
  }

  window.addEventListener('keydown', function (e) {
    if (e.code === 'Space' || e.code === 'Enter' || e.code === 'ArrowUp' || e.code === 'KeyW') {
      e.preventDefault();
      press();
    } else if (e.code === 'KeyP' || e.code === 'Escape') {
      if (screen === 'play') userPaused = !userPaused;
    } else if (e.code === 'KeyR') {
      if (screen === 'play' || screen === 'fail' || screen === 'clear') startLevel(level ? level.id : nextLevelId());
    }
  });
  canvas.addEventListener('pointerdown', function (e) {
    e.preventDefault();
    press();
  });
  canvas.addEventListener('touchstart', function (e) { e.preventDefault(); }, { passive: false });
  document.addEventListener('contextmenu', function (e) { e.preventDefault(); });

  // ---------- loop ----------
  function update(dt) {
    t += dt;
    if (screen !== 'play' || paused || userPaused) return;
    acc += dt * speedMul;
    var guard = 0;
    while (acc >= R.STEP && guard++ < 900) {
      acc -= R.STEP;
      var airBefore = s.wall === core.AIR;
      core.step(s, level);
      // buffered tap fires the moment the runner touches a wall again
      if (airBefore && s.wall !== core.AIR && pendingFlipAt >= 0) {
        if (performance.now() - pendingFlipAt <= 130) core.flip(s, level);
        pendingFlipAt = -1;
      }
      if (s.steps === undefined) s.steps = 0;
      s.steps++;
      if (stepHooks.length) for (var hi = 0; hi < stepHooks.length; hi++) stepHooks[hi](s, level);
      if (s.steps % 5 === 0) {
        s.trail.push({ x: s.x, y: s.y });
        if (s.trail.length > 9) s.trail.shift();
      }
      if (s.dead) { loseLevel(); return; }
      if (s.won) { winLevel(); return; }
    }
    camX = Math.max(0, Math.min(s.x - R.CAM_X, Math.max(0, level.length + 140 - R.VIEW_W)));
  }

  function text(str, x, y, size, color, align, weight) {
    ctx.fillStyle = color || C.ink;
    ctx.textAlign = align || 'center';
    ctx.textBaseline = 'middle';
    ctx.font = (weight || 800) + ' ' + size + 'px system-ui, -apple-system, "Segoe UI", Arial, sans-serif';
    ctx.fillText(str, x, y);
  }

  function scrim(a) {
    ctx.fillStyle = 'rgba(4,8,18,' + a + ')';
    ctx.fillRect(0, 0, R.VIEW_W, R.VIEW_H);
  }

  function pips(y, count, filled, r, gap) {
    var w = count * gap;
    var x0 = R.VIEW_W / 2 - w / 2 + gap / 2;
    for (var i = 0; i < count; i++) {
      var cx = x0 + i * gap;
      ctx.beginPath();
      ctx.arc(cx, y, r, 0, Math.PI * 2);
      if (i < filled) {
        var g = ctx.createRadialGradient(cx - 3, y - 4, 2, cx, y, r);
        g.addColorStop(0, '#dcfdff');
        g.addColorStop(1, C.player);
        ctx.fillStyle = g;
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.8)';
        ctx.lineWidth = 2;
        ctx.stroke();
      } else {
        ctx.fillStyle = 'rgba(120,140,180,0.12)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(150,175,220,0.45)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
  }

  function starsRow(cx, cy, stars, size) {
    for (var i = 0; i < 3; i++) {
      var x = cx + (i - 1) * (size * 1.5);
      drawStar(x, cy, size, i < stars);
    }
  }
  function drawStar(x, y, r, filled) {
    ctx.save();
    ctx.beginPath();
    for (var i = 0; i < 10; i++) {
      var rad = i % 2 === 0 ? r : r * 0.45;
      var a = -Math.PI / 2 + (i * Math.PI) / 5;
      var px = x + Math.cos(a) * rad, py = y + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    if (filled) {
      ctx.fillStyle = C.orb;
      ctx.fill();
      ctx.strokeStyle = '#fff6d8';
      ctx.lineWidth = 2;
      ctx.stroke();
    } else {
      ctx.fillStyle = 'rgba(120,140,180,0.10)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(150,175,220,0.40)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawMenu() {
    scrim(0.78);
    text('FLIP LIMIT', R.VIEW_W / 2, 150, 68, C.ink);
    text('ONE TAP FLIPS GRAVITY', R.VIEW_W / 2, 205, 20, C.dim, 'center', 700);
    text('YOU ONLY GET SO MANY', R.VIEW_W / 2, 232, 20, C.dim, 'center', 700);
    pips(286, 6, 4, 13, 34);
    text('FLIPS LEFT', R.VIEW_W / 2, 320, 15, C.dim, 'center', 700);
    var blink = 0.6 + 0.4 * Math.sin(t * 4);
    ctx.globalAlpha = blink;
    text('TAP TO PLAY', R.VIEW_W / 2, 388, 26, C.player);
    ctx.globalAlpha = 1;
    text('LEVEL ' + nextLevelId() + ' OF ' + LEVELS.length, R.VIEW_W / 2, 420, 16, C.dim, 'center', 700);
    if (totalStars() > 0) text(totalStars() + ' / ' + LEVELS.length * 3 + ' STARS', R.VIEW_W / 2, 446, 14, C.orb, 'center', 700);
  }

  function drawReady() {
    scrim(0.82);
    text('LEVEL ' + level.id, R.VIEW_W / 2, 132, 46, C.ink);
    text(level.budget + ' FLIPS', R.VIEW_W / 2, 196, 34, C.player);
    pips(252, level.budget, level.budget, 13, 34);
    text('SPEND THEM WELL', R.VIEW_W / 2, 288, 15, C.dim, 'center', 700);
    text(level.orbs.length + ' ORBS FOR 3 STARS', R.VIEW_W / 2, 316, 15, C.orb, 'center', 700);
    var blink = 0.6 + 0.4 * Math.sin(t * 4);
    ctx.globalAlpha = blink;
    text('TAP TO START', R.VIEW_W / 2, 388, 26, C.ink);
    ctx.globalAlpha = 1;
    text('SPACE / CLICK / TAP FLIPS · R RESTARTS', R.VIEW_W / 2, 436, 13, C.dim, 'center', 600);
  }

  function drawClear() {
    scrim(0.80);
    text('LEVEL CLEAR', R.VIEW_W / 2, 120, 44, C.door);
    starsRow(R.VIEW_W / 2, 196, lastStars, 26);
    text(lastResult.flips + ' OF ' + level.budget + ' FLIPS USED', R.VIEW_W / 2, 258, 18, C.ink, 'center', 700);
    text(lastResult.orbs + ' OF ' + lastResult.all + ' ORBS', R.VIEW_W / 2, 288, 18, lastResult.orbs === lastResult.all ? C.orb : C.dim, 'center', 700);
    if (lastStars < 3) text(lastStars === 2 ? 'USE ' + level.parOrbFlips + ' FLIPS FOR 3 STARS' : 'ALL ' + lastResult.all + ' ORBS FOR 2 STARS', R.VIEW_W / 2, 322, 14, C.dim, 'center', 600);
    var blink = 0.6 + 0.4 * Math.sin(t * 4);
    ctx.globalAlpha = blink;
    text(level.id >= LEVELS.length ? 'TAP TO FINISH' : 'TAP FOR LEVEL ' + (level.id + 1), R.VIEW_W / 2, 392, 24, C.ink);
    ctx.globalAlpha = 1;
  }

  function drawFail() {
    scrim(0.80);
    var title = lastResult.reason === 'spikes' ? 'SPIKES' : lastResult.reason === 'pit' ? 'FELL THROUGH' : 'MISSED THE EXIT';
    text(title, R.VIEW_W / 2, 150, 46, C.danger);
    text(lastResult.reason === 'wrong wall at the exit' ? 'THE DOOR IS ON THE OTHER WALL' : lastResult.reason === 'missed the exit' ? 'LAND ON THE DOOR WALL BEFORE THE END' : 'WATCH THE WALL YOU ARE ON', R.VIEW_W / 2, 206, 15, C.dim, 'center', 600);
    text(lastResult.flips + ' OF ' + level.budget + ' FLIPS USED', R.VIEW_W / 2, 258, 18, C.ink, 'center', 700);
    var blink = 0.6 + 0.4 * Math.sin(t * 4);
    ctx.globalAlpha = blink;
    text('TAP TO RETRY', R.VIEW_W / 2, 340, 26, C.ink);
    ctx.globalAlpha = 1;
    text('LEVEL ' + level.id + ' · ' + level.budget + ' FLIPS', R.VIEW_W / 2, 392, 14, C.dim, 'center', 600);
  }

  function drawDone() {
    scrim(0.84);
    text('ALL 40 CLEARED', R.VIEW_W / 2, 140, 42, C.door);
    text(totalStars() + ' / ' + LEVELS.length * 3 + ' STARS', R.VIEW_W / 2, 208, 26, C.orb);
    text('TAP TO START AGAIN', R.VIEW_W / 2, 300, 22, C.ink);
  }

  function drawPaused() {
    scrim(0.55);
    text('PAUSED', R.VIEW_W / 2, 220, 40, C.ink);
    text('TAP TO RESUME', R.VIEW_W / 2, 272, 18, C.dim, 'center', 700);
  }

  function render() {
    var f = frameTransform();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    REN.background(ctx, cw, ch, t);
    ctx.setTransform(dpr * f.scale, 0, 0, dpr * f.scale, dpr * f.ox, dpr * f.oy);
    if (screen === 'boot') {
      text('FLIP LIMIT', R.VIEW_W / 2, R.VIEW_H / 2 - 10, 46, C.ink);
      text('LOADING', R.VIEW_W / 2, R.VIEW_H / 2 + 40, 16, C.dim, 'center', 700);
    } else {
      if (s && level) {
        REN.playfield(ctx, s, level, camX, t);
      } else {
        REN.background(ctx, R.VIEW_W, R.VIEW_H, t);
      }
      if (screen === 'menu') drawMenu();
      else if (screen === 'ready') drawReady();
      else if (screen === 'clear') drawClear();
      else if (screen === 'fail') drawFail();
      else if (screen === 'done') drawDone();
      else if (screen === 'ad') { scrim(0.6); }
      if (userPaused && screen === 'play') drawPaused();
    }
  }

  function frame(now) {
    var dt = last ? Math.min(0.12, (now - last) / 1000) : 0;
    last = now;
    if (screen === 'boot') {
      bootFrames++;
      if (bootFrames === 2) SDK.loading(35);
      if (bootFrames === 6) SDK.loading(75);
      if (bootFrames === 10) SDK.loading(100);
      if (bootFrames === 14) {
        SDK.loaded().then(function () {
          screen = 'menu';
          screenChangedAt = performance.now();
        });
      }
    }
    if (frameNo++ % 20 === 0 && (window.innerWidth !== cw || window.innerHeight !== ch)) resize();
    update(dt);
    render();
    requestAnimationFrame(frame);
  }

  SDK.init({
    pause: function () { paused = true; },
    resume: function () { paused = false; acc = 0; }
  });

  resize();
  requestAnimationFrame(frame);

  // exposed for the automated play test
  window.__flip = {
    get screen() { return screen; },
    get level() { return level; },
    get state() { return s; },
    get save() { return save; },
    press: press,
    startLevel: startLevel,
    levels: LEVELS,
    onStep: function (fn) { stepHooks.push(fn); return function () { var i = stepHooks.indexOf(fn); if (i >= 0) stepHooks.splice(i, 1); }; },
    clearHooks: function () { stepHooks.length = 0; },
    setSpeed: function (v) { speedMul = v || 1; },
    setScreen: function (v) { screen = v; screenChangedAt = 0; },
    gotoReady: gotoReady,
    camX: function () { return camX; },
    viewport: function () { return { cw: cw, ch: ch, dpr: dpr }; },
    frameTransform: frameTransform,
    flipCount: function () { return s ? s.flips : 0; }
  };
})();
