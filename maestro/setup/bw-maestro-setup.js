/*
 * BandWith emulator check: test setup for the Maestro flows.
 *
 * scripts/emulator-check.sh injects this file into the DEMO build it makes for
 * the simulators (a classic <script> in <head>, so it runs before the app's
 * module). It is never part of a production build: `vite build` does not
 * know about it, and the demo build only exists in .emulator-check/build/.
 *
 * What it does, like e2e/fixtures.ts does for Playwright:
 * - a fixed clock: every run is Monday 16 Nov 2026, 10:00 device time (the
 *   demo seed dates everything relative to "today"), time flows from there;
 * - first launch after a clean install: signed in to the demo as Leo M.
 *   (admin of Velvet Static), role tours seen, English;
 * - setup links: Maestro opens
 *     app.bandwith.mobile://auth/maestro?<params>   (iOS)
 *     com.bandwith.app://auth/maestro?<params>      (Android)
 *   The app ignores them (not auth/callback, no invite or deputy token); this
 *   script applies <params> to the demo database and reloads:
 *     role=admin|member   Leo's role in the band
 *     keep=1              keep the offline cache (same device after a role
 *                         change); otherwise it is cleared, like a fresh
 *                         install of that member's phone
 *     pending=<title>     Leo's answer to that event goes back to "pending"
 *                         and the invitation pop-ups are dropped
 *     signout=1           signed out: the welcome screen (Sign in, Create
 *                         account)
 *     blur=1              closes the on-screen keyboard (no reload)
 * - closes the urgent pop-up whenever it shows up;
 * - answers Photon / Open-Meteo with canned data (e2e/support/network.ts);
 * - the keyboard probe (below): is the field being typed in in sight?
 */
