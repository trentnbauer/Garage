import { execFile } from 'node:child_process';
import { chmod, link, lstat, mkdir, mkdtemp, open, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { constants } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { CronExpressionParser } from 'cron-parser';
import { extract } from 'tar';
import { DatabaseSync } from 'node:sqlite';
import { promisify } from 'node:util';

const run = promisify(execFile);

function localDate(date) {
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export async function writeBackup(db, dataDir, backupDir, date = new Date(), name = `garage-${localDate(date)}.tar.gz`) {
  const destination = join(backupDir, name);
  await mkdir(backupDir, { recursive: true, mode: 0o700 });
  try {
    await stat(destination);
    return null;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }

  const stage = await mkdtemp(join(dataDir, '.backup-'));
  let output;
  try {
    const snapshotPath = join(stage, 'garage.db');
    await db.backupTo(snapshotPath);
    const snapshot = new DatabaseSync(snapshotPath, { readOnly: true });
    try {
      await mkdir(join(stage, 'files'));
      // Garage writes each attachment before recording its ID and serves it by that immutable ID.
      // Stage hard links so the archive contains exactly the snapshot's attachments without copying them twice.
      for (const { id } of snapshot.prepare('SELECT id FROM files').iterate()) {
        if (!/^[a-f0-9]{24}$/.test(id)) throw Error(`Invalid attachment ID in backup: ${id}`);
        await link(join(dataDir, 'files', id), join(stage, 'files', id));
      }
    } finally {
      snapshot.close();
    }

    output = await mkdtemp(join(backupDir, '.backup-'));
    const archive = join(output, 'backup.tar.gz');
    await run('tar', ['-czf', archive, '-C', stage, 'garage.db', 'files']);
    await chmod(archive, 0o600);
    // Publish only a complete archive and leave an existing backup for the day intact.
    try {
      await link(archive, destination);
    } catch (error) {
      if (error.code === 'EEXIST') return null;
      throw error;
    }
    return destination;
  } finally {
    await Promise.all([
      rm(stage, { recursive: true, force: true }),
      ...(output ? [rm(output, { recursive: true, force: true })] : []),
    ]);
  }
}

const SETTINGS = { cron: '0 0 * * *', maxCount: 0, maxBytes: 0 };
const ARCHIVE = /^garage-(?:(?:pre-restore|manual)-)?\d{4}-\d{2}-\d{2}(?:T\d{2}-\d{2}(?:-\d{2}-[a-f0-9-]{36})?Z?)?\.tar\.gz$/;
const ATTACHMENT = /^[a-f0-9]{24}$/;
const BAD_REQUEST = message => Object.assign(Error(message), { code: 400 });

export function nextBackup(cron, now = new Date(), tz = Intl.DateTimeFormat().resolvedOptions().timeZone) {
  if (typeof cron !== 'string' || cron.length > 150 || cron.trim().split(/\s+/).length !== 5) {
    throw BAD_REQUEST('Enter a five-field CRON expression.');
  }
  try {
    return CronExpressionParser.parse(cron, { currentDate: now, tz, hashSeed: 'garage-backups' }).next().toDate();
  } catch {
    throw BAD_REQUEST('Enter a valid five-field CRON expression.');
  }
}

async function backupFiles(dir) {
  const names = await readdir(dir).catch(error => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });
  const files = [];
  for (const name of names.filter(name => ARCHIVE.test(name))) {
    const info = await lstat(join(dir, name)).catch(error => {
      if (error.code === 'ENOENT') return null;
      throw error;
    });
    if (info?.isFile()) files.push({ name, size: info.size, createdAt: info.mtime.toISOString() });
  }
  return files.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.name.localeCompare(b.name));
}

export async function pruneBackups(dir, { maxCount, maxBytes }) {
  const files = await backupFiles(dir);
  let count = files.length, bytes = files.reduce((sum, file) => sum + file.size, 0);
  for (const file of files) {
    if ((!maxCount || count <= maxCount) && (!maxBytes || bytes <= maxBytes)) break;
    await rm(join(dir, file.name), { force: true });
    count--;
    bytes -= file.size;
  }
}

function archiveName(date, kind = '') {
  const stamp = date.toISOString().slice(0, kind ? 19 : 16).replaceAll(':', '-');
  return kind ? `garage-${kind}-${stamp}-${randomUUID()}Z.tar.gz` : `garage-${stamp}Z.tar.gz`;
}

