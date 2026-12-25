import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addVehicle, cardForm, snapSave, undoSave, logForm, relinkParts, newCardForm, raiseDue, remForm, rollReminder, linkReminder, schedParts, takeFromShelf, newRemForm, saveReminder, saveCard, saveRecord, setOdometer, setPartStatus, skipCard, snoozeCard, linkBack, addToTask, partsToSettle, numberTasks, bulkEdit, looksLike, type RecForm } from './actions.ts';
import { seed } from './seed.ts';
import { merge } from './merge.ts';
import { areaOf, Calc, emptyBoard, type Garage, laneOf, recTypeFor, type Reminder, remHistory } from './model.ts';

const T = '2026-11-27';
const g0 = seed('u1', T);
const ok = (r: ReturnType<typeof saveRecord>): Garage => { if ('odoErr' in r) throw new Error(r.odoErr); return r.g; };

test('logging a service: cost from parts + labour, odometer moves up, reminder rolls forward', () => {
  const coolant = g0.reminders.find(r => r.vid === 'v1' && r.title === 'Coolant flush')!;
  const part = g0.parts.find(p => p.name === 'Coolant concentrate, 4 L')!; // 2 × $18
  const f: RecForm = { ...remForm(coolant, 128450, T), odo: '128500', usedParts: [part.id], labour: '20' };
  const g = ok(saveRecord(g0, 'v1', f, 'u1', T));
  const rec = g.records[0];
  assert.deepEqual([rec.title, rec.cost, rec.labour, rec.odo], ['Coolant flush', 56, 20, 128500]);
  assert.equal(g.vehicles[0].odometer, 128500);
  const r = g.reminders.find(x => x.id === coolant.id)!;
  assert.deepEqual([r.lastDone, r.dueDate], [T, '2028-11-27']);
  assert.equal(g.parts.find(p => p.id === part.id)!.status, 'Installed');
  assert.equal(g.log[0].text, 'completed "Coolant flush"');
});

test('a typed cost wins over the parts total', () => {
  const g = ok(saveRecord(g0, 'v1', { type: 'Service', date: T, title: 'Wash', odo: '128450', cost: '15', notes: '', costTouched: true, labour: '50' }, 'u1', T));
  assert.equal(g.records[0].cost, 15);
});

test('fixed-schedule reminders keep their dates; one-offs are completed', () => {
  const r: Reminder = { id: 'r', vid: 'v1', title: 'Rotate tyres', dueDate: '2026-10-01', dueOdo: 120000, repeatDays: 30, repeatDist: 5000, repeatFrom: 'fixed', done: false };
  const x = rollReminder(r, T, 128450);
  assert.deepEqual([x.dueDate, x.dueOdo], ['2026-11-30', 130000]);
  assert.equal(rollReminder({ ...r, repeatDays: '', repeatDist: '' }, T, 1).done, true);
});

test('renewing rego moves the expiry by the rego term', () => {
  const rego = g0.reminders.find(r => r.vid === 'v2' && r.auto === 'rego')!; // 6-month term, due 2026-12-08
  const g = ok(saveRecord(g0, 'v2', remForm(rego, 186200, T), 'u1', T));
  assert.equal(g.vehicles[1].regoExpiry, '2027-06-08');
  assert.equal(g.reminders.find(r => r.vid === 'v2' && r.auto === 'rego')!.dueDate, '2027-06-08');
});

test('fill-ups need an odometer at or above the last reading', () => {
  const f: RecForm = { type: 'Fuel', fuelMode: true, date: T, title: '91 octane', odo: '128000', cost: '50', gallons: '24', notes: '' };
  assert.ok('odoErr' in saveRecord(g0, 'v1', f, 'u1', T));
  assert.ok('odoErr' in saveRecord(g0, 'v1', { ...f, odo: '' }, 'u1', T));
  const g = ok(saveRecord(g0, 'v1', { ...f, odo: '128700', fuelBy: 'ppu', ppu: '2', driving: 'highway' }, 'u1', T));
  assert.deepEqual([g.records[0].gallons, g.records[0].cost, g.records[0].driving], [25, 50, 'highway']);
});

test('linking a service to a task moves the task to Done and installs its parts', () => {
  const sender = g0.boards.v1.progress.find(c => c.title === 'Fix fuel gauge sender')!;
  const g = ok(saveRecord(g0, 'v1', { type: 'Repair', date: T, title: 'Fuel sender', odo: '128450', cost: '', notes: '', linkTask: sender.id }, 'u1', T));
  assert.equal(g.boards.v1.done[0].id, sender.id);
  assert.equal(g.boards.v1.done[0].autoRec, g.records[0].id);
  assert.ok(g.parts.filter(p => p.cardId === sender.id).every(p => p.status === 'Installed'));
});

