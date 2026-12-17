'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require('node:path').join(__dirname, '../../app/chat/chat.js'), 'utf8');

function room(options = {}) {
  const timers = new Map(), requests = [], notices = [], elements = new Map();
  let callbacks, nextTimer = 0, sends = 0;
  const context = {
    cfg: {sample: false, bypass: '', ...options}, session: null, refs: {input: {value: 'draft'}, form: {appendChild(el) { elements.set(el.id, el); }}},
    state: 'IDLE', S: {IDLE: 'IDLE'}, Promise, AbortController, encodeURIComponent, URLSearchParams,
    location: {search: '?view=chat&scenario=turnstile_late'},
    meta: () => 'mock-sitekey', maxTurns: 20,
    setTimeout(fn, delay) { const id = ++nextTimer; timers.set(id, {fn, delay}); return id; },
    clearTimeout(id) { timers.delete(id); },
    document: {
      getElementById: id => elements.get(id),
      createElement: () => ({style: {}, attrs: {}, appendChild() {}, setAttribute(k, v) { this.attrs[k] = v; }}),
      head: {appendChild() {}},
      body: {appendChild(el) { elements.set(el.id, el); }}
    },
    window: {SonstengTry: {quickCheckText: () => 'Quick check', copyText: () => 'The check timed out. Try again.'}, turnstile: {render(el, opts) { callbacks = opts; if (options.interactiveAtRender) opts['before-interactive-callback'](); return 'widget'; }, reset() { callbacks['before-interactive-callback'](); }}},
    connectionNotice(text) { notices.splice(0, notices.length, text); },
    api(path, opts) {
      requests.push(path);
      if (options.browserMock) return context.window.__SONSTENG_MOCK__({path, method: 'GET'});
      return Promise.resolve(options.response ? options.response(path, requests.length, opts) : {
        ok: path.includes('cf_ts=') || path.includes('bypass='),
        data: path.includes('cf_ts=') || path.includes('bypass=') ? {session_token: 'session'} : {error: {code: 'turnstile_failed'}}
      });
    },
    saveSession() {}, updateCounter() {}, committed: () => [],
    send() { sends++; context.state = 'SENDING'; }
  };
  vm.createContext(context);
  if (options.browserMock) {
    elements.set('hlog', {textContent: ''});
    const html = fs.readFileSync(require('node:path').join(__dirname, '../../app/chat/test.html'), 'utf8');
    const start = html.indexOf('/* ===== in-page mock:');
    vm.runInContext(html.slice(start, html.indexOf('/* ===== load the right app', start)), context);
  }
  vm.runInContext(fs.readFileSync(require.resolve('../../app/chat/session-check.js'), 'utf8'), context);
  vm.runInContext(source.slice(source.indexOf('  var turnstile = window.SonstengSessionCheck'), source.indexOf('  /* ============================================================================\n     Scripted-sample')), context);
  vm.runInContext(source.slice(source.indexOf('  function submit()'), source.indexOf('  function send(text)')), context);
  context.turnstile.init();
  return {context, requests, notices, elements, callbacks: () => options.browserMock ? context.window.__TURNSTILE__ : callbacks, sends: () => sends,
    tick(delay = 8000) {
      for (const [id, timer] of [...timers]) {
        if (timer.delay <= delay) { timers.delete(id); timer.fn(); }
      }
    }, timerCount: () => timers.size};
}
const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };

test('session transport forwards the abort signal to fetch', async () => {
  const controller = new AbortController();
  const context = {window: {}, apiBase: () => 'https://interview.example',
    fetch(url, opts) {
      assert.equal(url, 'https://interview.example/v1/session');
      assert.equal(opts.signal, controller.signal);
      return new Promise((resolve, reject) => {
        opts.signal.addEventListener('abort', () => reject(new Error('aborted')), {once: true});
      });
    }};
  vm.createContext(context);
  vm.runInContext(source.slice(source.indexOf('  function api(path, opts)'), source.indexOf('  /* ---------- POST /v1/chat')), context);
  const request = context.api('/v1/session', {method: 'GET', signal: controller.signal});
  controller.abort();
  await assert.rejects(request, /aborted/);
});

