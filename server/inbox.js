// Email-in: Garage reads a mailbox over IMAP. Mail from someone in the garage files its attachments to the task
// named in the subject ("#12"), or to the paperwork inbox when it names none.
import { ImapFlow } from 'imapflow';
import PostalMime from 'postal-mime';

// A whole message is read into memory to unpack it, so one this big is skipped rather than risk running out.
// Mail providers refuse far smaller messages (Gmail 25 MB, Fastmail 70 MB), so this is only a safety net.
export const MAX_MAIL = 100 * 1024 * 1024;
const PER_POLL = 20;

/** The task number a subject names ("Re: brake pads #12"), or null. */
export const taskNum = s => { const m = /(?:^|[^\w#&])#(\d{1,6})(?!\w)/.exec(String(s || '')); return m ? +m[1] : null; };

/**
 * Whether the mail server that received this message vouched for its sender.
 * Only the topmost Authentication-Results header counts: it's the one our provider added. A sender can put fake ones further down.
 * A DKIM or SPF pass is for the domain it names, which can be anyone's: it has to be the sender's own (from), so a pass that names none doesn't count.
 */
export function authOk(headers, from = '') {
  const h = (headers || []).find(x => x.key === 'authentication-results');
  if (!h) return false;
  const v = String(h.value).toLowerCase().replace(/"[^"]*"/g, '').replace(/\([^()]*\)/g, ''); // quoted text and comments can hold the sender's own words
  if (/\bdmarc=fail\b/.test(v)) return false;
  if (/\bdmarc=pass\b/.test(v)) return true;
  const own = from.toLowerCase().split('@').pop();
  const pass = (method, named) => v.split(';').some(s => {
    if (!new RegExp(`\\b${method}=pass\\b`).test(s)) return false;
    const d = s.match(named)?.[1].split('@').pop();
    return !!d && !!own && (d === own || d.endsWith('.' + own) || own.endsWith('.' + d));
  });
  return pass('dkim', /\bheader\.[di]=(\S+)/) || (pass('spf', /\bsmtp\.mailfrom=(\S+)/) && !/\bdkim=fail\b/.test(v));
}

/** The person who sent it ({ user }), or why it's skipped ({ why }). Viewers and removed people can't file paperwork. */
export function senderOf(mail, users) {
  const from = String(mail.from?.address || '').trim().toLowerCase();
  if (!from) return { why: 'no sender' };
  const u = users.find(x => !x.removed && x.role !== 'viewer' && ((x.email || '').toLowerCase() === from || Object.values(x.oauthLinks || {}).some(e => String(e).toLowerCase() === from)));
  if (!u) return { why: `${from} isn’t anyone in the garage` };
  if (!authOk(mail.headers, from)) return { why: `the mail server didn’t confirm it came from ${from}` };
  return { user: u };
}

/** The files to keep: each attachment under the size cap, or the email itself (as .eml) when it has none. */
export function filesOf(mail, raw) {
  const att = (mail.attachments || []).filter(a => a.filename || a.disposition === 'attachment');
  if (att.length) return { files: att.map(a => ({ name: a.filename || 'attachment', type: a.mimeType || 'application/octet-stream', data: Buffer.from(a.content) })) };
  const name = (String(mail.subject || 'email').replace(/[\\/\0:*?"<>|]/g, '_').trim().slice(0, 80) || 'email') + '.eml';
  return { files: [{ name, type: 'message/rfc822', data: Buffer.from(raw) }] };
}

export const parse = raw => PostalMime.parse(raw, { attachmentEncoding: 'arraybuffer' });

/**
 * Reads unread mail in the folder, hands each message to take(raw), then marks it read. Nothing is deleted.
 * cfg: { host, port, user, folder }; Client is for tests.
 */
export async function poll(cfg, pass, take, { Client = ImapFlow } = {}) {
  const c = new Client({ host: cfg.host, port: +cfg.port || 993, secure: +cfg.port !== 143, auth: { user: cfg.user, pass }, logger: false, socketTimeout: 60_000 });
  await c.connect();
  try {
    const lock = await c.getMailboxLock(cfg.folder || 'INBOX');
    try {
      const uids = ((await c.search({ seen: false }, { uid: true })) || []).slice(0, PER_POLL);
      for (const uid of uids) {
        // The size first, so a message over the limit is never downloaded.
        const sz = await c.fetchOne(uid, { size: true }, { uid: true });
        if (sz && sz.size > MAX_MAIL) console.warn(`Garage inbox: skipped an email over ${MAX_MAIL / 1024 / 1024} MB`);
        const m = sz && sz.size <= MAX_MAIL ? await c.fetchOne(uid, { source: true }, { uid: true }) : null;
        // A message that fails stays in the mailbox, read, so one bad email can't jam the rest.
        if (m?.source) await take(m.source).catch(e => console.warn('Garage inbox: couldn’t file a message:', e.message));
        await c.messageFlagsAdd(uid, ['\\Seen'], { uid: true });
      }
      return uids.length;
    } finally { lock.release(); }
  } finally { await c.logout().catch(() => {}); }
}
