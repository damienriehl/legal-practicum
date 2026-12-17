/* Shared managed challenge for the session-mint endpoint. */
(function () {
  'use strict';

  window.SonstengSessionCheck = function ({skip = false, siteName, notice, mount, interactiveDeadline = false, tokenAvailable = () => {}}) {
    var widgetId = null, token = '', settled = false, waiters = [], timer = null, interactive = false, timedOut = false;
    function armTimer() {
      if (interactiveDeadline && (settled || interactive)) return;
      clearTimeout(timer);
      if (!settled && !interactive) timer = setTimeout(function () { settle(''); }, 8000);
    }
    function settle(t) {
      clearTimeout(timer);
      if (interactiveDeadline) interactive = false;
      token = t || ''; settled = true;
      var w = waiters; waiters = [];
      if (w.length) token = '';
      w.forEach(function ({resolve}) { resolve(t || ''); });
    }
    function timeout() {
      if (timedOut) return;
      clearTimeout(timer);
      timedOut = true; settled = true; interactive = false; token = '';
      var pending = waiters; waiters = [];
      pending.forEach(function ({reject}) {
        reject(Object.assign(new Error(), {code: 'check_timeout'}));
      });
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
          ...(interactiveDeadline ? {'refresh-timeout': 'manual', 'timeout-callback': timeout} : {
            'after-interactive-callback': function () { interactive = false; armTimer(); }
          }),
          callback: function (t) {
            if (timedOut) return;
            interactive = false;
            settle(t);
            if (token) tokenAvailable();
          },
          'before-interactive-callback': function () {
            if (interactiveDeadline && (timedOut || interactive)) return;
            interactive = true; settled = false; token = ''; clearTimeout(timer);
            if (interactiveDeadline) timer = setTimeout(timeout, 120000);
            notice();
          },
          'error-callback': function () { if (!timedOut) settle(''); return true; },
          'expired-callback': function () {
            if (timedOut) return;
            settled = false; token = ''; armTimer();
            try { window.turnstile.reset(widgetId); } catch (e) {}
          }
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
      // An interactive timeout rejects so the caller can stop and retain its draft.
      get: function () {
        return new Promise(function (resolve, reject) {
          if (skip) return resolve('');
          if (settled && !token && widgetId !== null) {
            settled = false; timedOut = false;
            waiters.push({resolve, reject});
            armTimer();
            try { window.turnstile.reset(widgetId); } catch (e) { settle(''); }
            return;
          }
          if (settled) { var t = token; token = ''; return resolve(t); }
          waiters.push({resolve, reject});
        });
      }
    };
  };
}());