test('managed interactive check suspends timeout; queued double SEND mints and sends once', async () => {
  const r = room();
  r.context.mintSession();
  r.callbacks()['before-interactive-callback']();
  r.context.submit(); r.context.submit();
  r.tick(); await flush();
  assert.equal(r.requests.length, 0);
  assert.deepEqual(r.notices, ['Complete the verification check (bottom right) to connect.']);
  assert.equal(r.elements.get('cf-turnstile').attrs['aria-hidden'], undefined);
  assert.equal(r.elements.get('cf-turnstile').attrs['aria-label'], 'Connection verification');
  r.callbacks()['after-interactive-callback']?.();
  r.callbacks().callback('mock-token'); await flush();
  assert.equal(r.requests.length, 1);
  assert.equal(r.sends(), 1);
});

test('late token automatically reconnects after tokenless timeout failure', async () => {
  const r = room();
  r.context.mintSession(); r.tick(); await flush();
  assert.equal(r.context.session, null);
  r.callbacks().callback('mock-token'); await flush();
  assert.equal(r.requests.length, 2);
  assert.ok(r.context.session);
});

test('browser late-token fixture fails tokenless first, then mints once and enables SEND', async () => {
  const r = room({browserMock: true});
  r.context.mintSession();
  r.tick(); await flush();
  r.tick(); await flush();
  assert.equal(r.requests.length, 1, 'expected one tokenless mint before verification');
  assert.equal(r.requests[0], '/v1/session');
  assert.equal(r.context.session, null);
  assert.match(r.notices[0], /^Verification could not be completed\./);
  assert.equal(typeof r.context.window.completeMockVerification, 'function');
  const verification = r.context.window.completeMockVerification();
  await flush();
  r.tick(); await flush();
  assert.equal(r.requests.length, 2);
  assert.equal(new URLSearchParams(r.requests[1].split('?')[1]).get('cf_ts'), verification);
  assert.ok(r.context.session);
  r.context.submit(); await flush();
  assert.equal(r.sends(), 1);
  assert.equal(r.requests.length, 2, 'SEND must reuse the successful session');
});

test('late token arriving during tokenless request is used after failure', async () => {
  let answer;
  const r = room({response: (path, n) => n === 1 ? new Promise(resolve => { answer = resolve; }) : {ok: true, data: {session_token: 'session'}}});
  r.context.mintSession(); r.tick(); await flush();
  r.context.submit(); r.context.submit();
  r.callbacks().callback('mock-token');
  answer({ok: false, data: {error: {code: 'turnstile_failed'}}}); await flush();
  assert.equal(r.requests.length, 2);
  assert.ok(r.requests[1].includes('cf_ts=mock-token'));
  assert.ok(r.context.session);
  assert.equal(r.sends(), 1);
});

test('late-token recovery respects the unchanged-draft and IDLE guards', async () => {
  for (const changed of ['draft', 'state']) {
    let answer;
    const r = room({response: (path, n) => n === 1 ? new Promise(resolve => { answer = resolve; }) : {ok: true, data: {session_token: 'session'}}});
    r.context.mintSession(); r.tick(); await flush();
    r.context.submit();
    if (changed === 'draft') r.context.refs.input.value = 'new draft';
    else r.context.state = 'SENDING';
    r.callbacks().callback('mock-token');
    answer({ok: false}); await flush();
    assert.equal(r.requests.length, 2);
    assert.equal(r.sends(), 0);
  }
});

