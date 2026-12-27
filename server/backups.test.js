import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { applyPendingRestore, backupManager, nextBackup, writeBackup } from './backups.js';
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
  db.addSession('live-token', 'admin');
  db.addFile({ id, name: 'file.txt', type: 'text/plain', size: 10, at: '2026-12-07', by: 'admin' });

  const day = new Date(2026, 11, 7);
  const archive = await writeBackup(db, data, backups, day);
  assert.equal(archive, join(backups, 'garage-2026-12-07.tar.gz'));
  assert.equal((await stat(archive)).mode & 0o777, 0o600);
  assert.equal(await writeBackup(db, data, backups, day), null);
  const written = ['attachments', 'garage-2026-12-07.tar.gz', 'garage-2026-12-07.tar.gz.json'];
  assert.deepEqual(await readdir(backups), written);
  assert.deepEqual(await readdir(join(backups, 'attachments')), [id]);

  // The archive on disk is just the database; a download carries the attachments too.
  assert.equal(execFileSync('tar', ['-tzf', archive], { encoding: 'utf8' }), 'garage.db\n');
  const downloader = await backupManager(db, data, backups, { start: false });
  const handle = await downloader.download('garage-2026-12-07.tar.gz');
  const full = join(root, 'full.tar.gz');
  await writeFile(full, await handle.readFile());
  await handle.close();
  await rm(join(backups, '.settings.json'));

  await mkdir(restored);
  execFileSync('tar', ['-xzf', full, '-C', restored]);
  // Nobody can be signed in with a copy of a backup, and making one signs nobody out.
  assert.equal((await readFile(join(restored, 'garage.db'))).includes('live-token'), false);
  assert.ok(db.session('live-token'));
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
  assert.deepEqual(await readdir(backups), written);
  assert.ok((await readdir(data)).every(name => !name.startsWith('.backup-')));
});

