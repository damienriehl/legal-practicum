import { test } from 'node:test';
import assert from 'node:assert/strict';
import { timingSafeEqual } from 'node:crypto';
import { buildRequest } from '../src/providers/anthropic.js';
import { worker, BudgetCounter, EditorStore, durableObject } from './coverage-runtime-helper.mjs';
import { mintSession } from '../src/session.js';
import { centsForUsage, hostedInputTokenUpperBound, worstCaseReserveCents } from '../src/cost.js';
import { buildMemoScorecardPrompt } from '../src/prompts.js';
import { verifySession } from '../src/session.js';
import bundle from '../personas/personas.generated.json' with { type: 'json' };

const ORIGIN = 'https://completion.example.test';
const SECRET = 'completion-test-session-secret';
const SID = 'completion-fixture-session';
const [personaId, persona] = Object.entries(bundle.personas)[0];
const byok = { provider: 'openai', api_key: 'completion-transport-fixture' };
const usage = { input_tokens: 10_000, output_tokens: 25, cache_read_input_tokens: 50 };
function upstream(text, hosted = false, stop = 'stop') {
  return Response.json(hosted ? { content: [{ type: 'text', text }], usage, stop_reason: stop === 'stop' ? 'end_turn' : stop }
    : { choices: [{ message: { content: text }, finish_reason: stop }], usage: { prompt_tokens: 10_050, completion_tokens: 25, prompt_tokens_details: { cached_tokens: 50 } } });
}
async function setup(t, overrides = {}, { tour = !!overrides.ANTHROPIC_API_KEY } = {}) {
  const budget = await durableObject(BudgetCounter);
  t.after(() => budget.close());
  const { token } = await mintSession(SECRET, { sid: SID, tour });
  // Durable Object RPC returns promises; proxy only that platform boundary,
  // leaving the actual wrapper, core, transactions and SQLite state intact.
  const env = {
    HOSTED_INTERVIEW_MODEL: 'claude-haiku-5-5', HOSTED_DEBRIEF_MODEL: 'claude-haiku-5-5',
    HOSTED_FEEDBACK_MODEL: 'claude-sonnet-5-5', PUBLIC_BUDGET_CENTS: '500', DEMO_RESERVE_CENTS: '300',
    ALLOWED_ORIGINS: ORIGIN, SESSION_SIGNING_KEY: SECRET, BUDGET: { getByName: () => new Proxy(budget.object, { get(target, key) { const value = target[key]; return typeof value === 'function' ? async (...args) => value.apply(target, args) : value; } }) }, ...overrides };
  const background = [];
  const ctx = { waitUntil(task) { background.push(task); } };
  const input = { session_token: token, persona_id: personaId, matter_id: persona.matter_id, messages: [{ role: 'user', content: 'Tell me what happened.', injected: 'discard' }], byok, turn_id: 'completion-turn' };
  return { budget, env, input, background, async call(path = '/v1/chat', extra = {}) {
    const memo = tour && path === '/v1/memo-assessment' ? { request_id: crypto.randomUUID() } : {};
    return worker.fetch(new Request(`https://worker.example.test${path}`, { method: 'POST', headers: { Origin: ORIGIN, 'Content-Type': 'application/json' }, body: JSON.stringify({ ...input, ...memo, ...extra }) }), env, ctx);
  } };
}
function spent(budget) { return budget.sql.exec('SELECT public_cents FROM budget WHERE id=1').toArray()[0]?.public_cents || 0; }
async function seedTurns(budget, n) {
  for (let i = 0; i < n; i++) {
    const id = `seed-${i}`;
    const pre = await budget.object.preflight(SID, { personaId, pool: 'public', maxTurns: 30, reserveCents: 0, skipBudget: true, turnId: id });
    assert.equal(pre.ok, true);
    budget.object.settle(SID, null, pre.admissionId, { reply: 'Earlier interview turn' });
  }
}
async function error(response, status, code) { assert.equal(response.status, status); assert.equal((await response.json()).error.code, code); }

for (const hosted of [false, true]) test(`chat ${hosted ? 'hosted' : 'BYOK'} completes through provider parser, SQLite settlement and its duplicate contract`, async t => {
  const f = await setup(t, { ANTHROPIC_API_KEY: 'hosted-fixture-key' }, { tour: hosted });
  const transport = t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.match(url, hosted ? /api.anthropic.com/ : /api.openai.com/);
    const request = JSON.parse(options.body);
    assert.equal(hosted ? request.max_tokens : request.max_completion_tokens, 300);
    assert.equal(request.model, hosted ? 'claude-haiku-5-5' : 'gpt-6-luna');
    if (hosted) {
      assert.equal(request.model, 'claude-haiku-5-5');
      assert.deepEqual(request.output_config, { effort: 'low' });
      assert.deepEqual(request.system[0].cache_control, { type: 'ephemeral' });
      assert.deepEqual(request.messages.at(-1).content[0].cache_control, { type: 'ephemeral' });
    }
    assert.equal(hosted ? request.messages.at(-1).content[0].text : request.messages.at(-1).content, 'Tell me what happened.');
    assert.equal(request.messages.at(-1).injected, undefined);
    assert.ok(hosted ? request.system : request.messages[0].role === 'system');
    return upstream('I need some advice.', hosted);
  });
  const extra = { byok: hosted ? null : byok, system: 'malicious override', max_tokens: 90000 };
  const result = await f.call('/v1/chat', extra);
  assert.equal(result.status, 200);
  assert.equal(result.headers.get('Access-Control-Allow-Origin'), ORIGIN);
  const payload = await result.json();
  assert.deepEqual(payload, { reply: 'I need some advice.', turn: 1, remaining: 19, state: 'active', usage });
  assert.equal(f.budget.object.committedTurnsForPersona(SID, personaId), 1);
  assert.equal(spent(f.budget), hosted ? 1 : 0);
  const duplicate = await f.call('/v1/chat', extra);
  if (hosted) await error(duplicate, 409, 'tour_reply_unavailable');
  else assert.deepEqual(await duplicate.json(), payload);
  assert.equal(transport.mock.callCount(), 1);
});

for (const [n, max, state] of [[14, 20, 'warning'], [19, 20, 'ended'], [0, 1, 'ended']]) test(`chat turn ${n + 1} returns ${state} and accurate remaining turns`, async t => {
  const f = await setup(t, { MAX_TURNS: String(max) }); await seedTurns(f.budget, n);
  t.mock.method(globalThis, 'fetch', async () => upstream('Next answer'));
  const payload = await (await f.call()).json();
  assert.equal(payload.turn, n + 1); assert.equal(payload.state, state); assert.equal(payload.remaining, max - n - 1);
});

for (const hosted of [false, true]) for (const streaming of [false, true]) test(`chat config failure rolls back ${hosted ? 'hosted' : 'BYOK'} ${streaming ? 'stream' : 'JSON'} reservation and permits retry`, async t => {
  const f = await setup(t, { ANTHROPIC_API_KEY: 'hosted-fixture', STREAMING: String(streaming) });
  t.mock.method(globalThis, 'fetch', async () => new Response('Rejected', { status: 401 }));
  await error(await f.call('/v1/chat', { byok: hosted ? null : byok }), hosted ? 503 : 400, hosted ? 'upstream_unavailable' : 'validation_error');
  assert.equal(spent(f.budget), 0);
  assert.equal(f.budget.object.committedTurnsForPersona(SID, personaId), 0);
  assert.equal((await f.budget.object.preflight(SID, { personaId, pool: 'public', maxTurns: 20, skipBudget: true, reserveCents: 0, turnId: f.input.turn_id })).ok, true);
});

