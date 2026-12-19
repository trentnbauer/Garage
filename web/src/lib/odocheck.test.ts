import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fuelOver, odoCheck, type Garage, type Vehicle } from './model.ts';

const v = { id: 'v1', odometer: 128450, odoAt: '2026-12-02', specs: {} } as unknown as Vehicle;
const rec = (id: string, date: string, odo: number, title = 'Oil change') => ({ id, vid: 'v1', type: 'Service', date, odo, title, cost: 0, notes: '' });
const g = { vehicles: [v], records: [rec('a', '2026-07-09', 121300), rec('b', '2026-09-14', 124900, 'Fill-up')] } as unknown as Garage;
const o = { u: 'km' as const, perDay: 250 / 7 };

test('fill-up: lower is an error, same and huge jumps warn', () => {
  const s = { ...o, strict: true };
  assert.equal(odoCheck(g, 'v1', '128100', '2026-12-19', s).kind, 'red');
  assert.equal(odoCheck(g, 'v1', '0', '2026-12-19', s).kind, 'red');
  assert.equal(odoCheck(g, 'v1', '128450', '2026-12-19', s).kind, 'amber');
  assert.equal(odoCheck(g, 'v1', '168450', '2026-12-19', s).kind, 'amber');
  assert.equal(odoCheck(g, 'v1', '128862', '2026-12-19', s).kind, '');
  // A long gap: 40,000 km in four months is still far past this car's usual.
  assert.equal(odoCheck(g, 'v1', '164900', '2027-01-14', { ...o, strict: true, perDay: 35 }).kind, 'amber');
  // A road trip: 3,000 km in a week is fine.
  assert.equal(odoCheck(g, 'v1', '131450', '2026-12-09', s).kind, '');
  assert.equal(odoCheck(g, 'v1', '', '2026-12-19', s).kind, '');
});

test('back-dated entry: compared with the readings either side of its date', () => {
  const e = { ...o, emptyOk: true }, d = '2026-08-10';
  assert.equal(odoCheck(g, 'v1', '121300', d, e).kind, 'amber');
  assert.equal(odoCheck(g, 'v1', '0', d, e).kind, 'amber');
  assert.match(odoCheck(g, 'v1', '120000', d, e).text, /before this date/);
  assert.match(odoCheck(g, 'v1', '126000', d, e).text, /after this date/);
  assert.equal(odoCheck(g, 'v1', '122800', d, e).kind, '');
  assert.equal(odoCheck(g, 'v1', '', d, e).kind, 'hint');
  // Editing an entry doesn't compare it with itself.
  assert.equal(odoCheck(g, 'v1', '121300', '2026-07-09', { ...e, skip: 'a' }).kind, '');
});

test('fuel over the tank warns; unknown tank says nothing', () => {
  const t = { ...v, specs: { fluids: [{ system: 'Fuel tank', capacity: '55 L' }] } } as unknown as Vehicle;
  assert.match(fuelOver(t, 61, 'km'), /55 L tank/);
  assert.equal(fuelOver(t, 56, 'km'), '');
  assert.equal(fuelOver(v, 200, 'km'), '');
});
