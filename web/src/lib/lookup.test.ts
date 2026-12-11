import assert from 'node:assert/strict';
import { test } from 'node:test';
import { filterLookup } from './lookup.ts';

const items = [{ value: 'a', label: 'Replace brake pads', detail: '#12 · Ute · Next' }, { value: 'b', label: 'Oil change', detail: '#3 · Corolla · Done' }];

test('lookup matches label and detail words in any order and case', () => {
  assert.deepEqual(filterLookup(items, 'ute BRAKE').map(i => i.value), ['a']);
  assert.deepEqual(filterLookup(items, '#3').map(i => i.value), ['b']);
});

test('lookup lists everything for an empty query and nothing for a miss', () => {
  assert.equal(filterLookup(items, '  ').length, 2);
  assert.deepEqual(filterLookup(items, 'tyres'), []);
});