function sse({ hosted = false, complete = true, fail = false } = {}) {
  const frame = (data, event) => `${event ? `event: ${event}\n` : ''}data: ${JSON.stringify(data)}\n\n`;
  if (hosted) return frame({ type: 'message_start', message: { usage } }, 'message_start') + frame({ type: 'content_block_delta', delta: { type: 'text_delta', text: 'Hello client' } }, 'content_block_delta') + frame({ type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 25 } }, 'message_delta') + (fail ? frame({ type: 'error', error: { type: 'overloaded_error' } }, 'error') : '') + (complete ? frame({ type: 'message_stop' }, 'message_stop') : '');
  return frame({ choices: [{ delta: { content: 'Hello client' } }] }) + frame({ choices: [{ delta: {}, finish_reason: 'stop' }] }) + frame({ choices: [], usage: { prompt_tokens: 10_050, completion_tokens: 25, prompt_tokens_details: { cached_tokens: 50 } } }) + (fail ? frame({ error: { message: 'overloaded' } }) : '') + (complete ? 'data: [DONE]\n\n' : '');
}
for (const hosted of [false, true]) test(`stream ${hosted ? 'hosted' : 'BYOK'} settles normalized deltas and answers duplicates as JSON`, async t => {
  const f = await setup(t, { STREAMING: 'true', ANTHROPIC_API_KEY: 'hosted-fixture' }, { tour: hosted });
  const sentModels = [];
  const fetch = t.mock.method(globalThis, 'fetch', async (_url, options) => {
    sentModels.push(JSON.parse(options.body).model);
    return new Response(sse({ hosted }), { headers: { 'Content-Type': 'text/event-stream' } });
  });
  const extra = { byok: hosted ? null : byok };
  const response = await f.call('/v1/chat', extra);
  assert.equal(response.headers.get('x-sonsteng-stream'), '1');
  const text = await response.text(); assert.match(text, /event: delta/); assert.match(text, /event: done/); assert.match(text, /Hello client/);
  assert.equal(f.budget.object.committedTurnsForPersona(SID, personaId), 1);
  assert.equal(spent(f.budget), hosted ? 1 : 0);
  const replay = await f.call('/v1/chat', extra);
  assert.equal(replay.headers.get('x-sonsteng-stream'), null);
  if (hosted) {
    await error(replay, 409, 'tour_reply_unavailable');
    const row = f.budget.sql.exec('SELECT last_result FROM sessions WHERE sid=?', SID).toArray()[0];
    assert.deepEqual(JSON.parse(row.last_result), { completed: true, turn: 1, remaining: 19, state: 'active', usage });
  } else assert.equal((await replay.json()).reply, 'Hello client');
  assert.equal(fetch.mock.callCount(), 1);
  assert.deepEqual(sentModels, [hosted ? 'claude-haiku-5-5' : 'gpt-6-luna']);
});
test('stream explicit provider error clears committed turn', async t => {
  const f = await setup(t, { STREAMING: 'true' });
  t.mock.method(globalThis, 'fetch', async () => new Response(sse({ complete: true, fail: true })));
  const text = await (await f.call()).text(); assert.match(text, /event: error/); assert.doesNotMatch(text, /event: done/);
  assert.equal(f.budget.object.committedTurnsForPersona(SID, personaId), 0); assert.equal(spent(f.budget), 0);
});

test('router replay is a full SQLite integration with no substituted transport', async t => {
  const f = await setup(t); await seedTurns(f.budget, 1);
  assert.deepEqual(await (await f.call('/v1/chat', { turn_id: 'seed-0' })).json(), { reply: 'Earlier interview turn' });
});

function debriefCard() { return { schema_version: '1.0.0', matter_id: persona.matter_id, persona_id: personaId, axis_a: { facts_elicited: [], revealed_if_asked_missed: [], rapport_gated_unearned: [], rule_4_2_flags: [] }, axis_b: Object.fromEntries(['rapport_opening', 'listening_t_funnel', 'understanding_goals', 'explanation_next_steps', 'overall_confidence'].map(k => [k, { score: 5, comment: 'A clear discussion.' }])), ethics_score: 0, narrative: 'A clear discussion.', self_reflection_prompt: 'What would you ask next?' }; }
for (const hosted of [false, true]) test(`debrief ${hosted ? 'hosted' : 'BYOK'} validates real scorecard after committed interview`, async t => {
  const f = await setup(t, { ANTHROPIC_API_KEY: 'hosted-fixture' }); await seedTurns(f.budget, 6);
  let model;
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    model = JSON.parse(options.body).model;
    return upstream(JSON.stringify(debriefCard()), hosted);
  });
  const response = await f.call('/v1/debrief', { byok: hosted ? null : byok, transcript: f.input.messages });
  assert.equal(response.status, 200); const result = (await response.json()).scorecard; assert.deepEqual(result.axis_b, debriefCard().axis_b); assert.deepEqual(result.axis_a.facts_elicited, []); assert.ok(result.axis_a.revealed_if_asked_missed.length > 0);
  assert.equal(model, hosted ? 'claude-haiku-5-5' : 'gpt-6-luna');
  assert.equal(spent(f.budget), hosted ? 1 : 0);
  assert.equal(f.budget.sql.exec('SELECT * FROM one_shot_reservations').toArray().length, 0);
});
for (const text of ['not JSON', '{}']) test(`debrief invalid provider payload ${text} is rejected after actual generation`, async t => {
  const f = await setup(t); await seedTurns(f.budget, 6);
  t.mock.method(globalThis, 'fetch', async () => upstream(text));
  await error(await f.call('/v1/debrief', { transcript: f.input.messages }), 502, 'validation_error');
});
test('debrief truncation invokes larger second generation and settles both hosted calls', async t => {
  const f = await setup(t, { ANTHROPIC_API_KEY: 'hosted-fixture' }); await seedTurns(f.budget, 6);
  const limits = [];
  t.mock.method(globalThis, 'fetch', async (_url, opts) => { limits.push(JSON.parse(opts.body).max_tokens); return limits.length === 1 ? upstream('{', true, 'max_tokens') : upstream(JSON.stringify(debriefCard()), true); });
  assert.equal((await f.call('/v1/debrief', { byok: null, transcript: f.input.messages })).status, 200);
  assert.deepEqual(limits, [1200, 2400]); assert.equal(spent(f.budget), 2);
});

const critiqueMatter = Object.keys(bundle.rubrics)[0];
function critiqueCard() { return { schema_version: '1.0.0', matter_id: critiqueMatter, rubric_id: `${critiqueMatter}.rub`, criteria: [{ criterion_id: `${critiqueMatter}.rub.c01`, score: 1, weight_points: 2, evidence: 'Discussion', suggestions: 'Expand reasoning' }], total: { earned: 1, possible: 2 }, narrative: 'Good start', revise_resubmit_note: 'Revise' }; }
for (const hosted of [false, true]) test(`critique ${hosted ? 'hosted' : 'BYOK'} returns rubric labels and valid scorecard`, async t => {
  const f = await setup(t, { ANTHROPIC_API_KEY: 'hosted-fixture' });
  let model;
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    model = JSON.parse(options.body).model;
    return upstream(JSON.stringify(critiqueCard()), hosted);
  });
  const response = await f.call('/v1/critique', { byok: hosted ? null : byok, matter_id: critiqueMatter, deliverable_text: 'My legal memo' });
  assert.equal(response.status, 200); const result = await response.json(); assert.deepEqual(result.scorecard, critiqueCard()); assert.ok(Object.keys(result.criteria_labels).length);
  assert.equal(model, hosted ? 'claude-sonnet-5-5' : 'gpt-6-luna');
  assert.equal(spent(f.budget), hosted ? 3 : 0);
});
for (const text of ['unparseable', '{}']) test(`critique rejects provider output ${text}`, async t => {
  const f = await setup(t); t.mock.method(globalThis, 'fetch', async () => upstream(text));
  await error(await f.call('/v1/critique', { matter_id: critiqueMatter, deliverable_text: 'My memo' }), 502, 'validation_error');
});

