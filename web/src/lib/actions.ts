// What each dialog does when saved. Pure: take the garage, return the new garage (or an error to show).
import { type Activity, type Driving, type FileRef, addDays, addMonths, Calc, type Col, COLNAME, COL_EN, areaOf, type CheckItem, type Garage, isCost, type Lane, laneOf, nextDue, type Part, type Rec, type ShelfItem, type RecType, recTypeFor, type Reminder, type RemPart, syncRego, toQty, type Task, type LinkKind, LINKS, tnum, today, uid, type Vehicle, withRem, emptyBoard, OPEN, isMech, jobRecCost, TEMPLATES, templateRem, stepText } from './model.ts';
import type { AiJob } from './ai.ts';
import { mentions, tasks } from './mentions.ts';
import { locale, tx } from './i18n.ts';

export const now = () => new Date().toISOString();
export const ev = (text: string, by: string | null, kind: 'event' | 'note' = 'event'): Activity => ({ id: uid(), at: now(), kind, text, by });
export const track = (g: Garage, by: string | null, vid: string | null, text: string, ref?: string): Garage => (text ? { ...g, log: [{ id: uid(), at: now(), by, vid, text, ...(ref ? { ref } : {}) }, ...g.log] } : g);
/** Who deleted id, and when, from the change log. */
export const deletedBy = (g: Garage, id: string) => g.log.find(e => e.ref === id);
const findCard = (g: Garage, vid: string, id: string) => {
  const b = g.boards[vid]; if (!b) return null;
  for (const k of Object.keys(b) as Col[]) { const i = b[k].findIndex(c => c.id === id); if (i > -1) return { c: b[k][i], k, i }; }
  return null;
};
/** Add an event (or a note) to a task's activity, wherever it sits on the board. */
export function cardEvent(g: Garage, vid: string, cardId: string | null | undefined, text: string, by: string | null, kind: 'event' | 'note' = 'event'): Garage {
  if (!cardId || !findCard(g, vid, cardId)) return g;
  const b = g.boards[vid], nb = { ...b };
  (Object.keys(b) as Col[]).forEach(k => { nb[k] = b[k].map(c => (c.id === cardId ? { ...c, activity: [...(c.activity || []), ev(text, by, kind)] } : c)); });
  return { ...g, boards: { ...g.boards, [vid]: nb } };
}

// ---------- log service / fill-up / check ----------
export type Check = { text: string; done?: boolean; state?: 'pass' | 'fail'; note?: string };
export type RecForm = {
  type: RecType; date: string; title: string; odo: string; cost: string; notes: string; where?: 'diy' | 'shop'; by?: string; // by: a mechanic who did it, instead of whoever logs it
  gallons?: string; ppu?: string; fuelBy?: 'vol' | 'ppu'; fuelMode?: boolean; partial?: boolean; missed?: boolean; fillAs?: 'full' | 'partial' | 'missed'; driving?: Driving;
  fromReminder?: string; linkTask?: string; fromCard?: string; labour?: string; costTouched?: boolean; notMine?: boolean;
  actions?: string[]; usedParts?: string[]; newParts?: { id: string; name: string; cost: string }[];
  isCheck?: boolean; result?: 'pass' | 'fail'; passTitle?: string; checks?: Check[];
  tpl?: { cost: boolean; odo: boolean; notes: boolean };
  fates?: Record<string, Fate>; // what happened to the job's parts that weren't Installed yet, by part id
};
export type Fate = 'Installed' | 'Not used' | 'Never bought';

/** The job this entry will finish, if any. */
const finishes = (g: Garage, vid: string, f: RecForm) => {
  if (f.fromCard) return f.fromCard;
  if (!f.linkTask || f.type === 'Fuel') return null;
  const hit = findCard(g, vid, f.linkTask);
  return hit && hit.k !== 'done' ? hit.c.id : null;
};
/** Parts to ask about before this entry finishes its job: not yet Installed, Not used or Sold. Labour and shipping aren't asked about. */
export function partsToSettle(g: Garage, vid: string, f: RecForm): Part[] {
  const id = finishes(g, vid, f);
  return id ? g.parts.filter(p => p.cardId === id && !p.recId && !isCost(p) && !['Installed', 'Not used', 'Sold'].includes(p.status)) : [];
}
/** The form with the answers applied: parts not used or never bought leave the entry and its cost. */
export function withFates(g: Garage, vid: string, f: RecForm): RecForm {
  const off = partsToSettle(g, vid, f).filter(p => f.fates?.[p.id] && f.fates[p.id] !== 'Installed');
  if (!off.length) return f;
  const usedParts = (f.usedParts || []).filter(id => !off.some(p => p.id === id));
  const less = off.filter(p => f.usedParts?.includes(p.id)).reduce((a, p) => a + +(p.cost || 0) * (p.qty || 1), 0);
  return { ...f, usedParts, cost: f.costTouched || !f.cost ? f.cost : String(Math.max(0, Math.round((+f.cost - less) * 100) / 100)) };
}

/** Parts used plus labour. New entries take this as their cost unless the user types one. */
export function logCost(g: Garage, f: RecForm) {
  const ps = (f.usedParts || []).map(id => g.parts.find(p => p.id === id)).filter(Boolean).reduce((a, p) => a + +(p!.cost || 0) * (p!.qty || 1), 0)
    + (f.newParts || []).reduce((a, p) => a + (+p.cost || 0), 0);
  return Math.round((ps + (+(f.labour || 0))) * 100) / 100;
}

/** The form for marking a reminder done. */
const remType = (r: Reminder): RecType => { const t = r.title.toLowerCase(); return r.auto === 'rego' || /regist|rego/.test(t) ? 'Registration' : r.auto === 'ins' || /insur/.test(t) ? 'Insurance' : r.isCheck || /inspection|\bmot\b/.test(t) ? 'Inspection' : 'Service'; };
export function remForm(r: Reminder, odo: number, TODAY = today()): RecForm {
  const type = remType(r);
  const base: RecForm = { type, title: r.title, fromReminder: r.id, date: TODAY, odo: String(odo), cost: '', gallons: '', notes: '', where: 'diy', checks: (r.checklist || []).map(text => ({ text, done: false })) };
  return r.isCheck ? { ...base, isCheck: true, result: 'pass', passTitle: r.title } : base;
}

/** Next due after doing a reminder: from when it was done, or on its fixed schedule. One-offs are marked done. */
export function rollReminder(r: Reminder, date: string, odo: number): Reminder {
  if (!r.repeatDays && !r.repeatDist) return { ...r, done: true, lastDone: date };
  if (r.repeatFrom === 'fixed') {
    let dd = r.dueDate || '', dO = r.dueOdo === '' || r.dueOdo == null ? null : +r.dueOdo, n = 0;
    if (r.repeatDays) { if (!dd) dd = nextDue(date, +r.repeatDays); else while (dd <= date && n++ < 400) dd = nextDue(dd, +r.repeatDays); }
    n = 0;
    if (r.repeatDist) { if (dO == null) dO = odo + +r.repeatDist; else while (dO <= odo && n++ < 400) dO += +r.repeatDist; }
    return { ...r, lastDone: date, dueDate: r.repeatDays ? dd : '', dueOdo: r.repeatDist ? dO! : '' };
  }
  return { ...r, lastDone: date, dueDate: r.repeatDays ? nextDue(date, +r.repeatDays) : '', dueOdo: r.repeatDist ? odo + +r.repeatDist : '' };
}

/** Correct a stale reminder: it was last done on date (no history entry). The next due counts from then; a distance repeat counts from today's odometer, since the old reading isn't known. */
export function setLastDone(g: Garage, remId: string, date: string, odo: number, by: string | null): Garage {
  const r = g.reminders.find(x => x.id === remId);
  if (!r || !date) return g;
  const nx: Reminder = { ...r, lastDone: date, dueDate: r.repeatDays ? nextDue(date, +r.repeatDays) : r.repeatDist ? '' : r.dueDate, dueOdo: r.repeatDist ? odo + +r.repeatDist : r.dueOdo };
  return track({ ...g, reminders: g.reminders.map(x => (x.id === remId ? nx : x)) }, by, r.vid, tx('set "{title}" as last done {date}', { title: r.title, date }));
}

/** Tick off a reminder with an entry already in history: link them, and count the next due from the entry unless it's older than the last time done. */
export function linkReminder(g: Garage, recId: string, remId: string, by: string | null): Garage {
  const rec = g.records.find(x => x.id === recId), rem = g.reminders.find(x => x.id === remId);
  if (!rec || !rem) return g;
  const roll = rec.date >= (rem.lastDone || '');
  return track({ ...g, records: g.records.map(x => (x.id === recId ? withRem(x, remId) : x)), reminders: roll ? g.reminders.map(x => (x.id === remId ? rollReminder(x, rec.date, +rec.odo) : x)) : g.reminders }, by, rec.vid, tx('ticked off reminder "{title}" with "{title2}"', { title: rem.title, title2: rec.title }));
}

