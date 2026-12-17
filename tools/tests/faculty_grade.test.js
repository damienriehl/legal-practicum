'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {test} = require('node:test');
const vm = require('node:vm');

const instrument = require('../../data/curriculum/assessment-instrument.json').content;
const sourcePath = path.join(__dirname, '../../app/demo/faculty-grade.js');

function scoreChange(...args) {
  const module = {exports: {}};
  vm.runInNewContext(fs.readFileSync(sourcePath, 'utf8'), {module});
  return JSON.parse(JSON.stringify(module.exports.scoreChange(...args)));
}

test('crossing each configured threshold changes only the relevant grade state', () => {
  const {default_competence_score: competence, default_redo_eligible_below: redoBelow} = instrument.thresholds;
  const rules = {competence, redoBelow};
  for (const score of new Set([competence - 1, competence, redoBelow - 1, redoBelow])) {
    assert.deepEqual(scoreChange(score, rules), {
      competent: score >= competence,
      rewriteOpen: score < redoBelow,
    });
  }
  assert.deepEqual(scoreChange(instrument.scale.minimum, {
    competence: instrument.scale.minimum, redoBelow: instrument.scale.minimum,
  }), {competent: true, rewriteOpen: false});
});

test('the rewrite cap refuses a higher score and allows the cap itself', () => {
  const maximum = instrument.scale.maximum;
  const cap = maximum - 1;
  const rules = {cap, competence: instrument.thresholds.default_competence_score,
    redoBelow: instrument.thresholds.default_redo_eligible_below};
  assert.equal(scoreChange(maximum, rules), null);
  assert.deepEqual(scoreChange(cap, rules), {
    competent: cap >= rules.competence,
    rewriteOpen: cap < rules.redoBelow,
  });
  assert(scoreChange(maximum, {...rules, cap: undefined}));
});