test('repair entries become the entry\'s actions; editing relinks its parts', () => {
  const sender = g0.boards.v1.progress.find(c => c.title === 'Fix fuel gauge sender')!;
  const repair = { id: 'a1', at: T, kind: 'note' as const, text: ' Replaced sender ', by: 'u1', dtype: 'repair' as const };
  const t = { ...sender, activity: [...(sender.activity || []), repair, { ...repair, id: 'a2', text: 'Smells of fuel', dtype: 'observation' as const }] };
  const f = logForm(g0, 'v1', t, 128450, T);
  assert.deepEqual(f.actions, ['Replaced sender']);
  const g = ok(saveRecord(g0, 'v1', { ...f, actions: [...f.actions!, '  '] }, 'u1', T)), rec = g.records[0];
  assert.deepEqual(rec.actions, ['Replaced sender']);
  const mine = g.parts.filter(p => p.recId === rec.id), spare = g.parts.find(p => p.vid === 'v1' && !p.recId)!;
  assert.ok(mine.length > 0);
  const parts = relinkParts(g, rec, [spare.id], [{ id: 'n1', name: 'Clamp', cost: '4' }], 'u1');
  assert.deepEqual(parts.filter(p => p.recId === rec.id).map(p => p.name).sort(), [spare.name, 'Clamp'].sort());
  assert.equal(parts.find(p => p.id === spare.id)!.status, 'Installed');
});

test('an inspection with failed items is logged, rolls, and adds one fix per failed item', () => {
  const pre = g0.reminders.find(r => r.title === 'Pre-track inspection')!;
  const f = { ...remForm(pre, 128450, T), result: 'fail' as const, checks: [{ text: 'Brake pads', state: 'fail' as const, note: 'under 3 mm' }, { text: 'Tyres', state: 'fail' as const }, { text: 'Fluids', state: 'pass' as const }] };
  const g = ok(saveRecord(g0, 'v1', f, 'u1', T));
  assert.deepEqual(g.boards.v1.backlog.slice(0, 2).map(c => [c.title, c.priority, c.sourceInspectionId]), [['Brake pads: under 3 mm', 'High', g.records[0].id], ['Tyres', 'High', g.records[0].id]]);
  assert.equal(g.records.length, g0.records.length + 1);
  assert.equal(g.records[0].type, 'Inspection');
  assert.notEqual(g.reminders.find(r => r.id === pre.id)!.lastDone, pre.lastDone);
});

test('due schedules raise one card each, once', () => {
  const g = raiseDue(g0, T);
  const raised = Object.values(g.boards.v1).flat().filter(c => c.scheduleId);
  const due = g0.reminders.filter(r => r.vid === 'v1' && !r.done && (i => i.rank === 0 || parseInt(i.pct) >= 90)(new Calc(g0, T).remInfo(r, new Calc(g0, T).stats(g0.vehicles[0]).odo)));
  assert.equal(raised.length, due.length);
  assert.ok(raised.length > 0);
  assert.equal(raiseDue(g, T), g); // nothing new: same object back
});

test('Done on a schedule card logs it, moves the card and rolls the schedule', () => {
  const g1 = raiseDue(g0, T), c = g1.boards.v1.backlog.find(x => x.scheduleId && x.type !== 'Inspection')!;
  const r0 = g1.reminders.find(r => r.id === c.scheduleId)!;
  const g = ok(saveRecord(g1, 'v1', logForm(g1, 'v1', c, 128450, T), 'u1', T));
  assert.equal(g.boards.v1.done[0].id, c.id);
  assert.equal(g.records[0].cardId, c.id);
  assert.notDeepEqual(g.reminders.find(r => r.id === r0.id), r0);
  assert.equal(raiseDue(g, T).boards.v1.backlog.filter(x => x.scheduleId === r0.id).length, 0);
});

test('Skip moves the schedule on with nothing logged; Snooze keeps the card', () => {
  const g1 = raiseDue(g0, T), c = g1.boards.v1.backlog.find(x => x.scheduleId)!;
  const s = snoozeCard(g1, 'v1', c.id, 'u1', T);
  assert.equal(s.boards.v1.backlog.find(x => x.id === c.id)!.snoozedUntil, '2026-12-04');
  assert.equal(raiseDue(s, T), s);
  const k = skipCard(g1, 'v1', c.id, 'u1', T);
  assert.equal(k.records.length, g1.records.length);
  assert.ok(!Object.values(k.boards.v1).flat().some(x => x.id === c.id));
  assert.equal(raiseDue(k, T).boards.v1.backlog.filter(x => x.scheduleId === c.scheduleId).length, 0);
});