test('stalled mint times out, aborts, and permits a single recovery mint', async () => {
  let signal, answer;
  const r = room({response: (path, n, opts) => {
    if (n === 1) {
      signal = opts.signal;
      return new Promise(resolve => { answer = resolve; });
    }
    return {ok: true, data: {session_token: 'recovery'}};
  }});
  const first = r.context.mintSession();
  r.callbacks().callback('first-token'); await flush();
  r.context.submit(); r.context.submit();
  assert.equal(r.context.mintSession(), first);
  assert.equal(r.requests.length, 1);
  r.tick(15000); await flush();
  assert.equal(signal.aborted, true);
  assert.equal(r.context.minting, null);
  assert.match(r.notices[0], /didn’t answer.*SEND to retry/);
  r.context.submit(); r.context.submit();
  r.callbacks().callback('recovery-token'); await flush();
  assert.equal(r.requests.length, 2);
  assert.equal(r.sends(), 1);
  assert.equal(r.timerCount(), 0);
  answer({ok: true, data: {session_token: 'stale'}}); await flush();
  assert.equal(r.context.session.session_token, 'recovery');
  assert.equal(r.sends(), 1);
});

test('SEND retries a failed mint and sends the retained draft', async () => {
  const r = room({response: (path, n) => n === 1 ? {ok: false} : {ok: true, data: {session_token: 'session'}}});
  r.context.mintSession(); r.tick(); await flush();
  r.context.submit();
  r.callbacks().callback('fresh-mock-token'); await flush();
  assert.equal(r.requests.length, 2);
  assert.equal(r.sends(), 1);
});

test('sample and bypass never render an interactive widget', async () => {
  for (const cfg of [{sample: true}, {bypass: 'mock-bypass'}]) {
    const r = room(cfg);
    r.context.window.onloadTurnstileCallback();
    await r.context.mintSession();
    assert.equal(r.elements.size, 0);
    assert.equal(r.requests.length, cfg.sample ? 0 : 1);
  }
});

test('shared tour URLs open an ordinary interview outside its tour frame', () => {
  const config = source.slice(source.indexOf('  var Q = new URLSearchParams'),
    source.indexOf('  /* ---------- API base resolution chain'));
  for (const [embedded, search, expectedSample, expectedTour] of [
    [false, '?embed=1&sample=1&matter=m05', false, false],
    [false, '?sample=1&matter=m05', true, false],
    [true, '?embed=1&sample=1&matter=m05', true, false],
    [false, '?embed=1&tour=1&matter=m05', false, false],
    [true, '?embed=1&tour=1&matter=m05', false, true],
  ]) {
    const context = {URLSearchParams, location: {search}, document: {documentElement: {
      classList: {contains: (name) => name === 'demo-embed' && embedded}
    }}};
    vm.runInNewContext(config, context);
    assert.equal(context.embed, embedded);
    assert.equal(context.cfg.sample, expectedSample);
    assert.equal(context.cfg.tour, expectedTour);
  }
});

test('a paid stream refusal shows the server rephrase message and is never retried', async () => {
  const message = 'The AI could not respond to this request. Try rephrasing it.';
  let posts = 0;
  const notices = [];
  const context = {
    TextDecoder, cfg: {tour: false}, refs: {input: {value: '', focus() {}}},
    S: {RETRYING: 'RETRYING', IDLE: 'IDLE'},
    setState() {}, markUnresolved() {}, enableInput() {}, stageDirection(text) { notices.push(text); },
    postChat() {
      posts++;
      return context.readChatStream(new Response('event: error\ndata: ' +
        JSON.stringify({code: 'model_refusal', message}) + '\n\n'));
    }
  };
  vm.createContext(context);
  const streamStart = source.indexOf('  function readChatStream(');
  vm.runInContext(source.slice(streamStart, source.indexOf('\n  }', streamStart) + 4), context);
  vm.runInContext(source.slice(source.indexOf('  function runWithRetry('), source.indexOf('\n  }', source.indexOf('  function handleError(')) + 4), context);
  const result = await context.runWithRetry({});
  assert.equal(posts, 1);
  assert.equal(result.data.error.code, 'model_refusal');
  context.handleError(result, 'turn', 'original draft', null);
  assert.deepEqual(notices, [message]);
  assert.equal(context.refs.input.value, 'original draft');
});

