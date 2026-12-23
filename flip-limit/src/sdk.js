/* Flip Limit - GamePix SDK v3 adapter.
 * Every call is guarded: if the SDK is blocked, missing, or throws, the game
 * keeps playing. No gameStop exists in SDK v3, so none is invented here.
 */
(function (root) {
  'use strict';

  function sdk() {
    try { return root.GamePix || null; } catch (e) { return null; }
  }
  function safe(fn, fallback) {
    try { return fn(); } catch (e) { return fallback; }
  }

  var Adapter = {
    available: false,
    loadedDone: false,
    paused: false,
    lastAdAt: 0,
    adInFlight: false,
    onPause: null,
    onResume: null,

    init: function (handlers) {
      this.onPause = handlers && handlers.pause;
      this.onResume = handlers && handlers.resume;
      var self = this;
      var g = sdk();
      this.available = !!g;
      if (!g) return;
      // pause / resume are mandatory for every GamePix game
      safe(function () {
        if (!g.events || !g.events.on) return;
        g.events.on('pause', function () {
          self.paused = true;
          if (self.onPause) safe(function () { self.onPause(); });
        });
        g.events.on('resume', function () {
          self.paused = false;
          if (self.onResume) safe(function () { self.onResume(); });
        });
      });
    },

    loading: function (pct) {
      var p = Math.max(0, Math.min(100, Math.round(pct)));
      safe(function () {
        var g = sdk();
        if (g && g.lifecycle && g.lifecycle.loading) g.lifecycle.loading(p);
      });
    },

    loaded: function () {
      var self = this;
      var done = function () { self.loadedDone = true; };
      var p = safe(function () {
        var g = sdk();
        if (g && g.lifecycle && g.lifecycle.loaded) {
          return Promise.resolve(g.lifecycle.loaded()).then(done, done);
        }
        done();
        return Promise.resolve();
      }, null);
      if (!p) { done(); return Promise.resolve(); }
      // never let a silent Player hold the game hostage
      return Promise.race([p, new Promise(function (res) { setTimeout(function () { done(); res(); }, 4000); })]);
    },

    gameStart: function () {
      safe(function () {
        var g = sdk();
        if (g && g.lifecycle && g.lifecycle.gameStart) g.lifecycle.gameStart();
      });
    },

    happy: function (type) {
      safe(function () {
        var g = sdk();
        if (g && g.happyMoment && this.loadedDone) g.happyMoment(type);
        else if (g && g.happyMoment) g.happyMoment(type);
      }.bind(this));
    },

    sad: function (type) {
      safe(function () {
        var g = sdk();
        if (g && g.sadMoment) g.sadMoment(type);
      });
    },

    inPlayer: function () {
      try { return root.parent && root.parent !== root; } catch (e) { return true; }
    },

    // Interstitial between runs, with a hard timeout so a silent ad can never
    // freeze the game. Resolves either way.
    interstitial: function (timeoutMs) {
      var self = this;
      var now = Date.now();
      if (this.adInFlight) return Promise.resolve(false);
      if (!this.inPlayer()) return Promise.resolve(false);
      if (now - this.lastAdAt < 45000) return Promise.resolve(false);
      var p = safe(function () {
        var g = sdk();
        if (!g || !g.ads || !g.ads.interstitial) return null;
        return Promise.resolve(g.ads.interstitial());
      }, null);
      if (!p) return Promise.resolve(false);
      this.adInFlight = true;
      var timeout = new Promise(function (res) { setTimeout(function () { res({ timeout: true }); }, timeoutMs || 4500); });
      return Promise.race([p, timeout]).then(function (r) {
        self.adInFlight = false;
        self.lastAdAt = Date.now();
        return !!(r && r.success);
      }, function () {
        self.adInFlight = false;
        self.lastAdAt = Date.now();
        return false;
      });
    }
  };

  root.FlipSdk = Adapter;
})(window);