test('new tasks: estimate is parts + labour; saving to Done logs it', () => {
  const f = { ...newCardForm('backlog'), title: 'Seat covers', labour: '40' };
  const g1 = { ...g0, parts: [...g0.parts, { id: 'p1', vid: 'v1', cardId: f.pid!, name: 'Covers', partNo: '', vendor: '', qty: 2, cost: 30 as const, status: 'Needed' as const, url: '' }] };
  const g = saveCard(g1, 'v1', f, 'u1', T);
  assert.deepEqual([g.boards.v1.backlog[0].title, g.boards.v1.backlog[0].est], ['Seat covers', 100]);
  const g2 = saveCard(g1, 'v1', { ...f, col: 'done' }, 'u1', T);
  assert.equal(g2.records[0].title, 'Seat covers');
});

test('a task assigned to a mechanic is logged as theirs when completed', () => {
  const g1 = { ...g0, settings: { ...g0.settings, mechanics: [{ id: 'm-dave', name: 'Dave' }] } };
  const f = { ...newCardForm('backlog'), title: 'Clutch', assignee: 'm-dave' };
  assert.equal(saveCard(g1, 'v1', { ...f, col: 'done' }, 'u1', T).records[0].by, 'm-dave');
  assert.equal(saveCard(g1, 'v1', { ...f, assignee: 'u2', col: 'done' }, 'u1', T).records[0].by, 'u1');
  const t = saveCard(g1, 'v1', f, 'u1', T).boards.v1.backlog[0];
  const lf = logForm(g1, 'v1', t, 1000, T);
  assert.deepEqual([lf.by, lf.where], ['m-dave', 'shop']);
});

test('ordering a part for a Backlog task moves it to On hold', () => {
  const roll = g0.parts.find(p => p.name === 'Sport roll bar')!;
  const { g, moved } = setPartStatus(g0, roll.id, 'Ordered', 'u1');
  assert.equal(moved, true);
  assert.equal(g.boards.v1.parts[0].title, 'Install roll bar');
});

test('the last part arriving moves the task from On hold back to Backlog', () => {
  const roll = g0.parts.find(p => p.name === 'Sport roll bar')!;
  let g = setPartStatus(g0, roll.id, 'Ordered', 'u1').g;
  for (const p of g.parts.filter(x => x.cardId === roll.cardId && x.id !== roll.id)) g = setPartStatus(g, p.id, 'In stock', 'u1').g;
  const r = setPartStatus(g, roll.id, 'In stock', 'u1');
  assert.equal(r.ready, true);
  assert.equal(r.g.boards.v1.backlog[0].title, 'Install roll bar');
  assert.ok(!r.g.boards.v1.parts.some(c => c.id === roll.cardId));
});

test('odometer only goes up; vehicles get a board and rego reminder', () => {
  assert.equal(setOdometer(g0, 'v1', 128450, '', '120000', 'u1', T), g0);
  assert.equal(setOdometer(g0, 'v1', 128450, '50', '', 'u1', T).vehicles[0].odometer, 128500);
  const { g, id } = addVehicle(g0, { year: '1999', make: 'Honda', model: 'Civic', nickname: '', usage: 'daily', plate: 'ek9 ', regoExpiry: '2027-02-01', odometer: '150000', purchasePrice: '' }, 'u1');
  assert.equal(g.vehicles.find(v => v.id === id)!.plate, 'EK9');
  assert.ok(g.boards[id] && g.reminders.some(r => r.vid === id && r.auto === 'rego'));
});

test('cards saved before areas keep their lane and history type', () => {
  const old = (type: string) => ({ id: 'x', title: 't', type, priority: 'Medium' as const, est: 0, note: '' });
  assert.deepEqual(['Repair', 'Maintenance', 'Upgrade', 'Bodywork', 'Electrical'].map(t => [laneOf(old(t)), areaOf(t), recTypeFor(old(t))]),
    [['repairs', 'General', 'Repair'], ['repairs', 'General', 'Repair'], ['mods', 'General', 'Upgrade'], ['mods', 'Paint, body & rust', 'Upgrade'], ['mods', 'Electrical', 'Upgrade']]);
  assert.equal(laneOf(old('Brakes')), 'repairs'); // a new area with no lane set
});

test('a service schedule with steps puts them on its card', () => {
  const g = raiseDue(g0, T), c = Object.values(g.boards.v1).flat().find(x => x.title === 'Brake fluid')!;
  assert.deepEqual(c.checklist!.map(x => [x.label, x.result]), [['Check brake pads', null], ['Check rotors', null], ['Flush fluid', null]]);
});