export function saveRecord(g: Garage, vid: string, f: RecForm, by: string | null, TODAY = today()): { g: Garage } | { odoErr: string } {
  const unit = g.settings.units;
  const v = g.vehicles.find(x => x.id === vid);
  if (f.type === 'Fuel') {
    const last = +(v?.odometer || 0), o = +f.odo || 0;
    if (!o) return { odoErr: 'Enter the odometer reading from the dash.' };
    if (o < last) return { odoErr: `That’s lower than the last reading (${last.toLocaleString(locale())} ${unit}). Check the dash.` };
  }
  const settle = partsToSettle(g, vid, f), fate = (p: Part) => (settle.includes(p) ? f.fates?.[p.id] : undefined);
  f = withFates(g, vid, f);
  const autoCost = !f.fuelMode && !f.costTouched ? logCost(g, f) : 0;
  const rec: Rec = { id: uid(), by: f.by || by, vid, type: f.type, date: f.date, odo: +f.odo || 0, title: f.title, cost: autoCost > 0 ? autoCost : f.cost === '' || f.cost == null ? null : +f.cost || 0, notes: f.notes || '' };
  if (+(f.labour || 0)) rec.labour = +f.labour!;
  if (f.notMine) rec.notMine = true;
  const actions = (f.actions || []).map(x => x.trim()).filter(Boolean);
  if (actions.length) rec.actions = actions;
  if (f.fromCard) rec.cardId = f.fromCard;
  if (f.fromReminder) rec.remId = f.fromReminder;
  if (f.checks?.length) rec.checks = f.checks.map(x => ({ text: x.text, done: x.state ? x.state === 'pass' : !!x.done }));
  // An inspection is logged even when items fail; each failed item becomes its own high-priority fix.
  const fails = !f.isCheck ? [] : (f.checks || []).filter(x => x.state === 'fail').map(x => x.text + (x.note?.trim() ? ': ' + x.note.trim() : ''));
  if (f.isCheck && f.result === 'fail' && !fails.length) fails.push(f.title);
  if (f.isCheck) { rec.title = f.passTitle || f.title; const fn = (f.checks || []).filter(x => x.note?.trim()).map(x => `${x.text}: ${x.note!.trim()}`); if (fn.length) rec.notes = [rec.notes, ...fn].filter(Boolean).join('\n'); }
  if (f.type !== 'Fuel') rec.where = f.where || 'diy';
  else {
    rec.partial = !!f.partial; if (f.missed) rec.missed = true; if (f.driving) rec.driving = f.driving;
    rec.gallons = f.fuelBy === 'ppu' ? (+(f.ppu || 0) ? Math.round(((+f.cost || 0) / +f.ppu!) * 100) / 100 : 0) : +(f.gallons || 0);
  }

  let boards = g.boards, linked: { c: Task; k: Col } | null = null;
  if (!f.fromCard && f.linkTask && f.type !== 'Fuel') {
    const hit = findCard(g, vid, f.linkTask);
    if (hit && hit.k !== 'done') linked = { c: hit.c, k: hit.k };
  }
  if (linked) {
    const b = structuredClone(boards[vid]);
    b[linked.k] = b[linked.k].filter(x => x.id !== linked!.c.id);
    b.done.unshift({ ...linked.c, logged: true, autoRec: rec.id, doneAt: rec.date, activity: [...(linked.c.activity || []), ev(tx('Moved from {x} to Done — linked to “{title}” in service history', { x: COL_EN[linked.k], title: rec.title }), by)] });
    boards = { ...boards, [vid]: b }; rec.cardId = linked.c.id;
  }
  if (fails.length) {
    const b = structuredClone(boards[vid] || emptyBoard());
    b.backlog.unshift(...fails.map((title): Task => ({ id: uid(), createdBy: by, createdAt: now(), title: title.slice(0, 60), type: 'Repair', priority: 'High', est: 0, drive: 'N/A', lane: 'maintenance', sourceInspectionId: rec.id,
      note: '', activity: [{ ...ev('✗ ' + title, by, 'note'), dtype: 'inspection' }] })));
    boards = { ...boards, [vid]: b };
  }
  if (f.fromCard) { const b = structuredClone(boards[vid]); b.done = b.done.map(x => (x.id === f.fromCard ? { ...x, logged: true } : x)); boards = { ...boards, [vid]: b }; }
  const doneCard = linked ? linked.c.id : f.fromCard || null;

  let vehicles = g.vehicles.map(x => (x.id === vid && +rec.odo > +(x.odometer || 0) ? { ...x, odometer: +rec.odo } : x));
  let reminders = g.reminders.map(r => (r.id === f.fromReminder ? rollReminder(r, rec.date, +rec.odo) : r));
  const done = f.fromReminder ? g.reminders.find(r => r.id === f.fromReminder) : undefined;
  if (done?.auto === 'rego') { vehicles = vehicles.map(x => (x.id === done.vid ? { ...x, regoExpiry: addMonths(x.regoExpiry || rec.date, +(x.regoTerm || 12)) } : x)); reminders = syncRego(vehicles, reminders); }
  if (done?.auto === 'ins') { vehicles = vehicles.map(x => (x.id === done.vid ? { ...x, insuranceRenewal: addMonths(x.insuranceRenewal || rec.date, 12) } : x)); reminders = syncRego(vehicles, reminders); }

  // Parts used are installed and linked to the entry; new ones join the parts list as installed.
  const ids = f.usedParts || [];
  let parts: Part[] = g.parts.filter(p => fate(p) !== 'Never bought').map(p => (ids.includes(p.id) ? { ...p, recId: rec.id, status: 'Installed' as const } : fate(p) === 'Not used' ? { ...p, status: 'Not used' as const } : p));
  (f.newParts || []).forEach(n => parts.push({ id: uid(), vid, cardId: f.fromCard || null, recId: rec.id, name: n.name, partNo: '', vendor: '', qty: 1, cost: +n.cost || 0, status: 'Installed', url: '', by: by || undefined, at: now() }));
  if (doneCard) parts = parts.map(p => (p.cardId === doneCard && p.status !== 'Not used' ? { ...p, status: p.status === 'Sold' ? 'Sold' as const : 'Installed' as const, recId: p.recId || rec.id } : p)); // a sold part's cost still went into the job

  // A part that was never bought is off the job, so off its cost too.
  if (doneCard && settle.some(p => fate(p) === 'Never bought')) boards = { ...boards, [vid]: { ...boards[vid], done: boards[vid].done.map(c => (c.id === doneCard ? { ...c, est: Math.round((partsTotal({ ...g, parts }, c.id) + (+(c.labour || 0))) * 100) / 100 } : c)) } };

  let out: Garage = { ...g, records: [rec, ...g.records], parts, vehicles, boards, reminders };
  ids.forEach(id => { const p = g.parts.find(x => x.id === id); if (p?.cardId && p.status !== 'Installed') out = cardEvent(out, vid, p.cardId, `Marked “${p.name || 'a part'}” as installed`, by); });
  if (linked) out = track(out, by, vid, tx('moved "{title}" to Done', { title: linked.c.title }));
  const vol = unit === 'km' ? 'L' : 'gal';
  return { g: track(out, by, vid, fails.length ? (fails.length === 1 ? tx('logged check "{title}" · 1 failed → added a task to Backlog', { title: rec.title }) : tx('logged check "{title}" · {length} failed → added {length} tasks to Backlog', { title: rec.title, length: fails.length })) : f.fromReminder ? (f.isCheck ? tx('passed check "{title}"', { title: rec.title }) : tx('completed "{title}"', { title: rec.title })) : rec.type === 'Fuel' ? tx('added a fill-up · {x} {vol}', { x: rec.gallons || 0, vol }) : tx('logged {toLowerCase} "{title}"', { toLowerCase: rec.type.toLowerCase(), title: rec.title })) };
}

