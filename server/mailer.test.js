import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMailer, digestText, quietNow } from './mailer.js';
import { seed } from '../web/src/lib/seed.ts';

const T = '2026-11-27';
function setup(smtp = {}, people = [{ id: 'u1', name: 'You', role: 'admin', email: 'me@x.com', notify: { digest: 'daily' } }], base = '') {
  const store = {}, sent = [], s = { sent, store, set: fn => { g = fn(g); }, down: false };
  let g = seed('u1', T);
  const m = createMailer({
    read: (k, d) => (k in store ? store[k] : d), write: p => Object.assign(store, p), garage: () => g,
    smtp: () => ({ enabled: true, host: 'smtp.x', summary: true, ...smtp }),
    users: () => people, base: () => base, send: async (to, subject, text, html) => { if (s.down) throw new Error('down'); sent.push({ to, subject, text, html }); },
  });
  return Object.assign(s, { m });
}
const at = (d, h) => new Date(`${d}T${String(h).padStart(2, '0')}:00:00`);
const addOverdue = g => ({ ...g, reminders: [...g.reminders, { id: 'rX', vid: g.vehicles[0].id, title: 'Brake fluid', dueDate: '2026-11-01', dueOdo: '', repeatDays: '', repeatDist: '', isCheck: false, checklist: [], done: false }] });
const addBlocker = g => { const vid = g.vehicles[0].id; return { ...g, boards: { ...g.boards, [vid]: { ...g.boards[vid], backlog: [...g.boards[vid].backlog, { id: 'tX', title: 'Brake line leak', type: 'Repair', priority: 'High', est: 0, note: '', drive: 'Moving in garage' }] } } }; };

test('digest: per person, once a day from 7am; nothing while email is off or for people without an address', async () => {
  assert.match(digestText(seed('u1', T), T), /Overdue|Due soon/);
  const off = setup({ enabled: false }); await off.m.tick(at(T, 9)); assert.equal(off.sent.length, 0);
  const s = setup({}, [{ id: 'u1', name: 'You', role: 'admin', email: 'me@x.com', notify: { digest: 'daily' } }, { id: 'u2', name: 'Sam', role: 'member' }]);
  await s.m.tick(at(T, 6)); assert.equal(s.sent.length, 0); // too early
  await s.m.tick(at(T, 8)); await s.m.tick(at(T, 9));
  assert.equal(s.sent.length, 1);
  assert.deepEqual(s.sent[0].to, ['me@x.com']);
  assert.match(s.sent[0].subject, /what’s due today/);
  const w = setup({ digest: 'weekly' }, [{ id: 'u1', name: 'You', role: 'admin', email: 'me@x.com' }]); // the old garage-wide digest still counts
  await w.m.tick(at('2026-11-27', 9)); assert.equal(w.sent.length, 0); // a Friday
  await w.m.tick(at('2026-11-30', 9)); assert.ok(w.sent.some(x => /this week/.test(x.subject))); // Monday
});

test('notifications: existing ones are only recorded, new ones are sent once, by each person’s settings and quiet hours', async () => {
  const people = [{ id: 'u1', name: 'You', role: 'admin', email: 'me@x.com', notify: { digest: 'off' } }, { id: 'u2', name: 'Sam', role: 'member', email: 'sam@x.com', notify: { digest: 'off', email: { overdue: false }, quiet: ['22:00', '07:00'] } }];
  const s = setup({ summary: false }, people);
  await s.m.tick(at(T, 9)); assert.equal(s.sent.length, 0);
  s.set(addOverdue); s.set(addBlocker);
  await s.m.tick(at(T, 23)); assert.equal(s.sent.length, 1); // Sam's quiet hours: his wait
  await s.m.tick(at(T, 23));
  assert.deepEqual(s.sent[0].to, ['me@x.com']); assert.equal(s.sent[0].subject, '2 new notifications');
  assert.match(s.sent[0].text, /Brake fluid is overdue/); assert.match(s.sent[0].text, /is now Not road-safe/);
  await s.m.tick(at('2026-11-28', 8));
  assert.deepEqual(s.sent.slice(1).map(x => [x.to[0], x.subject]), [['sam@x.com', 'Mariner is now Not road-safe']]); // no overdue for Sam
});

test('a notification whose email fails is sent at the next check', async () => {
  const s = setup({ summary: false }, [{ id: 'u1', name: 'You', role: 'admin', email: 'me@x.com', notify: { digest: 'off' } }]);
  await s.m.tick(at(T, 9)); s.set(addOverdue);
  s.down = true; await s.m.tick(at(T, 10)); assert.equal(s.sent.length, 0);
  s.down = false; await s.m.tick(at(T, 11)); await s.m.tick(at(T, 12));
  assert.deepEqual(s.sent.map(x => x.subject), ['Brake fluid is overdue']);
});

