import { appendFileSync, renameSync, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { isIP } from 'node:net';
import { join } from 'node:path';

const MAX_LOG_BYTES = 4 * 1024 * 1024;

function address(ip) {
  ip = ip.split('%', 1)[0];
  const family = isIP(ip);
  if (family === 4 && !ip.startsWith('127.')) return ip;
  if (family === 6) {
    const canonical = new URL(`http://[${ip}]/`).hostname.slice(1, -1);
    if (canonical !== '::1') return canonical;
  }
  return '';
}

export function fail2ban(dir) {
  const log = dir && join(dir, 'log', 'auth.log');
  let lastError = 0;
  function warn(error) {
    if (Date.now() - lastError < 60_000) return;
    lastError = Date.now();
    console.warn('Garage Fail2Ban:', error.message);
  }

  return {
    async banned(ip) {
      const client = dir && address(ip);
      if (!client) return false;
      try {
        const expires = Number(await readFile(join(dir, 'bans', client), 'utf8'));
        return Number.isFinite(expires) && expires * 1000 > Date.now();
      } catch (error) {
        if (error.code !== 'ENOENT') warn(error);
        return false;
      }
    },
    failure(ip) {
      const client = log && address(ip);
      if (!client) return;
      try {
        if (statSync(log, { throwIfNoEntry: false })?.size >= MAX_LOG_BYTES) renameSync(log, log + '.1');
        appendFileSync(log, `${Math.floor(Date.now() / 1000)} garage_auth_failed ${client}\n`, { mode: 0o644 });
      } catch (error) {
        warn(error);
      }
    },
  };
}
