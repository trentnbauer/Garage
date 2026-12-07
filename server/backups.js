import { execFile } from 'node:child_process';
import { chmod, link, mkdir, mkdtemp, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { promisify } from 'node:util';

const run = promisify(execFile);

function localDate(date) {
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export async function writeBackup(db, dataDir, backupDir, date = new Date()) {
  const destination = join(backupDir, `garage-${localDate(date)}.tar.gz`);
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

export function scheduleBackups(db, dataDir, backupDir) {
  function schedule() {
    const midnight = new Date();
    midnight.setHours(24, 0, 0, 0);
    setTimeout(async () => {
      try {
        const path = await writeBackup(db, dataDir, backupDir, midnight);
        if (path) console.log(`Garage backup saved to ${path}`);
      } catch (error) {
        console.error('Garage backup failed:', error.message);
      } finally {
        schedule();
      }
    }, midnight.getTime() - Date.now()).unref();
  }
  schedule();
}
