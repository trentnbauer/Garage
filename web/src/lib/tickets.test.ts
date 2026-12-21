import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blockers, linkedSteps, tickStep, deleteCard, fileInbox, fileMail, linksOf, newCardForm, numberTasks, raiseDue, saveCard, setLink } from './actions.ts';
import { mentions, tasks } from './mentions.ts';
import { seed } from './seed.ts';
import type { Garage, Task } from './model.ts';

const T = '2026-11-27';
const all = (g: Garage) => tasks(g).map(x => x.task);
const byTitle = (g: Garage, t: string) => all(g).find(x => x.title === t)!;
const add = (g: Garage, title: string) => saveCard(g, 'v1', { ...newCardForm('backlog'), title }, 'u1', T);

test('every task gets its own number, oldest first, and a deleted number is never given out again', () => {
  const g = raiseDue(seed('u1', T), T), nums = all(g).map(t => t.num!);
  assert.ok(nums.every(n => Number.isInteger(n) && n > 0));
  assert.equal(new Set(nums).size, nums.length);
  assert.equal(g.settings.taskSeq, Math.max(...nums));
  assert.equal(numberTasks(g), g, 'nothing to do: the same object back');
  const g2 = raiseDue(add(g, 'Fit tow bar'), T), tow = byTitle(g2, 'Fit tow bar');
  assert.equal(tow.num, g.settings.taskSeq! + 1);
  const g3 = raiseDue(add(deleteCard(g2, 'v1', tow.id), 'Fit roof racks'), T);
  assert.equal(byTitle(g3, 'Fit roof racks').num, tow.num! + 1);
});

test('two tasks given the same number at once: the older keeps it, the newer gets the next', () => {
  const g = raiseDue(seed('u1', T), T), [a, b] = all(g);
  const clash = (t: Task): Task => (t.id === b.id ? { ...t, num: a.num } : t);
  const bad = { ...g, boards: Object.fromEntries(Object.entries(g.boards).map(([v, bd]) => [v, Object.fromEntries(Object.entries(bd).map(([k, l]) => [k, (l as Task[]).map(clash)]))])) } as Garage;
  const fixed = numberTasks(bad), older = [a, b].sort((x, y) => (x.createdAt || '').localeCompare(y.createdAt || '') || x.id.localeCompare(y.id))[0];
  const nums = all(fixed).map(t => t.num);
  assert.equal(new Set(nums).size, nums.length);
  assert.equal(all(fixed).find(t => t.id === older.id)!.num, a.num);
});

test('#12 in a note refers to task 12', () => {
  const g = raiseDue(seed('u1', T), T), t = all(g)[0];
  const m = mentions(`Same leak as #${t.num}. Not #${t.num}0 or a#${t.num}.`, g);
  assert.deepEqual(m.map(x => [x.task?.task.id, x.label]), [[t.id, '#' + t.num]]);
});

