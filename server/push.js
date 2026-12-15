// Push notifications (#225): garage-wide events sent to Discord, ntfy, Home Assistant or any webhook.
// Admin settings › Email & push. The URLs and tokens are secrets: they stay on the server.
import { liso } from '../web/src/lib/model.ts';
import { notifications, PUSH_KEYS } from '../web/src/lib/notify.ts';
import { inLang, langOf, tl } from '../web/src/lib/i18n.ts';

export const PUSH_TYPES = ['discord', 'ntfy', 'homeassistant', 'webhook'];
export { PUSH_KEYS }; // events about the garage, not one person: mentions and assignments go to that person
export const PUSH_DEFAULT = ['overdue', 'blocker', 'update'];

/** One event, as text and as data for automations. */
export function eventOf(n, base = '') {
  const path = n.open.kind === 'rem' ? `/car/${encodeURIComponent(n.vid)}/reminders` : n.open.kind === 'task' ? `/task/${encodeURIComponent(n.open.taskId)}` : '';
  const text = n.title.map(x => x[0]).join('');
  return { key: n.key, car: n.key === 'update' ? '' : n.car, vid: n.vid || null, text, detail: n.excerpt || '', url: base ? base + path : '' };
}

/** The request for one destination: a test, or the events from one check. */
export function requestOf(type, url, token, events) {
  const line = e => (e.car ? `${e.car}: ` : '') + e.text + (e.detail ? ` — ${e.detail}` : '');
  const title = events.length === 1 ? (events[0].car ? `${events[0].car}: ${events[0].text}` : events[0].text) : tl('Garage: {length} new notifications', { length: events.length });
  const message = events.length === 1 ? events[0].detail || events[0].text : events.map(line).join('\n');
  const auth = token ? { authorization: `Bearer ${token}` } : {}, json = { 'content-type': 'application/json' };
  if (type === 'discord') {
    const content = events.map(e => `**${line(e)}**${e.url ? `\n<${e.url}>` : ''}`).join('\n').slice(0, 2000);
    return { url, init: { method: 'POST', headers: json, body: JSON.stringify({ username: 'Garage', content, allowed_mentions: { parse: [] } }) } };
  }
  if (type === 'ntfy') {
    // JSON publishing goes to the server's root with the topic in the body, so titles can hold any character.
    const u = new URL(url), parts = u.pathname.split('/').filter(Boolean), topic = decodeURIComponent(parts.pop() || '');
    u.pathname = '/' + parts.map(x => x + '/').join(''); u.search = '';
    const click = events.find(e => e.url)?.url;
    return { url: u.href, init: { method: 'POST', headers: { ...json, ...auth }, body: JSON.stringify({ topic, title: title.slice(0, 250), message: message.slice(0, 4000), tags: ['red_car'], priority: events.some(e => e.key === 'overdue' || e.key === 'blocker') ? 4 : 3, ...(click ? { click } : {}) }) } };
  }
  // Home Assistant and other webhooks: the events as JSON. In Home Assistant, {{ trigger.json.events }} in an automation.
  return { url, init: { method: 'POST', headers: { ...json, ...auth }, body: JSON.stringify({ source: 'garage', title, message, events }) } };
}

/** Sends one request; throws with a short reason on failure. */
export async function deliver(type, secret, events, fetchFn = fetch) {
  const { url, init } = requestOf(type, secret.url, secret.token, events);
  const r = await fetchFn(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(10_000) });
  if (!r.ok) throw new Error(tl('{host} answered {status}{x}.', { host: new URL(url).host, status: r.status, x: r.statusText ? ' ' + r.statusText : '' }));
}

/** A destination's language and locale: the one picked for it, else the garage's first admin's. */
export const pushLang = (d, g) => langOf(d.lang ? { lang: d.lang } : (g.users || []).find(u => u.role === 'admin' && !u.removed));

/** Checks for new garage-wide events and sends each destination the ones it wants. The first check for a destination only records what's there. */
export function createPusher({ read, write, garage, list, secrets, base = () => '', fetch: fetchFn = fetch, log = () => {} }) {
  async function tick(at = new Date()) {
    const dests = list().filter(d => d.enabled), sent = [];
    if (!dests.length) return sent;
    const g = garage(), today = liso(at), b = base();
    for (const d of dests) await inLang(...pushLang(d, g), async () => { // each destination in its own language
      // notifications() is per person: a stand-in admin sees every garage-wide event, and the update notice.
      const notes = notifications({ ...g, users: [...(g.users || []), { id: '@push', name: 'Garage', role: 'admin' }] }, '@push', today).filter(n => PUSH_KEYS.includes(n.key));
      const key = 'push:seen:' + d.id, old = read(key, null), s = secrets()[d.id];
      if (!s?.url) return;
      const fresh = old ? notes.filter(n => !old.includes(n.id) && d.events.includes(n.key)) : [];
      let failed = false;
      if (fresh.length) {
        try { await deliver(d.type, s, fresh.reverse().map(n => eventOf(n, b)), fetchFn); sent.push(d.id); }
        catch (e) { failed = true; const why = e.cause?.message || e.message; log(`Couldn’t notify ${d.name}: ${why}`); write({ ['push:run:' + d.id]: { last: at.toISOString(), error: why } }); }
        if (!failed) write({ ['push:run:' + d.id]: { last: at.toISOString(), error: null } });
      }
      // A failed send is tried again next time.
      write({ [key]: notes.map(n => n.id).filter(id => !failed || !fresh.some(n => n.id === id)) });
    });
    return sent;
  }
  return { tick };
}