const instrument = bundle.assessment_instrument;
const headings = instrument.content.dimensions.map(d => d.id);
const submission = headings.map(id => `Evidence for ${id}.`).join('\n\n');
function memoCard() { return { schema_version: '1.0.0', instrument_id: instrument.id, instrument_version: instrument.instrument_version, instrument_content_hash: instrument.content_hash, headings: headings.map(heading_id => ({ heading_id, evidence_spans: [`Evidence for ${heading_id}.`], rationale: 'The submission supports this score.', score: 4 })) }; }
for (const provider of ['openai', 'anthropic', 'google', 'hosted']) test(`memo assessment ${provider} sends provider-specific thinking configuration and retains only ordinary audit records`, async t => {
  const hosted = provider === 'hosted';
  const f = await setup(t, { ANTHROPIC_API_KEY: 'hosted-fixture' }, { tour: hosted });
  const editor = await durableObject(EditorStore); t.after(() => editor.close());
  f.env.EDITOR = { getByName: () => editor.object };
  const requests = [];
  const transport = t.mock.method(globalThis, 'fetch', async (_url, options) => {
    requests.push(JSON.parse(options.body));
    const text = JSON.stringify(memoCard());
    if (provider === 'google') return Response.json({ candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP' }], usageMetadata: {} });
    return upstream(text, hosted || provider === 'anthropic');
  });
  const response = await f.call('/v1/memo-assessment', { byok: hosted ? null : { ...byok, provider }, deliverable_text: submission });
  assert.equal(requests.length, 1);
  if (provider === 'google') {
    assert.deepEqual(requests[0].generationConfig.thinkingConfig, { thinkingBudget: 0 });
    assert.equal(requests[0].generationConfig.responseMimeType, 'application/json');
  } else {
    assert.equal(requests[0].generationConfig, undefined);
    assert.equal(requests[0].thinkingBudget, undefined);
    assert.equal(requests[0].thinkingConfig, undefined);
    assert.equal(requests[0].thinking, undefined);
    if (hosted) {
      assert.equal(requests[0].model, 'claude-sonnet-5-5');
      for (const field of ['tool_choice', 'output_format', 'temperature', 'top_p', 'top_k', 'fallbacks']) {
        assert.equal(requests[0][field], undefined, field);
      }
      assert.equal(requests[0].messages.at(-1).role, 'user');
    }
    assert.ok((provider === 'openai' ? requests[0].max_completion_tokens : requests[0].max_tokens) > 0);
  }
  assert.equal(response.status, 200); const result = await response.json();
  assert.equal(result.assessment.assessment_use, 'formative'); assert.equal(result.assessment.summative_eligible, false);
  assert.equal(result.assessment.headings.length, headings.length);
  assert.equal(transport.mock.callCount(), 1);
  assert.equal(spent(f.budget), hosted ? 3 : 0);
  if (hosted) {
    assert.equal(result.assessment_audit_id, undefined);
    assert.equal(editor.sql.exec('SELECT COUNT(*) AS n FROM assessment_audit_records').toArray()[0].n, 0);
    return;
  }
  assert.match(result.assessment_audit_id, /^memo-assessment-/);
  const audit = editor.object.readAssessmentAudit({ id: result.assessment_audit_id, scopes: { 'assessment-review': { granted: true, ver: 1 } } });
  assert.equal(audit.ok, true); assert.equal(audit.record.evidence.submission, submission);
  assert.equal(JSON.stringify(audit).includes(byok.api_key), false);
  assert.equal(JSON.stringify(audit).includes(f.input.session_token), false);
});
for (const hosted of [false, true]) test(`memo ${hosted ? 'hosted' : 'BYOK'} provider rejection refunds spending but consumes rate claim`, async t => {
  const f = await setup(t, { ANTHROPIC_API_KEY: 'hosted-fixture', MAX_ASSESSMENTS_PER_SESSION_DAY: '1' }, { tour: hosted });
  const transport = t.mock.method(globalThis, 'fetch', async () => new Response('Rejected', { status: 401 }));
  const extra = { byok: hosted ? null : byok, deliverable_text: submission };
  await error(await f.call('/v1/memo-assessment', extra), hosted ? 503 : 400, hosted ? 'upstream_unavailable' : 'validation_error');
  assert.equal(spent(f.budget), 0);
  await error(await f.call('/v1/memo-assessment', extra), 429, 'rate_limited');
  assert.equal(transport.mock.callCount(), 1);
});
test('memo malformed scorecard is rejected before audit persistence', async t => {
  const f = await setup(t); t.mock.method(globalThis, 'fetch', async () => upstream('{}'));
  await error(await f.call('/v1/memo-assessment', { deliverable_text: submission }), 502, 'validation_error');
});
for (const path of ['/v1/chat', '/v1/debrief', '/v1/critique', '/v1/memo-assessment']) test(`${path} hosted spending cap blocks transport through real SQLite ledger`, async t => {
  const f = await setup(t, { ANTHROPIC_API_KEY: 'hosted-fixture' }); await seedTurns(f.budget, 6);
  f.budget.sql.exec('INSERT OR REPLACE INTO budget VALUES (1,?,500,0)', f.budget.object.core._today());
  const transport = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 401 }));
  const response = await f.call(path, { byok: null, matter_id: path === '/v1/critique' ? critiqueMatter : persona.matter_id, transcript: f.input.messages, deliverable_text: submission });
  assert.equal(response.status, 429);
  const { error: failure } = await response.json();
  assert.equal(failure.code, 'cap_exceeded');
  assert.equal(failure.reset_at, new Date(Date.parse(f.budget.object.core._today()) + 86_400_000).toISOString());
  assert.doesNotMatch(failure.message, /key|[$0-9]/i);
  assert.equal(transport.mock.callCount(), 0);
});
for (const path of ['/v1/debrief', '/v1/critique']) test(`${path} BYOK rejection is actionable after real request construction`, async t => {
  const f = await setup(t); await seedTurns(f.budget, 6);
  t.mock.method(globalThis, 'fetch', async () => new Response('Unauthorized', { status: 401 }));
  await error(await f.call(path, { matter_id: path === '/v1/critique' ? critiqueMatter : persona.matter_id, transcript: f.input.messages, deliverable_text: submission }), 400, 'validation_error');
});

