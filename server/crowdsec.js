import { isIP } from 'node:net';

const normal = ip => ip?.startsWith('::ffff:') && isIP(ip.slice(7)) === 4 ? ip.slice(7) : ip;
/** Exact proxy IPs from a comma or space separated list; anything that isn't an IP is dropped. */
export const proxyList = s => String(s || '').split(/[\s,]+/).map(x => normal(x.trim())).filter(x => isIP(x));

/**
 * CrowdSec bouncer and auth-event logger. cfg() is read on every request, so Admin changes apply at once:
 * { enabled, lapiUrl, key, proxies, failure: 'pass' | 'ban', logAuth }.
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
  return { ipOf, banned, event, check };
}
