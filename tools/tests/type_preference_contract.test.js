'use strict';

const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const { test } = require('node:test');

const source = fs.readFileSync(path.join(__dirname, '../../app/chat/type-preference.js'), 'utf8');

function boot(initial, search = '', frame = 'top', memoryOnly = false) {
  const values = new Map(Object.entries(initial || {}));
  const handlers = {};
  const classes = new Set();
  let storageAccesses = 0;
  let reloads = 0;
  const storage = {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, value); },
    removeItem(key) { values.delete(key); }
  };
  const context = {
    URLSearchParams,
    location: { search, reload() { reloads++; } },
    get localStorage() { storageAccesses++; return storage; },
    document: { currentScript: {hasAttribute: (name) => memoryOnly && name === 'data-type-memory'},
      documentElement: { classList: {
      contains(name) { return classes.has(name); },
      toggle(name, enabled) { if (enabled) classes.add(name); else classes.delete(name); }
    } } },
    addEventListener(name, handler) { handlers[name] = handler; }
  };
  context.window = context;
  context.parent = context;
  if (frame !== 'top') {
    context.frameElement = {
      matches(selector) { return frame === 'tour' && selector === '.demo-tour iframe.demo-screen'; }
    };
    context.parent = {};
    if (frame === 'cross-origin') {
      Object.defineProperty(context, 'frameElement', {get() { return null; }});
    }
  }
  vm.runInNewContext(source, context);
  return {
    values, classes, handlers, api: context.SonstengTypePreference,
    get storageAccesses() { return storageAccesses; },
    get reloads() { return reloads; }
  };
}

test('standalone pages migrate, persist and synchronize the preference', () => {
  const state = boot({ 'sonsteng-type-lg': '0', sonsteng_type_lg: '1' });
  assert(!state.classes.has('demo-embed'));
  assert(state.classes.has('type-lg'), 'enabled legacy preference wins a conflict');
  assert.strictEqual(state.values.get('sonsteng-type-lg'), '1');
  assert(!state.values.has('sonsteng_type_lg'), 'legacy key is removed after migration');

  let observed = null;
  state.api.subscribe(value => { observed = value; });
  state.api.set(false);
  assert.strictEqual(observed, false);
  assert(!state.classes.has('type-lg'));
  assert.strictEqual(state.values.get('sonsteng-type-lg'), '0');

  state.values.set('sonsteng-type-lg', '1');
  state.handlers.storage({ key: 'sonsteng-type-lg' });
  assert.strictEqual(observed, true, 'storage events synchronize open tabs');
  assert(state.classes.has('type-lg'));
});

test('embedded pages keep the type preference in memory without accessing storage', () => {
  const saved = { 'sonsteng-type-lg': '1', sonsteng_type_lg: '1' };
  const state = boot(saved, '?embed=1', 'tour');
  assert(state.classes.has('demo-embed'));
  assert.strictEqual(state.storageAccesses, 0, 'embed startup leaves storage untouched');
  assert.strictEqual(state.handlers.storage, undefined);
  assert.strictEqual(state.api.get(), false, 'the stored preference is ignored');

  const observed = [];
  state.api.subscribe(value => { observed.push(value); });
  state.api.set(true);
  assert(state.classes.has('type-lg'));
  assert.strictEqual(state.api.get(), true);
  state.api.set(false);
  assert(!state.classes.has('type-lg'));
  assert.deepStrictEqual(observed, [false, true, false]);
  assert.strictEqual(state.storageAccesses, 0, 'embed preference changes leave storage untouched');
  assert.deepStrictEqual(Object.fromEntries(state.values), saved);
});

test('embedded pages reload only when restored from the back-forward cache', () => {
  const state = boot({}, '?embed=1', 'tour');
  state.handlers.pageshow({ persisted: false });
  assert.strictEqual(state.reloads, 0);
  state.handlers.pageshow({ persisted: true });
  assert.strictEqual(state.reloads, 1);
});

for (const frame of ['top', 'ordinary', 'cross-origin']) {
  test(`tour query on a ${frame} page preserves the normal type preference`, () => {
    const state = boot({ 'sonsteng-type-lg': '1' }, '?embed=1&sample=1&watch=1', frame);
    assert(!state.classes.has('demo-embed'));
    assert(state.classes.has('type-lg'));
    assert(state.storageAccesses > 0);
  });
}

test('standalone Faculty pages keep the type toggle in memory', () => {
  const saved = { 'sonsteng-type-lg': '1' };
  const state = boot(saved, '', 'top', true);
  assert(!state.classes.has('demo-embed'));
  assert.equal(state.api.get(), false);
  state.api.set(true);
  assert.equal(state.api.get(), true);
  assert.equal(state.storageAccesses, 0);
  assert.deepEqual(Object.fromEntries(state.values), saved);
});

test('standalone Faculty pages reload only on a persisted pageshow', () => {
  const state = boot({}, '', 'top', true);
  state.handlers.pageshow?.({persisted: false});
  assert.equal(state.reloads, 0);
  state.handlers.pageshow?.({persisted: true});
  assert.equal(state.reloads, 1);
});
