import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb } from './db.js';
import { createApp } from './index.js';
import { codeAt } from './totp.js';

test('sign-in, saving and PIN rules', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'garage-')), db = openDb(dir), started = [], fakeRun = { start: t => started.push(t), stop: () => started.push('stop'), state: () => ({ status: started.at(-1) === 'RUNTOK' ? 'connected' : 'stopped', since: null, error: null, logs: ['INF hi'] }) };
  // Cloudflare answers every call; the token call returns the run token.
  const cfFetch = async url => ({ status: 200, json: async () => ({ success: true, result: url.endsWith('/token') ? 'RUNTOK' : url.includes('/zones?') ? [{ id: 'z' }] : url.endsWith('cfd_tunnel?name=Garage&is_deleted=false') ? [{ id: 't' }] : /\/(access\/policies|access\/apps|dns_records\?)/.test(url) && !/POST/.test(url) ? [] : { id: 'p' } }) });
  const csFetch = async () => ({ ok: true, status: 200, json: async () => [] });
  const recall = { NHTSACampaignNumber: '91V100000', Component: 'SERVICE BRAKES, HYDRAULIC:ANTILOCK', ReportReceivedDate: '14/06/1991', Summary: 'S', Consequence: 'C', Remedy: 'R' };
  const vinFetch = async url => url.includes('/recalls/') ? (url.includes('model=MIATA') ? { ok: true, status: 200, json: async () => ({ results: [recall] }) } : { ok: false, status: 400, json: async () => ({ results: [] }) }) : ({ ok: true, json: async () => ({ Results: [url.includes('JM1NA3510M0201234') ? { Make: 'MAZDA', Model: 'MX-5', ModelYear: '1991' } : { Make: '', Model: '' }] }) });
  const app = createApp(db, dir, { tunnel: fakeRun, cfFetch, csFetch, ghFetch: async () => ({ ok: false, status: 503 }), vinFetch });
  await new Promise(r => app.listen(0, r));
  t.after(() => { app.close(); db.close(); rmSync(dir, { recursive: true, force: true }); });
  const base = `http://localhost:${app.address().port}`;
  const call = async (method, path, body, cookie) => {
    const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, json: await r.json(), cookie: (r.headers.get('set-cookie') || '').split(';')[0] };
  };

  assert.equal((await call('GET', '/api/state')).json.empty, true);
  // A real first run goes through setup, which only works once.
  {
    const dir2 = mkdtempSync(join(tmpdir(), 'garage-')), db2 = openDb(dir2), app2 = createApp(db2, dir2, { tunnel: fakeRun, mail: false });
    await new Promise(r => app2.listen(0, r));
    const b2 = `http://localhost:${app2.address().port}`, post = (p, body, cookie) => fetch(b2 + p, { method: 'POST', headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) });
    assert.equal((await post('/api/setup', { name: 'Trent', pin: '12' })).status, 400);
    const ok = await post('/api/setup', { name: 'Trent', pin: '123456', color: '#3fcf8e', settings: { units: 'mi', currency: '£', accent: '#e8b04b', fuelCents: true, driverSide: 'left' }, partUnits: ['qt', 'qt', 7] });
    assert.equal(ok.status, 200);
    const s2 = await (await fetch(b2 + '/api/state', { headers: { cookie: ok.headers.get('set-cookie').split(';')[0] } })).json();
    assert.deepEqual([s2.me, s2.garage.users.length, s2.garage.users[0].role, s2.garage.settings.units, s2.garage.settings.currency, s2.garage.vehicles.length, s2.empty], [s2.garage.users[0].id, 1, 'admin', 'mi', '£', 0, false]);
    assert.deepEqual([s2.garage.settings.fuelCents, s2.garage.settings.driverSide, s2.garage.users[0].partUnits], [true, 'left', ['qt']]);
    assert.equal((await post('/api/setup', { name: 'Eve', pin: '123456' })).status, 403);
    app2.close(); db2.close(); rmSync(dir2, { recursive: true, force: true });
  }
  const first = { users: [{ id: 'u1', name: 'You', color: '#5b84ff', role: 'admin', pin: '1234' }], vehicles: [{ id: 'v1' }], settings: {} };
  assert.equal((await call('PUT', '/api/state', { garage: first })).status, 200);
  // A second "first run" is just an unauthenticated save now.
  assert.equal((await call('PUT', '/api/state', { garage: first, version: 1 })).status, 401);

  // The admin has no PIN yet, so they must create one.
  assert.equal((await call('POST', '/api/login', { userId: 'u1' })).status, 400);
  const login = await call('POST', '/api/login', { userId: 'u1', newPin: '4321' });
  // VIN lookup: signed in only, 17-character VINs only, and an unknown VIN is a 404.
  assert.equal((await call('GET', '/api/vin/JM1NA3510M0201234')).status, 401);
  assert.equal((await call('GET', '/api/vin/E30-123', null, login.cookie)).status, 400);
  assert.deepEqual((await call('GET', '/api/vin/jm1na3510m0201234', null, login.cookie)).json, { year: 1991, make: 'Mazda', model: 'MX-5' });
  // Recalls: NHTSA's model names differ, so each word of ours is tried until one has results.
  assert.equal((await call('GET', '/api/recalls?make=Mazda&model=MX-5%20MIATA&year=1991')).status, 401);
  assert.equal((await call('GET', '/api/recalls?make=Mazda&model=MX-5&year=91', null, login.cookie)).status, 400);
  assert.deepEqual((await call('GET', '/api/recalls?make=Mazda&model=MX-5%20MIATA&year=1991', null, login.cookie)).json.recalls, [{ id: '91V100000', title: 'Service brakes, hydraulic · antilock', date: '1991-06-14', summary: 'S', consequence: 'C', remedy: 'R' }]);
  assert.deepEqual((await call('GET', '/api/recalls?make=BMW&model=325i&year=1987', null, login.cookie)).json, { recalls: [] });
  assert.equal((await call('GET', '/api/vin/1HGCM82633A004352', null, login.cookie)).status, 404);
  assert.equal(login.status, 200);
  const st = await call('GET', '/api/state', null, login.cookie);
  assert.equal(st.json.me, 'u1');
  assert.equal(st.json.garage.users[0].hasPin, true);
  assert.equal(JSON.stringify(st.json).includes('4321'), false);
  assert.equal(st.json.garage.users[0].pin, undefined);

  // Saves need the current version and can't touch users or auth.
  const save = await call('PUT', '/api/state', { version: st.json.version, garage: { vehicles: [{ id: 'v2' }], users: [{ id: 'u1', role: 'admin' }, { id: 'x', role: 'admin' }], auth: { signins: true } } }, login.cookie);
  assert.equal(save.status, 200);
  assert.equal((await call('PUT', '/api/state', { version: st.json.version, garage: {} }, login.cookie)).status, 409);
  // A browser that already has this version gets no garage back; an older version, or someone else's copy, gets the lot.
  const v2 = save.json.version, had = (v, me) => call('GET', `/api/state?have=${v}&me=${me}`, undefined, login.cookie);
  assert.deepEqual((await had(v2, 'u1')).json, { version: v2, me: 'u1' });
  assert.ok((await had(v2 - 1, 'u1')).json.garage);
  assert.ok((await had(v2, 'x')).json.garage);
  assert.equal((await call('GET', `/api/state?have=${v2}&me=u1`)).json.me, null);
  const after = (await call('GET', '/api/state', null, login.cookie)).json.garage;
  // CrowdSec in Admin: exact proxy IPs only, the key stays on the server, and Test asks the LAPI.
  assert.match((await call('PUT', '/api/admin/crowdsec', { proxies: '10.0.0.0/8' }, login.cookie)).json.error, /isn’t an IP/);
  assert.equal((await call('PUT', '/api/admin/crowdsec', { lapiUrl: 'http://cs:8080', proxies: '10.0.0.2 10.0.0.3', failure: 'ban', key: 'bouncer-secret-1' }, login.cookie)).status, 200);
  const csSt = (await call('GET', '/api/state', null, login.cookie)).json;
  assert.deepEqual([csSt.garage.crowdsec.proxies, csSt.garage.crowdsec.failure, csSt.garage.crowdsec.hasKey, JSON.stringify(csSt).includes('bouncer-secret-1')], ['10.0.0.2, 10.0.0.3', 'ban', true, false]);
  assert.equal((await call('POST', '/api/admin/crowdsec/test', {}, login.cookie)).status, 200);
  // Signing in without Enter: the sign-in list carries PIN lengths only while it's on and CrowdSec guards sign-ins, which needs the machine login to ban.
  assert.equal((await call('PUT', '/api/admin/auth', { pinAuto: true }, login.cookie)).status, 400);
  assert.equal((await call('PUT', '/api/admin/crowdsec', { machineId: 'garage', machinePass: 'machine-secret-1' }, login.cookie)).status, 200);
  assert.equal((await call('PUT', '/api/admin/auth', { pinAuto: true }, login.cookie)).status, 200);
  assert.equal((await call('GET', '/api/state')).json.garage.users.find(x => x.id === 'u1').pinLen, 4);
  const localAuth = db.read('auth', {});
  assert.equal((await call('PUT', '/api/admin/auth', { signins: true }, login.cookie)).status, 200);
  assert.equal((await call('GET', '/api/state')).json.garage.users.find(x => x.id === 'u1').pinLen, undefined);
  assert.equal((await call('PUT', '/api/admin/auth', { pinAuto: true }, login.cookie)).status, 400);
  db.write({ auth: { ...localAuth, signins: true, google: true, providers: { keycloak: { on: true, issuer: 'https://sso.example.com', clientId: 'garage' } } }, 'secret:oauth:keycloak': 'cs-1' });
  assert.equal((await call('POST', '/api/login', { userId: 'u1', pin: '4321' })).status, 403);
  assert.equal((await call('POST', '/api/passkey/login/options', {})).status, 403);
  assert.equal((await call('POST', '/api/passkey/login', {})).status, 403);
  assert.equal((await call('POST', '/api/pin', { pin: '9999' }, login.cookie)).status, 403);
  const oauthUser = await call('POST', '/api/admin/users', { name: 'OAuth user', email: 'user@example.com' }, login.cookie);
  assert.equal(oauthUser.status, 200);
  assert.equal(oauthUser.json.code, undefined);
  assert.equal((await call('PATCH', '/api/admin/users/' + oauthUser.json.id, { setupCode: true }, login.cookie)).status, 403);
  assert.equal((await call('PATCH', '/api/admin/users/' + oauthUser.json.id, { removed: true }, login.cookie)).status, 200);
  db.write({ auth: localAuth });
  assert.equal((await call('POST', '/api/login', { userId: 'u1', pin: '4321' })).status, 200);
  assert.equal((await call('PUT', '/api/admin/crowdsec', { enabled: false, key: null }, login.cookie)).status, 200); // off again for the rest of the test
  assert.equal((await call('GET', '/api/state')).json.garage.users.find(x => x.id === 'u1').pinLen, undefined);
  assert.equal((await call('PUT', '/api/admin/auth', { pinAuto: true }, login.cookie)).status, 400);
  // Your own email and notification settings; anything else in them is dropped.
  assert.equal((await call('POST', '/api/me', { email: 'not an email' }, login.cookie)).status, 400);
  assert.equal((await call('POST', '/api/me', { email: 'Me@X.com', notify: { app: { mention: false, bogus: true }, email: { overdue: 'yes' }, digest: 'daily', quiet: ['22:00', 'late'] } }, login.cookie)).status, 200);
  const meNow = (await call('GET', '/api/state', null, login.cookie)).json.garage.users[0];
  assert.deepEqual([meNow.email, meNow.notify], ['me@x.com', { app: { mention: false }, email: {}, digest: 'daily', quiet: ['22:00', ''] }]);
  assert.equal((await call('POST', '/api/me', { partUnits: ['L', 'L', 5, '', 'way-too-long-unit'] }, login.cookie)).status, 200);
  assert.deepEqual((await call('GET', '/api/state', null, login.cookie)).json.garage.users[0].partUnits, ['L']);
  // Opened jobs follow the person, newest first, one entry per job, and don't change the garage's version.
  const v0 = (await call('GET', '/api/state', null, login.cookie)).json.version;
  for (const id of ['a', 'b', 'a']) assert.equal((await call('POST', '/api/opened', { id }, login.cookie)).status, 200);
  assert.equal((await call('POST', '/api/opened', { id: '../x' }, login.cookie)).status, 400);
  assert.deepEqual((await call('GET', '/api/opened', null, login.cookie)).json.opened.map(o => o.id), ['a', 'b']);
  assert.equal((await call('GET', '/api/state', null, login.cookie)).json.version, v0);
  assert.equal((await call('GET', '/api/opened')).status, 401);
  // The quick tour is remembered per person; only a true/false is kept.
  assert.equal((await call('POST', '/api/me', { seenTour: 'yes' }, login.cookie)).status, 200);
  assert.equal((await call('GET', '/api/state', null, login.cookie)).json.garage.users[0].seenTour, undefined);
  assert.equal((await call('POST', '/api/me', { seenTour: true }, login.cookie)).status, 200);
  assert.equal((await call('GET', '/api/state', null, login.cookie)).json.garage.users[0].seenTour, true);
  assert.deepEqual(after.vehicles, [{ id: 'v2' }]);
  assert.equal(after.users.length, 1);
  assert.equal(after.auth.signins, false);

  // Members added later are members; five wrong PINs lock the profile.
  const add = await call('POST', '/api/users', { name: 'Alex', color: '#3fcf8e', pin: '5555' });
  assert.equal(add.status, 200);
  const alexId = add.json.me;
  assert.equal((await call('GET', '/api/state')).json.garage.users.find(u => u.id === alexId).role, 'member');
  for (let i = 0; i < 5; i++) assert.equal((await call('POST', '/api/login', { userId: 'u1', pin: '0000' })).status, 401);
  assert.equal((await call('POST', '/api/login', { userId: 'u1', pin: '4321' })).status, 429);

  // Signed out: the sign-in screen's view only, no garage data or emails. JSON bodies must say they're JSON.
  const out = (await call('GET', '/api/state')).json.garage;
  assert.deepEqual([out.vehicles, out.smtp, out.log, JSON.stringify(out).includes('me@x.com'), out.users[0].hasPin], [undefined, undefined, undefined, false, true]);
  assert.equal((await fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'text/plain' }, body: JSON.stringify({ userId: alexId, pin: '5555' }) })).status, 415);
  assert.equal((await fetch(base + '/%E0%A4%A')).status, 400);
  // Scanner paths are a plain 404, never the app shell; app routes still get the shell.
  for (const x of ['/.env', '/.git/config', '/wp-admin/', '/index.php', '/x/wp-login.php']) assert.equal((await fetch(base + x)).status, 404, x);
  assert.notEqual(await (await fetch(base + '/admin')).text(), '{"error":"Not found"}'); // the shell, or "build the web app" without one
  // An admin resetting someone's PIN signs them out everywhere.
  const kim = await call('POST', '/api/users', { name: 'Kim', pin: '2468' });
  assert.equal((await call('GET', '/api/state', null, kim.cookie)).json.me, kim.json.me);
  assert.equal((await call('PATCH', '/api/admin/users/' + kim.json.me, { resetPin: true }, login.cookie)).status, 200);
  assert.equal((await call('GET', '/api/state', null, kim.cookie)).json.me, null);
  // Kim has no PIN now: only the one-time code from the reset lets someone create one, once.
  await call('PATCH', '/api/admin/users/' + kim.json.me, { role: 'admin' }, login.cookie); // admins always need a PIN
  const sKim = await call('PATCH', '/api/admin/users/' + kim.json.me, { setupCode: true }, login.cookie);
  assert.match(sKim.json.code, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  assert.equal((await call('POST', '/api/login', { userId: kim.json.me, newPin: '1111' })).json.needCode, true);
  assert.equal((await call('POST', '/api/login', { userId: kim.json.me, newPin: '1111', setupCode: 'AAAA-AAAA' })).status, 401);
  assert.equal((await call('POST', '/api/login', { userId: kim.json.me, newPin: '1111', setupCode: sKim.json.code.toLowerCase() })).status, 200);
  assert.equal((await call('PATCH', '/api/admin/users/' + kim.json.me, { setupCode: true }, login.cookie)).status, 400); // has a PIN now
  await call('PATCH', '/api/admin/users/' + kim.json.me, { removed: true }, login.cookie);
  // The activity log only grows: a save can't drop or reword old entries, and new ones are the saver's.
  const lg = (await call('GET', '/api/state', null, login.cookie)).json;
  const saved = await call('PUT', '/api/state', { version: lg.version, garage: { log: [{ id: 'new1', by: kim.json.me, text: 'did a thing' }, { ...lg.garage.log[0], text: 'rewritten' }] } }, login.cookie);
  assert.equal(saved.status, 200);
  const lg2 = (await call('GET', '/api/state', null, login.cookie)).json.garage.log;
  assert.deepEqual([lg2.length, lg2[0].id, lg2[0].by, lg2[1].text], [lg.garage.log.length + 1, 'new1', 'u1', lg.garage.log[0].text]);

  // Files: need a session; HTML is never served as a page; images are.
  const up = (body, type, name, cookie) => fetch(base + '/api/files', { method: 'POST', headers: { 'content-type': type, 'x-file-name': encodeURIComponent(name), ...(cookie ? { cookie } : {}) }, body });
  assert.equal((await up('x', 'text/plain', 'a.txt')).status, 401);
  const html = await (await up('<script>alert(1)</script>', 'text/html', 'evil.html', login.cookie)).json();
  assert.equal(html.size, 25);
  assert.equal((await fetch(base + html.src)).status, 401);
  const got = await fetch(base + html.src, { headers: { cookie: login.cookie } });
  assert.equal(got.headers.get('content-type'), 'application/octet-stream');
  assert.match(got.headers.get('content-disposition'), /^attachment/);
  assert.equal(await got.text(), '<script>alert(1)</script>');
  // An emailed .eml reads as headers, text, HTML and attachment names for the in-app preview; other files and strangers get nothing.
  const eml = ['From: Shop <shop@example.com>', 'To: me@home.com', 'Subject: Invoice 42', 'MIME-Version: 1.0', 'Content-Type: multipart/mixed; boundary=b', '', '--b', 'Content-Type: text/html; charset=utf-8', '', '<p>Total <b>$120</b></p>', '--b', 'Content-Type: text/plain; name=parts.txt', 'Content-Disposition: attachment; filename=parts.txt', '', 'pads', '--b--', ''].join('\r\n');
  const em = await (await up(eml, 'message/rfc822', 'Invoice 42.eml', login.cookie)).json();
  assert.equal((await fetch(base + em.src + '/email')).status, 401);
  const read = await (await fetch(base + em.src + '/email', { headers: { cookie: login.cookie } })).json();
  assert.deepEqual([read.from, read.to, read.subject, read.html.trim(), read.attachments.map(x => x.name)], ['Shop <shop@example.com>', 'me@home.com', 'Invoice 42', '<p>Total <b>$120</b></p>', ['parts.txt']]);
  assert.equal((await fetch(base + html.src + '/email', { headers: { cookie: login.cookie } })).status, 404);
  const img = await (await up(new Uint8Array([0xff, 0xd8, 0xff]), 'image/jpeg', 'car photo.jpg', login.cookie)).json();
  const gi = await fetch(base + img.src, { headers: { cookie: login.cookie } });
  assert.equal(gi.headers.get('content-type'), 'image/jpeg');
  assert.match(gi.headers.get('content-disposition'), /^inline; filename\*=UTF-8''car%20photo\.jpg/);
  const manual = await (await up(new Uint8Array(177 * 1024 * 1024), 'application/pdf', 'manual.pdf', login.cookie)).json(); // a 177 MB manual fits
  assert.equal(manual.size, 177 * 1024 * 1024);
  assert.equal(+(await fetch(base + manual.src, { headers: { cookie: login.cookie } })).headers.get('content-length'), 177 * 1024 * 1024);
  const pdf = await (await up('0123456789', 'application/pdf', 'range.pdf', login.cookie)).json();
  const readPdf = (range, options = {}) => fetch(base + pdf.src, { method: options.method || 'GET', headers: {
    ...(options.anonymous ? {} : { cookie: login.cookie }), range,
    ...(options.ifRange ? { 'if-range': options.ifRange } : {}),
  } });
  assert.equal((await readPdf('bytes=2-4', { anonymous: true })).status, 401);
  const head = await readPdf('bytes=2-4', { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(head.headers.get('accept-ranges'), 'bytes');
  assert.equal(head.headers.get('content-length'), '10');
  assert.equal(await head.text(), '');
  for (const [header, contentRange, contents] of [
    ['bytes=2-4', 'bytes 2-4/10', '234'], ['bytes=8-', 'bytes 8-9/10', '89'],
    ['bytes=-3', 'bytes 7-9/10', '789'], ['bytes=8-999', 'bytes 8-9/10', '89'],
  ]) {
    const response = await readPdf(header);
    assert.equal(response.status, 206);
    assert.equal(response.headers.get('content-type'), 'application/pdf');
    assert.equal(response.headers.get('content-range'), contentRange);
    assert.equal(response.headers.get('content-length'), String(contents.length));
    assert.match(response.headers.get('cache-control'), /^private/);
    assert.equal(await response.text(), contents);
  }
  const outside = await readPdf('bytes=10-');
  assert.equal(outside.status, 416);
  assert.equal(outside.headers.get('content-range'), 'bytes */10');
  for (const response of [await readPdf('bytes=1-2,6-7'), await readPdf('bytes=1-2', { ifRange: '"old"' })]) {
    assert.equal(response.status, 200);
    assert.equal(await response.text(), '0123456789');
  }
  const big = await up(new Uint8Array(1025 * 1024 * 1024), 'application/pdf', 'big.pdf', login.cookie); // a reply, not a cut-off connection
  assert.equal(big.status, 413);
  assert.match((await big.json()).error, /up to 1024 MB\. This one is 1025 MB/);

  // Admin routes are admins only; the last admin can't be demoted; sign-ins need your own PIN first.
  const alex = await call('POST', '/api/login', { userId: alexId, pin: '5555' });
  assert.equal((await call('PUT', '/api/admin/auth', { signins: true }, alex.cookie)).status, 403);
  const admin = await call('POST', '/api/users', { name: 'Sam', color: '#3fcf8e' }); // a member with no PIN
  assert.equal(admin.status, 200);
  const u1 = login.cookie; // u1's session from earlier still works
  assert.equal((await call('PATCH', '/api/admin/users/u1', { role: 'member' }, u1)).status, 400);
  assert.equal((await call('PATCH', `/api/admin/users/${alexId}`, { role: 'admin' }, u1)).status, 200);
  assert.equal((await call('PATCH', '/api/admin/users/u1', { removed: true }, u1)).status, 400);

  // TOTP: set up, then sign-in needs the code after the PIN, or the code alone.
  const start = await call('POST', '/api/totp/start', {}, u1);
  assert.equal((await call('POST', '/api/totp/verify', { code: '000000' }, u1)).status, 400);
  assert.equal((await call('POST', '/api/totp/verify', { code: codeAt(start.json.secret, Date.now() / 1000) }, u1)).status, 200);
  const st2 = (await call('GET', '/api/state', null, u1)).json;
  assert.equal(st2.garage.users.find(x => x.id === 'u1').hasTotp, true);
  assert.equal(JSON.stringify(st2).includes(start.json.secret), false);
  const alexAdmin = await call('POST', '/api/login', { userId: alexId, pin: '5555' }); // no app, so straight in
  assert.ok(alexAdmin.cookie);
  // u1 is locked after the bad PINs above, so the sign-in flow is checked with Sam.
  const sam = await call('POST', '/api/login', { userId: admin.json.me });
  assert.equal(sam.status, 200);
  const samStart = await call('POST', '/api/totp/start', {}, sam.cookie);
  await call('POST', '/api/totp/verify', { code: codeAt(samStart.json.secret, Date.now() / 1000) }, sam.cookie);
  await call('POST', '/api/pin', { pin: '2468' }, sam.cookie);
  const s1 = await call('POST', '/api/login', { userId: admin.json.me, pin: '2468' });
  assert.equal(s1.json.tfa, true);
  assert.equal(s1.cookie, '');
  assert.equal((await call('POST', '/api/login/totp', { ticket: s1.json.ticket, code: '000000' })).status, 401);
  const s2 = await call('POST', '/api/login/totp', { ticket: s1.json.ticket, code: codeAt(samStart.json.secret, Date.now() / 1000) });
  assert.equal(s2.status, 200);
  assert.ok(s2.cookie.startsWith('garage_session='));
  const s3 = await call('POST', '/api/login', { userId: admin.json.me, code: codeAt(samStart.json.secret, Date.now() / 1000) });
  assert.equal(s3.status, 200);
  // The PIN box takes the code too.
  assert.equal((await call('POST', '/api/login', { userId: admin.json.me, pin: codeAt(samStart.json.secret, Date.now() / 1000) })).status, 200);
  // A passkey is its own way in: with two-factor not required, the PIN alone still signs in. Always use two steps (or a requirement) asks for it after the PIN.
  db.write({ ['passkeys:' + alexId]: [{ id: 'k1', name: 'Phone', at: '' }] });
  assert.ok((await call('POST', '/api/login', { userId: alexId, pin: '5555' })).cookie);
  assert.equal((await call('POST', '/api/me', { mfa: true }, alexAdmin.cookie)).status, 200);
  const a2 = await call('POST', '/api/login', { userId: alexId, pin: '5555' });
  assert.deepEqual([a2.json.tfa, a2.json.passkey, a2.cookie], [true, true, '']);
  assert.equal((await call('GET', '/api/state')).json.garage.users.find(x => x.id === alexId).must2, true); // the sign-in screen knows not to offer the code instead of the PIN
  await call('POST', '/api/me', { mfa: false }, alexAdmin.cookie); db.write({ ['passkeys:' + alexId]: [] });
  // With two steps on, the authenticator code no longer stands in for the PIN.
  await call('POST', '/api/me', { mfa: true }, s2.cookie);
  assert.equal((await call('POST', '/api/login', { userId: admin.json.me, code: codeAt(samStart.json.secret, Date.now() / 1000) })).status, 401);
  assert.equal((await call('POST', '/api/login', { userId: admin.json.me, pin: codeAt(samStart.json.secret, Date.now() / 1000) })).status, 401);
  await call('POST', '/api/me', { mfa: false }, s2.cookie);
  // Requiring two-factor stops people turning their app off.
  assert.equal((await call('PUT', '/api/admin/auth', { tfaRequire: 'all' }, alexAdmin.cookie)).status, 200);
  assert.equal((await call('DELETE', '/api/totp', null, sam.cookie)).status, 400);
  // Sign-ins on needs the admin's own PIN, which Alex has.
  assert.equal((await call('PUT', '/api/admin/auth', { signins: true }, alexAdmin.cookie)).status, 200);
  assert.equal((await call('POST', '/api/users', { name: 'Late', color: '#3fcf8e' })).status, 403);

  // AI and SMTP: admins only, secrets never sent back, AI off by default.
  assert.equal((await call('PUT', '/api/admin/ai', { enabled: true }, sam.cookie)).status, 403);
  assert.equal((await call('POST', '/api/ai', { prompt: 'hi' }, sam.cookie)).status, 400);
  assert.equal((await call('PUT', '/api/admin/ai', { enabled: true, provider: 'anthropic', apiKey: 'sk-secret-123' }, alexAdmin.cookie)).status, 200);
  assert.equal((await call('PUT', '/api/admin/smtp', { host: 'smtp.x.com', pass: 'smtp-secret-456', port: 'not a number' }, alexAdmin.cookie)).status, 200);
  const st3 = (await call('GET', '/api/state', null, sam.cookie)).json;
  assert.equal(st3.garage.ai.hasKey, true);
  assert.equal(st3.garage.smtp.hasPass, true);
  assert.equal(st3.garage.smtp.port, 587); // wrong type ignored
  assert.equal(JSON.stringify(st3).includes('sk-secret-123') || JSON.stringify(st3).includes('smtp-secret-456'), false);
  assert.equal((await call('POST', '/api/ai', { prompt: 'x'.repeat(60001) }, sam.cookie)).status, 400);
  assert.equal((await call('POST', '/api/ai', { messages: [{ role: 'user', content: 'q' }, { role: 'assistant', content: 'a' }] }, sam.cookie)).status, 400); // must end with the owner's turn
  assert.equal((await call('PUT', '/api/admin/ai', { small: 'maybe' }, alexAdmin.cookie)).status, 400);
  assert.equal((await call('PUT', '/api/admin/ai', { ctx: 512 }, alexAdmin.cookie)).status, 400);
  assert.equal((await call('PUT', '/api/admin/ai', { small: 'on', ctx: 16384 }, alexAdmin.cookie)).status, 200);
  assert.deepEqual([(await call('GET', '/api/state', null, sam.cookie)).json.garage.ai.small, (await call('GET', '/api/state', null, sam.cookie)).json.garage.ai.ctx], ['on', 16384]);
  // Every request is counted per month, failed ones too, for Admin › AI help.
  assert.equal((await call('PUT', '/api/admin/ai', { provider: 'ollama', baseUrl: 'http://127.0.0.1:9' }, alexAdmin.cookie)).status, 200);
  assert.equal((await call('POST', '/api/ai', { prompt: 'q' }, sam.cookie)).status, 502);
  assert.equal((await call('POST', '/api/ai', { prompt: 'q', image: 'data:text/html;base64,AAAA' }, sam.cookie)).status, 400); // only photos
  assert.deepEqual(Object.values((await call('GET', '/api/state', null, sam.cookie)).json.garage.aiUsage), [{ req: 1, fail: 1, inTok: 0, outTok: 0 }]);
  // A second AI answers when the first doesn't; its key stays on the server, and moving it up trades places with the first.
  {
    const ai = async () => (await call('GET', '/api/state', null, alexAdmin.cookie)).json.garage.ai, auths = [];
    const llm = createServer((q, r) => { auths.push(q.headers.authorization); q.resume(); r.end(JSON.stringify({ message: { content: 'hello' } })); });
    await new Promise(r => llm.listen(0, '127.0.0.1', r));
    assert.equal((await call('POST', '/api/admin/ai/more', {}, sam.cookie)).status, 403);
    const { id } = (await call('POST', '/api/admin/ai/more', {}, alexAdmin.cookie)).json, P = '/api/admin/ai/more/' + id, baseUrl = `http://127.0.0.1:${llm.address().port}`;
    assert.equal((await call('PUT', P, { provider: 'nope' }, alexAdmin.cookie)).status, 400);
    assert.equal((await call('PUT', P, { provider: 'ollama', baseUrl, apiKey: 'second-key-789' }, alexAdmin.cookie)).status, 200);
    assert.deepEqual((await call('POST', '/api/ai', { prompt: 'q' }, sam.cookie)).json, { text: 'hello' });
    assert.deepEqual(auths, ['Bearer second-key-789']);
    let a = await ai();
    assert.match(a.error, /Couldn’t reach/);
    assert.deepEqual(a.more, [{ id, provider: 'ollama', model: '', baseUrl, ctx: 8192, hasKey: true, error: '' }]);
    assert.equal(JSON.stringify((await call('GET', '/api/state', null, alexAdmin.cookie)).json).includes('second-key-789'), false);
    assert.equal((await call('PUT', P, { up: true }, alexAdmin.cookie)).status, 200);
    a = await ai();
    assert.deepEqual([a.baseUrl, a.enabled, a.small, a.more[0].baseUrl, a.more[0].ctx], [baseUrl, true, 'on', 'http://127.0.0.1:9', 16384]);
    assert.equal((await call('POST', '/api/admin/ai/test', {}, alexAdmin.cookie)).status, 200);
    assert.equal(auths.at(-1), 'Bearer second-key-789'); // the key moved with it
    assert.equal((await call('POST', P + '/test', {}, alexAdmin.cookie)).status, 400);
    await call('PUT', P, { up: true }, alexAdmin.cookie); // and back
    assert.equal((await call('DELETE', P, null, alexAdmin.cookie)).status, 200);
    assert.deepEqual((await ai()).more, []);
    llm.close();
  }
  assert.equal((await call('PUT', '/api/admin/ai', { provider: 'anthropic', baseUrl: '' }, alexAdmin.cookie)).status, 200);

  // Cloudflare tunnel: admins only, checks input, keeps the token out of state, starts and stops cloudflared.
  const T = '/api/admin/tunnel';
  assert.equal((await call('PUT', T, { enabled: true }, sam.cookie)).status, 403);
  assert.equal((await call('PUT', T, { enabled: true }, alexAdmin.cookie)).status, 400);
  assert.match((await call('PUT', T, { accountId: 'nope' }, alexAdmin.cookie)).json.error, /account ID/);
  assert.match((await call('PUT', T, { appUrl: 'https://x.com/path' }, alexAdmin.cookie)).json.error, /no path/);
  assert.equal((await call('PUT', T, { accountId: 'A'.repeat(32), token: 'cf-secret-token-0123456789-abcdefgh', appUrl: 'garage.example.com' }, alexAdmin.cookie)).status, 200);
  assert.equal((await call('PUT', T, { enabled: true }, alexAdmin.cookie)).status, 200);
  assert.deepEqual(started.filter(x => x !== 'stop'), ['RUNTOK']);
  const st4 = (await call('GET', '/api/state', null, alexAdmin.cookie)).json;
  assert.deepEqual([st4.garage.tunnel.appUrl, st4.garage.tunnel.hasToken, st4.garage.tunnel.status, !!st4.garage.tunnel.appliedAt], ['https://garage.example.com', true, 'connected', true]);
  assert.equal(/cf-secret-token|RUNTOK/.test(JSON.stringify(st4)), false);
  assert.deepEqual((await call('GET', T, null, alexAdmin.cookie)).json.logs, ['INF hi']);
  // People follow the allowed list once there is one: added with an email, swapped when it changes, dropped when removed.
  const allow = () => db.read('tunnel').allow;
  const kit = (await call('POST', '/api/admin/users', { name: 'Kit', email: 'kit@x.com' }, alexAdmin.cookie)).json.id;
  assert.equal(allow(), ''); // no list yet: the App URL stays open
  assert.equal((await call('PUT', T, { allow: 'alex@x.com @fam.com' }, alexAdmin.cookie)).status, 200);
  const lee = (await call('POST', '/api/admin/users', { name: 'Lee', email: 'Lee@X.com' }, alexAdmin.cookie)).json.id;
  await call('POST', '/api/admin/users', { name: 'Fam', email: 'jo@fam.com' }, alexAdmin.cookie); // the @fam.com entry covers it
  assert.equal(allow(), 'alex@x.com\n@fam.com\nlee@x.com');
  await call('PATCH', '/api/admin/users/' + lee, { email: 'lee@y.com' }, alexAdmin.cookie);
  assert.equal(allow(), 'alex@x.com\n@fam.com\nlee@y.com');
  await call('PATCH', '/api/admin/users/' + lee, { removed: true }, alexAdmin.cookie);
  await call('PATCH', '/api/admin/users/' + kit, { removed: true }, alexAdmin.cookie);
  assert.equal(allow(), 'alex@x.com\n@fam.com');
  assert.equal((await call('PUT', T, { token: null }, alexAdmin.cookie)).status, 200);
  assert.equal(started.at(-1), 'stop');
  assert.equal((await call('GET', '/api/state', null, alexAdmin.cookie)).json.garage.tunnel.enabled, false);
});

test('Docker variables set up and run the tunnel on start', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'garage-')), db = openDb(dir), started = [];
  const fakeRun = { start: t => started.push(t), stop: () => {}, state: () => ({ status: 'stopped', logs: [] }) };
  const cfFetch = async url => ({ status: 200, json: async () => ({ success: true, result: url.endsWith('/token') ? 'RUNTOK' : url.includes('/zones?') ? [{ id: 'z' }] : /\?|\/access\/(apps|policies)$/.test(url) ? [] : { id: 'x' } }) });
  createApp(db, dir, { tunnel: fakeRun, cfFetch, env: { CLOUDFLARE_API_TOKEN: 't'.repeat(40), CLOUDFLARE_ACCOUNT_ID: 'b'.repeat(32), APP_HOSTNAME: 'garage.example.com', ACCESS_EMAILS: 'a@x.com,b@x.com' } });
  for (let i = 0; i < 50 && !started.length; i++) await new Promise(ok => setTimeout(ok, 10));
  assert.deepEqual(started, ['RUNTOK']);
  assert.deepEqual([db.read('tunnel').appUrl, db.read('tunnel').allow], ['https://garage.example.com', 'a@x.com\nb@x.com']);
  createApp(db, dir, { tunnel: fakeRun, env: { TUNNEL_TOKEN: 'HAND' } });
  assert.equal(started.at(-1), 'HAND');
  db.close(); rmSync(dir, { recursive: true, force: true });
});

