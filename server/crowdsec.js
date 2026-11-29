import { isIP } from 'node:net';

const normal = ip => ip?.startsWith('::ffff:') && isIP(ip.slice(7)) === 4 ? ip.slice(7) : ip;
export function crowdsec(env, request = fetch) {
  const enabled = !!env.CROWDSEC_LAPI_URL && !!env.CROWDSEC_BOUNCER_KEY;
  const proxies = new Set((env.CROWDSEC_TRUSTED_PROXIES || '').split(',').map(x => normal(x.trim())).filter(x => isIP(x)));
  const cache = new Map();
  function ipOf(req) {
    const peer = normal(req.socket.remoteAddress);
    if (!isIP(peer || '')) return '';
    if (!proxies.has(peer)) return peer;
    const chain = String(req.headers['x-forwarded-for'] || '').split(',').map(x => normal(x.trim()));
    if (!chain.length || chain.some(x => !isIP(x))) return peer;
    let ip = peer;
    while (chain.length && proxies.has(ip)) ip = chain.pop();
    return ip;
  }
  async function banned(ip) {
    if (!enabled || !ip) return false;
    const hit = cache.get(ip);
    if (hit && hit.until > Date.now()) return hit.ban;
    try {
      const u = new URL('/v1/decisions', env.CROWDSEC_LAPI_URL);
      u.searchParams.set('ip', ip);
      const r = await request(u, { headers: { 'X-Api-Key': env.CROWDSEC_BOUNCER_KEY }, redirect: 'error', signal: AbortSignal.timeout(1000) });
      if (!r.ok) throw Error('LAPI unavailable');
      const decisions = await r.json();
      const ban = Array.isArray(decisions) && decisions.some(d => d.type === 'ban');
      if (cache.size >= 10000) cache.delete(cache.keys().next().value);
      cache.set(ip, { ban, until: Date.now() + 1000 });
      return ban;
    } catch { return env.CROWDSEC_FAILURE_ACTION === 'ban'; }
  }
  function failed(ip) {
    if (env.CROWDSEC_LOG_AUTH === 'true' && isIP(ip)) console.log(JSON.stringify({ type: 'garage_auth_failed', source_ip: ip, timestamp: new Date().toISOString() }));
  }
  return { ipOf, banned, failed };
}
