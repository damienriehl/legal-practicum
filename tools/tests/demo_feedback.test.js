'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync(require.resolve('../../app/chat/assessment.js'), 'utf8');

function feedback(send) {
  const timers = new Map();
  const requests = [];
  const node = extra => ({append() {}, addEventListener() {}, ...extra});
  const headline = node({
    focus(options) { this.focused = true; if (!options?.preventScroll) this.scrolled = true; },
    scrollIntoView() { this.scrolled = true; },
  });
  const status = node();
  const input = node({value: 'My memo'});
  const submit = node({disabled: false, focus() { this.focused = true; }});
  const form = node({
    querySelector: name => name === 'button' ? submit : input,
    addEventListener(_, fn) { this.submit = () => fn({preventDefault() {}}); },
  });
  const result = node({hidden: true, querySelector: () => headline});
  const entries = {
    '[data-feedback-check]': node(), '[data-feedback-status]': status, '[data-live-result]': result,
    '[data-live-feedback]': node({dataset: {headings: '{}'}, replaceChildren() {}}),
    '[data-feedback-failure]': node({textContent: 'Your memo couldn’t be read.'}),
    '[data-feedback-progress]': node({textContent: 'Reading your memo.'}), form,
  };
  const context = {
    window: {
      SonstengTry: {quickCheckText: () => 'Quick check', copyText: name => ({
        feedback_slow: 'This is taking longer than usual. Still working.',
        feedback_read: 'That memo was already read. Change it to get new feedback.',
      })[name], withTourRemint: require('../../app/demo/try.js').withTourRemint},
      SonstengSessionCheck: () => ({init() {}, get: async () => 'verification'}),
    },
    location: {search: '?tour=1'}, URLSearchParams, AbortController, AbortSignal, crypto: require("node:crypto").webcrypto,
    document: {
      documentElement: {classList: {contains: () => true, add() {}}},
      addEventListener(_, fn) { fn(); },
      querySelector(selector) {
        if (selector.startsWith('meta')) return {content: 'https://fixture.example.test'};
        if (selector.startsWith('template')) return node({replaceWith() {}});
        return {querySelector: name => entries[name]};
      },
      createElement: () => node(), head: {append() {}},
    },
    setTimeout(fn, ms) { const handle = {}; timers.set(handle, {fn, ms}); return handle; },
    clearTimeout(handle) { timers.delete(handle); },
    async fetch(url, options) {
      if (url.includes('/v1/session')) return {ok: true, json: async () => ({session_token: 'feedback-session'})};
      requests.push(options);
      return send();
    },
  };
  vm.runInNewContext(source, context);
  return {submit, input, form, status, headline, requests, result, timers};
}
const flush = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
const success = () => ({ok: true, json: async () => ({assessment: {headings: []}})});

test('feedback stays locked and renders the original result after the slow notice during parsing', async () => {
  let parse;
  const r = feedback(() => ({ok: true, json: () => new Promise(resolve => { parse = resolve; })}));
  const waiting = r.form.submit(); await flush();
  assert.equal(r.status.textContent, 'Reading your memo.');
  assert.equal(typeof parse, 'function');
  const timers = [...r.timers.values()];
  assert.deepEqual(timers.map(timer => timer.ms), [90000]);
  timers[0].fn();
  await flush();
  assert.equal(r.status.textContent, 'This is taking longer than usual. Still working.');
  assert.equal(r.submit.disabled, true);
  assert.equal(r.input.value, 'My memo');
  await r.form.submit();
  assert.equal(r.requests.length, 1);
  parse({assessment: {headings: []}});
  await waiting;
  assert.equal(r.status.textContent, '');
  assert.equal(r.result.hidden, false);
  assert.equal(r.timers.size, 0);
});

test('feedback retries use a stable ID for the same memo and recognize a text-free outcome', async () => {
  let posts = 0;
  const r = feedback(() => {
    if (++posts === 1) throw new Error('Response lost');
    if (posts === 2) return {ok: false, status: 409, json: async () => ({
      error: {code: 'tour_feedback_unavailable'}, receipt: {state: 'completed'},
    })};
    return success();
  });
  await r.form.submit();
  await r.form.submit();
  assert.equal(r.status.textContent, 'That memo was already read. Change it to get new feedback.');
  r.input.value = 'Edited memo';
  await r.form.submit();
  r.input.value = 'My memo';
  await r.form.submit();
  const ids = r.requests.map(request => JSON.parse(request.body).request_id);
  assert.ok(ids[0]);
  assert.equal(ids[0], ids[1]);
  assert.notEqual(ids[0], ids[2]);
  assert.equal(ids[0], ids[3]);
});

test('feedback restores submit focus after failure and scrolls the focused result into view', async () => {
  let posts = 0;
  const r = feedback(() => ++posts === 1 ? {ok: false, json: async () => ({})} : success());
  await r.form.submit();
  assert.equal(r.submit.focused, true);
  await r.form.submit();
  assert.equal(r.headline.focused, true);
  assert.equal(r.headline.scrolled, true);
});