test('the environment wins on start, its fields stay editable, and the export is the running config', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'garage-')), db = openDb(dir), fakePass = 'fixture' + process.pid; // made up per run, not a credential
  const app = createApp(db, dir, { tunnel: { start() {}, stop() {}, state: () => ({ status: 'stopped', logs: [] }) }, env: { AI_ENABLED: 'true', AI_MODEL: 'm1', SMTP_PASSWORD: fakePass, GARAGE_UNITS: 'mi' } });
  await new Promise(r => app.listen(0, r));
  const base = `http://127.0.0.1:${app.address().port}`;
  const call = async (method, path, body, cookie) => { const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, json: await r.json(), cookie: r.headers.get('set-cookie')?.split(';')[0] }; };
  await call('PUT', '/api/state', { garage: { users: [{ id: 'u1', name: 'You', role: 'admin' }], settings: { units: 'km', currency: '$' } } });
  const me = await call('POST', '/api/login', { userId: 'u1', newPin: '1234' });
  const st = (await call('GET', '/api/state', null, me.cookie)).json;
  assert.deepEqual([st.garage.ai.enabled, st.garage.ai.model, st.garage.smtp.hasPass, st.garage.settings.units], [true, 'm1', true, 'mi']);
  assert.deepEqual(st.garage.envLocked, ['GARAGE_UNITS', 'AI_ENABLED', 'AI_MODEL', 'SMTP_PASSWORD']);
  assert.equal((await call('PUT', '/api/admin/ai', { model: 'other', provider: 'ollama' }, me.cookie)).status, 200);
  await call('PUT', '/api/state', { version: st.version, garage: { settings: { ...st.garage.settings, units: 'km' } } }, me.cookie);
  assert.equal((await call('GET', '/api/state', null, me.cookie)).json.garage.settings.units, 'km');
  const ex = (await call('GET', '/api/admin/env', null, me.cookie)).json;
  assert.match(ex.text, /^AI_PROVIDER=ollama$/m); assert.match(ex.text, /^AI_MODEL=other$/m); assert.match(ex.text, /^GARAGE_UNITS=km$/m); assert.match(ex.text, /^SMTP_PASSWORD=change-me-smtp-password$/m);
  assert.equal((await call('GET', '/api/admin/env?secrets=1', null, me.cookie)).json.text.includes(`\nSMTP_PASSWORD=${fakePass}\n`), true);
  app.close(); db.close(); rmSync(dir, { recursive: true, force: true });
});