test('the framed live debrief does not offer persistent practice-record storage', () => {
  const start = source.indexOf('  function renderDebrief(sc)');
  const render = source.slice(start, source.indexOf('\n  }', start) + 4);
  for (const embed of [true, false]) {
    let attached = 0;
    const element = () => ({appendChild() {}, setAttribute() {}, scrollIntoView() {}});
    const context = {
      embed, cfg: {sample: false, matter_id: 'm05'},
      el: element, refs: {debriefMount: element()}, AXIS_B_LABELS: {},
      window: {PracticeRecordStorage: {attach() { attached++; }}},
    };
    vm.createContext(context);
    vm.runInContext(render, context);
    context.renderDebrief({});
    assert.equal(attached, embed ? 0 : 1);
  }
});

for (const expiry of ['watchdog', 'widget', 'render']) {
  test(`interactive ${expiry} timeout releases Send and keeps the question for deliberate retry`, async () => {
    const r = room({tour: true, interactiveAtRender: expiry === 'render'});
    r.context.mintSession();
    if (expiry !== 'render') r.callbacks()['before-interactive-callback']();
    r.context.submit();
    r.tick(119999); await flush();
    assert.ok(r.context.minting);
    if (expiry === 'widget') r.callbacks()['timeout-callback']?.();
    else r.tick(120000);
    await flush();
    assert.equal(r.context.minting, null);
    assert.equal(r.context.refs.input.value, 'draft');
    assert.equal(r.notices[0], 'The check timed out. Try again.');
    r.callbacks().callback('late-verification'); await flush();
    assert.equal(r.requests.length, 0);
    r.context.submit();
    r.callbacks().callback('fresh-verification'); await flush();
    assert.equal(r.requests.length, 1);
    assert.equal(r.sends(), 1);
  });
}

function recoveryRoom() {
  const notices = [], removed = [], requests = [];
  let nextId = 0;
  const refs = {
    input: {value: '', focus() { this.focused = true; }},
    sendBtn: {}, form: {}, exportCard: {hidden: true}, stream: {appendChild(control) { context.fresh = control; }},
    debriefBtn: {parentElement: {}},
  };
  const context = {
    cfg: {tour: true, title: 'Test interview', client: 'Client'}, embed: true, refs,
    Response, TextDecoder, apiBase: () => '',
    turns: [], draftTurnId: null, uuid: () => 'generated-turn-' + ++nextId, saveTurns() {},
    showConsidering() {}, hideConsidering() {},
    updateCounter(turn) { context.displayedTurn = turn; },
    state: 'SENDING', S: {SENDING: 'SENDING', RETRYING: 'RETRYING', IDLE: 'IDLE', CAPPED: 'CAPPED', ENDED: 'ENDED'},
    session: {session_token: 'interview-session'},
    dropTurn(id) { removed.push(id); },
    stageDirection(line) { notices.push(line); },
    connectionNotice(line) { notices.push(line); },
    saveSession() {},
    plainNotice(line) { notices.push(line); return {appendChild(control) { context.fresh = control; }}; },
    el: (_, _style, text) => ({
      text, addEventListener(_, fn) { this.click = fn; }, focus() { this.focused = true; },
    }),
    location: {reload() { this.reloaded = true; }},
    setState(state) { context.state = state; },
    enableInput() { refs.input.disabled = false; },
    appendMessage(_, text) {
      const body = {textContent: text};
      return {parentNode: true, remove() { this.parentNode = null; }, querySelector: () => body};
    },
    debriefUnavailable: false,
    disableInput() { refs.input.disabled = true; },
    refreshDebriefBtn() { refs.debriefBtn.disabled = context.debriefUnavailable; }, scrollToEnd() {},
    committed: () => context.turns.filter(t => t.status === 'committed'), cappedQuestion: '',
    window: {SonstengTry: {
      renderLimit() {}, copyText: name => ({
        reply_unavailable: 'The rest of this answer was lost in transit.',
        turn_pending: 'Still working on that question.',
        reconnect: 'Press Send to reconnect.',
        debrief_expired: 'This interview’s debrief has expired. Copy or download your transcript.',
        fresh_interview: 'Start a fresh interview',
      })[name],
      withTourRemint: require('../../app/demo/try.js').withTourRemint,
    }},
    api(path) {
      requests.push(path);
      return Promise.resolve({ok: false, status: 401, data: {error: {code: 'tour_session_expired'}}});
    },
    renewTourSession() {
      requests.push('mint');
      return Promise.resolve({session_token: 'new-session'});
    }
  };
  vm.createContext(context);
  function load(start, end) {
    vm.runInContext(source.slice(source.indexOf(start), source.indexOf(end)), context);
  }
  load('  function postChat(', '  function uuid(');
  load('  function writePending(', '  function dropTurn(');
  load('  function findTurn(', '  function plainNotice(');
  load('  function showTourLimit(', '  function copyTranscript(');
  load('  function doDebrief(', '  var TRIGGER_LABELS');
  return {context, refs, removed, notices, requests};
}

