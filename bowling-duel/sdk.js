/* Bowling Duel - thin SDK adapter.
   One game, three portals plus a standalone copy. The adapter picks the platform at load
   time from whatever SDK is actually present, and every call is feature-detected and
   wrapped, so a blocked, missing or broken SDK can only remove ads - never the game. */
(function (root) {
  'use strict';

  var noop = function () {};

  var state = {
    platform: 'standalone',
    ready: false,
    muted: false,       // portal-level mute (takes priority over the in-game toggle)
    inAd: false,
    gdReady: false
  };

  var pauseHandlers = [];
  var resumeHandlers = [];
  var muteHandlers = [];
  var gdWaiters = [];

  function safe(fn, label) {
    try { return fn(); } catch (e) {
      if (root.console && console.warn) console.warn('[sdk] ' + label + ' failed', e);
      return undefined;
    }
  }

  function detect() {
    if (root.CrazyGames && root.CrazyGames.SDK) return 'crazygames';
    if (root.GamePix) return 'gamepix';
    if (root.gdsdk || root.GD_OPTIONS) return 'gamedistribution';
    return 'standalone';
  }

  /* ---------- GD event bridge (the SDK calls onEvent defined in index.html) ---------- */

  function gdEvent(name) {
    if (name === 'SDK_READY') {
      state.gdReady = true;
      gdWaiters.splice(0).forEach(function (fn) { safe(fn, 'gd ready'); });
    } else if (name === 'SDK_GAME_PAUSE') {
      emitPause();
    } else if (name === 'SDK_GAME_START') {
      emitResume();
    }
  }
  root.__bdGdHook = gdEvent;
  if (root.__bdGdQueue && root.__bdGdQueue.length) {
    var q = root.__bdGdQueue.slice();
    root.__bdGdQueue.length = 0;
    q.forEach(gdEvent);
  }

  function emitPause() { pauseHandlers.forEach(function (fn) { safe(fn, 'pause'); }); }
  function emitResume() { resumeHandlers.forEach(function (fn) { safe(fn, 'resume'); }); }
  function emitMute() { muteHandlers.forEach(function (fn) { safe(fn, 'mute'); }); }

  /* ---------- lifecycle ---------- */

  function init() {
    state.platform = detect();
    var p = state.platform;

    if (p === 'crazygames') {
      var cg = root.CrazyGames.SDK;
      safe(function () { cg.game.loadingStart(); }, 'cg loadingStart');
      return Promise.resolve()
        .then(function () { return cg.init(); })
        .then(function () {
          safe(function () {
            if (cg.game.settings && cg.game.settings.muteAudio) {
              state.muted = true;
              emitMute();
            }
            if (cg.game.addSettingsChangeListener) {
              cg.game.addSettingsChangeListener(function (s) {
                var m = !!(s && s.muteAudio);
                if (m !== state.muted) { state.muted = m; emitMute(); }
              });
            }
          }, 'cg settings');
        })
        .catch(function (e) {
          if (root.console) console.warn('[sdk] CrazyGames init failed, running standalone', e);
        });
    }

    if (p === 'gamepix') {
      safe(function () {
        root.GamePix.events.on('pause', emitPause);
        root.GamePix.events.on('resume', emitResume);
      }, 'gamepix events');
      safe(function () { root.GamePix.lifecycle.loading(15); }, 'gamepix loading');
      return Promise.resolve();
    }

    if (p === 'gamedistribution') {
      if (state.gdReady) return Promise.resolve();
      return new Promise(function (resolve) {
        var done = false;
        var finish = function () { if (!done) { done = true; resolve(); } };
        gdWaiters.push(finish);
        setTimeout(finish, 4000);
      });
    }

    return Promise.resolve();
  }

  // the game can be shown
  function ready() {
    state.ready = true;
    var p = state.platform;
    if (p === 'crazygames') {
      safe(function () { root.CrazyGames.SDK.game.loadingStop(); }, 'cg loadingStop');
    } else if (p === 'gamepix') {
      safe(function () {
        root.GamePix.lifecycle.loading(100);
        var pr = root.GamePix.lifecycle.loaded();
        if (pr && pr.catch) pr.catch(noop);
      }, 'gamepix loaded');
    }
  }

  function gameplayStart() {
    var p = state.platform;
    if (p === 'crazygames') safe(function () { root.CrazyGames.SDK.game.gameplayStart(); }, 'cg gameplayStart');
    if (p === 'gamepix') safe(function () { root.GamePix.lifecycle.gameStart(); }, 'gamepix gameStart');
  }

  function gameplayStop() {
    if (state.platform === 'crazygames') {
      safe(function () { root.CrazyGames.SDK.game.gameplayStop(); }, 'cg gameplayStop');
    }
  }

  function happy(type) {
    if (state.platform === 'crazygames') safe(function () { root.CrazyGames.SDK.game.happytime(); }, 'cg happytime');
    if (state.platform === 'gamepix') safe(function () { root.GamePix.happyMoment(type || 'good_moment'); }, 'gamepix happy');
  }

  function sad(type) {
    if (state.platform === 'gamepix') safe(function () { root.GamePix.sadMoment(type || 'game_over'); }, 'gamepix sad');
  }

  /* ---------- ads ----------
     Only ever called from a pointer/key event on a non-gameplay screen (game over /
     rematch). Resolves when the ad flow is over, shown or not. */

  function ad(type) {
    var p = state.platform;
    var kind = type || 'midgame';

    if (p === 'crazygames') {
      return new Promise(function (resolve) {
        var done = false;
        var finish = function (shown) { if (!done) { done = true; resolve({ shown: shown }); } };
        safe(function () {
          root.CrazyGames.SDK.ad.requestAd(kind, {
            adStarted: function () { state.inAd = true; emitPause(); },
            adFinished: function () { state.inAd = false; emitResume(); finish(true); },
            adError: function () { state.inAd = false; emitResume(); finish(false); }
          });
        }, 'cg ad');
        setTimeout(function () { finish(false); }, 20000);
      });
    }

    if (p === 'gamepix') {
      if (!state.ready) return Promise.resolve({ shown: false });
      return Promise.resolve()
        .then(function () { return kind === 'rewarded' ? root.GamePix.ads.reward() : root.GamePix.ads.interstitial(); })
        .then(function (r) { return { shown: !!(r && r.success) }; })
        .catch(function () { return { shown: false }; });
    }

    if (p === 'gamedistribution') {
      return new Promise(function (resolve) {
        if (!root.gdsdk || typeof root.gdsdk.showAd !== 'function') return resolve({ shown: false });
        var done = false;
        var finish = function (shown) { if (!done) { done = true; resolve({ shown: shown }); } };
        safe(function () {
          var pr = root.gdsdk.showAd(kind === 'rewarded' ? 'rewarded' : 'midgame');
          if (pr && pr.then) {
            pr.then(function () { finish(true); }).catch(function () { finish(false); });
          } else {
            setTimeout(function () { finish(true); }, 500);
          }
        }, 'gd ad');
        setTimeout(function () { finish(false); }, 20000);
      });
    }

    return Promise.resolve({ shown: false });
  }

  root.BDSdk = {
    get platform() { return state.platform; },
    get muted() { return state.muted; },
    get inAd() { return state.inAd; },
    init: init,
    ready: ready,
    gameplayStart: gameplayStart,
    gameplayStop: gameplayStop,
    happy: happy,
    sad: sad,
    ad: ad,
    // GD needs one ad from a click before the game is playable
    needsStartGate: function () { return state.platform === 'gamedistribution'; },
    onPause: function (fn) { pauseHandlers.push(fn); },
    onResume: function (fn) { resumeHandlers.push(fn); },
    onMute: function (fn) { muteHandlers.push(fn); }
  };
})(typeof window !== 'undefined' ? window : this);