test('Fail2Ban challenges automatic bans, keeps manual bans and reblocks after a failed retry', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'garage-'));
  const db = openDb(dir);
  mkdirSync(join(dir, 'bans'));
  mkdirSync(join(dir, 'log'));
  const app = createApp(db, dir, {
    env: { GARAGE_FAIL2BAN_DIR: dir, CROWDSEC_TRUSTED_PROXIES: '127.0.0.1', TURNSTILE_SITE_KEY: 'site', TURNSTILE_SECRET_KEY: 'secret' },
    mail: false,
    csFetch: async (url, opts) => {
      assert.equal(url.hostname, 'challenges.cloudflare.com');
      assert.equal(opts.body.get('secret'), 'secret');
      assert.equal(opts.body.get('remoteip'), '192.0.2.10');
      return { json: async () => ({ success: opts.body.get('response') === 'valid' }) };
    },
  });
  await new Promise(r => app.listen(0, '127.0.0.1', r));
  t.after(() => { app.close(); db.close(); rmSync(dir, { recursive: true, force: true }); });
  const call = (ip, path = '/api/state', payload) => fetch(`http://127.0.0.1:${app.address().port}${path}`, {
    headers: { 'x-forwarded-for': ip, 'content-type': 'application/json' },
    ...(payload ? { method: 'POST', body: JSON.stringify(payload) } : {}),
  });
  const expires = Math.floor(Date.now() / 1000) + 60;
  writeFileSync(join(dir, 'bans', '192.0.2.10'), `${expires} auth`);
  writeFileSync(join(dir, 'bans', '192.0.2.11'), `${expires} manual`);
  writeFileSync(join(dir, 'bans', '192.0.2.12'), String(expires));
  assert.equal((await call('192.0.2.11')).status, 403);
  assert.equal((await call('192.0.2.12')).status, 403);
  assert.equal((await (await call('192.0.2.10')).json()).challenge, 'site');
  assert.equal((await call('192.0.2.10', '/api/login/totp', {})).status, 403);
  assert.equal((await call('192.0.2.10', '/api/challenge', { token: 'invalid' })).status, 400);
  assert.equal((await call('192.0.2.10', '/api/challenge', { token: 'valid' })).status, 200);
  assert.equal((await (await call('192.0.2.10')).json()).challenge, undefined);
  assert.equal((await call('192.0.2.10', '/api/login/totp', {})).status, 401);
  assert.equal((await call('192.0.2.10')).status, 403);
  rmSync(join(dir, 'bans', '192.0.2.10'));
  assert.equal((await call('192.0.2.10')).status, 200);
  // a wrong API key is logged for Fail2Ban like a failed sign-in; no key at all is not
  const api = (ip, auth) => fetch(`http://127.0.0.1:${app.address().port}/api/v1/cars`, { headers: { 'x-forwarded-for': ip, ...(auth ? { authorization: auth } : {}) } });
  assert.equal((await api('192.0.2.20', 'Bearer garage_' + '0'.repeat(64))).status, 401);
  assert.equal((await api('192.0.2.21', 'Bearer nonsense')).status, 401);
  assert.equal((await api('192.0.2.22')).status, 401);
  const lines = readFileSync(join(dir, 'log', 'auth.log'), 'utf8');
  assert.match(lines, /garage_auth_failed 192\.0\.2\.20\n/);
  assert.match(lines, /garage_auth_failed 192\.0\.2\.21\n/);
  assert.doesNotMatch(lines, /192\.0\.2\.22/);
});

