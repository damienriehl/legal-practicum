/* Shared tour state and live-frame feedback. */
(function () {
  'use strict';

  function modeFor(hostedStep, requested, status) {
    if (!hostedStep) return requested ? 'live' : 'offered';
    if (status?.hosted !== true || typeof status.limit_reached !== 'boolean') return 'hidden';
    if (status.limit_reached) return 'limit';
    return requested ? 'live' : 'offered';
  }

  function nextReset(now = new Date()) {
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1)).toISOString();
  }

  function formatResetTime(resetAt, locale, timeZone) {
    const parsed = resetAt ? new Date(resetAt) : null;
    const reset = parsed && Number.isFinite(parsed.getTime()) ? parsed : new Date(nextReset());
    return new Intl.DateTimeFormat(locale, {
      hour: 'numeric', minute: '2-digit', timeZoneName: 'short', timeZone,
    }).format(reset);
  }

  function limitText(template, resetAt) {
    return template.replace('{time}', formatResetTime(resetAt));
  }

  async function withTourRemint(send, token, remint) {
    const result = await send(token);
    if (result.status !== 401 || result.data?.error?.code !== 'tour_session_expired') return result;
    try {
      const replacement = await remint(token);
      if (replacement?.session_token) return send(replacement.session_token);
    } catch (failure) {
      return failure;
    }
    return result;
  }

  function tourCopy(selector) {
    return window.frameElement?.ownerDocument.querySelector(selector);
  }

  function copyText(name) {
    return tourCopy('[data-try-copy="' + name + '"]').textContent;
  }

  function quickCheckText() {
    return tourCopy('[data-try-quick-copy]').textContent;
  }

  function renderLimit(parent, resetAt, onAvailable) {
    if (parent.querySelector('[data-try-limit]')) return;
    const box = document.createElement('div');
    box.className = 'tour-live-limit';
    box.dataset.tryLimit = '';
    const notice = document.createElement('p');
    notice.className = 'stage-direction';
    notice.setAttribute('role', 'status');
    notice.tabIndex = -1;
    const actions = document.createElement('div');
    actions.className = 'demo-controls';
    for (const selector of ['[data-try-recorded]', '[data-try-back]']) {
      const source = tourCopy(selector);
      const link = document.createElement('a');
      link.className = 'btn btn--ghost';
      link.textContent = source.textContent;
      link.href = source.href;
      link.target = '_parent';
      if (source.hasAttribute('data-try-recorded')) link.dataset.tryRecorded = '';
      else link.dataset.tryBack = '';
      actions.append(link);
    }
    const refresh = document.createElement('button');
    refresh.className = 'btn btn--ghost';
    refresh.type = 'button';
    refresh.textContent = tourCopy('[data-try-refresh]').textContent;
    refresh.addEventListener('click', () => {
      const frame = window.frameElement;
      frame.dispatchEvent(new CustomEvent('tour-status-refresh', {detail: {
        button: refresh,
        onAvailable() { box.remove(); onAvailable(); },
      }}));
    });
    actions.append(refresh);
    box.append(notice, actions);
    parent.append(box);
    notice.textContent = limitText(tourCopy('[data-try-limit-copy]').textContent, resetAt);
    notice.focus({preventScroll: true});
  }

  const api = {modeFor, nextReset, formatResetTime, withTourRemint, limitText, copyText, quickCheckText, renderLimit};
  if (typeof module !== 'undefined') module.exports = api;
  else window.SonstengTry = api;
}());