test('monthly report on the 1st to admins, sign-in alerts for a new browser only, quiet hours across midnight', async () => {
  const s = setup({}, [{ id: 'u1', name: 'You', role: 'admin', email: 'me@x.com', notify: { digest: 'off' } }]);
  await s.m.tick(at('2026-12-01', 8)); await s.m.tick(at('2026-12-01', 9));
  assert.equal(s.sent.length, 1); assert.match(s.sent[0].subject, /November 2026 report/);
  const u = { id: 'u1', name: 'You' };
  assert.equal(await s.m.signedIn(u, 'Firefox'), false); // first browser: recorded
  assert.equal(await s.m.signedIn(u, 'Firefox'), false);
  assert.equal(await s.m.signedIn(u, 'Safari on iPhone'), true);
  assert.match(s.sent.at(-1).text, /Safari on iPhone/); assert.deepEqual(s.sent.at(-1).to, ['me@x.com']);
  assert.equal(await s.m.signedIn(u, 'Edge', { ip: '203.0.113.5', place: 'Brisbane, Queensland, Australia' }), true);
  assert.match(s.sent.at(-1).text, /From 203\.0\.113\.5 · Brisbane, Queensland, Australia/);
  assert.match(s.sent.at(-1).html, /IP address[^]*203\.0\.113\.5[^]*Location[^]*Brisbane, Queensland, Australia/);
  const off = setup({ defaults: 'app' }, [{ id: 'u1', name: 'You', role: 'admin', email: 'me@x.com' }]);
  await off.m.signedIn(u, 'Firefox'); assert.equal(await off.m.signedIn(u, 'Safari'), false); // "In app only" default: no email
  assert.equal(quietNow(['22:00', '07:00'], at(T, 23)), true); assert.equal(quietNow(['22:00', '07:00'], at(T, 7)), false);
  assert.equal(quietNow(['', ''], at(T, 3)), false);
});

test('the digest asks for odometer readings older than 60 days, only where distance reminders need them', () => {
  const g = seed('u1', '2026-12-07');
  const car = (id, extra) => ({ id, year: 2000, make: 'Test', model: id, odometer: 1000, ...extra });
  g.vehicles = [car('old', { odoAt: '2026-01-10' }), car('fresh', { odoAt: '2026-12-01' }), car('stored', { odoAt: '2026-01-10', usage: 'storage' }), car('dated', { odoAt: '2026-01-10' })];
  g.records = []; g.boards = {};
  const rem = (vid, extra) => ({ id: 'r' + vid, vid, title: 'Oil', dueDate: '2027-12-01', dueOdo: '', done: false, ...extra });
  g.reminders = [rem('old', { repeatDist: 5000 }), rem('fresh', { repeatDist: 5000 }), rem('stored', { repeatDist: 5000 }), rem('dated', {})];
  const text = digestText(g, '2026-12-07', true);
  assert.match(text, /Update the odometer[^]*2000 Test old: last reading/);
  assert.doesNotMatch(text, /Test (fresh|stored|dated)/);
  assert.doesNotMatch(digestText(g, '2026-12-07'), /Update the odometer/);
});

test('each email has a themed HTML part: escaped, linked to the app when its address is known', async () => {
  const people = [{ id: 'u1', name: 'You <b>', role: 'admin', email: 'me@x.com', notify: { digest: 'daily' } }];
  const s = setup({}, people, 'https://garage.example.com');
  await s.m.tick(at(T, 9));
  const d = s.sent.find(x => /what’s due today/.test(x.subject)).html;
  assert.match(d, /^<!DOCTYPE html>/); assert.match(d, /Daily digest · /); assert.match(d, /What’s due today/);
  assert.match(d, /href="https:\/\/garage\.example\.com\/car\/[^"]+\/reminders"/); assert.match(d, /src="cid:garage-icon"/);
  assert.doesNotMatch(d, /class=|<script/);
  s.set(addOverdue); s.set(g => ({ ...g, reminders: g.reminders.map(r => r.id === 'rX' ? { ...r, title: 'Brake <fluid> & "lines"' } : r) }));
  await s.m.tick(at(T, 10));
  const n = s.sent.at(-1);
  assert.match(n.html, /Brake &lt;fluid&gt; &amp; &quot;lines&quot;/); assert.doesNotMatch(n.html, /<fluid>/);
  assert.match(n.html, /1 new thing needs you/); assert.match(n.html, /Overdue · /);
  const u = { id: 'u1', name: 'You <b>' };
  await s.m.signedIn(u, 'Firefox'); await s.m.signedIn(u, 'Evil <img src=x>');
  assert.match(s.sent.at(-1).html, /New sign-in for You &lt;b&gt;/); assert.match(s.sent.at(-1).html, /Evil &lt;img src=x&gt;/);
  // No app address: no links or buttons, but the same content.
  const o = setup(); await o.m.tick(at(T, 9));
  assert.doesNotMatch(o.sent[0].html, /<a /); assert.match(o.sent[0].html, /What’s due today/);
  const r = setup({}, [{ id: 'u1', name: 'You', role: 'admin', email: 'me@x.com', notify: { digest: 'off' } }]);
  await r.m.tick(at('2026-12-01', 9)); assert.match(r.sent[0].html, /Monthly report[^]*November 2026/);
});
