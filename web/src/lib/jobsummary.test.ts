import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jobSummaryPrompt, parseJobSummary } from './ai.ts';
import { suggestType } from './model.ts';

test('summary prompt labels entries and the reply maps refs back', () => {
  const a = (id: string, text: string, dtype?: string) => ({ id, at: '2026-12-05T10:00:00Z', kind: 'note', text, by: null, ...(dtype ? { dtype } : {}) }) as never;
  const { prompt, refs } = jobSummaryPrompt({ title: 'Brakes', note: 'Fade', activity: [a('x1', 'Caliper hot', 'observation'), { id: 'e', at: '2026-12-05T10:00:00Z', kind: 'event', text: 'Edited type', by: null }] }, [], [{ label: 'Related to', task: { title: 'Hoses', activity: [a('y1', 'Hose cracked')] } }]);
  assert.match(prompt, /\[E1\] .*observation: Caliper hot/);
  assert.match(prompt, /\[L1-1\] .*Hose cracked/);
  assert.doesNotMatch(prompt, /Edited type/);
  const s = parseJobSummary('Sure: {"cause":"Seized piston","evidence":[{"text":"Hot caliper","refs":["E1"]},"Bare line"],"ruledOut":[],"next":"Fit calipers"}', refs);
  assert.deepEqual(s, { cause: 'Seized piston', evidence: [{ text: 'Hot caliper', ref: 'x1' }, { text: 'Bare line' }], ruledOut: [], next: 'Fit calipers' });
  assert.equal(parseJobSummary('no json here', refs), null);
  assert.equal(parseJobSummary('{"cause":""}', refs), null);
});

test('suggestType reads simple words', () => {
  assert.equal(suggestType('Measured 11.2 V at the battery with the engine off'), 'test');
  assert.equal(suggestType('Rear caliper too hot to touch'), 'observation');
  assert.equal(suggestType('Replaced the slide pins'), 'repair');
  assert.equal(suggestType('Turned out the hose was collapsed'), 'result');
  assert.equal(suggestType('Ordered the calipers'), '');
  assert.equal(suggestType('Torqued to 65 Nm'), 'test');
});
