import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crowdsec, proxyList, shareConfig } from './crowdsec.js';

test('bouncer follows the saved settings live: off, ban, trusted proxies, failure action and the test check', async () => {
  let c = { enabled: true, lapiUrl: 'http://cs:8080', key: 'k', proxies: '', failure: 'pass', logAuth: false }, down = false;
  const calls = [];
  const request = async (u, o) => { calls.push([String(u), o.headers['X-Api-Key']]); if (down) throw Error('ECONNREFUSED'); return { ok: o.headers['X-Api-Key'] === 'k', status: o.headers['X-Api-Key'] === 'k' ? 200 : 403, json: async () => (u.searchParams.get('ip') === '6.6.6.6' ? [{ type: 'ban' }] : []) }; };
  const cs = crowdsec(() => c, request);
  assert.equal(await cs.banned('6.6.6.6'), 'ban');
  assert.equal(await cs.banned('1.2.3.4'), false);
  assert.deepEqual(calls[0], ['http://cs:8080/v1/decisions?ip=6.6.6.6', 'k']);
  c = { ...c, enabled: false }; assert.equal(await cs.banned('9.9.9.9'), false); assert.equal(calls.length, 2); // off: LAPI not asked
  c = { ...c, enabled: true }; down = true;
  assert.equal(await cs.banned('8.8.8.8'), false); // fail open by default
  c = { ...c, failure: 'ban' }; assert.equal(await cs.banned('8.8.4.4'), 'ban');
  assert.match(await cs.check(), /Couldn’t reach CrowdSec/);
  down = false; c = { ...c, key: 'wrong' }; assert.match(await cs.check(), /refused the bouncer key/);
  c = { ...c, key: 'k' }; assert.equal(await cs.check(), '');
  const req = (peer, xff) => ({ socket: { remoteAddress: peer }, headers: xff ? { 'x-forwarded-for': xff } : {} });
  assert.equal(cs.ipOf(req('10.0.0.2', '6.6.6.6')), '10.0.0.2'); // proxy not trusted yet
  c = { ...c, proxies: '10.0.0.2' }; assert.equal(cs.ipOf(req('::ffff:10.0.0.2', '6.6.6.6')), '6.6.6.6');
  assert.deepEqual(proxyList('10.0.0.2, nope ::1'), ['10.0.0.2', '::1']);
});

test('blocklist: lists local decisions with the bouncer key, adds and removes with one cached machine login', async () => {
  let c = { enabled: true, lapiUrl: 'http://cs:8080', key: 'k', machineId: '', machinePass: '' };
  const calls = [];
  const request = async (u, o) => {
    calls.push([o.method || 'GET', u.pathname, o.headers?.Authorization || o.headers?.['X-Api-Key'], o.body && JSON.parse(o.body)]);
    if (u.pathname === '/v1/watchers/login') return { ok: true, json: async () => ({ token: 'jwt', expire: new Date(Date.now() + 3600_000).toISOString() }) };
    if (u.pathname === '/v1/decisions') return { ok: true, json: async () => [{ id: 1, value: '6.6.6.6', scope: 'Ip', type: 'ban', origin: 'cscli', scenario: 'manual', duration: '3h59m' }, { id: 2, value: '7.7.7.7', origin: 'CAPI' }] };
    return { ok: true, json: async () => ['5'] };
  };
  const cs = crowdsec(() => c, request);
  assert.deepEqual(await cs.list(), [{ id: 1, value: '6.6.6.6', scope: 'Ip', type: 'ban', origin: 'cscli', reason: 'manual', duration: '3h59m' }]);
  await assert.rejects(cs.add('1.2.3.4', '4h', ''), /machine ID and password/);
  c = { ...c, machineId: 'garage', machinePass: 'pw' };
  await cs.add('1.2.3.4', '4h', '');
  await cs.remove(1);
  assert.deepEqual(calls.slice(1).map(x => [x[0], x[1], x[2]]), [['POST', '/v1/watchers/login', undefined], ['POST', '/v1/alerts', 'Bearer jwt'], ['DELETE', '/v1/decisions/1', 'Bearer jwt']]);
  assert.deepEqual(calls[1][3], { machine_id: 'garage', password: 'pw', scenarios: [] });
  assert.deepEqual(calls[2][3][0].decisions, [{ duration: '4h', origin: 'cscli', scenario: 'Blocked in Garage', scope: 'Ip', type: 'ban', value: '1.2.3.4' }]);
});

