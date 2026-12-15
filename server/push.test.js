import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPusher, requestOf, pushLang } from './push.js';
import { seed } from '../web/src/lib/seed.ts';

const T = '2026-11-27', at = h => new Date(`${T}T${String(h).padStart(2, '0')}:00:00`);
const addOverdue = g => ({ ...g, reminders: [...g.reminders, { id: 'rX', vid: g.vehicles[0].id, title: 'Brake fluid', dueDate: '2026-11-01', dueOdo: '', repeatDays: '', repeatDist: '', isCheck: false, checklist: [], done: false }] });
const addBlocker = g => { const vid = g.vehicles[0].id; return { ...g, boards: { ...g.boards, [vid]: { ...g.boards[vid], backlog: [...g.boards[vid].backlog, { id: 'tX', title: 'Brake line leak', type: 'Repair', priority: 'High', est: 0, note: '', drive: 'Moving in garage' }] } } }; };

function setup(dests, fail = false) {
  const store = {}, calls = [];
  let g = seed('u1', T);
  const p = createPusher({
    read: (k, d) => (k in store ? store[k] : d), write: o => Object.assign(store, o), garage: () => g, base: () => 'https://garage.example.com',
    list: () => dests, secrets: () => Object.fromEntries(dests.map(d => [d.id, { url: d.url, token: d.token }])),
    fetch: async (url, init) => { calls.push({ url, init, body: JSON.parse(init.body) }); return { ok: !fail, status: fail ? 500 : 204, statusText: '' }; },
  });
  return { p, calls, store, set: fn => { g = fn(g); } };
}

test('push: the first check only records, then new events go once to each destination that wants them', async () => {
  const s = setup([
    { id: 'd1', type: 'discord', name: 'Discord', enabled: true, events: ['overdue', 'blocker'], url: 'https://discord.com/api/webhooks/1/x' },
    { id: 'd2', type: 'homeassistant', name: 'HA', enabled: true, events: ['blocker'], url: 'http://ha.local:8123/api/webhook/garage' },
    { id: 'd3', type: 'ntfy', name: 'ntfy', enabled: false, events: ['overdue'], url: 'https://ntfy.sh/garage' },
  ]);
  await s.p.tick(at(9)); assert.equal(s.calls.length, 0);
  s.set(addOverdue); s.set(addBlocker);
  assert.deepEqual(await s.p.tick(at(10)), ['d1', 'd2']);
  assert.equal(s.calls[0].url, 'https://discord.com/api/webhooks/1/x');
  assert.match(s.calls[0].body.content, /Brake fluid is overdue/); assert.match(s.calls[0].body.content, /is now Not road-safe/);
  assert.deepEqual(s.calls[1].body.events.map(e => [e.key, e.url]), [['blocker', 'https://garage.example.com/task/tX']]);
  await s.p.tick(at(11)); assert.equal(s.calls.length, 2); // sent once
});

test('push: a failed send is tried again and its error kept', async () => {
  const s = setup([{ id: 'd1', type: 'webhook', name: 'Hook', enabled: true, events: ['overdue'], url: 'https://x.example/hook', token: 'abc' }], true);
  await s.p.tick(at(9)); s.set(addOverdue);
  await s.p.tick(at(10)); await s.p.tick(at(11));
  assert.equal(s.calls.length, 2);
  assert.equal(s.calls[0].init.headers.authorization, 'Bearer abc');
  assert.match(s.store['push:run:d1'].error, /500/);
});

test('ntfy: JSON to the server root with the topic, a click link and a higher priority for overdue', () => {
  const r = requestOf('ntfy', 'https://ntfy.example.com/sub/garage/', 'tk', [{ key: 'overdue', car: 'Mariner', text: 'Brake fluid is overdue', detail: '26 days overdue', url: 'https://g/car/v1/reminders' }]);
  const b = JSON.parse(r.init.body);
  assert.equal(r.url, 'https://ntfy.example.com/sub/');
  assert.deepEqual([b.topic, b.title, b.message, b.click, b.priority, r.init.headers.authorization], ['garage', 'Mariner: Brake fluid is overdue', '26 days overdue', 'https://g/car/v1/reminders', 4, 'Bearer tk']);
});

test('a destination uses its own language, else the first admin’s', async () => {
  const { LANGS } = await import('../web/src/lib/i18n.ts');
  LANGS.zz = 'Zz';
  try {
    const g = { users: [{ id: 'a', role: 'viewer', lang: 'en' }, { id: 'b', role: 'admin', removed: true }, { id: 'c', role: 'admin', lang: 'zz', locale: 'zz-ZZ' }] };
    assert.deepEqual(pushLang({ lang: 'zz' }, { users: [] }), ['zz', 'zz']);
    assert.deepEqual(pushLang({}, g), ['zz', 'zz-ZZ']);
    assert.deepEqual(pushLang({}, { users: [] }).slice(0, 1), ['en']);
  } finally { delete LANGS.zz; }
});
