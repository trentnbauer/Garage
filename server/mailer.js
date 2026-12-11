// Email from Garage: each person's notifications and reminder digest (Settings › Notifications), the monthly report
// and sign-in alerts. Uses the app's own logic (web/src/lib), so emails say what the Garage screen says.
import { createHash } from 'node:crypto';
import { Calc, counted, days, fdate, liso } from '../web/src/lib/model.ts';
import { notifications, noteText, prefsOf } from '../web/src/lib/notify.ts';
import { digestHtml, notesHtml, reportHtml, signinHtml, updateHtml } from './emails.js';

const HOUR = 7; // digests and the monthly report go out from 7am server time (set TZ)

/** Whether a time falls in someone's quiet hours ["22:00", "07:00"]. Emails wait until they end. */
export const quietNow = ([a, b], at) => {
  if (!a || !b || a === b) return false;
  const m = at.getHours() * 60 + at.getMinutes(), t = x => +x.slice(0, 2) * 60 + +x.slice(3);
  return t(a) < t(b) ? m >= t(a) && m < t(b) : m >= t(a) || m < t(b);
};

const ODO_STALE_DAYS = 60;
const carName = v => (v.nickname || `${v.year} ${v.make} ${v.model}`).trim();

/** Cars with distance reminders whose newest odometer reading is old (or missing). Stored cars aren't being driven. */
function staleOdometers(g, today) {
  return g.vehicles.filter(v => !v.sold && v.usage !== 'storage' && g.reminders.some(r => r.vid === v.id && !r.done && (+r.repeatDist || +r.dueOdo))).flatMap(v => {
    const last = [v.odoAt, ...(v.odoLog || []).map(x => x.date), ...g.records.filter(r => r.vid === v.id && +r.odo > 0).map(r => r.date)].filter(Boolean).sort().pop();
    return last && days(last, today) <= ODO_STALE_DAYS ? [] : [{ v, name: carName(v), last: last ? fdate(last) : '' }];
  });
}

const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
/** Overdue and due-soon reminders, and blockers, for each car still in the garage; odometers: also cars whose reading has gone old. */
export function digestOf(g, today, odometers = false, base = '') {
  const c = new Calc(g, today), cars = [];
  for (const v of g.vehicles.filter(x => !x.sold)) {
    const items = c.dueFor([v], false).map(it => it.kind === 'rem'
      ? { title: it.r.title, text: `${it.i.status}: ${it.r.title} (${it.i.due})`, pill: cap(it.i.short), rank: it.rank, href: base && `${base}/car/${encodeURIComponent(v.id)}/reminders` }
      : { title: it.c.title, text: `${it.status}: ${it.c.title} (${it.due})`, pill: it.blk ? it.status : cap(it.short), rank: it.rank, href: base && `${base}/task/${encodeURIComponent(it.c.id)}` });
    if (items.length) cars.push({ v, name: carName(v), items });
  }
  return { cars, stale: odometers ? staleOdometers(g, today) : [] };
}

/** The digest as plain text. '' if nothing is due. */
export function digestText(g, today, odometers = false) {
  const { cars, stale } = digestOf(g, today, odometers);
  const blocks = cars.map(c => [c.name, ...c.items.map(it => '  • ' + it.text)].join('\n'));
  if (stale.length) blocks.push(['Update the odometer, so distance reminders stay accurate', ...stale.map(s => `  • ${s.name}: ${s.last ? 'last reading ' + s.last : 'no reading yet'}`)].join('\n'));
  return blocks.join('\n\n');
}

/**
 * The once-every-15-minutes check. read(key, default) and write(patch) are the database;
 * garage() is the current garage; send(to[], subject, text, html) sends one email. base() is the app's address for links, or ''.
 */
