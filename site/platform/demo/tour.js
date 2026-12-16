/* Keep the story and the screen in one scroll, and orient keyboard users on arrival. */
(function () {
  'use strict';

  const heading = document.getElementById('tour-heading');
  const endHeading = document.getElementById('tour-end-heading');

  function focusHeading() {
    const completion = location.hash === '#tour-end' && endHeading;
    (completion || heading).focus({preventScroll: true});
  }

  // A script-moved focus draws a ring for everyone. Show it once a key says who needs it.
  window.addEventListener('keydown', () => document.documentElement.classList.add('tour-keyboard'), true);
  window.addEventListener('pointerdown', () => document.documentElement.classList.remove('tour-keyboard'), true);

  focusHeading();
  window.addEventListener('hashchange', focusHeading);
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) focusHeading();
  });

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
