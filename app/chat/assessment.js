/* Both sample views are rendered during the site build. */
(function () {
  'use strict';

  if (new URLSearchParams(location.search).get('rewrite') === '1') {
    document.documentElement.classList.add('assessment-rewrite');
  }
})();
