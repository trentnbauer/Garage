import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fail2ban } from './fail2ban.js';

test('Fail2Ban activity reads current and rotated bans and unbans', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'garage-f2b-log-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const folder = join(dir, 'bans');
  await mkdir(folder);
  const ban = { id: '1'.repeat(32), at: '2026-12-07T10:00:00.000Z', action: 'ban', ip: '192.0.2.1', reason: 'auth' };
  const unban = { ...ban, id: '2'.repeat(32), at: '2026-12-07T11:00:00.000Z', action: 'unban' };
  await writeFile(join(folder, 'activity.jsonl.1'), JSON.stringify(ban) + '\n');
  await writeFile(join(folder, 'activity.jsonl'), [JSON.stringify(unban), 'incomplete', JSON.stringify({ ...ban, ip: 'invalid' })].join('\n'));
  const entries = await fail2ban(dir).activity();
  assert.deepEqual(entries.map(({ source, ip, text }) => [source, ip, text]), [
    ['Fail2Ban', '192.0.2.1', 'unblocked address'],
    ['Fail2Ban', '192.0.2.1', 'blocked address after failed sign-ins'],
  ]);
});
