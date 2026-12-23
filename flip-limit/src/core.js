/* Flip Limit - deterministic rules core.
 * No DOM, no timers, no randomness. The browser and the offline solver
 * both step the game through exactly this file, at the same fixed step.
 */
(function (root) {
  'use strict';

  var R = {
    VIEW_W: 640,
    VIEW_H: 480,
    CEIL_Y: 130,          // y of the ceiling surface
    FLOOR_Y: 390,         // y of the floor surface
    PLAYER_R: 15,
    GRAVITY: 3000,        // units / s^2
    STEP: 1 / 240,        // fixed physics step
    SPIKE_H: 24,          // how far spikes stick out of a wall
    EXIT_ZONE: 110,       // width of the exit door, measured back from the end
    CAM_X: 200            // player's screen x
  };

  var FALL_DIST = (R.FLOOR_Y - R.PLAYER_R) - (R.CEIL_Y + R.PLAYER_R);
  var FALL_TIME = Math.sqrt(2 * FALL_DIST / R.GRAVITY);
  R.FALL_STEPS = Math.ceil(FALL_TIME / R.STEP);

  var FLOOR = 0, CEIL = 1, AIR = -1;

  function wallY(wall) {
    return wall === FLOOR ? R.FLOOR_Y - R.PLAYER_R : R.CEIL_Y + R.PLAYER_R;
  }

  // y of the player, k steps into a fall from `from` toward the other wall.
  function airY(from, k) {
    var start = wallY(from);
    var dir = from === FLOOR ? -1 : 1;
    var y = start + dir * 0.5 * R.GRAVITY * Math.pow(k * R.STEP, 2);
    var end = wallY(1 - from);
    if (dir < 0) return Math.max(end, y);
    return Math.min(end, y);
  }

  function spikeHit(level, wall, x) {
    var list = level.spikes, i, s, half = R.PLAYER_R * 0.85;
    for (i = 0; i < list.length; i++) {
      s = list[i];
      if (s.w !== wall) continue;
      if (x + half > s.x && x - half < s.x + s.len) return true;
    }
    return false;
  }

  function pitHit(level, wall, x) {
    var list = level.pits, i, p;
    for (i = 0; i < list.length; i++) {
      p = list[i];
      if (p.w !== wall) continue;
      if (x > p.x && x < p.x + p.len) return true;
    }
    return false;
  }

  function orbHit(level, wall, x) {
    var list = level.orbs, i, o, reach = R.PLAYER_R + 8;
    for (i = 0; i < list.length; i++) {
      o = list[i];
      if (o.w !== wall) continue;
      if (Math.abs(x - o.x) <= reach) return i;
    }
    return -1;
  }

  function orbCount(level) { return level.orbs.length; }
  function allOrbs(level) { return (1 << level.orbs.length) - 1; }

  function createState(level) {
    return {
      level: level.id,
      x: 0,
      y: wallY(FLOOR),
      wall: FLOOR,          // 0 floor, 1 ceiling, -1 airborne
      airFrom: FLOOR,
      airSteps: 0,
      flips: 0,
      orbs: 0,
      dead: false,
      won: false,
      reason: '',
      t: 0,
      trail: []
    };
  }

  function fail(s, reason) {
    s.dead = true;
    s.reason = reason;
  }

  // Advance one fixed step. Returns the state (mutated).
  function step(s, level) {
    if (s.dead || s.won) return s;
    s.t += R.STEP;
    s.x += level.speed * R.STEP;

    if (s.wall === AIR) {
      s.airSteps++;
      if (s.airSteps >= R.FALL_STEPS) {
        s.wall = 1 - s.airFrom;
        s.airSteps = 0;
        s.y = wallY(s.wall);
        if (spikeHit(level, s.wall, s.x)) return fail(s, 'spikes');
        if (pitHit(level, s.wall, s.x)) return fail(s, 'pit');
        var oi = orbHit(level, s.wall, s.x);
        if (oi >= 0) s.orbs |= (1 << oi);
      } else {
        s.y = airY(s.airFrom, s.airSteps);
      }
    } else {
      s.y = wallY(s.wall);
      if (spikeHit(level, s.wall, s.x)) return fail(s, 'spikes');
      if (pitHit(level, s.wall, s.x)) return fail(s, 'pit');
      var oi2 = orbHit(level, s.wall, s.x);
      if (oi2 >= 0) s.orbs |= (1 << oi2);
    }

    // Exit: the door sits on one wall, in the last EXIT_ZONE units.
    if (s.wall !== AIR && s.wall === level.exitWall && s.x >= level.length - R.EXIT_ZONE) {
      s.won = true;
      s.wall = level.exitWall;
      return s;
    }
    // Running into the end of the corridor.
    if (s.x >= level.length) {
      return fail(s, s.wall === AIR ? 'missed the exit' : 'wrong wall at the exit');
    }
    return s;
  }

  // Flip gravity. Only from a wall, and only while flips remain.
  function flip(s, level) {
    if (s.dead || s.won) return false;
    if (s.wall === AIR) return false;
    if (s.flips >= level.budget) return false;
    s.airFrom = s.wall;
    s.wall = AIR;
    s.airSteps = 0;
    s.flips++;
    return true;
  }

  // Run a whole flip schedule, given as physics step indices (ascending ints).
  // A flip asked for on a step index where the player is airborne is buffered
  // and fires on landing, which is exactly how the game reads an early tap.
  function simulate(level, flipSteps, opts) {
    opts = opts || {};
    var s = createState(level);
    var maxSteps = Math.ceil((level.length + 400) / (level.speed * R.STEP)) + 600;
    var fi = 0, n = 0, buffer = false;
    var bufferWindow = Math.round((opts.buffer || 0) / R.STEP);
    var bufferedAt = 0;
    while (!s.dead && !s.won && n < maxSteps) {
      while (fi < flipSteps.length && flipSteps[fi] <= n) {
        if (s.wall === AIR) { buffer = true; bufferedAt = n; }
        else flip(s, level);
        fi++;
      }
      if (buffer && s.wall !== AIR) {
        if (n - bufferedAt <= bufferWindow + 1) flip(s, level);
        buffer = false;
      }
      step(s, level);
      n++;
    }
    s.steps = n;
    return s;
  }

  var api = {
    RULES: R,
    FLOOR: FLOOR,
    CEIL: CEIL,
    AIR: AIR,
    wallY: wallY,
    airY: airY,
    spikeHit: spikeHit,
    pitHit: pitHit,
    orbHit: orbHit,
    orbCount: orbCount,
    allOrbs: allOrbs,
    createState: createState,
    step: step,
    flip: flip,
    simulate: simulate
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.FlipCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
