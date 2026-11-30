import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crowdsec, proxyList } from './crowdsec.js';

test('bouncer follows the saved settings live: off, ban, trusted proxies, failure action and the test check', async () => {
  let c = { enabled: true, lapiUrl: 'http://cs:8080', key: 'k', proxies: '', failure: 'pass', logAuth: false }, down = false;
  const calls = [];
  const request = async (u, o) => { calls.push([String(u), o.headers['X-Api-Key']]); if (down) throw Error('ECONNREFUSED'); return { ok: o.headers['X-Api-Key'] === 'k', status: o.headers['X-Api-Key'] === 'k' ? 200 : 403, json: async () => (u.searchParams.get('ip') === '6.6.6.6' ? [{ type: 'ban' }] : []) }; };
  const cs = crowdsec(() => c, request);
  assert.equal(await cs.banned('6.6.6.6'), true);
  assert.equal(await cs.banned('1.2.3.4'), false);
  assert.deepEqual(calls[0], ['http://cs:8080/v1/decisions?ip=6.6.6.6', 'k']);
  c = { ...c, enabled: false }; assert.equal(await cs.banned('9.9.9.9'), false); assert.equal(calls.length, 2); // off: LAPI not asked
  c = { ...c, enabled: true }; down = true;
  assert.equal(await cs.banned('8.8.8.8'), false); // fail open by default
  c = { ...c, failure: 'ban' }; assert.equal(await cs.banned('8.8.4.4'), true);
  assert.match(await cs.check(), /Couldn’t reach CrowdSec/);
  down = false; c = { ...c, key: 'wrong' }; assert.match(await cs.check(), /refused the bouncer key/);
  c = { ...c, key: 'k' }; assert.equal(await cs.check(), '');
  const req = (peer, xff) => ({ socket: { remoteAddress: peer }, headers: xff ? { 'x-forwarded-for': xff } : {} });
  assert.equal(cs.ipOf(req('10.0.0.2', '6.6.6.6')), '10.0.0.2'); // proxy not trusted yet
  c = { ...c, proxies: '10.0.0.2' }; assert.equal(cs.ipOf(req('::ffff:10.0.0.2', '6.6.6.6')), '6.6.6.6');
  assert.deepEqual(proxyList('10.0.0.2, nope ::1'), ['10.0.0.2', '::1']);
});