test('task whiteboards are authenticated, retain Excalidraw data and follow completed tasks', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'garage-whiteboard-')), db = openDb(dir);
  const app = createApp(db, dir, { env: {}, mail: false });
  await new Promise(resolve => app.listen(0, '127.0.0.1', resolve));
  t.after(() => { app.close(); db.close(); rmSync(dir, { recursive: true, force: true }); });

  const url = `http://127.0.0.1:${app.address().port}`, path = '/api/vehicles/car/tasks/task/whiteboard';
  let cookie = '';
  const call = async (route, method = 'GET', payload) => {
    const response = await fetch(url + route, { method, headers: { cookie, 'content-type': 'application/json' }, body: payload === undefined ? undefined : JSON.stringify(payload) });
    return { status: response.status, json: await response.json(), cookie: response.headers.get('set-cookie') };
  };
  assert.equal((await call(path)).status, 401);
  const setup = await call('/api/setup', 'POST', { name: 'Trent', pin: '1234' });
  assert.equal(setup.status, 200);
  cookie = setup.cookie.split(';')[0];
  db.write({ vehicles: [{ id: 'car' }, { id: 'other' }], boards: { car: { backlog: [{ id: 'task' }] } } });
  assert.deepEqual((await call(path)).json, { scene: null });
  assert.equal((await call(path.replace('/car/', '/other/'))).status, 404);
  assert.equal((await call(path, 'PUT', { type: 'excalidraw', version: 2, elements: [{}] })).status, 400);

  const scene = {
    type: 'excalidraw', version: 2, source: 'https://excalidraw.com',
    elements: [{ id: 'image', type: 'image', fileId: 'photo' }],
    appState: { viewBackgroundColor: '#fff' },
    files: { photo: { id: 'photo', mimeType: 'image/png', dataURL: 'data:image/png;base64,AA==' } },
  };
  const saved = await call(path, 'PUT', scene);
  assert.equal(saved.status, 200);
  assert.deepEqual(saved.json.scene, scene);
  assert.equal(saved.json.updatedBy, setup.json.me);
  assert.ok(Number.isFinite(Date.parse(saved.json.updatedAt)));
  assert.equal(JSON.stringify((await call('/api/state')).json).includes(scene.files.photo.dataURL), false);

  db.write({ boards: { car: { done: [{ id: 'task' }] } } });
  assert.deepEqual((await call(path)).json, saved.json);
  assert.deepEqual((await call(path, 'DELETE')).json, { scene: null });
  assert.deepEqual((await call(path)).json, { scene: null });
  db.write({ boards: { car: { done: [] } } });
  assert.equal((await call(path, 'PUT', scene)).status, 404);
});


test('setup issues one admin, cross-site changes are rejected, and old session tokens expire', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'garage-security-')), db = openDb(dir);
  const app = createApp(db, dir, { env: {}, mail: false });
  await new Promise(resolve => app.listen(0, '127.0.0.1', resolve));
  t.after(() => { app.close(); db.close(); rmSync(dir, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${app.address().port}`;
  const setup = name => fetch(base + '/api/setup', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, pin: '1234' }),
  });
  const results = await Promise.all([setup('One'), setup('Two')]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 403]);
  const cookie = results.find(r => r.ok).headers.get('set-cookie').split(';')[0];
  assert.equal(db.read('users', []).length, 1);

  const crossSite = await fetch(base + '/api/logout', { method: 'POST', headers: { cookie, 'sec-fetch-site': 'cross-site' } });
  assert.equal(crossSite.status, 403);
  const state = () => fetch(base + '/api/state', { headers: { cookie } }).then(r => r.json());
  assert.ok((await state()).me);
  const raw = new DatabaseSync(join(dir, 'garage.db'));
  try { raw.prepare('UPDATE sessions SET created = ?').run('2000-01-01T00:00:00.000Z'); }
  finally { raw.close(); }
  assert.equal((await state()).me, null);
});

test('admin sign-in history stores the trusted client IP, device and PIN method', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'garage-sign-ins-')), db = openDb(dir);
  const app = createApp(db, dir, {
    env: { CROWDSEC_TRUSTED_PROXIES: '127.0.0.1', CROWDSEC_LAPI_URL: 'http://crowdsec:8080', BOUNCER_KEY_garage: 'local-test' },
    csFetch: async url => ({ ok: true, json: async () => url.searchParams.get('ip') === '192.0.2.99' ? [{ type: 'ban' }] : [] }),
    mail: false,
  });
  await new Promise(resolve => app.listen(0, '127.0.0.1', resolve));
  t.after(() => { app.close(); db.close(); rmSync(dir, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${app.address().port}`;
  const setup = await fetch(base + '/api/setup', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Admin', pin: '1234' }),
  });
  const { me } = await setup.json();
  const login = await fetch(base + '/api/login', {
    method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': 'Garage test browser', 'x-forwarded-for': '192.0.2.13' },
    body: JSON.stringify({ userId: me, pin: '1234' }),
  });
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie').split(';')[0];
  assert.equal((await fetch(base + '/api/admin/security-activity')).status, 403);
  const { entries } = await (await fetch(base + '/api/admin/security-activity', { headers: { cookie } })).json();
  assert.equal(entries[0].by, me);
  assert.equal(entries[0].method, 'PIN');
  assert.equal(entries[0].ip, '192.0.2.13');
  assert.equal(entries[0].device, 'Garage test browser');
  assert.equal(entries[1].method, 'PIN setup');
  for (let count = 0; count < 2; count++) {
    assert.equal((await fetch(base + '/api/state', { headers: { 'x-forwarded-for': '192.0.2.99' } })).status, 403);
  }
  const activity = await (await fetch(base + '/api/admin/security-activity', { headers: { cookie } })).json();
  const bans = activity.entries.filter(entry => entry.source === 'CrowdSec');
  assert.equal(bans.length, 1);
  assert.equal(bans[0].ip, '192.0.2.99');
  assert.equal(bans[0].text, 'matched an active ban');
});

test('a private calendar feed: made, read without signing in, replaced and turned off', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'garage-cal-')), db = openDb(dir);
  const app = createApp(db, dir, { env: {}, mail: false });
  await new Promise(resolve => app.listen(0, '127.0.0.1', resolve));
  t.after(() => { app.close(); db.close(); rmSync(dir, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${app.address().port}`, json = { 'content-type': 'application/json' };
  const { me } = await (await fetch(base + '/api/setup', { method: 'POST', headers: json, body: JSON.stringify({ name: 'Admin', pin: '1234' }) })).json();
  const cookie = (await fetch(base + '/api/login', { method: 'POST', headers: json, body: JSON.stringify({ userId: me, pin: '1234' }) })).headers.get('set-cookie').split(';')[0];
  const feed = (method, c = cookie) => fetch(base + '/api/calendar-feed', { method, headers: c ? { cookie: c } : {} });
  assert.equal((await feed('POST', '')).status, 401);
  assert.equal((await (await feed('GET')).json()).token, null);
  const { token } = await (await feed('POST')).json();
  const read = tk => fetch(`${base}/p/cal/${tk}.ics`);
  const ok = await read(token);
  assert.equal(ok.status, 200);
  assert.match(ok.headers.get('content-type'), /^text\/calendar/);
  assert.match(await ok.text(), /^BEGIN:VCALENDAR\r\n/);
  assert.equal((await read('x'.repeat(32))).status, 404);
  const { token: next } = await (await feed('POST')).json();
  assert.notEqual(next, token);
  assert.equal((await read(token)).status, 404);
  assert.equal((await read(next)).status, 200);
  assert.equal((await feed('DELETE')).status, 200);
  assert.equal((await read(next)).status, 404);
});

test('a sign-in is said in plain words in the container log', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'garage-say-')), db = openDb(dir), lines = [], orig = console.log;
  console.log = (...a) => { lines.push(a.join(' ')); };
  const app = createApp(db, dir, { env: { CROWDSEC_TRUSTED_PROXIES: '127.0.0.1' }, mail: false });
  await new Promise(resolve => app.listen(0, '127.0.0.1', resolve));
  t.after(() => { console.log = orig; app.close(); db.close(); rmSync(dir, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${app.address().port}`, json = { 'content-type': 'application/json' };
  const { me } = await (await fetch(base + '/api/setup', { method: 'POST', headers: json, body: JSON.stringify({ name: 'Admin', pin: '1234' }) })).json();
  await fetch(base + '/api/login', { method: 'POST', headers: { ...json, 'x-forwarded-for': '192.0.2.13' }, body: JSON.stringify({ userId: me, pin: '1234' }) });
  assert.ok(lines.includes('Garage: Admin signed in (PIN) from 192.0.2.13'), lines.join('\n'));
});

test('view-only people can read and manage their own sign-in but change no garage data', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'garage-viewer-')), db = openDb(dir);
  const app = createApp(db, dir, { env: {}, mail: false });
  await new Promise(resolve => app.listen(0, '127.0.0.1', resolve));
  t.after(() => { app.close(); db.close(); rmSync(dir, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${app.address().port}`;
  const call = async (method, path, body, cookie) => {
    const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, json: await r.json().catch(() => ({})), cookie: (r.headers.get('set-cookie') || '').split(';')[0] };
  };
  await call('PUT', '/api/state', { garage: { users: [{ id: 'u1', name: 'Admin', color: '#5b84ff', role: 'admin' }], vehicles: [{ id: 'v1' }], settings: {} } });
  const admin = (await call('POST', '/api/login', { userId: 'u1', newPin: '4321' })).cookie;
  const vi = await call('POST', '/api/users', { name: 'Vi', pin: '2468' });
  assert.equal((await call('PATCH', '/api/admin/users/' + vi.json.me, { role: 'viewer' }, admin)).status, 200);

  const st = await call('GET', '/api/state', null, vi.cookie);
  assert.deepEqual([st.status, st.json.me, st.json.garage.users.find(u => u.id === vi.json.me).role], [200, vi.json.me, 'viewer']);
  assert.equal((await call('PUT', '/api/state', { version: st.json.version, garage: { vehicles: [] } }, vi.cookie)).status, 403);
  assert.equal((await call('POST', '/api/files', {}, vi.cookie)).status, 403);
  assert.equal((await call('POST', '/api/ai', { messages: [{ role: 'user', content: 'hi' }] }, vi.cookie)).status, 403);
  assert.equal((await call('PUT', '/api/vehicles/v1/tasks/t1/whiteboard', { elements: [] }, vi.cookie)).status, 403);
  assert.equal((await call('POST', '/api/me', { color: '#3fcf8e' }, vi.cookie)).status, 200); // their own profile is still theirs

  // Shared paperwork: members and admins make a link; anyone can open it, sandboxed; turning it off takes it away.
  const shareUp = (vid, body, cookie, type = 'text/html') => fetch(base + '/api/shares?vid=' + vid, { method: 'POST', headers: { 'content-type': type, ...(cookie ? { cookie } : {}) }, body });
  assert.equal((await shareUp('v1', '<p>x</p>')).status, 401);
  assert.equal((await shareUp('v1', '<p>x</p>', vi.cookie)).status, 403);
  assert.equal((await shareUp('nope', '<p>x</p>', admin)).status, 404);
  assert.equal((await shareUp('v1', '<p>x</p>', admin, 'image/png')).status, 415);
  const sh = await (await shareUp('v1', '<h1>Handover pack</h1>', admin)).json();
  assert.match(sh.token, /^[\w-]{32}$/);
  const pub = await fetch(base + '/p/' + sh.token);
  assert.deepEqual([pub.status, pub.headers.get('content-type'), await pub.text()], [200, 'text/html; charset=utf-8', '<h1>Handover pack</h1>']);
  assert.match(pub.headers.get('content-security-policy'), /^sandbox allow-scripts allow-modals[^;]*; default-src 'none'/);
  assert.match(pub.headers.get('content-security-policy'), /form-action 'none'/);
  assert.equal(pub.headers.get('x-robots-tag'), 'noindex, nofollow');
  const listed = (await call('GET', '/api/shares', null, vi.cookie)).json.shares;
  assert.deepEqual(listed.map(x => [x.token, x.vid, x.by]), [[sh.token, 'v1', 'u1']]);
  assert.equal((await call('DELETE', '/api/shares/' + sh.token, null, vi.cookie)).status, 403);
  assert.equal((await fetch(base + '/p/' + sh.token.replace(/.$/, c => (c === 'A' ? 'B' : 'A')))).status, 404);
  assert.equal((await call('DELETE', '/api/shares/' + sh.token, null, admin)).status, 200);
  assert.equal((await fetch(base + '/p/' + sh.token)).status, 404);
  assert.equal((await call('DELETE', '/api/shares/' + sh.token, null, admin)).status, 404);
  // A link to one job belongs to that job, which has to be on that car.
  const sv = (await call('GET', '/api/state', null, admin)).json.version;
  assert.equal((await call('PUT', '/api/state', { version: sv, garage: { boards: { v1: { progress: [{ id: 'job1', title: 'Brakes' }] } } } }, admin)).status, 200);
  assert.equal((await shareUp('v1&task=nope', '<p>x</p>', admin)).status, 404);
  const js = await (await shareUp('v1&task=job1', '<h1>Brakes</h1>', admin)).json();
  assert.equal(await (await fetch(base + '/p/' + js.token)).text(), '<h1>Brakes</h1>');
  assert.equal((await call('GET', '/api/shares', null, admin)).json.shares[0].task, 'job1');
  assert.equal((await call('DELETE', '/api/shares/' + js.token, null, admin)).status, 200);
  assert.equal((await call('GET', '/api/state', null, admin)).json.garage.vehicles.length, 1);

  // Made a member again, they can save.
  assert.equal((await call('PATCH', '/api/admin/users/' + vi.json.me, { role: 'member' }, admin)).status, 200);
  const st2 = await call('GET', '/api/state', null, vi.cookie);
  assert.equal((await call('PUT', '/api/state', { version: st2.json.version, garage: { vehicles: [] } }, vi.cookie)).status, 200);
  // Admins can add someone as view-only directly; any other role is refused.
  const added = await call('POST', '/api/admin/users', { name: 'Gran', role: 'viewer' }, admin);
  assert.equal((await call('GET', '/api/state', null, admin)).json.garage.users.find(u => u.id === added.json.id).role, 'viewer');
  await call('PATCH', '/api/admin/users/' + added.json.id, { role: 'owner' }, admin);
  assert.equal((await call('GET', '/api/state', null, admin)).json.garage.users.find(u => u.id === added.json.id).role, 'viewer');
});

test('link titles need sign-in, take only web addresses, and never reach private addresses', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'garage-links-')), db = openDb(dir);
  const app = createApp(db, dir, { env: {}, mail: false });
  await new Promise(resolve => app.listen(0, '127.0.0.1', resolve));
  t.after(() => { app.close(); db.close(); rmSync(dir, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${app.address().port}`;
  const get = async (u, cookie) => { const r = await fetch(base + '/api/link-title?url=' + encodeURIComponent(u), { headers: cookie ? { cookie } : {} }); return { status: r.status, json: await r.json() }; };
  await fetch(base + '/api/state', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ garage: { users: [{ id: 'u1', name: 'Admin', color: '#5b84ff', role: 'admin' }], settings: {} } }) });
  const login = await fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ userId: 'u1', newPin: '4321' }) });
  const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
  assert.equal((await get('https://example.com/')).status, 401);
  assert.equal((await get('file:///etc/passwd', cookie)).status, 400);
  assert.equal((await get('javascript:alert(1)', cookie)).status, 400);
  assert.deepEqual(await get(base + '/api/state', cookie), { status: 200, json: { title: '' } }); // Garage itself, on a private address
});