export function createMailer({ read, write, garage, send, smtp, users, base = () => '', log = () => {} }) {
  const seen = key => new Set(read(key, null) || []);
  const mail = async (to, subject, text, html) => {
    try { await send(to, subject, text, html); return true; } catch (e) { log(`Couldn’t send “${subject}”: ${e.message}`); return false; }
  };
  const people = () => users().filter(u => !u.removed && u.email);

  async function tick(at = new Date()) {
    const s = smtp(); if (!s.enabled || !s.host) return;
    const g = garage(), today = liso(at), c = new Calc(g, today), cars = g.vehicles.filter(v => !v.sold), b = base();
    const sent = [];
    for (const u of people()) {
      const p = prefsOf(u, s); if (quietNow(p.quiet, at)) continue;
      // New notifications since the last check, each sent once. The first check for someone only records what's there.
      const notes = notifications(g, u.id, today), key = 'mail:seen:' + u.id, old = read(key, null);
      write({ [key]: notes.map(n => n.id) });
      const fresh = old ? notes.filter(n => !old.includes(n.id) && p.email[n.key]) : [];
      if (fresh.length) {
        const subject = fresh.length === 1 ? fresh[0].title.map(x => x[0]).join('') : `${fresh.length} new notifications`;
        const html = fresh.length === 1 && fresh[0].key === 'update' && g.update ? updateHtml({ base: b, subject, version: g.update.name, items: g.update.items }) : notesHtml({ base: b, subject, notes: fresh });
        if (await mail([u.email], subject, fresh.map(n => '• ' + noteText(n)).join('\n') + '\n\nOpen Garage to see more.', html)) sent.push('notes:' + u.id);
      }
      if (at.getHours() >= HOUR) {
        const weekly = p.digest === 'weekly', due = p.digest === 'daily' || (weekly && at.getDay() === 1), dk = 'mail:digest:' + u.id;
        if (due && read(dk, '') !== today) {
          write({ [dk]: today });
          const text = digestText(g, today, at.getDay() === 1), subject = `Garage: what’s due ${weekly ? 'this week' : 'today'}`;
          const html = text && digestHtml({ base: b, subject, weekly, date: at.toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' }), ...digestOf(g, today, at.getDay() === 1, b) });
          if (text && await mail([u.email], subject, text + '\n\nOpen Garage to log the work.', html)) sent.push('digest:' + u.id);
        }
      }
    }
    const month = today.slice(0, 7), admins = people().filter(u => u.role === 'admin').map(u => u.email);
    if (at.getHours() >= HOUR && s.summary && admins.length && at.getDate() === 1 && read('mail:summary', '') !== month) {
      write({ 'mail:summary': month });
      const last = liso(new Date(at.getFullYear(), at.getMonth() - 1, 1)).slice(0, 7);
      const recs = g.records.filter(r => r.date.startsWith(last));
      const rows = cars.map(v => { const rs = recs.filter(r => r.vid === v.id); return { name: carName(v), n: rs.length, amount: c.money(rs.reduce((a, r) => a + counted(r), 0), true) }; }).filter(r => r.n);
      const lines = rows.map(r => `${r.name}: ${r.n} entr${r.n === 1 ? 'y' : 'ies'}, ${r.amount}`);
      const total = c.money(recs.reduce((a, r) => a + counted(r), 0), true), title = new Date(last + '-01T00:00').toLocaleDateString('en-AU', { month: 'long', year: 'numeric' }), subject = `Garage: ${title} report`;
      if (await mail(admins, subject, lines.length ? `Spent ${total} across ${recs.length} entries.\n\n${lines.join('\n')}` : 'Nothing was logged last month.', reportHtml({ base: b, subject, month: title, total, count: recs.length, rows }))) sent.push('summary');
    }
    return sent;
  }

  /** After a sign-in: email them if they haven't signed in from this browser before. Their first device is just recorded. */
  async function signedIn(user, userAgent, { ip = '', place = '' } = {}) {
    const s = smtp(), key = 'devices:' + user.id, dev = createHash('sha256').update(String(userAgent || '')).digest('hex').slice(0, 16);
    const known = seen(key); if (known.has(dev)) return false;
    write({ [key]: [...known, dev].slice(-50) });
    const u = users().find(x => x.id === user.id) || user;
    if (!known.size || !s.enabled || !s.host || !u.email || !prefsOf(u, s).email.signin) return false;
    const subject = `New sign-in for ${u.name}`, browser = String(userAgent || 'unknown browser').slice(0, 300), when = new Date().toLocaleString('en-AU');
    const from = [ip, place].filter(Boolean).join(' · ');
    return mail([u.email], subject, `${u.name} signed in to Garage from a browser it hasn’t seen before:\n\n${browser}\n${when}${from ? '\nFrom ' + from : ''}\n\nIf this wasn’t you, an admin can reset your sign-in in Admin settings → People & roles.`, signinHtml({ base: base(), subject, name: u.name, browser, when, ip, place }));
  }

  return { tick, signedIn };
}