// ---------- tasks ----------
export type CardForm = {
  notMine?: boolean;
  id?: string; pid?: string; title: string; type: string; priority: Task['priority']; col: Col; origCol?: Col; origIdx?: number;
  labour: string; drive: Task['drive']; effort?: Task['effort']; note: string; assignee: string; due: string; activity: Activity[];
  createdBy?: string | null; createdAt?: string; logged?: boolean; autoRec?: string; doneAt?: string; photos?: Task['photos']; files?: Task['files']; fault?: Task['fault']; lane?: Lane; checklist?: CheckItem[]; summary?: Task['summary'];
};
export const cardForm = (c: Task, col: Col, idx: number): CardForm => ({
  id: c.id, title: c.title, notMine: c.notMine, type: areaOf(c.type), priority: c.priority, col, origCol: col, origIdx: idx, labour: c.labour != null ? String(c.labour || '') : '',
  createdBy: c.createdBy, createdAt: c.createdAt, drive: c.drive || 'N/A', effort: c.effort, note: c.note || c.fault?.symptoms || '', photos: [...(c.photos || [])], files: [...(c.files || [])],
  activity: [...(c.activity || [])].sort((a, b) => (a.at || '').localeCompare(b.at || '')), fault: c.fault, logged: c.logged, autoRec: c.autoRec, doneAt: c.doneAt, assignee: c.assignee || '', due: c.due || '', lane: laneOf(c), checklist: c.checklist?.map(x => ({ ...x })), summary: c.summary,
});
export const newCardForm = (col: Col): CardForm => ({ pid: uid(), title: '', type: 'General', priority: 'Medium', col, labour: '', drive: 'N/A', note: '', assignee: '', due: '', activity: [] });
export const partsTotal = (g: Garage, cardId?: string) => Math.round(g.parts.filter(p => p.cardId === cardId).reduce((a, p) => a + +(p.cost || 0) * (p.qty || 1), 0) * 100) / 100;

export function saveCard(g: Garage, vid: string, f: CardForm, by: string | null, TODAY = today()): Garage {
  const b = structuredClone(g.boards[vid]);
  // The stored card is the truth for its column, place and feed, so an autosave and a later save don't log the same change twice.
  const found = f.id ? findCard(g, vid, f.id) : null, orig = found?.c ?? null, oc = found ? found.k : f.origCol, oi = found ? found.i : f.origIdx;
  const id = f.id || f.pid || uid(), est = Math.round((partsTotal(g, id) + (+f.labour || 0)) * 100) / 100;
  const fields: [keyof Task, string, unknown][] = [['title', 'title', f.title], ['type', 'type', f.type], ['priority', 'priority', f.priority], ['est', 'estimate', est], ['drive', 'driving limit', f.drive], ['effort', 'effort', f.effort], ['note', 'description', f.note], ['assignee', 'assignee', f.assignee], ['due', 'target date', f.due]];
  const changed = orig ? fields.filter(([k, , v]) => String(orig[k] ?? (k === 'drive' ? 'N/A' : '')) !== String(v ?? '')).map(x => x[1]) : [];
  let activity = orig ? [...new Map([...(orig.activity || []), ...f.activity].map(a => [a.id, a])).values()].sort((a, b) => (a.at || '').localeCompare(b.at || '')) : [...f.activity];
  if (!f.id) activity = [ev(tx('Task created in {x}', { x: COL_EN[f.col] }), by), ...activity];
  else {
    // Changes by the same person within a minute share one entry, so autosaving each change doesn't flood the feed.
    const last = activity[activity.length - 1], recent = last && last.kind === 'event' && last.by === by && Date.now() - Date.parse(last.at || '') < 60_000;
    if (changed.length) {
      const m = recent ? /^Edited (.+)$/.exec(last.text) : null;
      if (m) activity[activity.length - 1] = { ...last, at: now(), text: tx('Edited {join}', { join: [...new Set([...m[1].split(', '), ...changed])].join(', ') }) };
      else activity.push(ev(tx('Edited {join}', { join: changed.join(', ') }), by));
    }
    if (oc !== f.col) {
      const l2 = activity[activity.length - 1], m = l2 && l2.kind === 'event' && l2.by === by && Date.now() - Date.parse(l2.at || '') < 60_000 ? /^Moved from (.+) to .+$/.exec(l2.text) : null;
      const start = m ? m[1] : COL_EN[oc!];
      if (m) activity.pop();
      if (start !== COL_EN[f.col]) activity.push(ev(tx('Moved from {x} to {x2}', { x: start, x2: COL_EN[f.col] }), by));
    }
  }
  let card: Task = { ...(orig || {}), id, title: f.title.trim(), type: f.type, priority: f.priority, est, labour: +f.labour || 0, notMine: f.notMine || undefined, note: f.note || '', drive: f.drive || 'N/A', effort: f.effort || undefined, assignee: f.assignee || '', due: f.due || '',
    photos: f.photos || [], files: f.files || [], activity, fault: f.fault, createdBy: f.createdBy ?? by, createdAt: f.createdAt || (f.id ? undefined : now()), logged: f.logged, autoRec: f.autoRec, doneAt: f.doneAt };
  card.lane = f.lane || laneOf(orig || card); // lane is stored now that type no longer implies it
  if (f.checklist) card.checklist = f.checklist;
  if (f.id) (Object.keys(b) as Col[]).forEach(k => { b[k] = b[k].filter(x => x.id !== f.id); });

  let records = g.records, parts = g.parts.filter(p => !(p.cardId === id && !String(p.name || '').trim() && !+p.cost));
  const from = f.id ? oc! : null;
  if (card.autoRec && f.col === 'done') records = records.map(r => (r.id === card.autoRec ? { ...r, title: card.title, cost: jobRecCost(g.parts, card), ...(!!f.notMine !== !!orig?.notMine ? { notMine: card.notMine } : {}) } : r)); // the entry's own switch stands unless the task's is flipped
  if (f.col === 'done' && from !== 'done') {
    if (!card.logged) {
      const v = g.vehicles.find(x => x.id === vid), odo = v ? new Calc(g, TODAY).stats(v).odo : 0;
      const rec: Rec = { id: uid(), vid, cardId: id, type: recTypeFor(card), date: TODAY, odo, title: card.title, cost: jobRecCost(g.parts, card), notMine: card.notMine, notes: 'From build board' + (card.note ? ' · ' + card.note : ''), by: isMech(g, card.assignee) ? card.assignee : by };
      records = [rec, ...records]; card = { ...card, logged: true, autoRec: rec.id, doneAt: TODAY };
    } else card = { ...card, doneAt: TODAY };
    parts.filter(p => p.cardId === id && p.status === 'In stock').forEach(p => card.activity!.push(ev(tx('Marked “{x}” as installed', { x: p.name || 'a part' }), by)));
    parts = parts.map(p => (p.cardId === id && p.status === 'In stock' ? { ...p, status: 'Installed' as const } : p));
  } else if (from === 'done' && f.col !== 'done') {
    if (card.autoRec) records = records.filter(r => r.id !== card.autoRec);
    card = { ...card, logged: card.autoRec ? false : card.logged, autoRec: undefined, doneAt: undefined };
  }
  const target = b[f.col];
  if (f.id && oc === f.col) target.splice(Math.min(oi ?? 0, target.length), 0, card); else target.unshift(card);
  const text = f.id ? (oc !== f.col ? `moved "${card.title}" to ${COLNAME[f.col]}` : changed.length ? `edited ${changed.join(', ')} on "${card.title}"` : '') : `added task "${card.title}" to ${COLNAME[f.col]}`;
  const g2 = linkBack({ ...g, boards: { ...g.boards, [vid]: b }, records, parts }, id, [card.note, ...activity.map(a => a.text)].join('\n'), by);
  // The change log groups quick edits to the same job too.
  const top = g2.log[0], tail = ` on "${card.title}"`, prev = top && top.by === by && top.vid === vid && top.text.endsWith(tail) && Date.now() - Date.parse(top.at) < 60_000 ? /^edited (.+)$/.exec(top.text.slice(0, -tail.length)) : null;
  if (prev && changed.length && oc === f.col) return track({ ...g2, log: g2.log.slice(1) }, by, vid, `edited ${[...new Set([...prev[1].split(', '), ...changed])].join(', ')}${tail}`);
  return track(g2, by, vid, text);
}

/** Each task mentioned (@id) in text from task `from` gets a note saying it's linked there, once. */
export function linkBack(g: Garage, from: string, text: string, by: string | null): Garage {
  const note = tx('Linked from @{from}', { from });
  const hits = mentions(text, g).flatMap(m => (m.task && m.task.task.id !== from && !(m.task.task.activity || []).some(a => a.text === note) ? [m.task] : []));
  if (!hits.length) return g;
  const boards = { ...g.boards };
  for (const h of new Map(hits.map(h => [h.task.id, h])).values()) boards[h.vid] = { ...boards[h.vid], [h.col]: boards[h.vid][h.col].map(c => (c.id === h.task.id ? { ...c, activity: [...(c.activity || []), ev(note, by)] } : c)) };
  return { ...g, boards };
}

