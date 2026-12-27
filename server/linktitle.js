// Page titles for links in diagnosis notes. The server fetches the page because browsers can't read other sites.
// Only public addresses: the check runs on the address actually connected to, so a name that resolves somewhere
// private (or changes to it between lookups) is refused.
import { lookup as dnsLookup } from 'node:dns';
import { request as httpGet } from 'node:http';
import { request as httpsGet } from 'node:https';
import { BlockList, isIP } from 'node:net';
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib';

const blocked = new BlockList();
// Each is also blocked inside 64:ff9b::/96, where IPv6-only networks reach IPv4 addresses.
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 4], ['240.0.0.0', 4]]) { blocked.addSubnet(net, bits, 'ipv4'); blocked.addSubnet('64:ff9b::' + net, 96 + bits, 'ipv6'); }
for (const [net, bits] of [['::', 96], ['2002::', 16], ['64:ff9b:1::', 48], ['fc00::', 7], ['fe80::', 10], ['fec0::', 10], ['ff00::', 8]]) blocked.addSubnet(net, bits, 'ipv6');

export function privateAddress(ip) {
  const v4 = ip.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i)?.[1];
  if (v4 || isIP(ip) === 4) return blocked.check(v4 || ip, 'ipv4');
  return isIP(ip) === 6 ? blocked.check(ip, 'ipv6') : true;
}

/** A DNS lookup for http(s).request that refuses names resolving to a private address, so the check is on the address connected to. */
export const safeLookup = allowPrivate => (host, opts, cb) => dnsLookup(host, { ...opts, all: true }, (err, list) => {
  if (err) return cb(err);
  if (!allowPrivate && (!list.length || list.some(x => privateAddress(x.address)))) return cb(new Error('private address'));
  opts.all ? cb(null, list) : cb(null, list[0].address, list[0].family);
});

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const unescape = s => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] !== '#') return ENT[e.toLowerCase()] ?? m;
  const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
  return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : ' '; // past the last character it throws, and in a stream handler that stops the server
});

/** The page's og:title, else its <title>, tidied; '' if there isn't one. */
export function titleOf(html) {
  const og = html.match(/<meta[^>]+property=["']og:title["'][^>]*>/i)?.[0].match(/content=["']([^"']*)["']/i)?.[1]
    || html.match(/<meta[^>]+content=["']([^"']*)["'][^>]+property=["']og:title["']/i)?.[1];
  const t = og || html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '';
  return unescape(t).replace(/\s+/g, ' ').trim().slice(0, 200);
}

/** Fetches a title, following up to three redirects. Never throws: '' on anything unexpected. */
export async function fetchTitle(url, { allowPrivate = false, timeout = 5000, hops = 3 } = {}) {
  let u; try { u = new URL(url); } catch { return ''; }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password) return '';
  const literal = u.hostname.replace(/^\[|\]$/g, ''); // Node skips the lookup below for an address written as numbers
  if (isIP(literal) && !allowPrivate && privateAddress(literal)) return '';
  const lookup = safeLookup(allowPrivate);
  return new Promise(done => {
    const req = (u.protocol === 'https:' ? httpsGet : httpGet)(u, { method: 'GET', lookup, timeout, headers: { 'user-agent': 'Mozilla/5.0 (compatible; Garage link preview)', accept: 'text/html', 'accept-language': 'en', 'accept-encoding': 'gzip, deflate, br' } }, res => {
      const loc = res.headers.location;
      if (res.statusCode >= 300 && res.statusCode < 400 && loc && hops > 0) { res.resume(); return fetchTitle(URL.parse(loc, u)?.href, { allowPrivate, timeout, hops: hops - 1 }).then(done); }
      if (res.statusCode !== 200 || !/html/i.test(res.headers['content-type'] || '')) { res.resume(); return done(''); }
      // Some sites (Amazon) compress whatever the request asked for.
      const enc = String(res.headers['content-encoding'] || '').toLowerCase(), unzip = { gzip: createGunzip, 'x-gzip': createGunzip, deflate: createInflate, br: createBrotliDecompress }[enc];
      const body = unzip ? res.pipe(unzip()) : res;
      let html = ''; body.setEncoding('utf8');
      body.on('data', c => { html += c; if (html.length > 512 * 1024 || /<\/head>/i.test(html)) { res.destroy(); body.destroy(); done(titleOf(html)); } });
      body.on('end', () => done(titleOf(html)));
      body.on('error', () => done(titleOf(html)));
    });
    req.on('timeout', () => req.destroy());
    req.on('error', () => done(''));
    req.end();
  });
}
