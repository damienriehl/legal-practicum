'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {test} = require('node:test');
const vm = require('node:vm');

const sample = require('../../data/demo/halvard-sample.json').oral_assessment;
const scale = require('../../data/curriculum/assessment-instrument.json').content.scale;
const scores = Object.values(sample.sections).map(String);

function oralTotal(input) {
  const module = {exports: {}};
  const source = fs.readFileSync(path.join(__dirname, '../../app/demo/faculty-oral.js'), 'utf8');
  vm.runInNewContext(source, {module});
  return module.exports.oralTotal(input);
}

test('all selected oral scores contribute to the total', () => {
  assert.equal(oralTotal(scores), sample.point_total);
  assert.equal(oralTotal(scores.map(() => String(scale.maximum))), scores.length * scale.maximum);
});

test('one cleared score leaves the oral total incomplete', () => {
  assert.equal(oralTotal(scores.map((score, i) => i === 2 ? '' : score)), null);
});
