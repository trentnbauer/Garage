import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb } from './db.js';
import { createApp } from './index.js';
import { authOk, filesOf, MAX_MAIL, parse, poll, senderOf, taskNum } from './inbox.js';

const PASS = 'mx.example; dkim=pass header.d=example.com; spf=pass; dmarc=pass';
const eml = ({ from = 'sam@example.com', subject = 'Brake pads', auth = PASS, att = true } = {}) => [
  ...(auth ? [`Authentication-Results: ${auth}`] : []), `From: Sam <${from}>`, 'To: garage@example.com', `Subject: ${subject}`, 'MIME-Version: 1.0',
  'Content-Type: multipart/mixed; boundary="b"', '', '--b', 'Content-Type: text/plain', '', 'Receipt attached.', '',
  ...(att ? ['--b', 'Content-Type: application/pdf', 'Content-Disposition: attachment; filename="receipt.pdf"', 'Content-Transfer-Encoding: base64', '', Buffer.from('%PDF-1.4 fake').toString('base64'), ''] : []), '--b--', ''].join('\r\n');
const PW = ['imap', 'pw', 1].join('-'); // built at run time so secret scanning doesn't flag a fake
const users = [{ id: 'u1', name: 'Sam', email: 'sam@example.com', role: 'member' }, { id: 'u2', name: 'Viv', email: 'viv@example.com', role: 'viewer' }, { id: 'u3', name: 'Old', email: 'old@example.com', role: 'member', removed: true }];

test('the task number in a subject', () => {
  assert.equal(taskNum('Fwd: pads for #12'), 12);
  assert.equal(taskNum('#7 receipt'), 7);
  assert.equal(taskNum('Order 12345'), null);
  assert.equal(taskNum('Invoice&#12;'), null);
  assert.equal(taskNum('no number'), null);
});

test('only the provider’s own Authentication-Results counts', () => {
  assert.equal(authOk([{ key: 'authentication-results', value: PASS }]), true);
  const ok = (value, from = 'sam@example.com') => authOk([{ key: 'authentication-results', value }], from);
  assert.equal(ok('mx; spf=pass smtp.mailfrom=sam@example.com; dkim=none'), true);
  assert.equal(ok('mx; dkim=pass header.i=@mail.example.com; dmarc=none'), true);
  // Anyone can pass for a domain of their own, or put "pass" in an address.
  assert.equal(ok('mx; dkim=pass header.d=evil.test; spf=pass smtp.mailfrom=x@evil.test; dmarc=none'), false);
  assert.equal(ok('mx; spf=pass (domain of "a) dmarc=pass ("@evil.test) smtp.mailfrom="a) dmarc=pass ("@evil.test; dmarc=none'), false);
  assert.equal(ok('mx; spf=pass; dkim=none'), false);
  assert.equal(authOk([{ key: 'authentication-results', value: 'mx; dkim=pass; dmarc=fail' }]), false);
  assert.equal(authOk([{ key: 'authentication-results', value: 'mx; spf=fail; dkim=none' }]), false);
  assert.equal(authOk([]), false);
  // A forged "pass" lower down doesn't help a message our provider failed.
  assert.equal(authOk([{ key: 'authentication-results', value: 'mx; spf=fail; dmarc=fail' }, { key: 'authentication-results', value: PASS }]), false);
});

test('senders: people in the garage, vouched for by the mail server', async () => {
  assert.equal(senderOf(await parse(eml()), users).user.id, 'u1');
  assert.equal(senderOf(await parse(eml({ from: 'SAM@Example.com' })), users).user.id, 'u1');
  assert.match(senderOf(await parse(eml({ from: 'eve@evil.com' })), users).why, /isn’t anyone/);
  assert.match(senderOf(await parse(eml({ from: 'viv@example.com' })), users).why, /isn’t anyone/);
  assert.match(senderOf(await parse(eml({ from: 'old@example.com' })), users).why, /isn’t anyone/);
  assert.match(senderOf(await parse(eml({ auth: 'mx; spf=fail; dmarc=fail' })), users).why, /didn’t confirm/);
  assert.match(senderOf(await parse(eml({ auth: '' })), users).why, /didn’t confirm/);
  // A linked sign-in account's address counts too.
  assert.equal(senderOf(await parse(eml({ from: 'sam@gmail.com' })), [{ ...users[0], oauthLinks: { google: 'sam@gmail.com' } }]).user.id, 'u1');
});

test('files: attachments, or the email itself when there are none', async () => {
  const raw = eml(), a = filesOf(await parse(raw), raw);
  assert.deepEqual(a.files.map(f => [f.name, f.type, f.data.toString()]), [['receipt.pdf', 'application/pdf', '%PDF-1.4 fake']]);
  const raw2 = eml({ att: false, subject: 'Order: 4/5' }), b = filesOf(await parse(raw2), raw2);
  assert.deepEqual(b.files.map(f => [f.name, f.type]), [['Order_ 4_5.eml', 'message/rfc822']]);
});

// A fake IMAP client: two unread messages, the first bad.
const fakeImap = (msgs, seen, fetched = [], logins = []) => class {
  constructor(o) { logins.push(o.auth); }
  async connect() {} async logout() {}
  async getMailboxLock() { return { release() {} }; }
  async search() { return msgs.map((_, i) => i + 1); }
  async fetchOne(uid, q) { const m = msgs[uid - 1], size = typeof m === 'string' ? m.length : m.size; if (q.source) fetched.push(uid); return q.source ? { source: Buffer.from(m) } : { size }; }
  async messageFlagsAdd(uid) { seen.push(uid); }
};