test('API with API keys', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'garage-')), db = openDb(dir), app = createApp(db, dir, { tunnel: { start() {}, stop() {}, state: () => ({ status: 'stopped' }) }, mail: false, ghFetch: async () => ({ ok: false, status: 503 }) });
  await new Promise(r => app.listen(0, r));
  t.after(() => { app.close(); db.close(); rmSync(dir, { recursive: true, force: true }); });
  const base = `http://localhost:${app.address().port}`;
  const call = async (method, path, body, headers = {}) => {
    const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, json: await r.json().catch(() => null), cookie: (r.headers.get('set-cookie') || '').split(';')[0] };
  };
  const admin = (await call('POST', '/api/setup', { name: 'Trent', pin: '123456' })).cookie, A = { cookie: admin };
  let v = (await call('GET', '/api/state', null, A)).json.version;
  const board = { backlog: [{ id: 't1', title: 'Rough idle', activity: [{ id: 'a1', text: 'Found a vacuum leak' }] }], next: [], parts: [], progress: [], done: [] };
  assert.equal((await call('PUT', '/api/state', { version: v, garage: { vehicles: [{ id: 'v1', name: 'Mariner' }, { id: 'v2', name: 'Other' }], records: [{ id: 'r1', vid: 'v1', title: 'Oil' }, { id: 'r2', vid: 'v2', title: 'Tyres' }], parts: [{ id: 'p1', vid: 'v1', cardId: 't1', name: 'Hose' }], reminders: [{ id: 'm1', vid: 'v1', title: 'Oil change', repeatDist: 10000, dueOdo: 1500 }, { id: 'm2', vid: 'v1', title: 'Fit tow bar' }, { id: 'm3', vid: 'v2', title: 'Wipers' }], boards: { v1: board }, notes: { v1: 'Needs 98' } } }, A)).status, 200);

  // No key, a wrong key, or a write: refused.
  assert.equal((await call('GET', '/api/v1/cars')).status, 401);
  assert.equal((await call('GET', '/api/v1/cars', null, { authorization: 'Bearer garage_' + '0'.repeat(64) })).status, 401);
  const made = await call('POST', '/api/apikeys', { name: 'Home Assistant' }, A);
  assert.equal(made.status, 200);
  const K = { authorization: 'Bearer ' + made.json.key };
  assert.equal((await call('PUT', '/api/v1/cars', {}, K)).status, 405);

  assert.deepEqual((await call('GET', '/api/v1/cars', null, K)).json.cars.map(c => c.id), ['v1', 'v2']);
  const car = (await call('GET', '/api/v1/cars/v1', null, K)).json;
  assert.deepEqual([car.car.name, car.history.map(r => r.id), car.notes, car.tasks[0].column, car.tasks[0].activity[0].text, car.tasks[0].parts[0].name], ['Mariner', ['r1'], 'Needs 98', 'backlog', 'Found a vacuum leak', 'Hose']);
  assert.equal((await call('GET', '/api/v1/cars/nope', null, K)).status, 404);
  // Odometer readings and fill-ups, saved as the key's owner.
  assert.equal((await call('GET', '/api/v1/cars/v1/odometer', null, K)).status, 405);
  assert.equal((await call('POST', '/api/v1/cars/v1/odometer', { odometer: 1000 })).status, 401);
  assert.equal((await call('POST', '/api/v1/cars/nope/odometer', { odometer: 1000 }, K)).status, 404);
  assert.equal((await call('POST', '/api/v1/cars/v1/odometer', { odometer: 'lots' }, K)).status, 400);
  assert.deepEqual((await call('POST', '/api/v1/cars/v1/odometer', { odometer: 1000.4 }, K)).json, { updated: true, odometer: 1000 });
  assert.deepEqual((await call('POST', '/api/v1/cars/v1/odometer', { odometer: 900 }, K)).json, { updated: false, odometer: 1000 });
  let g = (await call('GET', '/api/state', null, A)).json.garage, v1 = g.vehicles.find(c => c.id === 'v1');
  assert.deepEqual([v1.odometer, v1.odoLog.map(x => [x.odo, x.src])], [1000, [[1000, 'reading']]]);
  assert.match(g.log[0].text, /updated the odometer to 1,000/);
  assert.equal(g.log[0].by, g.users[0].id);
  assert.equal((await call('POST', '/api/v1/cars/v1/fuel', { odometer: 1100 }, K)).status, 400); // no volume
  assert.equal((await call('POST', '/api/v1/cars/v1/fuel', { odometer: 1100, volume: 40, fill: 'half' }, K)).status, 400);
  assert.equal((await call('POST', '/api/v1/cars/v1/fuel', { odometer: 1100, volume: 40, date: '2999-01-01' }, K)).status, 400);
  assert.match((await call('POST', '/api/v1/cars/v1/fuel', { odometer: 500, volume: 40 }, K)).json.error, /lower than the last reading/);
  const fill = (await call('POST', '/api/v1/cars/v1/fuel', { odometer: 1450, volume: 41.2, cost: 80.5, grade: 'E10', fill: 'partial', date: '2026-01-02' }, K));
  assert.equal(fill.status, 200);
  assert.deepEqual([fill.json.record.type, fill.json.record.odo, fill.json.record.gallons, fill.json.record.cost, fill.json.record.title, fill.json.record.partial, fill.json.record.date], ['Fuel', 1450, 41.2, 80.5, 'E10', true, '2026-01-02']);
  g = (await call('GET', '/api/state', null, A)).json.garage;
  assert.equal(g.vehicles.find(c => c.id === 'v1').odometer, 1450);
  assert.equal(g.records[0].id, fill.json.record.id);
  // The next fill-up keeps the last grade when none is sent.
  assert.equal((await call('POST', '/api/v1/cars/v1/fuel', { odometer: 1800, volume: 30 }, K)).json.record.title, 'E10');
  // Fault-code tasks: one task per open code; the same code again adds a note to it.
  assert.equal((await call('POST', '/api/v1/cars/v1/tasks', {}, K)).status, 400);
  assert.equal((await call('POST', '/api/v1/cars/v1/tasks', { code: 'X1' }, K)).status, 400);
  const ft = await call('POST', '/api/v1/cars/v1/tasks', { code: 'p0171', description: 'System too lean, bank 1' }, K);
  assert.deepEqual([ft.status, ft.json.created, ft.json.task.title, ft.json.task.priority, ft.json.task.type, ft.json.task.fault.symptoms, typeof ft.json.task.num], [201, true, 'P0171 System too lean, bank 1', 'High', 'Repair', 'System too lean, bank 1', 'number']);
  const again = await call('POST', '/api/v1/cars/v1/tasks', { code: 'P0171' }, K);
  assert.deepEqual([again.status, again.json.created, again.json.task.id], [200, false, ft.json.task.id]);
  assert.match(again.json.task.activity.at(-1).text, /P0171 reported again/);
  assert.equal((await call('POST', '/api/v1/cars/v2/tasks', { title: 'Check wipers', priority: 'Low' }, K)).json.task.priority, 'Low'); // a car with no board yet
  // Reminders done: logged in history and rolled on.
  assert.equal((await call('POST', '/api/v1/cars/v1/reminders/m3/done', {}, K)).status, 404); // another car's
  const done = await call('POST', '/api/v1/cars/v1/reminders/m1/done', { cost: 95, notes: '5W-30' }, K);
  assert.deepEqual([done.status, done.json.record.title, done.json.record.odo, done.json.record.cost, done.json.record.remId, done.json.reminder.dueOdo], [200, 'Oil change', 1800, 95, 'm1', 11800]);
  assert.equal((await call('POST', '/api/v1/cars/v1/reminders/m2/done', {}, K)).json.reminder.done, true);
  assert.equal((await call('POST', '/api/v1/cars/v1/reminders/m2/done', {}, K)).status, 409);
  // History entries: logged like the app's Log menu, at the car's odometer unless one is sent.
  assert.equal((await call('POST', '/api/v1/cars/v1/records', {}, K)).status, 400); // no title
  assert.equal((await call('POST', '/api/v1/cars/v1/records', { title: 'Petrol', type: 'Fuel' }, K)).status, 400); // fill-ups have their own address
  assert.equal((await call('POST', '/api/v1/cars/v1/records', { title: 'Wipers', cost: 'lots' }, K)).status, 400);
  assert.equal((await call('POST', '/api/v1/cars/v1/records', { title: 'Wipers', where: 'pub' }, K)).status, 400);
  assert.equal((await call('POST', '/api/v1/cars/v1/records', { title: 'Wipers', date: '2999-01-01' }, K)).status, 400);
  assert.equal((await call('POST', '/api/v1/cars/nope/records', { title: 'Wipers' }, K)).status, 404);
  const rec = await call('POST', '/api/v1/cars/v1/records', { title: 'Replaced wiper blades', type: 'Repair', cost: 24.5, notes: 'Front pair', where: 'diy', date: '2026-01-03' }, K);
  assert.deepEqual([rec.status, rec.json.record.type, rec.json.record.title, rec.json.record.cost, rec.json.record.odo, rec.json.record.where, rec.json.record.date], [201, 'Repair', 'Replaced wiper blades', 24.5, 1800, 'diy', '2026-01-03']);
  assert.equal((await call('POST', '/api/v1/cars/v1/records', { title: 'Oil and filter' }, K)).json.record.type, 'Service');
  // Notes on a task's timeline.
  assert.equal((await call('POST', '/api/v1/cars/v1/tasks/nope/notes', { text: 'x' }, K)).status, 404);
  assert.equal((await call('POST', `/api/v1/cars/v1/tasks/${ft.json.task.id}/notes`, { text: '  ' }, K)).status, 400);
  assert.equal((await call('POST', `/api/v1/cars/v2/tasks/${ft.json.task.id}/notes`, { text: 'wrong car' }, K)).status, 404);
  const nt = await call('POST', `/api/v1/cars/v1/tasks/${ft.json.task.id}/notes`, { text: 'Smoke test found a cracked hose' }, K);
  assert.deepEqual([nt.status, nt.json.task.activity.at(-1).kind, nt.json.task.activity.at(-1).text], [201, 'note', 'Smoke test found a cracked hose']);
  // Tread depth: needs a tyre set on the car; depths are in the garage's own unit (mm here) and stored as sent, never converted.
  assert.equal((await call('POST', '/api/v1/cars/v1/tread', { wheels: { fl: { inner: 6 } } }, K)).status, 409);
  const cur = (await call('GET', '/api/state', null, A)).json;
  assert.equal((await call('PUT', '/api/state', { version: cur.version, garage: { vehicles: cur.garage.vehicles.map(c => (c.id === 'v1' ? { ...c, tyres: { sets: [{ id: 's1', name: 'Summer' }], on: 's1', reads: [] } } : c)) } }, A)).status, 200);
  assert.equal((await call('POST', '/api/v1/cars/v1/tread', {}, K)).status, 400);
  assert.equal((await call('POST', '/api/v1/cars/v1/tread', { wheels: { fl: { inner: 'deep' } } }, K)).status, 400);
  assert.equal((await call('POST', '/api/v1/cars/v1/tread', { wheels: { fl: { inner: 30 } } }, K)).status, 400); // over 20 mm
  const mmRead = await call('POST', '/api/v1/cars/v1/tread', { wheels: { fl: { inner: 6.5, centre: 7, outer: 7.2, pressure: 2.2 }, rr: { centre: 5 } }, rotated: true }, K);
  assert.deepEqual([mmRead.status, mmRead.json.reading.set, mmRead.json.reading.odo, mmRead.json.reading.w.fl, mmRead.json.reading.w.rr.c, mmRead.json.reading.rotated], [201, 's1', 1800, { i: 6.5, c: 7, o: 7.2, bar: 2.2 }, 5, true]);
  const inRead = await call('POST', '/api/v1/cars/v1/tread', { unit: '32', odometer: 1900, wheels: { fl: { inner: '8/32', centre: 8, outer: 8 } } }, K); // a unit in the request is ignored
  assert.equal(inRead.status, 201);
  assert.equal(inRead.json.reading.w.fl.i, 8); // as sent: no conversion
  assert.equal(inRead.json.reading.odo, 1900);
  const tyres = (await call('GET', '/api/v1/cars/v1', null, K)).json.car.tyres;
  assert.deepEqual(tyres.reads.map(r => r.id), [mmRead.json.reading.id, inRead.json.reading.id]);
  // What Garage works out: whose key it is, fuel figures, when each reminder is due, and where things open.
  assert.deepEqual((await call('GET', '/api/v1/me', null, K)).json, { name: 'Trent', key: 'Home Assistant', access: 'full', units: { distance: 'km', volume: 'L' } });
  assert.equal((await call('GET', '/api/v1/me')).status, 401);
  const st0 = (await call('GET', '/api/state', null, A)).json, day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
  assert.equal((await call('PUT', '/api/state', { version: st0.version, garage: { vehicles: [...st0.garage.vehicles, { id: 'v3', name: 'Fuelled', odometer: 10500 }, { id: 'v4', name: 'New' }],
    records: [...st0.garage.records,
      { id: 'f1', vid: 'v3', type: 'Fuel', date: '2026-01-01', odo: 10000, gallons: 30, cost: 45, title: 'E10' },
      { id: 'f2', vid: 'v3', type: 'Fuel', date: '2026-01-08', odo: 10500, gallons: 40, cost: 80, title: 'E10' },
      { id: 's1', vid: 'v3', type: 'Service', date: '2026-01-05', odo: 10300, title: 'Rotate' }],
    reminders: [...st0.garage.reminders,
      { id: 'd1', vid: 'v3', title: 'Oil', dueDate: '', dueOdo: 20500, done: false }, { id: 'd2', vid: 'v3', title: 'Rego', dueDate: day(100), dueOdo: '', done: false },
      { id: 'd3', vid: 'v3', title: 'Rotate', dueDate: '', dueOdo: '', repeatDist: 10000, lastDone: '2026-01-05', done: false }, { id: 'd4', vid: 'v3', title: 'Saved', dueDate: '', dueOdo: '', manual: true, done: false }, { id: 'd5', vid: 'v3', title: 'Someday', dueDate: '', dueOdo: '', done: false }] } }, A)).status, 200);
  const f = (await call('GET', '/api/v1/cars/v3', null, K)).json, due = Object.fromEntries(f.reminders.map(r => [r.id, r.due]));
  assert.deepEqual([f.odometer, f.units, f.path], [10500, { distance: 'km', volume: 'L' }, '/car/v3']);
  assert.deepEqual(f.fuel, { economy: { value: 8, unit: 'L/100km', fullTanks: 2, distance: 500 }, lastPrices: [{ grade: 'E10', price: 2, date: '2026-01-08' }], usualGrade: 'E10' });
  assert.deepEqual(due.d1, { status: 'upcoming', date: null, daysLeft: null, odometer: 20500, distanceLeft: 10000 });
  assert.deepEqual([due.d2.date, Math.abs(due.d2.daysLeft - 100) <= 1, due.d2.odometer], [day(100), true, null]);
  assert.deepEqual([due.d3.odometer, due.d3.distanceLeft], [20300, 9800]); // no due reading saved: counted from the entry it was last done in
  assert.deepEqual([due.d4, due.d5, f.reminders[0].path], [null, null, '/car/v3/reminders']);
  assert.equal((await call('GET', '/api/v1/cars/v4', null, K)).json.fuel.economy, null); // a car with nothing logged
  assert.equal((await call('GET', '/api/v1/cars/v1', null, K)).json.tasks[0].path.startsWith('/task/'), true);
  // Keys that can only read, or only read and add readings.
  assert.equal((await call('POST', '/api/apikeys', { name: 'x', access: 'admin' }, A)).status, 400);
  const keyOf = async access => ({ authorization: 'Bearer ' + (await call('POST', '/api/apikeys', { name: access, access }, A)).json.key }), RO = await keyOf('read'), RD = await keyOf('readings');
  assert.deepEqual((await call('GET', '/api/state', null, A)).json.garage.users[0].apiKeys.map(k => k.access), ['full', 'read', 'readings']);
  for (const k of [RO, RD]) {
    assert.equal((await call('GET', '/api/v1/cars/v3', null, k)).status, 200);
    for (const [m, p] of [['POST', 'tasks'], ['POST', 'records'], ['POST', 'tread'], ['POST', 'tasks/t1/notes'], ['POST', 'reminders/d1/done'], ['PATCH', 'records/f1'], ['DELETE', 'records/f1'], ['DELETE', 'tasks/t1'], ['PATCH', 'parts/p1']])
      assert.equal((await call(m, '/api/v1/cars/v3/' + p, { title: 'x', text: 'x' }, k)).status, 403, `${m} ${p}`);
  }
  assert.equal((await call('POST', '/api/v1/cars/v3/odometer', { odometer: 10600 }, RO)).status, 403);
  assert.equal((await call('POST', '/api/v1/cars/v3/fuel', { odometer: 10600, volume: 5 }, RO)).status, 403);
  assert.equal((await call('POST', '/api/v1/cars/v3/odometer', { odometer: 10600 }, RD)).json.updated, true);
  assert.equal((await call('POST', '/api/v1/cars/v3/fuel', { odometer: 10700, volume: 5 }, RD)).status, 200);
  for (const k of (await call('GET', '/api/state', null, A)).json.garage.users[0].apiKeys.slice(1)) await call('DELETE', '/api/apikeys/' + k.id, null, A);
  // Edit (PATCH) and delete (DELETE) saved items, as the app does.
  assert.equal((await call('GET', '/api/v1/cars/v1/records/r1', null, K)).status, 405);
  assert.equal((await call('PATCH', '/api/v1/cars/v1/records/r1', { title: 'x' })).status, 401);
  assert.equal((await call('PATCH', '/api/v1/cars/v1/records/nope', { title: 'x' }, K)).status, 404);
  assert.equal((await call('PATCH', '/api/v1/cars/v2/records/r1', { title: 'x' }, K)).status, 404); // another car's
  assert.equal((await call('PATCH', '/api/v1/cars/v1/records/r1', { title: '  ' }, K)).status, 400);
  assert.equal((await call('PATCH', '/api/v1/cars/v1/records/r1', { cost: 'lots' }, K)).status, 400);
  assert.equal((await call('PATCH', '/api/v1/cars/v1/records/r1', { type: 'Fuel' }, K)).status, 400);
  const er = await call('PATCH', '/api/v1/cars/v1/records/r1', { title: 'Oil and filter', cost: 95.5, notes: 'Castrol', date: '2026-01-02' }, K);
  assert.deepEqual([er.status, er.json.record.title, er.json.record.cost, er.json.record.notes, er.json.record.date, er.json.record.vid], [200, 'Oil and filter', 95.5, 'Castrol', '2026-01-02', 'v1']);
  assert.equal((await call('PATCH', '/api/v1/cars/v1/records/r1', { cost: null }, K)).json.record.cost, null);
  assert.equal((await call('GET', '/api/v1/cars/v1', null, K)).json.history.find(r => r.id === 'r1').title, 'Oil and filter'); // only the fields sent changed
  const tmp = (await call('POST', '/api/v1/cars/v1/records', { title: 'Throwaway' }, K)).json.record.id;
  assert.equal((await call('DELETE', `/api/v1/cars/v1/records/${tmp}`, null, K)).status, 200);
  assert.equal((await call('DELETE', `/api/v1/cars/v1/records/${tmp}`, null, K)).status, 404);
  const tt = (await call('POST', '/api/v1/cars/v1/tasks', { title: 'Check wipers' }, K)).json.task;
  assert.equal((await call('PATCH', `/api/v1/cars/v1/tasks/${tt.id}`, { priority: 'Urgent' }, K)).status, 400);
  assert.equal((await call('PATCH', `/api/v1/cars/v1/tasks/${tt.id}`, { column: 'nowhere' }, K)).status, 400);
  const et = await call('PATCH', `/api/v1/cars/v1/tasks/${tt.id}`, { title: 'Replace wipers', priority: 'Low', description: 'Front pair', column: 'progress' }, K);
  assert.deepEqual([et.status, et.json.task.title, et.json.task.priority, et.json.task.note, et.json.task.activity.some(a => /Moved from Backlog to In progress/.test(a.text))], [200, 'Replace wipers', 'Low', 'Front pair', true]);
  assert.equal((await call('GET', '/api/v1/cars/v1', null, K)).json.tasks.find(t => t.id === tt.id).column, 'progress');
  assert.equal((await call('DELETE', `/api/v1/cars/v1/tasks/${tt.id}`, null, K)).status, 200);
  assert.equal((await call('GET', '/api/v1/cars/v1', null, K)).json.tasks.some(t => t.id === tt.id), false);
  const er2 = await call('PATCH', '/api/v1/cars/v1/reminders/m2', { title: 'Fit tow bar (Thule)', dueDate: '2027-02-03', repeatDays: 365, notes: 'Booked' }, K);
  assert.deepEqual([er2.status, er2.json.reminder.title, er2.json.reminder.dueDate, er2.json.reminder.repeatDays, er2.json.reminder.notes], [200, 'Fit tow bar (Thule)', '2027-02-03', 365, 'Booked']);
  assert.equal((await call('PATCH', '/api/v1/cars/v1/reminders/m2', { dueDate: 'soon' }, K)).status, 400);
  assert.equal((await call('PATCH', '/api/v1/cars/v1/reminders/m2', { repeatDist: -5 }, K)).status, 400);
  assert.equal((await call('PATCH', '/api/v1/cars/v1/reminders/m3', { title: 'x' }, K)).status, 404); // another car's
  assert.equal((await call('DELETE', '/api/v1/cars/v1/reminders/m2', null, K)).status, 200);
  assert.equal((await call('GET', '/api/v1/cars/v1', null, K)).json.reminders.some(r => r.id === 'm2'), false);
  assert.equal((await call('PATCH', '/api/v1/cars/v1/parts/p1', { status: 'Lost' }, K)).status, 400);
  assert.equal((await call('PATCH', '/api/v1/cars/v1/parts/p1', { qty: 0 }, K)).status, 400);
  const ep = await call('PATCH', '/api/v1/cars/v1/parts/p1', { name: 'Coolant hose', cost: 18.2, qty: 2, status: 'Ordered' }, K);
  assert.deepEqual([ep.status, ep.json.part.name, ep.json.part.cost, ep.json.part.qty, ep.json.part.status], [200, 'Coolant hose', 18.2, 2, 'Ordered']);
  assert.equal((await call('DELETE', '/api/v1/cars/v1/parts/p1', null, K)).status, 200);
  assert.equal((await call('GET', '/api/v1/cars/v1', null, K)).json.parts.length, 0);
  assert.equal((await call('PATCH', '/api/v1/cars/v1', { name: 'x' }, K)).status, 405); // the car itself is read only
  // Push destinations (Admin settings): the address and token stay on the server.
  assert.equal((await call('POST', '/api/admin/push', { type: 'pager' }, A)).status, 400);
  const pid = (await call('POST', '/api/admin/push', { type: 'ntfy' }, A)).json.id;
  assert.match((await call('POST', `/api/admin/push/${pid}/test`, {}, A)).json.error, /URL first/);
  assert.equal((await call('PUT', `/api/admin/push/${pid}`, { url: 'ftp://x' }, A)).status, 400);
  assert.match((await call('PUT', `/api/admin/push/${pid}`, { url: 'https://ntfy.sh/' }, A)).json.error, /topic/);
  assert.equal((await call('PUT', `/api/admin/push/${pid}`, { url: 'https://ntfy.sh/garage-secret', token: 'tk_secret', events: ['done', 'nope'], name: 'Phone' }, A)).status, 200);
  let ps = (await call('GET', '/api/state', null, A)).json;
  assert.deepEqual(ps.garage.push.map(d => [d.name, d.type, d.host, d.hasToken, d.events]), [['Phone', 'ntfy', 'ntfy.sh', true, ['done']]]);
  assert.equal(JSON.stringify(ps).includes('garage-secret') || JSON.stringify(ps).includes('tk_secret'), false);
  assert.equal((await call('PUT', `/api/admin/push/${pid}`, { enabled: false }, K)).status, 403); // not with an API key
  assert.equal((await call('DELETE', `/api/admin/push/${pid}`, null, A)).status, 200);
  assert.deepEqual((await call('GET', '/api/state', null, A)).json.garage.push, []);
  // Files the data points to open with the key too.
  const up = await (await fetch(base + '/api/files', { method: 'POST', headers: { ...A, 'x-file-name': 'a.txt', 'content-type': 'text/plain' }, body: 'hello' })).json();
  assert.equal((await fetch(base + up.src)).status, 401);
  assert.equal(await (await fetch(base + up.src, { headers: K })).text(), 'hello');
  // Videos and voice notes are served inline, so the browser plays them instead of downloading.
  for (const type of ['video/mp4', 'video/quicktime', 'audio/webm', 'audio/mp4']) {
    const f = await (await fetch(base + '/api/files', { method: 'POST', headers: { ...A, 'x-file-name': 'clip', 'content-type': type + ';codecs=x' }, body: 'data' })).json();
    const r = await fetch(base + f.src, { headers: { ...A, range: 'bytes=0-1' } });
    assert.deepEqual([r.status, r.headers.get('content-type'), r.headers.get('content-disposition').split(';')[0]], [206, type, 'inline']);
  }

  // The key is shown once: the garage only lists its name, never the key or its hash.
  const st = (await call('GET', '/api/state', null, A)).json;
  assert.deepEqual(st.garage.users[0].apiKeys.map(k => k.name), ['Home Assistant']);
  assert.equal(JSON.stringify(st).includes(made.json.key.slice(7)), false);
  assert.equal(JSON.stringify(st).includes('hash'), false);

  // Viewers can't make keys, and a removed key stops working.
  const vw = await call('POST', '/api/admin/users', { name: 'Dad', role: 'viewer' }, A);
  const dad = await call('POST', '/api/login', { userId: vw.json.id, newPin: '246810', setupCode: vw.json.code });
  assert.equal((await call('POST', '/api/apikeys', { name: 'x' }, { cookie: dad.cookie })).status, 403);
  assert.equal((await call('DELETE', '/api/apikeys/' + made.json.id, null, A)).status, 200);
  assert.equal((await call('GET', '/api/v1/cars', null, K)).status, 401);
});