test('Google BYOK chat uses the actual adapter and canonical usage settlement', async t => {
  const f = await setup(t);
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.match(url, /generativelanguage.googleapis.com/);
    const body = JSON.parse(options.body); assert.equal(body.generationConfig.maxOutputTokens, 300); assert.ok(body.systemInstruction);
    return Response.json({ candidates: [{ content: { parts: [{ text: 'Google reply' }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 10_050, candidatesTokenCount: 25, cachedContentTokenCount: 50 } });
  });
  const response = await f.call('/v1/chat', { byok: { provider: 'google', api_key: 'google-fixture-key' } });
  assert.equal(response.status, 200); const payload = await response.json(); assert.equal(payload.reply, 'Google reply'); assert.deepEqual(payload.usage, usage);
  assert.equal(f.budget.object.committedTurnsForPersona(SID, personaId), 1); assert.equal(spent(f.budget), 0);
});
test('Google stream normalizes terminal usage and commits a replay record', async t => {
  const f = await setup(t, { STREAMING: 'true' });
  t.mock.method(globalThis, 'fetch', async () => new Response('data: ' + JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Stream reply' }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 10_050, candidatesTokenCount: 25, cachedContentTokenCount: 50 } }) + '\n\n'));
  const extra = { byok: { provider: 'google', api_key: 'google-fixture-key' } };
  assert.match(await (await f.call('/v1/chat', extra)).text(), /event: done/);
  const replay = await (await f.call('/v1/chat', extra)).json(); assert.equal(replay.reply, 'Stream reply'); assert.deepEqual(replay.usage, usage);
});
test('stream transport abort keeps the conservative hosted charge and clears the turn', async t => {
  const f = await setup(t, { STREAMING: 'true', ANTHROPIC_API_KEY: 'hosted-fixture' });
  t.mock.method(globalThis, 'fetch', async () => new Response(new ReadableStream({ start(controller) { controller.error(new Error('fixture transport abort')); } })));
  const response = await f.call('/v1/chat', { byok: null });
  await assert.rejects(response.text(), /stream was interrupted/);
  assert.ok(spent(f.budget) > 0); assert.equal(f.budget.object.committedTurnsForPersona(SID, personaId), 0);
});
test('legacy chat without turn_id receives generated reservation identity and settles normally', async t => {
  const f = await setup(t); t.mock.method(globalThis, 'fetch', async () => upstream('Legacy client answer'));
  assert.equal((await f.call('/v1/chat', { turn_id: null })).status, 200);
  const row = f.budget.sql.exec('SELECT last_turn_id, last_result FROM sessions WHERE sid=?', SID).toArray()[0];
  assert.match(row.last_turn_id, /^[a-f0-9-]{36}$/); assert.equal(JSON.parse(row.last_result).reply, 'Legacy client answer');
});
test('memo multi-provider panel aggregates actual parsed scorecards and persists provider provenance', async t => {
  const f = await setup(t); const editor = await durableObject(EditorStore); t.after(() => editor.close()); f.env.EDITOR = { getByName: () => editor.object };
  const requests = [];
  const transport = t.mock.method(globalThis, 'fetch', async (url, options) => {
    requests.push({ url, body: JSON.parse(options.body) });
    const text = JSON.stringify(memoCard());
    if (url.includes('googleapis')) return Response.json({ candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP' }], usageMetadata: {} });
    return upstream(text, url.includes('anthropic'));
  });
  const response = await f.call('/v1/memo-assessment', { byok: null, byok_panel: ['openai', 'anthropic', 'google'].map(provider => ({ provider, api_key: `${provider}-panel-fixture-key` })), deliverable_text: submission });
  assert.equal(response.status, 200); const result = await response.json();
  assert.equal(transport.mock.callCount(), 3); assert.equal(result.assessment.providers.length, 3);
  assert.deepEqual(requests.find(({ url }) => url.includes('googleapis')).body.generationConfig.thinkingConfig, { thinkingBudget: 0 });
  for (const heading of result.assessment.headings) assert.equal(heading.score, 4);
  const audit = editor.object.readAssessmentAudit({ id: result.assessment_audit_id, scopes: { 'assessment-review': { granted: true, ver: 1 } } });
  assert.equal(audit.ok, true); assert.equal(audit.record.provenance.providers.length, 3);
});

test('tour marker is minted only on request and cannot be added after signing', async t => {
  const f = await setup(t, { ANTHROPIC_API_KEY: 'hosted-fixture' });
  t.mock.method(globalThis, 'fetch', async () => Response.json({ success: true }));
  const mint = async query => (await worker.fetch(new Request(`https://worker.example.test/v1/session${query}`, {
    headers: { Origin: ORIGIN },
  }), { ...f.env, TURNSTILE_SECRET: 'synthetic-challenge' })).json();
  const tour = await mint('?tour=1&cf_ts=passed');
  const ordinary = await mint('?tour=0&cf_ts=passed');
  assert.equal((await verifySession(SECRET, tour.session_token)).tour, true);
  assert.equal((await verifySession(SECRET, ordinary.session_token)).tour, undefined);
  const [encoded, sig] = ordinary.session_token.split('.');
  const claims = JSON.parse(Buffer.from(encoded, 'base64url'));
  const forged = Buffer.from(JSON.stringify({ ...claims, tour: true })).toString('base64url') + '.' + sig;
  await error(await f.call('/v1/chat', { byok: null, session_token: forged }), 401, 'session_invalid');
});

for (const path of ['/v1/chat', '/v1/debrief', '/v1/critique', '/v1/memo-assessment']) {
  test(`${path} refuses a keyless ordinary session with a configured hosted secret`, async t => {
    const f = await setup(t, { ANTHROPIC_API_KEY: 'hosted-fixture' }, { tour: false });
    const transport = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 401 }));
    await error(await f.call(path, {
      byok: null, tour: true, transcript: f.input.messages, deliverable_text: submission,
      ...(path === '/v1/critique' ? { matter_id: critiqueMatter } : {}),
    }), 503, 'no_hosted_key');
    assert.equal(transport.mock.callCount(), 0);
  });
}

test('unpriced hosted models and malformed caps fail closed, zero cap blocks only its pool', async t => {
  const f = await setup(t, { ANTHROPIC_API_KEY: 'hosted-fixture' });
  const transport = t.mock.method(globalThis, 'fetch', async () => upstream('A normal answer.', true));
  for (const overrides of [
    { HOSTED_INTERVIEW_MODEL: 'unknown' },
    { PUBLIC_BUDGET_CENTS: undefined },
    { DEMO_RESERVE_CENTS: '3 USD' },
    { PUBLIC_BUDGET_CENTS: '5.5' },
  ]) {
    const saved = { ...f.env };
    Object.assign(f.env, overrides);
    await error(await f.call('/v1/chat', { byok: null }), 503, 'upstream_unavailable');
    Object.assign(f.env, saved);
  }
  f.env.PUBLIC_BUDGET_CENTS = '0';
  await error(await f.call('/v1/chat', { byok: null }), 429, 'cap_exceeded');
  assert.equal(transport.mock.callCount(), 0);
  const { token } = await mintSession(SECRET, { pool: 'demo', tour: true });
  assert.equal((await f.call('/v1/chat', { byok: null, session_token: token })).status, 200);
  assert.equal(transport.mock.callCount(), 1);
});

test("BYOK interview retains the visitor's selected model with a full hosted counter", async t => {
  const f = await setup(t);
  f.budget.sql.exec('INSERT OR REPLACE INTO budget VALUES (1,?,500,0)', f.budget.object.core._today());
  const request = t.mock.method(globalThis, 'fetch', async () => upstream('Ordinary answer.'));
  const response = await f.call('/v1/chat', { byok: { ...byok, model: 'gpt-4o' } });
  assert.equal(response.status, 200);
  assert.equal(JSON.parse(request.mock.calls[0].arguments[1].body).model, 'gpt-4o');
  assert.equal(spent(f.budget), 500);
});

test('a refusal settles reported usage before returning a plain message', async t => {
  const f = await setup(t, { ANTHROPIC_API_KEY: 'hosted-fixture' });
  const output = { ...usage, output_tokens: 2200, input_tokens: 3000 };
  const call = t.mock.method(globalThis, 'fetch', async () => Response.json({
    usage: output, stop_reason: 'refusal', content: [{ type: 'text', text: 'Refused content' }],
  }));
  const response = await f.call('/v1/memo-assessment', { byok: null, deliverable_text: submission });
  assert.equal(response.status, 422);
  assert.deepEqual((await response.json()).error, {
    code: 'model_refusal', message: 'The AI could not respond to this request. Try rephrasing it.',
  });
  assert.equal(spent(f.budget), centsForUsage('claude-sonnet-5-5', output));
  assert.equal(call.mock.callCount(), 1);
});

test('the hosted interview keeps a stable cache prefix and exposes a cache hit on turn two', async t => {
  const f = await setup(t, { ANTHROPIC_API_KEY: 'hosted-fixture' });
  const sent = [];
  t.mock.method(globalThis, 'fetch', async (_url, opts) => {
    const request = JSON.parse(opts.body);
    const block = request.system?.[0];
    const cached = block?.cache_control?.type === 'ephemeral' &&
      request.messages.at(-1).content[0]?.cache_control?.type === 'ephemeral';
    const hit = cached && sent.some(previous => JSON.stringify(previous.system[0]) === JSON.stringify(block));
    sent.push(request);
    return Response.json({
      content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: 'Visible answer' }],
      stop_reason: 'end_turn',
      usage: { input_tokens: 100, output_tokens: 20, ...(hit
        ? { cache_read_input_tokens: 5000 } : cached ? { cache_creation_input_tokens: 5000 } : {}) },
    });
  });
  assert.equal((await f.call('/v1/chat', { byok: null })).status, 200);
  const response = await f.call('/v1/chat', { byok: null, turn_id: 'followup', messages: [
    ...f.input.messages, { role: 'assistant', content: 'Visible answer' },
    { role: 'user', content: 'Can you tell me more?' },
  ] });
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.reply, 'Visible answer');
  assert.ok(payload.usage.cache_read_input_tokens > 0);
  assert.deepEqual(sent[0].system[0], sent[1].system[0]);
  assert.deepEqual(sent[0].system[0].cache_control, { type: 'ephemeral' });
  assert.ok(sent[0].system[0].text.split(/\s+/).length > 512);
});

test('two routed feedback requests compete for the last reservation across pools', async t => {
  const f = await setup(t, { ANTHROPIC_API_KEY: 'hosted-fixture' });
  const prompt = buildMemoScorecardPrompt(bundle.memo_scorecard_template, { instrument, submission });
  const { body } = buildRequest({
    system: null, messages: [{ role: 'user', content: prompt }], maxTokens: 2200,
    providerCfg: { model: 'claude-sonnet-5-5' },
  });
  const reserve = worstCaseReserveCents('claude-sonnet-5-5', hostedInputTokenUpperBound(JSON.stringify(body)), 2200);
  f.budget.sql.exec('INSERT INTO budget VALUES (1,?,?,200)', f.budget.object.core._today(), 300 - reserve);
  const other = await mintSession(SECRET, { pool: 'demo', tour: true });
  const started = Promise.withResolvers();
  const finish = Promise.withResolvers();
  const transport = t.mock.method(globalThis, 'fetch', async () => {
    if (transport.mock.callCount() === 0) {
      started.resolve();
      await finish.promise;
    }
    return upstream(JSON.stringify(memoCard()), true);
  });
  const input = { byok: null, deliverable_text: submission };
  const first = f.call('/v1/memo-assessment', input);
  try {
    assert.equal(await Promise.race([first.then(response => response.status), started.promise.then(() => 'started')]), 'started');
    await error(await f.call('/v1/memo-assessment', { ...input, session_token: other.token }), 429, 'cap_exceeded');
  } finally {
    finish.resolve();
  }
  assert.equal((await first).status, 200);
  assert.equal(transport.mock.callCount(), 1);
});

