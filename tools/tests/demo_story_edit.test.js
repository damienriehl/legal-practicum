'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const {test} = require('node:test');
const vm = require('node:vm');

test('the editor opens canonical placeholders for a templated story', () => {
  const source = fs.readFileSync(require.resolve('../../app/editor/editor.js'), 'utf8');
  const html = 'Open below 6. The cap is 6.';
  const template = 'Open below {redo_eligible_below}. The cap is {rewrite_cap}.';
  const element = {
    textContent: html,
    hasAttribute: (name) => ['data-page-copy', 'data-copy-template'].includes(name),
    classList: {add() {}, remove() {}},
    blur() {},
    removeAttribute() {},
  };
  const state = {state: 'idle', originalText: template, originalHtml: html, el: element};
  const context = vm.createContext({
    s: state, ST: {IDLE: 'idle', EDITING: 'editing'},
    uuid: () => 'test-id', setBlockText: (_block, text) => { element.textContent = text; },
    hideNote() {}, hideReauth() {}, reconcileDraft() {}, showBar() {}, log() {},
    active: () => state, setLocalStatus() {}, hideBar() {}, hidePreview() {},
    restoreOriginal: () => { element.textContent = html; },
  });
  vm.runInContext(source.slice(source.indexOf('  function enterEdit(s)'),
    source.indexOf('  /* ---------- AUTO-SAVE scheduling')), context);
  vm.runInContext(source.slice(source.indexOf('  function finishEditing()'),
    source.indexOf('  function hidePreview()')), context);
  context.enterEdit(state);
  assert.equal(element.textContent, template);
  assert.equal(state.editBaseline, template);
  context.finishEditing();
  assert.equal(element.textContent, html);
});