test('a person added with an email gets their invite by email when email is set up', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'garage-')), db = openDb(dir), sent = [];
  const app = createApp(db, dir, { tunnel: { start() {}, stop() {}, state: () => ({ status: 'stopped' }) }, mail: false, mailSend: async (...m) => { sent.push(m); } });
  await new Promise(r => app.listen(0, r));
  t.after(() => { app.close(); db.close(); rmSync(dir, { recursive: true, force: true }); });
  const base = `http://localhost:${app.address().port}`;
  const post = (p, body, headers = {}) => fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const cookie = (await post('/api/setup', { name: 'Sam <b>', pin: '123456' })).headers.get('set-cookie').split(';')[0];
  const add = async (body, origin = 'https://garage.example.com') => (await post('/api/admin/users', body, { cookie, origin })).json();
  assert.equal((await add({ name: 'Kit', email: 'kit@x.com' })).emailed, undefined); // email isn't set up yet
  db.write({ smtp: { enabled: true, host: 'smtp.x.com', fromAddr: 'garage@x.com' } });
  assert.equal((await add({ name: 'Lee' })).emailed, undefined); // no address
  assert.equal((await add({ name: 'Jo', email: 'jo@x.com' }, 'javascript:alert(1)')).emailed, undefined); // no usable app address
  const r = await add({ name: 'Ash', email: 'ash@x.com' });
  assert.equal(r.emailed, true); assert.equal(sent.length, 1);
  const [to, subject, text, html] = sent[0];
  assert.deepEqual(to, ['ash@x.com']); assert.equal(subject, 'Sam <b> invited you to Garage');
  const link = `https://garage.example.com/?user=${r.id}&setup=${r.code}`;
  assert.ok(text.includes(link) && text.includes(r.code));
  assert.ok(html.includes(`href="${link.replace(/&/g, '&amp;')}"`)); assert.match(html, /Sam &lt;b&gt; invited you to their garage/); assert.ok(html.includes(r.code));
});

