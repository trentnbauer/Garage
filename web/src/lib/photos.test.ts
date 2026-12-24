import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seed } from './seed.ts';
import { fileHash, placePhoto, sideLabel } from './photos.ts';

const T = '2026-12-08', g0 = seed('u1', T), v = g0.vehicles[0];

test('a repeat photo is linked from elsewhere on the car, skipped if already here, else uploaded', async () => {
  const a = new Blob(['photo-a']), b = new Blob(['photo-b']), ha = (await fileHash(a))!;
  const col = Object.keys(g0.boards[v.id])[0] as keyof (typeof g0.boards)[string];
  const g = { ...g0, boards: { ...g0.boards, [v.id]: { ...g0.boards[v.id], [col]: [{ id: 't1', title: 'Brakes', photos: [{ id: 'p1', src: '/f/a', hash: ha, at: '2026-12-04T10:00:00Z' }] }, ...g0.boards[v.id][col]] } } } as typeof g0;
  let uploads = 0; const put = async () => ({ id: 'n' + ++uploads, src: '/f/new' });
  const linked = await placePhoto(g, v.id, a, [], put, T);
  assert.equal(linked.photo?.src, '/f/a'); assert.match(linked.note!, /in Brakes, added/); assert.equal(uploads, 0);
  const again = await placePhoto(g, v.id, a, [linked.photo!], put, T);
  assert.equal(again.photo, undefined); assert.match(again.note!, /already here/);
  const fresh = await placePhoto(g, v.id, b, [], put, T);
  assert.deepEqual([fresh.photo?.src, fresh.note, uploads], ['/f/new', undefined, 1]);
});

test('side labels follow the garage setting', () => {
  assert.deepEqual([sideLabel({}, 'left'), sideLabel({}, 'right')], ['Left', 'Right']);
  assert.deepEqual([sideLabel({ sideLabels: 'dp' }, 'left'), sideLabel({ sideLabels: 'dp' }, 'right')], ['Passenger', 'Driver']);
  assert.equal(sideLabel({ sideLabels: 'dp', driverSide: 'left' }, 'left'), 'Driver');
  // A car's own side wins over the garage's; blank follows the garage. Left / Right labels ignore both.
  assert.equal(sideLabel({ sideLabels: 'dp', driverSide: 'right' }, 'left', { driverSide: 'left' }), 'Driver');
  assert.equal(sideLabel({ sideLabels: 'dp', driverSide: 'left' }, 'left', { driverSide: '' }), 'Driver');
  assert.equal(sideLabel({ driverSide: 'right' }, 'left', { driverSide: 'left' }), 'Left');
});