test('restoring writes a safety backup, restores data and clears archived sessions', async t => {
  const root = await mkdtemp(join(tmpdir(), 'garage-restore-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const data = join(root, 'data'), backups = join(root, 'backups');
  const db = openDb(data);
  try {
    db.write({ vehicles: [{ id: 'old' }] });
    db.setPin('admin', 'old-pin');
    db.addSession('old-token', 'admin');
    const id = '1234567890abcdef12345678';
    await mkdir(join(data, 'files'));
    await writeFile(join(data, 'files', id), 'attachment');
    db.addFile({ id, name: 'file.txt', type: 'text/plain', size: 10, at: '2026-12-07', by: 'admin' });
    await writeBackup(db, data, backups, new Date(2026, 11, 7));
    db.write({ vehicles: [{ id: 'current' }] });
    const manager = await backupManager(db, data, backups, { start: false });
    await assert.rejects(manager.restore('../garage-2026-12-07.tar.gz'), { code: 404 });
    const safety = await manager.restore('garage-2026-12-07.tar.gz');
    assert.match(safety, /^garage-pre-restore-/);
    assert.ok((await manager.list()).files.some(file => file.name === safety));
    const extracted = join(root, 'safety');
    await mkdir(extracted);
    execFileSync('tar', ['-xzf', join(backups, safety), '-C', extracted]);
    const safetyDb = openDb(extracted);
    try { assert.deepEqual(safetyDb.read('vehicles'), [{ id: 'current' }]); }
    finally { safetyDb.close(); }
    assert.deepEqual(db.read('vehicles'), [{ id: 'current' }]);
  } finally {
    db.close();
  }
  await applyPendingRestore(data);
  await applyPendingRestore(data);
  const restored = openDb(data);
  try {
    assert.deepEqual(restored.read('vehicles'), [{ id: 'old' }]);
    assert.equal(restored.session('old-token'), null);
    assert.equal(restored.pinHash('admin'), 'old-pin');
    assert.equal(await readFile(join(data, 'files', '1234567890abcdef12345678'), 'utf8'), 'attachment');
  } finally {
    restored.close();
  }
});

test('retention prunes oldest managed files until both caps are met and validates CRON', async t => {
  const root = await mkdtemp(join(tmpdir(), 'garage-retention-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  for (let i = 1; i <= 4; i++) {
    const file = join(root, `garage-2026-12-0${i}.tar.gz`);
    await writeFile(file, '0123456789');
    await utimes(file, new Date(2026, 11, i), new Date(2026, 11, i));
  }
  await writeFile(join(root, 'other.tar.gz'), 'leave this alone');
  const manager = await backupManager(null, root, root, { start: false });
  await assert.rejects(manager.save({ cron: '0 0 * *', maxCount: 2, maxBytes: 15 }), { code: 400 });
  assert.equal((await manager.list()).files.length, 4);
  await manager.save({ cron: '30 2 * * *', maxCount: 2, maxBytes: 15 });
  assert.deepEqual((await manager.list()).files.map(file => file.name), ['garage-2026-12-04.tar.gz']);
  assert.equal(await readFile(join(root, 'other.tar.gz'), 'utf8'), 'leave this alone');
  const reopened = await backupManager(null, root, root, { start: false });
  assert.equal((await reopened.list()).settings.cron, '30 2 * * *');
  assert.equal(nextBackup('30 2 * * *', new Date('2026-12-06T00:00:00Z'), 'Australia/Melbourne').toISOString(), '2026-12-06T15:30:00.000Z');
});

test('manual backups appear in the archive list and only named Garage archives can be deleted', async t => {
  const root = await mkdtemp(join(tmpdir(), 'garage-manual-backup-'));
  const data = join(root, 'data'), backups = join(root, 'backups');
  const db = openDb(data);
  t.after(async () => { db.close(); await rm(root, { recursive: true, force: true }); });
  const manager = await backupManager(db, data, backups, { start: false });
  db.write({ vehicles: [{ id: 'car' }] });
  const name = await manager.create();
  assert.match(name, /^garage-manual-/);
  assert.equal((await manager.list()).files[0].name, name);
  const handle = await manager.download(name);
  assert.ok((await handle.stat()).size > 0);
  await handle.close();
  await assert.rejects(manager.delete('.settings.json'), { code: 404 });
  await manager.delete(name);
  assert.deepEqual((await manager.list()).files, []);
  await assert.rejects(manager.delete(name), { code: 404 });
});

test('backups share attachments, and drop one only when no archive needs it', async t => {
  const root = await mkdtemp(join(tmpdir(), 'garage-pool-'));
  const data = join(root, 'data'), backups = join(root, 'backups');
  const db = openDb(data);
  t.after(async () => { db.close(); await rm(root, { recursive: true, force: true }); });
  await mkdir(join(data, 'files'));
  const add = async (id, text) => {
    await writeFile(join(data, 'files', id), text);
    db.addFile({ id, name: id, type: 'text/plain', size: text.length, at: '2026-12-07', by: null });
  };
  const a = 'a'.repeat(24), b = 'b'.repeat(24);
  await add(a, 'first');
  const manager = await backupManager(db, data, backups, { start: false });
  assert.equal((await manager.list()).settings.maxCount, 14);
  const one = await manager.create();
  const copied = (await stat(join(backups, 'attachments', a))).ino;
  await add(b, 'second');
  const two = await manager.create();
  assert.equal((await stat(join(backups, 'attachments', a))).ino, copied); // not copied again
  assert.equal((await manager.list()).shared, 11);

  // A size limit nothing can meet keeps the newest backup and everything it needs.
  await manager.save({ cron: '0 0 * * *', maxCount: 0, maxBytes: 1 });
  assert.deepEqual((await manager.list()).files.map(file => file.name), [two]);
  assert.deepEqual(await readdir(join(backups, 'attachments')), [a, b]);
  await assert.rejects(manager.delete(one), { code: 404 });
  await manager.delete(two);
  assert.deepEqual(await readdir(join(backups, 'attachments')), []);
  assert.deepEqual((await readdir(backups)).sort(), ['.settings.json', 'attachments']);

  // Even with backups kept in the data folder, cleanup leaves the live attachments alone.
  const shared = await backupManager(db, data, data, { start: false });
  await shared.delete(await shared.create());
  assert.deepEqual(await readdir(join(data, 'files')), [a, b]);
});

test('older self-contained archives still restore, and keep their unlimited retention on upgrade', async t => {
  const root = await mkdtemp(join(tmpdir(), 'garage-legacy-'));
  const data = join(root, 'data'), backups = join(root, 'backups'), stage = join(root, 'stage');
  const db = openDb(data);
  t.after(async () => { db.close(); await rm(root, { recursive: true, force: true }); });
  const id = 'c'.repeat(24);
  await mkdir(join(stage, 'files'), { recursive: true });
  await mkdir(backups);
  await writeFile(join(stage, 'files', id), 'legacy');
  db.addFile({ id, name: 'old.txt', type: 'text/plain', size: 6, at: '2026-12-01', by: null });
  await db.backupTo(join(stage, 'garage.db'));
  execFileSync('tar', ['-czf', join(backups, 'garage-2026-12-01.tar.gz'), '-C', stage, 'garage.db', 'files']);
  await mkdir(join(data, 'files'));
  await writeFile(join(data, 'files', id), 'legacy');
  const manager = await backupManager(db, data, backups, { start: false });
  assert.equal((await manager.list()).settings.maxCount, 0);
  await manager.restore('garage-2026-12-01.tar.gz');
  assert.equal(await readFile(join(data, '.restore-pending', 'incoming', 'files', id), 'utf8'), 'legacy');
});
