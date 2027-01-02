/* A browser-tab walkthrough for the tour's existing screens and navigation. */
(function () {
  'use strict';

  const choiceKey = 'sonsteng.demo-guide.v1';
  const gap = 12;
  const anchors = {
    'start-week': ['#volumes-h', '#explore-h'],
    'pick-matter': ['[data-catalog-form]', '[data-catalog-id="m05"] .matter-card__caption'],
    'case-file': ['#part-instructions-h', '#part-case-file .doc-card h2'],
    interview: ['.sample-banner__controls button:first-child', '.sample-banner__controls button:nth-child(2)'],
    'draft-memo': ['#demo-memo-heading + p + h3', '.demo-memo h3:nth-of-type(2)'],
    feedback: ['#first-issues-score', '#first-pass .assessment-observations'],
    rewrite: ['#rewrite .assessment-comparison .card:nth-child(2) h4', '#revised-issues-score'],
    'hours-record': ['.totals', '#milestones'],
    'plan-course': ['[data-faculty-subject-result="criminal"]', '[data-faculty-deliverables="semester"]'],
    'class-setup': ['#faculty-attendance', 'main .card:nth-of-type(2) h2'],
    'grade-submission': ['#faculty-first-pass .faculty-memo h2', '#original-issues-input'],
    'rewrite-cycle': ['#faculty-rewrite .faculty-memo:nth-child(2) h2', '#returned-issues-input'],
    'class-standing': ['main .ledger thead', 'main .ledger tbody tr:has(th span)'],
    'oral-exercise': ['.faculty-oral__summary h2', '#oral-opening_statement-heading'],
  };

  function guideChoice(getStorage) {
    let local = null;
    let useLocal = false;
    return {
      read() {
        if (useLocal) return local;
        try {
          const value = getStorage()?.getItem(choiceKey);
          return value === 'active' || value === 'closed' ? value : null;
        } catch (_) {
          return local;
        }
      },
      write(value) {
        local = value;
        try {
          const storage = getStorage();
          if (storage) storage.setItem(choiceKey, value);
          else useLocal = true;
        } catch (_) {
          useLocal = true;
        }
      },
    };
  }

  function automaticView(choice, {search = '', hash = '', editor = false}) {
    if (editor || new URLSearchParams(search).get('try') === '1' ||
        hash === '#tour-comments' || hash === '#tour-end' || choice === 'closed') return null;
    return choice === 'active' ? 'step' : 'welcome';
  }

  function placeDialog(target, dialog, viewport) {
    const maxLeft = Math.max(gap, viewport.width - dialog.width - gap);
    const maxTop = Math.max(gap, viewport.height - dialog.height - gap);
    const clamp = (value, max) => Math.min(Math.max(gap, value), max);
    const right = target.right + gap;
    const left = target.left - dialog.width - gap;
    const below = target.bottom + gap;
    const above = target.top - dialog.height - gap;
    const top = clamp(target.top, maxTop);
    if (right <= maxLeft) return {left: clamp(right, maxLeft), top};
    if (left >= gap) return {left: clamp(left, maxLeft), top};
    const aligned = clamp(target.left, maxLeft);
    if (below <= maxTop) return {left: aligned, top: clamp(below, maxTop)};
    if (above >= gap) return {left: aligned, top: clamp(above, maxTop)};
    // For a large target, use the edge with the most room around it.
    const room = [viewport.width - target.right, target.left, viewport.height - target.bottom, target.top];
    const positions = [{left: maxLeft, top}, {left: gap, top},
      {left: aligned, top: maxTop}, {left: aligned, top: gap}];
    return positions[room.indexOf(Math.max(...room))];
  }

  function intersection(a, b) {
    const left = Math.max(a.left, b.left);
    const top = Math.max(a.top, b.top);
    const right = Math.min(a.right, b.right);
    const bottom = Math.min(a.bottom, b.bottom);
    return left < right && top < bottom ? {left, top, right, bottom} : null;
  }

  function frameBox(frame, target) {
    return intersection(frame, {
      left: frame.left + target.left, top: frame.top + target.top,
      right: frame.left + target.right, bottom: frame.top + target.bottom,
    });
  }

  function scrollDelta(target, availableBottom, availableTop = 0) {
    const topThird = Math.max(0, availableBottom - availableTop) / 3;
    if (target.top >= availableTop && target.top <= availableTop + topThird) return 0;
    return target.top - (availableTop + Math.min(24, topThird));
  }

  if (typeof module === 'object' && module.exports) {
    module.exports = {automaticView, guideChoice, placeDialog, frameBox, scrollDelta};
    return;
  }

  const dialog = document.querySelector('[data-guide]');
  // The editor injects its marker into the head before any deferred scripts run.
  if (!dialog || document.querySelector('meta[name="editor-map-version"]') ||
      document.documentElement.classList.contains('has-editor-banner')) return;

  const root = document.documentElement;
  const masthead = document.querySelector('.masthead');
  const heading = document.getElementById('tour-heading');
  const reopen = document.querySelector('[data-guide-open]');
  const highlight = document.querySelector('[data-guide-highlight]');
  const frames = [...document.querySelectorAll('.demo-screen')];
  const step = document.querySelector('[data-guide-step]').dataset.guideStep;
  const wide = matchMedia('(min-width: 900px)');
  const choice = guideChoice(() => window.sessionStorage);
  const welcome = dialog.querySelector('[data-guide-welcome]');
  const controls = dialog.querySelector('[data-guide-controls]');
  const panels = [...dialog.querySelectorAll('[data-guide-panel]')];
  const back = dialog.querySelector('[data-guide-back]');
  const next = dialog.querySelector('[data-guide-next]');
  const advance = dialog.querySelector('[data-guide-advance]');
  const place = dialog.querySelector('[data-guide-place]');
  const placeCopy = dialog.querySelector('[data-guide-place-copy]').textContent;
  let view = null;
  let index = 0;
  let returnFocus = heading;
  let followTarget = false;
  let scheduled = false;
  let revealTarget = false;

  function anchor() {
    const frame = frames[index === 1 && step === 'hours-record' ? 1 : 0];
    if (view === 'welcome' || !frame?.getClientRects().length) {
      return heading.getBoundingClientRect();
    }
    const box = frame.getBoundingClientRect();
    const selector = anchors[step]?.[index];
    const element = selector && frame.contentDocument?.querySelector(selector);
    if (element?.getClientRects().length &&
        element.checkVisibility?.({visibilityProperty: true}) !== false) {
      const target = frameBox(box, element.getBoundingClientRect());
      if (target) return target;
    }
    return box;
  }

  function layout(reveal) {
    if (!view) return;
    const viewport = {width: root.clientWidth, height: root.clientHeight};
    if (!wide.matches) root.style.setProperty('--demo-guide-height', dialog.offsetHeight + 'px');
    const available = wide.matches ? viewport.height : dialog.getBoundingClientRect().top;
    let target = anchor();
    if (reveal && followTarget) {
      const header = masthead && getComputedStyle(masthead);
      const top = header && (header.position === 'sticky' || header.position === 'fixed') &&
        header.top !== 'auto' ? masthead.offsetHeight + parseFloat(header.top) : 0;
      const delta = scrollDelta(target, available, top);
      if (Math.abs(delta) >= 1) {
        window.scrollBy({top: delta, behavior: 'instant'});
        target = anchor();
      }
    }

    if (wide.matches) {
      const position = placeDialog(target, {width: dialog.offsetWidth, height: dialog.offsetHeight}, viewport);
      dialog.style.setProperty('--demo-guide-x', position.left + 'px');
      dialog.style.setProperty('--demo-guide-y', position.top + 'px');
    }
    const box = intersection(target, {left: 0, top: 0, right: viewport.width, bottom: available});
    highlight.hidden = !box;
    if (box) {
      highlight.style.left = box.left + 'px';
      highlight.style.top = box.top + 'px';
      highlight.style.width = (box.right - box.left) + 'px';
      highlight.style.height = (box.bottom - box.top) + 'px';
    }
  }

  function scheduleLayout(reveal = true) {
    if (!view) return;
    revealTarget ||= reveal;
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      const reveal = revealTarget;
      revealTarget = false;
      layout(reveal);
    });
  }

  function show() {
    const intro = view === 'welcome';
    dialog.hidden = false;
    welcome.hidden = !intro;
    controls.hidden = intro;
    panels.forEach((panel, i) => { panel.hidden = intro || i !== index; });
    back.hidden = index === 0;
    next.hidden = index === panels.length - 1;
    advance.hidden = !next.hidden;
    place.textContent = placeCopy.replace('{current}', index + 1).replace('{total}', panels.length);
    const title = (intro ? welcome : panels[index]).querySelector('h2');
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-labelledby', title.id);
    root.classList.add('demo-guide-open');
    dialog.scrollTop = 0;
    followTarget = true;
    layout(true);
    title.focus({preventScroll: true});
  }

  function hide(restoreFocus = false) {
    if (!view) return;
    view = null;
    dialog.hidden = true;
    highlight.hidden = true;
    root.classList.remove('demo-guide-open');
    root.style.removeProperty('--demo-guide-height');
    if (restoreFocus) returnFocus.focus();
  }

  function close() {
    choice.write('closed');
    hide(true);
  }

  function open(newView, trigger) {
    view = newView;
    index = 0;
    returnFocus = trigger;
    show();
  }

  function onArrival() {
    const initial = automaticView(choice.read(), location);
    if (initial) open(initial, heading);
    else hide();
  }

  function escape(event) {
    if (view && event.key === 'Escape' && !event.defaultPrevented) {
      event.preventDefault();
      close();
    }
  }

  // A panel follows late layout changes until the visitor takes over. Capture
  // input before the guide buttons run, so Back and Next can start following again.
  function stopFollowing(event) {
    if (event.isTrusted) followTarget = false;
  }

  function watchInput(doc) {
    for (const name of ['wheel', 'touchmove', 'pointerdown', 'click', 'keydown', 'input']) {
      doc.addEventListener(name, stopFollowing, {capture: true, passive: true});
    }
  }

  // A focused control below the phone dock must be reachable via Tab as well as by scrolling.
  function revealFocus(box) {
    if (!view || wide.matches) return;
    const dockTop = dialog.getBoundingClientRect().top;
    if (box.bottom > dockTop) {
      const delta = Math.min(box.top - gap, box.bottom - dockTop + gap);
      window.scrollBy({top: delta, behavior: 'instant'});
    }
  }

  reopen.hidden = false;
  reopen.addEventListener('click', () => {
    choice.write('active');
    open('step', reopen);
  });
  dialog.querySelector('[data-guide-start]').addEventListener('click', () => {
    choice.write('active');
    open('step', returnFocus);
  });
  dialog.querySelectorAll('[data-guide-close]').forEach((button) => button.addEventListener('click', close));
  back.addEventListener('click', () => { index--; show(); });
  next.addEventListener('click', () => { index++; show(); });
  if (advance.getAttribute('href') === '#tour-end') {
    // Let the existing hash navigation show and focus the end card.
    advance.addEventListener('click', (event) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      if (location.hash === '#tour-end') document.getElementById('tour-end-heading').focus();
      hide();
    });
  }

  watchInput(document);
  document.addEventListener('keydown', escape);
  document.addEventListener('focusin', (event) => {
    if (!dialog.contains(event.target)) revealFocus(event.target.getBoundingClientRect());
  });
  document.addEventListener('click', (event) => {
    if (event.target.closest('[data-try-open]') && new URLSearchParams(location.search).get('try') === '1') hide();
  });
  for (const name of ['hashchange', 'popstate']) {
    window.addEventListener(name, () => {
      if (!automaticView(choice.read(), location)) hide();
    });
  }
  window.addEventListener('pageshow', (event) => { if (event.persisted) onArrival(); });
  window.addEventListener('scroll', () => scheduleLayout(false), {passive: true});
  window.addEventListener('resize', () => scheduleLayout());
  new MutationObserver(() => scheduleLayout()).observe(root, {attributes: true, attributeFilter: ['class']});

  const size = new ResizeObserver(() => scheduleLayout());
  size.observe(dialog);
  size.observe(document.querySelector('.demo-story'));
  frames.forEach((frame) => {
    let previousDoc;
    const changes = new MutationObserver(() => scheduleLayout());

    function watchFrame() {
      const doc = frame.contentDocument;
      if (doc === previousDoc) return;
      changes.disconnect();
      previousDoc = doc;
      if (doc?.documentElement) {
        watchInput(doc);
        doc.addEventListener('keydown', escape);
        doc.addEventListener('focusin', (event) => {
          const box = frameBox(frame.getBoundingClientRect(), event.target.getBoundingClientRect());
          if (box) revealFocus(box);
        });
        doc.addEventListener('scroll', () => scheduleLayout(false), {capture: true, passive: true});
        changes.observe(doc.documentElement, {
          subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'hidden', 'style'],
        });
      }
      scheduleLayout();
    }

    size.observe(frame);
    frame.addEventListener('load', watchFrame);
    watchFrame();
  });
  onArrival();
}());
