import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addVehicle, setLastDone } from './actions.ts';
import { seed } from './seed.ts';
import { Calc, costKind, ECON_FULLS, emptyBoard, fuelPerDist, fullTanks, isCost, type Rec, taskCounts } from './model.ts';

const T = '2026-12-08';
const g0 = seed('u1', T);
const fill = (id: string, odo: number, cost: number, extra: Partial<Rec> = {}): Rec => ({ id, vid: 'v1', type: 'Fuel', title: 'E10', date: T, odo, cost, gallons: 40, notes: '', ...extra } as Rec);

test('taskCounts counts every column, Do next included', () => {
  const b = { ...emptyBoard(), next: [{ id: 'a' }], backlog: [{ id: 'b' }], done: [{ id: 'c' }] } as unknown as Parameters<typeof taskCounts>[0];
  assert.deepEqual(taskCounts(b), { done: 1, open: 2, total: 3, text: '1 of 3 done' });
  assert.equal(taskCounts(undefined).text, '0 of 0 done');
});

test('full tanks are counted; fuel cost per km works from the second fill', () => {
  const fl = [fill('a', 1000, 60), fill('b', 1500, 70, { partial: true }), fill('c', 2000, 80), fill('d', 2500, 50, { missed: true })];
  assert.equal(fullTanks(fl), 2);
  assert.equal(fuelPerDist(fl), (70 + 80 + 50) / 1500);
  assert.equal(fuelPerDist([fl[0]]), null);
});

test('a part named Labour is labour, not a part', () => {
  assert.deepEqual(['Labour', 'labor - alignment', ' Labour ', 'Labourer gloves', 'Oil filter'].map(n => isCost({ name: n })), [true, true, true, false, false]);
});

test('adding a car: last-service dates seed reminders, "Not sure" starts from today', () => {
  const { g, id } = addVehicle(g0, { year: '1999', make: 'Honda', model: 'Civic', nickname: '', usage: 'daily', plate: '', regoExpiry: '', insuranceRenewal: '2027-03-01', odometer: '150000', purchasePrice: '',
    last: { 'Oil change': { date: '2026-06-01', unsure: false }, 'Air filter': { date: '', unsure: true } } }, 'u1', T);
  const rs = g.reminders.filter(r => r.vid === id);
  const oil = rs.find(r => r.title === 'Oil change')!, air = rs.find(r => r.title === 'Air filter')!;
  assert.equal(oil.lastDone, '2026-06-01');
  assert.equal(air.lastDone, T);
  assert.ok(!rs.some(r => r.title === 'Brake fluid change'), 'a service left blank seeds nothing');
  assert.ok(rs.some(r => r.auto === 'ins' && r.dueDate === '2027-03-01'), 'insurance renewal makes its reminder');
});

test('setting a stale reminder\'s last service date counts the next due from it', () => {
  const r = g0.reminders.find(x => x.repeatDays)!;
  const g = setLastDone(g0, r.id, '2026-10-01', 200000, 'u1');
  const nx = g.reminders.find(x => x.id === r.id)!;
  assert.equal(nx.lastDone, '2026-10-01');
  assert.ok(nx.dueDate > '2026-10-01');
  if (r.repeatDist) assert.equal(nx.dueOdo, 200000 + +r.repeatDist);
  assert.equal(setLastDone(g0, r.id, '', 0, 'u1'), g0, 'no date, no change');
});

test('labour and shipping are costs, not parts: by kind, else by what an older part was called', () => {
  assert.deepEqual(['Caliper Shipping', 'Shipping', 'Freight from the supplier', 'Postage', 'Labour', 'Oil filter', 'Free shipping bracket'].map(n => costKind({ name: n })),
    ['shipping', 'shipping', 'shipping', 'shipping', 'labour', null, null]);
  assert.equal(costKind({ name: 'Anything', kind: 'shipping' }), 'shipping');
  assert.equal(costKind({ name: 'Labour', kind: 'part' }), null); // someone said it really is a part
  assert.equal(isCost({ name: 'Rear caliper', kind: 'labour' }), true);
});

test('economy shows from two full tanks, with the distance it came from', () => {
  const v = g0.vehicles[0], f = (id: string, odo: number, extra: Partial<Rec> = {}) => ({ ...fill(id, odo, 60, extra), vid: v.id });
  const st = (recs: Rec[]) => new Calc({ ...g0, records: recs }, T).stats(v);
  assert.equal(st([f('a', 1000)]).econ, null);
  const two = st([f('a', 1000), f('b', 1200, { partial: true }), f('c', 1400)]);
  assert.equal(two.fulls, 2); assert.ok(two.fulls < ECON_FULLS);
  assert.equal(two.econ, 400 / 80); assert.equal(two.econDist, 400);
});