test('linking tasks: shown from both sides, an open blocker blocks, unlinking removes it', () => {
  let g = raiseDue(add(add(seed('u1', T), 'Rebuild engine'), 'Order head gasket'), T);
  const eng = byTitle(g, 'Rebuild engine'), gasket = byTitle(g, 'Order head gasket');
  g = setLink(g, eng.id, gasket.id, 'blockedBy', 'u1');
  assert.deepEqual(linksOf(g, eng.id).map(x => [x.label, x.other.task.id]), [['Blocked by', gasket.id]]);
  assert.deepEqual(linksOf(g, gasket.id).map(x => [x.label, x.other.task.id]), [['Blocks', eng.id]]);
  assert.deepEqual(blockers(g, eng.id).map(t => t.id), [gasket.id]);
  assert.deepEqual(blockers(g, gasket.id), []);
  assert.match(byTitle(g, 'Order head gasket').activity!.at(-1)!.text, /^Linked: blocks #\d+ Rebuild engine$/);
  // One link per pair: relinking from the other side replaces it.
  g = setLink(g, gasket.id, eng.id, 'related', 'u1');
  assert.deepEqual(linksOf(g, eng.id).map(x => x.label), ['Related to']);
  assert.deepEqual(blockers(g, eng.id), []);
  g = setLink(g, eng.id, gasket.id, null, 'u1');
  assert.deepEqual(linksOf(g, eng.id), []);
  assert.equal(setLink(g, eng.id, eng.id, 'related', 'u1'), g, 'a task can’t link to itself');
  // A deleted task's link is left out.
  g = setLink(g, eng.id, gasket.id, 'parent', 'u1');
  assert.deepEqual(linksOf(deleteCard(g, 'v1', gasket.id), eng.id), []);
});

test('combined checklist: open sub-tasks and blockers with steps, ticked on their own job', () => {
  const steps = (g: Garage, t: string) => saveCard(g, 'v1', { ...newCardForm('backlog'), title: t, checklist: [{ id: t + '1', label: 'Fit ' + t, result: null }] }, 'u1', T);
  let g = steps(steps(steps(add(seed('u1', T), 'Brakes'), 'Hoses'), 'Shoes'), 'Wipers');
  const [b, h, s, w] = ['Brakes', 'Hoses', 'Shoes', 'Wipers'].map(t => byTitle(g, t));
  g = setLink(g, b.id, h.id, 'blockedBy', 'u1');
  g = setLink(g, s.id, b.id, 'parent', 'u1'); // Shoes is a sub-task of Brakes
  g = setLink(g, b.id, w.id, 'related', 'u1');
  assert.deepEqual(linkedSteps(g, b.id, 'v1').map(x => x.task.title).sort(), ['Hoses', 'Shoes']);
  assert.deepEqual(linkedSteps(g, h.id, 'v1'), [], 'the blocked job isn’t pulled into its blocker');
  g = tickStep(g, h.id, 'Hoses1', 'u1');
  assert.equal(byTitle(g, 'Hoses').checklist![0].result, 'pass');
  assert.equal(byTitle(g, 'Hoses').activity!.at(-1)!.text, 'Ticked step “Fit Hoses”');
  assert.equal(byTitle(g, 'Hoses').doneAt, undefined, 'ticking every step completes nothing');
  assert.equal(byTitle(tickStep(g, h.id, 'Hoses1', 'u1'), 'Hoses').checklist![0].result, null, 'ticking again unticks');
});

test('emailed paperwork: to the numbered task, else the inbox, then filed from there', () => {
  const g = raiseDue(seed('u1', T), T), t = all(g)[0], f = { id: 'f1', name: 'r.pdf', type: 'application/pdf', size: 1, src: '/api/files/f1', at: T };
  const a = fileMail(g, { by: 'u1', subject: 'Pads #' + t.num, files: [f] }, t.num!);
  assert.deepEqual([byTitle(a, t.title).files?.at(-1)?.id, byTitle(a, t.title).activity?.at(-1)?.text, a.inbox], ['f1', 'Emailed in: Pads #' + t.num, undefined]);
  const b = fileMail(g, { by: 'u1', subject: 'Fuel', files: [f] }, 99999);
  assert.equal(b.inbox!.length, 1);
  const item = b.inbox![0].id, c = fileInbox(b, item, { task: t.id }, 'u1', T);
  assert.deepEqual([c.inbox, byTitle(c, t.title).files?.at(-1)?.id], [[], 'f1']);
  const d = fileInbox(b, item, { vid: 'v1', pid: 'new1' }, 'u1', T), nt = all(d).find(x => x.id === 'new1')!;
  assert.deepEqual([nt.title, nt.files?.map(x => x.id), d.inbox], ['Fuel', ['f1'], []]);
  assert.equal(fileInbox(b, item, { task: 'gone' }, 'u1', T), b, 'a deleted task: the item stays in the inbox');
});