test('failed sign-ins: banAfter strikes from one IP ban it for a day; never a trusted proxy or this machine', async () => {
  let c = { enabled: true, lapiUrl: 'http://cs:8080', key: 'k', proxies: '10.0.0.2', machineId: 'garage', machinePass: 'pw', banAfter: 3 };
  const bans = [];
  const request = async (u, o) => { if (u.pathname === '/v1/alerts') bans.push(JSON.parse(o.body)[0].decisions[0]); return { ok: true, json: async () => ({ token: 'jwt', expire: new Date(Date.now() + 3600_000).toISOString() }) }; };
  const cs = crowdsec(() => c, request);
  assert.deepEqual([await cs.strike('6.6.6.6'), await cs.strike('6.6.6.6'), await cs.strike('6.6.6.6')], [null, null, { duration: '24h', reason: '3 failed sign-ins' }]);
  assert.deepEqual(bans, [{ duration: '24h', origin: 'cscli', scenario: 'Garage: 3 failed sign-ins', scope: 'Ip', type: 'ban', value: '6.6.6.6' }]);
  for (const ip of ['10.0.0.2', '127.0.0.1', '::1', '']) for (let i = 0; i < 3; i++) await cs.strike(ip);
  c = { ...c, banAfter: 0 }; for (let i = 0; i < 3; i++) await cs.strike('5.5.5.5');
  c = { ...c, banAfter: 3, machinePass: '' }; for (let i = 0; i < 3; i++) await cs.strike('4.4.4.4');
  assert.equal(bans.length, 1);
});

