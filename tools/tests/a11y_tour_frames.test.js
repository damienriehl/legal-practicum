'use strict';

const assert = require('node:assert/strict');
const {test} = require('node:test');
const {AUDIT, auditTourFrames} = require('../a11y_audit.js');

test('the tour audit checks both framed documents in each type mode', async () => {
  for (const mode of ['baseline', 'large']) {
    const checks = [];
    const makeFrame = (url, findings) => ({
      url: () => url,
      waitForFunction: async (_condition, _options, large) => {
        assert.equal(large, mode === 'large');
      },
      evaluate: async (audit) => {
        if (audit !== AUDIT) return;
        checks.push(url);
        return findings;
      },
    });
    const finding = {level: 'FAIL', check: 'accessible-name'};
    const frames = [makeFrame('hours', []), makeFrame('record', [finding])];
    const page = {$$: async (selector) => {
      assert.equal(selector, 'iframe.demo-screen');
      return frames.map((frame) => ({contentFrame: async () => frame}));
    }};
    assert.deepEqual(await auditTourFrames(page, mode), [
      {url: 'hours', findings: []}, {url: 'record', findings: [finding]},
    ]);
    assert.deepEqual(checks, ['hours', 'record']);
  }
});

function auditElement(element) {
  const vm = require('node:vm');
  const dom = {
    querySelectorAll: (selector) => {
      if (selector === 'body *') return [element];
      if (selector.startsWith('a[href]')) return element.tagName === 'INPUT' ? [element] : [];
      return [];
    },
    querySelector: () => null,
    documentElement: {getAttribute: () => 'en'},
    title: 'Audit fixture',
  };
  const el = {
    getAttribute: () => null,
    closest: () => null,
    classList: {contains: () => false},
    getBoundingClientRect: () => ({width: 200, height: 32}),
    ...element,
  };
  element = el;
  return vm.runInNewContext('(' + AUDIT.toString() + ')()', {
    document: dom,
    getComputedStyle: () => ({display: 'block', visibility: 'visible', opacity: '1',
      fontSize: '12px', fontWeight: '400', ...element.style}),
  });
}

test('wrapped hours fields use their native label association', () => {
  const findings = auditElement({tagName: 'INPUT', childNodes: [],
    labels: [{textContent: 'Narrative'}]});
  assert(!findings.some(({check}) => check === 'accessible-name'));
});

for (const [selector, background] of [
  ['.chat-head .who .role', 'paper'], ['.sample-banner__status', 'surface-inset'],
]) {
  test(`${selector} meets contrast on the current tour surface`, () => {
    const fs = require('node:fs');
    const chatCSS = fs.readFileSync(require.resolve('../../app/chat/chat.js'), 'utf8');
    const theme = fs.readFileSync(require.resolve('../../site/platform/assets/theme.css'), 'utf8');
    function rgb(token) {
      const [, hex] = theme.match(new RegExp(`--${token}:#([0-9a-f]{6});`));
      return 'rgb(' + hex.match(/../g).map((byte) => parseInt(byte, 16)).join(', ') + ')';
    }
    const rule = chatCSS.split("'" + selector + '{')[1].split('}')[0];
    const token = rule.match(/(?:^|;)color:var\(--([\w-]+)\)/)[1];
    const findings = auditElement({
      nodeType: 1, tagName: 'SPAN', childNodes: [{nodeType: 3, nodeValue: 'Sample status'}],
      style: {color: rgb(token), backgroundColor: rgb(background)},
    });
    assert.deepEqual(Array.from(findings).filter(({check}) => check === 'text-contrast'), [], selector);
  });
}