export function deleteCard(g: Garage, vid: string, id: string): Garage {
  const b = structuredClone(g.boards[vid]);
  (Object.keys(b) as Col[]).forEach(k => { b[k] = b[k].filter(x => x.id !== id); });
  return { ...g, boards: { ...g.boards, [vid]: b }, parts: g.parts.map(p => (p.cardId === id ? { ...p, cardId: null } : p)) };
}

/** Change a part's status. Ordering a part for a Backlog task moves the task to On hold. */
export function setPartStatus(g: Garage, id: string, nx: Part['status'], by: string | null): { g: Garage; moved: boolean; ready: boolean } {
  const p = g.parts.find(x => x.id === id); if (!p) return { g, moved: false, ready: false };
  let out: Garage = { ...g, parts: g.parts.map(x => (x.id === id ? { ...x, status: nx } : x)) }, moved = false, ready = false;
  const b = p.cardId ? out.boards[p.vid] : null, i = b ? b.backlog.findIndex(c => c.id === p.cardId) : -1;
  if (nx === 'Ordered' && b && i > -1) {
    const nb = structuredClone(b), [cd] = nb.backlog.splice(i, 1);
    cd.activity = [...(cd.activity || []), ev(tx('Moved from Backlog to On hold — {x} ordered', { x: p.name || 'a part' }), by)];
    nb.parts.unshift(cd); out = { ...out, boards: { ...out.boards, [p.vid]: nb } }; moved = true;
  }
  // The last part arriving takes the task out of On hold, back to the top of the Backlog.
  const j = b && (nx === 'In stock' || nx === 'Installed') ? b.parts.findIndex(c => c.id === p.cardId) : -1;
  if (j > -1 && out.parts.filter(x => x.cardId === p.cardId).every(x => ['In stock', 'Installed', 'Not used'].includes(x.status))) {
    const nb = structuredClone(out.boards[p.vid]), [cd] = nb.parts.splice(j, 1);
    cd.activity = [...(cd.activity || []), ev(tx('Moved from On hold to Backlog — all parts in stock'), by)];
    nb.backlog.unshift(cd); out = { ...out, boards: { ...out.boards, [p.vid]: nb } }; ready = true;
  }
  out = cardEvent(out, p.vid, p.cardId, `Marked “${p.name || 'a part'}” as ${nx === 'In stock' ? 'in stock' : nx.toLowerCase()}`, by);
  return { g: track(out, by, p.vid, moved ? tx('marked "{name}" as {status} → task moved to On hold', { name: p.name || 'a part', status: nx.toLowerCase() }) : ready ? tx('marked "{name}" as {status} → task back in Backlog', { name: p.name || 'a part', status: nx.toLowerCase() }) : tx('marked "{name}" as {status}', { name: p.name || 'a part', status: nx.toLowerCase() })), moved, ready };
}

// ---------- reminders, odometer, vehicles ----------
export type RemForm = { id?: string; manual?: boolean; labour: string; priority: Task['priority']; title: string; dueDate: string; dueOdo: string; repeatDays: string; repeatDist: string; isCheck: boolean; checklist: string[]; newItem: string; notes: string; repeatFrom: 'done' | 'fixed'; tpl: { cost: boolean; odo: boolean; notes: boolean }; recId?: string; parts: RemPart[] }; // recId: the history entry it was set from
export const TPL0 = { cost: true, odo: true, notes: true };
export const remEditForm = (r: Reminder): RemForm => ({ id: r.id, manual: !!r.manual, labour: r.labour ? String(r.labour) : '', priority: r.priority || 'Medium', title: r.title, dueDate: r.dueDate || '', dueOdo: r.dueOdo === '' || r.dueOdo == null ? '' : String(r.dueOdo), repeatDays: r.repeatDays ? String(r.repeatDays) : '', repeatDist: r.repeatDist ? String(r.repeatDist) : '', isCheck: !!r.isCheck, checklist: [...(r.checklist || [])], newItem: '', notes: r.notes || '', repeatFrom: r.repeatFrom === 'fixed' ? 'fixed' : 'done', tpl: { ...TPL0, ...((r as { fields?: RemForm['tpl'] }).fields || {}) }, parts: (r.parts || []).map(p => ({ ...p })) });
export const newRemForm = (manual = false): RemForm => ({ manual, labour: '', priority: 'Medium', title: '', dueDate: '', dueOdo: '', repeatDays: '', repeatDist: '', isCheck: false, checklist: [], newItem: '', notes: '', repeatFrom: 'done', tpl: { ...TPL0 }, parts: [] });

/** A changed interval moves the next due by the difference, unless the due date or reading was edited in the same save. */
function reDue(r: Reminder, d: Pick<Reminder, 'dueDate' | 'dueOdo' | 'repeatDays' | 'repeatDist'>) {
  const out: Partial<Reminder> = {}, oD = +(r.repeatDist || 0), nD = +(d.repeatDist || 0), oT = +(r.repeatDays || 0), nT = +(d.repeatDays || 0);
  if (oD && nD && oD !== nD && d.dueOdo !== '' && +d.dueOdo === +r.dueOdo) out.dueOdo = +d.dueOdo + nD - oD;
  if (oT && nT && oT !== nT && d.dueDate && d.dueDate === r.dueDate) out.dueDate = r.lastDone ? nextDue(r.lastDone, nT) : addDays(d.dueDate, nT - oT);
  return out;
}
export function saveReminder(g: Garage, vid: string, f: RemForm, by: string | null, TODAY = today()): Garage {
  // A saved job is never due, and keeps both a checklist and parts. Scheduled ones keep one or the other, by kind.
  const job = !!f.manual, sched = job ? { dueDate: '', dueOdo: '' as const, repeatDays: '' as const, repeatDist: '' as const, isCheck: false } : {};
  const data = { title: f.title.trim(), dueDate: f.dueDate || '', dueOdo: f.dueOdo ? +f.dueOdo : '' as const, repeatDays: f.repeatDays ? +f.repeatDays : '' as const, repeatDist: f.repeatDist ? +f.repeatDist : '' as const, isCheck: !!f.isCheck, fields: { ...f.tpl },
    manual: job || undefined, labour: +f.labour > 0 ? Math.round(+f.labour * 100) / 100 : undefined, priority: f.priority !== 'Medium' ? f.priority : undefined, parts: f.isCheck && !job ? [] : f.parts.map(p => ({ name: p.name.trim(), partNo: p.partNo.trim(), qty: toQty(p.qty), ...(p.unit ? { unit: p.unit } : {}) })).filter(p => p.name),
    checklist: f.isCheck || job ? [...f.checklist, f.newItem].map(x => (x || '').trim()).filter(Boolean) : [], notes: f.notes.trim(), repeatFrom: f.repeatFrom, ...sched };
  const what = job ? 'saved job' : 'reminder';
  if (f.id) return track({ ...g, reminders: g.reminders.map(r => (r.id === f.id ? { ...r, ...data, ...reDue(r, data) } : r)) }, by, vid, tx('edited {what} "{title}"', { what, title: data.title }));
  if (job) return track({ ...g, reminders: [...g.reminders, { id: uid(), vid, ...data, done: false }] }, by, vid, tx('added saved job "{title}"', { title: data.title }));
  const id = uid(), rec = f.recId ? g.records.find(x => x.id === f.recId) : undefined;
  // A new reminder is due now (shows overdue) until it's first done; then the repeat counts from that.
  // One that repeats by distance alone is due now by distance (today's odometer), not by date.
  const v = g.vehicles.find(x => x.id === vid), byDist = !data.repeatDays && !!data.repeatDist && !data.dueDate && data.dueOdo === '' && !!v;
  if (!rec) return track({ ...g, reminders: [...g.reminders, { id, vid, ...data, ...(byDist ? { dueOdo: new Calc(g, TODAY).stats(v!).odo } : { dueDate: data.dueDate || TODAY }), done: false }] }, by, vid, tx('added reminder "{title}"', { title: data.title }));
  // Set from a history entry: blank due fields count the repeat from that entry, and the entry links to the reminder.
  const due = { dueDate: data.dueDate || (data.repeatDays ? addDays(rec.date, data.repeatDays) : ''), dueOdo: data.dueOdo !== '' ? data.dueOdo : data.repeatDist && +rec.odo ? +rec.odo + data.repeatDist : '' as const };
  return track({ ...g, records: g.records.map(x => (x.id === rec.id ? withRem(x, id) : x)), reminders: [...g.reminders, { id, vid, ...data, ...due, lastDone: rec.date, done: false }] }, by, vid, tx('added reminder "{title}" from "{title2}"', { title: data.title, title2: rec.title }));
}

