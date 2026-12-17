'use strict';

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const { runInNewContext } = require('node:vm');
const { commentTurnstileStub } = require('../verify_demo_tour.js');

const root = join(__dirname, '../..');
const read = path => readFileSync(join(root, path), 'utf8');
const source = read('app/demo/reviewer-comments.js');

function formFixture({ loadTurnstile = false, width = 320, appendError } = {}) {
  const document = { documentElement: { lang: 'de' }, activeElement: null, querySelector: () => null };
  function control(props = {}) {
    const listeners = {};
    return {
      ...props, dataset: props.dataset || {},
      addEventListener(type, callback) { listeners[type] = callback; },
      emit(type) { return listeners[type]({ preventDefault() {} }); },
      focus() { if (!this.hidden) document.activeElement = this; },
    };
  }

  const text = control({ value: 'Keep this draft', maxLength: 1000 });
  const name = control({ value: '', maxLength: 80 });
  const fields = control();
  const remaining = control();
  const status = control();
  const send = control({ disabled: true });
  const retry = control({ hidden: true });
  const challenge = control({ style: {}, remove() {} });
  const container = control({
    hidden: true,
    style: {},
    contains: node => node === container || node === challenge,
    append() {},
  });
  Object.defineProperty(container, 'clientWidth', { get: () => container.hidden ? 0 : width });
  const controls = new Map([
    ['fieldset', fields], ['[data-comment-remaining]', remaining], ['[role="status"]', status],
    ['button[type="submit"]', send], ['[data-comment-retry]', retry],
    ['[data-comment-another]', control()], ['[data-comment-widget]', container],
  ]);
  const form = control({
    elements: { text, name },
    querySelector: selector => controls.get(selector),
    querySelectorAll: () => [],
    contains: node => [...controls.values(), text, name, challenge].includes(node),
    dataset: { reviewerComments: 'oral-exercise', commentApi: 'https://example.test' },
    reset() { text.value = name.value = ''; },
  });
  const summary = control();
  const messages = JSON.parse(read('data/copy/demo.json')).comments;
  const details = control({
    querySelector: selector => ({
      '[data-reviewer-comments]': form,
      '[data-comment-script-off]': control(),
      summary,
    })[selector],
    querySelectorAll: () => Object.entries(messages).map(([id, value]) =>
      ({ dataset: { commentMessage: id }, textContent: value })),
    contains: node => node === summary || form.contains(node),
  });
  document.getElementById = () => details;
  let widget;
  const window = {
    async issueCommentVerification() { return 'fixture-pass'; },
    turnstile: {
      render(_, options) { widget = options; return 'widget'; },
      remove() { if (container.contains(document.activeElement)) document.activeElement = null; },
    },
  };
  window.top = window.self = window;
  if (loadTurnstile) delete window.turnstile;
  let script = null;
  document.createElement = tag => tag === 'script' ? control({
    async: true,
    remove() { script = null; },
  }) : challenge;
  document.head = {
    append(node) {
      if (appendError) {
        const error = appendError;
        appendError = null;
        throw error;
      }
      script = node;
    },
  };

  const timers = new Map();
  const posts = [];
  let timerId = 0;
  const globals = {
    window, document, matchMedia: () => control({ matches: true }),
    navigator: { onLine: true }, crypto: { randomUUID }, AbortController,
    setTimeout(callback, ms) { timers.set(++timerId, { callback, ms }); return timerId; },
    clearTimeout(id) { timers.delete(id); },
    fetch(_, { body, signal }) {
      return new Promise((resolve, reject) => {
        posts.push({ body: JSON.parse(body), signal, resolve });
        signal?.addEventListener('abort', () => reject(signal.reason), { once: true });
      });
    },
  };
  runInNewContext(source, globals);
  return {
    window, document, form, text, fields, remaining, status, send, retry, container, challenge, posts,
    get widget() { return widget; },
    get script() { return script; },
    async loadScript() {
      assert.ok(script, 'Turnstile script was injected');
      const current = script;
      document.currentScript = current;
      try {
        runInNewContext('(' + commentTurnstileStub.toString() + ')();', { ...globals, URL });
      } finally {
        document.currentScript = null;
      }
      current.onload?.();
      await new Promise(resolve => setImmediate(resolve));
    },
    finishCheck() { return window.finishCommentCheck(); },
    tick(ms) {
      const entry = [...timers].find(([, timer]) => timer.ms === ms);
      assert.ok(entry, 'timer scheduled for ' + ms + ' ms');
      timers.delete(entry[0]);
      entry[1].callback();
    },
  };
}

