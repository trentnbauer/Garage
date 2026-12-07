import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fromPath, toPath, type Route } from './route.ts';

test('paths round-trip', () => {
  const rs: Route[] = [{ view: 'home' }, { view: 'settings' }, { view: 'mechanics' }, { view: 'admin' }, { view: 'admin', adminTab: 'people' }, { view: 'car', activeId: 'v1', sec: 'overview' }, { view: 'car', activeId: 'v1', sec: 'board' }];
  for (const r of rs) assert.deepEqual(fromPath(toPath(r)), r);
  assert.equal(toPath({ view: 'car', activeId: 'v1', sec: 'board' }), '/car/v1/todo');
  assert.deepEqual(fromPath('/photos'), { view: 'car', activeId: '', sec: 'photos' });
  assert.deepEqual(fromPath('/task/ab12cd3'), { view: 'car', activeId: '', sec: 'board', task: 'ab12cd3' });
  assert.deepEqual(fromPath('/nope'), { view: 'home' });
});