test('a reminder set from a history entry links to it and counts its repeat from it', () => {
  const g0 = seed(), rec = g0.records.find(r => r.type !== 'Fuel' && +r.odo > 0)!;
  const g = saveReminder(g0, rec.vid, { ...newRemForm(), title: 'Again', repeatDays: '30', repeatDist: '1000', recId: rec.id }, null);
  const rem = g.reminders.find(r => r.title === 'Again')!;
  assert.equal(g.records.find(r => r.id === rec.id)!.remId, rem.id);
  assert.equal(rem.lastDone, rec.date);
  assert.equal(rem.dueOdo, +rec.odo + 1000);
  assert.ok(rem.dueDate > rec.date);
  const typed = saveReminder(g0, rec.vid, { ...newRemForm(), title: 'Fixed', dueDate: '2030-01-01', repeatDays: '30', recId: rec.id }, null);
  assert.equal(typed.reminders.find(r => r.title === 'Fixed')!.dueDate, '2030-01-01');
});

test('ticking off a reminder with an existing entry links it and rolls the reminder, unless the entry is older', () => {
  const g0 = seed(), rec = g0.records.find(r => r.type !== 'Fuel' && +r.odo > 0)!;
  const rem: Reminder = { id: 'rx', vid: rec.vid, title: 'Trans flush', dueDate: '2000-01-01', dueOdo: '', repeatDays: 365, repeatDist: '', done: false, repeatFrom: 'done' };
  const g = linkReminder({ ...g0, reminders: [...g0.reminders, rem] }, rec.id, 'rx', null);
  assert.equal(g.records.find(r => r.id === rec.id)!.remId, 'rx');
  const x = g.reminders.find(r => r.id === 'rx')!;
  assert.equal(x.lastDone, rec.date);
  assert.ok(x.dueDate > rec.date);
  const later = linkReminder({ ...g0, reminders: [...g0.reminders, { ...rem, lastDone: '2999-01-01' }] }, rec.id, 'rx', null);
  assert.equal(later.reminders.find(r => r.id === 'rx')!.dueDate, '2000-01-01');
});

test('one entry can tick off several reminders', () => {
  const g0 = seed(), rec = g0.records.find(r => r.type !== 'Fuel' && +r.odo > 0)!;
  const mk = (id: string): Reminder => ({ id, vid: rec.vid, title: id, dueDate: '2000-01-01', dueOdo: '', repeatDays: 365, repeatDist: '', done: false, repeatFrom: 'done' });
  let g = linkReminder({ ...g0, reminders: [...g0.reminders, mk('ra'), mk('rb')] }, rec.id, 'ra', null);
  g = linkReminder(g, rec.id, 'rb', null);
  g = linkReminder(g, rec.id, 'rb', null);
  const r = g.records.find(x => x.id === rec.id)!;
  assert.deepEqual([r.remId, r.remIds], ['ra', ['rb']]);
  for (const id of ['ra', 'rb']) {
    const rem = g.reminders.find(x => x.id === id)!;
    assert.equal(rem.lastDone, rec.date);
    assert.ok(remHistory(g, rem).some(x => x.id === rec.id));
  }
});

test('a new reminder is overdue until it is first done', () => {
  const g0 = seed(), vid = g0.vehicles[0].id, T = '2026-12-04';
  const g = saveReminder(g0, vid, { ...newRemForm(), title: 'Fresh', repeatDays: '365' }, null, T);
  const r = g.reminders.find(x => x.title === 'Fresh')!;
  assert.equal(r.dueDate, T);
  const c = new Calc(g, T);
  assert.equal(c.remInfo(r, 0).rank, 0);
  assert.equal(rollReminder(r, T, 0).dueDate > T, true);
});

test('To-do drops schedule cards whose reminder is deleted, done or no longer due, but keeps started ones', () => {
  const mk = (id: string): Reminder => ({ id, vid: 'v1', title: id, dueDate: '2000-01-01', dueOdo: '', repeatDays: 365, repeatDist: '', done: false, repeatFrom: 'done' });
  const g1 = raiseDue({ ...g0, reminders: [...g0.reminders, mk('ra'), mk('rb')] }, T);
  const [a, b] = ['ra', 'rb'].map(id => g1.boards.v1.backlog.find(x => x.scheduleId === id)!);
  assert.ok(a && b);
  // deleted
  let g = raiseDue({ ...g1, reminders: g1.reminders.filter(r => r.id !== a.scheduleId) }, T);
  assert.ok(!Object.values(g.boards.v1).flat().some(x => x.id === a.id));
  // ticked off from History: no longer due, so its card goes and isn't raised again
  const rec = g1.records.find(r => r.vid === 'v1' && r.type !== 'Fuel')!;
  g = raiseDue(linkReminder({ ...g1, records: [...g1.records, { ...rec, id: 'new', date: T, odo: 128450 }] }, 'new', b.scheduleId!, null), T);
  assert.ok(!Object.values(g.boards.v1).flat().some(x => x.scheduleId === b.scheduleId));
  // a card someone moved to In progress stays even when its reminder is deleted
  const started = { ...g1, boards: { ...g1.boards, v1: { ...g1.boards.v1, backlog: g1.boards.v1.backlog.filter(x => x.id !== a.id), progress: [a, ...g1.boards.v1.progress] } } };
  g = raiseDue({ ...started, reminders: started.reminders.filter(r => r.id !== a.scheduleId) }, T);
  assert.ok(g.boards.v1.progress.some(x => x.id === a.id));
});

