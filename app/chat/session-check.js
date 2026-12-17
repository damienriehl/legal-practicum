/* Shared managed challenge for the session-mint endpoint. */
(function () {
  'use strict';

  window.SonstengSessionCheck = function ({skip = false, siteName, notice, mount, tokenAvailable = () => {}}) {
    var widgetId = null, token = '', settled = false, waiters = [], timer = null, interactive = false;
    function armTimer() {
      clearTimeout(timer);
      if (!settled && !interactive) timer = setTimeout(function () { settle(''); }, 8000);
    }
    function settle(t) {
      clearTimeout(timer);
      token = t || ''; settled = true;
      var w = waiters; waiters = [];
      if (w.length) token = '';
      w.forEach(function (fn) { try { fn(t || ''); } catch (e) {} });
    }
    function container() {
      var c = document.getElementById('cf-turnstile');
      if (c) return c;
      c = document.createElement('div');
      c.id = 'cf-turnstile'; c.className = 'cf-turnstile';
      c.setAttribute('role', 'region');
      c.setAttribute('aria-label', 'Connection verification');
      if (mount) {
        mount().appendChild(c);
      } else {
        // In the standalone room a managed challenge surfaces in the corner.
        c.style.cssText = 'position:fixed;bottom:12px;right:12px;z-index:2147483647';
        document.body.appendChild(c);
      }
      return c;
    }
    function render() {
      // Keyless carve-outs never mint a session, so they must never surface the
      // widget. Guard render() itself (not just init): Cloudflare's api.js calls
      // window.onloadTurnstileCallback -> render() directly on load, which would
      // otherwise park a stray "Verify you are human" box on the ?sample=1 demo
      // and on ?bypass sessions.
      if (skip) return;
      if (widgetId !== null || !window.turnstile) return;
      var sk = siteName;
      if (!sk) { settle(''); return; }   // no sitekey configured -> mint tokenless
      try {
        widgetId = window.turnstile.render(container(), {
          sitekey: sk,
          action: 'session-mint',
          'data-action': 'turnstile-spin-v1',
          callback: function (t) {
            interactive = false;
            settle(t);
            if (token) tokenAvailable();
          },
          'before-interactive-callback': function () {
            interactive = true; settled = false; token = ''; clearTimeout(timer);
            notice();
          },
          'after-interactive-callback': function () { interactive = false; armTimer(); },
          'error-callback': function () { settle(''); return true; },
          'expired-callback': function () { settled = false; token = ''; armTimer(); try { window.turnstile.reset(widgetId); } catch (e) {} }
        });
      } catch (e) { settle(''); }
    }
    // Turnstile api.js (loaded with ?onload=onloadTurnstileCallback) calls this
    // when it's ready. Defined on window so the external loader can reach it.
    window.onloadTurnstileCallback = render;
    return {
      init: function () {
        if (skip) return;   // no token needed
        container();
        if (window.turnstile) render();          // script already parsed
        // Fail-open-to-retryable: if no token within the grace window, release
        // waiters so mint proceeds tokenless (server -> retryable 403), rather
        // than hanging the consultation room on a blocked widget.
        armTimer();
      },
      hasToken: function () { return Boolean(token); },
      // Promise for the current token (or '' when unavailable / carved out).
      get: function () {
        return new Promise(function (resolve) {
          if (skip) return resolve('');
          if (settled && !token && widgetId !== null) {
            settled = false;
            waiters.push(resolve);
            armTimer();
            try { window.turnstile.reset(widgetId); } catch (e) { settle(''); }
            return;
          }
          if (settled) { var t = token; token = ''; return resolve(t); }
          waiters.push(resolve);
        });
      }
    };
  };
}());
