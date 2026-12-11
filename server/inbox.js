// Email-in: Garage reads a mailbox over IMAP. Mail from someone in the garage files its attachments to the task
// named in the subject ("#12"), or to the paperwork inbox when it names none.
import { ImapFlow } from 'imapflow';
import PostalMime from 'postal-mime';

export const MAX_MAIL = 25 * 1024 * 1024; // a whole message; bigger ones are skipped
export const MAX_PART = 15 * 1024 * 1024; // one attachment
const PER_POLL = 20;

/** The task number a subject names ("Re: brake pads #12"), or null. */
export const taskNum = s => { const m = /(?:^|[^\w#&])#(\d{1,6})(?!\w)/.exec(String(s || '')); return m ? +m[1] : null; };

/**
 * Whether the mail server that received this message vouched for its sender.
 * Only the topmost Authentication-Results header counts: it's the one our provider added. A sender can put fake ones further down.
 */
export function authOk(headers) {
  const h = (headers || []).find(x => x.key === 'authentication-results');
  if (!h) return false;
  const v = String(h.value).toLowerCase();
  if (/\bdmarc=fail\b/.test(v)) return false;
  return /\b(dkim|dmarc)=pass\b/.test(v) || (/\bspf=pass\b/.test(v) && !/\bdkim=fail\b/.test(v));
}

/** The person who sent it ({ user }), or why it's skipped ({ why }). Viewers and removed people can't file paperwork. */
export function senderOf(mail, users) {
  const from = String(mail.from?.address || '').trim().toLowerCase();
  if (!from) return { why: 'no sender' };
  const u = users.find(x => !x.removed && x.role !== 'viewer' && ((x.email || '').toLowerCase() === from || Object.values(x.oauthLinks || {}).some(e => String(e).toLowerCase() === from)));
  if (!u) return { why: `${from} isn’t anyone in the garage` };
  if (!authOk(mail.headers)) return { why: `the mail server didn’t confirm it came from ${from}` };
  return { user: u };
}

/** The files to keep: each attachment under the size cap, or the email itself (as .eml) when it has none. */
export function filesOf(mail, raw) {
  const att = (mail.attachments || []).filter(a => a.filename || a.disposition === 'attachment');
  const keep = att.filter(a => a.content.byteLength <= MAX_PART).map(a => ({ name: a.filename || 'attachment', type: a.mimeType || 'application/octet-stream', data: Buffer.from(a.content) }));
  if (keep.length || att.length) return { files: keep, dropped: att.length - keep.length };
  const name = (String(mail.subject || 'email').replace(/[\\/\0:*?"<>|]/g, '_').trim().slice(0, 80) || 'email') + '.eml';
  return { files: [{ name, type: 'message/rfc822', data: Buffer.from(raw) }], dropped: 0 };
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
        const m = await c.fetchOne(uid, { size: true, source: true }, { uid: true });
        // shortcut: a message over the cap is still downloaded once before it's skipped; fetch size first if mailboxes get big ones often.
        // A message that fails stays in the mailbox, read, so one bad email can't jam the rest.
        if (m && m.size <= MAX_MAIL && m.source) await take(m.source).catch(e => console.warn('Garage inbox: couldn’t file a message:', e.message));
        await c.messageFlagsAdd(uid, ['\\Seen'], { uid: true });
      }
      return uids.length;
    } finally { lock.release(); }
  } finally { await c.logout().catch(() => {}); }
}
