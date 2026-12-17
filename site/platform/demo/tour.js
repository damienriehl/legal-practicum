/* Keep the story and the screen in one scroll, and orient keyboard users on arrival. */
(function () {
  'use strict';

  const heading = document.getElementById('tour-heading');
  const endHeading = document.getElementById('tour-end-heading');

  function focusHeading() {
    if (location.hash === '#tour-comments') return;
    const completion = location.hash === '#tour-end' && endHeading;
    (completion || heading).focus({preventScroll: true});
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

  document.querySelectorAll('.demo-screen').forEach((frame) => {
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
      view.addEventListener('focus', () => {
        frame.classList.toggle('is-focused', keyboard && doc.activeElement === doc.body);
      });
      view.addEventListener('blur', () => frame.classList.remove('is-focused'));
      doc.addEventListener('focusin', () => frame.classList.remove('is-focused'));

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
}());
