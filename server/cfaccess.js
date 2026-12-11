// Sign-in through Cloudflare Access: behind Garage's tunnel, Access adds a signed token (Cf-Access-Jwt-Assertion) to
// every request, naming who it let in. Garage checks that token itself (signature against the team's published keys,
// issuer, audience, expiry) and never trusts the plain email header, so a request that reaches Garage some other way
// (the home network, a forged header) signs nobody in.
import { createPublicKey, verify } from 'node:crypto';

const b64json = s => JSON.parse(Buffer.from(s, 'base64url').toString('utf8'));

/** check(token, { authDomain, aud }) → the verified, lower-cased email, or '' for anything that doesn't check out. */
export function createAccessCheck({ doFetch = fetch, now = () => Date.now() } = {}) {
  const sets = new Map(); // authDomain → { keys: Map(kid → KeyObject), at }
  async function keyFor(authDomain, kid) {
    let s = sets.get(authDomain);
    // Cloudflare rotates its keys: fetch again after an hour, or sooner (at most once a minute) for a key not seen yet.
    if (!s || now() - s.at > 3600_000 || (!s.keys.has(kid) && now() - s.at > 60_000)) {
      const r = await doFetch(`https://${authDomain}/cdn-cgi/access/certs`, { signal: AbortSignal.timeout(10_000) });
      const j = await r.json();
      const keys = new Map();
      for (const k of Array.isArray(j?.keys) ? j.keys : []) { try { if (k.kid && k.kty === 'RSA') keys.set(k.kid, createPublicKey({ key: k, format: 'jwk' })); } catch { /* skip a key Node can't read */ } }
      s = { keys, at: now() }; sets.set(authDomain, s);
    }
    return s.keys.get(kid) || null;
  }
  return async function check(token, { authDomain, aud }) {
    try {
      if (!authDomain || !aud || typeof token !== 'string' || token.length > 8192) return '';
      const [h, p, sig] = token.split('.');
      if (!h || !p || !sig) return '';
      const head = b64json(h), body = b64json(p);
      if (head.alg !== 'RS256' || typeof head.kid !== 'string') return '';
      const key = await keyFor(authDomain, head.kid);
      if (!key || !verify('RSA-SHA256', Buffer.from(`${h}.${p}`), key, Buffer.from(sig, 'base64url'))) return '';
      const t = now() / 1000, auds = Array.isArray(body.aud) ? body.aud : [body.aud];
      if (body.iss !== `https://${authDomain}` || !auds.includes(aud) || !(body.exp > t) || (body.nbf && body.nbf > t + 60)) return '';
      return typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    } catch { return ''; } // unreachable keys, bad base64, bad JSON: no sign-in
  };
}
