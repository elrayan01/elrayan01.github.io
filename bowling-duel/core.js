/* Bowling Duel - core logic: lane geometry, shot + pin physics, scoring.
   No DOM, no globals beyond BDCore / module.exports. Runs in browser and node. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.BDCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* ---------- lane geometry ----------
     x: -1 = left gutter edge, +1 = right gutter edge (41.5 in lane)
     y: 0 = foul line, 1 = back of the pin deck (63 ft) */

  var LANE = {
    BALL_R: 0.205,
    PIN_R: 0.115,
    DECK_Y: 0.66,
    GUTTER_X: 0.965,
    HOOK_K: 110,
    MIN_POWER: 0.06
  };

  // 10-pin triangle, 12 in centres
  var PIN_SPOTS = [
    { n: 1, x: 0, y: 0.8800 },
    { n: 2, x: -0.2892, y: 0.9200 },
    { n: 3, x: 0.2892, y: 0.9200 },
    { n: 4, x: -0.5783, y: 0.9600 },
    { n: 5, x: 0, y: 0.9600 },
    { n: 6, x: 0.5783, y: 0.9600 },
    { n: 7, x: -0.8675, y: 1.0000 },
    { n: 8, x: -0.2892, y: 1.0000 },
    { n: 9, x: 0.2892, y: 1.0000 },
    { n: 10, x: 0.8675, y: 1.0000 }
  ];

  var M_BALL = 6.8;
  var M_PIN = 1.55;

  // physics tuning (kept in one place so the feel can be adjusted and tested)
  var TUNE = {
    pinFriction: 2.2,
    ballFriction: 0.5,
    eBallPin: 0.42,
    ePinPin: 0.62,
    sweepMax: 0.30,     // a toppling pin sweeps this far from its base
    sweepRate: 1.6,
    downSpeed: 0.15,
    downDisp: 0.10
  };

  function smoothstep(a, b, t) {
    var u = (t - a) / (b - a);
    if (u < 0) u = 0;
    if (u > 1) u = 1;
    return u * u * (3 - 2 * u);
  }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  /* ---------- shot: ball travelling down the lane ---------- */

  // hook: -1 (hard left) .. +1 (hard right), power: 0..1, startX: board at the foul line
  function createShot(opts) {
    var power = clamp(opts.power, 0, 1);
    var hook = clamp(opts.hook, -1, 1);
    return {
      x: clamp(opts.startX, -0.78, 0.78),
      y: 0,
      vx: 0,
      vy: 0,
      power: power,
      hook: hook,
      // more speed = less time for the ball to grip, so less hook
      effHook: hook * (1.18 - 0.55 * power),
      v0: 0.60 + 0.52 * power,
      done: false,
      gutter: false,
      trail: []
    };
  }

  function stepShot(s, dt) {
    if (s.done) return;
    var spd = s.v0 * (1 - 0.20 * s.y);
    var grip = smoothstep(0.38, 0.86, s.y);
    var ax = s.effHook * LANE.HOOK_K * grip * grip;
    s.vx += ax * dt;
    s.x += s.vx * dt;
    s.y += spd * dt;
    if (Math.abs(s.x) + LANE.BALL_R * 0.55 > LANE.GUTTER_X) {
      s.gutter = true;
      s.x = Math.sign(s.x) * (LANE.GUTTER_X - LANE.BALL_R * 0.55);
      s.vx = 0;
    }
    if (s.y >= LANE.DECK_Y) {
      s.y = LANE.DECK_Y;
      s.vy = spd;
      s.done = true;
    }
  }

  // headless run, used for the aiming preview and for tests
  function traceShot(opts) {
    var s = createShot(opts);
    var pts = [{ x: s.x, y: s.y }];
    var dt = 1 / 120;
    var guard = 0;
    while (!s.done && guard++ < 2000) {
      stepShot(s, dt);
      pts.push({ x: s.x, y: s.y });
    }
    return { points: pts, shot: s };
  }

  /* ---------- pin deck ---------- */

  function createDeck(standing, entry) {
    var pins = [];
    for (var i = 0; i < PIN_SPOTS.length; i++) {
      var sp = PIN_SPOTS[i];
      if (standing.indexOf(sp.n) === -1) continue;
      pins.push({
        n: sp.n, x: sp.x, y: sp.y, ox: sp.x, oy: sp.y, r: LANE.PIN_R,
        vx: 0, vy: 0, down: false, spin: 0, spinV: 0, hit: 0, sweep: 0
      });
    }
    return {
      ball: { x: entry.x, y: LANE.DECK_Y, vx: entry.vx, vy: entry.vy || 0.9, r: LANE.BALL_R },
      pins: pins,
      t: 0,
      settled: false,
      quiet: 0
    };
  }

  function collidePair(a, b, ma, mb, restitution) {
    var dx = b.x - a.x, dy = b.y - a.y;
    var d2 = dx * dx + dy * dy;
    var rsum = a.r + b.r;
    if (d2 > rsum * rsum || d2 === 0) return 0;
    var d = Math.sqrt(d2);
    var nx = dx / d, ny = dy / d;
    // separate
    var overlap = Math.min(rsum - d, 0.03);
    var total = ma + mb;
    a.x -= nx * overlap * (mb / total);
    a.y -= ny * overlap * (mb / total);
    b.x += nx * overlap * (ma / total);
    b.y += ny * overlap * (ma / total);
    var rvx = b.vx - a.vx, rvy = b.vy - a.vy;
    var vn = rvx * nx + rvy * ny;
    if (vn > 0) return 0;
    var j = -(1 + restitution) * vn / (1 / ma + 1 / mb);
    a.vx -= j * nx / ma;
    a.vy -= j * ny / ma;
    b.vx += j * nx / mb;
    b.vy += j * ny / mb;
    return Math.abs(vn);
  }

  function stepDeck(deck, dt) {
    if (deck.settled) return;
    var sub = 1 / 240;
    var steps = Math.min(24, Math.ceil(dt / sub));
    var h = dt / steps;
    for (var k = 0; k < steps; k++) {
      deck.t += h;
      var b = deck.ball;
      b.x += b.vx * h;
      b.y += b.vy * h;
      b.vx *= Math.exp(-TUNE.ballFriction * h);
      b.vy *= Math.exp(-TUNE.ballFriction * h);

      var pins = deck.pins, i, j;
      for (i = 0; i < pins.length; i++) {
        var p = pins[i];
        p.x += p.vx * h;
        p.y += p.vy * h;
        var damp = Math.exp(-TUNE.pinFriction * h);
        p.vx *= damp;
        p.vy *= damp;
        p.spin += p.spinV * h;
        p.spinV *= Math.exp(-1.6 * h);
        if (p.down && p.sweep < TUNE.sweepMax) {
          p.sweep = Math.min(TUNE.sweepMax, p.sweep + TUNE.sweepRate * h);
          p.r = LANE.PIN_R + p.sweep;
        }
      }

      // ball vs pins
      for (i = 0; i < pins.length; i++) {
        var speed = collidePair(b, pins[i], M_BALL, M_PIN, TUNE.eBallPin);
        if (speed > 0.05) {
          pins[i].hit = 1;
          pins[i].spinV += (speed > 0 ? 1 : -1) * Math.min(9, speed * 3) * (Math.random() < 0.5 ? -1 : 1);
        }
      }
      // pins vs pins
      for (i = 0; i < pins.length; i++) {
        for (j = i + 1; j < pins.length; j++) {
          var sp2 = collidePair(pins[i], pins[j], M_PIN, M_PIN, TUNE.ePinPin);
          if (sp2 > 0.06) { pins[i].hit = 1; pins[j].hit = 1; }
        }
      }
      // knocked down: moved off spot, moving fast, or off the deck
      for (i = 0; i < pins.length; i++) {
        var q = pins[i];
        var dx2 = q.x - q.ox, dy2 = q.y - q.oy;
        var disp = Math.sqrt(dx2 * dx2 + dy2 * dy2);
        var sp3 = Math.sqrt(q.vx * q.vx + q.vy * q.vy);
        if (!q.down && (sp3 > TUNE.downSpeed || (q.hit && disp > TUNE.downDisp) || Math.abs(q.x) > 1.01 || q.y > 1.05)) {
          q.down = true;
          q.downAt = deck.t;
        }
        if (Math.abs(q.x) > 1.12 || q.y > 1.16 || q.y < 0.9) {
          q.x = clamp(q.x, -1.12, 1.12);
          q.y = clamp(q.y, 0.9, 1.16);
          q.vx = 0; q.vy = 0;
        }
      }

      // settle test
      var moving = Math.abs(b.vx) + Math.abs(b.vy) > 0.05;
      for (i = 0; i < pins.length; i++) {
        var r = pins[i];
        if (Math.abs(r.vx) + Math.abs(r.vy) > 0.045) { moving = true; break; }
      }
      deck.quiet = moving ? 0 : deck.quiet + h;
      if (deck.quiet > 0.35 || deck.t > 3.2) { deck.settled = true; break; }
    }
  }

  function knocked(deck) {
    var list = [];
    for (var i = 0; i < deck.pins.length; i++) if (deck.pins[i].down) list.push(deck.pins[i].n);
    return list;
  }

  // headless full roll: returns the pins knocked down
  function simulateShot(opts) {
    var s = createShot(opts);
    var dt = 1 / 120, guard = 0;
    while (!s.done && guard++ < 3000) stepShot(s, dt);
    if (s.gutter) return { knocked: [], gutter: true, shot: s };
    var deck = createDeck(opts.standing || [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], { x: s.x, vx: s.vx, vy: s.vy });
    guard = 0;
    while (!deck.settled && guard++ < 3000) stepDeck(deck, 1 / 120);
    return { knocked: knocked(deck), gutter: false, shot: s, deck: deck };
  }

  /* ---------- scoring ---------- */

  function computeFrames(rolls) {
    var frames = [];
    var i = 0;
    for (var f = 0; f < 10; f++) {
      if (f < 9) {
        if (i >= rolls.length) { frames.push({ index: f, rolls: [], pending: true }); continue; }
        var a = rolls[i];
        if (a === 10) {
          frames.push({ index: f, rolls: [10], strike: true, start: i });
          i += 1;
        } else if (i + 1 >= rolls.length) {
          frames.push({ index: f, rolls: [a], pending: true, start: i });
          i += 1;
        } else {
          var b = rolls[i + 1];
          frames.push({ index: f, rolls: [a, b], spare: a + b === 10, start: i });
          i += 2;
        }
      } else {
        var r = [];
        var complete = false;
        if (i < rolls.length) {
          var x = rolls[i];
          r.push(x);
          if (x === 10) {
            if (i + 1 < rolls.length) {
              r.push(rolls[i + 1]);
              if (i + 2 < rolls.length) { r.push(rolls[i + 2]); complete = true; }
            }
          } else if (i + 1 < rolls.length) {
            var y = rolls[i + 1];
            r.push(y);
            if (x + y === 10) {
              if (i + 2 < rolls.length) { r.push(rolls[i + 2]); complete = true; }
            } else {
              complete = true;
            }
          }
        }
        frames.push({ index: 9, rolls: r, tenth: true, complete: complete, start: i });
        i += r.length;
      }
    }
    return frames;
  }

  function scoreGame(rolls) {
    var frames = computeFrames(rolls);
    var out = [];
    var total = 0;
    var anyIncomplete = false;
    for (var f = 0; f < frames.length; f++) {
      var fr = frames[f];
      var start = fr.start === undefined ? 0 : fr.start;
      var val = null;
      if (f < 9) {
        if (fr.strike) {
          if (start + 2 < rolls.length) val = 10 + rolls[start + 1] + rolls[start + 2];
        } else if (fr.rolls.length === 2) {
          if (fr.spare) {
            if (start + 2 < rolls.length) val = 10 + rolls[start + 2];
          } else {
            val = fr.rolls[0] + fr.rolls[1];
          }
        }
      } else {
        if (fr.complete) val = fr.rolls.reduce(function (s, v) { return s + v; }, 0);
      }
      if (val === null) anyIncomplete = true;
      else total += val;
      out.push({
        index: fr.index,
        rolls: fr.rolls,
        strike: !!fr.strike,
        spare: !!fr.spare,
        frameScore: val,
        total: val === null ? null : total
      });
    }
    return { frames: out, total: anyIncomplete ? null : total, complete: !anyIncomplete };
  }

  // true when the player's tenth frame is finished
  function playerDone(rolls) {
    var frames = computeFrames(rolls);
    var last = frames[9];
    return !!(last && last.complete);
  }

  function rollsInFrame(rolls, frameIndex) {
    var frames = computeFrames(rolls);
    var fr = frames[frameIndex];
    return fr ? fr.rolls.length : 0;
  }

  return {
    LANE: LANE,
    TUNE: TUNE,
    PIN_SPOTS: PIN_SPOTS,
    createShot: createShot,
    stepShot: stepShot,
    traceShot: traceShot,
    createDeck: createDeck,
    stepDeck: stepDeck,
    knocked: knocked,
    simulateShot: simulateShot,
    computeFrames: computeFrames,
    scoreGame: scoreGame,
    playerDone: playerDone,
    rollsInFrame: rollsInFrame,
    smoothstep: smoothstep,
    clamp: clamp
  };
});