test('a service reminder\'s parts go onto its To-do card as Needed, and leave with an unused card', () => {
  const r: Reminder = { id: 'rp', vid: 'v1', title: 'Oil', dueDate: '2000-01-01', dueOdo: '', repeatDays: 182, repeatDist: '', done: false, repeatFrom: 'done', parts: [{ name: 'Oil filter', partNo: 'W610', qty: 1 }, { name: '5W-30', partNo: '', qty: 4 }] };
  const g = raiseDue({ ...g0, shelf: [], reminders: [...g0.reminders, r] }, T);
  const card = g.boards.v1.backlog.find(c => c.scheduleId === 'rp')!;
  const ps = g.parts.filter(p => p.cardId === card.id);
  assert.deepEqual(ps.map(p => [p.name, p.qty, p.status]), [['Oil filter', 1, 'Needed'], ['5W-30', 4, 'Needed']]);
  assert.equal(raiseDue(g, T), g); // not raised twice
  // one part was bought; then the reminder is deleted: the unbought part goes, the bought one stays, unlinked
  const g2 = raiseDue({ ...g, parts: g.parts.map(p => (p.id === ps[1].id ? { ...p, status: 'Ordered' as const } : p)), reminders: g.reminders.filter(x => x.id !== 'rp') }, T);
  assert.ok(!g2.parts.some(p => p.id === ps[0].id));
  assert.equal(g2.parts.find(p => p.id === ps[1].id)!.cardId, null);
  assert.equal(schedParts({ ...r, parts: [] }, 'x').length, 0);
});

test('saving a service drops its checklist; a check keeps it', () => {
  const f = { ...newRemForm(), title: 'S', checklist: ['a'], parts: [{ name: ' Filter ', partNo: '', qty: 0 }, { name: '', partNo: '', qty: 1 }] };
  const s = saveReminder(g0, 'v1', f, null, T).reminders.find(r => r.title === 'S')!;
  assert.deepEqual([s.checklist, s.parts], [[], [{ name: 'Filter', partNo: '', qty: 1 }]]);
  assert.deepEqual(saveReminder(g0, 'v1', { ...f, title: 'C', isCheck: true }, null, T).reminders.find(r => r.title === 'C')!.checklist, ['a']);
});

test('a task mentioned in another task gets one "Linked from" note', () => {
  const g = { users: [], boards: { a: { backlog: [{ id: 'taskA', title: 'A', activity: [] }] }, b: { next: [{ id: 'taskB', title: 'B', activity: [] }] } } } as unknown as Garage;
  const g2 = linkBack(g, 'taskB', 'Needs @taskA first. Not @taskB.', 'u1');
  assert.deepEqual(g2.boards.a.backlog[0].activity!.map(x => x.text), ['Linked from @taskB']);
  assert.equal(g2.boards.b.next[0].activity!.length, 0);
  assert.equal(linkBack(g2, 'taskB', '@taskA again', 'u1'), g2);
});

test('an entry marked not my cost keeps its cost but leaves the totals, and a task passes the mark on', () => {
  const total = (g: Garage) => new Calc(g, T).stats(g.vehicles[0]).total;
  const f: RecForm = { type: 'Service', title: 'Before I owned it', date: '2010-01-01', odo: '100', cost: '500', notes: '', notMine: true };
  const g = ok(saveRecord(g0, 'v1', f, 'u1', T));
  assert.equal(g.records[0].cost, 500);
  assert.equal(total(g), total(g0));

  const withCard = saveCard(g0, 'v1', { ...newCardForm('progress'), title: 'Old job', labour: '80', notMine: true }, 'u1', T);
  const card = withCard.boards.v1.progress.find(c => c.title === 'Old job')!;
  assert.equal(logForm(withCard, 'v1', card, 100, T).notMine, true);
  const done = saveCard(g0, 'v1', { ...newCardForm('done'), title: 'Old job', labour: '80', notMine: true }, 'u1', T);
  assert.equal(done.records[0].notMine, true);
  assert.equal(total(done), total(g0));
});