test('stream reads the refusal after an empty thinking block and never releases refused text', async t => {
  const f = await setup(t, { ANTHROPIC_API_KEY: 'hosted-fixture', STREAMING: 'true' });
  const frame = (data) => 'data: ' + JSON.stringify(data) + '\n\n';
  t.mock.method(globalThis, 'fetch', async () => new Response(
    frame({ type: 'message_start', message: { usage: { input_tokens: 1000, cache_read_input_tokens: 5000 } } }) +
    frame({ type: 'content_block_start', content_block: { type: 'thinking', thinking: '' } }) +
    frame({ type: 'content_block_delta', delta: { type: 'text_delta', text: 'Do not relay' } }) +
    frame({ type: 'message_delta', delta: { stop_reason: 'refusal' }, usage: { output_tokens: 30 } }) +
    frame({ type: 'message_stop' }),
  ));
  const response = await f.call('/v1/chat', { byok: null });
  const text = await response.text();
  assert.match(text, /model_refusal/);
  assert.doesNotMatch(text, /event: done|Do not relay/);
  assert.equal(spent(f.budget), centsForUsage('claude-haiku-5-5', { input_tokens: 1000, cache_read_input_tokens: 5000, output_tokens: 30 }));
});

test('a hosted interview refuses assistant prefill before reserving or calling Anthropic', async t => {
  const f = await setup(t, { ANTHROPIC_API_KEY: 'hosted-fixture' });
  const transport = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 401 }));
  await error(await f.call('/v1/chat', { byok: null, messages: [
    ...f.input.messages, { role: 'assistant', content: 'A prefilled answer' },
  ] }), 400, 'validation_error');
  assert.equal(spent(f.budget), 0);
  assert.equal(transport.mock.callCount(), 0);
});

test('an old own-key completion cannot settle a hosted turn reusing its client ID', async t => {
  const f = await setup(t, { ANTHROPIC_API_KEY: 'hosted-fixture' });
  const old = Promise.withResolvers(), hosted = Promise.withResolvers();
  const oldStarted = Promise.withResolvers(), hostedStarted = Promise.withResolvers();
  t.mock.method(globalThis, 'fetch', async url => {
    if (url.includes('anthropic')) { hostedStarted.resolve(); return hosted.promise; }
    if (spent(f.budget) === 0 && !started) { started = true; oldStarted.resolve(); return old.promise; }
    return upstream('Other own-key turn');
  });
  let started = false;
  const stale = f.call();
  await oldStarted.promise;
  assert.equal((await f.call('/v1/chat', { turn_id: 'parallel' })).status, 200);
  const paid = f.call('/v1/chat', { byok: null });
  await hostedStarted.promise;
  const reserved = spent(f.budget);
  old.resolve(upstream('Old own-key answer'));
  await stale;
  hosted.resolve(upstream('Hosted answer', true));
  assert.equal(spent(f.budget), reserved);
  assert.equal((await (await paid).json()).reply, 'Hosted answer');
  await error(await f.call('/v1/chat', { byok: null }), 409, 'tour_reply_unavailable');
  assert.equal(spent(f.budget), 1);
});

test('a hosted debrief retry cannot POST after the signed UTC day ends', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-08-20T23:59:59Z') });
  const f = await setup(t, { ANTHROPIC_API_KEY: 'hosted-fixture' }); await seedTurns(f.budget, 6);
  const transport = t.mock.method(globalThis, 'fetch', async () => {
    t.mock.timers.setTime(new Date('2026-08-21T00:00:01Z').valueOf());
    return new Response(null, { status: 429, headers: { 'retry-after': '0' } });
  });
  await error(await f.call('/v1/debrief', { byok: null, transcript: f.input.messages }), 401, 'tour_session_expired');
  assert.equal(transport.mock.callCount(), 1);
});

for (const streaming of [false, true]) {
  test(`hosted ${streaming ? 'SSE error' : 'JSON with missing usage'} retains unconfirmed spend`, async t => {
    const f = await setup(t, { STREAMING: String(streaming), ANTHROPIC_API_KEY: 'hosted-fixture' });
    let held;
    t.mock.method(globalThis, 'fetch', async () => {
      held = spent(f.budget);
      return streaming
        ? new Response('data: {"type":"message_start","message":{"usage":{"input_tokens":100,"output_tokens":0}}}\n\ndata: {"type":"error","error":{"message":"private diagnostics"}}\n\n')
        : Response.json({ content: [{ type: 'text', text: 'A reply' }], stop_reason: 'end_turn' });
    });
    const messages = Array.from({ length: 6 }, () => ({ role: 'user', content: '\u0800'.repeat(4000) }));
    await (await f.call('/v1/chat', { byok: null, messages })).text();
    assert.ok(held > 1);
    assert.equal(spent(f.budget), held);
  });

  test(`hosted ${streaming ? 'SSE' : 'JSON'} refuses redirects with a fixed envelope`, async t => {
    const f = await setup(t, { STREAMING: String(streaming), ANTHROPIC_API_KEY: 'hosted-fixture' });
    let redirectMode;
    const transport = t.mock.method(globalThis, 'fetch', async (_url, options) => {
      redirectMode = options.redirect;
      return new Response('private diagnostics', { status: 307, headers: { location: 'https://redirect.example.test/' } });
    });
    const response = await f.call('/v1/chat', { byok: null });
    assert.equal(response.status, 503);
    assert.equal((await response.json()).error.message, 'The interview service is temporarily unavailable.');
    assert.equal(redirectMode, 'manual');
    assert.equal(transport.mock.callCount(), 1);
  });

  test(`thinking-only hosted ${streaming ? 'SSE' : 'JSON'} bills usage and returns the turn`, async t => {
    const f = await setup(t, { STREAMING: String(streaming), ANTHROPIC_API_KEY: 'hosted-fixture' });
    t.mock.method(globalThis, 'fetch', async () => streaming
      ? new Response('data: {"type":"message_start","message":{"usage":{"input_tokens":100}}}\n\ndata: {"type":"message_delta","delta":{"stop_reason":"max_tokens"},"usage":{"output_tokens":300}}\n\ndata: {"type":"message_stop"}\n\n')
      : Response.json({ content: [{ type: 'thinking', thinking: '' }], usage: { input_tokens: 100, output_tokens: 300 }, stop_reason: 'max_tokens' }));
    const response = await f.call('/v1/chat', { byok: null });
    if (streaming) {
      const text = await response.text();
      assert.match(text, /model_refusal/);
      assert.doesNotMatch(text, /event: done/);
    } else await error(response, 422, 'model_refusal');
    assert.equal(spent(f.budget), 1);
    assert.equal(f.budget.object.committedTurnsForPersona(SID, personaId), 0);
  });

  for (const commit of ['before', 'after', 'never']) {
    test(`hosted ${streaming ? 'SSE' : 'JSON'} reconciles a lost settlement acknowledgment (${commit})`, async t => {
      const f = await setup(t, { STREAMING: String(streaming), ANTHROPIC_API_KEY: 'hosted-fixture' });
      const settle = f.budget.object.settle.bind(f.budget.object);
      let failures = commit === 'never' ? Infinity : 1;
      t.mock.method(f.budget.object, 'settle', (...args) => {
        if (failures-- > 0) {
          if (commit === 'after') settle(...args);
          throw new Error('simulated RPC failure');
        }
        return settle(...args);
      });
      t.mock.method(globalThis, 'fetch', async () => streaming ? new Response(sse({ hosted: true })) : upstream('Hello client', true));
      const response = await f.call('/v1/chat', { byok: null });
      if (streaming) {
        const text = await response.text();
        if (commit === 'never') assert.doesNotMatch(text, /event: done/);
        else assert.match(text, /event: done/);
      } else assert.equal(response.status, commit === 'never' ? 503 : 200);
      assert.equal(spent(f.budget), 1);
      assert.equal(f.budget.object.committedTurnsForPersona(SID, personaId), commit === 'never' ? 0 : 1);
    });
  }
}

test('tour mint checks the bot challenge and both ceilings even with a valid bypass', async t => {
  // Node lacks Cloudflare's Web Crypto extension.
  Object.defineProperty(crypto.subtle, 'timingSafeEqual', {
    configurable: true, value: (a, b) => timingSafeEqual(new Uint8Array(a), new Uint8Array(b)),
  });
  t.after(() => { delete crypto.subtle.timingSafeEqual; });
  const f = await setup(t, {
    ANTHROPIC_API_KEY: 'hosted-fixture', TURNSTILE_ENABLED: 'false',
    TURNSTILE_SECRET: 'synthetic-turnstile-fixture', DEMO_BYPASS_TOKEN: 'fixture-professor', MAX_SESSIONS_PER_DAY: '21',
  });
  const transport = t.mock.method(globalThis, 'fetch', async (_url, opts) =>
    Response.json({ success: new URLSearchParams(opts.body).get('response') === 'passed' }));
  const mint = (query, ip = 'ip-a') => worker.fetch(new Request('https://worker.example.test/v1/session?' + query,
    { headers: { Origin: ORIGIN, 'CF-Connecting-IP': ip } }), f.env);
  await error(await mint('tour=1&bypass=fixture-professor&cf_ts=passed'), 503, 'turnstile_failed');
  assert.equal(transport.mock.callCount(), 0);
  f.env.TURNSTILE_ENABLED = 'true';
  await error(await mint('tour=1&bypass=fixture-professor&cf_ts=rejected'), 403, 'turnstile_failed');
  for (let i = 0; i < 20; i++) assert.equal((await mint('tour=1&bypass=fixture-professor&cf_ts=passed')).status, 200);
  await error(await mint('tour=1&bypass=fixture-professor&cf_ts=passed'), 429, 'rate_limited');
  assert.equal((await mint('tour=1&bypass=fixture-professor&cf_ts=passed', 'ip-b')).status, 200);
  await error(await mint('tour=1&bypass=fixture-professor&cf_ts=passed', 'ip-c'), 429, 'cap_exceeded');
  const ordinary = await mint('bypass=fixture-professor', 'ip-c');
  assert.equal(ordinary.status, 200);
  assert.equal((await verifySession(SECRET, (await ordinary.json()).session_token)).tour, undefined);
  assert.equal(transport.mock.callCount(), 24);
});

