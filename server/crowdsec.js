import { appendFileSync, copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { isIP } from 'node:net';
import { INVALID_TURNSTILE, verifyTurnstile } from './turnstile.js';

const normal = ip => ip?.startsWith('::ffff:') && isIP(ip.slice(7)) === 4 ? ip.slice(7) : ip;
const LOOPBACK = /^127\.|^::1$/;
// CrowdSec reads the client's name and version from User-Agent and refuses a machine login without both ("node" alone gets 401).
const UA = 'garage/' + (/^v?(\d+\.\d+\.\d+)/.exec(process.env.GARAGE_VERSION || '')?.[1] || '0.0.0');
/** Exact proxy IPs from a comma or space separated list; anything that isn't an IP is dropped. */
export const proxyList = s => String(s || '').split(/[\s,]+/).map(x => normal(x.trim())).filter(x => isIP(x));

/** Puts the CrowdSec files that ship with Garage (log source, parser, scenario) where the CrowdSec container can read them. */
export function shareConfig(from, to) {
  if (!existsSync(from)) return;
  try { mkdirSync(to, { recursive: true }); for (const f of readdirSync(from).filter(x => /\.yaml$|^start\.sh$/.test(x))) copyFileSync(join(from, f), join(to, f)); }
  catch (e) { console.warn('Garage CrowdSec config:', e.message); }
}

/**
 * CrowdSec bouncer and auth-event logger. cfg() is read on every request, so Admin changes apply at once:
 * { enabled, lapiUrl, key, proxies, failure: 'pass' | 'ban' | 'captcha', logAuth, banAfter, rateLimit, banScanners, machineId, machinePass,
 *   turnstileSite, turnstileSecret }.
 * The bouncer key can only read decisions; adding and removing them needs a machine login (cscli machines add).
 */
export function crowdsec(cfg, request = fetch) {
  const cache = new Map();
  let proxies = { src: null, set: new Set() };
  const trusted = () => { const c = cfg(); if (proxies.src !== c.proxies) proxies = { src: c.proxies, set: new Set(proxyList(c.proxies)) }; return proxies.set; };
  function ipOf(req) {
    const peer = normal(req.socket.remoteAddress), set = trusted();
    if (!isIP(peer || '')) return '';
    // Garage's own tunnel: cloudflared connects from this machine, and Cloudflare sets CF-Connecting-IP to the visitor.
    if (cfg().tunnel && LOOPBACK.test(peer)) {
      const visitor = normal(String(req.headers['cf-connecting-ip'] || '').trim());
      if (isIP(visitor)) return visitor;
    }
    if (!set.has(peer)) return peer;
    const chain = String(req.headers['x-forwarded-for'] || '').split(',').map(x => normal(x.trim()));
    if (!chain.length || chain.some(x => !isIP(x))) return peer;
    let ip = peer;
    while (chain.length && set.has(ip)) ip = chain.pop();
    return ip;
  }
  /** Where Cloudflare says the visitor is ("Brisbane, Queensland, Australia"), read only from Garage's own tunnel or a trusted proxy,
   *  since anyone else can send these headers. City and region need Cloudflare's "Add visitor location headers" managed transform. */
  function placeOf(req) {
    const peer = normal(req.socket.remoteAddress);
    if (!((cfg().tunnel && LOOPBACK.test(peer || '')) || trusted().has(peer))) return '';
    const h = k => String(req.headers[k] || '').replace(/[^\p{L}\p{N} .,'()-]/gu, '').trim().slice(0, 60);
    const cc = h('cf-ipcountry').toUpperCase();
    let country = '';
    if (/^[A-Z]{2}$/.test(cc) && cc !== 'XX' && cc !== 'T1') try { country = new Intl.DisplayNames(['en'], { type: 'region' }).of(cc) || cc; } catch { country = cc; }
    return [...new Set([h('cf-ipcity'), h('cf-region'), country].filter(Boolean))].join(', ');
  }
  const ask = async (c, ip) => {
    const u = new URL('/v1/decisions', c.lapiUrl);
    u.searchParams.set('ip', ip);
    const r = await request(u, { headers: { 'X-Api-Key': c.key, 'User-Agent': UA }, redirect: 'error', signal: AbortSignal.timeout(1000) });
    if (r.status === 403 || r.status === 401) throw Error('CrowdSec refused the bouncer key. Check it with cscli bouncers list.');
    if (!r.ok) throw Error(`CrowdSec answered ${r.status}.`);
    const j = await r.json(), d = Array.isArray(j) ? j : [];
    return d.some(x => x.type === 'ban') ? 'ban' : d.some(x => x.type === 'captcha') ? 'captcha' : false;
  };
  /** A CrowdSec decision, an outage challenge, or false. */
  async function banned(ip, onDecision) {
    const c = cfg();
    if (!c.enabled || !c.lapiUrl || !c.key || !ip) return false;
    const hit = cache.get(ip);
    if (hit && hit.until > Date.now()) return hit.ban;
    let ban;
    try {
      ban = await ask(c, ip);
    } catch {
      if (c.failure === 'captcha') return turnstile() ? 'outage' : 'ban';
      return c.failure === 'ban' && 'ban';
    }
    if (cache.size >= 10000) cache.delete(cache.keys().next().value);
    cache.set(ip, { ban, until: Date.now() + 1000 });
    if (ban && hit?.ban !== ban) onDecision?.(ban);
    return ban;
  }
  /** For Admin → Test connection: '' if the LAPI answers with this key, else the reason. */
  async function check() {
    const c = cfg();
    if (!c.lapiUrl || !c.key) return 'Add the LAPI URL and bouncer key first.';
    try { await ask(c, '127.0.0.1'); return ''; } catch (e) { return e.name === 'TimeoutError' ? 'CrowdSec didn’t answer within a second.' : e.message.startsWith('CrowdSec') ? e.message : `Couldn’t reach CrowdSec: ${e.cause?.code || e.message}`; }
  }
  // The same JSON line goes to stdout and, when a log file is set, to that file for CrowdSec to read from a shared volume.
  let lastLogError = 0;
  const toFile = (file, line) => {
    try {
      if (statSync(file, { throwIfNoEntry: false })?.size >= 4 * 1024 * 1024) renameSync(file, file + '.1');
      appendFileSync(file, line + '\n', { mode: 0o644 });
    } catch (e) { if (Date.now() - lastLogError > 60_000) { lastLogError = Date.now(); console.warn('Garage CrowdSec log:', e.message); } }
  };
  function event(ip, type) {
    const c = cfg();
    if (!c.logAuth || !isIP(ip)) return;
    const line = JSON.stringify({ type, source_ip: ip, timestamp: new Date().toISOString() });
    console.log(line);
    if (c.logFile) toFile(c.logFile, line);
  }
  // Make the file at start, so there is something for CrowdSec to watch before the first event.
  /** For Admin → Log feed: the engine answering the bouncer, and the newest ban its scenario raised from Garage's log (needs the machine login). */
  async function lastAlert(scenario) {
    const r = await call('/v1/alerts?' + new URLSearchParams({ scenario, limit: '1', include_capi: 'false' }), { headers: { Authorization: 'Bearer ' + await token() } });
    if (!r.ok) throw fail(r, 'machine login');
    const a = ((await r.json()) || [])[0];
    return a ? { at: a.created_at, ip: a.source?.value || '' } : null;
  }
  const first = cfg().logFile;
  if (first) try { mkdirSync(dirname(first), { recursive: true }); appendFileSync(first, '', { mode: 0o644 }); } catch (e) { console.warn('Garage CrowdSec log:', e.message); }
  const call = async (path, o) => {
    try { return await request(new URL(path, cfg().lapiUrl), { redirect: 'error', signal: AbortSignal.timeout(5000), ...o, headers: { 'User-Agent': UA, ...o?.headers } }); }
    catch (e) { throw Error(e.name === 'TimeoutError' ? 'CrowdSec didn’t answer in time.' : `Couldn’t reach CrowdSec: ${e.cause?.code || e.message}`); }
  };
  const fail = (r, who) => Error(r.status === 401 || r.status === 403 ? `CrowdSec refused the ${who}.` : `CrowdSec answered ${r.status}.`);
  let jwt = { src: '', token: '', until: 0 };
  async function token() {
    const c = cfg(), src = [c.lapiUrl, c.machineId, c.machinePass].join('\n');
    if (!c.lapiUrl || !c.machineId || !c.machinePass) throw Error('Add the machine ID and password to change the blocklist.');
    if (jwt.src === src && jwt.until > Date.now()) return jwt.token;
    const r = await call('/v1/watchers/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ machine_id: c.machineId, password: c.machinePass, scenarios: [] }) });
    if (!r.ok) throw fail(r, 'machine login. Check it with cscli machines list');
    const d = await r.json();
    jwt = { src, token: d.token, until: (Date.parse(d.expire) || Date.now() + 600_000) - 60_000 };
    return d.token;
  }
  /** Active local decisions. Community and imported lists (origin CAPI / lists) can hold tens of thousands, so they're left out. */
  async function list() {
    const c = cfg();
    if (!c.lapiUrl || !c.key) throw Error('Add the LAPI URL and bouncer key first.');
    // shortcut: pulls every decision and filters here; use the stream endpoint's origins filter if this gets slow.
    const r = await call('/v1/decisions', { headers: { 'X-Api-Key': c.key } });
    if (!r.ok) throw fail(r, 'bouncer key');
    return ((await r.json()) || []).filter(x => !['CAPI', 'lists'].includes(x.origin))
      .map(x => ({ id: x.id, value: x.value, scope: x.scope, type: x.type, origin: x.origin, reason: x.scenario, duration: x.duration }));
  }
  /** Bans one IP for a Go duration like "24h", the way cscli decisions add does. */
  async function add(ip, duration, reason) {
    const t = await token(), now = new Date().toISOString(), scenario = reason || 'Blocked in Garage';
    const r = await call('/v1/alerts', { method: 'POST', headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: JSON.stringify([{
      scenario, scenario_hash: '', scenario_version: '', message: `${ip} blocked from Garage`, events_count: 1, events: [], start_at: now, stop_at: now,
      capacity: 0, leakspeed: '0', simulated: false, source: { scope: 'Ip', value: ip, ip },
      decisions: [{ duration, origin: 'cscli', scenario, scope: 'Ip', type: 'ban', value: ip }],
    }]) });
    if (!r.ok) throw fail(r, 'machine login');
    cache.delete(ip);
  }
  // Never a trusted proxy or this machine: through those everyone shares one address, so all would be locked out.
  const exempt = ip => !isIP(ip || '') || trusted().has(ip) || LOOPBACK.test(ip);
  // What Garage bans by itself (through the machine login): [strikes, longest gap between them, duration, reason].
  const RULES = {
    auth: (c, n) => [c.banAfter, 900_000, '24h', `${n} failed sign-ins`],
    scan: (c, n) => [c.banScanners ? 3 : 0, 3600_000, '24h', `${n} probes for files Garage doesn’t have (.env, .git, wp-admin…)`],
    flood: c => [c.rateLimit ? 1 : 0, 0, '4h', `over ${c.rateLimit * 3} requests in a minute`],
  };
  const strikes = new Map(); // "kind ip" → { n, at }
  /** Counts one strike; at the rule's limit bans the IP and returns { duration, reason }, else null. */
  async function strike(ip, kind = 'auth') {
    const c = cfg();
    if (!c.enabled || !c.lapiUrl || !c.machineId || !c.machinePass || exempt(ip)) return null;
    const k = kind + ' ' + ip, s = strikes.get(k), n = s && Date.now() - s.at < RULES[kind](c, 0)[1] ? s.n + 1 : 1;
    const [after, , duration, reason] = RULES[kind](c, n);
    if (!(after > 0)) return null;
    if (!s && strikes.size >= 10000) strikes.delete(strikes.keys().next().value);
    strikes.set(k, { n, at: Date.now() });
    if (n < after) return null;
    strikes.delete(k);
    // With Turnstile set up, the first strike-out in a day is a captcha; a second one is the ban.
    if (turnstile() && !(Date.now() - (passed.get(ip) || 0) < DAY)) { keep(challenges, ip, { duration, reason, n: 0, at: Date.now() }); return { challenge: true, duration, reason }; }
    await add(ip, duration, 'Garage: ' + reason);
    return { duration, reason };
  }
  // Turnstile: a captcha before a ban. ip → { duration, reason, n (tries without solving it), at }; ip → when it passed.
  const DAY = 86_400_000, challenges = new Map(), passed = new Map(), outagePassed = new Map();
  const keep = (m, k, v) => { if (!m.has(k) && m.size >= 10000) m.delete(m.keys().next().value); m.set(k, v); };
  const turnstile = () => { const c = cfg(); return c.turnstileSite && c.turnstileSecret ? c.turnstileSite : ''; };
  /** The Turnstile site key when this IP has to pass a captcha first, else ''. decision: what banned() said. */
  function challenged(ip, decision) {
    if (decision === 'outage') return Date.now() - (outagePassed.get(ip) || 0) < DAY ? '' : turnstile();
    if (!turnstile() || exempt(ip)) return '';
    const x = challenges.get(ip);
    if (x && Date.now() - x.at > DAY) challenges.delete(ip);
    if (decision === 'captcha' && !challenges.has(ip) && !(Date.now() - (passed.get(ip) || 0) < DAY)) keep(challenges, ip, { duration: '4h', reason: 'a CrowdSec captcha decision', n: 0, at: Date.now() });
    return challenges.has(ip) ? turnstile() : '';
  }
  /** A request held for the captcha (weight 1) or a wrong answer (10): past 60, a bot, banned for the first reason. */
  async function stuck(ip, weight = 1) {
    const x = challenges.get(ip);
    if (!x || (x.n += weight) < 60) return null;
    challenges.delete(ip);
    const reason = x.reason + ', then no captcha';
    await add(ip, x.duration, 'Garage: ' + reason);
    return { duration: x.duration, reason };
  }
  /** Checks a Turnstile token with Cloudflare. '' when it passed (strikes cleared), else what to show. */
  async function solve(ip, token, decision) {
    const c = cfg();
    const outage = decision === 'outage';
    if (!outage && !challenges.has(ip)) return '';
    if (outage && !challenged(ip, decision)) return '';
    const error = await verifyTurnstile(request, c.turnstileSecret, ip, token);
    if (error) {
      if (!outage && error === INVALID_TURNSTILE) await stuck(ip, 10).catch(() => {});
      return error;
    }
    if (outage) {
      keep(outagePassed, ip, Date.now());
      hits.delete(ip);
      return '';
    }
    challenges.delete(ip); keep(passed, ip, Date.now());
    for (const k of strikes.keys()) if (k.endsWith(' ' + ip)) strikes.delete(k);
    hits.delete(ip);
    return '';
  }
  // Requests per IP per minute, CrowdSec or not: over rateLimit they get 429; over 3× it is a flood (2), once a minute.
  const hits = new Map();
  function limited(ip) {
    const c = cfg();
    if (!(c.rateLimit > 0) || exempt(ip)) return 0;
    let h = hits.get(ip);
    if (!h || Date.now() - h.at >= 60_000) { if (!h && hits.size >= 10000) hits.delete(hits.keys().next().value); h = { n: 0, at: Date.now() }; hits.set(ip, h); }
    h.n++;
    return h.n === c.rateLimit * 3 + 1 ? 2 : h.n > c.rateLimit ? 1 : 0;
  }
  async function remove(id) {
    const r = await call(`/v1/decisions/${encodeURIComponent(id)}`, { method: 'DELETE', headers: { Authorization: 'Bearer ' + (await token()) } });
    if (!r.ok) throw fail(r, 'machine login');
    cache.clear();
  }
  return { ipOf, placeOf, banned, event, strike, limited, challenged, stuck, solve, check, list, add, remove, lastAlert };
}
