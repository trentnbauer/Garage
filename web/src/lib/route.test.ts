import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fromPath, toPath, tripJournal, type Route } from './route.ts';

test('paths round-trip', () => {
  const rs: Route[] = [{ view: 'home' }, { view: 'settings' }, { view: 'mechanics' }, { view: 'admin' }, { view: 'admin', adminTab: 'people' }, { view: 'car', activeId: 'v1', sec: 'overview' }, { view: 'car', activeId: 'v1', sec: 'board' }];
  for (const r of rs) assert.deepEqual(fromPath(toPath(r)), r);
  assert.equal(toPath({ view: 'car', activeId: 'v1', sec: 'board' }), '/car/v1/todo');
  assert.deepEqual(fromPath('/photos'), { view: 'car', activeId: '', sec: 'photos' });
  assert.deepEqual(fromPath('/task/ab12cd3'), { view: 'car', activeId: '', sec: 'board', task: 'ab12cd3' });
  assert.deepEqual(fromPath('/nope'), { view: 'home', missing: 'page' });
  assert.deepEqual(fromPath('/'), { view: 'home' });
});

test('unknown pages and sections are marked missing, with the nearest real page', () => {
  assert.deepEqual(fromPath('/car/E30/tyers'), { view: 'car', activeId: 'E30', sec: 'overview', missing: 'page' });
  assert.deepEqual(fromPath('/car/E30/todo/x'), { view: 'car', activeId: 'E30', sec: 'board', missing: 'page' });
  assert.deepEqual(fromPath('/admin/typo'), { view: 'admin', missing: 'page' });
  assert.deepEqual(fromPath('/admin/people'), { view: 'admin', adminTab: 'people' });
  assert.deepEqual(fromPath('/settings/x'), { view: 'settings', missing: 'page' });
  assert.deepEqual(fromPath('/photos/x'), { view: 'home', missing: 'page' });
});

test('the Trip journal link needs a web address', () => {
  assert.equal(tripJournal('https://trip.example.com/', 'a b'), 'https://trip.example.com/journal?car=a%20b');
  assert.equal(tripJournal('trip.example.com', 'v1'), 'https://trip.example.com/journal?car=v1');
  assert.equal(tripJournal('localhost:3000', 'v1'), 'https://localhost:3000/journal?car=v1');
  for (const bad of [undefined, '', '  ', 'javascript:alert(1)', 'javascript://x/%0aalert(1)', 'ftp://x']) assert.equal(tripJournal(bad, 'v1'), '', String(bad));
});