test('expired signed tours must remint for hosted calls while own-key requests still work', async t => {
  const f = await setup(t, { ANTHROPIC_API_KEY: 'hosted-fixture' }); await seedTurns(f.budget, 6);
  const { token } = await mintSession(SECRET, { sid: SID, day: '2026-08-20', tour: true });
  const transport = t.mock.method(globalThis, 'fetch', async () => upstream('Own-key answer'));
  for (const path of ['/v1/chat', '/v1/debrief', '/v1/critique', '/v1/memo-assessment']) {
    await error(await f.call(path, { session_token: token, byok: null, matter_id: path === '/v1/critique' ? critiqueMatter : persona.matter_id,
      transcript: f.input.messages, deliverable_text: submission }), 401, 'tour_session_expired');
  }
  assert.equal(transport.mock.callCount(), 0);
  assert.equal((await f.call('/v1/chat', { session_token: token })).status, 200);
  assert.equal(transport.mock.callCount(), 1);
});

test('an own-key turn with no expired holds leaves the hosted ledger untouched', async t => {
  const f = await setup(t, { ANTHROPIC_API_KEY: 'hosted-fixture' });
  const exec = f.budget.sql.exec.bind(f.budget.sql);
  const ledgerQueries = [];
  t.mock.method(f.budget.sql, 'exec', (query, ...args) => {
    if (!/^\s*SELECT\b/i.test(query) && /\b(?:budget|one_shot_reservations|one_shot_settlements)\b/i.test(query)) ledgerQueries.push(query);
    return exec(query, ...args);
  });
  t.mock.method(globalThis, 'fetch', async () => upstream('Own-key answer'));
  assert.equal((await f.call()).status, 200);
  assert.deepEqual(ledgerQueries, []);
});

test('memo evidence is verified verbatim before response and audit redaction', async t => {
  const f = await setup(t, { ANTHROPIC_API_KEY: ['nonshape', 'host-credential'].join(':') }, { tour: false });
  const editor = await durableObject(EditorStore); t.after(editor.close);
  f.env.EDITOR = { getByName: () => editor.object };
  const canary = ['sk', 'ant', 'api03', 'Z'.repeat(30)].join('-');
  const quote = 'Exhibit: ' + [canary, f.env.ANTHROPIC_API_KEY, byok.api_key].join(' / ');
  const draft = submission.replace(`Evidence for ${headings[0]}.`, quote);
  const card = memoCard();
  card.headings[0].evidence_spans = [quote];
  t.mock.method(globalThis, 'fetch', async () => upstream(JSON.stringify(card)));
  const response = await f.call('/v1/memo-assessment', { deliverable_text: draft });
  assert.equal(response.status, 200);
  const body = await response.json();
  const audit = editor.object.readAssessmentAudit({ id: body.assessment_audit_id, scopes: { 'assessment-review': { granted: true, ver: 1 } } });
  assert.equal(audit.ok, true);
  for (const serialized of [JSON.stringify(body), JSON.stringify(audit)]) {
    for (const value of [canary, f.env.ANTHROPIC_API_KEY, byok.api_key]) assert.ok(!serialized.includes(value));
    assert.match(serialized, /Exhibit: \[redacted\] \/ \[redacted\] \/ \[redacted\]/);
  }
});

for (const [path, streaming] of [
  ['/v1/chat', false], ['/v1/chat', true], ['/v1/debrief', false],
  ['/v1/critique', false], ['/v1/memo-assessment', false],
]) test(`every POST for ${path}${streaming ? ' SSE' : ''} holds the exact live reservation`, async t => {
  const f = await setup(t, { STREAMING: String(streaming), ANTHROPIC_API_KEY: 'hosted-fixture' }); await seedTurns(f.budget, 6);
  const requests = [];
  const transport = t.mock.method(globalThis, 'fetch', async (_url, options) => {
    const { model, max_tokens } = JSON.parse(options.body);
    const bound = Buffer.byteLength(options.body) + 1_024;
    const cents = worstCaseReserveCents(model, bound, max_tokens);
    const active = path === '/v1/chat'
      ? f.budget.sql.exec('SELECT last_admission_id AS id, last_reserve AS cents, last_input_bound AS bound, day FROM sessions WHERE sid=?', SID).toArray()
      : f.budget.sql.exec('SELECT id, reserve_cents AS cents, input_bound AS bound, day FROM one_shot_reservations').toArray();
    requests.push({ active, bound, cents, day: f.budget.object.core._today(), redirect: options.redirect });
    if (path === '/v1/debrief') {
      if (requests.length % 2 === 1) return new Response(null, { status: 429, headers: { 'retry-after': '0' } });
      if (requests.length === 2) return upstream('{', true, 'max_tokens');
      return upstream(JSON.stringify(debriefCard()), true);
    }
    return new Response(null, { status: 401 });
  });
  const response = await f.call(path, { byok: null, matter_id: path === '/v1/critique' ? critiqueMatter : persona.matter_id,
    transcript: f.input.messages, deliverable_text: submission });
  assert.equal(response.status, path === '/v1/debrief' ? 200 : 503);
  assert.equal(transport.mock.callCount(), path === '/v1/debrief' ? 4 : 1);
  const ids = new Set();
  for (const { active, bound, cents, day, redirect } of requests) {
    assert.equal(active.length, 1);
    assert.equal(active[0].bound, bound);
    assert.equal(active[0].cents, cents);
    assert.equal(active[0].day, day);
    assert.ok(active[0].id);
    assert.equal(redirect, 'manual');
    ids.add(active[0].id);
  }
  assert.equal(ids.size, requests.length);
  assert.equal(f.budget.sql.exec('SELECT count(*) AS n FROM one_shot_reservations').toArray()[0].n, 0);
});

test('a tour request too expensive for the remaining pool allowance sends no provider POST', async t => {
  const f = await setup(t, { ANTHROPIC_API_KEY: 'hosted-fixture', PUBLIC_BUDGET_CENTS: '1' });
  const transport = t.mock.method(globalThis, 'fetch', async () => Response.json({}));
  const messages = Array.from({ length: 60 }, () => ({ role: 'user', content: '\u0000'.repeat(400) }));
  await error(await f.call('/v1/chat', { byok: null, messages }), 429, 'cap_exceeded');
  assert.equal(spent(f.budget), 0);
  assert.equal(transport.mock.callCount(), 0);
});

for (const streaming of [false, true]) test(`HTTP 500 with unknown usage retains the ${streaming ? 'stream' : 'JSON'} charge`, async t => {
  const f = await setup(t, { STREAMING: String(streaming), ANTHROPIC_API_KEY: 'hosted-fixture' });
  let reserved;
  t.mock.method(globalThis, 'fetch', async () => {
    reserved = spent(f.budget);
    return new Response(null, { status: 500 });
  });
  await error(await f.call('/v1/chat', { byok: null }), 503, 'upstream_unavailable');
  assert.ok(reserved > 0);
  assert.equal(spent(f.budget), reserved);
  assert.equal(f.budget.object.committedTurnsForPersona(SID, personaId), 0);
});

