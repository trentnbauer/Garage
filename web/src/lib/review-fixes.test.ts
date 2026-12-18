// Fixes from the browser review of 18 Dec 2026.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newCardForm, remEditForm, saveReminder, newRemForm } from './actions.ts';
import { badCites, aiContext } from './ai.ts';
import { Calc, carDates, driveLimit, emptyBoard, inHand, type Part, type Reminder, type Task } from './model.ts';
import { seed } from './seed.ts';

const T = '2026-11-27';

test('changing a reminder’s interval moves its next due by the difference, unless the due was edited too', () => {
  const g = seed('u1', T), vid = g.vehicles[0].id;
  const r: Reminder = { id: 'sp', vid, title: 'Spark plugs', dueDate: '', dueOdo: 200000, repeatDist: 60000, repeatDays: '', isCheck: false, checklist: [], done: false };
  const g1 = { ...g, reminders: [...g.reminders, r] };
  const after = (f: ReturnType<typeof remEditForm>) => saveReminder(g1, vid, f, 'u1', T).reminders.find(x => x.id === 'sp')!;
  assert.equal(after({ ...remEditForm(r), repeatDist: '30000' }).dueOdo, 170000);
  assert.equal(after({ ...remEditForm(r), repeatDist: '30000', dueOdo: '150000' }).dueOdo, 150000); // edited by hand: kept
  const d: Reminder = { ...r, id: 'dd', dueOdo: '', repeatDist: '', dueDate: '2027-11-27', repeatDays: 730, lastDone: '2025-11-27' };
  const g2 = { ...g, reminders: [...g.reminders, d] };
  assert.equal(saveReminder(g2, vid, { ...remEditForm(d), repeatDays: '365' }, 'u1', T).reminders.find(x => x.id === 'dd')!.dueDate, '2026-11-27');
});

test('a reminder that repeats by distance alone is due by distance, not by a date left on it', () => {
  const g = seed('u1', T), v = g.vehicles[0], c = new Calc(g, T), odo = c.stats(v).odo;
  const r: Reminder = { id: 'vc', vid: v.id, title: 'Valve clearance', dueDate: '2025-01-01', dueOdo: odo + 5000, repeatDist: 20000, repeatDays: '', isCheck: false, checklist: [], done: false };
  assert.notEqual(c.remInfo(r, odo).rank, 0);
  const made = saveReminder(g, v.id, { ...newRemForm(), title: 'Valve clearance', repeatDist: '20000' }, 'u1', T).reminders.at(-1)!;
  assert.ok(!made.dueDate); // no date set…
  assert.equal(made.dueOdo, odo); // …due now by distance
});

test('moving an insurance reminder’s date moves the car’s, and only then', () => {
  const g = seed('u1', T), v = g.vehicles[0], r = g.reminders.find(x => x.vid === v.id && x.auto === 'ins')!;
  const moved = { ...g, reminders: g.reminders.map(x => (x.id === r.id ? { ...x, dueDate: '2027-04-01' } : x)) };
  assert.equal(carDates(g, moved).vehicles[0].insuranceRenewal, '2027-04-01');
  assert.equal(carDates(g, g), g);
});

test('board and job card count the same parts in hand', () => {
  const p = (status: Part['status']) => ({ status }) as Part;
  assert.equal(inHand([p('Needed'), p('Ordered'), p('In stock'), p('Installed'), p('Not used')]).length, 3);
});

test('the driving banner leads with the strictest limit, then the highest priority', () => {
  const t = (id: string, drive: Task['drive'], priority: Task['priority']) => ({ id, title: id, drive, priority }) as Task;
  const b = { ...emptyBoard(), backlog: [t('a', 'Around the block', 'Low'), t('b', 'Around the block', 'High')], next: [t('c', 'N/A', 'High')] };
  assert.equal(driveLimit(b)!.id, 'b');
  assert.equal(driveLimit({ ...b, progress: [t('d', 'Moving in garage', 'Low')] })!.id, 'd');
});

test('AI: the task’s fault details and typed updates are sent; bad page citations are flagged', () => {
  const g = seed('u1', T), c = new Calc(g, T);
  const f = { ...newCardForm('backlog'), title: 'Soft pedal', fault: { symptoms: 'Pedal sinks', conditions: ['After hard stops'], freq: 'often' as const, suspect: 'Master cylinder' },
    activity: [{ id: '1', at: '2026-11-20T10:00:00Z', kind: 'note' as const, text: 'x', by: 'u1', dtype: 'test' as const, test: { what: 'Pedal travel', reading: '60 mm', spec: '40 mm', verdict: 'high' as const } }] };
  const ctx = aiContext(c, g.vehicles[0].id, f);
  assert.match(ctx, /When it happens: After hard stops\nHow often: often\nOwner suspects: Master cylinder/);
  assert.match(ctx, /- 2026-11-20: \[Test\] Pedal travel = 60 mm \(spec 40 mm\) · high/);
  const pages = [{ page: 12, text: 'Caliper bolts 110 Nm.' }];
  assert.deepEqual(badCites('Torque the caliper bolts to 110 Nm (Manual p.12). Bleed with 1 L of fluid (Manual p.40).', pages), ['(Manual p.40)']);
  assert.deepEqual(badCites('Torque them to 95 Nm (Manual p.12).', pages), ['95 Nm']);
});
