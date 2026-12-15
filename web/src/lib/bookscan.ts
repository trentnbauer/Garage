// Service history from photos of a logbook (the stamped service book): AI reads the entries, the owner checks them, then they're added.
import { type Garage, type Rec, type RecType, type Reminder, TEMPLATES, uid } from './model.ts';
import { linkReminder, track } from './actions.ts';
import { tx } from './i18n.ts';

export type BookEntry = { date: string; odo: number | ''; title: string; type: RecType; cost: number | null; where: 'diy' | 'shop'; notes: string; items: string[] };
/** A calendar day that exists: rules out 30 February and month 13. */
const realDay = (d: string) => { const t = Date.parse(d + 'T00:00:00Z'); return !isNaN(t) && new Date(t).toISOString().slice(0, 10) === d; };
const TYPES: RecType[] = ['Service', 'Repair', 'Inspection', 'Upgrade', 'Registration', 'Insurance', 'Other'];

/** The entries in AI's reply, kept only where they make sense: a real date not in the future, a sane odometer and a title. */
export function parseBook(text: string, TODAY: string): BookEntry[] {
  let d: unknown;
  try { d = JSON.parse(text.match(/[[{][\s\S]*[\]}]/)?.[0] || ''); } catch { return []; }
  const list = Array.isArray(d) ? d : Array.isArray((d as { entries?: unknown })?.entries) ? (d as { entries: unknown[] }).entries : [];
  const out: BookEntry[] = [];
  for (const x of list.slice(0, 100)) {
    if (!x || typeof x !== 'object') continue;
    const e = x as Record<string, unknown>, date = String(e.date || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !realDay(date) || date > TODAY || date < '1900-01-01') continue;
    const title = String(e.title || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (!title) continue;
    const num = (v: unknown) => parseFloat(String(v ?? '').replace(/[,\s$£€]/g, '')), o = Math.round(num(e.odometer)), cost = num(e.cost);
    const type = TYPES.find(t => t.toLowerCase() === String(e.type || '').toLowerCase()) || 'Service';
    out.push({ date, odo: o > 0 && o < 2_000_000 ? o : '', title, type, cost: cost > 0 && cost < 1_000_000 ? Math.round(cost * 100) / 100 : null,
      where: e.workshop === false ? 'diy' : 'shop', notes: String(e.notes || '').replace(/\s+/g, ' ').trim().slice(0, 500),
      items: (Array.isArray(e.items) ? e.items : []).map(i => String(i ?? '').replace(/\s+/g, ' ').trim().slice(0, 80)).filter(Boolean).slice(0, 30) });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

type Ask = (req: { prompt: string; json?: boolean; temperature?: number; images?: string[] }) => Promise<{ text?: string; error?: string }>;
/** AI reads the photographed pages. */
export async function askBook(ai: Ask, images: string[], unit: 'km' | 'mi', TODAY: string): Promise<BookEntry[]> {
  const r = await ai({ json: true, temperature: 0, images, prompt: `These are photos of a car's service logbook (service history book). List every service or repair entry you can read, oldest first. Reply with JSON only:
{"entries": [{"date": "2019-03-14", "odometer": 45210, "title": "Logbook service: oil and filter, brake inspection", "type": "Service", "cost": 289.50, "workshop": true, "notes": "Stamped by ABC Motors", "items": ["engine oil", "oil filter", "brake inspection"]}]}
- date: YYYY-MM-DD. Read day/month order as the book is written (most logbooks outside the US are day/month/year). Skip an entry whose date you can't read.
- odometer: a whole number in ${unit}, or null if not written.
- title: short, what was done. type: one of Service, Repair, Inspection, Upgrade, Other.
- cost: a number if written, else null. workshop: false only if it says the owner did it.
- notes: the workshop's name and anything else useful, else "".
- items: each job or part listed or ticked for the entry, in a few words, else []. For a manufacturer's logbook service with nothing listed, give the usual items for it.
Don't invent entries or guess unreadable figures. Today is ${TODAY}.` });
  if (r.error) throw new Error(r.error);
  return parseBook(r.text || '', TODAY);
}

/** The reminders an entry probably did: its title or items name the reminder, match the reminder's template, or name an item on its checklist. */
export function guessRems(rems: Reminder[], e: Pick<BookEntry, 'title' | 'items'>): string[] {
  const text = [e.title, ...e.items].join(' \n ').toLowerCase();
  return rems.filter(r => {
    const t = r.title.trim().toLowerCase(), re = TEMPLATES.find(x => x[0].toLowerCase() === t)?.[1];
    const ticks = (r.checklist || []).map(c => c.trim().toLowerCase()).filter(c => c.length > 3);
    return (!!t && text.includes(t)) || !!re?.test(text) || e.items.some(i => ticks.some(c => i.toLowerCase().includes(c)));
  }).map(r => r.id);
}

/** Add the chosen entries to the car's history. The odometer moves up to the newest reading, as when logging by hand. */
export function importBook(g: Garage, vid: string, entries: (BookEntry & { remIds?: string[] })[], by: string | null): Garage {
  if (!entries.length) return g;
  const recs: Rec[] = entries.map(e => ({ id: uid(), vid, by, type: e.type, date: e.date, odo: e.odo, title: e.title, cost: e.cost, where: e.where, notes: ['From the service book', e.notes].filter(Boolean).join(' · ') }));
  const top = Math.max(0, ...recs.map(r => +r.odo || 0));
  const vehicles = g.vehicles.map(v => (v.id === vid && top > +(v.odometer || 0) ? { ...v, odometer: top } : v));
  let out = track({ ...g, records: [...recs, ...g.records], vehicles }, by, vid, (recs.length === 1 ? tx('imported {length} entry from the service book', { length: recs.length }) : tx('imported {length} entries from the service book', { length: recs.length })));
  // Tick off the reminders each entry did, oldest first, so each reminder counts from its newest entry.
  entries.map((e, i) => [e, recs[i].id] as const).sort((a, b) => a[0].date.localeCompare(b[0].date))
    .forEach(([e, id]) => (e.remIds || []).forEach(rid => { out = linkReminder(out, id, rid, by); }));
  // Old pages never pull a reminder's due date earlier (one set by hand with no last-done date): the entries stay linked.
  const was = new Map(g.reminders.map(r => [r.id, r]));
  return { ...out, reminders: out.reminders.map(r => { const o = was.get(r.id); return o?.dueDate && r.dueDate && r.dueDate < o.dueDate ? { ...r, dueDate: o.dueDate, dueOdo: o.dueOdo, lastDone: o.lastDone } : r; }) };
}