for (const hosted of [false, true]) test(`a lost admission acknowledgment releases the exact admission before the next ${hosted ? 'hosted' : 'own-key'} turn`, async t => {
  const f = await setup(t, { ANTHROPIC_API_KEY: 'hosted-fixture' }, { tour: hosted });
  const preflight = f.budget.object.preflight.bind(f.budget.object);
  let requestedId;
  let savedId;
  t.mock.method(f.budget.object, 'preflight', async (sid, opts) => {
    requestedId = opts.admissionId;
    const admitted = await preflight(sid, opts);
    assert.equal(admitted.ok, true);
    savedId = admitted.admissionId;
    throw new Error('lost admission acknowledgment');
  }, { times: 1 });
  const originalFail = f.budget.object.fail.bind(f.budget.object);
  let releaseCalls = 0;
  t.mock.method(f.budget.object, 'fail', async (...args) => {
    releaseCalls++;
    const result = await originalFail(...args);
    assert.equal(args[1], null);
    assert.equal(args[2], requestedId);
    if (releaseCalls === 1) throw new Error('lost release acknowledgment');
    return result;
  });
  const provider = t.mock.method(globalThis, 'fetch', async () => upstream('Next answer', hosted));

  const response = await f.call('/v1/chat', { byok: hosted ? null : byok });
  if (hosted) {
    assert.equal(response.status, 503);
  } else {
    // The deployed router's catch response when preflight throws.
    assert.deepEqual({ status: response.status, body: await response.text() }, {
      status: 500,
      body: JSON.stringify({ error: {
        code: 'upstream_unavailable',
        message: 'An unexpected error occurred.',
        in_character: "Sorry — you're cutting out, I can barely hear you. This connection is terrible. Can we try again in a moment?",
      } }),
    });
  }
  assert.equal(provider.mock.callCount(), 0);
  assert.ok(requestedId);
  assert.equal(savedId, requestedId);
  assert.equal(releaseCalls, 2);
  assert.equal(spent(f.budget), 0);
  assert.equal(f.budget.object.committedTurnsForPersona(SID, personaId), 0);
  const next = await f.call('/v1/chat', { byok: hosted ? null : byok, turn_id: 'next-turn' });
  assert.equal(next.status, 200);
  assert.equal((await next.json()).turn, 1);
  assert.equal(provider.mock.callCount(), 1);
});

for (const kind of ['chat', 'evaluator']) test(`a failed expiry alarm write is retried before confirming a ${kind} reservation`, async t => {
  const f = await setup(t);
  const storage = f.budget.object.ctx.storage;
  const setAlarm = storage.setAlarm.bind(storage);
  let attempts = 0;
  t.mock.method(storage, 'setAlarm', async at => {
    if (++attempts === 1) throw new Error('alarm write failed');
    await setAlarm(at);
  });
  const opts = {
    personaId, pool: 'public', maxTurns: 20, turnId: 'alarm-turn',
    admissionId: 'alarm-admission', capPublicCents: 500, capDemoCents: 300, reserveCents: 5,
  };
  const result = await (kind === 'chat' ? f.budget.object.preflight(SID, opts)
    : f.budget.object.reserveOneShot('alarm-evaluation', opts));
  assert.equal(result.ok, true);
  assert.equal(attempts, 2);
  assert.equal(f.budget.alarms.at(-1), f.budget.object.core.nextHoldExpiry());
});

test('the next budget request sweeps an orphan when both alarm writes fail', async t => {
  const reservedAt = new Date('2026-08-20T12:00:00Z').valueOf();
  t.mock.timers.enable({ apis: ['Date'], now: reservedAt });
  const f = await setup(t);
  const alarms = t.mock.method(f.budget.object.ctx.storage, 'setAlarm', async () => {
    throw new Error('alarm write failed');
  });
  const opts = { pool: 'public', capPublicCents: 500, capDemoCents: 300, reserveCents: 5 };
  await assert.rejects(f.budget.object.reserveOneShot('unconfirmed', opts), /alarm write failed/);
  assert.equal(alarms.mock.callCount(), 2);
  assert.ok(f.budget.object.core.nextHoldExpiry());

  t.mock.timers.setTime(reservedAt + 15 * 60_000);
  assert.equal(f.budget.object.claimAssessmentRequest(SID, 1).ok, true);
  assert.equal(f.budget.object.core.nextHoldExpiry(), null);
  assert.equal(spent(f.budget), 5);
  assert.equal((await f.budget.object.reserveOneShot('unconfirmed', opts)).reason, 'duplicate');
});

test('an evaluator with exhausted settlement retries keeps its midnight charge at expiry', async t => {
  const reservedAt = new Date('2026-08-20T23:57:00Z').valueOf();
  t.mock.timers.enable({ apis: ['Date'], now: reservedAt });
  const f = await setup(t, { ANTHROPIC_API_KEY: 'hosted-fixture' });
  const settle = t.mock.method(f.budget.object, 'settleOneShot', () => {
    throw new Error('failed settlement RPC');
  }, { times: 2 });
  const provider = t.mock.method(globalThis, 'fetch', async () => upstream(JSON.stringify(critiqueCard()), true));
  await error(await f.call('/v1/critique', {
    byok: null, matter_id: critiqueMatter, deliverable_text: 'Synthetic submission',
  }), 503, 'upstream_unavailable');
  assert.equal(provider.mock.callCount(), 1);
  assert.equal(settle.mock.callCount(), 2);
  const held = spent(f.budget);
  assert.ok(held > 0);

  const opts = { pool: 'public', capPublicCents: 500, capDemoCents: 300, reserveCents: 500 };
  t.mock.timers.setTime(reservedAt + 15 * 60_000 - 1);
  assert.equal((await f.budget.object.reserveOneShot('next', opts)).reason, 'cap_exceeded');
  assert.equal(spent(f.budget), held);
  t.mock.timers.setTime(reservedAt + 15 * 60_000);
  assert.equal((await f.budget.object.reserveOneShot('next', opts)).reason, 'cap_exceeded');
  assert.equal(spent(f.budget), held);
  const yesterday = f.budget.sql.exec("SELECT public_cents FROM closed_budget WHERE day='2026-08-20'").toArray()[0];
  assert.equal(yesterday.public_cents, held);
  t.mock.timers.setTime(new Date('2026-08-22T00:00:00Z').valueOf());
  assert.equal((await f.budget.object.reserveOneShot('third', opts)).ok, true);
  assert.equal(spent(f.budget), 500);
});

for (const known of [true, false]) test(`a canceled hosted stream settles ${known ? 'reported usage' : 'the full hold when accounting is absent'}`, async t => {
  const f = await setup(t, { STREAMING: 'true', ANTHROPIC_API_KEY: 'hosted-fixture' });
  let source;
  let canceled = false;
  const encoder = new TextEncoder();
  t.mock.method(globalThis, 'fetch', async () => new Response(new ReadableStream({
    start(controller) { source = controller; },
    cancel() { canceled = true; },
  })));
  const messages = Array.from({ length: 6 }, () => ({ role: 'user', content: '\u0800'.repeat(4000) }));
  const extra = { byok: null, messages };
  const response = await f.call('/v1/chat', extra);
  const held = spent(f.budget);
  assert.ok(held > 1);
  const frames = sse({ hosted: true });
  const terminal = frames.indexOf('event: message_delta');
  source.enqueue(encoder.encode(frames.slice(0, terminal)));
  await response.body.cancel();
  assert.equal(canceled, false);
  assert.equal(f.background.length, 1);
  if (known) source.enqueue(encoder.encode(frames.slice(terminal)));
  source.close();
  await Promise.all(f.background);
  assert.equal(spent(f.budget), known ? 1 : held);
  assert.equal(f.budget.object.committedTurnsForPersona(SID, personaId), known ? 1 : 0);
  if (known) await error(await f.call('/v1/chat', extra), 409, 'tour_reply_unavailable');
});

for (const known of [true, false]) test(`a disconnected hosted stream ${known ? 'settles terminal usage without EOF' : 'books the hold at its drain deadline'}`, async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const f = await setup(t, { STREAMING: 'true', ANTHROPIC_API_KEY: 'hosted-fixture' });
  let source;
  let canceled = false;
  t.mock.method(globalThis, 'fetch', async () => new Response(new ReadableStream({
    start(controller) { source = controller; },
    cancel() { canceled = true; },
  })));
  const messages = Array.from({ length: 6 }, () => ({ role: 'user', content: '\u0800'.repeat(4000) }));
  const response = await f.call('/v1/chat', { byok: null, messages });
  const held = spent(f.budget);
  assert.ok(held > 1);
  await response.body.cancel();
  let drained = false;
  void Promise.all(f.background).then(() => { drained = true; });
  t.mock.timers.tick(24_999);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(drained, false);
  assert.equal(canceled, false);
  if (known) source.enqueue(new TextEncoder().encode(sse({ hosted: true })));
  else t.mock.timers.tick(1);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(drained, true);
  assert.equal(canceled, true);
  assert.equal(spent(f.budget), known ? 1 : held);
  assert.equal(f.budget.object.committedTurnsForPersona(SID, personaId), known ? 1 : 0);
});

