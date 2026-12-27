// Workshop manuals from a link: any download link to a PDF, or a public share link from Google Drive, Dropbox, OneDrive or Nextcloud.
// The PDF is passed straight back to the browser, which reads and uploads it like a file picked from the computer.
import { request as httpGet } from 'node:http';
import { request as httpsGet } from 'node:https';
import { isIP } from 'node:net';
import { privateAddress, safeLookup } from './linktitle.js';
import { tx } from '../web/src/lib/i18n.ts';

/** A share page's address turned into the address of the file itself. */
export function directLink(raw) {
  let u; try { u = new URL(String(raw).trim()); } catch { return null; }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password) return null;
  const h = u.hostname.toLowerCase(), on = d => h === d || h.endsWith('.' + d); // the domain or one under it, not evildropbox.com
  if (h === 'drive.google.com' || h === 'docs.google.com') {
    const id = u.pathname.match(/\/d\/([\w-]{10,})/)?.[1] || u.searchParams.get('id');
    return id ? `https://drive.usercontent.google.com/download?id=${encodeURIComponent(id)}&export=download&confirm=t` : u.href;
  }
  if (on('dropbox.com')) { u.searchParams.delete('dl'); u.searchParams.set('dl', '1'); return u.href; }
  if (h === '1drv.ms' || on('onedrive.live.com')) return `https://api.onedrive.com/v1.0/shares/u!${Buffer.from(u.href).toString('base64url')}/root/content`;
  if (on('sharepoint.com')) { u.searchParams.set('download', '1'); return u.href; }
  if (/\/s\/[A-Za-z0-9]{6,}\/?$/.test(u.pathname)) { u.pathname = u.pathname.replace(/\/?$/, '/download'); return u.href; } // a Nextcloud or ownCloud public share
  return u.href;
}

/** Opens an address and follows up to `hops` redirects, each one checked; resolves to the response, or rejects with a message for the user. */
export function openUrl(url, { allowPrivate = false, hops = 5, timeout = 30000, headers = {} } = {}) {
  let u; try { u = new URL(url); } catch { return Promise.reject(new Error(tx('That isn’t a web address.'))); }
  if (!/^https?:$/.test(u.protocol)) return Promise.reject(new Error(tx('Use an http or https address.')));
  const literal = u.hostname.replace(/^\[|\]$/g, '');
  if (isIP(literal) && !allowPrivate && privateAddress(literal)) return Promise.reject(new Error(tx('Garage only fetches share links from public addresses.')));
  return new Promise((ok, fail) => {
    const req = (u.protocol === 'https:' ? httpsGet : httpGet)(u, { lookup: safeLookup(allowPrivate), timeout, headers: { 'user-agent': 'Garage', ...headers } }, res => {
      const loc = res.headers.location;
      if (res.statusCode >= 300 && res.statusCode < 400 && loc) {
        res.resume();
        if (hops <= 0) return fail(new Error(tx('That address redirects somewhere else.')));
        const next = URL.parse(loc, u); // null, not a throw: nothing here would catch it, and the server would stop
        if (!next) return fail(new Error(tx('That address redirects somewhere else.')));
        const same = next.origin === u.origin; // headers only go to the address they were given for
        return openUrl(next.href, { allowPrivate, hops: hops - 1, timeout, headers: same ? headers : {} }).then(ok, fail);
      }
      ok(res);
    });
    req.on('timeout', () => req.destroy(new Error(tx('The server took too long to answer.'))));
    req.on('error', e => fail(new Error(/private address/.test(e.message) ? 'Garage only fetches share links from public addresses.' : e.message || 'Couldn’t reach that address.')));
    req.end();
  });
}

/** Sends a PDF response on to the browser, checking it starts like a PDF and stays under `max` bytes. Resolves to an error message, or '' once sent. */
export function passPdf(src, res, name, max) {
  if (src.statusCode === 401 || src.statusCode === 403) { src.resume(); return Promise.resolve('That file isn’t shared. Share it so anyone with the link can view it.'); }
  if (src.statusCode === 404) { src.resume(); return Promise.resolve('Nothing is at that link. Check it, and that the file is still shared.'); }
  if (src.statusCode !== 200) { src.resume(); return Promise.resolve(`The server answered ${src.statusCode}.`); }
  return new Promise(done => {
    let head = Buffer.alloc(0), size = 0, started = false;
    src.on('data', c => {
      size += c.length;
      if (size > max) { src.destroy(); if (started) res.destroy(); return done(started ? '' : `That file is over ${Math.round(max / 1048576)} MB.`); }
      if (started) { if (!res.write(c)) { src.pause(); res.once('drain', () => src.resume()); } return; } // wait for a slow browser rather than hold the file in memory
      head = Buffer.concat([head, c]);
      if (head.length < 5) return;
      if (head.subarray(0, 5).toString('latin1') !== '%PDF-') { src.destroy(); return done('That link didn’t give a PDF. Check it points at the file and is shared so anyone with the link can view it.'); }
      started = true;
      res.writeHead(200, { 'content-type': 'application/pdf', 'cache-control': 'no-store', 'x-file-name': encodeURIComponent(name) });
      res.write(head);
    });
    src.on('end', () => { if (started) { res.end(); done(''); } else done('That link didn’t give a PDF.'); });
    src.on('error', () => { if (started) res.destroy(); done('The download stopped part way. Try again.'); });
  });
}

/** The file name a response gives (Content-Disposition), else the last part of its address. */
export function fileName(res, url) {
  const cd = String(res.headers['content-disposition'] || '');
  let n = cd.match(/filename\*=UTF-8''([^;]+)/i)?.[1] || cd.match(/filename="?([^";]+)"?/i)?.[1] || '';
  try { n = decodeURIComponent(n); } catch { /* keep it as sent */ }
  if (!n) { try { n = decodeURIComponent(new URL(url).pathname.split('/').filter(Boolean).pop() || ''); } catch { n = ''; } }
  n = n.replace(/[\\/\0]/g, '_').slice(0, 200) || 'manual.pdf';
  return /\.pdf$/i.test(n) ? n : n + '.pdf';
}
