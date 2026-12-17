/* The build renders the sample choices and every result. */
(function () {
  'use strict';

  if (new URLSearchParams(location.search).get('watch') === '1') return;

  function connectChoice(id, result) {
    const control = document.getElementById(id);
    const panels = document.querySelectorAll('[' + result + ']');

    function showSelection() {
      panels.forEach((panel) => {
        panel.hidden = panel.getAttribute(result) !== control.value;
      });
    }

    control.addEventListener('change', showSelection);
    showSelection();
  }

  const subject = document.getElementById('faculty-subject');
  if (subject) {
    const empty = document.querySelector('[data-faculty-no-matters]');
    const updateEmpty = () => {
      empty.hidden = !!document.querySelector('[data-faculty-subject-result]:not([hidden]) a');
    };
    connectChoice('faculty-subject', 'data-faculty-subject-result');
    subject.addEventListener('change', updateEmpty);
    updateEmpty();
    connectChoice('faculty-length', 'data-faculty-deliverables');
  }

  if (document.getElementById('faculty-attendance')) {
    connectChoice('faculty-attendance', 'data-faculty-attendance-result');
  }

  document.querySelectorAll('main select').forEach((control) => { control.disabled = false; });
})();
