// Notifications (#42): what each person hears about, in the app and by email. Pure, so the server's mailer uses it too.
import { person, Calc, days, DRIVE, type Garage, type SmtpCfg, type User } from './model.ts';
import { mentions, mentionText } from './mentions.ts';
import { tl } from './i18n.ts';

export type NKey = 'mention' | 'assigned' | 'overdue' | 'soon' | 'blocker' | 'parts' | 'done' | 'signin' | 'update';
// [key, label, hint, in app by default, email by default]
export const NROWS: [NKey, string, string, boolean, boolean][] = [
  ['mention', tl('Mentions'), tl('Someone @mentions you on a task'), true, true],
  ['assigned', tl('Assigned to you'), tl('A task is assigned to you or its target date nears'), true, true],
  ['overdue', tl('Overdue reminders'), tl('As soon as a reminder goes overdue'), true, true],
  ['soon', tl('Due soon'), tl('A reminder enters your due-soon window'), true, false],
  ['blocker', tl('New blockers'), tl('A task limits how a car can be driven'), true, true],
  ['parts', tl('Parts'), tl('Parts on your tasks are ordered or arrive'), true, false],
  ['done', tl('Finished tasks'), tl('Someone moves a task to Done'), true, false],
  ['signin', tl('Sign-in alerts'), tl('Your account signs in from a new device'), false, true],
  ['update', tl('Garage updates'), tl('A new version of Garage is out (admins only)'), true, true],
];
/** Garage-wide events that Admin settings › Email & push can send to Discord, ntfy, Home Assistant or a webhook. */
export const PUSH_KEYS: NKey[] = ['overdue', 'soon', 'blocker', 'done', 'update'];
export type Prefs = { app: Record<NKey, boolean>; email: Record<NKey, boolean>; digest: 'off' | 'daily' | 'weekly'; quiet: [string, string] };

/** Someone's settings over the defaults. Before anyone saved theirs, the old garage-wide email switches still count. */
export function prefsOf(u: Pick<User, 'notify'>, smtp?: Partial<SmtpCfg>): Prefs {
  const urgent = smtp?.defaults !== 'app', legacy: Partial<Record<NKey, boolean | undefined>> = { overdue: smtp?.overdue, blocker: smtp?.blockers, signin: smtp?.signin };
  const app = Object.fromEntries(NROWS.map(r => [r[0], r[3]])) as Record<NKey, boolean>;
  const email = Object.fromEntries(NROWS.map(r => [r[0], urgent && (legacy[r[0]] ?? r[4])])) as Record<NKey, boolean>;
  const n = u.notify || {};
  return { app: { ...app, ...n.app }, email: { ...email, ...n.email }, digest: n.digest || smtp?.digest || 'weekly', quiet: n.quiet || ['', ''] };
}

export type Note = {
  id: string; key: NKey; vid: string; car: string; at: string; who?: string; title: [string, boolean][]; excerpt?: string;
  open: { kind: 'task'; taskId: string } | { kind: 'rem'; remId: string } | { kind: 'update' };
};
const quote = (t: string) => `“${t}”`;

