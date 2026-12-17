/* Keep the story and the screen in one scroll, and orient keyboard users on arrival. */
(function () {
  'use strict';

  const heading = document.getElementById('tour-heading');
  const endHeading = document.getElementById('tour-end-heading');
  const frames = document.querySelectorAll('.demo-screen');
  history.scrollRestoration = 'manual';

  function focusHeading() {
    if (location.hash === '#tour-comments') return;
    const completion = location.hash === '#tour-end' && endHeading;
    (completion || heading).focus({preventScroll: true});
    if (!location.hash) window.scrollTo(0, 0);
  }

  focusHeading();
  window.addEventListener('hashchange', focusHeading);
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) focusHeading();
  });

  // A frame reports no focus of its own to the page's styles, so Tab marks it here.
  let keyboard = false;
  document.addEventListener('keydown', () => { keyboard = true; });
  document.addEventListener('pointerdown', () => { keyboard = false; });

  frames.forEach((frame) => {
    let sizeObserver;
    let typeObserver;

    function connectFrame() {
      sizeObserver?.disconnect();
      typeObserver?.disconnect();
      // Local file previews and cross-origin pages have no readable frame document.
      const doc = frame.contentDocument;
      if (!doc?.body || !doc.documentElement.classList.contains('demo-embed')) return;

      function syncType() {
        doc.documentElement.classList.toggle('type-lg',
          document.documentElement.classList.contains('type-lg'));
      }
      function fitContent() {
        const height = Math.ceil(Math.max(doc.body.getBoundingClientRect().height, doc.body.scrollHeight));
        frame.style.height = height + 'px';
      }

      const view = frame.contentWindow;
      const frameQuery = new URL(doc.URL).searchParams;
      view.addEventListener('focus', () => {
        frame.classList.toggle('is-focused', keyboard && doc.activeElement === doc.body);
      });
      view.addEventListener('blur', () => frame.classList.remove('is-focused'));
      doc.addEventListener('focusin', () => frame.classList.remove('is-focused'));
      const localTry = frameQuery.get('try') === '1';
      for (const link of doc.querySelectorAll('#interview a[href*="/chat/index.html"]')) {
        const url = new URL(link.href);
        if (url.searchParams.get('sample') === '1' || (localTry && isLiveClient(link))) continue;
        link.removeAttribute('href');
        link.setAttribute('role', 'link');
        link.setAttribute('aria-disabled', 'true');
      }
      if (localTry) {
        doc.documentElement.classList.add('demo-local-try');
        doc.addEventListener('click', (event) => followSampleLink(event, view));
      }
      if (frameQuery.get('tour') === '1') {
        doc.addEventListener('click', (event) => {
          if (ordinaryClick(event) && event.target.closest('[data-try-limit] a')) {
            event.preventDefault();
            returnToWatch();
          }
        });
      }

      syncType();
      fitContent();
      sizeObserver = new ResizeObserver(fitContent);
      sizeObserver.observe(doc.body);
      typeObserver = new MutationObserver(syncType);
      typeObserver.observe(document.documentElement, {attributes: true, attributeFilter: ['class']});
    }

    frame.addEventListener('load', connectFrame);
    connectFrame();
  });

  function ordinaryClick(event) {
    return !event.defaultPrevented && event.button === 0 && !event.metaKey && !event.ctrlKey &&
      !event.altKey && !event.shiftKey;
  }

  function isLiveClient(link) {
    return link.hasAttribute('data-try-client') &&
      new URL('index.html', location.href).pathname.endsWith('/demo/student/case-file/index.html');
  }

  function followSampleLink(event, view) {
    if (!ordinaryClick(event)) return;
    const link = event.target.closest('a[href]');
    if (!link || link.hasAttribute('download') || (link.target && link.target !== '_self')) return;
    const url = new URL(link.href);
    if (url.origin !== location.origin) {
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      return;
    }
    if (url.pathname.endsWith('/chat/index.html')) {
      // The interview step owns both rooms: the recorded sample in Watch and the live client in Try.
      const live = isLiveClient(link);
      if (live || url.searchParams.get('sample') === '1') {
        event.preventDefault();
        location.assign(new URL('../../student/interview/index.html' + (live ? '?try=1' : ''), location.href));
      }
      return;
    }
    if (url.pathname.endsWith('/chat/critique.html')) {
      if (url.searchParams.get('matter') === 'm05') {
        event.preventDefault();
        location.assign(new URL('../../student/feedback/index.html', location.href));
      }
      return;
    }
    event.preventDefault();
    url.searchParams.set('embed', '1');
    url.searchParams.set('try', '1');
    view.location.replace(url.href);
  }

  const controls = document.querySelector('[data-try-controls]');
  if (!controls) return;

  const open = controls.querySelector('[data-try-open]');
  const back = controls.querySelector('[data-try-back]');
  const recorded = controls.querySelector('[data-try-recorded]');
  const notice = controls.querySelector('[data-try-status]');
  const refresh = controls.querySelector('[data-try-refresh]');
  const watchStory = document.querySelector('[data-watch-story]');
  const tryStory = document.querySelector('[data-try-story]');
  const api = controls.dataset.tryApi;
  const {modeFor, nextReset, limitText} = window.SonstengTry;
  let resetTimer;
  let lastRefresh = -Infinity;
  let statusRequest;
  let status = null;
  let framesLive = false;
  let requested = false;

  function requestedTry() {
    return new URLSearchParams(location.search).get('try') === '1';
  }

  function show() {
    requested = requestedTry();
    const mode = modeFor(Boolean(api), requested, status);
    open.hidden = mode !== 'offered';
    back.hidden = mode !== 'live' && !(mode === 'limit' && requested);
    if (notice) {
      clearTimeout(resetTimer);
      recorded.hidden = mode !== 'limit';
      refresh.hidden = mode !== 'limit';
      notice.textContent = '';
    }
    if (mode === 'limit') {
      const resetAt = nextReset();
      notice.textContent = limitText(controls.querySelector('[data-try-limit-copy]').textContent, resetAt);
      resetTimer = setTimeout(() => {
        if (requested) returnToWatch();
        else checkStatus();
      }, Math.max(0, Date.parse(resetAt) - Date.now()));
    }
    const live = mode === 'live';
    if (live === framesLive) return;
    framesLive = live;
    watchStory.hidden = live;
    tryStory.hidden = !live;
    frames.forEach((frame) => {
      const url = new URL(frame.src);
      if (live) {
        url.searchParams.delete('watch');
        if (api) {
          url.searchParams.delete('sample');
          url.searchParams.set('tour', '1');
        } else {
          url.searchParams.set('try', '1');
        }
      }
      // Keep frame changes out of the step's navigation history.
      frame.contentWindow.location.replace(url.href);
    });
  }

  async function checkStatus(onAvailable) {
    statusRequest?.abort();
    const controller = new AbortController();
    statusRequest = controller;
    const started = performance.now();
    const timeout = setTimeout(() => controller.abort(), 5000);
    try {
      const response = await fetch(api + '/v1/demo-status?step=' + controls.dataset.tryStep, {
        signal: controller.signal, cache: 'no-store', credentials: 'omit',
      });
      if (!response.ok) return;
      const result = await response.json();
      if (!controller.signal.aborted && performance.now() - started < 5000) {
        if (onAvailable) {
          if (modeFor(true, true, result) === 'live') onAvailable();
        } else {
          status = result;
          show();
        }
      }
    } catch (_) {
      // Watch remains available when the status cannot be read.
    } finally {
      clearTimeout(timeout);
      if (statusRequest === controller && !onAvailable) leaveUnavailableTry();
    }
  }

  // A Try address that can only show Watch must not survive a reload or a shared link.
  function leaveUnavailableTry() {
    if (requestedTry() && modeFor(true, true, status) === 'hidden') {
      history.replaceState(null, '', back.href);
      requested = false;
    }
  }

  function refreshStatus(button, onAvailable) {
    const now = performance.now();
    if (now - lastRefresh < 30000) return;
    lastRefresh = now;
    button.disabled = true;
    setTimeout(() => { button.disabled = false; }, 30000);
    const fromFrame = Boolean(onAvailable);
    checkStatus(onAvailable).then(() => {
      if (!fromFrame && refresh.hidden) {
        if (open.hidden) focusHeading();
        else open.focus();
      }
    });
  }

  if (api) {
    refresh.addEventListener('click', () => refreshStatus(refresh));
    frames.forEach(frame => frame.addEventListener('tour-status-refresh', event => {
      refreshStatus(event.detail.button, event.detail.onAvailable);
    }));
  }

  function returnToWatch() {
    if (history.state?.tourTry) {
      history.back();
      return;
    }
    history.replaceState(null, '', back.href);
    if (api) checkStatus();
    else show();
    focusHeading();
  }

  open.addEventListener('click', (event) => {
    if (!ordinaryClick(event)) return;
    event.preventDefault();
    history.pushState({tourTry: true}, '', open.href);
    show();
    focusHeading();
  });
  for (const link of [back, recorded].filter(Boolean)) {
    link.addEventListener('click', (event) => {
      if (!ordinaryClick(event)) return;
      event.preventDefault();
      returnToWatch();
    });
  }
  window.addEventListener('popstate', () => {
    if (api && requested && !new URLSearchParams(location.search).has('try')) checkStatus();
    else show();
    focusHeading();
  });
  if (api) {
    checkStatus();
    window.addEventListener('pageshow', (event) => {
      if (event.persisted && back.hidden) checkStatus();
    });
  } else show();
}());
