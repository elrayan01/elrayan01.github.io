/*
 * gamepix-adapter.js
 * ---------------------------------------------------------------------------
 * Every GamePix SDK hook the game needs lives in this one file.
 * game.js is untouched: it talks to this adapter and nothing else.
 *
 * SDK reference: https://partners.gamepix.com/sdk/doc/javascript  (SDK v3)
 *
 * Contract used by game.js:
 *   GamePixAdapter.init()                 once at boot
 *   GamePixAdapter.loadingStarted()       first frame / assets begin
 *   GamePixAdapter.loadingCompleted()     menu is ready to show
 *   GamePixAdapter.gameplayStarted()      a run begins
 *   GamePixAdapter.gameplayEnded()        a run ends (death)
 *   GamePixAdapter.adBreak(reason, done)  interstitial; MUST call done()
 *   GamePixAdapter.setMuted(bool)         report sound state to the portal
 *   GamePixAdapter.submitScore(n)         optional leaderboard hook
 *   GamePixAdapter.onPause(fn)            portal asks the game to pause
 *   GamePixAdapter.onResume(fn)           portal asks the game to resume
 *
 * The SDK is loaded by index.html before this file and before game.js, with
 * window.GamePixConfig = { lifecycle: 'manual' } set first (SDK v3 manual
 * lifecycle: the game reports loading, ready and gameplay start itself).
 *
 * Every SDK call is feature-detected and wrapped: if the SDK script did not
 * load (offline, or the game opened straight from disk) the adapter degrades
 * to the same no-op behaviour it had before integration and the game plays
 * normally.
 * ---------------------------------------------------------------------------
 */
