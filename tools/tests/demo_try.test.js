'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {modeFor, nextReset, formatResetTime, withTourRemint} = require('../../app/demo/try.js');

test('Try stays hidden until hosted status and respects exhaustion and the current address', () => {
  assert.equal(modeFor(false, true, null), 'live');
  assert.equal(modeFor(true, true, null), 'hidden');
  assert.equal(modeFor(true, true, {hosted: false, limit_reached: false}), 'hidden');
  assert.equal(modeFor(true, false, {hosted: true, limit_reached: false}), 'offered');
  assert.equal(modeFor(true, true, {hosted: true, limit_reached: false}), 'live');
  assert.equal(modeFor(true, true, {hosted: true, limit_reached: true}), 'limit');
  assert.equal(modeFor(true, false, {hosted: true, limit_reached: true}), 'limit');
});

test('reset at midnight UTC uses the visitor’s local clock and zone', () => {
  const reset = nextReset(new Date('2026-12-17T22:00:00Z'));
  assert.equal(reset, '2026-12-18T00:00:00.000Z');
  assert.match(formatResetTime(reset, 'en-US', 'America/Chicago'), /^6:00\sPM\sCST$/);
  assert.match(formatResetTime('2026-07-10T00:00:00Z', 'en-US', 'America/Chicago'), /^7:00\sPM\sCDT$/);
  assert.match(formatResetTime(reset, 'en-US', 'UTC'), /^12:00\sAM\sUTC$/);
});

const fault = (code, status) => ({ok: false, status, data: {error: {code}}});

test('a 401 tour expiry remints once and retries the same pending operation', async () => {
  const expired = fault('tour_session_expired', 401);
  const tokens = [];
  let mints = 0;
  const out = await withTourRemint(async token => { tokens.push(token); return expired; }, 'original',
    async () => { mints++; return {session_token: 'replacement'}; });
  assert.equal(out, expired);
  assert.equal(mints, 1);
  assert.deepEqual(tokens, ['original', 'replacement']);
});

test('a failed remint surfaces the new failure and a refusal never remints', async () => {
  const limit = fault('cap_exceeded', 429);
  const refusal = fault('model_refusal', 422);
  assert.equal(await withTourRemint(async () => fault('tour_session_expired', 401), 'original',
    async () => { throw limit; }), limit);
  assert.equal(await withTourRemint(async () => refusal, 'original',
    () => assert.fail('refusal reminted')), refusal);
});

const fs = require('node:fs');
const vm = require('node:vm');
const tourScript = fs.readFileSync(require.resolve('../../app/demo/tour.js'), 'utf8');

function navigation(search = '', hosted = false) {
  const url = new URL('https://site.example.test/platform/demo/student/case-file/index.html' + search);
  const handlers = {};
  const controls = new Map(['open', 'back', 'recorded', 'refresh', 'status', 'limit-copy'].map(id => ['[data-try-' + id + ']', {
    href: id === 'open' ? '?try=1' : 'index.html',
    addEventListener(_, fn) { handlers[id] = fn; },
    focus() {},
  }]));
  const location = {href: url.href, search, hash: '', origin: url.origin};
  const stack = ['/previous', url.href];
  let position = 1;
  const setURL = href => Object.assign(location, {href, search: new URL(href, url).search});
  const history = {
    state: null,
    replaceState(state, _, href) { this.state = state; stack[position] = new URL(href, url).href; setURL(stack[position]); },
    pushState(state, _, href) { this.state = state; stack[++position] = new URL(href, url).href; setURL(stack[position]); },
    back() { position--; this.state = null; setURL(stack[position]); handlers.popstate(); },
  };
  const calls = [];
  let now = 0, limited = true;
  const document = {
    getElementById: () => ({focus() {}}),
    querySelectorAll: () => [],
    querySelector: selector => selector === '[data-try-controls]'
      ? {dataset: hosted ? {tryApi: 'https://api.example.test', tryStep: 'feedback'} : {},
        querySelector: name => controls.get(name)}
      : {},
    addEventListener() {},
  };
  const window = {scrollTo() {}, addEventListener(name, fn) { handlers[name] = fn; },
    SonstengTry: require('../../app/demo/try.js')};
  controls.get('[data-try-limit-copy]').textContent = 'Limited until {time}';
  vm.runInNewContext(tourScript, {document, window, history, location, URL, URLSearchParams, AbortController,
    setTimeout() {}, clearTimeout() {}, performance: {now: () => now},
    async fetch(address) {
      calls.push(address);
      return {ok: true, async json() { return {hosted: true, limit_reached: limited}; }};
    },
  });
  const click = id => handlers[id]({button: 0, preventDefault() {}});
  return {click, history, location, url, calls, controls,
    advance(ms) { now += ms; }, openCapacity() { limited = false; }};
}

