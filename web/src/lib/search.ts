// One search over the whole garage, for the Search box (Ctrl+K). Every word must appear; matches in the title come first.
import { tasks } from './mentions.ts';
import { COLNAME, fdate, type Garage, type Sec, stepText } from './model.ts';
import { tl } from './i18n.ts';

export type Group = 'cars' | 'jobs' | 'logbook' | 'workshop' | 'notes';
/** Where a hit leads: a car, a job's card, a logbook entry, or a section of a car (vid '' means whichever car is open). */
export type Target = { t: 'car'; vid: string } | { t: 'task'; vid: string; id: string } | { t: 'entry'; vid: string; id: string } | { t: 'sec'; vid: string; sec: Sec };
export interface Hit { group: Group; key: string; title: string; sub: string; to: Target }

export const GROUPS: [Group, string][] = [['cars', tl('Cars')], ['jobs', tl('Jobs')], ['logbook', tl('Logbook')], ['workshop', tl('Parts & workshop')], ['notes', tl('Notes')]];

/** A few words either side of the first match, for showing why something matched. */
const around = (text: string, w: string) => {
  const i = text.toLowerCase().indexOf(w); if (i < 0) return '';
  const a = Math.max(0, text.lastIndexOf(' ', Math.max(0, i - 30)) + 1), b = text.indexOf(' ', i + w.length + 40);
  return (a > 0 ? '…' : '') + text.slice(a, b < 0 ? undefined : b).replace(/\s+/g, ' ').trim() + (b < 0 ? '' : '…');
};

export function search(g: Garage, q: string): Hit[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const has = (h: string) => { const l = h.toLowerCase(); return words.every(w => l.includes(w)); };
  const car = (vid: string) => { const v = g.vehicles.find(x => x.id === vid); return v ? v.nickname || v.model : ''; };
  const out: (Hit & { rank: number })[] = [];
  // rank 0: the title alone matches; 1: the title with the rest does.
  const add = (h: Hit, title: string, rest: string[]) => { const all = [title, ...rest].join(' \n '); if (has(all)) out.push({ ...h, rank: has(title) ? 0 : 1 }); };
  const why = (title: string, rest: string[]) => { if (has(title)) return ''; const w = words.find(x => !title.toLowerCase().includes(x)) || words[0]; for (const r of rest) { const s = around(r, w); if (s) return `“${s}”`; } return ''; };
  const join = (...xs: (string | number | null | undefined | false)[]) => xs.filter(x => x !== '' && x != null && x !== false).join(' · ');

  for (const v of g.vehicles) {
    const name = v.nickname || v.model, rest = [v.make, v.model, String(v.year), v.plate || '', v.vin || '', v.chassisCode || ''];
    add({ group: 'cars', key: 'v' + v.id, title: name, sub: join(v.year, v.make, v.model, v.plate, v.sold && tl('Sold')), to: { t: 'car', vid: v.id } }, name, rest);
  }
  for (const { vid, col, task: t } of tasks(g)) {
    if (!g.vehicles.some(v => v.id === vid)) continue;
    const rest = [t.note, ...(t.checklist || []).map(stepText), ...(t.activity || []).filter(a => a.kind === 'note' || a.dtype).map(a => a.text), t.num ? '#' + t.num : ''];
    add({ group: 'jobs', key: 't' + t.id, title: t.title, sub: join(car(vid), COLNAME[col], why(t.title, rest)), to: { t: 'task', vid, id: t.id } }, t.title, rest);
  }
  for (const r of g.records) {
    if (!car(r.vid)) continue;
    const rest = [r.notes, r.type, ...(r.checks || []).map(c => c.text), ...(r.actions || [])];
    add({ group: 'logbook', key: 'r' + r.id, title: r.title || r.type, sub: join(car(r.vid), r.type, fdate(r.date), why(r.title, rest)), to: { t: 'entry', vid: r.vid, id: r.id } }, r.title || r.type, rest);
  }
  for (const p of g.parts) {
    if (!car(p.vid) || (p.kind && p.kind !== 'part')) continue;
    const job = p.cardId ? tasks(g).find(x => x.task.id === p.cardId) : undefined;
    add({ group: 'workshop', key: 'p' + p.id, title: p.name, sub: join(job ? tl('Part for {job}', { job: job.task.title }) : tl('Part'), car(p.vid), p.status), to: job ? { t: 'task', vid: job.vid, id: job.task.id } : { t: 'sec', vid: p.vid, sec: 'parts' } }, p.name, [p.partNo, p.vendor]);
  }
  for (const s of g.shelf) add({ group: 'workshop', key: 's' + s.id, title: s.name, sub: join(tl('Spare'), s.at, s.qty > 1 && tl('{n} on hand', { n: s.qty })), to: { t: 'sec', vid: '', sec: 'spares' } }, s.name, [s.partNo, s.fits, s.code || '']);
  for (const c of g.consumables) add({ group: 'workshop', key: 'c' + c.id, title: c.name, sub: join(tl('Consumable'), c.loc, `${c.qty}${c.unit ? ' ' + c.unit : ''}`), to: { t: 'sec', vid: '', sec: 'consumables' } }, c.name, [c.loc, c.code || '']);
  for (const t of g.tools) add({ group: 'workshop', key: 'o' + t.id, title: t.name, sub: join(t.want ? tl('Wishlist') : tl('Tool'), t.type, t.loc, t.lent && tl('Lent to {who}', { who: t.lent })), to: { t: 'sec', vid: '', sec: 'tools' } }, t.name, [t.type, t.model, t.notes, t.code || '', ...t.specs.map(x => `${x.k} ${x.v}`)]);
  for (const [vid, text] of Object.entries(g.notes)) {
    if (!car(vid) || !text) continue;
    if (has(text)) out.push({ group: 'notes', key: 'n' + vid, title: tl('Notes · {car}', { car: car(vid) }), sub: `“${around(text, words[0])}”`, to: { t: 'sec', vid, sec: 'notes' }, rank: 1 });
  }
  return out.sort((a, b) => a.rank - b.rank).map(({ rank: _, ...h }) => h);
}
