import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyJob, jobFromTask, newCardForm, remFormFromTask, newRemForm, raiseDue, saveCard, saveReminder, schedCard, startJob } from './actions.ts';
import { tasks } from './mentions.ts';
import { Calc, type Garage, type Reminder } from './model.ts';
import { seed } from './seed.ts';

const T = '2026-11-27';
const g0 = () => raiseDue(seed('u1', T), T);
const job = (g: Garage) => g.reminders.find(r => r.manual)!;
const addJob = (g: Garage) => saveReminder(g, 'v1', { ...newRemForm(true), title: 'Swap to track wheels', notes: 'Torque to 100 Nm', labour: '40', priority: 'High', checklist: ['Jack points', 'Torque nuts'], parts: [{ name: 'Wheel nuts', partNo: 'WN-1', qty: 20 }], dueDate: T, repeatDays: '30', isCheck: true }, 'u1', T);

test('a saved job keeps its checklist and parts, and is never due', () => {
  const g = addJob(g0()), r = job(g);
  assert.deepEqual([r.dueDate, r.repeatDays, r.isCheck, r.labour, r.priority, r.checklist, r.parts?.length], ['', '', false, 40, 'High', ['Jack points', 'Torque nuts'], 1]);
  const c = new Calc(g, T), v = g.vehicles.find(x => x.id === 'v1')!;
  assert.equal(c.activeRems(v).some(x => x.r.id === r.id), false);
  assert.equal(c.dueFor(g.vehicles, true).some(x => x.kind === 'rem' && x.r.id === r.id), false);
  assert.equal(raiseDue(g, '2030-01-01').boards.v1.backlog.some(t => t.title === r.title), false, 'never raised, however late');
});

test('starting a saved job makes a task with everything it lists', () => {
  const g = addJob(g0()), r = job(g), out = startJob(g, r, 'u1', 'new1', T), t = tasks(out).find(x => x.task.id === 'new1')!;
  assert.deepEqual([t.col, t.task.title, t.task.priority, t.task.note, t.task.labour, t.task.est, t.task.checklist?.map(x => x.label), t.task.scheduleId], ['backlog', 'Swap to track wheels', 'High', 'Torque to 100 Nm', 40, 40, ['Jack points', 'Torque nuts'], undefined]);
  const ps = out.parts.filter(p => p.cardId === 'new1');
  assert.deepEqual(ps.map(p => [p.name, p.partNo, p.qty, p.status, p.src]), [['Wheel nuts', 'WN-1', 20, 'Needed', undefined]]);
  assert.ok(out.reminders.some(x => x.id === r.id && !x.done), 'the job stays to start again');
});

test('applyJob adds to a task without overwriting what it has', () => {
  const g = saveCard(g0(), 'v1', { ...newCardForm('backlog'), pid: 'p1', title: 'Wheels', note: 'Rear rubs', labour: '10' }, 'u1', T);
  const t = tasks(applyJob(g, 'v1', 'p1', job(addJob(g)))).find(x => x.task.id === 'p1')!.task;
  assert.deepEqual([t.note, t.labour], ['Rear rubs\n\nTorque to 100 Nm', 10]);
});

test('a schedule raises its card with its labour and priority', () => {
  const r = { id: 'r', vid: 'v1', title: 'Oil', dueDate: T, dueOdo: '', done: false, labour: 25, priority: 'High' } as Reminder, c = schedCard(r, null);
  assert.deepEqual([c.priority, c.labour, c.est], ['High', 25, 25]);
});

test('a task saved as a job keeps its parts but not its labour lines', () => {
  let g = saveCard(g0(), 'v1', { ...newCardForm('backlog'), pid: 'p1', title: 'Clutch bleed', note: 'Use DOT4', priority: 'Low', labour: '30', lane: 'repairs' }, 'u1', T);
  g = { ...g, parts: [...g.parts, { id: 'a', vid: 'v1', cardId: 'p1', name: 'DOT4 fluid', partNo: 'X1', vendor: '', qty: 1, unit: 'L', cost: 12, status: 'Needed', url: '' }, { id: 'b', vid: 'v1', cardId: 'p1', name: 'Labour', partNo: '', vendor: '', qty: 1, cost: 50, status: 'Needed', url: '' }] } as Garage;
  const t = tasks(g).find(x => x.task.id === 'p1')!.task, r = jobFromTask(g, 'v1', t, 'p1');
  assert.deepEqual([r.manual, r.title, r.notes, r.labour, r.priority, r.lane, r.parts], [true, 'Clutch bleed', 'Use DOT4', 30, 'Low', 'repairs', [{ name: 'DOT4 fluid', partNo: 'X1', qty: 1, unit: 'L' }]]);
});

test('a task as a new reminder: filled in from the task, not yet due, parts or checklist by kind', () => {
  let g = saveCard(g0(), 'v1', { ...newCardForm('backlog'), pid: 'p1', title: 'Clutch bleed', note: 'Use DOT4', priority: 'Low', labour: '30', lane: 'repairs' }, 'u1', T);
  g = { ...g, parts: [...g.parts, { id: 'a', vid: 'v1', cardId: 'p1', name: 'DOT4 fluid', partNo: 'X1', vendor: '', qty: 1, cost: 12, status: 'Needed', url: '' }] } as Garage;
  const t = tasks(g).find(x => x.task.id === 'p1')!.task, f = remFormFromTask(g, 'v1', t, 'p1');
  assert.deepEqual([f.id, f.manual, f.title, f.notes, f.labour, f.priority, f.dueDate, f.isCheck, f.parts.map(p => p.name)], [undefined, false, 'Clutch bleed', 'Use DOT4', '30', 'Low', '', false, ['DOT4 fluid']]);
  const n = saveReminder(g, 'v1', { ...f, repeatDays: '365' }, 'u1', T).reminders.at(-1)!;
  assert.deepEqual([n.title, n.manual, n.repeatDays, n.parts?.length], ['Clutch bleed', undefined, 365, 1]);
  const check = remFormFromTask(g0(), 'v1', { title: 'Pre-track check', note: '', priority: 'Medium', checklist: [{ id: 'c', label: 'Tyres', result: null }] }, 'none');
  assert.deepEqual([check.isCheck, check.checklist], [true, ['Tyres']]);
});
