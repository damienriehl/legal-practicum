(function () {
  'use strict';

  if (window.top !== window.self) return;
  const details = document.getElementById('tour-comments');
  const form = details?.querySelector('[data-reviewer-comments]');
  if (!form) return;

  const fields = form.querySelector('fieldset');
  const text = form.elements.text;
  const name = form.elements.name;
  const remaining = form.querySelector('[data-comment-remaining]');
  const countFormat = new Intl.NumberFormat(document.documentElement.lang || undefined);
  const status = form.querySelector('[role="status"]');
  const send = form.querySelector('button[type="submit"]');
  const retry = form.querySelector('[data-comment-retry]');
  const another = form.querySelector('[data-comment-another]');
  const container = form.querySelector('[data-comment-widget]');
  const messages = new Map(Array.from(details.querySelectorAll('[data-comment-message]'),
    (node) => [node.dataset.commentMessage, node.textContent]));
  const endpoint = form.dataset.commentApi + '/v1/reviewer-comments';
  const desktop = matchMedia('(width > 56rem)');

  let phase = 'idle';
  let token = '';
  let widget = null;
  let loader;
  let timer;
  let attempt = 0;
  let submission;

  function announce(message, focus) {
    status.textContent = messages.get(message) || '';
    if (focus) focus.focus();
  }

  function loadTurnstile() {
    if (typeof window.turnstile?.render === 'function') return Promise.resolve();
    loader ??= new Promise((resolve, reject) => {
      const script = document.createElement('script');
      const onload = 'onloadReviewerCommentTurnstile' + attempt;
      const timeout = setTimeout(() => failed(new Error('Turnstile load timed out')), 8000);
      function cleanup() {
        clearTimeout(timeout);
        delete window[onload];
        script.onerror = null;
      }
      function failed(error) {
        cleanup();
        script.remove();
        reject(error);
      }
      try {
        window[onload] = () => {
          try {
            if (typeof window.turnstile?.render !== 'function') throw new Error('Turnstile render unavailable');
            cleanup();
            resolve();
          } catch (error) {
            failed(error);
          }
        };
        script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=' + onload;
        script.async = true;
        script.onerror = () => failed(new Error('Turnstile script failed to load'));
        document.head.append(script);
      } catch (error) {
        failed(error);
      }
    }).catch((error) => {
      loader = null;
      throw error;
    });
    return loader;
  }

  function removeWidget() {
    clearTimeout(timer);
    attempt++;
    token = '';
    container.hidden = true;
    delete container.dataset.commentWidgetSize;
    if (widget !== null) {
      window.turnstile.remove(widget);
      widget = null;
    }
  }

  function failed(message, focus = retry) {
    removeWidget();
    phase = 'failed';
    send.disabled = true;
    retry.hidden = false;
    announce(message, focus);
  }

  function checkFailed() {
    const active = document.activeElement;
    const focus = details.open && (container.contains(active) || active === send) ? retry : null;
    failed(navigator.onLine ? 'turnstile_failed' : 'offline', focus);
  }

  async function checkHuman() {
    if (phase !== 'idle' && phase !== 'failed') return;
    phase = 'checking';
    const current = ++attempt;
    container.hidden = false;
    announce('checking', document.activeElement === retry ? container : null);
    retry.hidden = true;
    try {
      await loadTurnstile();
      // Use chat's default size where it fits inside the comment card.
      const size = container.clientWidth >= 300 ? 'normal' : 'compact';
      const onFailure = () => {
        if (attempt === current) checkFailed();
        return true;
      };
      function armTimer() {
        clearTimeout(timer);
        if (attempt === current && phase === 'checking') timer = setTimeout(onFailure, 8000);
      }
      armTimer();
      widget = window.turnstile.render(container, {
        sitekey: form.dataset.commentSitekey,
        action: 'reviewer_comment',
        appearance: 'interaction-only',
        theme: 'light',
        size,
        'response-field': false,
        retry: 'never',
        'refresh-expired': 'manual',
        'refresh-timeout': 'manual',
        'before-interactive-callback': () => {
          if (attempt !== current || phase !== 'checking') return;
          clearTimeout(timer);
          container.dataset.commentWidgetSize = size;
          announce('interactive');
        },
        'after-interactive-callback': armTimer,
        'error-callback': onFailure,
        'expired-callback': onFailure,
        'timeout-callback': onFailure,
        callback(value) {
          if (attempt !== current || phase !== 'checking') return;
          clearTimeout(timer);
          token = value;
          phase = 'ready';
          send.disabled = false;
          if (container.contains(document.activeElement)) send.focus();
          announce(null);
        },
      });
    } catch {
      checkFailed();
    }
  }

  function engage() {
    if (phase === 'idle') checkHuman();
  }

  function updateCount() {
    remaining.textContent = countFormat.format(text.maxLength - text.value.length);
  }

  details.dataset.commentReady = '';
  details.open = desktop.matches;
  desktop.addEventListener('change', (event) => { details.open = event.matches; });
  details.querySelector('summary').addEventListener('click', () => {
    if (!details.open) requestAnimationFrame(engage);
  });
  document.querySelector('[data-comment-link]')?.addEventListener('click', () => {
    details.open = true;
    details.querySelector('summary').focus();
    engage();
  });
  form.addEventListener('focusin', engage);
  text.addEventListener('input', updateCount);
  retry.addEventListener('click', checkHuman);
  another.addEventListener('click', () => {
    phase = 'idle';
    fields.hidden = false;
    send.hidden = false;
    another.hidden = true;
    text.focus();
  });

  const errors = {
    comment_too_long: text,
    name_too_long: name,
    rate_limited: status,
    attempt_limited: status,
    turnstile_failed: retry,
  };
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (phase !== 'ready') return;
    if (!text.value.trim()) return announce('required', text);
    if (text.value.length > text.maxLength) return announce('comment_too_long', text);
    if (name.value.length > name.maxLength) return announce('name_too_long', name);
    const draft = { text: text.value, name: name.value.trim() };
    if (submission?.text !== draft.text || submission.name !== draft.name) {
      submission = { ...draft, submissionId: crypto.randomUUID() };
    }
    const body = { step: form.dataset.reviewerComments, ...submission, token };
    phase = 'sending';
    announce('sending', status);
    send.disabled = true;
    removeWidget();
    fields.disabled = true;
    const controller = new AbortController();
    const deadline = setTimeout(() => controller.abort(), 20000);
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'omit',
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      if (!response.ok) {
        const code = (await response.json()).error?.code;
        fields.disabled = false;
        const focus = Object.hasOwn(errors, code) ? errors[code] : status;
        return failed(Object.hasOwn(errors, code) ? code : 'send_failed', focus);
      }
      fields.disabled = false;
      phase = 'sent';
      submission = null;
      form.reset();
      updateCount();
      fields.hidden = true;
      send.hidden = true;
      another.hidden = false;
      announce('sent', status);
    } catch {
      fields.disabled = false;
      if (controller.signal.aborted) {
        failed('send_timeout', document.activeElement === status ? retry : null);
      } else {
        failed('offline', status);
      }
    } finally {
      clearTimeout(deadline);
    }
  });

  for (const label of form.querySelectorAll('[data-comment-label]')) {
    label.textContent = details.querySelector(
      `[data-comment-label-copy="${label.dataset.commentLabel}"]`).textContent;
  }
  updateCount();
  details.querySelector('[data-comment-script-off]').hidden = true;
  fields.disabled = false;
  form.hidden = false;
}());