test('rate limit: 429 over the limit, a flood once at 3×; scanners banned after 3 probes; proxies and loopback exempt', async () => {
  let c = { enabled: true, lapiUrl: 'http://cs:8080', key: 'k', proxies: '10.0.0.2', machineId: 'garage', machinePass: 'pw', rateLimit: 2, banScanners: true };
  const bans = [];
  const request = async (u, o) => { if (u.pathname === '/v1/alerts') bans.push(JSON.parse(o.body)[0].decisions[0]); return { ok: true, json: async () => ({ token: 'jwt', expire: new Date(Date.now() + 3600_000).toISOString() }) }; };
  const cs = crowdsec(() => c, request);
  assert.deepEqual(Array.from({ length: 8 }, () => cs.limited('6.6.6.6')), [0, 0, 1, 1, 1, 1, 2, 1]);
  assert.deepEqual(Array.from({ length: 8 }, () => cs.limited('127.0.0.1')), [0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(await cs.strike('6.6.6.6', 'flood'), { duration: '4h', reason: 'over 6 requests in a minute' });
  assert.equal(await cs.strike('5.5.5.5', 'scan'), null); assert.equal(await cs.strike('5.5.5.5', 'scan'), null);
  assert.equal((await cs.strike('5.5.5.5', 'scan')).duration, '24h');
  c = { ...c, rateLimit: 0, banScanners: false };
  assert.equal(cs.limited('7.7.7.7'), 0);
  for (let i = 0; i < 4; i++) assert.equal(await cs.strike('4.4.4.4', 'scan'), null);
  assert.deepEqual(bans.map(b => [b.value, b.duration]), [['6.6.6.6', '4h'], ['5.5.5.5', '24h']]);
});

test('turnstile: a captcha before the first ban; passing clears strikes; a second strike-out, or no answer, is the ban', async () => {
  let c = { enabled: true, lapiUrl: 'http://cs:8080', key: 'k', proxies: '', machineId: 'garage', machinePass: 'pw', banAfter: 2, turnstileSite: 'site', turnstileSecret: 'sec' };
  const bans = [], checks = [];
  const request = async (u, o) => {
    if (u.hostname === 'challenges.cloudflare.com') { checks.push(Object.fromEntries(o.body)); return { ok: true, json: async () => ({ success: o.body.get('response') === 'good' }) }; }
    if (u.pathname === '/v1/alerts') bans.push(JSON.parse(o.body)[0].decisions[0].value);
    if (u.pathname === '/v1/decisions') return { ok: true, json: async () => (u.searchParams.get('ip') === '3.3.3.3' ? [{ type: 'captcha' }] : []) };
    return { ok: true, json: async () => ({ token: 'jwt', expire: new Date(Date.now() + 3600_000).toISOString() }) };
  };
  const cs = crowdsec(() => c, request);
  await cs.strike('6.6.6.6');
  assert.deepEqual(await cs.strike('6.6.6.6'), { challenge: true, duration: '24h', reason: '2 failed sign-ins' });
  assert.equal(cs.challenged('6.6.6.6'), 'site');
  assert.equal(await cs.solve('6.6.6.6', 'bad'), 'That didn’t check out. Try again.');
  assert.equal(await cs.solve('6.6.6.6', 'good'), '');
  assert.deepEqual(checks[1], { secret: 'sec', response: 'good', remoteip: '6.6.6.6' });
  assert.equal(cs.challenged('6.6.6.6'), '');
  await cs.strike('6.6.6.6'); assert.deepEqual(await cs.strike('6.6.6.6'), { duration: '24h', reason: '2 failed sign-ins' }); // passed today: now the ban
  // Never answering: 60 held requests and it's a ban.
  await cs.strike('5.5.5.5'); await cs.strike('5.5.5.5');
  let b = null; for (let i = 0; i < 60 && !b; i++) b = await cs.stuck('5.5.5.5');
  assert.deepEqual(b, { duration: '24h', reason: '2 failed sign-ins, then no captcha' });
  // A CrowdSec captcha decision holds the IP for Turnstile too; without Turnstile it's let through as before.
  assert.equal(cs.challenged('3.3.3.3', await cs.banned('3.3.3.3')), 'site');
  c = { ...c, turnstileSecret: '' }; assert.equal(cs.challenged('2.2.2.2', 'captcha'), '');
  assert.deepEqual(bans, ['6.6.6.6', '5.5.5.5']);
});

test('Captcha all verifies clients during a CrowdSec outage and respects decisions after recovery', async () => {
  const config = { enabled: true, lapiUrl: 'http://cs:8080', key: 'key', failure: 'captcha', turnstileSite: 'site', turnstileSecret: 'secret' };
  const ip = '192.0.2.10', other = '192.0.2.11';
  let outage = true;
  const cs = crowdsec(() => config, async (url, opts) => {
    if (url.hostname === 'challenges.cloudflare.com') return { json: async () => ({ success: opts.body.get('response') === 'valid' }) };
    if (outage) throw Error('CrowdSec unavailable');
    return { ok: true, json: async () => url.searchParams.get('ip') === ip ? [{ type: 'ban' }] : [] };
  });
  assert.equal(await cs.banned(ip), 'outage');
  assert.equal(cs.challenged(ip, 'outage'), 'site');
  assert.match(await cs.solve(ip, 'incorrect', 'outage'), /didn’t check out/);
  assert.equal(cs.challenged(ip, 'outage'), 'site');
  assert.equal(await cs.solve(ip, 'valid', 'outage'), '');
  assert.equal(cs.challenged(ip, 'outage'), '');
  assert.equal(cs.challenged(other, 'outage'), 'site');
  config.turnstileSecret = '';
  assert.equal(await cs.banned(other), 'ban');
  config.turnstileSecret = 'secret';
  outage = false;
  assert.equal(await cs.banned(ip), 'ban');
  assert.equal(await cs.banned(other), false);
  assert.equal(cs.challenged(other, false), '');
});

test('the built-in tunnel gives the visitor’s address, and only from this machine', () => {
  let c = { proxies: '', tunnel: true };
  const cs = crowdsec(() => c);
  const from = (peer, visitor) => ({ socket: { remoteAddress: peer }, headers: visitor ? { 'cf-connecting-ip': visitor } : {} });
  assert.equal(cs.ipOf(from('127.0.0.1', '203.0.113.5')), '203.0.113.5');
  assert.equal(cs.ipOf(from('::1', '2001:db8::1')), '2001:db8::1');
  assert.equal(cs.ipOf(from('192.168.1.9', '203.0.113.5')), '192.168.1.9'); // anyone else can't claim an address
  assert.equal(cs.ipOf(from('127.0.0.1', 'nonsense')), '127.0.0.1');
  c = { proxies: '', tunnel: false };
  assert.equal(cs.ipOf(from('127.0.0.1', '203.0.113.5')), '127.0.0.1');
});

test('the visitor’s location comes from Cloudflare’s headers, only through the tunnel or a trusted proxy', () => {
  let c = { proxies: '10.0.0.2', tunnel: true };
  const cs = crowdsec(() => c);
  const from = (peer, headers) => ({ socket: { remoteAddress: peer }, headers });
  const full = { 'cf-ipcity': 'Brisbane', 'cf-region': 'Queensland', 'cf-ipcountry': 'AU' };
  assert.equal(cs.placeOf(from('127.0.0.1', full)), 'Brisbane, Queensland, Australia');
  assert.equal(cs.placeOf(from('10.0.0.2', { 'cf-ipcountry': 'nz' })), 'New Zealand'); // country only, without the managed transform
  assert.equal(cs.placeOf(from('192.168.1.9', full)), ''); // anyone else could send these headers
  assert.equal(cs.placeOf(from('127.0.0.1', { 'cf-ipcountry': 'XX' })), ''); // unknown
  assert.equal(cs.placeOf(from('127.0.0.1', { 'cf-ipcity': '<b>Evil</b>\n' })), 'bEvilb');
  c = { proxies: '', tunnel: false };
  assert.equal(cs.placeOf(from('127.0.0.1', full)), '');
});

test('auth events are also written to the log file CrowdSec reads, created at start, and only when logging is on', () => {
  const logFile = join(mkdtempSync(join(tmpdir(), 'cs-')), 'logs', 'auth.log');
  let c = { logAuth: true, logFile };
  const cs = crowdsec(() => c, async () => ({}));
  assert.ok(existsSync(logFile)); // there before any event
  const out = console.log; console.log = () => {};
  try { cs.event('6.6.6.6', 'garage_auth_failed'); cs.event('not an ip', 'garage_auth_failed'); c = { ...c, logAuth: false }; cs.event('7.7.7.7', 'garage_auth_failed'); } finally { console.log = out; }
  const lines = readFileSync(logFile, 'utf8').trim().split('\n').map(x => JSON.parse(x));
  assert.deepEqual(lines.map(x => [x.type, x.source_ip]), [['garage_auth_failed', '6.6.6.6']]);
});

test('the bundled CrowdSec files are copied for the engine, and a missing source is no error', () => {
  const to = join(mkdtempSync(join(tmpdir(), 'cs-')), 'config');
  shareConfig(new URL('../docker/crowdsec', import.meta.url).pathname, to);
  assert.deepEqual(readdirSync(to).sort(), ['acquis-garage.yaml', 'garage-bf.yaml', 'garage-parser.yaml', 'start.sh']);
  shareConfig('/does/not/exist', join(to, 'x'));
});

test('the newest alert from a scenario is read with the machine login', async () => {
  const calls = [];
  const request = async (u, o) => {
    calls.push(u.pathname + u.search);
    if (u.pathname === '/v1/watchers/login') return { ok: true, json: async () => ({ token: 'jwt', expire: new Date(Date.now() + 3600_000).toISOString() }) };
    return { ok: true, json: async () => (u.searchParams.get('scenario') === 'garage/auth-bf' ? [{ created_at: '2026-12-18T09:48:38+11:00', source: { value: '203.0.113.9' } }] : []) };
  };
  const cs = crowdsec(() => ({ lapiUrl: 'http://cs:8080', machineId: 'garage', machinePass: 'pw' }), request);
  assert.deepEqual(await cs.lastAlert('garage/auth-bf'), { at: '2026-12-18T09:48:38+11:00', ip: '203.0.113.9' });
  assert.equal(await cs.lastAlert('other'), null);
  assert.ok(calls.some(x => x.startsWith('/v1/alerts?') && x.includes('include_capi=false')));
});

test('every request to CrowdSec says who it is, with a version, which CrowdSec needs to accept a machine login', async () => {
  const seen = [];
  const request = async (u, o) => { seen.push(new Headers(o.headers).get('user-agent')); return { ok: true, json: async () => ({ token: 'jwt', expire: new Date(Date.now() + 3600_000).toISOString() }) }; };
  const cs = crowdsec(() => ({ lapiUrl: 'http://cs:8080', machineId: 'garage', machinePass: 'pw', key: 'k', enabled: true }), request);
  await cs.lastAlert('garage/auth-bf').catch(() => {});
  await cs.check();
  assert.ok(seen.length >= 2 && seen.every(x => /^garage\/\d+\.\d+\.\d+$/.test(x)), String(seen));
});