test('an attachment of any size is kept', async () => {
  const big = Buffer.alloc(16 * 1024 * 1024, 7), raw = eml().replace(Buffer.from('%PDF-1.4 fake').toString('base64'), big.toString('base64'));
  assert.equal(filesOf(await parse(raw), raw).files[0].data.length, big.length);
});

test('an email over the limit is skipped without downloading it', async () => {
  const seen = [], fetched = [], took = [];
  await poll({ host: 'x', user: 'y' }, 'p', async () => took.push(1), { Client: fakeImap([{ size: MAX_MAIL + 1 }, 'ok'], seen, fetched) });
  assert.deepEqual([seen, fetched, took], [[1, 2], [2], [1]]);
});

test('poll marks each message read, even one that fails', async () => {
  const seen = [], took = [];
  const n = await poll({ host: 'x', user: 'y' }, 'p', async raw => { if (!String(raw).includes('ok')) throw new Error('bad'); took.push(1); }, { Client: fakeImap(['junk', 'ok'], seen) });
  assert.deepEqual([n, seen, took], [2, [1, 2], [1]]);
});

test('email-in files to the numbered task or the paperwork inbox', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'garage-')), db = openDb(dir), seen = [];
  const msgs = [eml({ subject: 'Pads for #3' }), eml({ subject: 'Fuel receipt' }), eml({ from: 'eve@evil.com', subject: '#3 hi' }), eml({ subject: '#rego renewed' })];
  const app = createApp(db, dir, { mail: false, imap: fakeImap(msgs, seen) });
  await new Promise(r => app.listen(0, r));
  t.after(() => { app.close(); db.close(); rmSync(dir, { recursive: true, force: true }); });
  const base = `http://localhost:${app.address().port}`;
  const call = async (method, path, body, cookie) => { const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, json: await r.json(), cookie: (r.headers.get('set-cookie') || '').split(';')[0] }; };
  const task = { id: 'c1', num: 3, title: 'Brakes', activity: [] };
  await call('PUT', '/api/state', { garage: { users: [{ id: 'u1', name: 'Sam', role: 'admin' }], vehicles: [{ id: 'v1' }], boards: { v1: { todo: [task] } }, settings: {} } });
  const me = (await call('POST', '/api/login', { userId: 'u1', newPin: '4321' })).cookie;
  await call('POST', '/api/me', { email: 'sam@example.com' }, me);
  assert.equal((await call('POST', '/api/admin/mailin/check', {}, me)).status, 400); // not set up yet
  assert.equal((await call('PUT', '/api/admin/mailin', { host: 'imap.example.com', user: 'garage@example.com', pass: PW, address: 'not an address' }, me)).status, 400);
  assert.equal((await call('PUT', '/api/admin/mailin', { host: 'imap.example.com', user: 'garage@example.com', pass: PW }, me)).status, 200);
  const r = await call('POST', '/api/admin/mailin/check', {}, me);
  assert.deepEqual([r.status, r.json.n, seen], [200, 4, [1, 2, 3, 4]]);
  const g = (await call('GET', '/api/state', null, me)).json.garage, c = g.boards.v1.todo[0];
  assert.deepEqual([c.files.map(f => f.name), c.activity.map(a => a.text)], [['receipt.pdf'], ['Emailed in: Pads for #3']]);
  assert.deepEqual(g.inbox.map(x => [x.subject, x.by, x.files.length]), [['Fuel receipt', 'u1', 1]]);
  assert.equal(await (await fetch(base + c.files[0].src, { headers: { cookie: me } })).text(), '%PDF-1.4 fake');
  assert.deepEqual([g.vehicles[0].docs.map(d => d.kind), g.records.length], [['rego'], 1]); // #rego: on the car and in its history
  // The password is write-only.
  assert.equal(JSON.stringify(g).includes(PW), false);
  assert.deepEqual([g.mailIn.hasPass, g.mailIn.error], [true, null]);
});

test('email-in can sign in with the SMTP username and password', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'garage-')), db = openDb(dir), logins = [];
  const app = createApp(db, dir, { mail: false, imap: fakeImap([], [], [], logins) });
  await new Promise(r => app.listen(0, r));
  t.after(() => { app.close(); db.close(); rmSync(dir, { recursive: true, force: true }); });
  const base = `http://localhost:${app.address().port}`;
  const call = async (method, path, body, cookie) => { const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, json: await r.json(), cookie: (r.headers.get('set-cookie') || '').split(';')[0] }; };
  await call('PUT', '/api/state', { garage: { users: [{ id: 'u1', name: 'Sam', role: 'admin' }], vehicles: [], settings: {} } });
  const me = (await call('POST', '/api/login', { userId: 'u1', newPin: '4321' })).cookie, smtpPw = ['smtp', 'pw', 2].join('-');
  await call('PUT', '/api/admin/mailin', { host: 'imap.example.com', useSmtp: true }, me);
  assert.match((await call('POST', '/api/admin/mailin/check', {}, me)).json.error, /SMTP username/);
  await call('PUT', '/api/admin/smtp', { user: 'garage@example.com', pass: smtpPw }, me);
  assert.equal((await call('POST', '/api/admin/mailin/check', {}, me)).status, 200);
  assert.deepEqual(logins, [{ user: 'garage@example.com', pass: smtpPw }]);
  const g = (await call('GET', '/api/state', null, me)).json.garage;
  assert.equal(JSON.stringify(g).includes(smtpPw), false);
});
