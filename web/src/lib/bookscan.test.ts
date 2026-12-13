import { test } from 'node:test';
import assert from 'node:assert/strict';
import { askBook, importBook, parseBook } from './bookscan.ts';
import type { Garage } from './model.ts';

const T = '2026-12-13';

test('Service book scan keeps only entries that make sense', () => {
  const reply = 'Here you go: ' + JSON.stringify({ entries: [
    { date: '2021-05-02', odometer: '62,310 km', title: '  Logbook  service ', type: 'service', cost: '$289.50', workshop: true, notes: 'ABC Motors' },
    { date: '2019-03-14', odometer: 45210, title: 'Brake pads', type: 'Repair', cost: null, workshop: false },
    { date: '2030-01-01', odometer: 1, title: 'From the future' }, // after today
    { date: '14/03/2019', title: 'Unreadable date' },
    { date: '2020-02-30', title: 'No such day' },
    { date: '2020-13-45', title: 'No such month' },
    { date: '2020-01-01', title: '' },
    { date: '2020-06-01', odometer: 99_999_999, title: 'Odd reading', type: 'Fuel', cost: -5 },
  ] });
  assert.deepEqual(parseBook(reply, T), [
    { date: '2019-03-14', odo: 45210, title: 'Brake pads', type: 'Repair', cost: null, where: 'diy', notes: '' },
    { date: '2020-06-01', odo: '', title: 'Odd reading', type: 'Service', cost: null, where: 'shop', notes: '' },
    { date: '2021-05-02', odo: 62310, title: 'Logbook service', type: 'Service', cost: 289.5, where: 'shop', notes: 'ABC Motors' },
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
  const g = { vehicles: [{ id: 'v1', odometer: 50000 }], records: [], log: [] } as unknown as Garage;
  const e = (date: string, odo: number | '') => ({ date, odo, title: 'Service', type: 'Service' as const, cost: null, where: 'shop' as const, notes: 'ABC' });
  const g2 = importBook(g, 'v1', [e('2019-01-01', 40000), e('2021-01-01', 62000)], 'u1');
  assert.equal(g2.records.length, 2);
  assert.equal(g2.vehicles[0].odometer, 62000);
  assert.equal(g2.records[0].notes, 'From the service book · ABC');
  assert.match(g2.log[0].text, /imported 2 entries/);
  assert.equal(importBook(g, 'v1', [e('2019-01-01', 40000)], 'u1').vehicles[0].odometer, 50000);
  assert.equal(importBook(g, 'v1', [], 'u1'), g);
});