test('paperwork: a rego upload becomes the car\'s document and a history entry; emailed with #rego it files itself', async () => {
  const { addPaperwork, fileMail, paperKind } = await import('./actions.ts');
  const { seed } = await import('./seed.ts');
  const g0 = seed(), v = g0.vehicles[0], ref = (id: string) => ({ id, name: id + '.pdf', type: 'application/pdf', size: 1, src: '/f/' + id, at: '2026-01-01T00:00:00Z' });
  const a = addPaperwork(g0, v.id, 'rego', [ref('a')], 'u1', '2026-02-01');
  assert.equal(a.vehicles.find(x => x.id === v.id)!.docs!.find(d => d.kind === 'rego')!.id, 'a');
  const b = addPaperwork(a, v.id, 'rego', [ref('b')], 'u1', '2027-02-01');
  assert.equal(b.vehicles.find(x => x.id === v.id)!.docs!.filter(d => d.kind === 'rego').length, 1); // one current document
  const recs = b.records.filter(r => r.vid === v.id && r.type === 'Registration' && r.files?.length);
  assert.deepEqual(recs.map(r => r.files![0].id), ['a', 'b']); // both renewals stay in the history
  assert.equal(paperKind('Fwd: #Insurance for the Merc'), 'insurance'); assert.equal(paperKind('pads for #12'), null);
  const one = { ...g0, vehicles: [g0.vehicles[0]] }, mail = fileMail(one, { by: 'u1', subject: 'Policy #insurance', files: [ref('c')] }, null);
  assert.equal(mail.inbox?.length || 0, 0); assert.equal(mail.records.at(-1)!.type, 'Insurance');
  const two = fileMail(g0, { by: 'u1', subject: 'Policy #insurance', files: [ref('d')] }, null); // several cars, no plate: waits in the inbox, tagged
  assert.equal(two.inbox!.at(-1)!.kind, 'insurance');
});

test('a reminder takes its parts from the shelf when they are there, and puts them back if the job goes unused', () => {
  const r: Reminder = { id: 'rs', vid: 'v2', title: 'Oil', dueDate: '2000-01-01', dueOdo: '', repeatDays: 182, repeatDist: '', done: false, repeatFrom: 'done', parts: [{ name: 'Oil filter', partNo: 'HU 718/5x', qty: 1 }, { name: '5W-30', partNo: '', qty: 6 }] };
  const shelf = [{ id: 'mb', name: 'Mann oil filter', partNo: 'hu 718/5X', qty: 3, fits: 'Mercedes', at: '' }, { id: 'oil', name: '5W-30', partNo: '', qty: 5, fits: '', at: '' }];
  const g = raiseDue({ ...g0, shelf, reminders: [...g0.reminders, r] }, T);
  const card = g.boards.v2.backlog.find(c => c.scheduleId === 'rs')!, ps = g.parts.filter(p => p.cardId === card.id);
  assert.deepEqual(ps.map(p => [p.name, p.status, p.fromShelf]), [['Oil filter', 'In stock', 'mb'], ['5W-30', 'Needed', undefined]]); // 6 L wanted, 5 on the shelf: not taken
  assert.deepEqual(g.shelf.map(x => [x.id, x.qty]), [['mb', 2], ['oil', 5]]);
  const g2 = raiseDue({ ...g, reminders: g.reminders.filter(x => x.id !== 'rs') }, T);
  assert.deepEqual(g2.shelf.map(x => [x.id, x.qty]), [['mb', 3], ['oil', 5]]);
  assert.ok(!g2.parts.some(p => p.cardId === card.id));
  // by name only when the spare fits any car or names this one; the last one leaves the shelf
  const one = (fits: string, vid = 'v1') => takeFromShelf({ ...g0, shelf: [{ id: 's', name: 'Oil filter', partNo: '', qty: 1, fits, at: '' }] }, [{ id: 'p', vid, cardId: 'c', name: 'oil filter', partNo: '', vendor: '', qty: 1, cost: '', status: 'Needed', url: '' }]);
  assert.equal(one('').parts[0].status, 'In stock'); assert.deepEqual(one('').shelf, []);
  assert.equal(one('Mariner (MX-5)').parts[0].status, 'In stock');
  assert.equal(one('BMW E30', 'v1').parts[0].status, 'Needed');
});