export function setOdometer(g: Garage, vid: string, cur: number, add: string, reading: string, by: string | null, TODAY = today()): Garage {
  const fix = reading !== '' && reading != null, nx = fix ? +reading : cur + (+add || 0);
  if (nx <= cur) return g; // odometers only go up; old entries are corrected in History
  const vehicles = g.vehicles.map(v => (v.id === vid ? { ...v, odometer: nx, odoAt: TODAY, odoLog: [...(v.odoLog || []), { date: TODAY, odo: nx, src: fix ? 'correction' as const : 'reading' as const }] } : v));
  return track({ ...g, vehicles }, by, vid, tx('updated the odometer to {toLocaleString} {units} (+{toLocaleString2})', { toLocaleString: nx.toLocaleString(locale()), units: g.settings.units, toLocaleString2: (nx - cur).toLocaleString(locale()) }));
}

/** last: when each usual service was last done ('' = not given, skipped). unsure: start that reminder from today. */
export type LastSvc = { date: string; unsure: boolean };
export const SVC_TPL = ['Oil change', 'Air filter', 'Brake fluid change'] as const;
export type VehForm = { year: string; make: string; model: string; nickname: string; usage: Vehicle['usage']; plate: string; regoExpiry: string; insuranceRenewal?: string; odometer: string; purchasePrice: string; vin?: string; engine?: string; transmission?: string; fuelSystem?: string; driverSide?: Vehicle['driverSide']; last?: LastSvcs };
export type LastSvcs = Partial<Record<(typeof SVC_TPL)[number], LastSvc>>;
export const newVehForm = (): VehForm => ({ year: '', make: '', model: '', nickname: '', usage: 'weekend', plate: '', regoExpiry: '', insuranceRenewal: '', odometer: '', purchasePrice: '', last: {} });
/** Each last-service date seeds its reminder from that date; "Not sure" starts it from today, so it never shows years overdue. */
export function seedServices(g: Garage, vid: string, last: LastSvcs | undefined, TODAY = today()): Garage {
  const odo = +(g.vehicles.find(v => v.id === vid)?.odometer || 0);
  const seeded = SVC_TPL.flatMap(t => {
    const l = last?.[t], tp = TEMPLATES.find(x => x[0] === t);
    if (!tp || !l || (!l.unsure && !l.date)) return [];
    const from = l.unsure ? TODAY : l.date;
    return [{ ...templateRem(tp, vid, odo, g.settings.units, [], from), lastDone: from }];
  });
  return { ...g, reminders: [...g.reminders, ...seeded] };
}
export function addVehicle(g: Garage, f: VehForm, by: string | null, TODAY = today()): { g: Garage; id: string } {
  const id = 'v' + uid();
  const v: Vehicle = { id, year: +f.year, make: f.make.trim(), model: f.model.trim(), nickname: f.nickname.trim(), usage: f.usage || 'weekend', odometer: +f.odometer || 0, purchasePrice: +f.purchasePrice || 0, plate: f.plate.trim().toUpperCase(), regoExpiry: f.regoExpiry || '', regoTerm: 12, ...(f.insuranceRenewal ? { insuranceRenewal: f.insuranceRenewal } : {}), ...(f.driverSide ? { driverSide: f.driverSide } : {}),
    ...Object.fromEntries((['vin', 'engine', 'transmission', 'fuelSystem'] as const).filter(k => f[k]?.trim()).map(k => [k, k === 'vin' ? f[k]!.trim().toUpperCase() : f[k]!.trim()])) };
  const vehicles = [...g.vehicles, v];
  return { id, g: track({ ...seedServices({ ...g, vehicles, reminders: syncRego(vehicles, g.reminders) }, id, f.last, TODAY), boards: { ...g.boards, [id]: emptyBoard() }, notes: { ...g.notes, [id]: '' } }, by, id, tx('added {year} {make} {model} to the garage', { year: v.year, make: v.make, model: v.model })) };
}

// ---------- saved jobs ----------

/** What a reminder or saved job adds to a task just started from it: its description (after any the task has), labour, checklist and parts as Needed. */
export function applyJob(g: Garage, vid: string, id: string, r: Reminder): Garage {
  const hit = findCard(g, vid, id); if (!hit) return g;
  const t = hit.c, add = t.labour ? 0 : r.labour || 0;
  const card: Task = { ...t, note: [t.note, r.notes].filter(Boolean).join('\n\n'), labour: (t.labour || 0) + add, est: Math.round(((t.est || 0) + add) * 100) / 100,
    ...(!t.checklist?.length && r.checklist?.some(Boolean) ? { checklist: r.checklist.filter(Boolean).map(label => ({ id: uid(), label, result: null })) } : {}) };
  const took = takeFromShelf(g, schedParts(r, id).map(({ src, ...p }) => p)); // the task's own parts, not the app's
  const b = g.boards[vid];
  return { ...g, shelf: took.shelf, parts: [...g.parts, ...took.parts], boards: { ...g.boards, [vid]: { ...b, [hit.k]: b[hit.k].map(x => (x.id === id ? card : x)) } } };
}

/** Start a saved job: a new Backlog task in its lane with everything the job lists. pid: the new task's id. */
export function startJob(g: Garage, r: Reminder, by: string | null, pid: string, TODAY = today()): Garage {
  const g1 = g.boards[r.vid] ? g : { ...g, boards: { ...g.boards, [r.vid]: emptyBoard() } };
  const g2 = saveCard(g1, r.vid, { ...newCardForm('backlog'), pid, title: r.title, priority: r.priority || 'Medium', lane: r.lane || 'maintenance' }, by, TODAY);
  return applyJob(g2, r.vid, pid, r);
}

/** A task as a saved job: its title, description, labour, priority, checklist and parts (not labour lines), for starting again later. */
export function jobFromTask(g: Garage, vid: string, t: Pick<Task, 'title' | 'note' | 'priority' | 'lane' | 'checklist'> & { labour?: number }, cardId: string): Reminder {
  return { id: uid(), vid, title: t.title.trim(), dueDate: '', dueOdo: '', done: false, manual: true, notes: t.note || '', labour: t.labour || undefined, priority: t.priority !== 'Medium' ? t.priority : undefined, lane: t.lane,
    checklist: (t.checklist || []).map(stepText).filter(Boolean), parts: g.parts.filter(p => p.cardId === cardId && !isCost(p)).map(p => ({ name: p.name, partNo: p.partNo || '', qty: p.qty || 1, ...(p.unit ? { unit: p.unit } : {}) })) };
}

/** A task as the starting point of a new scheduled reminder: everything a saved job keeps, with no due date yet.
 *  A checklist and no parts makes it a check (reminders keep one or the other). */
export function remFormFromTask(g: Garage, vid: string, t: Parameters<typeof jobFromTask>[2], cardId: string): RemForm {
  const r = jobFromTask(g, vid, t, cardId), f = remEditForm({ ...r, manual: false });
  return { ...f, id: undefined, manual: false, isCheck: !!r.checklist?.length && !r.parts?.length };
}

// ---------- schedules on the board ----------

/** The card a schedule raises. by: null when the app raised it because it came due. */
export function schedCard(r: Reminder, by: string | null): Task {
  const type = remType(r);
  return { id: uid(), title: r.title, type: type === 'Service' ? 'General' : type === 'Insurance' ? 'Registration' : type, priority: r.priority || 'Medium', est: r.labour || 0, labour: r.labour || 0, note: r.notes || '', drive: 'N/A', lane: 'maintenance', scheduleId: r.id,
    checklist: r.checklist?.some(Boolean) ? r.checklist.filter(Boolean).map(label => ({ id: uid(), label, result: null })) : undefined, createdBy: by, createdAt: now(), activity: [ev(by ? tx('Started early from the “{title}” schedule', { title: r.title }) : tx('Raised by the “{title}” schedule', { title: r.title }), by)] };
}

/** The parts a schedule lists, as Needed parts on the card it raised. src 'schedule' marks them as the app's, so an unused card's can go with it. */
export const schedParts = (r: Reminder, cardId: string): Part[] =>
  (r.parts || []).map(p => ({ id: uid(), vid: r.vid, cardId, recId: null, name: p.name, partNo: p.partNo, vendor: '', qty: p.qty || 1, ...(p.unit ? { unit: p.unit } : {}), cost: '' as const, status: 'Needed' as const, url: '', at: now(), src: 'schedule' }));

/** A schedule's Needed parts that are on the shelf are taken from it as In stock, so the job doesn't send you shopping for them.
 * A spare matches by part number; without one on both, by name, when the spare fits any car or names this one. Only a whole quantity is taken. */
