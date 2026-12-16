import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolveAssessmentThresholdConfig } from '../src/assessment-config.js';

const instrument = JSON.parse(readFileSync(
  new URL('../../../data/curriculum/assessment-instrument.json', import.meta.url), 'utf8'
));
const page = readFileSync(
  new URL('../../../site/platform/chat/assessment.html', import.meta.url), 'utf8'
);

test('public feedback ships the same defaults as the Worker resolver', () => {
  const { ok, config } = resolveAssessmentThresholdConfig(undefined, instrument);
  assert.equal(ok, true);
  assert.match(page, new RegExp(`data-competence-score="${config.competence_score}"`));
  assert.match(page, new RegExp(`data-redo-eligible-below="${config.redo_eligible_below}"`));
});