test('finishing a job: not used stays on the job and in the car costs, never bought comes off, neither is in the entry', () => {
  const v = g0.vehicles[0], p = (id: string, cost: number, status: 'In stock' | 'Ordered' | 'Needed') => ({ id, vid: v.id, cardId: 'nu', name: id, partNo: '', vendor: '', qty: 1, cost, status, url: '', at: T });
  const f0 = { ...newCardForm('backlog'), pid: 'nu', title: 'Brakes' };
  let g = saveCard({ ...g0, parts: [...g0.parts, p('caliper', 200, 'Ordered'), p('kit', 150, 'In stock'), p('clip', 9, 'Needed')] }, v.id, f0, 'u1', T);
  const card = () => Object.values(g.boards[v.id]).flat().find(c => c.id === 'nu')!;
  const lf = logForm(g, v.id, card(), 128450, T);
  assert.deepEqual(partsToSettle(g, v.id, lf).map(x => x.id), ['caliper', 'kit', 'clip']);
  const before = new Calc(g, T).stats(v).total;
  g = ok(saveRecord(g, v.id, { ...lf, fates: { caliper: 'Installed', kit: 'Not used', clip: 'Never bought' } }, 'u1', T));
  const rec = g.records[0], st = (id: string) => g.parts.find(x => x.id === id);
  assert.equal(rec.cost, 200);
  assert.deepEqual([st('caliper')!.status, st('caliper')!.recId], ['Installed', rec.id]);
  assert.deepEqual([st('kit')!.status, st('kit')!.cardId, st('kit')!.recId], ['Not used', 'nu', undefined]);
  assert.equal(st('clip'), undefined);
  assert.equal(card().est, 350);
  assert.equal(new Calc(g, T).stats(v).total, before + 350);
  // Editing the finished task keeps the entry at what was used.
  const i = g.boards[v.id].done.findIndex(c => c.id === 'nu');
  const edited = saveCard(g, v.id, { ...f0, pid: undefined, id: 'nu', col: 'done', origCol: 'done', origIdx: i, logged: true, autoRec: rec.id }, 'u1', T);
  assert.equal(edited.records.find(r => r.id === rec.id)!.cost, 200);
});

test('all parts not used: the entry costs nothing for them', () => {
  const v = g0.vehicles[0];
  let g = saveCard({ ...g0, parts: [...g0.parts, { id: 'kit', vid: v.id, cardId: 'nu', name: 'kit', partNo: '', vendor: '', qty: 2, cost: 75, status: 'In stock', url: '' }] }, v.id, { ...newCardForm('backlog'), pid: 'nu', title: 'Brakes' }, 'u1', T);
  g = ok(saveRecord(g, v.id, { ...logForm(g, v.id, g.boards[v.id].backlog[0], 128450, T), fates: { kit: 'Not used' } }, 'u1', T));
  assert.equal(g.records[0].cost, 0);
});

test('a task takes a part from the parts list, or one of a spare from the shelf', () => {
  const g1 = { ...g0, shelf: [{ id: 's', name: 'Fuse', partNo: '', qty: 2, fits: '', at: T }], parts: [{ id: 'x', vid: 'v1', cardId: null, name: 'Filter', partNo: '', vendor: '', qty: 1, cost: 5, status: 'In stock' as const, url: '' }] };
  assert.equal(addToTask(g1, 'v1', 'c', { part: 'x' }, 'u1').parts[0].cardId, 'c');
  const g2 = addToTask(g1, 'v1', 'c', { spare: 's' }, 'u1');
  assert.equal(g2.shelf[0].qty, 1);
  assert.deepEqual([g2.parts[1].name, g2.parts[1].cardId, g2.parts[1].status], ['Fuse', 'c', 'In stock']);
  assert.equal(addToTask(g1, 'v1', 'c', { spare: 'nope' }, 'u1'), g1);
});

test('the same due job raised on two devices is one job after they sync', () => {
  const g = { ...g0, vehicles: [{ ...g0.vehicles[0], id: 'v' }], records: [], parts: [], shelf: [], boards: { v: emptyBoard() },
    reminders: [{ id: 'r', vid: 'v', title: 'Air filter', dueDate: '2026-11-01', dueOdo: '' as const, repeatDays: '' as const, repeatDist: '' as const, isCheck: false, checklist: [], notes: '', done: false, parts: [{ name: 'Filter', partNo: '', qty: 1, cost: 20 }] } as unknown as Reminder] };
  const synced = raiseDue(merge(g, raiseDue(g, T), raiseDue(g, T)), T);
  assert.equal(synced.boards.v.backlog.length, 1);
  assert.deepEqual(synced.parts.map(p => p.cardId), [synced.boards.v.backlog[0].id]);
  // A copy someone has written on is the one that stays.
  const two = merge(g, raiseDue(g, T), raiseDue(g, T)), last = two.boards.v.backlog[1];
  last.activity = [...last.activity!, { id: 'n', at: T, kind: 'note', text: 'mine', by: 'u1' }];
  assert.deepEqual(raiseDue(two, T).boards.v.backlog.map(t => t.id), [last.id]);
});