async function moveIfPresent(from, to) {
  try {
    await rename(from, to);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

export async function applyPendingRestore(dataDir) {
  const pending = join(dataDir, '.restore-pending');
  const incoming = join(pending, 'incoming'), previous = join(pending, 'previous');
  try {
    await stat(incoming);
  } catch (error) {
    if (error.code === 'ENOENT') return;
    throw error;
  }
  await mkdir(previous, { recursive: true, mode: 0o700 });
  // Move the old WAL before installing the snapshot. On restart, any member already moved
  // into place is absent from incoming, so an interrupted restore resumes safely.
  for (const name of ['garage.db-wal', 'garage.db-shm']) {
    await moveIfPresent(join(dataDir, name), join(previous, name));
  }
  for (const name of ['files', 'garage.db']) {
    const replacement = join(incoming, name);
    try {
      await stat(replacement);
    } catch (error) {
      if (error.code === 'ENOENT') continue;
      throw error;
    }
    await moveIfPresent(join(dataDir, name), join(previous, name));
    await rename(replacement, join(dataDir, name));
  }
  const rollback = join(dataDir, `.before-restore-${randomUUID()}`);
  await rename(pending, rollback);
  console.log(`Garage restored a backup. Previous data is in ${rollback}/previous`);
}

async function stageRestore(db, dataDir, backupDir, name) {
  const archive = await openArchive(backupDir, name);
  const stage = await mkdtemp(join(dataDir, '.restore-'));
  try {
    const incoming = join(stage, 'incoming');
    await mkdir(incoming);
    let invalid = false;
    const seen = new Set();
    await extract({
      input: archive.createReadStream(),
      cwd: incoming,
      strict: true,
      filter(path, entry) {
        const allowed = (path === 'files' || path === 'files/') ? entry.type === 'Directory'
          : (path === 'garage.db' || /^files\/[a-f0-9]{24}$/.test(path)) && entry.type === 'File';
        if (!allowed || seen.has(path)) { invalid = true; return false; }
        seen.add(path);
        return true;
      },
    });
    if (invalid || !seen.has('garage.db')) throw BAD_REQUEST('The archive is not a valid Garage backup.');
    const snapshot = new DatabaseSync(join(incoming, 'garage.db'));
    try {
      if (snapshot.prepare('PRAGMA quick_check').get().quick_check !== 'ok') throw BAD_REQUEST('The backup database is damaged.');
      const files = snapshot.prepare('SELECT id, size FROM files').all();
      for (const { id, size } of files) {
        if (!ATTACHMENT.test(id) || (await stat(join(incoming, 'files', id))).size !== size) {
          throw BAD_REQUEST('The backup contains an incomplete attachment.');
        }
      }
      snapshot.exec('DELETE FROM sessions; PRAGMA journal_mode = DELETE;');
    } finally {
      snapshot.close();
    }
    await mkdir(join(incoming, 'files'), { recursive: true });
    const safetyName = archiveName(new Date(), 'pre-restore');
    await writeBackup(db, dataDir, backupDir, new Date(), safetyName);
    await rename(stage, join(dataDir, '.restore-pending'));
    return safetyName;
  } finally {
    await archive.close();
    await rm(stage, { recursive: true, force: true });
  }
}

async function openArchive(dir, name) {
  if (!ARCHIVE.test(name)) throw Object.assign(Error('Backup not found.'), { code: 404 });
  try {
    const handle = await open(join(dir, name), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    if ((await handle.stat()).isFile()) return handle;
    await handle.close();
  } catch (error) {
    if (!['ENOENT', 'ELOOP'].includes(error.code)) throw error;
  }
  throw Object.assign(Error('Backup not found.'), { code: 404 });
}

export async function backupManager(db, dataDir, dir, { start = true } = {}) {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const config = join(dir, '.settings.json');
  let settings = await readFile(config, 'utf8').then(JSON.parse, error => {
    if (error.code === 'ENOENT') return SETTINGS;
    throw error;
  });
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  let timer, queued = Promise.resolve(), restoring = false;
  const serialize = fn => {
    const operation = queued.then(fn);
    queued = operation.catch(() => {});
    return operation;
  };

  function schedule() {
    clearTimeout(timer);
    if (!start || restoring) return;
    const next = nextBackup(settings.cron, new Date(), timezone);
    const wait = Math.max(1, next.getTime() - Date.now());
    timer = setTimeout(async () => {
      if (wait > 2_147_000_000) return schedule();
      try {
        await serialize(async () => {
          if (restoring) return;
          const path = await writeBackup(db, dataDir, dir, next, archiveName(next));
          await pruneBackups(dir, settings);
          if (path) console.log(`Garage backup saved to ${path}`);
        });
      } catch (error) {
        console.error('Garage backup failed:', error.message);
      } finally {
        schedule();
      }
    }, Math.min(wait, 2_147_000_000)).unref();
  }

  schedule();
  return {
    async list() {
      return { settings, timezone, next: nextBackup(settings.cron, new Date(), timezone).toISOString(), files: (await backupFiles(dir)).reverse() };
    },
    save(value) {
      return serialize(async () => {
        if (restoring) throw BAD_REQUEST('A restore is in progress.');
        const cron = typeof value.cron === 'string' ? value.cron.trim() : value.cron;
        nextBackup(cron, new Date(), timezone);
        const { maxCount, maxBytes } = value;
        if (![maxCount, maxBytes].every(n => Number.isSafeInteger(n) && n >= 0)) {
          throw BAD_REQUEST('Backup limits must be non-negative whole numbers.');
        }
        const updated = { cron, maxCount, maxBytes };
        const tmp = config + '.tmp';
        await writeFile(tmp, JSON.stringify(updated), { mode: 0o600 });
        await rename(tmp, config);
        settings = updated;
        schedule();
        await pruneBackups(dir, settings);
      });
    },
    create() {
      return serialize(async () => {
        if (restoring) throw BAD_REQUEST('A restore is in progress.');
        const now = new Date(), name = archiveName(now, 'manual');
        const path = await writeBackup(db, dataDir, dir, now, name);
        if (!path) throw BAD_REQUEST('A backup with that name already exists.');
        if (settings.maxBytes && (await stat(path)).size > settings.maxBytes) {
          await rm(path);
          throw BAD_REQUEST('This backup exceeds the maximum total size. Increase the limit before backing up.');
        }
        await pruneBackups(dir, settings);
        return name;
      });
    },
    delete(name) {
      return serialize(async () => {
        if (restoring) throw BAD_REQUEST('A restore is in progress.');
        const handle = await openArchive(dir, name);
        await handle.close();
        await rm(join(dir, name));
      });
    },
    download: name => openArchive(dir, name),
    restore(name) {
      return serialize(async () => {
        if (restoring) throw BAD_REQUEST('A restore is already in progress.');
        const safety = await stageRestore(db, dataDir, dir, name);
        restoring = true;
        clearTimeout(timer);
        return safety;
      });
    },
  };
}
