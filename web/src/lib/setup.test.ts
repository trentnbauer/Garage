import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Garage, User } from './model.ts';
import { regionOf, todos } from './setup.ts';
import { addVehicle, newVehForm, seedServices } from './actions.ts';
import { SETTINGS0 } from './model.ts';

test('the starting place follows the browser language', () => {
  assert.deepEqual(['en-AU', 'en-NZ', 'en-GB', 'en-US', 'de-DE', 'fr', 'ja-JP'].map(regionOf), ['au', 'nz', 'uk', 'us', 'eu', 'eu', 'au']);
});

test('what is left to do follows the garage', () => {
  const sam = { id: 'u1', name: 'Sam', color: '', role: 'admin', hasPin: true } as User, riley = { id: 'u2', name: 'Riley', color: '', role: 'member', inviteUntil: '2030-01-01' } as User;
  let g = { vehicles: [], records: [], reminders: [], parts: [], boards: {}, notes: {}, log: [], users: [sam], settings: SETTINGS0, auth: { signins: true } } as unknown as Garage;
  const left = (x: Garage, u = sam) => todos(x, u).filter(t => !t.done).map(t => t.k);
  assert.deepEqual(left(g), ['people', 'protect', 'email', 'backup']); // no car: nothing to say about services
  const r = addVehicle(g, { ...newVehForm(), year: '1991', make: 'Mazda', model: 'MX-5', driverSide: 'left' }, 'u1', '2026-12-25');
  g = { ...r.g, users: [sam, riley] };
  assert.equal(g.vehicles[0].driverSide, 'left');
  assert.deepEqual(todos(g, sam).filter(t => t.who || t.car).map(t => [t.k, t.who?.name || t.car?.id]), [['people', 'Riley'], ['service', r.id]]);
  g = seedServices(g, r.id, { 'Oil change': { date: '2026-10-01', unsure: false } }, '2026-12-25');
  assert.equal(g.reminders[0].lastDone, '2026-10-01');
  assert.deepEqual(left({ ...g, users: [sam, { ...riley, hasPin: true }] }), ['protect', 'email', 'backup']);
  assert.deepEqual(left(g, riley), ['fuel', 'due', 'install']);
  assert.deepEqual(todos(g, { ...riley, role: 'viewer' }), []);
});
