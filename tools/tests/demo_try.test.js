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
