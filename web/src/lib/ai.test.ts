import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newCardForm } from './actions.ts';
import { aiContext, aiPrompt, aiSummaryPrompt, idleChats, putSummary } from './ai.ts';
import { Calc } from './model.ts';
import { seed } from './seed.ts';

test('AI context: car, task and specs always; history and notes follow the admin switches', () => {
  const g = seed('u1', '2026-11-27');
  const f = { ...newCardForm('backlog'), title: 'Squeaky brakes', note: 'Front left squeals' };
  const on = aiContext(new Calc({ ...g, ai: { enabled: true, provider: 'anthropic', model: '', baseUrl: '', shareSpecs: true, shareHistory: true, shareNotes: false, shareManual: true, hasKey: true } }, '2026-11-27'), 'v1', f);
  assert.match(on, /^Car: \d{4} /);
  assert.match(on, /Task: Squeaky brakes\nArea: .* · Status: Backlog/);
  assert.match(on, /Description: Front left squeals/);
  assert.match(on, /Recent service history:/);
  assert.match(on, /Torque specs · /);
  const off = aiContext(new Calc({ ...g, ai: { enabled: true, provider: 'anthropic', model: '', baseUrl: '', shareSpecs: false, shareHistory: false, shareNotes: false, shareManual: true, hasKey: true } }, '2026-11-27'), 'v1', f);
  assert.doesNotMatch(off, /Recent service history|Torque specs/);
  assert.equal(aiPrompt('ctx', [{ role: 'user', text: 'a' }, { role: 'ai', text: 'b' }], 'c'), '--- CAR AND TASK ---\nctx\n--- END ---\n\nOwner: a\n\nYou: b\n\nOwner: c\n\nYou:');
});

test('AI context leaves out saved AI answers, so the AI does not treat its own guesses as evidence', () => {
  const g = seed('u1', '2026-11-27');
  const at = '2026-11-27T10:00:00Z';
  const f = { ...newCardForm('backlog'), title: 'Rough idle', activity: [
    { id: 'a', at, kind: 'note' as const, text: 'Idles at 600 rpm when warm', by: 'u1', dtype: 'observation' as const },
    { id: 'b', at, kind: 'note' as const, text: 'Asked: why?\n\nProbably a vacuum leak', by: 'u1', dtype: 'ai' as const },
  ] };
  const ctx = aiContext(new Calc({ ...g, ai: { enabled: true, provider: 'anthropic', model: '', baseUrl: '', shareSpecs: false, shareHistory: false, shareNotes: false, shareManual: false, hasKey: true } }, '2026-11-27'), 'v1', f);
  assert.match(ctx, /Idles at 600 rpm when warm/);
  assert.doesNotMatch(ctx, /vacuum leak/);
});

test('Summary prompt carries the task and the whole chat', () => {
  const p = aiSummaryPrompt('Rough idle', [{ role: 'user', text: 'Why does it idle low?' }, { role: 'ai', text: 'Check for a vacuum leak.' }]);
  assert.match(p, /"Rough idle"/);
  assert.match(p, /Owner: Why does it idle low\?\n\nAssistant: Check for a vacuum leak\.\n\nSummary:$/);
});

test('Ask AI chats are summarised once idle an hour, and not if the chat moved on', () => {
  const g = structuredClone(seed());
  const [vid, b] = Object.entries(g.boards)[0], t = Object.values(b).flat()[0];
  const at = '2026-01-01T10:00:00.000Z', chat = [{ role: 'user' as const, text: 'Why the misfire?' }, { role: 'ai' as const, text: 'Check the coils.' }];
  t.activity = [...(t.activity || []), { id: 'c1', at, kind: 'note', text: 'Why the misfire?', by: null, dtype: 'ai', chat, chatAt: at, summed: false }];
  assert.equal(idleChats(g, Date.parse(at) + 59 * 60_000).length, 0);
  const [c] = idleChats(g, Date.parse(at) + 60 * 60_000);
  assert.deepEqual([c.vid, c.id, c.title, c.chat], [vid, 'c1', t.title, chat]);
  const out = putSummary(g, c, 'Misfire; check coils.'), a = Object.values(out.boards[vid]).flat().find(x => x.id === t.id)!.activity!.find(x => x.id === 'c1')!;
  assert.deepEqual([a.text, a.summed], ['Misfire; check coils.', true]);
  assert.equal(idleChats(out, Date.now()).length, 0);
  const moved = structuredClone(g);
  Object.values(moved.boards[vid]).flat().find(x => x.id === t.id)!.activity!.find(x => x.id === 'c1')!.chatAt = '2026-01-01T10:30:00.000Z';
  assert.equal(putSummary(moved, c, 'stale'), moved);
});
