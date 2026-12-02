import { test } from 'node:test';
import assert from 'node:assert/strict';
import { merge } from './merge.ts';

test('keeps both tabs’ edits', () => {
  const base = { settings: { units: 'km', accent: '' }, records: [{ id: 'a', title: 'A' }, { id: 'b', title: 'B' }], boards: { v1: { backlog: [{ id: 'c', title: 'C' }] } } };
  const mine = { ...base, records: [{ id: 'a', title: 'A2' }, base.records[1], { id: 'n', title: 'mine' }], boards: { v1: { backlog: [] } } };
  const theirs = { ...base, settings: { units: 'mi', accent: '' }, records: [{ id: 't', title: 'theirs' }, ...base.records.filter(r => r.id !== 'b')] };
  assert.deepEqual(merge(base, mine, theirs), {
    settings: { units: 'mi', accent: '' },
    records: [{ id: 't', title: 'theirs' }, { id: 'a', title: 'A2' }, { id: 'n', title: 'mine' }],
    boards: { v1: { backlog: [] } },
  });
});

test('no local change takes theirs; both changed one value: mine wins', () => {
  const base = { a: 1 }, theirs = { a: 2 };
  assert.equal(merge(base, base, theirs), theirs);
  assert.deepEqual(merge(base, { a: 3 }, theirs), { a: 3 });
});
