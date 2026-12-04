import { isIP } from 'node:net';

const normal = ip => ip?.startsWith('::ffff:') && isIP(ip.slice(7)) === 4 ? ip.slice(7) : ip;
/** Exact proxy IPs from a comma or space separated list; anything that isn't an IP is dropped. */
export const proxyList = s => String(s || '').split(/[\s,]+/).map(x => normal(x.trim())).filter(x => isIP(x));

/**
 * CrowdSec bouncer and auth-event logger. cfg() is read on every request, so Admin changes apply at once:
 * { enabled, lapiUrl, key, proxies, failure: 'pass' | 'ban', logAuth, banAfter, machineId, machinePass }.
 * The bouncer key can only read decisions; adding and removing them needs a machine login (cscli machines add).
 */
export function crowdsec(cfg, request = fetch) {
  const cache = new Map();
  let proxies = { src: null, set: new Set() };
  const trusted = () => { const c = cfg(); if (proxies.src !== c.proxies) proxies = { src: c.proxies, set: new Set(proxyList(c.proxies)) }; return proxies.set; };
  function ipOf(req) {
    const peer = normal(req.socket.remoteAddress), set = trusted();
    if (!isIP(peer || '')) return '';
    if (!set.has(peer)) return peer;
    const chain = String(req.headers['x-forwarded-for'] || '').split(',').map(x => normal(x.trim()));
    if (!chain.length || chain.some(x => !isIP(x))) return peer;
    let ip = peer;
    while (chain.length && set.has(ip)) ip = chain.pop();
    return ip;
  }
  const ask = async (c, ip) => {
    const u = new URL('/v1/decisions', c.lapiUrl);
    u.searchParams.set('ip', ip);
    const r = await request(u, { headers: { 'X-Api-Key': c.key }, redirect: 'error', signal: AbortSignal.timeout(1000) });
    if (r.status === 403 || r.status === 401) throw Error('CrowdSec refused the bouncer key. Check it with cscli bouncers list.');
    if (!r.ok) throw Error(`CrowdSec answered ${r.status}.`);
    const d = await r.json();
    return Array.isArray(d) && d.some(x => x.type === 'ban');
  };
  async function banned(ip) {
    const c = cfg();
    if (!c.enabled || !c.lapiUrl || !c.key || !ip) return false;
    const hit = cache.get(ip);
    if (hit && hit.until > Date.now()) return hit.ban;
    try {
      const ban = await ask(c, ip);
      if (cache.size >= 10000) cache.delete(cache.keys().next().value);
      cache.set(ip, { ban, until: Date.now() + 1000 });
      return ban;
    } catch { return c.failure === 'ban'; }
  }
  /** For Admin → Test connection: '' if the LAPI answers with this key, else the reason. */
  async function check() {
    const c = cfg();
    if (!c.lapiUrl || !c.key) return 'Add the LAPI URL and bouncer key first.';
    try { await ask(c, '127.0.0.1'); return ''; } catch (e) { return e.name === 'TimeoutError' ? 'CrowdSec didn’t answer within a second.' : e.message.startsWith('CrowdSec') ? e.message : `Couldn’t reach CrowdSec: ${e.cause?.code || e.message}`; }
  }
  function event(ip, type) {
    if (cfg().logAuth && isIP(ip)) console.log(JSON.stringify({ type, source_ip: ip, timestamp: new Date().toISOString() }));
  }
  const call = async (path, o) => {
    try { return await request(new URL(path, cfg().lapiUrl), { redirect: 'error', signal: AbortSignal.timeout(5000), ...o }); }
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
  // Failed sign-ins per IP; banAfter of them, with no 15-minute gap, and Garage bans the IP for a day itself.
  // Never a trusted proxy or this machine: through those, everyone would be locked out.
  const strikes = new Map();
  async function strike(ip) {
    const c = cfg();
    if (!c.enabled || !(c.banAfter > 0) || !c.lapiUrl || !c.machineId || !c.machinePass || !isIP(ip) || trusted().has(ip) || /^127\.|^::1$/.test(ip)) return 0;
    const s = strikes.get(ip), n = s && Date.now() - s.at < 900_000 ? s.n + 1 : 1;
    if (!s && strikes.size >= 10000) strikes.delete(strikes.keys().next().value);
    strikes.set(ip, { n, at: Date.now() });
    if (n < c.banAfter) return 0;
    strikes.delete(ip);
    await add(ip, '24h', `Garage: ${n} failed sign-ins`);
    return n;
  }
  async function remove(id) {
    const r = await call(`/v1/decisions/${encodeURIComponent(id)}`, { method: 'DELETE', headers: { Authorization: 'Bearer ' + (await token()) } });
    if (!r.ok) throw fail(r, 'machine login');
    cache.clear();
  }
  return { ipOf, banned, event, strike, check, list, add, remove };
}
