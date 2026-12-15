import { appendFileSync, renameSync, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { isIP } from 'node:net';
import { join } from 'node:path';
import { tx } from '../web/src/lib/i18n.ts';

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
  const challenges = new Map();
  let lastError = 0;
  function warn(error) {
    if (Date.now() - lastError < 60_000) return;
    lastError = Date.now();
    console.warn('Garage Fail2Ban:', error.message);
  }

  return {
    async activity() {
      if (!dir) return [];
      const logs = await Promise.all(['activity.jsonl.1', 'activity.jsonl'].map(async name => {
        const file = join(dir, 'bans', name);
        try { return await readFile(file, 'utf8'); }
        catch (error) { if (error.code !== 'ENOENT') warn(error); return ''; }
      }));
      return logs.flatMap(log => log.split('\n')).slice(-2000).flatMap(line => {
        let event;
        try { event = JSON.parse(line); } catch { return []; }
        if (!event || !/^[a-f0-9]{32}$/.test(event.id) || !isIP(event.ip || '') ||
            !['ban', 'unban'].includes(event.action) || !Number.isFinite(Date.parse(event.at))) return [];
        const text = event.action === 'unban' ? tx('unblocked address')
          : event.reason === 'auth' ? tx('blocked address after failed sign-ins') : tx('blocked address');
        return [{ id: event.id, at: new Date(event.at).toISOString(), by: null, vid: null, source: 'Fail2Ban', text, ip: event.ip }];
      }).slice(-500).reverse();
    },
    async decision(ip, captchaEnabled) {
      const client = dir && address(ip);
      if (!client) return null;
      try {
        const [timestamp, source] = (await readFile(join(dir, 'bans', client), 'utf8')).trim().split(' ');
        const expires = Number(timestamp);
        if (!Number.isFinite(expires) || expires * 1000 <= Date.now()) return null;
        if (!captchaEnabled || source !== 'auth') return { status: 'blocked' };
        const existing = challenges.get(client);
        if (existing?.expires === expires) return existing;
        if (challenges.size >= 10_000) {
          for (const [key, challenge] of challenges) {
            if (challenge.expires * 1000 <= Date.now()) challenges.delete(key);
          }
          if (challenges.size >= 10_000) return { status: 'blocked' };
        }
        const challenge = { expires, status: 'pending', misses: 0, busy: false };
        challenges.set(client, challenge);
        return challenge;
      } catch (error) {
        if (error.code !== 'ENOENT') warn(error);
        else challenges.delete(client);
        return null;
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
