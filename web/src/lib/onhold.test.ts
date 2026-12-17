import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// The board once moved ready tasks out of On hold on every render, undoing manual moves.
// Automatic moves belong in setPartStatus; Board only moves cards as the signed-in user.
test('the board never moves a task by itself', () => {
  const src = readFileSync(new URL('../screens/Board.tsx', import.meta.url), 'utf8');
  const calls = src.match(/moveCard\(.*/g) || [];
  assert.ok(calls.length);
  for (const c of calls) assert.match(c, /me\.id/);
});