export function takeFromShelf(g: Garage, parts: Part[]): { shelf: ShelfItem[]; parts: Part[] } {
  let shelf = g.shelf || [];
  const low = (x?: string) => (x || '').trim().toLowerCase();
  const out = parts.map(p => {
    if (p.status !== 'Needed') return p;
    const v = g.vehicles.find(x => x.id === p.vid), car = [v?.nickname, v?.model, v?.make].map(low).filter(Boolean);
    const s = shelf.find(x => x.qty >= (p.qty || 1) && (low(x.partNo) && low(p.partNo) ? low(x.partNo) === low(p.partNo)
      : low(x.name) === low(p.name) && (!low(x.fits) || car.some(c => low(x.fits).includes(c)))));
    if (!s) return p;
    shelf = shelf.flatMap(x => (x.id !== s.id ? [x] : x.qty > (p.qty || 1) ? [{ ...x, qty: x.qty - (p.qty || 1) }] : []));
    return { ...p, status: 'In stock' as const, vendor: 'From the shelf', partNo: p.partNo || s.partNo, fromShelf: s.id };
  });
  return { shelf, parts: out };
}
/** Spares taken for a job that's gone unused go back on the shelf. */
function backToShelf(shelf: ShelfItem[], p: Part): ShelfItem[] {
  return shelf.some(x => x.id === p.fromShelf) ? shelf.map(x => (x.id === p.fromShelf ? { ...x, qty: x.qty + (p.qty || 1) } : x)) : [...shelf, { id: p.fromShelf!, name: p.name, partNo: p.partNo, qty: p.qty || 1, fits: '', at: now() }];
}

/** Keep To-do in step with reminders. Safe to run any time.
 * Raises a Backlog card for each schedule that's overdue or 90% through its interval and has no open card.
 * Clears Backlog / Up next cards whose schedule was deleted or completed, or isn't due any more (an app-raised card,
 * or one done since it was raised, e.g. from History). Cards someone has started stay put. */
export function raiseDue(g: Garage, TODAY = today()): Garage {
  const c = new Calc(g, TODAY);
  let boards = g.boards || {}, changed = false;
  const parts: Part[] = [], gone = new Set<string>();
  for (const v of g.vehicles || []) {
    if (v.sold) continue;
    const odo = c.stats(v).odo, b0 = boards[v.id] || emptyBoard();
    const due = (r: Reminder) => { if (r.manual) return false; const i = c.remInfo(r, odo); return i.rank === 0 || parseInt(i.pct) >= 90; };
    const stale = (t: Task) => {
      if (!t.scheduleId) return false;
      const r = (g.reminders || []).find(x => x.id === t.scheduleId);
      return !r || r.done || (!due(r) && (!t.createdBy || (!!r.lastDone && r.lastDone >= (t.createdAt || '').slice(0, 10))));
    };
    const b1 = { ...b0, backlog: b0.backlog.filter(t => !stale(t)), next: (b0.next || []).filter(t => !stale(t)) };
    [...b0.backlog, ...(b0.next || [])].forEach(t => { if (stale(t)) gone.add(t.id); });
    // Two devices can each raise the same due job before they sync: keep one. A copy someone has touched always stays.
    const untouched = (t: Task) => !!t.scheduleId && !t.createdBy && (t.activity || []).every(a => !a.by);
    const open = OPEN.flatMap(k => b1[k] || []), kept = new Set(open.filter(t => t.scheduleId && !untouched(t)).map(t => t.scheduleId));
    for (const t of [...b1.backlog, ...b1.next].filter(untouched).sort((x, y) => (x.createdAt || '').localeCompare(y.createdAt || '') || x.id.localeCompare(y.id))) {
      if (kept.has(t.scheduleId)) gone.add(t.id); else kept.add(t.scheduleId);
    }
    b1.backlog = b1.backlog.filter(t => !gone.has(t.id)); b1.next = b1.next.filter(t => !gone.has(t.id));
    const have = new Set(OPEN.flatMap(k => b1[k] || []).map(x => x.scheduleId).filter(Boolean));
    const add = (g.reminders || []).filter(r => r.vid === v.id && !r.done && !have.has(r.id) && due(r)).map(r => { const c = schedCard(r, null); parts.push(...schedParts(r, c.id)); return c; });
    if (!add.length && b1.backlog.length === b0.backlog.length && b1.next.length === (b0.next || []).length) continue;
    boards = { ...boards, [v.id]: { ...b1, backlog: [...add, ...b1.backlog] } }; changed = true;
  }
  if (!changed) return numberTasks(g);
  // A removed card's parts: the app's unordered ones go with it; anything bought stays, unlinked.
  let shelf = g.shelf || [];
  const kept = (g.parts || []).flatMap(p => {
    if (!p.cardId || !gone.has(p.cardId)) return [p];
    if (p.src === 'schedule' && p.status === 'In stock' && p.fromShelf) { shelf = backToShelf(shelf, p); return []; }
    return p.src === 'schedule' && p.status === 'Needed' ? [] : [{ ...p, cardId: null }];
  });
  const took = takeFromShelf({ ...g, shelf }, parts);
  return numberTasks({ ...g, boards, shelf: took.shelf, parts: parts.length || gone.size ? [...kept, ...took.parts] : g.parts });
}

/** An open task with parts costs what they cost, plus labour, however the parts were added. */
function costTasks(g: Garage): Garage {
  const own = new Set((g.parts || []).map(p => p.cardId));
  let boards = g.boards;
  for (const [vid, b] of Object.entries(g.boards || {})) for (const k of OPEN) {
    const l = b[k] || [], nl = l.map(t => { if (!own.has(t.id)) return t; const est = Math.round((partsTotal(g, t.id) + (+(t.labour || 0))) * 100) / 100; return est === t.est ? t : { ...t, est }; });
    if (nl.some((t, i) => t !== l[i])) boards = { ...boards, [vid]: { ...boards[vid], [k]: nl } };
  }
  return boards === g.boards ? g : { ...g, boards };
}

/** Every task gets a number once, from the garage's counter: #1, #2… Tasks from before numbers get theirs oldest first.
 * shortcut: two people adding a task at the same moment can both take the next number; the one created later is renumbered when the saves merge. */
export function numberTasks(g: Garage): Garage {
  g = costTasks(g);
  const all = Object.values(g.boards || {}).flatMap(b => Object.values(b).flat()) as Task[];
  const seen = new Set<number>(), fix = new Map<string, number>();
  let next = Math.max(+(g.settings?.taskSeq || 0) || 0, ...all.map(t => (Number.isInteger(t.num) ? t.num! : 0)));
  for (const t of [...all].sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || '') || a.id.localeCompare(b.id))) {
    if (Number.isInteger(t.num) && t.num! > 0 && !seen.has(t.num!)) seen.add(t.num!); else fix.set(t.id, ++next);
  }
  if (!fix.size) return g;
  const boards = Object.fromEntries(Object.entries(g.boards).map(([vid, b]) => [vid, Object.fromEntries(Object.entries(b).map(([k, l]) => [k, (l as Task[]).map(t => (fix.has(t.id) ? { ...t, num: fix.get(t.id) } : t))]))])) as Garage['boards'];
  return { ...g, boards, settings: { ...g.settings, taskSeq: next } };
}

/** Change one task wherever it is, in any car. */
function patchAny(g: Garage, id: string, fn: (t: Task) => Task): Garage {
  const hit = tasks(g).find(x => x.task.id === id); if (!hit) return g;
  const b = g.boards[hit.vid];
  return { ...g, boards: { ...g.boards, [hit.vid]: { ...b, [hit.col]: b[hit.col].map(t => (t.id === id ? fn(t) : t)) } } };
}

/** Link task `from` to task `to` (null kind: unlink them). One link per pair, kept on `from`; both tasks note it. */
export function setLink(g: Garage, from: string, to: string, kind: LinkKind | null, by: string | null): Garage {
  const all = tasks(g), a = all.find(x => x.task.id === from)?.task, b = all.find(x => x.task.id === to)?.task;
  if (!a || !b || from === to) return g;
  const old = (a.links || []).find(l => l.to === to) || (b.links || []).find(l => l.to === from);
  if (!kind && !old) return g;
  const name = (k: LinkKind, mine: boolean) => LINKS.find(x => x[0] === k)![mine ? 1 : 2].toLowerCase();
  const say = (t: Task, text: string) => ({ ...t, activity: [...(t.activity || []), ev(text, by)] });
  let out = patchAny(patchAny(g, from, t => ({ ...t, links: (t.links || []).filter(l => l.to !== to) })), to, t => ({ ...t, links: (t.links || []).filter(l => l.to !== from) }));
  if (kind) {
    out = patchAny(out, from, t => say({ ...t, links: [...(t.links || []), { to, kind }] }, `Linked: ${name(kind, true)} ${tnum(b)} ${b.title}`));
    out = patchAny(out, to, t => say(t, `Linked: ${name(kind, false)} ${tnum(a)} ${a.title}`));
  } else {
    out = patchAny(out, from, t => say(t, `Unlinked ${tnum(b)} ${b.title}`));
    out = patchAny(out, to, t => say(t, `Unlinked ${tnum(a)} ${a.title}`));
  }
  return out;
}

