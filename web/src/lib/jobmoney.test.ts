import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jobMoney } from './model.ts';

test('jobMoney splits spent, to go and unpriced', () => {
  const p = (o: object) => ({ cardId: 'a', qty: 1, cost: '', status: 'Bought', ...o }) as never;
  const r = jobMoney([p({ cost: 20, qty: 2 }), p({ cost: 50, status: 'Needed' }), p({}), p({ status: 'Not used' }), p({ cardId: 'b', cost: 99 })], [{ id: 'a', est: '100' } as never]);
  assert.deepEqual(r, { spent: 40, toGo: 60, unpriced: 1 });
  assert.equal(jobMoney([p({ cost: 150 })], [{ id: 'a', est: '100' } as never]).toGo, 0);
});