test('standalone invalid sessions end the room and retain the saved session until reload', () => {
  const r = recoveryRoom();
  r.context.cfg.tour = false;
  const token = r.context.session;
  r.context.saveSession = () => assert.fail('standalone recovery rewrote token storage');
  r.context.handleError({data: {error: {code: 'session_invalid'}}}, 'turn', 'question', null);
  assert.equal(r.context.session, token);
  assert.equal(r.context.state, 'ENDED');
  assert.equal(r.refs.input.disabled, true);
  assert.deepEqual(r.removed, ['turn']);
  assert.match(r.notices[0], /Reload this page to start a fresh session/);
  r.context.submit();
  assert.deepEqual(r.requests, []);
});

test('standalone interactive verification has no hard timeout and resumes the grace period', async () => {
  const r = room();
  r.context.mintSession();
  const check = r.callbacks();
  check['before-interactive-callback']();
  r.tick(120000); await flush();
  assert.ok(r.context.minting);
  assert.equal(r.requests.length, 0);
  assert.equal(check['refresh-timeout'], undefined);
  assert.equal(check['timeout-callback'], undefined);
  check['after-interactive-callback']();
  r.tick(7999); await flush();
  assert.equal(r.requests.length, 0);
  r.tick(); await flush();
  assert.deepEqual(r.requests, ['/v1/session']);
});

test('Try restores the draft on validation and clears an invalid session for reconnect', () => {
  for (const code of ['validation_error', 'session_invalid']) {
    const r = recoveryRoom();
    r.context.handleError({data: {error: {code}}}, 'turn', 'question', null);
    assert.equal(r.refs.input.value, 'question');
    assert.equal(r.refs.input.disabled, false);
    assert.equal(r.refs.input.focused, true);
    assert.deepEqual(r.removed, ['turn']);
    if (code === 'session_invalid') {
      assert.equal(r.context.session, null);
      assert.match(r.notices[0], /Send to reconnect/);
    }
  }
});

test('a limit during initial verification exposes the unsent question in transcript export', () => {
  const r = recoveryRoom();
  r.refs.input.value = 'An unsent question';
  r.context.showTourLimit();
  assert.equal(r.refs.exportCard.hidden, false);
  assert.match(r.context.transcriptMarkdown(), /An unsent question/);
});

