import { test } from 'node:test';
import assert from 'node:assert/strict';
import { search } from './search.ts';
import { emptyBoard, type Garage } from './model.ts';

const g = {
  vehicles: [{ id: 'v1', nickname: 'Mariner', make: 'Mazda', model: 'MX-5', year: 1991, plate: 'MX5-091' }, { id: 'v2', make: 'BMW', model: '325i', year: 1987 }],
  boards: {
    v1: { ...emptyBoard(), backlog: [{ id: 't1', title: 'NB brake upgrade', note: '', checklist: [{ id: 'c', label: 'Bleed lines', result: null }] }] },
    v2: { ...emptyBoard(), progress: [{ id: 't2', title: 'Fix fade', note: 'Rear caliper too hot to touch after a drive', activity: [{ id: 'a', at: '', by: null, kind: 'note', text: 'Ordered brake hoses' }] }] },
    gone: { ...emptyBoard(), backlog: [{ id: 't3', title: 'Brake job on a deleted car', note: '' }] },
  },
  records: [{ id: 'r1', vid: 'v1', type: 'Service', date: '2025-12-10', title: 'Brake fluid flush', notes: '', cost: 89, odo: '' }],
  parts: [{ id: 'p1', vid: 'v2', cardId: 't2', name: 'Rear brake pads', partNo: 'BP-1', vendor: '', qty: 1, cost: '', status: 'Ordered', url: '' }],
  shelf: [], consumables: [{ id: 'k1', name: 'Brake cleaner', qty: 2, unit: 'cans', low: 1, loc: 'Shelf B', at: '' }],
  tools: [{ id: 'o1', type: 'Wrench', name: 'Torque wrench', model: 'TW-200', specs: [{ k: 'Range', v: '20–200 Nm' }], loc: '', lent: '', notes: '', at: '' }],
  notes: { v1: 'Uses ATE Type 200 brake fluid only.' }, reminders: [], users: [],
} as unknown as Garage;

test('every word must match, and title matches come first', () => {
  const hits = search(g, 'brake');
  assert.deepEqual(hits.map(h => h.key), ['tt1', 'rr1', 'pp1', 'ck1', 'tt2', 'nv1']);
  assert.ok(hits.findIndex(h => h.key === 'tt1') < hits.findIndex(h => h.key === 'tt2'), 'title match before a match in the updates');
  assert.ok(!hits.some(h => h.key === 'tt3'), 'jobs on deleted cars are left out');
  assert.deepEqual(search(g, 'brake hoses').map(h => h.key), ['tt2']);
  assert.deepEqual(search(g, '').length, 0);
});

test('hits lead to the right place and say why they matched', () => {
  const [fade] = search(g, 'caliper');
  assert.deepEqual(fade.to, { t: 'task', vid: 'v2', id: 't2' });
  assert.match(fade.sub, /caliper too hot/);
  assert.deepEqual(search(g, 'BP-1')[0].to, { t: 'task', vid: 'v2', id: 't2' }, 'a part opens its job');
  assert.deepEqual(search(g, 'mx5-091')[0].to, { t: 'car', vid: 'v1' });
  assert.deepEqual(search(g, '200 Nm')[0].to, { t: 'sec', vid: '', sec: 'tools' });
  assert.deepEqual(search(g, 'ATE')[0].to, { t: 'sec', vid: 'v1', sec: 'notes' });
  assert.deepEqual(search(g, 'flush')[0].to, { t: 'entry', vid: 'v1', id: 'r1' });
});
