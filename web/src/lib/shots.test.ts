import { test } from 'node:test';
import assert from 'node:assert/strict';
import { comparePair, type Shot } from './shots.ts';

test('compare pairs the nth before with the nth after, and needs both', () => {
  const s: Shot[] = [{ src: 'b1', phase: 'before' }, { src: 'b2', phase: 'before' }, { src: 'a1', phase: 'after' }, { src: 'x' }];
  assert.deepEqual(comparePair(s, 0)?.map(x => x.src), ['b1', 'a1']);
  assert.deepEqual(comparePair(s, 1)?.map(x => x.src), ['b2', 'a1']); // more befores than afters: the last after
  assert.deepEqual(comparePair(s, 2)?.map(x => x.src), ['b1', 'a1']);
  assert.equal(comparePair(s, 3), null); // untagged
  assert.equal(comparePair([{ src: 'b', phase: 'before' }], 0), null); // nothing to compare with
});

test('compare pairs a side with the same side first', () => {
  const s: Shot[] = [{ src: 'bL', phase: 'before', side: 'left' }, { src: 'bR', phase: 'before', side: 'right' }, { src: 'aR', phase: 'after', side: 'right' }, { src: 'aL', phase: 'after', side: 'left' }];
  assert.deepEqual(comparePair(s, 0)?.map(x => x.src), ['bL', 'aL']);
  assert.deepEqual(comparePair(s, 1)?.map(x => x.src), ['bR', 'aR']);
  assert.deepEqual(comparePair(s, 2)?.map(x => x.src), ['bR', 'aR']);
});
