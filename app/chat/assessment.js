(function () {
  'use strict';

  const query = new URLSearchParams(location.search);
  const root = document.documentElement;
  if (query.get('rewrite') === '1') root.classList.add('assessment-rewrite');

  if (root.classList.contains('demo-embed') && query.get('tour') === '1') {
    document.addEventListener('DOMContentLoaded', startFeedback, {once: true});
  }

  function startFeedback() {
    const tour = window.SonstengTry;
    // The recorded example carries no form; the live panel exists only once Try starts.
    const template = document.querySelector('template[data-try-template]');
    template.replaceWith(template.content);
    const panel = document.querySelector('[data-try-feedback]');
    const form = panel.querySelector('form');
    const input = form.querySelector('textarea');
    const submit = form.querySelector('button');
    const checking = panel.querySelector('[data-feedback-check]');
    const status = panel.querySelector('[data-feedback-status]');
    const result = panel.querySelector('[data-live-result]');
    const cards = panel.querySelector('[data-live-feedback]');
    const failureText = panel.querySelector('[data-feedback-failure]').textContent;
    const progressText = panel.querySelector('[data-feedback-progress]').textContent;
    const labels = JSON.parse(cards.dataset.headings);
    const meta = name => document.querySelector('meta[name="' + name + '"]').content;
    const api = meta('sonsteng-api');
    let session;
    let pendingMint;
    let capped = false;
    const requestIds = new Map();

    function announceCheck() {
      checking.textContent = tour.quickCheckText();
    }
    const check = window.SonstengSessionCheck({
      siteName: meta('turnstile-sitekey'),
      interactiveDeadline: true,
      notice: announceCheck,
      mount: () => panel.querySelector('[data-feedback-widget]'),
      tokenAvailable() {
        Promise.resolve(pendingMint).catch(() => {}).then(() => {
          if (!session && !capped && check.hasToken()) openSession();
        });
      },
    });

    async function request(path, options) {
      const response = await fetch(api + path, {
        cache: 'no-store', credentials: 'omit', ...options,
      });
      return {ok: response.ok, status: response.status, data: await response.json()};
    }

    async function requestSession(path) {
      const controller = new AbortController();
      let timer;
      const deadline = new Promise((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new Error());
        }, 15000);
      });
      try {
        return await Promise.race([request(path, {method: 'GET', signal: controller.signal}), deadline]);
      } finally {
        clearTimeout(timer);
      }
    }

    function mintSession() {
      if (session) return Promise.resolve(session);
      if (pendingMint) return pendingMint;

      announceCheck();
      status.textContent = '';
      pendingMint = (async () => {
        const token = await check.get();
        const params = new URLSearchParams({tour: '1', step: 'feedback'});
        if (token) params.set('cf_ts', token);
        const out = await requestSession('/v1/session?' + params);
        if (!out.ok || !out.data?.session_token) throw out;
        session = out.data;
        return session;
      })().finally(() => { pendingMint = null; checking.textContent = ''; });
      return pendingMint;
    }

    async function renewSession(expiredToken) {
      if (session?.session_token === expiredToken) session = null;
      return mintSession();
    }

    function showFailure(out) {
      const error = out?.data?.error;
      if (error?.code === 'cap_exceeded') {
        capped = true;
        input.disabled = true;
        submit.disabled = true;
        status.textContent = '';
        tour.renderLimit(panel, error.reset_at, () => {
          capped = false;
          input.disabled = false;
          submit.disabled = false;
          submit.focus();
        });
      } else if (error?.code === 'tour_feedback_pending') {
        status.textContent = tour.copyText('feedback_slow');
      } else if (error?.code === 'tour_feedback_unavailable' && out.data.receipt?.state === 'completed') {
        status.textContent = tour.copyText('feedback_read');
      } else if (out?.code === 'check_timeout') {
        status.textContent = tour.copyText('check_timeout');
      } else {
        status.textContent = error?.code === 'model_refusal' ? error.message : failureText;
      }
    }

    function openSession() {
      mintSession().catch(out => {
        // The submission handles the same in-flight mint when it is already waiting.
        if (!submit.disabled) showFailure(out);
      });
    }

    function renderAssessment(headings) {
      const rendered = headings.map(item => {
        const article = document.createElement('article');
        article.className = 'card';
        const heading = document.createElement('h3');
        heading.textContent = labels[item.heading_id];
        const score = document.createElement('p');
        score.className = 'assessment-score';
        score.textContent = item.score + ' / ' + cards.dataset.maximum;
        article.append(heading, score);
        const observation = item.observations[0];
        for (const text of [...observation.evidence_spans, observation.rationale]) {
          const paragraph = document.createElement('p');
          paragraph.textContent = text;
          article.append(paragraph);
        }
        return article;
      });
      cards.replaceChildren(...rendered);
      result.hidden = false;
      const headline = result.querySelector('h2');
      headline.focus({preventScroll: true});
      headline.scrollIntoView({block: 'nearest'});
    }

    form.addEventListener('submit', async event => {
      event.preventDefault();
      const text = input.value.trim();
      if (!text || submit.disabled) return;
      submit.disabled = true;
      try {
        const active = await mintSession();
        if (!requestIds.has(text)) requestIds.set(text, crypto.randomUUID());
        const requestId = requestIds.get(text);
        const send = async token => {
          status.textContent = progressText;
          const slow = setTimeout(() => { status.textContent = tour.copyText('feedback_slow'); }, 90000);
          try {
            return await request('/v1/memo-assessment', {
              method: 'POST', headers: {'content-type': 'application/json'},
              body: JSON.stringify({session_token: token, deliverable_text: text, request_id: requestId}),
            });
          } finally {
            clearTimeout(slow);
          }
        };
        const response = await tour.withTourRemint(send, active.session_token, renewSession);
        if (!response.ok) throw response;
        renderAssessment(response.data.assessment.headings);
        status.textContent = '';
      } catch (out) {
        showFailure(out);
        if (!capped) {
          submit.disabled = false;
          submit.focus();
        }
        return;
      }
      submit.disabled = false;
    });

    root.classList.add('assessment-live');
    announceCheck();
    const loader = document.createElement('script');
    loader.src = meta('sonsteng-turnstile-loader');
    loader.async = true;
    document.head.append(loader);
    check.init();
    openSession();
  }
}());
