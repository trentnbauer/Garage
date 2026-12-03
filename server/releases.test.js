import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createReleases, releaseItems } from './releases.js';

const gh = [
  { tag_name: 'v0.3.0', name: 'v0.3.0', html_url: 'https://github.com/x/r/3', published_at: '2026-12-03T00:00:00Z', body: "## What's Changed\n* Board: X clears search by @bot in https://github.com/x/pull/94\n\n**Full Changelog**: https://x" },
  { tag_name: 'v0.2.1', name: 'beta', prerelease: true, html_url: 'https://github.com/x/r/b', body: '' },
  { tag_name: 'v0.2.0', name: 'v0.2.0', html_url: 'https://github.com/x/r/2', published_at: '2026-12-01T00:00:00Z', body: '- **Do next** column' },
];
const store = () => { const m = {}; return { read: (k, d) => (k in m ? m[k] : d), write: o => Object.assign(m, o) }; };

test('release notes become plain bullets', () => {
  assert.deepEqual(releaseItems(gh[0].body), ['Board: X clears search']);
  assert.deepEqual(releaseItems(gh[2].body), ['Do next column']);
});

test('lists releases newer than the running one; skips prereleases; falls back to the saved list', async () => {
  const db = store();
  const r = await createReleases(db, async () => ({ ok: true, json: async () => gh }))('0.2.0');
  assert.deepEqual(r.releases.map(x => x.name), ['v0.3.0']);
  assert.deepEqual(r.all.map(x => x.name), ['v0.3.0', 'v0.2.0']);
  assert.equal((await createReleases(db, async () => ({ ok: true, json: async () => gh }))('dev')).releases.length, 0);
  const off = await createReleases(db, async () => { throw new Error('offline'); })('v0.3.0');
  assert.equal(off.all.length, 2); assert.equal(off.releases.length, 0);
});