test('two-factor for Admin settings only, and the .env export behind two-factor whenever it is required', async t => {
  const { newSecret } = await import('./totp.js');
  const dir = mkdtempSync(join(tmpdir(), 'garage-')), db = openDb(dir);
  const app = createApp(db, dir, { tunnel: { start() {}, stop() {}, state: () => ({ status: 'stopped' }) }, mail: false });
  await new Promise(r => app.listen(0, r));
  t.after(() => { app.close(); db.close(); rmSync(dir, { recursive: true, force: true }); });
  const base = `http://localhost:${app.address().port}`;
  const call = async (method, path, body, cookie) => {
    const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, json: await r.json(), cookie: (r.headers.get('set-cookie') || '').split(';')[0] };
  };
  const pin = await call('POST', '/api/setup', { name: 'Trent', pin: '123456' }), me = (await call('GET', '/api/state', null, pin.cookie)).json.me;
  const kit = (await call('POST', '/api/admin/users', { name: 'Kit', role: 'admin' }, pin.cookie)).json;
  const kitIn = await call('POST', '/api/login', { userId: kit.id, newPin: '2468', setupCode: kit.code });
  assert.equal(kitIn.status, 200);
  // Not without your own second factor: you couldn't open Admin settings again.
  assert.equal((await call('PUT', '/api/admin/auth', { tfaRequire: 'settings' }, pin.cookie)).status, 400);
  const secret = newSecret(); db.write({ ['totp:' + me]: secret });
  assert.equal((await call('PUT', '/api/admin/auth', { tfaRequire: 'settings' }, pin.cookie)).status, 200);

  // Signing in still needs no second step; Admin settings do, until this browser confirms one.
  assert.equal((await call('GET', '/api/admin/tunnel', null, pin.cookie)).json.stepUp, true);
  assert.equal((await call('GET', '/api/state', null, pin.cookie)).json.garage.stepUp, true);
  assert.equal((await call('GET', '/api/state', null, kitIn.cookie)).json.garage.stepUp, true);
  assert.equal((await call('POST', '/api/mfa/start', null, kitIn.cookie)).status, 400); // Kit has no second factor to confirm with
  const start = await call('POST', '/api/mfa/start', null, pin.cookie);
  assert.deepEqual([start.json.totp, start.json.passkey], [true, false]);
  assert.equal((await call('POST', '/api/login/totp', { ticket: start.json.ticket, code: '000000' }, pin.cookie)).status, 401);
  const ok = await call('POST', '/api/login/totp', { ticket: start.json.ticket, code: codeAt(secret, Date.now() / 1000) }, pin.cookie);
  assert.equal(ok.status, 200);
  assert.equal((await call('GET', '/api/admin/tunnel', null, ok.cookie)).status, 200);
  assert.equal((await call('GET', '/api/state', null, ok.cookie)).json.garage.stepUp, false);
  assert.equal((await call('GET', '/api/state', null, pin.cookie)).json.me, null); // the unconfirmed session was replaced
  assert.equal((await call('DELETE', '/api/totp', null, ok.cookie)).status, 400); // an admin's last factor stays while it opens Admin settings

  // Two-factor for admins: the export needs a confirmed session; Kit (no factor yet, PIN only) can use the rest but not export.
  assert.equal((await call('PUT', '/api/admin/auth', { tfaRequire: 'admins' }, ok.cookie)).status, 200);
  assert.equal((await call('GET', '/api/admin/env', null, ok.cookie)).status, 200);
  assert.equal((await call('GET', '/api/admin/tunnel', null, kitIn.cookie)).status, 200);
  const env = await call('GET', '/api/admin/env?secrets=1', null, kitIn.cookie);
  assert.deepEqual([env.status, env.json.stepUp, env.json.text], [403, true, undefined]);
  // Optional: as before.
  assert.equal((await call('PUT', '/api/admin/auth', { tfaRequire: 'off' }, ok.cookie)).status, 200);
  assert.equal((await call('GET', '/api/admin/env', null, kitIn.cookie)).status, 200);
});

test('signing in through Cloudflare Access: a genuine token for someone in People & roles signs them in', async t => {
  const { generateKeyPairSync, sign } = await import('node:crypto');
  const pair = generateKeyPairSync('rsa', { modulusLength: 2048 }), team = 'team.cloudflareaccess.com', aud = 'aud-1';
  const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const tok = (email, more = {}) => { const s = Math.floor(Date.now() / 1000), hp = `${b64({ alg: 'RS256', kid: 'k1' })}.${b64({ iss: `https://${team}`, aud: [aud], email, exp: s + 600, iat: s, ...more })}`; return `${hp}.${sign('RSA-SHA256', Buffer.from(hp), pair.privateKey).toString('base64url')}`; };
  const accessFetch = async url => { assert.equal(url, `https://${team}/cdn-cgi/access/certs`); return { json: async () => ({ keys: [{ ...pair.publicKey.export({ format: 'jwk' }), kid: 'k1' }] }) }; };
  const dir = mkdtempSync(join(tmpdir(), 'garage-')), db = openDb(dir);
  db.write({ version: 1, users: [{ id: 'u1', name: 'Trent', role: 'admin', email: 'trent@home.com' }, { id: 'u2', name: 'Gone', role: 'member', email: 'gone@home.com', removed: true }, { id: 'u3', name: 'Two', role: 'member', email: 'two@home.com' }],
    auth: { signins: true, cfAccess: true }, tunnel: { enabled: true, accountId: 'a'.repeat(32), appUrl: 'https://garage.home.com', allow: '@home.com', accessAud: aud, accessDomain: team } });
  db.write({ 'totp:u3': 'A'.repeat(16) });
  const app = createApp(db, dir, { tunnel: { start() {}, stop() {}, state: () => ({ status: 'connected' }) }, mail: false, accessFetch });
  await new Promise(r => app.listen(0, r));
  t.after(() => { app.close(); db.close(); rmSync(dir, { recursive: true, force: true }); });
  const base = `http://localhost:${app.address().port}`;
  const page = (token, path = '/') => fetch(base + path, { redirect: 'manual', headers: token ? { 'cf-access-jwt-assertion': token } : {} });
  const me = async r => { const c = r.headers.get('set-cookie')?.split(';')[0]; return c ? (await (await fetch(base + '/api/state', { headers: { cookie: c } })).json()).me : null; };

  assert.equal(await me(await page(tok('Trent@Home.com'), '/car/v1')), 'u1'); // any app page, email matched without case
  assert.equal(await me(await page(null)), null); // home network: no token, no sign-in
  assert.equal(await me(await page(tok('stranger@home.com'))), null); // let in by Access, but not in People & roles
  assert.equal(await me(await page(tok('gone@home.com'))), null); // removed
  assert.equal(await me(await page(tok('trent@home.com', { aud: ['other'] }))), null); // another Access application
  assert.equal(await me(await page(tok('trent@home.com') + 'x')), null); // tampered
  assert.equal((await fetch(base + '/api/state', { headers: { 'cf-access-jwt-assertion': tok('trent@home.com') } }).then(r => r.json())).me, null); // only page loads sign in
  assert.equal(await me(await page(tok('two@home.com'))), 'u3'); // Access counts as two-factor: no second step
  // ...so an admin's Access session opens Admin settings with two-factor required for them, and the state says so.
  db.write({ auth: { signins: true, cfAccess: true, tfaTotp: true, tfaRequire: 'settings' }, 'totp:u1': 'A'.repeat(16) });
  const c = (await page(tok('trent@home.com'))).headers.get('set-cookie').split(';')[0], st = await (await fetch(base + '/api/state', { headers: { cookie: c } })).json();
  assert.deepEqual([st.garage.sessionMfa, st.garage.stepUp, (await fetch(base + '/api/admin/env', { headers: { cookie: c } })).status], [true, false, 200]);
  // Off, or the tunnel no longer behind an allowed list: nobody is signed in this way.
  db.write({ auth: { signins: true, cfAccess: false } }); assert.equal(await me(await page(tok('trent@home.com'))), null);
  db.write({ auth: { signins: true, cfAccess: true }, tunnel: { ...db.read('tunnel'), allow: '' } }); assert.equal(await me(await page(tok('trent@home.com'))), null);
});

test('API: search a car’s workshop manuals and read a page', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'garage-'));
  const db = openDb(dir), app = createApp(db, dir, { tunnel: { start() {}, stop() {}, state: () => ({ status: 'stopped' }) }, mail: false, ghFetch: async () => ({ ok: false, status: 503 }) });
  await new Promise(r => app.listen(0, r));
  t.after(() => { app.close(); db.close(); rmSync(dir, { recursive: true, force: true }); });
  const base = `http://localhost:${app.address().port}`;
  const call = async (method, path, body, headers = {}) => {
    const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...headers }, body: body == null ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
    return { status: r.status, json: await r.json().catch(() => null), cookie: (r.headers.get('set-cookie') || '').split(';')[0] };
  };
  const A = { cookie: (await call('POST', '/api/setup', { name: 'Trent', pin: '123456' })).cookie };
  const text = (await call('POST', '/api/files', JSON.stringify(['Remove the brake pad clips.', 'Torque the caliper to 30 Nm.']), { ...A, 'x-file-name': 'h.pages.json' })).json;
  const m = { id: 'm1', name: 'haynes.pdf', title: 'Haynes', pages: 2, size: 1, at: '2026-12-14', src: '/api/files/x', text: text.src, marks: [{ page: 2, label: 'Caliper torque' }] };
  const v = (await call('GET', '/api/state', null, A)).json.version;
  assert.equal((await call('PUT', '/api/state', { version: v, garage: { vehicles: [{ id: 'v1', name: 'Mariner', manuals: [m] }] } }, A)).status, 200);
  const K = { authorization: 'Bearer ' + (await call('POST', '/api/apikeys', { name: 'Script' }, A)).json.key };

  assert.equal((await call('GET', '/api/v1/cars/v1/manuals')).status, 401);
  assert.deepEqual((await call('GET', '/api/v1/cars/v1/manuals', null, K)).json.manuals.map(x => [x.id, x.name, x.pages]), [['m1', 'Haynes', 2]]);
  const found = (await call('GET', '/api/v1/cars/v1/manuals?q=' + encodeURIComponent('"brake pad"'), null, K)).json;
  assert.deepEqual(found.results.map(r => [r.manual, r.page]), [['m1', 1]]);
  assert.deepEqual((await call('GET', '/api/v1/cars/v1/manuals?q=caliper', null, K)).json.results.map(r => [r.page, r.bookmark]), [[2, 'Caliper torque']]);
  assert.equal((await call('GET', '/api/v1/cars/v1/manuals/m1/pages/2', null, K)).json.text, 'Torque the caliper to 30 Nm.');
  assert.equal((await call('GET', '/api/v1/cars/v1/manuals/m1/pages/3', null, K)).status, 404);
  assert.equal((await call('GET', '/api/v1/cars/v1/manuals/nope/pages/1', null, K)).status, 404);
  assert.equal((await call('GET', '/api/v1/cars/nope/manuals', null, K)).status, 404);
});