(function (global) {
  'use strict';

  var pauseHandlers = [];
  var resumeHandlers = [];

  // Ad pacing. The guidelines forbid ads during gameplay and timer-triggered
  // ads, so the only break is the game-over screen, and it is throttled.
  var AD_MIN_GAP_MS = 45000;   // never two interstitials closer than this
  var AD_MIN_RUN_MS = 12000;   // do not break after a very short run
  var AD_DELAY_MS = 700;       // let the game-over screen paint first
  var AD_WATCHDOG_MS = 30000;  // never leave the game waiting on an ad

  var sdk = null;              // window.GamePix, when the script loaded
  var sdkLoaded = false;       // lifecycle.loaded() has resolved
  var pendingGameStart = false;
  var adInFlight = false;
  var lastAdAt = 0;
  var runStartedAt = 0;
  var muted = false;
  var pausedBySdk = false;     // the SDK asked for a pause and has not resumed

  // ------------------------------------------------------------ SDK access
  function pick(obj, path) {
    var cur = obj;
    for (var i = 0; i < path.length; i++) {
      if (cur === null || cur === undefined) return null;
      cur = cur[path[i]];
    }
    return typeof cur === 'function' ? cur : null;
  }

  function call(path, args) {
    if (!sdk) return undefined;
    var fn = pick(sdk, path);
    if (!fn) return undefined;
    try {
      return fn.apply(path.length > 1 ? sdk[path[0]] : sdk, args || []);
    } catch (e) {
      if (global.console && console.warn) console.warn('[GamePix] ' + path.join('.') + ' failed', e);
      return undefined;
    }
  }

  // v3 names first, then the legacy aliases the SDK still ships.
  var SDK = {
    loading: function (pct) {
      if (!sdk) return;
      if (pick(sdk, ['lifecycle', 'loading'])) call(['lifecycle', 'loading'], [pct]);
      else if (pick(sdk, ['loading'])) call(['loading'], [pct]);
      else if (pick(sdk, ['game', 'gameLoading'])) call(['game', 'gameLoading'], [pct]);
    },
    loaded: function () {
      if (!sdk) return null;
      if (pick(sdk, ['lifecycle', 'loaded'])) return call(['lifecycle', 'loaded']);
      return null;
    },
    gameStart: function () {
      if (!sdk) return;
      if (pick(sdk, ['lifecycle', 'gameStart'])) call(['lifecycle', 'gameStart']);
    },
    interstitial: function () {
      if (!sdk) return null;
      if (pick(sdk, ['ads', 'interstitial'])) return call(['ads', 'interstitial']);
      if (pick(sdk, ['interstitialAd'])) return call(['interstitialAd']);
      return null;
    },
    gameStop: function () {
      if (pick(sdk, ['gameStop'])) call(['gameStop']);
    },
    sadMoment: function (type) {
      if (pick(sdk, ['sadMoment'])) call(['sadMoment'], [type]);
    },
    sendScore: function (score) {
      if (pick(sdk, ['sendScore'])) call(['sendScore'], [score]);
      else if (pick(sdk, ['updateScore'])) call(['updateScore'], [score]);
    },
    on: function (event, fn) {
      if (!sdk) return null;
      if (pick(sdk, ['events', 'on'])) return call(['events', 'on'], [event, fn]);
      if (pick(sdk, ['addEventListener'])) return call(['addEventListener'], [event, fn]);
      return null;
    }
  };

  // ------------------------------------------------------------ audio mute
  /* The portal can mute the game (SDK 'soundOff' / 'soundOn' events). game.js
   * owns the mute toggle and only exposes it through its own controls, so the
   * adapter reads the live state from the game's read-only state hook and, when
   * it disagrees with the portal, fires the game's own mute key once. */
  function gameMuted() {
    try {
      if (global.__cs && typeof global.__cs.state === 'function') {
        return !!global.__cs.state().muted;
      }
    } catch (e) {}
    return null;
  }

  function setGameMuted(want) {
    var cur = gameMuted();
    if (cur === null || cur === want) return;
    try {
      global.dispatchEvent(new KeyboardEvent('keydown', { key: 'm', code: 'KeyM', bubbles: true }));
    } catch (e) {}
  }

  // ------------------------------------------------------------ ad breaks
  /* The Player hosts the game in an iframe. Opened as a top-level page (a local
   * file, a direct link) there is no Player to serve an ad, and the SDK still
   * runs its interstitial flow: a black overlay for ~12 s with nothing in it.
   * So the automatic break only runs when the game is embedded. Flip
   * REQUIRE_PLAYER_FRAME to false to request ads in every context. */
  var REQUIRE_PLAYER_FRAME = true;

  function inPlayerFrame() {
    if (!REQUIRE_PLAYER_FRAME) return true;
    try { return global.parent !== global; } catch (e) { return false; }
  }

  function maybeAdBreak(playedMs) {
    if (adInFlight || !inPlayerFrame()) return;
    var now = Date.now();
    if (now - lastAdAt < AD_MIN_GAP_MS) return;
    if (playedMs < AD_MIN_RUN_MS) return;
    lastAdAt = now;
    global.setTimeout(function () {
      GamePixAdapter.adBreak('game_over', null);
    }, AD_DELAY_MS);
  }

  var GamePixAdapter = {
    /* Boot: pick up the SDK the page loaded (if any) and wire its events. */
    init: function () {
      sdk = (global.GamePix && typeof global.GamePix === 'object') ? global.GamePix : null;
      if (!sdk) {
        if (global.console && console.info) {
          console.info('[GamePix] SDK not present, running standalone.');
        }
        return;
      }

      // Required: pause must stop gameplay, timers and audio; resume restores
      // them. game.js registers its handlers through onPause/onResume below.
      SDK.on('pause', function () {
        pausedBySdk = true;
        GamePixAdapter._emitPause();
      });
      SDK.on('resume', function () {
        pausedBySdk = false;
        GamePixAdapter._emitResume();
      });

      // Optional audio controls from the portal.
      SDK.on('soundOff', function () { muted = true; setGameMuted(true); });
      SDK.on('soundOn', function () { muted = false; setGameMuted(false); });
    },

    /* Manual lifecycle step 1: loading progress. */
    loadingStarted: function () {
      SDK.loading(0);
    },

    /* Manual lifecycle step 2: the game can be shown. */
    loadingCompleted: function () {
      if (!sdk) return;
      SDK.loading(100);
      var p = SDK.loaded();
      var settle = function () {
        if (sdkLoaded) return;
        sdkLoaded = true;
        if (pendingGameStart) { pendingGameStart = false; SDK.gameStart(); }
      };
      if (p && typeof p.then === 'function') {
        p.then(settle, settle);
        // loaded() resolves on its own when no Player answers; this is only a
        // backstop so a silent SDK cannot hold back gameplay signals forever.
        global.setTimeout(settle, 5000);
      } else {
        settle();
      }
    },

    /* Manual lifecycle step 3: real gameplay begins. */
    gameplayStarted: function () {
      runStartedAt = Date.now();
      if (sdkLoaded) SDK.gameStart();
      else pendingGameStart = true;
    },

    gameplayEnded: function () {
      var played = runStartedAt ? Date.now() - runStartedAt : 0;
      runStartedAt = 0;
      SDK.sadMoment('game_over');
      SDK.gameStop();
      maybeAdBreak(played);
    },

    /* Interstitial at a natural break. The SDK calls the pause handlers before
     * the ad and the resume handlers after it, so the game is frozen and its
     * audio stopped for the duration. done() always runs exactly once. */
    adBreak: function (reason, done) {
      var finished = false;
      var finish = function () {
        if (finished) return;
        finished = true;
        // Safety net: if the SDK paused the game for this ad and never sent
        // its resume, put the game back in control instead of freezing it.
        if (pausedBySdk) {
          pausedBySdk = false;
          GamePixAdapter._emitResume();
        }
        if (typeof done === 'function') done();
      };

      if (!sdk || !sdkLoaded || adInFlight) { finish(); return; }

      var p = SDK.interstitial();
      if (!p || typeof p.then !== 'function') { finish(); return; }

      adInFlight = true;
      var watchdog = global.setTimeout(function () {
        adInFlight = false;
        finish();
      }, AD_WATCHDOG_MS);

      var settle = function () {
        global.clearTimeout(watchdog);
        adInFlight = false;
        finish();
      };
      p.then(settle, settle);
    },

    /* The player changed the game's sound state; keep the portal in sync. */
    setMuted: function (isMuted) {
      muted = !!isMuted;
      // SDK v3 has no outbound "set muted" call: the Player drives audio
      // through pause/resume and the optional soundOff/soundOn events, which
      // init() listens for. The state is kept here so a resume never turns the
      // sound back on for a player who muted the game.
    },

    /* Optional leaderboard hook: distance in metres. */
    submitScore: function (score) {
      if (typeof score !== 'number' || !isFinite(score)) return;
      SDK.sendScore(Math.round(score));
    },

    /* The game registers what to do when the portal pauses / resumes it. */
    onPause: function (fn) {
      if (typeof fn === 'function') pauseHandlers.push(fn);
    },
    onResume: function (fn) {
      if (typeof fn === 'function') resumeHandlers.push(fn);
    },

    /* Helpers the SDK events drive. Handlers are idempotent on the game side. */
    _emitPause: function () {
      for (var i = 0; i < pauseHandlers.length; i++) {
        try { pauseHandlers[i](); } catch (e) {}
      }
    },
    _emitResume: function () {
      for (var i = 0; i < resumeHandlers.length; i++) {
        try { resumeHandlers[i](); } catch (e) {}
      }
    },

    /* Exposed for the integration test only: true when the real SDK is live. */
    _sdkState: function () {
      return { present: !!sdk, loaded: sdkLoaded, muted: muted, adInFlight: adInFlight };
    }
  };

  global.GamePixAdapter = GamePixAdapter;
})(window);
