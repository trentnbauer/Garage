import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mentions, mentionText } from './mentions.ts';
import type { Garage } from './model.ts';

test('selected diagnosis mentions distinguish users with the same name and keep task links and legacy mentions', () => {
  const garage = {
    users: [{ id: 'alex1', name: 'Alex' }, { id: 'alex2', name: 'Alex' }, { id: 'removed', name: 'Removed', removed: true }],
    boards: { car: { backlog: [{ id: 'task1', title: 'Trace steering leak' }] } },
  } as unknown as Garage;
  const text = 'Ask @user:alex2 about @task1. Thanks @Alex. Skip @user:removed.';
  const matches = mentions(text, garage);
  assert.deepEqual(matches.map(m => [m.user, m.task?.task.id]), [['alex2', undefined], [undefined, 'task1'], ['alex1', undefined]]);
  assert.equal(mentionText(text, garage), 'Ask @Alex about @Trace steering leak. Thanks @Alex. Skip @user:removed.');
});
