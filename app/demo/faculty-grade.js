/* Preview changes to the build-time scores. Each visit starts with the sample. */
(function () {
  'use strict';

  function scoreChange(score, {competence, redoBelow, cap}) {
    if (cap !== undefined && score > cap) return null;
    return {competent: score >= competence, rewriteOpen: score < redoBelow};
  }

  function isRewriteView(query, hash) {
    return query.get('rewrite') === '1' || hash === '#demo-rewrite';
  }

  if (typeof module === 'object' && module.exports) {
    module.exports = {scoreChange, isRewriteView};
    return;
  }

  const query = new URLSearchParams(location.search);
  const watch = query.get('watch') === '1';
  const board = document.querySelector('[data-faculty-grading]');
  const firstPass = document.getElementById('faculty-first-pass');
  const rewriteView = document.getElementById('faculty-rewrite');
  const capNotice = board.querySelector('[data-grade-cap]');

  function showState(card, attribute, value) {
    const states = card.querySelectorAll('[' + attribute + ']');
    states.forEach((state) => { state.hidden = state.getAttribute(attribute) !== value; });
    return card.querySelector('[' + attribute + ']:not([hidden])').textContent;
  }

  function connectScore(control, rules) {
    const card = control.closest('article');
    const heading = card.querySelector('h3').textContent;
    const live = card.querySelector('[role="status"]');
    let previous = control.value;

    control.addEventListener('change', () => {
      const result = scoreChange(Number(control.value), rules);
      if (!result) {
        control.value = previous;
        live.textContent = heading + '. ' + capNotice.textContent;
        return;
      }
      previous = control.value;
      const competence = showState(card, 'data-grade-competence', result.competent ? 'competent' : 'developing');
      const eligibility = showState(card, 'data-grade-rewrite', result.rewriteOpen ? 'open' : 'closed');
      live.textContent = [heading, control.labels[0].textContent + ' ' + control.selectedOptions[0].text,
        competence, eligibility].join('. ');
    });
  }

  const firstPassControls = firstPass.querySelectorAll('select');
  const rewriteControls = rewriteView.querySelectorAll('select');
  if (!watch) {
    const rules = {
      competence: Number(board.dataset.competenceScore),
      redoBelow: Number(board.dataset.redoEligibleBelow),
    };
    const rewriteRules = {...rules, cap: Number(board.dataset.rewriteCap)};
    firstPassControls.forEach((control) => connectScore(control, rules));
    rewriteControls.forEach((control) => connectScore(control, rewriteRules));
  }

  function syncView() {
    const rewrite = isRewriteView(query, location.hash);
    firstPass.hidden = rewrite;
    rewriteView.hidden = !rewrite;
    firstPassControls.forEach((control) => { control.disabled = watch || rewrite; });
    rewriteControls.forEach((control) => { control.disabled = watch || !rewrite; });
  }

  window.addEventListener('hashchange', syncView);
  syncView();
  board.setAttribute('data-grading-ready', '');
})();