export type PaperKind = NonNullable<Vehicle['docs']>[0]['kind'];
/** Registration, roadworthy and insurance papers also go into the history, so each renewal's paperwork is kept; a purchase receipt stays a document only. */
const PAPER_REC: Partial<Record<PaperKind, [RecType, string]>> = { rego: ['Registration', 'Registration certificate'], rwc: ['Inspection', 'Roadworthy certificate'], insurance: ['Insurance', 'Insurance policy'] };
/** The car's current paperwork of this kind becomes the file(s) (the first is the document), and the history gets an entry holding them. Reminders and dates aren't touched. */
export function addPaperwork(g: Garage, vid: string, kind: PaperKind, files: FileRef[], by: string | null, TODAY = today(), label = ''): Garage {
  if (!files.length || !g.vehicles.some(v => v.id === vid)) return g;
  const vehicles = g.vehicles.map(v => (v.id === vid ? { ...v, docs: [...(v.docs || []).filter(d => d.kind !== kind), { ...files[0], kind }] } : v)), pr = PAPER_REC[kind];
  const records = pr ? [...g.records, { id: uid(), vid, type: pr[0], date: TODAY, odo: '' as const, title: pr[1], cost: null, notes: '', by, files }] : g.records;
  return track({ ...g, vehicles, records }, by, vid, tx('added the {toLowerCase}', { toLowerCase: (label || pr?.[1] || 'paperwork').toLowerCase() }));
}
/** #rego, #insurance or #roadworthy in an email's subject says what kind of paperwork it is. */
export const paperKind = (s: string): PaperKind | null => { const m = /(?:^|[^\w#&])#(rego|registration|insurance|rwc|roadworthy)(?!\w)/i.exec(s || ''); return m ? ({ rego: 'rego', registration: 'rego', insurance: 'insurance', rwc: 'rwc', roadworthy: 'rwc' } as const)[m[1].toLowerCase() as 'rego'] : null; };

/** An emailed-in message: its files go to the task the subject names (by number); or, tagged #rego, #insurance or #roadworthy, to the one car it can tell (the only car, or the plate in the subject) as paperwork; else to the paperwork inbox. */
export function fileMail(g: Garage, m: { by: string; subject: string; files: FileRef[] }, n: number | null): Garage {
  const hit = n == null ? null : tasks(g).find(x => x.task.num === n);
  if (hit) return patchAny(g, hit.task.id, t => ({ ...t, files: [...(t.files || []), ...m.files], activity: [...(t.activity || []), ev(tx('Emailed in: {x}', { x: m.subject || tx('(no subject)') }), m.by)] }));
  const kind = paperKind(m.subject), live = g.vehicles.filter(v => !v.sold), flat = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const car = kind && m.files.length ? (live.length === 1 ? live[0] : live.find(v => v.plate && flat(m.subject).includes(flat(v.plate)))) : undefined;
  if (kind && car) return addPaperwork(g, car.id, kind, m.files, m.by);
  return { ...g, inbox: [...(g.inbox || []), { id: uid(), at: now(), ...m, ...(kind ? { kind } : {}) }] };
}

/** File a paperwork-inbox item to a task, or to a new task on a car (pid: its id), and take it out of the inbox. */
export function fileInbox(g: Garage, itemId: string, to: { task: string } | { vid: string; pid: string } | { vid: string; paper: PaperKind }, by: string | null, TODAY = today()): Garage {
  const it = (g.inbox || []).find(x => x.id === itemId); if (!it) return g;
  if ('paper' in to) { const out = addPaperwork(g, to.vid, to.paper, it.files, by, TODAY); return out === g ? g : { ...out, inbox: (out.inbox || []).filter(x => x.id !== itemId) }; }
  const id = 'task' in to ? to.task : to.pid;
  if ('vid' in to) g = saveCard({ ...g, boards: { ...g.boards, [to.vid]: g.boards[to.vid] || emptyBoard() } }, to.vid, { ...newCardForm('backlog'), pid: to.pid, title: it.subject || 'Emailed paperwork' }, by, TODAY);
  const out = patchAny(g, id, t => ({ ...t, files: [...(t.files || []), ...it.files], activity: [...(t.activity || []), ev(tx('Filed from the paperwork inbox: {x}', { x: it.subject || tx('(no subject)') }), by)] }));
  return out === g ? g : { ...out, inbox: (out.inbox || []).filter(x => x.id !== itemId) };
}

/** A task's links seen from it: each other task, and how it relates. Links to deleted tasks are left out. */
export function linksOf(g: Garage, id: string) {
  const all = tasks(g), me = all.find(x => x.task.id === id)?.task;
  const mine = (me?.links || []).map(l => ({ l, other: all.find(x => x.task.id === l.to), label: LINKS.find(x => x[0] === l.kind)![1], from: id }));
  const theirs = all.flatMap(x => (x.task.links || []).filter(l => l.to === id).map(l => ({ l, other: x, label: LINKS.find(y => y[0] === l.kind)![2], from: x.task.id })));
  return [...mine, ...theirs].filter(x => x.other).map(x => ({ ...x, other: x.other! }));
}

/** Open sub-tasks and open jobs this one is blocked by, on the same car, that have steps: shown with its own in a combined checklist (#45). */
export const linkedSteps = (g: Garage, id: string, vid: string) => linksOf(g, id)
  .filter(x => x.other.vid === vid && x.other.col !== 'done' && x.other.task.checklist?.length && (x.l.kind === 'blockedBy' ? x.from === id : x.l.kind === 'parent' && x.from !== id))
  .map(x => x.other);

/** Ticks or unticks a step on another job, from the combined checklist. */
export const tickStep = (g: Garage, id: string, step: string, by: string | null): Garage => patchAny(g, id, t => {
  const s = t.checklist?.find(c => c.id === step); if (!s) return t;
  const on = s.result !== 'pass';
  return { ...t, checklist: t.checklist!.map(c => (c.id === step ? { ...c, result: on ? 'pass' : null } : c)), activity: [...(t.activity || []), ev(on ? `Ticked step “${s.label}”` : `Unticked step “${s.label}”`, by)] };
});

/** The open tasks this one is waiting on. */
export const blockers = (g: Garage, id: string) => linksOf(g, id).filter(x => x.l.kind === 'blockedBy' && x.from === id && x.other.col !== 'done').map(x => x.other.task);

const patchTask = (g: Garage, vid: string, id: string, fn: (t: Task) => Task | null): Garage => {
  const b = structuredClone(g.boards[vid]);
  (Object.keys(b) as Col[]).forEach(k => { b[k] = b[k].flatMap(t => (t.id === id ? (x => (x ? [x] : []))(fn(t)) : [t])); });
  return { ...g, boards: { ...g.boards, [vid]: b } };
};

/** Hide a schedule's card from Due now for a week. It stays on the board, so no new one is raised. */
export const snoozeCard = (g: Garage, vid: string, id: string, by: string | null, TODAY = today()): Garage =>
  patchTask(g, vid, id, t => ({ ...t, snoozedUntil: addDays(TODAY, 7), activity: [...(t.activity || []), ev(tx('Snoozed for 7 days'), by)] }));

/** Skip this time: the schedule moves on with nothing logged, and its card goes. */
export function skipCard(g: Garage, vid: string, id: string, by: string | null, TODAY = today()): Garage {
  const t = findCard(g, vid, id)?.c; if (!t?.scheduleId) return g;
  const v = g.vehicles.find(x => x.id === vid)!, odo = new Calc(g, TODAY).stats(v).odo;
  const out = patchTask({ ...g, reminders: g.reminders.map(r => (r.id === t.scheduleId ? rollReminder(r, TODAY, odo) : r)) }, vid, id, () => null);
  return track(out, by, vid, tx('skipped "{title}" this time', { title: t.title }));
}

/** Edit entry: link exactly `ids` to the entry (as installed), unlink the rest of its parts, and add `nps` as new installed parts. */
export function relinkParts(g: Garage, r: Rec, ids: string[], nps: NonNullable<RecForm['newParts']>, by: string | null): Part[] {
  const parts = g.parts.map(p => (ids.includes(p.id) ? { ...p, recId: r.id, status: 'Installed' as const } : p.recId === r.id ? { ...p, recId: undefined } : p));
  return [...parts, ...nps.map((n): Part => ({ id: uid(), vid: r.vid, cardId: r.cardId || null, recId: r.id, name: n.name, partNo: '', vendor: '', qty: 1, cost: +n.cost || 0, status: 'Installed', url: '', by: by || undefined, at: now() }))];
}

/** Log service for a card moving to Done: prefilled from the card, and from its schedule if it has one. Saving moves the card. */
export function logForm(g: Garage, vid: string, t: Task, odo: number, TODAY = today()): RecForm {
  const r = t.scheduleId ? g.reminders.find(x => x.id === t.scheduleId && !x.done) : undefined;
  const own = g.parts.filter(p => p.cardId === t.id && !p.recId), usedParts = own.filter(p => p.status !== 'Not used').map(p => p.id);
  // From the parts themselves: the saved estimate is stale when a part was added outside the task.
  const cost = own.length ? Math.round((partsTotal({ ...g, parts: own.filter(p => p.status !== 'Not used') }, t.id) + (+(t.labour || 0))) * 100) / 100 : t.est;
  const base: RecForm = r ? remForm(r, odo, TODAY) : { type: recTypeFor(t), title: t.title, fromReminder: '', date: TODAY, odo: String(odo), cost: '', gallons: '', notes: '', where: 'diy' };
  const checks = t.checklist?.length ? t.checklist.map(x => ({ text: stepText(x), done: x.result === 'pass', state: x.result || undefined, note: x.note })) : base.checks;
  const actions = (t.activity || []).filter(a => a.dtype === 'repair').map(a => a.text.trim()).filter(Boolean);
  return { ...base, ...(isMech(g, t.assignee) ? { by: t.assignee, where: 'shop' as const } : {}), title: r ? base.title : t.title, notMine: t.notMine, linkTask: t.id, usedParts, actions, cost: cost ? String(cost) : '', ...(t.labour ? { labour: String(t.labour) } : {}), checks, ...(base.isCheck && checks?.some(x => x.state === 'fail') ? { result: 'fail' as const } : {}) };
}

/** Puts a part from the car's parts list, or one of a spare from the shelf, on a task. */
export type BulkPatch = { lane?: Lane; type?: string; priority?: Task['priority']; effort?: Task['effort'] | '' };
/** The same change to several open tasks. An effort of '' puts it back to unknown. */
export function bulkEdit(g: Garage, vid: string, ids: string[], p: BulkPatch): Garage {
  const b = g.boards[vid]; if (!b || !ids.length) return g;
  const patch = { ...p, ...('effort' in p ? { effort: p.effort || undefined } : {}) } as Partial<Task>;
  return { ...g, boards: { ...g.boards, [vid]: { ...b, ...Object.fromEntries(OPEN.map(k => [k, (b[k] || []).map(t => (ids.includes(t.id) ? { ...t, ...patch } : t))])) } } };
}

const words = (s: string) => [...new Set(s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 2).map(w => w.replace(/s$/, '')))];
/** Whether a loose part looks like it's for a task: its part number is written there, or most of its name (two words or more) is. */
export function looksLike(p: Pick<Part, 'name' | 'partNo'>, text: string): boolean {
  const flat = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''), no = flat(p.partNo || '');
  if (no.length >= 5 && /\d/.test(no) && flat(text).includes(no)) return true;
  const name = words(p.name || ''), has = new Set(words(text)), hits = name.filter(w => has.has(w)).length;
  return hits >= 2 && hits / name.length >= 0.6;
}

export function addToTask(g: Garage, vid: string, cardId: string, pick: { part: string } | { spare: string }, by: string | null): Garage {
  if ('part' in pick) return { ...g, parts: g.parts.map(p => (p.id === pick.part ? { ...p, cardId } : p)) };
  const s = (g.shelf || []).find(x => x.id === pick.spare && x.qty >= 1);
  if (!s) return g;
  return { ...g, shelf: g.shelf.flatMap(x => (x.id !== s.id ? [x] : x.qty > 1 ? [{ ...x, qty: x.qty - 1 }] : [])),
    parts: [...g.parts, { id: uid(), vid, cardId, name: s.name, partNo: s.partNo || '', vendor: 'From the shelf', qty: 1, cost: '', status: 'In stock', url: '', by: by || undefined, at: now(), fromShelf: s.id }] };
}

/** What undoSave needs: the job as it was stored before an autosave, where it sat, and the change log's top line then. */
export type SaveSnap = { task: Task; col: Col; idx: number; logTop?: Garage['log'][number]; at: number };
export const snapSave = (g: Garage, vid: string, id: string): SaveSnap | null => { const f = findCard(g, vid, id); return f ? { task: structuredClone(f.c), col: f.k, idx: f.i, logTop: g.log[0], at: Date.now() } : null; };
/**
 * Undo one autosave: the job's details, column and place go back to the snapshot, and the feed and change-log
 * lines that save wrote come out. Notes, photos, files and parts added since stay as they are.
 */
export function undoSave(g: Garage, vid: string, id: string, s: SaveSnap, by: string | null): Garage {
  const cur = findCard(g, vid, id); if (!cur) return g;
  const p = s.task, keep = new Map((p.activity || []).map(a => [a.id, a]));
  // Drop events this person added since the save started; put back an entry that the save merged into.
  const activity = (cur.c.activity || []).filter(a => keep.has(a.id) || !(a.kind === 'event' && a.by === by && Date.parse(a.at || '') >= s.at - 1000)).map(a => (a.kind === 'event' && keep.has(a.id) ? keep.get(a.id)! : a));
  const card: Task = { ...cur.c, title: p.title, type: p.type, priority: p.priority, labour: p.labour, est: Math.round((cur.c.est - (cur.c.labour || 0) + (p.labour || 0)) * 100) / 100, notMine: p.notMine, note: p.note, drive: p.drive, effort: p.effort, assignee: p.assignee, due: p.due, lane: p.lane, checklist: p.checklist, activity };
  const b = structuredClone(g.boards[vid]);
  b[cur.k] = b[cur.k].filter(x => x.id !== id);
  b[s.col].splice(Math.min(s.idx, b[s.col].length), 0, card);
  const tail = `"${cur.c.title}"`, mine = (e: Garage['log'][number]) => e.by === by && e.vid === vid && Date.parse(e.at) >= s.at - 1000 && e.text.includes(tail);
  const log = g.log.filter(e => !mine(e));
  if (s.logTop && !log.some(e => e.id === s.logTop!.id)) log.unshift(s.logTop);
  return { ...g, boards: { ...g.boards, [vid]: b }, log };
}

// shortcut: keyword match from a schedule's title to an area; falls back to General.
const AREA_KW: [RegExp, string][] = [[/brake/i, 'Brakes'], [/tyre|tire|wheel|rotat|align/i, 'Wheels & tyres'], [/coolant|radiator|thermostat/i, 'Cooling'], [/oil|filter|spark|belt|engine/i, 'Engine'], [/fuel|intake|air filter/i, 'Fuel & intake'], [/clutch|gearbox|diff|transmission/i, 'Drivetrain'], [/batter|light|electr/i, 'Electrical'], [/exhaust/i, 'Exhaust'], [/suspension|steer|shock|bushing|control arm/i, 'Suspension & steering']];
export const areaFor = (t: string) => AREA_KW.find(([re]) => re.test(t))?.[1] || 'General';

/** Adds a job Ask AI suggested to Backlog, with the photos it was asked about and the chat as its first entry. id: the new task's. */
export function jobFromAi(g: Garage, vid: string, id: string, j: AiJob, photos: NonNullable<Task['photos']>, chat: NonNullable<Activity['chat']>, by: string, TODAY = today()): Garage {
  // A lane hidden on this car's board would hide the job too.
  const lanes = g.vehicles.find(v => v.id === vid)?.lanes, lane = [j.lane, 'repairs', 'maintenance', 'mods'].find(l => !lanes?.[l as Lane]?.hidden) as Lane | undefined;
  const entry: Activity = { ...ev(chat[0]?.text || '', by, 'note'), dtype: 'ai', chat, chatAt: now(), summed: false };
  return saveCard(g, vid, { ...newCardForm('backlog'), pid: id, title: j.title, lane: lane || j.lane, type: areaFor(j.title), priority: j.priority, note: j.note, assignee: by, photos, activity: [entry] }, by, TODAY);
}
