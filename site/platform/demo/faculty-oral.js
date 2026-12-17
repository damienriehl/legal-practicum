/* The completed sample is rendered before this script runs. */
(function () {
  'use strict';

  function oralTotal(scores) {
    if (scores.includes('')) return null;
    return scores.reduce((total, score) => total + Number(score), 0);
  }

  if (typeof module === 'object' && module.exports) {
    module.exports = {oralTotal};
    return;
  }

  if (new URLSearchParams(location.search).get('watch') === '1') return;

  const form = document.querySelector('[data-faculty-oral]');
  const scores = [...form.querySelectorAll('[data-oral-score]')];
  const complete = form.querySelector('[data-oral-complete]');
  const incomplete = form.querySelector('[data-oral-incomplete]');

  function updateTotal() {
    const total = oralTotal(scores.map((control) => control.value));
    if (total !== null) {
      complete.textContent = form.dataset.totalTemplate.replaceAll('{points}', String(total))
        .replaceAll('{maximum}', form.dataset.totalMaximum);
    }
    complete.hidden = total === null;
    incomplete.hidden = total !== null;
  }

  scores.forEach((control) => control.addEventListener('change', updateTotal));
  form.querySelectorAll('select, textarea').forEach((control) => { control.disabled = false; });
})();