test('the first check renders after the explicit callback from an async Turnstile script', async () => {
  const f = formFixture({ loadTurnstile: true });
  f.form.emit('focusin');
  await f.loadScript();
  f.tick(0);
  assert.equal(f.status.textContent, 'Complete the check above to send.');
  assert.equal(f.challenge.dataset.theme, 'light');
  assert.equal(f.challenge.dataset.size, 'normal');
  assert.equal(f.send.disabled, true);
  await f.finishCheck();
  assert.equal(f.send.disabled, false);
});

test('an unsuccessful Turnstile load releases the form for retry', async (t) => {
  for (const [name, fail, options] of [
    ['script error', (f) => f.script.onerror()],
    ['missing API in the callback', (f) => {
      const onload = new URL(f.script.src).searchParams.get('onload');
      f.window[onload]();
    }],
    ['script timeout', (f) => f.tick(8000)],
    ['script insertion throws', () => {}, { appendError: new Error('Cannot append script') }],
  ]) {
    await t.test(name, async () => {
      const f = formFixture({ loadTurnstile: true, ...options });
      f.form.emit('focusin');
      fail(f);
      await new Promise(resolve => setImmediate(resolve));
      assert.equal(f.status.textContent, 'The human check failed. Try again.');
      assert.equal(f.send.disabled, true);
      assert.equal(f.retry.hidden, false);
      assert.equal(f.script, null);
      assert.equal(Object.keys(f.window).some(key => key.startsWith('onloadReviewerCommentTurnstile')), false);
      f.retry.emit('click');
      assert.equal(f.retry.hidden, true);
      await f.loadScript();
      f.tick(0);
      assert.equal(f.status.textContent, 'Complete the check above to send.');
      assert.equal(f.retry.hidden, true);
    });
  }
});

test('a stalled send retains the draft and retries with the same submission identifier', async () => {
  const f = formFixture();
  await f.form.emit('focusin');
  f.widget.callback('first-token');
  const stalled = f.form.emit('submit');
  assert.equal(f.status.textContent, 'Sending…');
  assert.equal(f.fields.disabled, true);
  f.tick(20000);
  await stalled;
  assert.equal(f.posts[0].signal.aborted, true);
  assert.equal(f.status.textContent, 'This is taking too long. Your comment is still here. Try again.');
  assert.equal(f.text.value, 'Keep this draft');
  assert.equal(f.fields.disabled, false);
  assert.equal(f.retry.hidden, false);
  await f.retry.emit('click');
  f.widget.callback('second-token');
  const retry = f.form.emit('submit');
  assert.match(f.posts[0].body.submissionId, /^[\da-f-]{36}$/);
  assert.equal(f.posts[1].body.submissionId, f.posts[0].body.submissionId);
  assert.equal(f.posts[1].body.token, 'second-token');
  f.posts[1].resolve({ ok: true });
  await retry;
  assert.equal(f.text.value, '');
  assert.equal(f.remaining.textContent, '1.000');
  assert.equal(f.status.textContent, 'Thank you. Your comment was sent.');
});

test('an expired check preserves draft focus and Retry leads to the interactive check', async () => {
  const f = formFixture({ width: 280 });
  f.text.focus();
  await f.form.emit('focusin');
  f.widget.callback('token');
  f.widget['expired-callback']();
  assert.equal(f.document.activeElement, f.text);
  assert.equal(f.container.hidden, true);
  assert.equal(f.retry.hidden, false);
  f.retry.focus();
  await f.retry.emit('click');
  assert.equal(f.retry.hidden, true);
  assert.equal(f.widget.action, 'reviewer_comment');
  assert.equal(f.container.hidden, false);
  assert.equal(f.widget.theme, 'light');
  assert.equal(f.widget.size, 'compact');
  f.widget['before-interactive-callback']();
  assert.equal(f.container.dataset.commentWidgetSize, 'compact');
  assert.equal(f.status.textContent, 'Complete the check above to send.');
  assert.equal(f.document.activeElement, f.container);
  f.challenge.focus();
  f.widget['error-callback']();
  assert.equal(f.document.activeElement, f.retry);
  assert.equal(f.container.hidden, true);
  assert.equal(f.retry.hidden, false);
  assert.equal(f.container.dataset.commentWidgetSize, undefined);
});

test('the reviewer comments link uses its own light, focus-visible banner style', () => {
  const js = read('app/editor/editor.js');
  const css = read('app/editor/editor.css');
  assert.match(js, /el\('a', 'editor-banner__comments', 'Reviewer comments'\)/);
  for (const [selector, declaration] of [
    ['\\.editor-banner__comments', /color:\s*var\(--paper[^;]*;[^}]*min-height:\s*44px/],
    ['\\.editor-banner__comments:focus-visible', /outline:\s*2px solid var\(--paper/],
  ]) {
    const rule = new RegExp(selector + '(?:,|\\s*\\{)[^{]*\\{([^}]+)\\}').exec(css);
    assert.match(rule?.[1] || '', declaration);
  }
});