/** Everything from the last 30 days that concerns `me`, newest first. Sold cars are left out. */
export function notifications(g: Garage, me: string, TODAY: string): Note[] {
  const c = new Calc(g, TODAY), out: Note[] = [], soon = +g.settings.soonDays || 14;
  const name = (id?: string | null) => person(g, id)?.name || tl('Someone');
  for (const v of g.vehicles.filter(x => !x.sold)) {
    const car = v.nickname || v.model, b = g.boards[v.id];
    for (const { r, i } of c.activeRems(v)) {
      if (i.rank > 1) continue;
      const due = r.dueDate && r.dueDate < TODAY ? r.dueDate : TODAY;
      out.push({ id: `${i.rank ? 'soon' : 'over'}-${r.id}-${r.dueDate || r.lastDone || ''}-${r.dueOdo ?? ''}`, key: i.rank ? 'soon' : 'overdue', vid: v.id, car, at: due + 'T00:00:00', title: [[r.title, true], [' ' + (i.rank ? tl('is due soon') : tl('is overdue')), false]], excerpt: i.short[0].toUpperCase() + i.short.slice(1), open: { kind: 'rem', remId: r.id } });
    }
    for (const [col, list] of Object.entries(b || {})) for (const t of list) {
      const open = { kind: 'task' as const, taskId: t.id }, mine = t.assignee === me, base = { vid: v.id, car, open };
      for (const a of t.activity || []) {
        if (a.by === me) continue;
        if (a.kind === 'note' && mentions(a.text, g).some(m => m.user === me)) out.push({ ...base, id: 'm-' + a.id, key: 'mention', at: a.at, who: a.by || undefined, title: [[name(a.by), true], [' ' + tl('mentioned you in') + ' ', false], [t.title, true]], excerpt: quote(mentionText(a.text, g)) });
        else if (a.kind === 'event' && mine && (/^Edited .*assignee/.test(a.text) || /^Task created/.test(a.text))) out.push({ ...base, id: 'a-' + a.id, key: 'assigned', at: a.at, who: a.by || undefined, title: [[name(a.by), true], [' ' + tl('assigned you {task}', { task: quote(t.title) }), false]] });
        else if (a.kind === 'event' && (mine || t.createdBy === me) && /^Marked “.*” as /.test(a.text)) out.push({ ...base, id: 'p-' + a.id, key: 'parts', at: a.at, who: a.by || undefined, title: [[name(a.by), true], [' ' + tl('marked {x} {status}', { x: a.text.match(/^Marked (“.*”) as /)?.[1] || '', status: tl(a.text.replace(/^Marked “.*” as /, '')) }), false]] });
        else if (a.kind === 'event' && / to Done/.test(a.text)) out.push({ ...base, id: 'd-' + a.id, key: 'done', at: a.at, who: a.by || undefined, title: [[name(a.by), true], [' ' + (t.logged ? tl('finished {task}, now in service history', { task: quote(t.title) }) : tl('finished {task}', { task: quote(t.title) })), false]] });
      }
      if (col === 'done') continue;
      const d = t.drive && DRIVE[t.drive];
      if (d && d.rank > 0) {
        const set = [...(t.activity || [])].reverse().find(a => /driving limit|^Task created/.test(a.text));
        if (set?.by !== me) out.push({ ...base, id: `b-${t.id}-${t.drive}`, key: 'blocker', at: set?.at || t.createdAt || TODAY + 'T00:00:00', title: [[tl('{car} is now', { car }) + ' ', false], [d.label || t.drive || '', true]], excerpt: tl('{name} set it on {task}', { name: name(set?.by), task: quote(t.title) }) });
      }
      const dd = t.due ? days(TODAY, t.due) : null;
      if (mine && dd != null && dd >= 0 && dd <= soon) out.push({ ...base, id: `t-${t.id}-${t.due}`, key: 'assigned', at: TODAY + 'T00:00:00', title: [[t.title, true], [' ' + (dd === 0 ? tl('is due today') : dd === 1 ? tl('is due in 1 day') : tl('is due in {n} days', { n: dd })), false]] });
    }
  }
  // A newer Garage release, for admins: they're the ones who can update it.
  const up = g.update;
  if (up && g.users.find(u => u.id === me)?.role === 'admin') out.push({ id: 'u-' + up.name, key: 'update', vid: '', car: 'Update', at: (up.date || TODAY) + 'T00:00:00', title: [['Garage ' + up.name, true], [' ' + tl('is available'), false]], excerpt: up.items[0], open: { kind: 'update' } });
  const from = new Date(Date.parse(TODAY + 'T00:00:00') - 30 * 864e5).toISOString();
  return out.filter(n => n.at >= from).sort((a, b) => b.at.localeCompare(a.at));
}

/** The email line for a notification. */
export const noteText = (n: Note) => `${n.car}: ${n.title.map(x => x[0]).join('')}${n.excerpt ? ' — ' + n.excerpt : ''}`;