for (const partial of ['', 'Partial answer']) {
  test(`lost final answer leaves the question and ${partial ? 'received text' : 'loss notice'} in the export`, async () => {
    const r = recoveryRoom();
    let posts = 0;
    r.context.postChat = async (body, onToken) => {
      posts++;
      if (posts === 1) {
        if (partial) onToken(partial);
        return {ok: false, emitted: Boolean(partial), data: {error: {code: 'network'}}};
      }
      return {ok: false, data: {error: {code: 'tour_reply_unavailable'},
        receipt: {turn: 20, remaining: 0, state: 'ended'}}};
    };
    r.context.send('question'); await flush();
    r.context.send('question'); await flush();
    assert.equal(r.context.state, 'ENDED');
    assert.equal(r.refs.input.disabled, true);
    assert.equal(r.refs.exportCard.hidden, false);
    assert.equal(r.context.displayedTurn, 20);
    assert.equal(r.context.fresh.text, 'Start a fresh interview');
    const markdown = r.context.transcriptMarkdown();
    assert.match(markdown, /question/);
    if (partial) assert.match(markdown, /Partial answer/);
    assert.match(markdown, /The rest of this answer was lost in transit\./);
  });
}

for (const tour of [false, true]) {
  test(`a truncated JSON success releases Send and preserves the same turn in ${tour ? 'Try' : 'standalone'}`, async () => {
    const ids = [];
    const r = recoveryRoom();
    r.context.cfg.tour = tour;
    r.context.fetch = async (_, opts) => {
      ids.push(JSON.parse(opts.body).turn_id);
      return new Response(ids.length === 1 ? '{"reply":' : '', {status: 200});
    };
    r.context.send('question'); await new Promise(setImmediate);
    assert.equal(r.context.state, 'IDLE');
    assert.equal(r.refs.input.value, 'question');
    assert.equal(r.context.draftTurnId, ids[0]);
    assert.match(r.notices.at(-1), /Try sending again/);
    r.context.submit(); await new Promise(setImmediate);
    assert.ok(ids.length >= 2);
    assert.ok(ids.every(id => id === ids[0]));
  });
}

test('a pending duplicate retains the question ID and an ambiguous expiry never remints', async () => {
  const r = recoveryRoom();
  const ids = [];
  r.context.postChat = async body => {
    ids.push(body.turn_id);
    if (ids.length === 1) throw new Error('Transport interrupted');
    if (ids.length === 2) return {ok: false, status: 409, data: {error: {code: 'tour_turn_pending'}}};
    return {ok: false, status: 401, data: {error: {code: 'tour_session_expired'}}};
  };
  r.context.send('question'); await flush();
  assert.equal(ids.length, 1);
  r.context.submit(); await flush();
  assert.equal(r.context.draftTurnId, ids[0]);
  assert.equal(r.notices.at(-1), 'Still working on that question.');
  r.context.submit(); await flush();
  assert.deepEqual(ids, [ids[0], ids[0], ids[0]]);
  assert.deepEqual(r.requests, []);
});

test('a debrief from an expired interview stays on the transcript with a fresh interview action', async () => {
  const r = recoveryRoom();
  r.context.committed = () => Array.from({length: 6}, () => ({user: 'Question', assistant: 'Answer'}));
  r.context.doDebrief(); await flush();
  assert.deepEqual(r.requests, ['/v1/debrief']);
  assert.equal(r.refs.debriefBtn.disabled, true);
  assert.equal(r.refs.exportCard.hidden, false);
  assert.match(r.notices[0], /Copy or download your transcript/);
  assert.match(r.context.transcriptMarkdown(), /Question/);
  assert.equal(r.context.fresh.text, 'Start a fresh interview');
  assert.equal(r.context.fresh.focused, true);
  r.context.fresh.click();
  assert.equal(r.context.location.reloaded, true);
});

test('the in-page verification fixture requires an issued, unused token and GET', async () => {
  const r = room({browserMock: true});
  const mock = r.context.window.__SONSTENG_MOCK__;
  async function mint(method, token) {
    const result = mock({path: '/v1/session?cf_ts=' + token, method});
    r.tick();
    return result;
  }
  assert.equal((await mint('GET', 'unknown-fixture')).status, 403);
  const issued = r.context.window.completeMockVerification(false);
  assert.equal((await mint('POST', issued)).status, 404);
  assert.equal((await mint('GET', issued)).status, 200);
  assert.equal((await mint('GET', issued)).status, 403);
});
