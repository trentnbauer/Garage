// A small SMTP client: plain, STARTTLS or implicit TLS, AUTH PLAIN, one message per connection.
import net from 'node:net';
import tls from 'node:tls';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { tx } from '../web/src/lib/i18n.ts';

const clean = s => String(s || '').replace(/[\r\n]+/g, ' ').trim(); // no header injection
const addr = s => { const a = clean(s); if (!/^[^\s@<>]+@[^\s@<>]+$/.test(a)) throw new Error(tx('“{address}” isn’t an email address.', { address: a })); return a; };
const b64 = s => Buffer.from(s, 'utf8').toString('base64');
// The icon emails show as cid:garage-icon: the built app's copy, or the source one in development. null if neither.
let icon;
const iconPng = () => (icon !== undefined ? icon : (icon = ['dist', 'public'].map(d => { try { return readFileSync(new URL(`../web/${d}/garage-icon-180.png`, import.meta.url)); } catch { return null; } }).find(Boolean) || null));
const word = s => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(s)}?=`); // non-ASCII names and subjects

/**
 * cfg: { host, port, security: 'starttls'|'ssl'|'none', user, pass }
 * msg: { fromName, from, to: string[], replyTo?, subject, text, html? } (html: sent as the alternative to text)
 */
export function sendMail(cfg, msg, { timeout = 20000, rejectUnauthorized = true } = {}) {
  const host = clean(cfg.host), port = +cfg.port || (cfg.security === 'ssl' ? 465 : 587);
  if (!host) return Promise.reject(new Error(tx('Set the SMTP host first.')));
  let from, to;
  try { from = addr(msg.from); to = msg.to.map(addr); } catch (e) { return Promise.reject(e); }
  if (!to.length) return Promise.reject(new Error(tx('Add someone to send to.')));

  return new Promise((resolve, reject) => {
    let sock = cfg.security === 'ssl' ? tls.connect({ host, port, servername: host, rejectUnauthorized }) : net.connect({ host, port });
    let buf = '', waiter = null, done = false;
    const replies = [];
    const fail = e => { if (done) return; done = true; sock.destroy(); reject(e instanceof Error ? e : new Error(String(e))); };
    const timer = setTimeout(() => fail(new Error(tx('The mail server at {host}:{port} didn’t answer in time.', { host, port }))), timeout);
    // A reply is zero or more "NNN-text" lines then one "NNN text" line.
    const onData = d => {
      buf += d.toString('utf8');
      let m;
      while ((m = buf.match(/^(?:\d{3}-[^\r\n]*\r\n)*\d{3}(?: [^\r\n]*)?\r\n/))) { replies.push(m[0]); buf = buf.slice(m[0].length); }
      if (waiter && replies.length) { const w = waiter; waiter = null; w(replies.shift()); }
    };
    const listen = s => { s.on('data', onData); s.on('error', e => fail(new Error(tx('Couldn’t talk to {host}:{port} ({details}).', { host, port, details: e.code || e.message })))); };
    listen(sock);
    const read = () => new Promise(r => (replies.length ? r(replies.shift()) : (waiter = r)));
    const cmd = async (line, ok) => {
      if (line != null) sock.write(line + '\r\n');
      const reply = await read(), code = +reply.slice(0, 3);
      if (!ok.includes(code)) throw new Error(tx('The mail server said: {details}', { details: reply.trim().split('\r\n').pop() }));
      return reply;
    };
    (async () => {
      await cmd(null, [220]);
      let ehlo = await cmd('EHLO garage.local', [250]);
      if (cfg.security === 'starttls') {
        if (!/STARTTLS/i.test(ehlo)) throw new Error(tx('{host} doesn’t offer STARTTLS. Try SSL / TLS or another port.', { host }));
        await cmd('STARTTLS', [220]);
        sock.removeAllListeners('data'); sock.removeAllListeners('error');
        buf = ''; replies.length = 0; // anything sent before encryption started isn't from the server we're about to verify
        sock = tls.connect({ socket: sock, servername: host, rejectUnauthorized });
        listen(sock);
        await new Promise((ok, no) => { sock.once('secureConnect', ok); sock.once('error', no); });
        ehlo = await cmd('EHLO garage.local', [250]);
      }
      if (cfg.user) await cmd('AUTH PLAIN ' + b64(`\0${cfg.user}\0${cfg.pass || ''}`), [235]);
      await cmd(`MAIL FROM:<${from}>`, [250]);
      for (const r of to) await cmd(`RCPT TO:<${r}>`, [250, 251]);
      await cmd('DATA', [354]);
      // Plain text, and its HTML twin if given; the HTML is base64 so no line is too long and none starts with a dot.
      const text = String(msg.text || '').replace(/\r?\n/g, '\r\n').replace(/^\./gm, '..'); // dot-stuffing
      const bnd = 'garage-' + randomBytes(8).toString('hex'), plain = ['Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: 8bit'];
      const lines = s => s.replace(/.{76}/g, '$&\r\n');
      let html = ['Content-Type: text/html; charset=utf-8', 'Content-Transfer-Encoding: base64', '', lines(b64(String(msg.html || '')))];
      const png = /cid:garage-icon/.test(msg.html || '') && iconPng();
      if (png) { // the HTML and its icon travel together as multipart/related
        const rel = bnd + '-r';
        html = [`Content-Type: multipart/related; boundary="${rel}"`, '', `--${rel}`, ...html, `--${rel}`, 'Content-Type: image/png', 'Content-Transfer-Encoding: base64',
          'Content-ID: <garage-icon>', 'Content-Disposition: inline; filename="garage.png"', '', lines(png.toString('base64')), `--${rel}--`];
      }
      const body = !msg.html ? text : [`--${bnd}`, ...plain, '', text, `--${bnd}`, ...html, `--${bnd}--`].join('\r\n');
      const head = [`From: ${word(clean(msg.fromName || 'Garage'))} <${from}>`, `To: ${to.join(', ')}`, ...(msg.replyTo ? [`Reply-To: ${addr(msg.replyTo)}`] : []),
        `Subject: ${word(clean(msg.subject))}`, `Date: ${new Date().toUTCString()}`, `Message-ID: <${randomBytes(12).toString('hex')}@garage.local>`,
        'MIME-Version: 1.0', ...(msg.html ? [`Content-Type: multipart/alternative; boundary="${bnd}"`] : plain)];
      await cmd(head.join('\r\n') + '\r\n\r\n' + body + '\r\n.', [250]);
      sock.write('QUIT\r\n'); done = true; clearTimeout(timer); sock.end(); resolve();
    })().catch(e => { clearTimeout(timer); fail(e); });
  });
}
