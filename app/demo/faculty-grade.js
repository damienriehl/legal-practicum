/* Preview changes to the build-time scores. Each visit starts with the sample. */
(function () {
  'use strict';

  function scoreChange(score, {competence, redoBelow, cap}) {
    if (cap !== undefined && score > cap) return null;
    return {competent: score >= competence, rewriteOpen: score < redoBelow};
  }

  if (typeof module === 'object' && module.exports) {
    module.exports = {scoreChange};
    return;
  }

  const query = new URLSearchParams(location.search);
  const rewrite = query.get('rewrite') === '1' || location.hash === '#demo-rewrite';
  const board = document.querySelector('[data-faculty-grading]');
  const view = document.getElementById(rewrite ? 'faculty-rewrite' : 'faculty-first-pass');
  document.getElementById(rewrite ? 'faculty-first-pass' : 'faculty-rewrite').hidden = true;
  if (query.get('watch') === '1') return;

  const rules = {
    competence: Number(board.dataset.competenceScore),
    redoBelow: Number(board.dataset.redoEligibleBelow),
    cap: rewrite ? Number(board.dataset.rewriteCap) : undefined,
  };
  const capNotice = board.querySelector('[data-grade-cap]');

  function showState(card, attribute, value) {
    const states = card.querySelectorAll('[' + attribute + ']');
    states.forEach((state) => { state.hidden = state.getAttribute(attribute) !== value; });
    return card.querySelector('[' + attribute + ']:not([hidden])').textContent;
  }

  view.querySelectorAll('select').forEach((control) => {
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

    control.disabled = false;
  });
})();