test('Back to the tour traverses a Try entry and replaces a direct Try URL', () => {
  const opened = navigation();
  opened.click('open');
  assert.equal(opened.location.search, '?try=1');
  opened.click('back');
  assert.equal(opened.location.search, '');
  opened.history.back();
  assert.equal(opened.location.href, '/previous');

  const direct = navigation('?try=1');
  direct.click('back');
  assert.equal(direct.location.search, '');
  direct.history.back();
  assert.equal(direct.location.href, '/previous');
});

test('the case-file routes only its marked client action to the live interview', () => {
  const start = tourScript.indexOf('  function ordinaryClick(');
  const end = tourScript.indexOf('  const controls =', start);
  function route({parent = 'case-file', query, marked}) {
    const location = new URL('https://site.example.test/platform/demo/student/' + parent + '/index.html?try=1');
    const results = [];
    location.assign = url => results.push(new URL(url).pathname + new URL(url).search);
    const link = {href: location.origin + '/platform/chat/index.html?' + query,
      hasAttribute: name => name === 'data-try-client' && marked};
    const event = {button: 0, target: {closest: () => link}, preventDefault() { results.push('intercepted'); }};
    const view = {location: {replace(href) { results.push(new URL(href).pathname + new URL(href).search); }}};
    const context = {location, URL};
    vm.runInNewContext(tourScript.slice(start, end), context);
    context.followSampleLink(event, view);
    return results;
  }
  assert.deepEqual(route({query: 'matter=m05&persona=m05.per.halvard', marked: true}),
    ['intercepted', '/platform/demo/student/interview/index.html?try=1']);
  assert.deepEqual(route({query: 'matter=m05&persona=m05.per.halvard&sample=1'}),
    ['intercepted', '/platform/demo/student/interview/index.html']);
  assert.deepEqual(route({parent: 'pick-matter', query: 'matter=m05&persona=m05.per.halvard&sample=1'}),
    ['intercepted', '/platform/demo/student/interview/index.html']);
  assert.deepEqual(route({query: 'matter=m05&persona=m05.per.broshears'}), []);
  assert.deepEqual(route({query: 'matter=m15&persona=m15.per.client'}), []);
  assert.deepEqual(route({parent: 'pick-matter', query: 'matter=m05&persona=m05.per.halvard', marked: true}), []);
});

test('browser tour fixture rejects wrong methods, origins, missing and reused verification tokens', async () => {
  const browserScript = fs.readFileSync(require.resolve('../verify_demo_tour.js'), 'utf8');
  const start = browserScript.indexOf('function serveTry(');
  const end = browserScript.indexOf('async function tryStatus(', start);
  const context = {require};
  vm.runInNewContext(browserScript.slice(start, end), context);
  const base = 'https://site.example.test';
  const stub = {status: 'available', statusCalls: 0, mints: [], issued: new Set(['fixture-issued']), sessions: new Set()};
  const request = (path, method, origin) => context.serveTry({
    method: () => method, headers: () => origin ? {origin} : {}, respond: response => response,
  }, new URL(path, base), base, stub);
  assert.equal((await request('/v1/demo-status', 'POST', base)).status, 404);
  assert.equal((await request('/v1/demo-status', 'GET', 'https://other.example.test')).status, 403);
  assert.equal((await request('/v1/demo-status', 'GET', null)).status, 403);
  assert.equal((await request('/v1/demo-status', 'GET', base)).status, 200);
  assert.equal(stub.statusCalls, 1);
  assert.equal((await request('/v1/session?tour=1', 'GET', base)).status, 403);
  assert.equal((await request('/v1/session?tour=1&cf_ts=unknown', 'GET', base)).status, 403);
  const mint = '/v1/session?tour=1&cf_ts=fixture-issued';
  assert.equal((await request(mint, 'POST', base)).status, 404);
  assert.equal((await request(mint, 'GET', 'https://other.example.test')).status, 403);
  assert.equal((await request(mint, 'GET', base)).status, 200);
  assert.equal((await request(mint, 'GET', base)).status, 403);
  assert.equal(stub.mints.length, 1);
});

test('a limited step checks its own status at most once per 30 seconds on demand', async () => {
  const r = navigation('', true);
  const flush = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };
  await flush();
  assert.deepEqual(r.calls, ['https://api.example.test/v1/demo-status?step=feedback']);
  assert.equal(r.controls.get('[data-try-refresh]').hidden, false);
  assert.equal(r.controls.get('[data-try-open]').hidden, true);
  r.click('refresh'); await flush();
  r.advance(29999);
  r.click('refresh'); await flush();
  assert.equal(r.calls.length, 2);
  r.advance(1);
  r.openCapacity();
  r.click('refresh'); await flush();
  assert.equal(r.calls.length, 3);
  assert.equal(r.controls.get('[data-try-refresh]').hidden, true);
  assert.equal(r.controls.get('[data-try-open]').hidden, false);
});