(function () {
  'use strict';
  var FLAG = 'bw-maestro';
  var DB_KEY = 'bw-demo-db-v7';
  var PENDING_KEY = 'bw-maestro-pending';
  var ME = '10000001-0000-4000-8000-000000000001';

  // Fixed clock (Date only; timers untouched), same moment as the e2e suite.
  var RealDate = Date;
  var target = new RealDate(2026, 10, 16, 10, 0, 0).getTime();
  var offset;
  try {
    var saved = sessionStorage.getItem('bw-maestro-clock');
    offset = saved ? Number(saved) : target - RealDate.now();
    sessionStorage.setItem('bw-maestro-clock', String(offset));
  } catch (e) {
    offset = target - RealDate.now();
  }
  var now = function () {
    return RealDate.now() + offset;
  };
  function FakeDate() {
    var args = Array.prototype.slice.call(arguments);
    if (!(this instanceof FakeDate)) return new RealDate(now()).toString();
    if (!args.length) return new RealDate(now());
    return new (Function.prototype.bind.apply(RealDate, [null].concat(args)))();
  }
  FakeDate.prototype = RealDate.prototype;
  FakeDate.now = now;
  FakeDate.parse = RealDate.parse;
  FakeDate.UTC = RealDate.UTC;
  window.Date = FakeDate;

  // Outside services get canned answers (e2e/support/network.ts), so a flow
  // never depends on someone else's server: venue search (Photon) returns
  // "<query> Studios" and "<query> Hall" in Milan, the weather is 14°, dry.
  var realFetch = window.fetch;
  var reply = function (body) {
    return Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } }));
  };
  window.fetch = function (input, init) {
    var href = typeof input === 'string' ? input : (input && input.url) || String(input);
    var u;
    try {
      u = new URL(href, location.href);
    } catch (e) {
      return realFetch.apply(this, arguments);
    }
    if (u.hostname === 'photon.komoot.io') {
      var q = u.searchParams.get('q') || 'Venue';
      var venues = [
        { name: q + ' Studios', street: 'Via Ventura', housenumber: '4', lon: 9.24, lat: 45.48 },
        { name: q + ' Hall', street: 'Via Tortona', housenumber: '27', lon: 9.16, lat: 45.45 },
      ];
      return reply({
        type: 'FeatureCollection',
        features: venues.map(function (v) {
          return {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [v.lon, v.lat] },
            properties: { name: v.name, street: v.street, housenumber: v.housenumber, city: 'Milano', country: 'Italy' },
          };
        }),
      });
    }
    if (u.hostname === 'geocoding-api.open-meteo.com') {
      return reply({ results: [{ name: 'Milano', latitude: 45.46, longitude: 9.19, country: 'Italy', country_code: 'IT', admin1: 'Lombardy' }] });
    }
    if (u.hostname === 'api.open-meteo.com') {
      return reply({
        daily: {
          time: [u.searchParams.get('start_date')],
          weather_code: [1],
          temperature_2m_max: [14],
          precipitation_probability_max: [5],
          wind_speed_10m_max: [9],
        },
      });
    }
    return realFetch.apply(this, arguments);
  };

  try {
    if (!localStorage.getItem(FLAG)) {
      localStorage.setItem(FLAG, '1');
      localStorage.setItem('bw-demo-session', '1');
      localStorage.setItem('bw-role-tour-seen:admin', '1');
      localStorage.setItem('bw-role-tour-seen:member', '1');
      localStorage.setItem('bw-locale-v1', 'en');
      // The one-time analytics question (src/lib/appAnalytics.ts) would
      // cover the screen mid-flow; answer it up front, like the tours.
      localStorage.setItem('bw.analytics.consent', 'denied');
    }
  } catch (e) {
    /* storage blocked */
  }

  // Applies a setup link's database changes (role, signout, pending) to the
  // stored demo database. Returns false while the app hasn't created that
  // database yet: right after clearState the link can arrive before the app
  // has seeded it, and a change written to an empty object would be lost.
  function applyData(p) {
    var raw = localStorage.getItem(DB_KEY);
    var db = raw ? JSON.parse(raw) : null;
    if (!db || !db.band_members) return false;
    var role = p.get('role');
    if (role === 'admin' || role === 'member') {
      (db.band_members || []).forEach(function (m) {
        if (m.user_id === ME) m.role = role;
      });
    }
    if (p.get('signout') === '1') localStorage.removeItem('bw-demo-session');
    var pending = p.get('pending');
    if (pending) {
      var ev = (db.events || []).find(function (e) {
        return e.title === pending;
      });
      if (ev)
        (db.event_members || []).forEach(function (m) {
          if (m.event_id === ev.id && m.user_id === ME) {
            m.status = 'pending';
            m.responded_at = null;
          }
        });
      db.notifications = (db.notifications || []).filter(function (n) {
        return n.type !== 'event_invite';
      });
    }
    localStorage.setItem(DB_KEY, JSON.stringify(db));
    return true;
  }

  // The app keeps the demo database in memory and writes it back on its own
  // saves, so a change made while it runs can be overwritten before the
  // reload. The link is kept and applied again when the page loads, before
  // the app reads the database (this script runs first).
  try {
    var kept = localStorage.getItem(PENDING_KEY);
    if (kept) {
      localStorage.removeItem(PENDING_KEY);
      applyData(new URLSearchParams(kept));
    }
  } catch (e) {
    /* storage blocked */
  }

  function apply(url, tries) {
    var u;
    try {
      u = new URL(url);
    } catch (e) {
      return;
    }
    if (!/maestro/.test(u.pathname + u.host)) return;
    var p = u.searchParams;
    // blur=1: close the on-screen keyboard (iOS: a tap outside a field
    // doesn't blur it in WKWebView, and Maestro's hideKeyboard can't).
    if (p.get('blur') === '1') {
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      return;
    }
    if (!applyData(p)) {
      // Not seeded yet: try again until it is (up to 20 s).
      tries = (tries || 0) + 1;
      if (tries < 80)
        setTimeout(function () {
          apply(url, tries);
        }, 250);
      return;
    }
    var role = p.get('role');
    localStorage.setItem(PENDING_KEY, u.search.slice(1));
    var reload = function () {
      // The Android emulator's WebView aborted (Chromium "dangling raw_ptr",
      // 12-12) when the page reloaded while the splash video was decoding:
      // stop every video first, then reload a moment later.
      document.querySelectorAll('video').forEach(function (v) {
        try {
          v.pause();
          v.removeAttribute('src');
          v.load();
        } catch (e) {
          /* already gone */
        }
      });
      setTimeout(function () {
        location.reload();
      }, 150);
    };
    if ((role || p.get('signout') === '1') && p.get('keep') !== '1') {
      // src/lib/offline/storage.ts: IndexedDB with a localStorage fallback.
      Object.keys(localStorage).forEach(function (k) {
        if (k.indexOf('bw:') === 0) localStorage.removeItem(k);
      });
      var req = indexedDB.deleteDatabase('bandwith_offline_db');
      req.onsuccess = req.onerror = req.onblocked = function () {
        setTimeout(reload, 200);
      };
      setTimeout(reload, 3000);
    } else {
      setTimeout(reload, 200);
    }
  }

  // The urgent pop-up (an unanswered gig invitation or poll) shows up on its
  // own a moment after launch, at a different moment on every device, and a
  // tap meant for the screen behind it only closes it. Close it as soon as it
  // appears, like e2e/fixtures.ts does (no flow is about the pop-up itself).
  var closeLabels = ['Dismiss alert', 'Close tour'];
  var closer = function () {
    closeLabels.forEach(function (label) {
      var b = document.querySelector('[aria-label="' + label + '"]');
      if (b && !b.dataset.bwMaestroClosed) {
        b.dataset.bwMaestroClosed = '1';
        setTimeout(function () {
          b.click();
        }, 150);
      }
    });
  };
  var startObserver = function () {
    new MutationObserver(closer).observe(document.body, { childList: true, subtree: true });
  };
  if (document.body) startObserver();
  else document.addEventListener('DOMContentLoaded', startObserver);

  // Keyboard probe. Maestro can't measure the screen, so this follows the
  // field being typed in from the moment it gets focus until it has rested
  // for a second with the on-screen keyboard up, and says what it found in a
  // 2 px status element Maestro reads by its label:
  //   "bw-kb wait"               following the field
  //   "bw-kb hidden"             the keyboard went down after a verdict
  //   "bw-kb ok (top …)"         in sight, uncovered, got there in one move
  //                              (its path: top, h web view height, vh 100vh,
  //                              v/o visual viewport height/offset, sb env()
  //                              bottom inset, k keyboard flag)
  //   "bw-kb fail: <why>"        no keyboard came up, the field is hidden
  //                              (below the web view's bottom, which ends at
  //                              the keyboard), covered by something else,
  //                              never came to rest, or jumped: moved one way
  //                              and then back by more than 24 px (its path
  //                              is in the message)
  var probe = null;
  var say = function (text) {
    if (!probe) {
      probe = document.createElement('div');
      probe.id = 'bw-maestro-probe';
      probe.setAttribute('role', 'status');
      probe.style.cssText =
        'position:fixed;left:0;top:0;width:2px;height:2px;overflow:hidden;opacity:0.02;pointer-events:none;z-index:2147483647;font-size:1px;';
      document.body.appendChild(probe);
    }
    probe.setAttribute('aria-label', text);
    probe.textContent = text;
  };
  var isField = function (el) {
    return el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName);
  };
  var nameOf = function (el) {
    var id = el.id && document.querySelector('label[for="' + el.id + '"]');
    var label = el.getAttribute('aria-label') || el.getAttribute('placeholder') || (id && id.textContent) || el.name || el.type || el.tagName;
    return String(label).trim().slice(0, 40);
  };
  var keyboardUp = function () {
    return document.documentElement.getAttribute('data-keyboard') === 'open';
  };
  // The home-indicator inset as CSS sees it right now (env() lags the web
  // view's size on iOS at times), for the probe's trace.
  var insetEl = null;
  var inset = function () {
    if (!insetEl) {
      insetEl = document.createElement('div');
      insetEl.setAttribute('aria-hidden', 'true');
      insetEl.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;padding-bottom:env(safe-area-inset-bottom,0px)';
      document.body.appendChild(insetEl);
    }
    return Math.round(parseFloat(getComputedStyle(insetEl).paddingBottom) || 0);
  };
  // 100vh in px: WKWebView moves it to the keyboard in its own step.
  var vhEl = null;
  var vhPx = function () {
    if (!vhEl) {
      vhEl = document.createElement('div');
      vhEl.setAttribute('aria-hidden', 'true');
      vhEl.style.cssText = 'position:fixed;left:0;top:0;width:0;height:100vh;visibility:hidden;pointer-events:none';
      document.body.appendChild(vhEl);
    }
    return Math.round(vhEl.getBoundingClientRect().height);
  };
  // One sample: the field's top, the web view's height, env()'s bottom inset.
  var sample = function (el) {
    var vv = window.visualViewport;
    return {
      top: Math.round(el.getBoundingClientRect().top),
      h: window.innerHeight,
      vh: vhPx(),
      sb: inset(),
      v: vv ? Math.round(vv.height) : window.innerHeight,
      o: vv ? Math.round(vv.offsetTop + window.scrollY) : Math.round(window.scrollY),
      k: keyboardUp() ? 1 : 0,
    };
  };
  var STEP = 100; // ms between samples
  var REST = 1000; // ms without moving (and the keyboard up) = at rest
  var LIMIT = 8000; // ms to come to rest
  var STRIP = 64; // px at most: a keyboard's suggestion strip, not a keyboard
  var follow = null;
  var verdict = function (f) {
    var el = f.el;
    var r = el.getBoundingClientRect();
    var vh = window.visualViewport ? Math.min(window.innerHeight, window.visualViewport.height) : window.innerHeight;
    var cx = Math.max(1, Math.min(window.innerWidth - 1, r.left + Math.min(r.width / 2, 40)));
    var cy = r.top + r.height / 2;
    var name = '"' + nameOf(el) + '"';
    var why = [];
    if (!keyboardUp()) why.push('no on-screen keyboard came up');
    if (!f.rested) why.push(name + ' still moving after ' + LIMIT / 1000 + ' s');
    if (cy < 0 || cy > vh) why.push(name + ' out of sight (centre ' + Math.round(cy) + ', view ' + Math.round(vh) + ')');
    else {
      var hit = document.elementFromPoint(cx, cy);
      if (hit && hit !== el && !el.contains(hit) && !hit.contains(el))
        why.push(name + ' covered by ' + hit.tagName.toLowerCase() + '.' + String(hit.className).split(' ')[0]);
    }
    // A jump: the field went one way, then back (more than 24 px), instead
    // of one smooth move to its place. The path lists where it rested.
    // A smaller dip before the move (the view resizing a frame ahead of the
    // scroll) passes.
    // Each resting place with the web view's height and the bottom inset
    // there ("515 h609 sb34"), so a failure says what moved the field.
    var path = [];
    var last = null;
    f.samples.forEach(function (x) {
      if (last === null || Math.abs(x.top - last) > 2) {
        path.push(x.top + ' h' + x.h + ' vh' + x.vh + ' v' + x.v + ' o' + x.o + ' sb' + x.sb + ' k' + x.k);
        last = x.top;
      }
    });
    var up = 0, down = 0;
    for (var i = 1; i < f.tops.length; i++) {
      var d = f.tops[i] - f.tops[i - 1];
      if (d > 0) down += d;
      else up -= d;
    }
    // The keyboard's own height can change under the field: from an email to a
    // password Android's drops its suggestion strip (40 px). A page scrolled to
    // its end comes down with the view, by as much; before or after the field
    // moves, as it happens (the gate of 12-21 and 12-22). That much is no jump.
    var heights = f.samples.map(function (x) { return x.h; });
    var strip = Math.max.apply(null, heights) - Math.min.apply(null, heights);
    var spare = strip > 0 && strip <= STRIP && f.samples.every(function (x) { return x.k === 1; }) ? strip + 4 : 0;
    if (Math.min(up, down) > Math.max(24, spare)) why.push(name + ' jumped (top ' + path.slice(0, 12).join(' > ') + ')');
    say(why.length ? 'bw-kb fail: ' + why.join('; ') : 'bw-kb ok (top ' + path.slice(0, 12).join(' > ') + ')');
  };
  var tick = function () {
    var f = follow;
    if (!f) return;
    if (document.activeElement !== f.el) {
      follow = null;
      return;
    }
    var x = sample(f.el);
    var top = x.top;
    var last = f.tops[f.tops.length - 1];
    f.tops.push(top);
    f.samples.push(x);
    var now = performance.now();
    if (Math.abs(top - last) > 1 || !keyboardUp()) f.still = now;
    if (now - f.still >= REST) f.rested = true;
    if (f.rested || now - f.start >= LIMIT) {
      follow = null;
      verdict(f);
      return;
    }
    f.timer = setTimeout(tick, STEP);
  };
  var start = function (el) {
    if (follow) clearTimeout(follow.timer);
    var now = performance.now();
    var first = sample(el);
    follow = { el: el, tops: [first.top], samples: [first], start: now, still: now, rested: false };
    say('bw-kb wait');
    follow.timer = setTimeout(tick, STEP);
  };
  // Focus starts following; the keyboard showing (or the view resizing)
  // after a verdict follows the same field again.
  document.addEventListener(
    'focusin',
    function (e) {
      if (isField(e.target)) start(e.target);
    },
    true,
  );
  var again = function () {
    var el = document.activeElement;
    if (isField(el) && !follow) start(el);
  };
  window.addEventListener('keyboardDidShow', again);
  // The keyboard going down outdates a verdict: a flow waiting for the
  // keyboard to settle must not read the last one. iOS hides and re-shows
  // it when Maestro types (XCTest's synthetic hardware keyboard), and the
  // page moves again a second later; "bw-kb hidden" until it is back and the
  // field has come to rest (keyboardDidShow follows it again).
  window.addEventListener('keyboardWillHide', function () {
    if (!follow) say('bw-kb hidden');
  });
  if (window.visualViewport) window.visualViewport.addEventListener('resize', again);

  // The App plugin proxy exists once the app module has registered it.
  var tries = 0;
  var timer = setInterval(function () {
    var cap = window.Capacitor;
    var App = cap && cap.Plugins && cap.Plugins.App;
    if (App && App.addListener) {
      clearInterval(timer);
      App.addListener('appUrlOpen', function (data) {
        apply(data && data.url);
      });
    } else if (++tries > 200) {
      clearInterval(timer);
    }
  }, 100);
})();
// TEMPORARY (never merged): what the contract page does under Maestro's swipes and taps.
(function () {
  var t0 = performance.now(), log = [], last = '', box = null;
  var r = Math.round;
  var put = function (line) {
    log.push(r(performance.now() - t0) + ' ' + line);
    if (log.length > 160) log.shift();
    if (!box) {
      box = document.createElement('div');
      box.setAttribute('role', 'note');
      box.style.cssText = 'position:fixed;left:4px;top:60px;width:2px;height:2px;overflow:hidden;opacity:0.02;pointer-events:none;z-index:2147483647;font-size:1px;';
      document.body.appendChild(box);
    }
    box.textContent = 'BWDIAG ' + log.join(' | ');
  };
  setInterval(function () {
    var f = document.querySelector('[data-testid="contract-form"]');
    if (!f) return;
    var b = f.querySelector('[aria-controls="contract-details"]');
    if (!b) return;
    var s = b.closest('.overflow-y-auto'), v = window.visualViewport, q = b.getBoundingClientRect(), fr = f.getBoundingClientRect(), sr = s.getBoundingClientRect(), foot = s.nextElementSibling.getBoundingClientRect();
    var line = 'st' + r(s.scrollTop) + ' sh' + s.scrollHeight + ' ch' + s.clientHeight + ' s' + r(sr.top) + ' foot' + r(foot.top) + ' form' + r(fr.top) + '+' + r(fr.height) + ' ih' + innerHeight + ' vv' + r(v.height) + '@' + r(v.offsetTop) + 'x' + v.scale.toFixed(2) + ' wy' + r(scrollY) + ' det' + r(q.top) + '+' + r(q.height) + ' open=' + b.getAttribute('aria-expanded') + ' act=' + document.activeElement.tagName;
    if (line !== last) { last = line; put(line); }
  }, 60);
  ['touchstart', 'touchend', 'touchcancel', 'click', 'focusin', 'resize'].forEach(function (n) {
    window.addEventListener(n, function (e) {
      if (!document.querySelector('[data-testid="contract-form"]')) return;
      var p = (e.changedTouches && e.changedTouches[0]) || e, k = e.target;
      put('* ' + n + ' ' + r(p.clientX || 0) + ',' + r(p.clientY || 0) + ' ' + (k && k.tagName) + ' ' + String((k && k.textContent) || '').slice(0, 16));
    }, true);
  });
})();
