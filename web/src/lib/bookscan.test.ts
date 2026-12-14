import { test } from 'node:test';
import assert from 'node:assert/strict';
import { askBook, guessRems, importBook, parseBook } from './bookscan.ts';
import type { Garage } from './model.ts';

const T = '2026-12-13';

test('Service book scan keeps only entries that make sense', () => {
  const reply = 'Here you go: ' + JSON.stringify({ entries: [
    { date: '2021-05-02', odometer: '62,310 km', title: '  Logbook  service ', type: 'service', cost: '$289.50', workshop: true, notes: 'ABC Motors', items: ['Engine oil', ' ', 7] },
    { date: '2019-03-14', odometer: 45210, title: 'Brake pads', type: 'Repair', cost: null, workshop: false },
    { date: '2030-01-01', odometer: 1, title: 'From the future' }, // after today
    { date: '14/03/2019', title: 'Unreadable date' },
    { date: '2020-02-30', title: 'No such day' },
    { date: '2020-13-45', title: 'No such month' },
    { date: '2020-01-01', title: '' },
    { date: '2020-06-01', odometer: 99_999_999, title: 'Odd reading', type: 'Fuel', cost: -5 },
  ] });
  assert.deepEqual(parseBook(reply, T), [
    { date: '2019-03-14', odo: 45210, title: 'Brake pads', type: 'Repair', cost: null, where: 'diy', notes: '', items: [] },
    { date: '2020-06-01', odo: '', title: 'Odd reading', type: 'Service', cost: null, where: 'shop', notes: '', items: [] },
    { date: '2021-05-02', odo: 62310, title: 'Logbook service', type: 'Service', cost: 289.5, where: 'shop', notes: 'ABC Motors', items: ['Engine oil', '7'] },
  ]);
  assert.deepEqual(parseBook('[{"date":"2018-01-01","title":"Bare list"}]', T).map(e => e.title), ['Bare list']);
  assert.deepEqual(parseBook('not json', T), []);
  assert.deepEqual(parseBook('{"entries": "nope"}', T), []);
});

test('Service book scan asks AI with the photos and passes on its error', async () => {
  let sent: { images?: string[]; json?: boolean } = {};
  const got = await askBook(async r => { sent = r; return { text: '{"entries":[{"date":"2022-01-01","title":"Service"}]}' }; }, ['data:image/jpeg;base64,AA=='], 'km', T);
  assert.equal(got.length, 1);
  assert.deepEqual([sent.images?.length, sent.json], [1, true]);
  await assert.rejects(askBook(async () => ({ error: 'AI help is off.' }), [], 'km', T), /AI help is off/);
});

test('Importing a service book adds the entries and moves the odometer up, never down', () => {
  const g = { vehicles: [{ id: 'v1', odometer: 50000 }], records: [], log: [], reminders: [] } as unknown as Garage;
  const e = (date: string, odo: number | '') => ({ date, odo, title: 'Service', type: 'Service' as const, cost: null, where: 'shop' as const, notes: 'ABC', items: [] });
  const g2 = importBook(g, 'v1', [e('2019-01-01', 40000), e('2021-01-01', 62000)], 'u1');
  assert.equal(g2.records.length, 2);
  assert.equal(g2.vehicles[0].odometer, 62000);
  assert.equal(g2.records[0].notes, 'From the service book · ABC');
  assert.match(g2.log[0].text, /imported 2 entries/);
  assert.equal(importBook(g, 'v1', [e('2019-01-01', 40000)], 'u1').vehicles[0].odometer, 50000);
  assert.equal(importBook(g, 'v1', [], 'u1'), g);
});

test('Service book entries guess the reminders they did, and importing ticks them off from the newest', () => {
  const rem = (id: string, title: string, checklist: string[] = []) => ({ id, vid: 'v1', title, dueDate: '2020-01-01', dueOdo: '' as const, repeatDays: 365, repeatDist: '' as const, checklist, done: false, lastDone: '2018-01-01' });
  const rems = [rem('oil', 'Oil change', ['Engine oil', 'Oil filter']), rem('bf', 'Brake fluid change', ['Check brake pads']), rem('cool', 'Coolant flush'), rem('belt', 'Cambelt')];
  assert.deepEqual(guessRems(rems, { title: 'Logbook service', items: ['engine oil and filter', 'replace brake pads'] }), ['oil']); // checklist item; "brake pads" isn't a brake fluid change
  assert.deepEqual(guessRems(rems, { title: 'Brake fluid flush, coolant top-up', items: [] }), ['bf', 'cool']); // template words
  assert.deepEqual(guessRems(rems, { title: 'Replaced cambelt', items: [] }), ['belt']); // the reminder's own title
  assert.deepEqual(guessRems(rems, { title: 'Wipers', items: [] }), []);

  const g = { vehicles: [{ id: 'v1', odometer: 90000 }], records: [], log: [], reminders: [rems[0]] } as unknown as Garage;
  const e = (date: string, odo: number) => ({ date, odo, title: 'Service', type: 'Service' as const, cost: null, where: 'shop' as const, notes: '', items: [], remIds: ['oil'] });
  const g2 = importBook(g, 'v1', [e('2021-06-01', 80000), e('2019-02-01', 60000)], 'u1'); // newest first: still counts from the newest
  const r = g2.reminders[0];
  assert.equal(r.lastDone, '2021-06-01');
  assert.equal(g2.records.filter(x => x.remId === 'oil').length, 2);
  // A reminder due later than the book says (set by hand, never done) keeps its due date; the entry still links.
  const hand = { ...rems[0], lastDone: undefined, dueDate: '2027-03-01' };
  const g3 = importBook({ ...g, reminders: [hand] } as Garage, 'v1', [e('2019-02-01', 60000)], 'u1');
  assert.deepEqual([g3.reminders[0].dueDate, g3.reminders[0].lastDone, g3.records[0].remId], ['2027-03-01', undefined, 'oil']);
});