for (const [boundary, start, disconnectDelay, rollsBeforeCutoff, chargeNextDay] of [
  ['provider deadline only', '23:59:30', 0, false, true],
  ['provider deadline and cutoff', '23:59:45', 0, true, true],
  ['cutoff only', '23:58:55', 45_000, false, true],
  ['neither deadline', '23:58:55', 0, false, false],
]) test(`a disconnected hosted stream keeps its hold when ${boundary} crosses midnight`, async t => {
  const day = '2026-08-20';
  const nextDay = '2026-08-21';
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: new Date(`${day}T${start}Z`) });
  const f = await setup(t, { STREAMING: 'true', ANTHROPIC_API_KEY: 'hosted-fixture' });
  t.mock.method(globalThis, 'fetch', async () => new Response(new ReadableStream()));
  const response = await f.call('/v1/chat', { byok: null });
  assert.equal(response.status, 200);
  const held = spent(f.budget);
  assert.ok(held > 0);
  t.mock.timers.tick(disconnectDelay);
  await response.body.cancel();

  const opts = { pool: 'public', capPublicCents: 500, capDemoCents: 300, reserveCents: 500 };
  const reserveFullDay = () => f.budget.object.reserveOneShot('next-day-evaluation', opts);
  if (rollsBeforeCutoff) {
    t.mock.timers.tick(15_000);
    assert.equal((await reserveFullDay()).reason, 'cap_exceeded');
    t.mock.timers.tick(10_000);
  } else {
    t.mock.timers.tick(25_000);
  }
  await Promise.all(f.background);
  assert.equal(f.budget.object.core.nextHoldExpiry(), null);
  assert.equal(f.budget.object.committedTurnsForPersona(SID, personaId), 0);

  t.mock.timers.setTime(new Date(`${nextDay}T00:00:20Z`).valueOf());
  const result = await reserveFullDay();
  assert.equal(result.reason, chargeNextDay ? 'cap_exceeded' : undefined);
  assert.equal(spent(f.budget), chargeNextDay ? held : 500);
  assert.equal(f.budget.sql.exec('SELECT public_cents FROM closed_budget WHERE day=?', day).toArray()[0].public_cents, held);
});

for (const terminal of [
  '',
  'event: message_delta\ndata: {invalid json}\n\n',
  'data: {"type":"message_delta","delta":{"stop_reason":"end_turn"}}\n\n',
  'data: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":-1}}\n\n',
]) test(`a stale output sample cannot settle hosted usage with terminal delta ${JSON.stringify(terminal)}`, async t => {
  const f = await setup(t, { STREAMING: 'true', ANTHROPIC_API_KEY: 'hosted-fixture' });
  let held;
  t.mock.method(globalThis, 'fetch', async () => {
    held = spent(f.budget);
    const frames = sse({ hosted: true });
    return new Response(frames.slice(0, frames.indexOf('event: message_delta')) +
      'data: {"type":"message_delta","delta":{"stop_reason":null},"usage":{"output_tokens":1}}\n\n' +
      terminal + 'data: {"type":"message_stop"}\n\n');
  });
  const messages = Array.from({ length: 6 }, () => ({ role: 'user', content: '\u0800'.repeat(4000) }));
  await (await f.call('/v1/chat', { byok: null, messages })).text();
  assert.ok(held > 1);
  assert.equal(spent(f.budget), held);
});

for (const mode of ['json chat', 'streaming chat', 'evaluator']) test(`late ${mode} settlement releases carry after known prior-day completion`, async t => {
  const date = new Date('2026-08-20T23:59:59Z');
  t.mock.timers.enable({ apis: ['Date'], now: date });
  const streaming = mode === 'streaming chat';
  const evaluator = mode === 'evaluator';
  const f = await setup(t, { STREAMING: String(streaming), ANTHROPIC_API_KEY: 'hosted-fixture' });
  const target = evaluator ? 'settleOneShot' : 'settle';
  t.mock.method(f.budget.object, target, () => {
    t.mock.timers.setTime(date.valueOf() + 1_000);
    throw new Error('settlement RPC failed before commit');
  }, { times: 1 });
  t.mock.method(globalThis, 'fetch', async () => streaming ? new Response(sse({ hosted: true }))
    : upstream(evaluator ? JSON.stringify(critiqueCard()) : 'Hello client', true));

  const extra = evaluator
    ? { matter_id: critiqueMatter, deliverable_text: '\u0800'.repeat(17_000) }
    : { messages: Array.from({ length: 6 }, () => ({ role: 'user', content: '\u0800'.repeat(4000) })) };
  const response = await f.call(evaluator ? '/v1/critique' : '/v1/chat', { byok: null, ...extra });
  assert.equal(response.status, 200);
  const body = await response.text();
  if (streaming) assert.match(body, /event: done/);
  assert.equal(spent(f.budget), 0);
  const yesterday = f.budget.sql.exec("SELECT public_cents FROM closed_budget WHERE day='2026-08-20'").toArray()[0];
  assert.equal(yesterday.public_cents, evaluator ? 3 : 1);
});

for (const mode of ['chat', 'evaluator']) test(`hosted ${mode} warns when reported prompt usage exceeds the reserved bound`, async t => {
  const f = await setup(t, { ANTHROPIC_API_KEY: 'hosted-fixture' });
  const warn = t.mock.method(console, 'warn', () => {});
  t.mock.method(globalThis, 'fetch', async (_url, options) => Response.json({
    content: [{ type: 'text', text: mode === 'chat' ? 'Hello client' : JSON.stringify(critiqueCard()) }],
    usage: { input_tokens: 1, output_tokens: 25, cache_creation_input_tokens: Buffer.byteLength(options.body) + 1_024 },
    stop_reason: 'end_turn',
  }));
  const response = await f.call(mode === 'chat' ? '/v1/chat' : '/v1/critique', {
    byok: null, matter_id: mode === 'chat' ? persona.matter_id : critiqueMatter, deliverable_text: 'Synthetic submission',
  });
  assert.equal(response.status, 200);
  assert.deepEqual(warn.mock.calls.map(({ arguments: args }) => args), [['hosted_prompt_bound_exceeded']]);
});

test('the final tour turn has a distinct pending duplicate before it settles', async t => {
  const f = await setup(t, {ANTHROPIC_API_KEY: 'hosted-fixture', MAX_TURNS: '1'});
  const started = Promise.withResolvers(), finish = Promise.withResolvers();
  const transport = t.mock.method(globalThis, 'fetch', async () => {
    started.resolve();
    await finish.promise;
    return upstream('Final answer', true);
  });
  const first = f.call('/v1/chat', {byok: null});
  try {
    await started.promise;
    await error(await f.call('/v1/chat', {byok: null}), 409, 'tour_turn_pending');
  } finally {
    finish.resolve();
  }
  assert.equal((await first).status, 200);
  assert.equal(transport.mock.callCount(), 1);
});

test('a tour memo ID fences pending and settled copies across sessions without storing content', async t => {
  const f = await setup(t, {ANTHROPIC_API_KEY: 'hosted-fixture'});
  const replacement = await mintSession(SECRET, {tour: true});
  const started = Promise.withResolvers(), finish = Promise.withResolvers();
  const transport = t.mock.method(globalThis, 'fetch', async () => {
    if (transport.mock.callCount() === 0) {
      started.resolve();
      await finish.promise;
    }
    return upstream(JSON.stringify(memoCard()), true);
  });
  const input = {byok: null, deliverable_text: submission, request_id: crypto.randomUUID()};
  const send = extra => f.call('/v1/memo-assessment', {...input, ...extra});
  const first = send();
  try {
    await started.promise;
    const duplicate = await send({session_token: replacement.token});
    assert.equal(duplicate.status, 409);
    assert.deepEqual(await duplicate.json(), {
      error: {code: 'tour_feedback_pending', message: 'This memo is still being read.'},
      receipt: {state: 'pending'},
    });
  } finally {
    finish.resolve();
  }
  assert.equal((await first).status, 200);
  const replay = await send({session_token: replacement.token});
  assert.equal(replay.status, 409);
  const payload = await replay.json();
  assert.equal(payload.error.code, 'tour_feedback_unavailable');
  assert.deepEqual(payload.receipt, {state: 'completed'});
  assert.doesNotMatch(JSON.stringify(f.budget.sql.exec('SELECT * FROM tour_feedback_requests').toArray()), /Evidence for|supports this score/);
  assert.equal(transport.mock.callCount(), 1);
  assert.equal((await send({request_id: crypto.randomUUID(), deliverable_text: submission + ' Revised.'})).status, 200);
  assert.equal(transport.mock.callCount(), 2);
});
