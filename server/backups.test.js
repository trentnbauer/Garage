import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { writeBackup } from './backups.js';
import { openDb } from './db.js';

test('nightly archives restore live SQLite data and only committed attachments', async t => {
  const root = await mkdtemp(join(tmpdir(), 'garage-backup-'));
  const data = join(root, 'data'), backups = join(root, 'backups'), restored = join(root, 'restored');
  const db = openDb(data);
  t.after(async () => { db.close(); await rm(root, { force: true, recursive: true }); });
  const id = '1234567890abcdef12345678';
  await mkdir(join(data, 'files'));
  await writeFile(join(data, 'files', id), 'attachment');
  await writeFile(join(data, 'files', 'unfinished'), 'partial write');
  db.write({ vehicles: [{ id: 'car' }] });
  db.setPin('admin', 'pin-hash');
  db.addFile({ id, name: 'file.txt', type: 'text/plain', size: 10, at: '2026-12-07', by: 'admin' });

  const day = new Date(2026, 11, 7);
  const archive = await writeBackup(db, data, backups, day);
  assert.equal(archive, join(backups, 'garage-2026-12-07.tar.gz'));
  assert.equal((await stat(archive)).mode & 0o777, 0o600);
  assert.equal(await writeBackup(db, data, backups, day), null);
  assert.deepEqual(await readdir(backups), ['garage-2026-12-07.tar.gz']);

  await mkdir(restored);
  execFileSync('tar', ['-xzf', archive, '-C', restored]);
  assert.deepEqual(await readdir(restored), ['files', 'garage.db']);
  assert.deepEqual(await readdir(join(restored, 'files')), [id]);
  assert.equal(await readFile(join(restored, 'files', id), 'utf8'), 'attachment');
  const copy = openDb(restored);
  try {
    assert.deepEqual(copy.read('vehicles'), [{ id: 'car' }]);
    assert.equal(copy.pinHash('admin'), 'pin-hash');
    assert.equal(copy.file(id).name, 'file.txt');
  } finally {
    copy.close();
  }

  await rm(join(data, 'files', id));
  await assert.rejects(writeBackup(db, data, backups, new Date(2026, 11, 8)), { code: 'ENOENT' });
  assert.deepEqual(await readdir(backups), ['garage-2026-12-07.tar.gz']);
  assert.ok((await readdir(data)).every(name => !name.startsWith('.backup-')));
});
