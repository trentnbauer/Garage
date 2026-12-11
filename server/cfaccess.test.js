import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { createAccessCheck } from './cfaccess.js';

const team = 'team.cloudflareaccess.com', aud = 'aud-tag-1';
const pair = () => generateKeyPairSync('rsa', { modulusLength: 2048 });
const real = pair(), other = pair();
const jwk = (k, kid) => ({ ...k.publicKey.export({ format: 'jwk' }), kid, alg: 'RS256', use: 'sig' });
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
const tokenOf = (claims, { key = real, kid = 'k1', alg = 'RS256' } = {}) => {
  const hp = `${b64({ alg, kid, typ: 'JWT' })}.${b64(claims)}`;
  return `${hp}.${sign('RSA-SHA256', Buffer.from(hp), key.privateKey).toString('base64url')}`;
};
const now = Date.parse('2026-12-11T00:00:00Z'), t = now / 1000;
const good = { iss: `https://${team}`, aud: [aud], email: 'Trent@Home.com', exp: t + 600, iat: t, nbf: t };

test('Cloudflare Access tokens: only a genuine, current token for this application names someone', async () => {
  const fetched = [];
  const check = createAccessCheck({ now: () => now, doFetch: async url => { fetched.push(url); return { json: async () => ({ keys: [jwk(real, 'k1')] }) }; } });
  const cfg = { authDomain: team, aud };
  assert.equal(await check(tokenOf(good), cfg), 'trent@home.com');
  assert.deepEqual(fetched, [`https://${team}/cdn-cgi/access/certs`]);
  assert.equal(await check(tokenOf(good, { key: other }), cfg), ''); // signed by someone else
  assert.equal(await check(tokenOf({ ...good, aud: ['another-app'] }), cfg), ''); // another Access application
  assert.equal(await check(tokenOf({ ...good, iss: 'https://evil.cloudflareaccess.com' }), cfg), '');
  assert.equal(await check(tokenOf({ ...good, exp: t - 1 }), cfg), ''); // expired
  assert.equal(await check(tokenOf({ ...good, email: undefined }), cfg), ''); // a service token has no email
  assert.equal(await check(tokenOf(good, { alg: 'none' }), cfg), '');
  const [h, , s] = tokenOf(good).split('.');
  assert.equal(await check(`${h}.${b64({ ...good, email: 'admin@home.com' })}.${s}`, cfg), ''); // edited after signing
  assert.equal(await check('not a token', cfg), '');
  assert.equal(await check(tokenOf(good), { authDomain: team, aud: '' }), ''); // not set up
  assert.equal(await check(tokenOf(good, { kid: 'k2' }), cfg), ''); // unknown key: no match after a refetch
});

test('Cloudflare Access tokens: rotated keys are picked up, and an unreachable team signs nobody in', async () => {
  let keys = [jwk(real, 'k1')], clock = now;
  const check = createAccessCheck({ now: () => clock, doFetch: async () => ({ json: async () => ({ keys }) }) });
  const cfg = { authDomain: team, aud };
  assert.equal(await check(tokenOf(good), cfg), 'trent@home.com');
  keys = [jwk(other, 'k2')]; clock += 120_000;
  assert.equal(await check(tokenOf({ ...good, exp: clock / 1000 + 600 }, { key: other, kid: 'k2' }), cfg), 'trent@home.com');
  const down = createAccessCheck({ now: () => now, doFetch: async () => { throw new Error('offline'); } });
  assert.equal(await down(tokenOf(good), cfg), '');
});