test('a manual uploaded unread is read a page at a time by several browsers', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'garage-'));
  const db = openDb(dir), app = createApp(db, dir, { tunnel: { start() {}, stop() {}, state: () => ({ status: 'stopped' }) }, mail: false, ghFetch: async () => ({ ok: false, status: 503 }) });
  await new Promise(r => app.listen(0, r));
  t.after(() => { app.close(); db.close(); rmSync(dir, { recursive: true, force: true }); });
  const base = `http://localhost:${app.address().port}`;
  const call = async (method, path, body, headers = {}) => {
    const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...headers }, body: body == null ? undefined : JSON.stringify(body) });
    return { status: r.status, json: await r.json().catch(() => null), cookie: (r.headers.get('set-cookie') || '').split(';')[0] };
  };
  const A = { cookie: (await call('POST', '/api/setup', { name: 'Trent', pin: '123456' })).cookie };
  const id = 'a'.repeat(24), m = { id, name: 'scan.pdf', pages: 2, size: 1, at: '2026-12-21', src: '/api/files/' + id, text: '' };
  const v = (await call('GET', '/api/state', null, A)).json.version;
  assert.equal((await call('PUT', '/api/state', { version: v, garage: { vehicles: [{ id: 'v1', name: 'Mariner', manuals: [m] }] } }, A)).status, 200);

  assert.equal((await call('POST', `/api/manuals/${id}/claim`)).status, 401);
  // Two devices each get a different page; a third finds none free.
  assert.deepEqual((await call('POST', `/api/manuals/${id}/claim`, {}, A)).json, { page: 1, read: 0, total: 2 });
  assert.deepEqual((await call('POST', `/api/manuals/${id}/claim`, {}, A)).json, { page: 2, read: 0, total: 2 });
  assert.equal((await call('POST', `/api/manuals/${id}/claim`, {}, A)).json.page, 0);
  assert.equal((await call('PUT', `/api/manuals/${id}/pages/3`, { text: 'x' }, A)).status, 400);
  assert.deepEqual((await call('PUT', `/api/manuals/${id}/pages/2`, { text: 'Torque the caliper to 30 Nm.' }, A)).json, { read: 1, total: 2 });
  const last = (await call('PUT', `/api/manuals/${id}/pages/1`, { text: 'Remove the brake pad clips.' }, A)).json;
  assert.match(last.text, /^\/api\/files\/[0-9a-f]{24}$/);
  // The pages file is built and the manual is marked read for everyone.
  const s = (await call('GET', '/api/state', null, A)).json;
  assert.equal(s.garage.vehicles[0].manuals[0].text, last.text);
  assert.deepEqual(await (await fetch(base + last.text, { headers: A })).json(), ['Remove the brake pad clips.', 'Torque the caliper to 30 Nm.']);
  assert.equal((await call('POST', `/api/manuals/${id}/claim`, {}, A)).status, 404);
  assert.deepEqual(db.keys(`ocr:${id}:`), []);
});

test('setup: sign-ins on by default, invites, and restoring a backup before anyone is set up', async t => {
  const root = mkdtempSync(join(tmpdir(), 'garage-')), { backupManager } = await import('./backups.js');
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const boot = async (name, opts = {}) => {
    const dir = join(root, name), db = openDb(dir), app = createApp(db, dir, { mail: false, ...(opts.backups ? { backups: await backupManager(db, dir, opts.backups, { start: false }), restartForRestore: opts.restart } : {}) });
    await new Promise(r => app.listen(0, r));
    t.after(() => { app.close(); db.close(); });
    const call = async (method, path, body, cookie, type = 'application/json') => {
      const r = await fetch(`http://localhost:${app.address().port}${path}`, { method, headers: { ...(body ? { 'content-type': type } : {}), ...(cookie ? { cookie } : {}) }, body: body ? (type === 'application/json' ? JSON.stringify(body) : body) : undefined });
      return { status: r.status, bytes: r.headers.get('content-type') === 'application/gzip' ? Buffer.from(await r.arrayBuffer()) : null, json: r.headers.get('content-type') === 'application/json' ? await r.json() : null, cookie: (r.headers.get('set-cookie') || '').split(';')[0] };
    };
    return { db, dir, call };
  };

  const a = await boot('a', { backups: join(root, 'backups-a'), restart() {} });
  assert.deepEqual((await a.call('GET', '/api/setup')).json, { dataDir: a.dir, backups: [], canRestore: true });
  const sam = await a.call('POST', '/api/setup', { name: 'Sam', pin: '123456' });
  assert.equal(a.db.read('auth').signins, true);
  assert.deepEqual(a.db.read('users').map(u => [u.start, u.seenTour]), [[true, true]]);
  for (const [m, p, b] of [['GET', '/api/setup'], ['POST', '/api/setup/restore', { name: 'x' }]]) assert.equal((await a.call(m, p, b)).status, 403); // set up now

  // An invited person can't be opened without their code, and the link says who sent it.
  const kim = (await a.call('POST', '/api/admin/users', { name: 'Kim' }, sam.cookie)).json;
  assert.equal((await a.call('POST', '/api/login', { userId: kim.id })).status, 400);
  assert.ok((await a.call('GET', '/api/state', null, sam.cookie)).json.garage.users.find(u => u.id === kim.id).inviteUntil > new Date().toISOString());
  assert.deepEqual((await a.call('POST', '/api/invite', { userId: kim.id, setupCode: kim.code })).json, { by: 'Sam', returning: false });
  assert.equal((await a.call('POST', '/api/invite', { userId: kim.id, setupCode: 'WRONG' })).status, 401);
  const joined = await a.call('POST', '/api/login', { userId: kim.id, newPin: '2468', setupCode: kim.code });
  assert.equal(joined.status, 200);
  assert.equal((await a.call('POST', '/api/invite', { userId: kim.id, setupCode: kim.code })).status, 410);
  assert.equal((await a.call('POST', '/api/me', { mainCar: 'nope' }, joined.cookie)).status, 400);
  assert.equal((await a.call('POST', '/api/me', { mainCar: '', start: false }, joined.cookie)).status, 200);
  assert.deepEqual(a.db.read('users').filter(u => u.id === kim.id).map(u => [u.mainCar, u.start]), [['', false]]);

  // Downloading a backup marks it done; that file restores on a new server, once, before anyone is set up.
  const { name } = (await a.call('POST', '/api/admin/backups', null, sam.cookie)).json;
  const { bytes } = await a.call('GET', '/api/admin/backups/' + name, null, sam.cookie);
  assert.equal(a.db.read('users').find(u => u.name === 'Sam').savedBackup, true);
  let restarts = 0;
  const b = await boot('b', { backups: join(root, 'backups-b'), restart() { restarts++; } });
  assert.equal((await b.call('POST', '/api/setup/restore', Buffer.from('not a backup'), null, 'application/gzip')).status, 400);
  assert.deepEqual((await b.call('GET', '/api/setup')).json.backups, []); // a bad file isn't kept
  assert.equal((await b.call('POST', '/api/setup/restore', { name: '../../etc/passwd' })).status, 404);
  assert.equal(restarts, 0);
  assert.equal((await b.call('POST', '/api/setup/restore', bytes, null, 'application/gzip')).status, 202);
  await new Promise(r => setImmediate(r));
  assert.equal(restarts, 1);

  // An open garage: no PIN needed, except where an invite link is used to choose one.
  const c = await boot('c'), pat = await c.call('POST', '/api/setup', { name: 'Pat', pin: '123456', signins: false });
  assert.equal(c.db.read('auth').signins, false);
  assert.equal((await c.call('GET', '/api/state')).json.garage.auth.signins, false);
  const jo = (await c.call('POST', '/api/admin/users', { name: 'Jo' }, pat.cookie)).json;
  assert.equal((await c.call('POST', '/api/login', { userId: jo.id, newPin: '2468', setupCode: jo.code })).status, 200);
  assert.equal(c.db.hasPin(jo.id), true);
});

/** A garage with an admin signed in, for one test. */
async function started(t, garage = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'garage-hard-')), db = openDb(dir), app = createApp(db, dir, { env: {}, mail: false });
  await new Promise(resolve => app.listen(0, '127.0.0.1', resolve));
  t.after(() => { app.close(); db.close(); rmSync(dir, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${app.address().port}`;
  const call = async (method, path, body, headers = {}) => { const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...headers }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, json: await r.json().catch(() => null), cookie: (r.headers.get('set-cookie') || '').split(';')[0] }; };
  const s = await call('POST', '/api/setup', { name: 'Admin', pin: '123456' }), admin = { cookie: s.cookie };
  const save = async g => call('PUT', '/api/state', { version: (await call('GET', '/api/state', null, admin)).json.version, garage: g }, admin);
  if (Object.keys(garage).length) assert.equal((await save(garage)).status, 200);
  return { db, base, call, save, admin, me: s.json.me, garage: async () => (await call('GET', '/api/state', null, admin)).json.garage };
}

test('knowing a PIN doesn’t give endless guesses at the second step', async t => {
  const s = await started(t), { secret } = (await s.call('POST', '/api/totp/start', {}, s.admin)).json;
  const good = () => codeAt(secret, Date.now() / 1000), wrong = () => String((+good() + 500000) % 1000000).padStart(6, '0');
  assert.equal((await s.call('POST', '/api/totp/verify', { code: good() }, s.admin)).status, 200);
  s.db.write({ auth: { signins: true, tfaRequire: 'all' } });
  let tries = 0, last;
  for (; tries < 20; tries++) {
    last = await s.call('POST', '/api/login', { userId: s.me, pin: '123456' });
    if (last.status !== 200) break;
    await s.call('POST', '/api/login/totp', { ticket: last.json.ticket, code: wrong() });
  }
  assert.deepEqual([tries, last.status], [5, 429]);
});

test('resetting someone’s sign-in also ends their API keys and calendar link', async t => {
  const s = await started(t), bob = (await s.call('POST', '/api/admin/users', { name: 'Bob', role: 'member' }, s.admin)).json;
  const mine = { cookie: (await s.call('POST', '/api/login', { userId: bob.id, newPin: '1111', setupCode: bob.code })).cookie };
  const key = { authorization: 'Bearer ' + (await s.call('POST', '/api/apikeys', { name: 'x' }, mine)).json.key }, { token } = (await s.call('POST', '/api/calendar-feed', {}, mine)).json;
  const both = async () => [(await s.call('GET', '/api/v1/me', null, key)).status, (await fetch(`${s.base}/p/cal/${token}.ics`)).status];
  assert.deepEqual(await both(), [200, 200]);
  assert.ok((await s.call('PATCH', '/api/admin/users/' + bob.id, { resetPin: true }, s.admin)).json.code);
  assert.deepEqual(await both(), [401, 404]);
});

test('a save Garage couldn’t read back is refused, and a script address in a file is dropped', async t => {
  const s = await started(t, { vehicles: [{ id: 'v1' }] });
  for (const g of [{ reminders: 5 }, { vehicles: [null] }, { boards: { v1: { backlog: 'x' } } }, { boards: { v1: null } }, { settings: [] }]) assert.equal((await s.save(g)).status, 400, JSON.stringify(g));
  const file = src => ({ id: 'f', name: 'a', type: 'image/png', size: 1, src });
  assert.equal((await s.save({ records: [{ id: 'r1', vid: 'v1', files: [file(' java\tscript:alert(1)'), file('/api/files/' + 'a'.repeat(24)), file('data:image/png;base64,QQ==')] }] })).status, 200);
  const g = await s.garage();
  assert.deepEqual(g.records[0].files.map(f => f.src), ['', '/api/files/' + 'a'.repeat(24), 'data:image/png;base64,QQ==']);
  assert.deepEqual(g.vehicles.map(v => v.id), ['v1']);
});

test('API: impossible dates are refused, and a raised job takes its parts off the shelf', async t => {
  const board = { backlog: [], next: [], parts: [], progress: [], done: [] }, rem = { id: 'r1', vid: 'v1', title: 'Oil', dueDate: '2099-01-01', dueOdo: '', repeatDays: 365, done: false, parts: [{ name: 'Filter', partNo: 'Z1', qty: 1 }] };
  const s = await started(t, { vehicles: [{ id: 'v1', year: 2000, make: 'A', model: 'B', odometer: 1000 }], records: [], reminders: [rem], parts: [], boards: { v1: board }, shelf: [{ id: 's1', name: 'Filter', partNo: 'Z1', qty: 2, fits: '', at: '' }] });
  const key = { authorization: 'Bearer ' + (await s.call('POST', '/api/apikeys', { name: 'x' }, s.admin)).json.key };
  assert.equal((await s.call('POST', '/api/v1/cars/v1/records', { title: 'x', date: '2025-13-45' }, key)).status, 400);
  assert.equal((await s.call('PATCH', '/api/v1/cars/v1/reminders/r1', { dueDate: '2026-02-31' }, key)).status, 400);
  assert.equal((await s.call('PATCH', '/api/v1/cars/v1/reminders/r1', { dueDate: '2020-01-01' }, key)).status, 200);
  const g = await s.garage();
  assert.deepEqual([g.boards.v1.backlog.length, g.parts.length, g.shelf.reduce((n, x) => n + x.qty, 0)], [1, 1, 1]);
});

test('a made-up language is not saved: dates in emails would fail', async t => {
  const s = await started(t), loc = () => s.db.read('users').find(u => u.id === s.me).locale;
  await s.call('POST', '/api/me', { locale: 'en-AU' }, s.admin); assert.equal(loc(), 'en-AU');
  await s.call('POST', '/api/me', { locale: 'en-a' }, s.admin); assert.equal(loc(), 'en-AU');
});