test('a part added from outside the task counts in the task cost', () => {
  const v = g0.vehicles[0];
  const g = saveCard(g0, v.id, { ...newCardForm('backlog'), pid: 'ct', title: 'Brakes', labour: '10' }, 'u1', T);
  const out = numberTasks({ ...g, parts: [...g.parts, { id: 'kit', vid: v.id, cardId: 'ct', name: 'kit', partNo: '', vendor: '', qty: 2, cost: 75, status: 'In stock', url: '' }] });
  assert.equal(out.boards[v.id].backlog.find(t => t.id === 'ct')!.est, 160);
  assert.equal(numberTasks(out), out);
});

test('bulk edit changes only the ticked open tasks, and can clear effort', () => {
  const v = g0.vehicles[0];
  let g = saveCard(g0, v.id, { ...newCardForm('backlog'), pid: 'b1', title: 'One', effort: 'High' }, 'u1', T);
  g = saveCard(g, v.id, { ...newCardForm('next'), pid: 'b2', title: 'Two', effort: 'High' }, 'u1', T);
  const out = bulkEdit(g, v.id, ['b2'], { lane: 'mods', effort: '' });
  const two = out.boards[v.id].next.find(t => t.id === 'b2')!;
  assert.equal(two.lane, 'mods'); assert.equal(two.effort, undefined);
  assert.deepEqual(out.boards[v.id].backlog, g.boards[v.id].backlog);
});

test('a loose part is suggested for a task that names it', () => {
  const text = 'Front end suspension. Fit the Trupro lower ball joints and tie rod ends, part BJ-5521.';
  assert.ok(looksLike({ name: 'Lower ball joint', partNo: '' }, text));
  assert.ok(looksLike({ name: 'Something else', partNo: 'bj5521' }, text));
  assert.ok(!looksLike({ name: 'Brake pads', partNo: '' }, text));
  assert.ok(!looksLike({ name: 'Front wiper blade', partNo: '12' }, text));
});

test('saving a job again within a minute groups the edits into one feed entry and one log line', () => {
  const g1 = saveCard(g0, 'v1', { ...newCardForm('backlog'), title: 'Squeaky belt' }, 'u1', T);
  const c = g1.boards.v1.backlog[0], form = (g: Garage) => { const k = (Object.keys(g.boards.v1) as (keyof Garage['boards'][string])[]).find(k => g.boards.v1[k].some(x => x.id === c.id))!; const i = g.boards.v1[k].findIndex(x => x.id === c.id); return { k, i, t: g.boards.v1[k][i] }; };
  const f0 = cardForm(c, 'backlog', 0);
  const g2 = saveCard(g1, 'v1', { ...f0, priority: 'High' }, 'u1', T);
  const g3 = saveCard(g2, 'v1', { ...f0, priority: 'High', effort: 'Low', col: 'progress' }, 'u1', T); // the form still has the old feed and column
  const g4 = saveCard(g3, 'v1', { ...f0, priority: 'High', effort: 'Low', col: 'backlog' }, 'u1', T); // moved back: no move left to log
  const feed = form(g4).t.activity!.filter(a => a.kind === 'event').map(a => a.text);
  assert.deepEqual(feed, ['Task created in Backlog', 'Edited priority, effort']);
  assert.equal(g4.log.filter(e => e.text.includes('Squeaky belt') && e.text.startsWith('edited')).length, 1);
  assert.equal(form(g4).k, 'backlog');
});

test('undoing an autosave puts the details, column, feed and change log back, and keeps a note added since', () => {
  const g1 = saveCard(g0, 'v1', { ...newCardForm('backlog'), title: 'Rattle' }, 'u1', T);
  const c = g1.boards.v1.backlog[0], f0 = cardForm(c, 'backlog', 0);
  const snap = { ...snapSave(g1, 'v1', c.id)!, at: Date.now() - 500 };
  let g2 = saveCard(g1, 'v1', { ...f0, priority: 'High', col: 'progress' }, 'u1', T);
  const note = { id: 'n1', at: new Date().toISOString(), kind: 'note' as const, text: 'Found it', by: 'u1' };
  g2 = { ...g2, boards: { ...g2.boards, v1: { ...g2.boards.v1, progress: g2.boards.v1.progress.map(x => (x.id === c.id ? { ...x, activity: [...(x.activity || []), note] } : x)) } } };
  const g3 = undoSave(g2, 'v1', c.id, snap, 'u1');
  const back = g3.boards.v1.backlog.find(x => x.id === c.id)!;
  assert.equal(back.priority, c.priority);
  assert.ok(!g3.boards.v1.progress.some(x => x.id === c.id));
  assert.deepEqual(back.activity!.map(a => a.text), [...c.activity!.map(a => a.text), 'Found it']);
  assert.equal(g3.log[0].id, g1.log[0].id);
});
