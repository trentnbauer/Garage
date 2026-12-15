import { NotMine } from './Dialog.tsx';
import { Assignee } from './Assignee.tsx';
import { Lookup } from './Lookup.tsx';
import { LinkText } from './LinkText.tsx';
import { mentions, tasks } from '../lib/mentions';
import { receiptItems, type ReceiptItem } from '../lib/receipt';
import { type FormEvent, lazy, type ReactNode, Suspense, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { Nav } from '../App.tsx';
import {
  type PaperKind, cardForm, remFormFromTask, addVehicle, relinkParts, type CardForm, setLink, linksOf, linkReminder, schedParts, takeFromShelf, newRemForm, remEditForm, rollReminder, deleteCard, ev, logCost, logForm, schedCard, skipCard, snoozeCard, newVehForm, partsTotal, type RecForm, type RemForm, saveCard, saveRecord, saveReminder, setOdometer, setPartStatus, setLastDone, remForm, TPL0, track, type VehForm, linkBack, SVC_TPL, fileInbox, startJob, jobFromTask,
} from '../lib/actions.ts';
import { type Manual, type Tool, COSTNAME, costKind, type CostKind, people, person, type Activity, addMonths, AREAS, areaOf, type Calc, type CheckItem, fmtEvery, fmtMonths, type Garage, type Lane, laneOf, type Task, type DType, type Fault, parseTest, type Col, COLNAME, COLS, days, dist as fmtDist, type Reminder, type RemPart, remHistory, fmtQty, toQty, UNITS, unitsOn, DRIVE, type Drive, fdate, fillCheck, isCost, fluidRows, FUELS, lastGrade, nextDue, type Part, PCOL, PRIO, PSTAT, type Rec, type RecType, recRems, RTYPES, syncRego, TCOL, tint, today, uid, type User, type Vehicle, manualName, emptyBoard, OPEN, LINKS, type LinkKind, tnum, type FileRef, type InboxItem } from '../lib/model.ts';
import type { Store } from '../lib/store.ts';
import { dataUrl, isAudio, isVideo, shrink, upload } from '../lib/files.ts';
import { AskAI } from './AskAI.tsx';
const Whiteboard = lazy(() => import('./Whiteboard.tsx')); // Excalidraw is big: load it when a whiteboard opens
import { AI0, type AiAction, aiData, isSmall } from '../lib/ai.ts';
import { fileToWorkshop, guessAs, lowStock, parseReceiptTidy, type ReceiptAs, type ReceiptLine, receiptTidyPrompt, wantTool } from '../lib/workshop.ts';
import { askParts, findPages, manualRefs, pagesOf, type PartIdea } from '../lib/manual.ts';
import { NewTask } from './NewTask.tsx';
import { FuelDialog } from './FuelDialog.tsx';
import { PhotoGrid, VideoThumb } from './PhotoGrid.tsx';
import { DateField, Stepped } from './Stepped.tsx';
import { LANES, laneName } from '../screens/Lanes.tsx';
import { Seg, Toggle } from '../screens/Settings.tsx';
import { Icon, type IconName } from './icons.tsx';

export type OdoForm = { cur: number; add: string; reading: string; fix: boolean };
export type Dlg =
  | { kind: 'record'; vid: string; form: RecForm; pick?: boolean }
  | { kind: 'card'; vid: string; form: CardForm; receipt?: FileRef } // receipt: an attached file to read for parts as the task opens
  | { kind: 'newtask'; vid: string; pick?: boolean; rem?: string } // pick: ask which car first. rem: a due reminder being marked done
  | { kind: 'reminder'; vid: string; form: RemForm }
  | { kind: 'odo'; vid: string; form: OdoForm; pick?: boolean }
  | { kind: 'vehicle'; form: VehForm }
  | { kind: 'entry'; vid: string; id: string; edit?: boolean }
  | { kind: 'part'; vid: string; form: PartForm }
  | { kind: 'sell'; vid: string; form: { date: string; price: string; to: string } }
  | { kind: 'shop'; cardId?: string }
  | { kind: 'inbox' };
export type PartForm = { id?: string; kind: 'part' | CostKind; name: string; partNo: string; vendor: string; qty: string; unit: string; cost: string; status: (typeof PSTAT)[number]; cardId: string; url: string };

export const blankRecord = (calc: Calc, vid: string, pre: Partial<RecForm> = {}): RecForm => {
  const v = calc.g.vehicles.find(x => x.id === vid)!;
  return { type: 'Service', date: today(), title: '', odo: String(calc.stats(v).odo), cost: '', gallons: '', notes: '', where: 'diy', fromReminder: '', ...pre };
};
/** Start a saved job as a new Backlog task and open it. */
export function startSaved(calc: Calc, store: Store, nav: Nav, me: User, r: Reminder) {
  const pid = uid(), out = startJob(calc.g, r, me.id, pid, calc.TODAY), hit = tasks(out).find(x => x.task.id === pid);
  store.update(g2 => startJob(g2, r, me.id, pid, calc.TODAY));
  if (hit) nav.open({ kind: 'card', vid: hit.vid, form: cardForm(hit.task, hit.col, hit.i) });
}
/** Open a schedule's card on To-do. A schedule that isn't due yet has no card; with add, one is put in Backlog now. */
export function openSchedule(g: Garage, nav: Nav, vid: string, r: Reminder, add?: (fn: (g: Garage) => Garage) => void) {
  const b = g.boards[vid] || emptyBoard();
  let hit = OPEN.flatMap(k => b[k].map((c, i) => ({ c, k, i }))).find(x => x.c.scheduleId === r.id);
  if (!hit) { if (!add) return; const c = schedCard(r, null); add(g2 => ({ ...g2, ...(t => ({ shelf: t.shelf, parts: [...g2.parts, ...t.parts] }))(takeFromShelf(g2, schedParts(r, c.id))), boards: { ...g2.boards, [vid]: { ...(g2.boards[vid] || b), backlog: [c, ...(g2.boards[vid] || b).backlog] } } })); hit = { c, k: 'backlog', i: 0 }; }
  nav.go({ view: 'car', activeId: vid, sec: 'board' });
  nav.open({ kind: 'card', vid, form: cardForm(hit.c, hit.k, hit.i) });
}
export const fuelRecord = (calc: Calc, vid: string): RecForm => blankRecord(calc, vid, { type: 'Fuel', title: lastGrade(calc.g, vid), fuelMode: true, partial: false, odo: '' });
/** For Add fill-up from Home: the daily driver, else the car fuelled most recently. Sold cars are left out. */
export const fuelCar = (calc: Calc) => {
  const live = calc.g.vehicles.filter(v => !v.sold), last = calc.g.records.filter(r => r.type === 'Fuel' && live.some(v => v.id === r.vid)).sort((a, b) => b.date.localeCompare(a.date))[0];
  return (live.find(v => v.usage === 'daily') || live.find(v => v.id === last?.vid) || live[0])?.id;
};
export const odoForm = (calc: Calc, vid: string): OdoForm => ({ cur: calc.stats(calc.g.vehicles.find(v => v.id === vid)!).odo, add: '', reading: '', fix: false });
export const vehicleForm = newVehForm;

// ---------- shared bits ----------
const L = ({ label, full, children }: { label: ReactNode; full?: boolean; children: ReactNode }) => (
  <label style={{ display: 'flex', flexDirection: 'column', gap: 6, ...(full ? { gridColumn: '1/-1' } : {}) }}><span className="label">{label}</span>{children}</label>
);
const mono = { fontFamily: 'var(--mono)' };
const sel = { padding: '0 10px' };
const Grid = ({ children, cols = 'minmax(0,1fr) minmax(0,1fr)', end }: { children: ReactNode; cols?: string; end?: boolean }) => <div style={{ display: 'grid', gridTemplateColumns: cols, gap: 12, alignItems: end ? 'end' : undefined }}>{children}</div>;
const Head = ({ label, count }: { label: string; count?: string }) => <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}><span className="label">{label}</span><span className="mono mut" style={{ fontSize: 11 }}>{count}</span></div>;

/** Dialog frame: Esc closes; clicking outside saves if something changed and the form is complete, else closes. */
// bare: no padding, `head` replaces the title row and the CTA goes last, so the dialog can lay out full-bleed panes.
function Shell({ title, byLine, width = 520, narrow, onClose, onSave, dirty, valid, cta, footer, children, head, bare, after, ctaOff, full, noCta }: {
  title: string; byLine?: string; width?: number; narrow: boolean; onClose: () => void; onSave: () => void; dirty: boolean; valid: boolean; cta: string; footer?: ReactNode; children: ReactNode; head?: ReactNode; bare?: boolean;
  after?: ReactNode; ctaOff?: boolean; full?: boolean; noCta?: boolean; // after: buttons after the save button. ctaOff: save is the secondary button.
}) {
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [onClose]);
  const submit = (e: FormEvent) => { e.preventDefault(); onSave(); };
  return (
    <div onClick={() => { if (!dirty) onClose(); }} style={{ position: 'fixed', inset: 0, zIndex: 50, background: 'rgba(0,0,0,.6)', display: 'flex', alignItems: narrow ? 'flex-end' : 'center', justifyContent: 'center', padding: narrow ? 0 : 16 }}>
      <form role="dialog" aria-modal="true" aria-label={title} onClick={e => e.stopPropagation()} onSubmit={submit}
        style={{ width: `min(${width}px,100%)`, maxHeight: full ? 'none' : narrow ? '94vh' : '90vh', height: full ? '100%' : undefined, overflow: 'auto', background: 'var(--card)', border: full ? 0 : '1px solid var(--line2)', borderRadius: full ? 0 : narrow ? '22px 22px 0 0' : 22, padding: bare ? 0 : narrow ? '18px 16px calc(18px + env(safe-area-inset-bottom))' : 22, display: 'flex', flexDirection: 'column', gap: bare ? 0 : 16, boxShadow: 'var(--shadow)' }}>
        {head || <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}><span style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 24 }}>{title}</span>{byLine && <span style={{ fontSize: 12, color: 'var(--mut)' }}>{byLine}</span>}</div>
          <button type="button" className="plain icon-btn" onClick={onClose} title="Close" aria-label="Close"><Icon n="x" /></button>
        </div>}
        {children}
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', position: 'sticky', bottom: bare ? 0 : narrow ? -18 : -22, margin: bare ? 0 : narrow ? '0 -16px -18px' : '0 -22px -22px', padding: narrow ? '14px 16px calc(14px + env(safe-area-inset-bottom))' : '14px 22px', background: 'var(--card)', borderTop: '1px solid var(--line)', zIndex: 3, ...(full ? { marginTop: 'auto' } : {}) }}>
          {!bare && <button type="submit" className="btn-p" style={{ height: 40, padding: '0 20px' }}>{cta}</button>}
          {footer}
          {bare && !noCta && <button type="submit" className={ctaOff ? 'btn' : 'btn-p'} style={{ height: 44, padding: '0 22px', fontSize: 14, boxSizing: ctaOff ? 'border-box' : undefined }}>{cta}</button>}
          {after}
        </div>
      </form>
    </div>
  );
}
const Cancel = ({ onClick }: { onClick: () => void }) => <button type="button" className="btn" onClick={onClick} style={{ height: 40, padding: '0 18px', fontSize: 14 }}>Cancel</button>;
/** Reveals a dialog's rarely used fields; sub says what's behind it. */
const MoreLink = ({ onClick, children, sub }: { onClick: () => void; children: ReactNode; sub?: string }) => <button type="button" className="plain" onClick={onClick} style={{ alignSelf: 'flex-start', textAlign: 'left', fontSize: 14, lineHeight: 1.45, color: 'var(--acc)' }}>+ {children}{sub && <span style={{ fontSize: 12, color: 'var(--mut)' }}> · {sub}</span>}</button>;
/** ⋯ in a dialog footer, holding its rarely used actions. Items: [label, action, destructive]. */
/** left: the button sits at the left of its row, so the menu opens rightwards and isn't cut off. */
function Dots({ items, left }: { items: [string, () => void, boolean?][]; left?: boolean }) {
  const [open, setOpen] = useState(false);
  return <span style={{ position: 'relative', marginLeft: 'auto' }}>
    <button type="button" className="btn" aria-label="More actions" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)} style={{ height: 40, width: 40, padding: 0, justifyContent: 'center', fontSize: 18, lineHeight: 1 }}>⋯</button>
    {open && <div role="menu" style={{ position: 'absolute', [left ? 'left' : 'right']: 0, bottom: 48, zIndex: 5, minWidth: 180, padding: '6px 0', borderRadius: 12, background: 'var(--card2)', border: '1px solid var(--line2)', boxShadow: '0 12px 30px rgba(0,0,0,.5)' }}>
      {items.map(([l, fn, del]) => <button key={l} type="button" role="menuitem" className="plain hov" onClick={() => { setOpen(false); fn(); }} style={{ display: 'block', width: '100%', textAlign: 'left', padding: '10px 14px', fontSize: 14, color: del ? 'var(--down)' : 'var(--fg)' }}>{l}</button>)}
    </div>}
  </span>;
}
const DelLink = ({ onClick, children }: { onClick: () => void; children: ReactNode }) => <button type="button" className="plain" onClick={onClick} style={{ marginLeft: 'auto', color: 'var(--down)', fontSize: 13 }}>{children}</button>;

// close = cancel (undoes parts added to an unsaved task); done = saved.
type P<D> = { d: D; set: (d: D) => void; calc: Calc; store: Store; me: User; nav: Nav; narrow: boolean; close: () => void; done: () => void; dirty: boolean };

/** What a run of folded updates was about: "type, estimate, assignee, 3 part statuses". */
export function foldSum(as: Activity[]) {
  const n: Record<string, number> = {};
  as.forEach(a => { const t = a.text, k = /part|install|order/i.test(t) ? 'part status' : /^Moved/.test(t) ? 'move' : /assign/i.test(t) ? 'assignee' : /estimate|cost|labour/i.test(t) ? 'estimate' : /type|area/i.test(t) ? 'type' : /photo/i.test(t) ? 'photo' : 'edit'; n[k] = (n[k] || 0) + 1; });
  return Object.entries(n).map(([k, c]) => (c > 1 ? `${c} ${k === 'part status' ? 'part statuses' : k + 's'}` : k)).join(', ');
}

// ---------- Log service / Add fill-up / mark done ----------

function RecordDialog({ d, set, calc, store, me, nav, narrow, close, dirty }: P<Extract<Dlg, { kind: 'record' }>>) {
  const g = calc.g, u = calc.u, f = d.form, vid = d.vid, vol = u === 'km' ? 'L' : 'gal', cur = calc.cur, pu = g.settings.fuelCents ? '¢' : cur;
  // Opened by marking a task done: the task and its reminder are known, so start with just date, odometer and cost.
  const [fromTask] = useState(!!f.linkTask && !f.fuelMode && !f.isCheck), [more, setMore] = useState(!fromTask), quick = !more;
  const v = g.vehicles.find(x => x.id === vid)!, odo = calc.stats(v).odo;
  const fail = !!f.isCheck && f.result === 'fail';
  const up = (p: Partial<RecForm>) => set({ ...d, form: { ...f, ...p } });
  const autoCost = !f.fuelMode && !f.costTouched ? logCost(g, f) : 0, lb = +(f.labour || 0);
  const costShown = autoCost > 0 ? String(autoCost) : f.cost;
  const rem = f.fromReminder ? g.reminders.find(r => r.id === f.fromReminder) : undefined;
  let banner = '';
  if (rem) {
    if (rem.auto === 'rego') banner = v.regoExpiry ? `Renews rego. New expiry ${fdate(addMonths(v.regoExpiry, +(v.regoTerm || 12)))} — the reminder moves with it.` : '';
    else {
      const bits = [rem.repeatDays && f.date ? fdate(nextDue(f.date, +rem.repeatDays)) : '', rem.repeatDist && f.odo ? `${(+f.odo + +rem.repeatDist).toLocaleString()} ${u}` : ''].filter(Boolean);
      banner = (bits.length ? `Completes “${rem.title}”. Next due ${bits.join(' or ')}${rem.repeatFrom === 'fixed' ? ' (fixed schedule)' : ''}.` : `Completes “${rem.title}”. It's a one-off, so it moves to Completed.`) + (rem.notes ? ' Note: ' + rem.notes : '');
    }
  }
  const tpl = f.tpl || TPL0;
  const showLinks = !f.fuelMode && !f.isCheck && !f.fromCard;
  const c = +f.cost || 0, gal = +(f.gallons || 0), ppu = +(f.ppu || 0) / (g.settings.fuelCents ? 100 : 1), byPpu = f.fuelBy === 'ppu';
  const calcTxt = byPpu ? (ppu && c ? `= ${(c / ppu).toFixed(2)} ${vol} added` : 'Enter cost and price to work out the amount') : gal && c ? `= ${calc.ppu(c / gal)} per ${vol}` : `Enter cost and ${vol} to see ${pu}/${vol}`;

  // Fill-ups: this fill's economy against the car's usual, instead of asking up front about partial or missed fills.
  const eu = u === 'km' ? 'L/100km' : 'mpg', econTxt = (e: number) => (u === 'km' ? 100 / e : e).toFixed(1);
  const litres = byPpu ? (ppu ? c / ppu : 0) : gal;
  const chk = f.fuelMode ? fillCheck(g, vid, +f.odo || 0, litres, u) : null;
  // Not a full tank unless ticked; a likely missed fill-up is still flagged.
  const fillAs = f.fillAs || (chk?.verdict === 'missed' ? 'missed' : 'partial');
  const tankCap = fluidRows(v.specs)[0].capacity || '';
  const lastFill = g.records.filter(r => r.vid === vid && r.type === 'Fuel').sort((a, b) => b.date.localeCompare(a.date))[0];
  const ago = (d: string) => { const n = days(d, calc.TODAY); return n <= 0 ? 'today' : n === 1 ? 'yesterday' : n + ' days ago'; };
  const live = g.vehicles.filter(x => !x.sold), pickCar = (id: string) => set({ ...d, vid: id, form: { ...f, title: lastGrade(g, id), fillAs: undefined } });

  // Scan: a photo of the pump or receipt fills cost, amount and grade. Read in the browser; AI tries when that can't find them.
  const [scan, setScan] = useState<{ busy?: boolean; ok?: boolean; msg: string } | null>(null);
  const scanPhoto = async (file: File) => {
    setScan({ busy: true, msg: 'Reading the photo…' });
    const { ocrImage } = await import('../lib/receipt.ts'), { parseFuel, askFuel, toForm } = await import('../lib/fuelscan.ts');
    const text = await ocrImage(file).catch(() => '');
    let s = parseFuel(text), aiErr = '';
    if (!(s.total && s.volume) && g.ai?.enabled) {
      setScan({ busy: true, msg: 'Couldn’t read it all. Asking AI…' });
      try { const a = await askFuel(store.ai, text, await shrink(file, 1280, 0.8).then(dataUrl)); s = { ...a, ...Object.fromEntries(Object.entries(s).filter(([, x]) => x)) }; }
      catch (e) { aiErr = (e as Error).message; }
    }
    s = toForm(s, u);
    const p: Partial<RecForm> = {};
    if (s.total) Object.assign(p, { cost: String(s.total) });
    if (s.volume) Object.assign(p, { gallons: String(s.volume), fuelBy: 'vol' });
    else if (s.ppu) Object.assign(p, { ppu: String(g.settings.fuelCents ? Math.round(s.ppu * 1000) / 10 : s.ppu), fuelBy: 'ppu' });
    if (s.grade) p.title = s.grade;
    const got = [s.total ? calc.money(s.total, true) : '', s.volume ? `${s.volume} ${vol}` : s.ppu ? `${calc.ppu(s.ppu)}/${vol}` : '', s.grade || ''].filter(Boolean);
    if (Object.keys(p).length) up(p);
    setScan(got.length
      ? { ok: true, msg: `Filled from the photo${s.ai ? ' by AI' : ''}: ${got.join(' · ')}. Check them before saving.${s.other ? ` The receipt is in ${s.other === 'L' ? 'litres' : 'gallons'} but this garage counts in ${vol === 'L' ? 'litres' : 'gallons'}, so enter the volume yourself: Garage doesn’t convert.` : ''}` }
      : { msg: aiErr ? `Couldn’t read the amounts, and AI couldn’t either: ${aiErr}` : `Couldn’t read the amounts from that photo.${g.ai?.enabled ? '' : ' With AI help on, AI can try.'} Try a sharper, straight-on photo, or enter them.` });
  };
  const save = () => {
    if (f.checks?.length) {
      const left = f.checks.filter(x => !(x.state || x.done)).length;
      if (left && !(d as { confirmed?: boolean }).confirmed) {
        nav.ask({ title: 'Save with unticked checks?', body: `${left} of ${f.checks.length} checklist items aren't ticked. They'll be saved as not done.`, label: 'Save anyway', fn: () => finish() });
        return;
      }
    }
    finish();
  };
  const finish = () => {
    const r = saveRecord(g, vid, f.fuelMode ? { ...f, ppu: String(ppu), partial: fillAs === 'partial', missed: fillAs === 'missed' } : f, me.id, calc.TODAY);
    if ('odoErr' in r) { up({ odoErr: r.odoErr } as Partial<RecForm>); return; }
    store.update(() => r.g); close();
  };
  const odoErr = (f as { odoErr?: string }).odoErr;

  const ids = f.usedParts || [], nps = f.newParts || [], usedN = ids.length + nps.length, usedTotal = logCost(g, { ...f, labour: '' });
  const showUsed = !f.fuelMode;

  const title = f.fuelMode ? 'Add fill-up' : f.isCheck ? f.passTitle || 'Check' : quick ? f.title || 'Mark done' : 'Log service';
  const cta = f.fuelMode ? 'Save fill-up' : f.isCheck ? (fail ? 'Log check' : 'Log pass') : fromTask ? 'Mark done' : 'Save entry';
  const valid = f.fuelMode ? !!(+f.cost || gal || ppu) : !!f.title.trim();

  return (
    <Shell title={title} byLine={f.fuelMode && !d.pick ? [v.nickname || v.model, v.plate].filter(Boolean).join(' · ') : quick ? 'Mark done' : undefined} narrow={narrow} onClose={close} onSave={save} dirty={dirty} valid={valid} cta={cta}
      footer={<><Cancel onClick={close} />{f.type === 'Fuel' && <span className="mono" style={{ marginLeft: 'auto', textAlign: 'right', fontSize: 13, fontWeight: 600, color: (byPpu ? ppu && c : gal && c) ? 'var(--warn)' : 'var(--mut)' }}>{calcTxt}</span>}</>}>
      {f.isCheck && !f.checks?.length && <>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          {(['pass', 'fail'] as const).map(k => { const on = f.result === k, col = k === 'pass' ? 'var(--up)' : 'var(--down)'; return (
            <button key={k} type="button" className="plain" onClick={() => up({ result: k, title: f.passTitle || f.title })}
              style={{ height: 56, borderRadius: 14, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, fontSize: 16, fontWeight: 700, border: `2px solid ${on ? col : 'var(--line2)'}`, background: on ? (k === 'pass' ? 'rgba(63,207,142,.14)' : 'rgba(242,104,95,.14)') : 'transparent', color: on ? col : 'var(--mut)' }}>
              <Icon n={k === 'pass' ? 'check' : 'x'} s={18} w={2.4} />{k === 'pass' ? 'Pass' : 'Fail'}</button>); })}
        </div>
        <span style={{ fontSize: 12, color: 'var(--mut)' }}>{fail ? 'Logs the check and schedules the next one, and adds a high-priority fix to the Backlog.' : 'Logs the check in service history and schedules the next one.'}</span>
      </>}
      {d.pick && <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <span className="label">Which car?</span>
        {live.length > 4
          ? <select className="field" aria-label="Which car?" style={sel} value={vid} onChange={e => pickCar(e.target.value)}>{live.map(x => <option key={x.id} value={x.id}>{(x.nickname || x.model) + (x.plate ? ' · ' + x.plate : '')}</option>)}</select>
          : <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,minmax(0,1fr))', gap: 8 }}>
            {live.map(x => { const on = x.id === vid; return (
              <button key={x.id} type="button" className="plain" aria-pressed={on} onClick={() => pickCar(x.id)} style={{ padding: '10px 12px', borderRadius: 12, border: `2px solid ${on ? 'var(--warn)' : 'var(--line2)'}`, background: on ? '#e8b04b1a' : 'transparent', display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
                <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}><span style={{ fontSize: 14, fontWeight: 600, color: on ? 'var(--warn)' : undefined, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{x.nickname || x.model}</span>{x.plate && <span className="mono" style={{ fontSize: 10, fontWeight: 700, padding: '2px 6px', borderRadius: 5, background: 'var(--fg)', color: 'var(--bg)', flex: 'none' }}>{x.plate}</span>}</span>
                <span className="mono" style={{ fontSize: 11, color: 'var(--mut)' }}>{calc.dist(calc.stats(x).odo)}</span>
              </button>); })}
          </div>}
        <span style={{ fontSize: 12, color: 'var(--mut)' }}>{(v.usage === 'daily' ? 'Your daily · ' : '') + (lastFill ? 'last filled ' + ago(lastFill.date) : 'no fill-ups yet').replace(/^./, m => (v.usage === 'daily' ? m : m.toUpperCase()))}</span>
      </div>}
      {banner && <div role="status" style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '12px 14px', borderRadius: 12, background: 'rgba(63,207,142,.1)', color: 'var(--up)', fontSize: 13, lineHeight: 1.45 }}><Icon n="check" s={16} style={{ flex: 'none', marginTop: 1 }} /><span>{banner}</span></div>}

      {f.fuelMode && <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <label className="btn" style={{ alignSelf: 'flex-start', height: 38, padding: '0 14px', fontSize: 14, display: 'flex', alignItems: 'center', gap: 8, cursor: scan?.busy ? 'progress' : 'pointer' }}>
          <Icon n="camera" s={16} />{scan?.busy ? 'Reading…' : 'Scan pump or receipt'}
          <input type="file" accept="image/*" capture="environment" disabled={scan?.busy} onChange={e => { const fl = e.target.files?.[0]; e.target.value = ''; if (fl) void scanPhoto(fl); }} style={{ display: 'none' }} />
        </label>
        {scan && <span role="status" style={{ fontSize: 12, lineHeight: 1.45, color: scan.busy ? 'var(--mut)' : scan.ok ? 'var(--up)' : 'var(--down)' }}>{scan.msg}</span>}
      </div>}
      <Grid end>
        {!f.fuelMode && !quick && <L label="Type"><select className="field" style={sel} value={f.type} onChange={e => up({ type: e.target.value as RecForm['type'] })}><option>Service</option><option>Repair</option><option>Inspection</option><option value="Upgrade">Update / Modification</option><option>Registration</option><option>Insurance</option><option>Other</option></select></L>}
        <L label="Date"><input className="field" type="date" value={f.date} onChange={e => up({ date: e.target.value })} /></L>
        {!f.fuelMode && !quick && <L label="Description" full><input className="field" required placeholder="Oil and filter change" value={f.title} onChange={e => up({ title: e.target.value })} /></L>}
        {tpl.odo !== false && <L label={`Odometer (${u})`}>
          <input className="field" aria-label={`Odometer (${u})`} type="number" style={mono} placeholder={f.fuelMode ? 'Last: ' + calc.dist(odo) : ''} value={f.odo} onChange={e => up({ odo: e.target.value, odoErr: '' } as Partial<RecForm>)} />
          {odoErr && <span role="alert" style={{ fontSize: 12, color: 'var(--down)' }}>{odoErr}</span>}
        </L>}
        {tpl.cost !== false && <L label="Cost">
          <input className="field" aria-label="Cost" type="number" step="0.01" style={mono} value={costShown} onChange={e => up({ cost: e.target.value, costTouched: e.target.value !== '' })} />
          {autoCost > 0 && <span style={{ fontSize: 12, color: 'var(--mut)', textTransform: 'none', letterSpacing: 0, fontFamily: 'Geist, sans-serif' }}>Parts {calc.money(autoCost - lb, true)} + labour {calc.money(lb, true)}. Type over it to set your own.</span>}
        </L>}
        {!f.fuelMode && f.type !== 'Fuel' && <div style={{ gridColumn: '1/-1' }}><NotMine on={f.notMine} set={v => up({ notMine: v })} /></div>}
        {f.type === 'Fuel' && <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
            <span className="label">{byPpu ? `Price per ${vol} (${pu})` : `Fuel added (${vol})`}</span>
            <div role="tablist" style={{ display: 'flex', gap: 2, padding: 2, background: 'var(--card2)', borderRadius: 8 }}>
              {([['vol', vol + ' added'], ['ppu', pu + '/' + vol]] as const).map(([k, l]) => { const on = (f.fuelBy || 'vol') === k; return <button key={k} type="button" role="tab" aria-selected={on} className="plain mono" onClick={() => up({ fuelBy: k })} style={{ padding: '2px 8px', borderRadius: 6, fontSize: 11, background: on ? 'var(--acc)' : 'transparent', color: on ? 'var(--accfg)' : 'var(--mut)' }}>{l}</button>; })}
            </div>
          </div>
          {byPpu ? <input className="field" aria-label={`Price per ${vol}`} type="number" step={g.settings.fuelCents ? '0.1' : '0.001'} style={mono} value={f.ppu || ''} onChange={e => up({ ppu: e.target.value })} />
            : <input className="field" aria-label={`Fuel added (${vol})`} type="number" step="0.01" style={mono} value={f.gallons || ''} onChange={e => up({ gallons: e.target.value })} />}
        </div>}
        {f.fuelMode && <>
          <L label="Fuel grade"><select className="field" style={sel} value={f.title} onChange={e => up({ title: e.target.value })}>{[...new Set([f.title, lastGrade(g, vid), ...FUELS])].filter(Boolean).map(x => <option key={x}>{x}</option>)}</select></L>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span className="label">This fill</span>
            <div className="mono" style={{ height: 40, borderRadius: 10, border: '1px dashed var(--line2)', padding: '0 12px', display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, whiteSpace: 'nowrap', overflow: 'hidden' }}>
              {chk?.econ && fillAs === 'full' ? <><span style={{ fontWeight: 600 }}>{econTxt(chk.econ)} {eu}</span><span className="mut">· {calc.dist(chk.dist)}</span></> : <span className="mut">{chk?.dist ? calc.dist(chk.dist) : '—'}</span>}
            </div>
          </div>
          <label style={{ gridColumn: '1/-1', display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, cursor: 'pointer' }}>
            <input type="checkbox" checked={fillAs === 'full'} onChange={e => up({ fillAs: e.target.checked ? 'full' : 'partial' })} style={{ width: 18, height: 18, accentColor: 'var(--acc)', margin: 0 }} />
            <span>Full tank</span><span style={{ fontSize: 12, color: 'var(--mut)' }}>Filled to the top. Economy is worked out between full tanks.</span>
          </label>
          {chk?.verdict === 'normal' && fillAs === 'full' && <div role="status" style={{ gridColumn: '1/-1', display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 12, background: 'rgba(63,207,142,.1)', color: 'var(--up)', fontSize: 13, lineHeight: 1.45 }}>
            <Icon n="check" s={16} w={2.2} style={{ flex: 'none' }} /><span style={{ flex: 1 }}>In line with this car’s usual {econTxt(chk.median!)} {eu}.</span>
          </div>}
          {chk && (chk.verdict === 'missed' || (chk.verdict === 'partial' && fillAs === 'full')) && (() => {
            const first = chk.verdict === 'missed' ? 'missed' : 'partial', opts = [first, first === 'missed' ? 'partial' : 'missed', 'full'] as const;
            const lbl = { partial: 'Partial fill', missed: 'Missed a fill-up', full: 'It was a full tank' };
            const share = chk.share || 0, part = Math.abs(share - 0.5) < 0.1 ? 'about half' : `about ${Math.round(share * 100)}% of`;
            const text = chk.verdict === 'missed' ? `${calc.dist(chk.gap)} since the last fill-up is more than one ${tankCap || Math.round(chk.tank!) + ' ' + vol} tank usually gets. Was one not logged?`
              : `Only ${+chk.used.toFixed(1)} ${vol} for ${calc.dist(chk.dist)} is ${part} this car’s usual use. Probably not filled to the top.`;
            return <div style={{ gridColumn: '1/-1', display: 'flex', flexDirection: 'column', gap: 10, padding: '12px 14px', borderRadius: 12, background: 'rgba(232,176,75,.12)' }}>
              <div role="status" style={{ display: 'flex', gap: 10, alignItems: 'flex-start', color: 'var(--warn)', fontSize: 13, lineHeight: 1.45 }}><Icon n="alert" s={16} w={2.2} style={{ flex: 'none', marginTop: 1 }} /><span>{text}</span></div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', paddingLeft: 26 }}>
                {opts.map(k => { const on = fillAs === k; return <button key={k} type="button" className="plain" aria-pressed={on} onClick={() => up({ fillAs: k })} style={{ height: 30, padding: '0 12px', borderRadius: 999, fontSize: 12, display: 'flex', alignItems: 'center', border: `1px solid ${on ? 'var(--warn)' : 'var(--line2)'}`, background: on ? '#e8b04b1a' : 'transparent', color: on ? 'var(--warn)' : 'var(--mut)' }}>{lbl[k]}</button>; })}
              </div>
            </div>;
          })()}
        </>}
        {showLinks && !quick && <>
          <L label="Done by"><select className="field" style={sel} value={f.by || f.where || 'diy'} onChange={e => { const v = e.target.value; up(v === 'diy' || v === 'shop' ? { where: v, by: undefined } : { where: 'shop', by: v }); }}><option value="diy">Me / DIY</option><option value="shop">A workshop</option>{people(calc.g).filter(x => x.mech || x.id === f.by).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></L>
        </>}
        {tpl.notes !== false && !quick && <L label="Notes" full><input className="field" placeholder={f.fuelMode ? 'Station, or anything unusual' : 'Anything worth remembering'} value={f.notes} onChange={e => up({ notes: e.target.value })} /></L>}
      </Grid>
      {f.fuelMode && !d.pick && <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--mut)', marginTop: -4 }}><Icon n="fuel" s={13} style={{ flex: 'none' }} />
        {tankCap ? <>Checks use the {tankCap} tank from Specs · <button type="button" className="plain to-fg" onClick={() => { close(); nav.go({ view: 'car', activeId: vid, sec: 'specs' }); }} style={{ color: 'var(--acc)' }}>Edit</button></>
          : 'Add the tank size in Specs to catch missed fill-ups'}
      </span>}

      {!!f.checks?.length && (() => {
        const cs = f.checks!, pN = cs.filter(x => x.state === 'pass').length, fN = cs.filter(x => x.state === 'fail').length;
        const setSt = (i: number, val: 'pass' | 'fail') => {
          const checks = cs.map((y, j) => (j === i ? { ...y, state: y.state === val ? undefined : val } : y)), failed = checks.filter(y => y.state === 'fail'), pt = f.passTitle || f.title;
          up({ checks, result: failed.length ? 'fail' : 'pass', title: pt });
        };
        return <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <Head label="Checklist" count={f.isCheck ? [pN ? pN + ' pass' : '', fN ? fN + ' fail' : '', cs.length - pN - fN ? cs.length - pN - fN + ' to check' : ''].filter(Boolean).join(' · ') : `${cs.filter(x => x.done).length} of ${cs.length} done`} />
          {cs.map((x, i) => f.isCheck ? (
            <div key={i} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, padding: '6px 6px 6px 12px', borderRadius: 12, background: 'var(--card2)', border: `1px solid ${x.state === 'fail' ? 'rgba(242,104,95,.45)' : x.state === 'pass' ? 'rgba(63,207,142,.35)' : 'transparent'}` }}>
              <span style={{ flex: 1, minWidth: 0, fontSize: 14 }}>{x.text}</span>
              {(['pass', 'fail'] as const).map(k => { const on = x.state === k, col = k === 'pass' ? 'var(--up)' : 'var(--down)'; return <button key={k} type="button" className="plain" aria-pressed={on} onClick={() => setSt(i, k)} style={{ height: 32, padding: '0 12px', borderRadius: 9, display: 'flex', alignItems: 'center', gap: 5, fontSize: 13, fontWeight: 600, border: `1.5px solid ${on ? col : 'var(--line2)'}`, background: on ? (k === 'pass' ? 'rgba(63,207,142,.16)' : 'rgba(242,104,95,.16)') : 'transparent', color: on ? col : 'var(--mut)' }}><Icon n={k === 'pass' ? 'check' : 'x'} s={14} w={2.4} />{k === 'pass' ? 'Pass' : 'Fail'}</button>; })}
              {x.state === 'fail' && <input className="field" aria-label={`What's wrong with ${x.text}`} placeholder="What's wrong? (optional)" maxLength={60} value={x.note || ''} onChange={e => up({ checks: cs.map((y, j) => (j === i ? { ...y, note: e.target.value } : y)) })} style={{ flexBasis: '100%', height: 36, marginRight: 6 }} />}
            </div>
          ) : (
            <button key={i} type="button" className="plain" aria-pressed={!!x.done} onClick={() => up({ checks: cs.map((y, j) => (j === i ? { ...y, done: !y.done } : y)) })} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 12, background: 'var(--card2)' }}>
              <span style={{ width: 20, height: 20, flex: 'none', borderRadius: 6, border: `2px solid ${x.done ? 'var(--up)' : 'var(--line2)'}`, background: x.done ? 'var(--up)' : 'transparent', color: '#0b0b0b', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{x.done && <Icon n="check" s={12} w={3} />}</span>
              <span style={{ fontSize: 14, color: x.done ? 'var(--mut)' : 'var(--fg)', textDecoration: x.done ? 'line-through' : 'none' }}>{x.text}</span>
            </button>
          ))}
          {f.isCheck && <span style={{ fontSize: 12, color: fN ? 'var(--down)' : 'var(--mut)' }}>{fN ? 'Each failed item adds its own high-priority fix to the Backlog. The check is still logged and rescheduled.' : 'Mark each item. All passing logs the check and schedules the next one.'}</span>}
        </div>;
      })()}

      {quick && <MoreLink onClick={() => setMore(true)}>Notes, parts, labour, who did it</MoreLink>}
      {showUsed && !quick && <Actions list={f.actions || []} set={actions => up({ actions })} />}
      {showUsed && !quick && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <UsedParts g={g} vid={vid} calc={calc} ids={ids} nps={nps} up={up} />
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <span className="label">Labour</span>
            <input aria-label="Labour" className="field" type="number" step="0.01" min="0" placeholder="0" value={f.labour || ''} onChange={e => up({ labour: e.target.value })} style={{ height: 36, width: 120, padding: '0 10px', fontSize: 13, ...mono }} />
            <span style={{ fontSize: 12, color: 'var(--mut)' }}>Workshop or your own time. Added to the cost.</span>
          </div>
          <span style={{ fontSize: 12, color: 'var(--mut)' }}>{usedN ? `Saved parts are marked Installed and linked to this entry.${usedTotal && !+f.cost ? ` Parts come to ${cur}${usedTotal.toFixed(2)}.` : ''}` : 'Pick from this car’s parts list, or type a new one.'}</span>
        </div>
      )}
    </Shell>
  );
}

/** Search every page of a car's manuals. Short: a list to pick a reference from. Full: longer snippets, with the page to open and Add to note. */
function ManualSearch({ mans, onCite, onEscape, full }: { mans: NonNullable<Vehicle['manuals']>; onCite: (label: string) => void; onEscape?: () => void; full?: boolean }) {
  const [q, setQ] = useState(''), [books, setBooks] = useState<{ m: (typeof mans)[number]; pages: string[] }[] | null>(null);
  useEffect(() => { Promise.all(mans.map(async m => ({ m, pages: await pagesOf(m) }))).then(setBooks); }, [mans.map(m => m.id).join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const hits = books ? findPages(books, q, full ? 12 : 8, full ? 260 : 120) : [], label = (r: (typeof hits)[number]) => `${manualName(r.m)} p.${r.page}`;
  const terms = [...new Set(q.toLowerCase().match(/[a-z0-9]+/g) || [])].filter(t => t.length > 1);
  const mark = (t: string) => (terms.length ? t.split(new RegExp('(' + terms.join('|') + ')', 'gi')).map((x, i) => (i % 2 ? <mark key={i} style={{ background: 'rgba(255,210,0,.85)', color: '#1a1408', borderRadius: 3 }}>{x}</mark> : x)) : t);
  const row = { display: 'flex', flexDirection: 'column' as const, gap: 3, textAlign: 'left' as const, padding: full ? '10px 4px' : '7px 8px', borderRadius: 8 };
  return <>
    <input className="field" autoFocus aria-label="Search the manual or type a page number" placeholder={full ? 'A few words, e.g. thermostat housing bolts' : 'Search, or a page number'} value={q} onChange={e => setQ(e.target.value)}
      onKeyDown={e => { if (e.key === 'Escape' && onEscape) { e.stopPropagation(); onEscape(); } else if (e.key === 'Enter' && hits[0] && !full) { e.preventDefault(); onCite(label(hits[0])); } }} style={{ height: full ? 42 : 36 }} />
    <div style={{ display: 'flex', flexDirection: 'column', maxHeight: full ? 'min(56vh, 520px)' : 260, overflowY: 'auto' }}>
      {!books ? <span className="mut" style={{ fontSize: 12, padding: '6px 2px' }}>Loading {mans.length === 1 ? 'the manual' : 'the manuals'}…</span>
        : !q.trim() ? (full ? <span className="mut" style={{ fontSize: 12, padding: '6px 2px' }}>Searches every page of {mans.map(manualName).join(', ')}. A number on its own goes to that page.</span> : null)
        : !hits.length ? <span className="mut" style={{ fontSize: 12, padding: '6px 2px' }}>No page has all of those words.</span>
        : hits.map((r, i) => full ? (
          <div key={r.m.id + r.page} style={{ ...row, borderTop: i ? '1px solid var(--line)' : undefined, borderRadius: 0 }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ fontSize: 14, fontWeight: 600, flex: 1, minWidth: 0 }}>{label(r)}</span>
              {/\.pdf$/i.test(r.m.name) && <a href={`${r.m.src}#page=${r.page}`} target="_blank" rel="noopener noreferrer" style={{ fontSize: 12, color: 'var(--acc)', flex: 'none', whiteSpace: 'nowrap' }}>Open page</a>}
              <button type="button" className="plain" onClick={() => onCite(label(r))} style={{ fontSize: 12, color: 'var(--acc)', fontWeight: 600, flex: 'none', whiteSpace: 'nowrap' }}>Add to note</button>
            </span>
            {r.snip && <span style={{ fontSize: 12, lineHeight: 1.5, color: 'var(--mut)', overflowWrap: 'anywhere' }}>{mark(r.snip)}</span>}
          </div>
        ) : (
          <button key={r.m.id + r.page} type="button" className="plain hov" onClick={() => onCite(label(r))} style={row}>
            <span style={{ fontSize: 13, fontWeight: 600 }}>{label(r)}</span>
            {r.snip && <span className="mut" style={{ fontSize: 11, lineHeight: 1.4, overflowWrap: 'anywhere' }}>{mark(r.snip)}</span>}
          </button>))}
    </div>
  </>;
}

/** Linked tasks: blocked by, sub-task of, related to, duplicate of, and the same seen from the other side. */
function TaskLinks({ g, id, canEdit, open, relink }: { g: Garage; id: string; canEdit: boolean; open: (t: ReturnType<typeof tasks>[number]) => void; relink: (to: string, kind: LinkKind | null) => void }) {
  const ls = linksOf(g, id), [adding, setAdding] = useState(false), [kind, setKind] = useState<LinkKind>('blockedBy'), [to, setTo] = useState('');
  const vid = tasks(g).find(x => x.task.id === id)?.vid, car = (v: string) => g.vehicles.find(x => x.id === v);
  const others = tasks(g).filter(t => t.task.id !== id && !ls.some(l => l.other.task.id === t.task.id)).sort((a, b) => +(a.col === 'done') - +(b.col === 'done') || +(a.vid !== vid) - +(b.vid !== vid) || (b.task.num || 0) - (a.task.num || 0));
  if (!ls.length && !canEdit) return null;
  const add = () => { if (!to) return; relink(to, kind); setTo(''); setAdding(false); };
  return <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 28 }}><span className="label">Linked tasks</span><span className="mono" style={{ fontSize: 11 }}>{ls.length || ''}</span>
      {canEdit && !adding && <button type="button" className="plain to-fg" onClick={() => setAdding(true)} style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--mut)', display: 'flex', alignItems: 'center', gap: 5 }}><Icon n="plus" s={12} />Link a task</button>}
    </div>
    {ls.length > 0 && <div style={{ borderRadius: 14, background: 'var(--card2)', overflow: 'hidden' }}>
      {ls.map(({ l, other, label, from }, i) => { const done = other.col === 'done', warn = l.kind === 'blockedBy' && from === id && !done; return (
        <div key={other.task.id + l.kind} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 8px 8px 12px', borderTop: i ? '1px solid var(--line)' : undefined }}>
          <span style={{ width: 92, flex: 'none', fontSize: 12, color: warn ? 'var(--warn)' : 'var(--mut)' }}>{label}</span>
          <button type="button" className="plain to-acc" onClick={() => open(other)} style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'baseline', gap: 6, textAlign: 'left' }}>
            <span className="mono mut" style={{ fontSize: 11, flex: 'none' }}>{tnum(other.task)}</span>
            <span style={{ fontSize: 14, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textDecoration: done ? 'line-through' : undefined, color: done ? 'var(--mut)' : undefined }}>{other.task.title}</span>
          </button>
          <span style={{ flex: 'none', fontSize: 11, color: 'var(--mut)', whiteSpace: 'nowrap' }}>{other.vid !== vid ? (car(other.vid)?.nickname || car(other.vid)?.model) + ' · ' : ''}{COLNAME[other.col]}</span>
          {canEdit && <button type="button" className="plain ghost-del" onClick={() => relink(other.task.id, null)} title="Unlink" aria-label={`Unlink ${other.task.title}`} style={{ width: 26, height: 26, flex: 'none', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--mut)' }}><Icon n="x" s={13} /></button>}
        </div>); })}
    </div>}
    {adding && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
      <select className="field" aria-label="Link type" style={{ ...sel, width: 'auto', flex: '0 0 auto' }} value={kind} onChange={e => setKind(e.target.value as LinkKind)}>{LINKS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      <Lookup label="Task to link" placeholder="Search tasks…" empty="No matching tasks" autoFocus style={{ flex: '1 1 200px' }} value={to} onChange={setTo}
        items={others.map(t => ({ value: t.task.id, label: t.task.title, detail: [tnum(t.task), t.vid !== vid ? car(t.vid)?.nickname || car(t.vid)?.model : '', COLNAME[t.col]].filter(Boolean).join(' · ') }))} />
      <span style={{ display: 'flex', gap: 8, marginLeft: 'auto' }}>
        <button type="button" className="btn" onClick={() => { setAdding(false); setTo(''); }}>Cancel</button>
        <button type="button" className="btn-p" disabled={!to} onClick={add}>Link</button>
      </span>
    </div>}
  </div>;
}

// Parts used on a history entry, for the log form and Edit entry. recId: the entry being edited, whose own parts can be picked again.
function UsedParts({ g, vid, calc, ids, nps, up, recId }: { g: Garage; vid: string; calc: Calc; ids: string[]; nps: NonNullable<RecForm['newParts']>; up: (p: Pick<RecForm, 'usedParts' | 'newParts'>) => void; recId?: string }) {
  const usedRows = [
    ...ids.map(id => g.parts.find(p => p.id === id)).filter(Boolean).map(p => ({ key: p!.id, name: p!.name || 'Untitled part', meta: costKind(p!) ? COSTNAME[costKind(p!)!] + ' cost' : [p!.partNo, p!.vendor, fmtQty(p!), p!.status !== 'Installed' ? p!.status + ' → Installed' : ''].filter(Boolean).join(' · ') || 'From parts list', c: +(p!.cost || 0) * (p!.qty || 1), remove: () => up({ usedParts: ids.filter(x => x !== p!.id) }) })),
    ...nps.map(p => ({ key: p.id, name: p.name, meta: 'New part · added to the Parts list as installed', c: +p.cost || 0, remove: () => up({ newParts: nps.filter(x => x.id !== p.id) }) })),
  ];
  const usedTotal = usedRows.reduce((a, r) => a + r.c, 0);
  const avail = g.parts.filter(p => p.vid === vid && !ids.includes(p.id) && (!p.recId || p.recId === recId)).sort((x, y) => PSTAT.indexOf(y.status) - PSTAT.indexOf(x.status));
  const [np, setNp] = useState({ name: '', cost: '' });
  return <>
          <Head label="Parts used" count={usedRows.length ? `${usedRows.length} · ${calc.money(usedTotal, true)}` : ''} />
          {usedRows.map(r => (
            <div key={r.key} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '8px 8px 8px 12px', borderRadius: 10, background: 'var(--card2)' }}>
              <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}><span style={{ fontSize: 14, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.name}</span><span className="mono mut" style={{ fontSize: 11 }}>{r.meta}</span></span>
              <span className="mono" style={{ fontSize: 13, flex: 'none' }}>{r.c ? calc.money(r.c, true) : '—'}</span>
              <button type="button" className="plain ghost-del" onClick={r.remove} title="Remove from this entry" aria-label="Remove from this entry" style={{ width: 28, height: 28, flex: 'none', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--mut)' }}><Icon n="x" s={13} /></button>
            </div>
          ))}
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1.4fr) minmax(0,1fr) 90px auto', gap: 6, alignItems: 'center' }}>
            <Lookup label="Add from parts list" placeholder={avail.length ? 'Add from parts list…' : 'Parts list is empty'} empty="No matching parts" onChange={v => v && up({ usedParts: [...ids, v] })}
              items={avail.map(p => ({ value: p.id, label: p.name || 'Untitled', detail: [p.partNo, p.vendor, p.status].filter(Boolean).join(' · ') }))} />
            <input aria-label="New part" className="field" placeholder="or a new part" value={np.name} onChange={e => setNp({ ...np, name: e.target.value })} style={{ height: 36, padding: '0 10px', fontSize: 13 }} />
            <input aria-label="New part price" className="field" type="number" step="0.01" placeholder="Price" value={np.cost} onChange={e => setNp({ ...np, cost: e.target.value })} style={{ height: 36, padding: '0 10px', fontSize: 13, ...mono }} />
            <button type="button" className="plain" onClick={() => { if (!np.name.trim()) return; up({ newParts: [...nps, { id: 'n' + uid(), name: np.name.trim(), cost: np.cost }] }); setNp({ name: '', cost: '' }); }} style={{ height: 36, padding: '0 12px', borderRadius: 999, fontSize: 13, fontWeight: 600, display: 'flex', alignItems: 'center', background: np.name.trim() ? 'var(--acc)' : 'var(--card)', color: np.name.trim() ? 'var(--accfg)' : 'var(--mut)' }}>Add</button>
          </div>
  </>;
}

// Actions taken on a history entry: prefilled from the task's Repair entries, editable in the log form and Edit entry.
function Actions({ list, set }: { list: string[]; set: (l: string[]) => void }) {
  const [txt, setTxt] = useState('');
  const add = () => { if (!txt.trim()) return; set([...list, txt.trim()]); setTxt(''); };
  const h = { height: 36, padding: '0 10px', fontSize: 13 };
  return <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
    <Head label="Actions taken" count={list.length ? String(list.length) : ''} />
    {list.map((a, i) => (
      <div key={i} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        <input className="field" aria-label={`Action ${i + 1}`} value={a} onChange={e => set(list.map((x, j) => (j === i ? e.target.value : x)))} style={{ ...h, flex: 1, minWidth: 0 }} />
        <button type="button" className="plain ghost-del" onClick={() => set(list.filter((_, j) => j !== i))} title="Remove action" aria-label="Remove action" style={{ width: 28, height: 28, flex: 'none', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--mut)' }}><Icon n="x" s={13} /></button>
      </div>
    ))}
    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
      <input className="field" aria-label="New action" placeholder="What did you do? e.g. Replaced rear caliper" value={txt} onChange={e => setTxt(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} style={{ ...h, flex: 1, minWidth: 0 }} />
      <button type="button" className="plain" onClick={add} style={{ height: 36, padding: '0 12px', borderRadius: 999, fontSize: 13, fontWeight: 600, background: txt.trim() ? 'var(--acc)' : 'var(--card)', color: txt.trim() ? 'var(--accfg)' : 'var(--mut)' }}>Add</button>
    </div>
  </div>;
}

// ---------- History entry (read only) ----------
function EntryDialog({ d, calc, store, me, nav, narrow, close }: P<Extract<Dlg, { kind: 'entry' }>>) {
  const g = calc.g, r = g.records.find(x => x.id === d.id);
  // Edit in place: changes the entry's own fields only, without the side effects of logging a new one.
  const editForm = (rec: Rec) => ({
    type: rec.type, title: rec.title, date: rec.date, odo: +rec.odo ? String(rec.odo) : '',
    cost: rec.cost == null ? '' : String(rec.cost), where: rec.where || '', notes: rec.notes || '',
    actions: rec.actions || [], usedParts: g.parts.filter(p => p.recId === rec.id).map(p => p.id),
    newParts: [] as NonNullable<RecForm['newParts']>, gallons: rec.gallons == null ? '' : String(rec.gallons),
    partial: !!rec.partial, missed: !!rec.missed, notMine: !!rec.notMine,
  });
  const [ed, setEd] = useState(() => d.edit && r ? editForm(r) : null);
  const [opened, setOpened] = useState<Record<string, boolean>>({}); // the edit form's folded sections that have been opened
  if (!r) return null;
  const linked = g.boards[r.vid]?.done.find(c => c.id === r.cardId || c.autoRec === r.id);
  const reopen = () => nav.ask({ title: 'Move back to To-do?', body: 'The original task will return to Backlog and this completion record will be removed from History. Task details and attachments are retained.', label: 'Move back to To-do', fn: () => {
    store.update(g2 => {
      const board = g2.boards[r.vid];
      const idx = board?.done.findIndex(c => c.id === linked?.id) ?? -1;
      if (idx < 0) return g2;
      const task = board.done[idx];
      const out = saveCard(g2, r.vid, { ...cardForm(task, 'done', idx), col: 'backlog', logged: false }, me.id, calc.TODAY);
      return { ...out, records: out.records.filter(x => x.id !== r.id), parts: out.parts.map(p => p.recId === r.id ? { ...p, recId: undefined, cardId: task.id } : p) };
    });
    close();
  } });
  const fuel = r.type === 'Fuel';
  const stopEdit = () => { if (d.edit) close(); else setEd(null); };
  const startEdit = () => { setOpened({}); setEd(editForm(r)); };
  const valid = !!ed && !!ed.title.trim() && !!ed.date && (!fuel || [ed.odo, ed.cost, ed.gallons].every(value => Number.isFinite(+value) && +value >= 0));
  const saveEdit = () => {
    if (!ed || !valid) return;
    const patch = { type: ed.type, title: ed.title.trim(), date: ed.date, odo: +ed.odo || 0, cost: ed.cost === '' ? (fuel ? null : 0) : +ed.cost, where: (ed.where || undefined) as Rec['where'], notes: ed.notes };
    const actions = ed.actions.map(x => x.trim()).filter(Boolean);
    store.update(g2 => track({
      ...g2,
      parts: fuel ? g2.parts : relinkParts(g2, r, ed.usedParts, ed.newParts, me.id),
      records: g2.records.map(x => x.id !== r.id ? x : fuel
        ? { ...x, ...patch, gallons: ed.gallons === '' ? undefined : +ed.gallons, partial: ed.partial, missed: ed.missed }
        : { ...x, ...patch, notMine: ed.notMine || undefined, actions: actions.length ? actions : undefined }),
    }, me.id, r.vid, fuel ? 'edited a fill-up' : `edited "${patch.title}" in service history`));
    stopEdit();
  };
  const del = () => nav.ask({ title: 'Delete this entry?', body: `“${r.title}” · ${fdate(r.date)} will be removed from service history, with its attachments. This can’t be undone.`, label: 'Delete entry', fn: () => { store.update(g2 => track({ ...g2, records: g2.records.filter(x => x.id !== r.id) }, null, r.vid, `deleted entry "${r.title}"`)); close(); } });
  if (ed) {
    // Notes, actions and parts show as one line each until tapped.
    const fold = (k: string, label: string, sum: string, body: ReactNode) => opened[k] ? body
      : <button type="button" className="plain" onClick={() => setOpened({ ...opened, [k]: true })} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px', borderRadius: 12, background: 'var(--card2)', fontSize: 14 }}><span style={{ flex: 1, textAlign: 'left' }}>{label}</span><span style={{ fontSize: 12, color: 'var(--mut)', maxWidth: '60%', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{sum} ›</span></button>;
    const pn = ed.usedParts.length + ed.newParts.length, pt = ed.usedParts.reduce((a, id) => { const p = g.parts.find(x => x.id === id); return a + (p ? +(p.cost || 0) * (p.qty || 1) : 0); }, 0) + ed.newParts.reduce((a, p) => a + (+p.cost || 0), 0);
    return (
    <Shell title={fuel ? "Edit fill-up" : "Edit entry"} narrow={narrow} onClose={stopEdit} onSave={saveEdit} dirty valid={valid} cta={fuel ? "Save fill-up" : "Save entry"} footer={<><Cancel onClick={stopEdit} />{fuel && <DelLink onClick={del}>Delete</DelLink>}</>}>
      <L label={fuel ? "Fuel grade" : "Title"}><input className="field" required value={ed.title} onChange={e => setEd({ ...ed, title: e.target.value })} /></L>
      {!fuel && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <Pill label="Type" value={ed.type} onPick={v => setEd({ ...ed, type: v as RecType })} opts={RTYPES.map(t => [t, t === 'Upgrade' ? 'Update / Modification' : t])}>{ed.type === 'Upgrade' ? 'Update / Modification' : ed.type}</Pill>
        <Pill label="Done by" value={ed.where} onPick={v => setEd({ ...ed, where: v })} opts={[['', 'Done by: not set'], ['diy', 'DIY'], ['shop', 'Workshop']]}>{ed.where === 'diy' ? 'DIY' : ed.where === 'shop' ? 'Workshop' : 'Done by: not set'}</Pill>
      </div>}
      {fuel ? <Grid>
        <L label="Date"><DateField label="Date" value={ed.date} onChange={v => v && setEd({ ...ed, date: v })} /></L>
        <L label={`Odometer (${calc.u})`}><input className="field" type="number" min="0" placeholder="Unknown" style={mono} value={ed.odo} onChange={e => setEd({ ...ed, odo: e.target.value })} /></L>
        <L label={`Cost (${calc.cur})`}><input className="field" type="number" min="0" step="0.01" style={mono} value={ed.cost} onChange={e => setEd({ ...ed, cost: e.target.value })} /></L>
        <L label={`Fuel added (${calc.u === 'km' ? 'L' : 'gal'})`}><input className="field" type="number" min="0" step="any" style={mono} value={ed.gallons} onChange={e => setEd({ ...ed, gallons: e.target.value })} /></L>
        <div style={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}><span style={{ fontSize: 14 }}>Full tank</span><span style={{ fontSize: 12, color: 'var(--mut)' }}>Filled to the top. Economy is recalculated when this changes.</span></span>
          <Toggle on={!ed.partial} label="Full tank" onClick={() => setEd({ ...ed, partial: !ed.partial })} />
        </div>
        <label style={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--mut)' }}><input type="checkbox" checked={ed.missed} onChange={e => setEd({ ...ed, missed: e.target.checked })} />Missed a fill-up before this one</label>
      </Grid> : <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1.2fr) minmax(0,1fr) minmax(0,1fr)', gap: 8 }}>
        <L label="Date"><input className="field" type="date" required value={ed.date} onChange={e => setEd({ ...ed, date: e.target.value })} style={{ padding: '0 8px', fontSize: 13 }} /></L>
        <L label={`Odometer (${calc.u})`}><input className="field" type="number" min="0" placeholder="Unknown" style={mono} value={ed.odo} onChange={e => setEd({ ...ed, odo: e.target.value })} /></L>
        <L label={`Cost (${calc.cur})`}><input className="field" type="number" min="0" step="0.01" style={mono} value={ed.cost} onChange={e => setEd({ ...ed, cost: e.target.value })} /></L>
      </div>}
      {!fuel && <NotMine on={ed.notMine} set={v => setEd({ ...ed, notMine: v })} />}
      {!fuel && <>
        {fold('parts', 'Parts used', pn ? `${pn} · ${calc.money(pt, true)}` : 'None · Add', <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}><UsedParts g={g} vid={r.vid} calc={calc} ids={ed.usedParts} nps={ed.newParts} up={p => setEd({ ...ed, ...p })} recId={r.id} /></div>)}
        {fold('actions', 'Actions taken', ed.actions.length ? String(ed.actions.length) : 'None · Add', <Actions list={ed.actions} set={actions => setEd({ ...ed, actions })} />)}
      </>}
      {fold('notes', 'Notes', ed.notes.trim() || 'Add', <L label="Notes"><GrowArea className="field" value={ed.notes} onChange={e => setEd({ ...ed, notes: e.target.value })} style={{ height: 'auto', minHeight: 72, padding: '10px 12px', lineHeight: 1.5 }} /></L>)}
    </Shell>
    );
  }
  const card = Object.values(g.boards[r.vid] || {}).flat().find(c => c.autoRec === r.id || (r.cardId && c.id === r.cardId));
  const own = g.parts.filter(p => p.recId === r.id && (!card || p.cardId !== card.id));
  const cardParts = card ? g.parts.filter(p => p.cardId === card.id) : [];
  const cks = r.checks || [], pf = r.type === 'Inspection', by = person(g, r.by);
  const rems = recRems(r).map(id => g.reminders.find(x => x.id === id)).filter((x): x is Reminder => !!x), odoNow = calc.stats(g.vehicles.find(v => v.id === r.vid)!).odo;
  const openRems = g.reminders.filter(x => x.vid === r.vid && !x.done && !x.auto && !x.manual && !rems.includes(x)).sort((a, b) => (b.title.toLowerCase() === r.title.toLowerCase() ? 1 : 0) - (a.title.toLowerCase() === r.title.toLowerCase() ? 1 : 0) || a.title.localeCompare(b.title)); // rego/insurance also move the car's dates, so they're ticked off by logging
  const facts = [{ k: 'Date', v: fdate(r.date) }, { k: 'Odometer', v: calc.dist(r.odo) }, { k: r.notMine ? 'Cost (not mine)' : 'Cost', v: calc.money(r.cost, true) }, ...(r.type === 'Fuel' && r.gallons ? [{ k: 'Fuel', v: r.gallons + ' ' + (calc.u === 'km' ? 'L' : 'gal') }] : [])];
  const line = (p: typeof own[0]) => <div key={p.id} className="row" style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 13, padding: '6px 0' }}><span style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.name || 'Untitled part'} <span className="mono mut" style={{ fontSize: 11 }}>{[p.partNo, fmtQty(p)].filter(Boolean).join(' ')}</span></span><span className="mono" style={{ fontSize: 12 }}>{+p.cost ? calc.money(+p.cost * (p.qty || 1), true) : '—'}</span></div>;
  return (
    <Shell title={r.title} byLine={[fdate(r.date), by ? 'logged by ' + by.name : ''].filter(Boolean).join(' · ')} narrow={narrow} onClose={close} onSave={close} dirty={false} valid cta="Close" footer={<><button type="button" className="btn" onClick={startEdit} style={{ height: 40 }}><Icon n="pencil" s={14} />Edit</button>{linked && <button type="button" className="btn" onClick={reopen}>Move back to To-do</button>}<DelLink onClick={del}>Delete entry</DelLink></>}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <span style={{ fontSize: 12, padding: '3px 10px', borderRadius: 999, background: tint(TCOL[r.type] || '#8d9099', '22'), color: TCOL[r.type] || '#8d9099' }}>{r.type === 'Upgrade' ? 'Update / Modification' : r.type}</span>
        {r.where && <span style={{ fontSize: 12, padding: '3px 10px', borderRadius: 999, background: 'var(--card2)', color: 'var(--mut)' }}>{r.where === 'shop' ? 'Workshop' : 'DIY'}</span>}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(110px,1fr))', gap: 8 }}>
        {facts.map(x => <div key={x.k} style={{ padding: '10px 12px', borderRadius: 12, background: 'var(--card2)', display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}><span className="label">{x.k}</span><span className="mono" style={{ fontSize: 14, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{x.v}</span></div>)}
      </div>
      {r.notes && <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><span className="label">Notes</span><div style={{ fontSize: 14, lineHeight: 1.55, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}><RefText text={r.notes} mans={g.vehicles.find(x => x.id === r.vid)?.manuals || []} /></div></div>}
      {!!r.files?.length && <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <Head label="Attachments" count={String(r.files.length)} />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(88px,1fr))', gap: 8 }}>
          {r.files.map(file => /^image\//i.test(file.type) ? (
            <button key={file.id} type="button" className="plain" title={file.name} aria-label={`View ${file.name}`} onClick={() => nav.view(file.src)} style={{ height: 88, borderRadius: 10, overflow: 'hidden', background: 'var(--card2)', cursor: 'zoom-in' }}><img src={file.src} alt={file.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /></button>
          ) : (
            <button type="button" className="plain" key={file.id} onClick={() => nav.preview(file)} title={`Preview ${file.name}`} style={{ minHeight: 88, borderRadius: 10, background: 'var(--card2)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6, padding: 8, color: 'var(--fg)', textDecoration: 'none', overflowWrap: 'anywhere', textAlign: 'center', fontSize: 12 }}><Icon n="clip" s={18} />{file.name || 'Open file'}</button>
          ))}
        </div>
      </div>}
      {cks.length > 0 && <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <Head label="Checklist" count={`${cks.filter(c => c.done).length} of ${cks.length} ${pf ? 'passed' : 'done'}`} />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: '4px 16px' }}>{cks.map((c, i) => <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'baseline', fontSize: 13, padding: '3px 0' }}><span className="mono" style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', minWidth: 34, color: c.done ? 'var(--up)' : 'var(--down)' }}>{c.done ? (pf ? 'Pass' : 'Done') : pf ? 'Fail' : 'Skip'}</span><span>{c.text}</span></div>)}</div>
      </div>}
      {!!r.actions?.length && <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}><Head label="Actions taken" count={String(r.actions.length)} />{r.actions.map((a, i) => <div key={i} className="row" style={{ fontSize: 13, padding: '6px 0', overflowWrap: 'anywhere' }}>{a}</div>)}</div>}
      {own.length > 0 && <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}><Head label="Parts used" count={calc.money(own.reduce((a, p) => a + +(p.cost || 0) * (p.qty || 1), 0), true)} />{own.map(line)}</div>}
      {r.type !== 'Fuel' && <>
        {rems.map(rem => (
          <div key={rem.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 14, borderRadius: 14, border: '1px solid var(--line)', background: 'var(--card2)' }}>
            <div style={{ flex: 1, minWidth: 0 }}><span className="label">Reminder</span><div style={{ fontWeight: 600, fontSize: 15, marginTop: 2 }}>{rem.title}</div><div style={{ fontSize: 12, color: 'var(--mut)' }}>{rem.done ? 'Completed' : calc.remInfo(rem, odoNow).short}</div></div>
            <button type="button" className="plain" onClick={() => nav.open({ kind: 'reminder', vid: r.vid, form: remEditForm(rem) })} style={{ fontWeight: 600, flex: 'none' }}>Edit reminder</button>
          </div>
        ))}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <button type="button" className="btn" onClick={() => nav.open({ kind: 'reminder', vid: r.vid, form: { ...newRemForm(), title: rems.length ? '' : r.title, recId: r.id } })} style={{ height: 36 }}><Icon n="plus" s={14} />Set reminder</button>
          {openRems.length > 0 && <Lookup label="Tick off a reminder with this entry" placeholder={rems.length ? 'Tick off another reminder…' : 'Tick off a reminder…'} empty="No matching reminders" style={{ flex: '1 1 200px' }}
            items={openRems.map(x => ({ value: x.id, label: x.title, detail: x.priority }))}
            onChange={v => { const x = openRems.find(y => y.id === v); if (x) nav.ask({ title: `Tick off “${x.title}”?`, body: `This entry (${fdate(r.date)}) counts as the time it was done, and the next due date counts from it.`, label: 'Tick off', fn: () => store.update(g2 => linkReminder(g2, r.id, x.id, me.id)) }); }} />}
        </div>
      </>}
      {card && <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 14, borderRadius: 14, border: '1px solid var(--line)', background: 'var(--card2)' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
          <div style={{ minWidth: 0 }}><span className="label">From To-do</span><div style={{ fontWeight: 600, fontSize: 15, marginTop: 2 }}>{card.title}</div><div style={{ fontSize: 12, color: 'var(--mut)' }}>{[areaOf(card.type), card.priority + ' priority', card.doneAt ? 'done ' + fdate(card.doneAt) : ''].filter(Boolean).join(' · ')}</div></div>
        </div>
        {card.note && <div style={{ fontSize: 13, lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>{card.note}</div>}
        {cardParts.length > 0 && <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}><span className="label">Parts · {calc.money(partsTotal(g, card.id), true)}</span>{cardParts.map(line)}</div>}
      </div>}
    </Shell>
  );
}

// ---------- Task ----------
type PM = { id?: string; kind: 'part' | CostKind; name: string; partNo: string; url: string; cost: string; qty: string; unit: string; status: (typeof PSTAT)[number] };
// #47: the pinned fault on a Repair task. Edit opens the fields in place.
/** Textarea that grows with its content instead of scrolling. */
export function GrowArea({ value, style, taRef, ...p }: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { value: string; taRef?: React.RefObject<HTMLTextAreaElement> }) {
  const own = useRef<HTMLTextAreaElement>(null), ref = taRef || own;
  useLayoutEffect(() => { const el = ref.current; if (el) { el.style.height = 'auto'; el.style.height = el.scrollHeight + 2 + 'px'; } }, [value, ref]);
  return <textarea ref={ref} value={value} {...p} style={{ ...style, resize: 'none', overflow: 'hidden' }} />;
}

const CONDS = ['Cold start', 'Warm engine', 'At idle', 'In gear', 'Under load', 'A/C on', 'Braking', 'Wet weather', 'Hot weather', 'Cold weather'];
// Description plus, for repairs, the fault details. Edited in place and saved with the task.
function WhatsWrong({ note, setNote, fault, setFault, repair, u, narrow }: { note: string; setNote: (s: string) => void; fault?: Fault; setFault: (f: Fault | undefined) => void; repair: boolean; u: string; narrow: boolean }) {
  const [custom, setCustom] = useState<string | null>(null);
  const fd: Fault = fault || { symptoms: '', conditions: [] };
  const put = (p: Partial<Fault>) => { const n = { ...fd, ...p }; setFault(n.symptoms || n.conditions.length || n.since || n.suspect || n.freq ? n : undefined); };
  const inner = { borderRadius: 10, border: '1px solid var(--line2)', background: 'var(--card)', color: 'var(--fg)', fontSize: 14 };
  const chip = (on: boolean) => ({ display: 'flex', alignItems: 'center', gap: 6, height: 32, padding: '0 16px', borderRadius: 999, fontSize: 13, border: `1px solid ${on ? 'var(--acc)' : 'var(--line2)'}`, background: on ? 'var(--accs)' : 'transparent', color: on ? 'var(--fg)' : 'var(--mut)' });
  const addCustom = () => { const c = (custom || '').trim(); if (c && !fd.conditions.includes(c)) put({ conditions: [...fd.conditions, c] }); setCustom(null); };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <Head label={repair ? 'What’s wrong' : 'Description'} count={`${note.length} / 140`} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: 12, borderRadius: 14, border: '1px solid var(--line2)', background: 'var(--card2)' }}>
        <GrowArea aria-label={repair ? 'What’s wrong' : 'Description'} placeholder={repair ? 'What happens? e.g. Pedal goes soft after a few hard stops' : 'What needs doing, in a line or two'} value={note} onChange={e => setNote(e.target.value)} rows={2}
          style={{ ...inner, padding: '12px 12px', lineHeight: 1.5, minHeight: 70, borderColor: note.length > 140 ? 'var(--down)' : 'var(--line2)' }} />
        {repair && <>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }} role="group" aria-label="When it happens">
            {[...CONDS, ...fd.conditions.filter(c => !CONDS.includes(c))].map(c => { const on = fd.conditions.includes(c); return <button key={c} type="button" className="plain to-fg" aria-pressed={on} onClick={() => put({ conditions: on ? fd.conditions.filter(x => x !== c) : [...fd.conditions, c] })} style={chip(on)}>{on && <Icon n="check" s={13} w={2.4} />}{c}</button>; })}
            {custom === null
              ? <button type="button" className="plain to-fg" onClick={() => setCustom('')} style={{ ...chip(false), borderStyle: 'dashed' }}>+ Custom</button>
              : <input autoFocus aria-label="Custom condition" placeholder="e.g. Over bumps" value={custom} onChange={e => setCustom(e.target.value)} onBlur={addCustom} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addCustom(); } else if (e.key === 'Escape') { e.stopPropagation(); setCustom(null); } }} style={{ ...inner, height: 32, padding: '0 14px', borderRadius: 999, width: 150 }} />}
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: narrow ? 'minmax(0,1fr)' : 'minmax(0,1fr) minmax(0,1fr) auto', gap: 10, alignItems: 'start' }}>
            <L label="First noticed"><input placeholder={'Odometer, ' + u} value={fd.since || ''} onChange={e => put({ since: e.target.value })} style={{ ...inner, height: 40, padding: '0 12px', fontFamily: 'var(--mono)' }} /></L>
            <L label="Suspect"><input placeholder="e.g. Vacuum leak" value={fd.suspect || ''} onChange={e => put({ suspect: e.target.value })} style={{ ...inner, height: 40, padding: '0 12px' }} /></L>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><span className="label">How often</span><div className="seg-full seg-card"><Seg value={fd.freq === 'once' ? 'rare' : fd.freq || ''} opts={[['always', 'Always'], ['often', 'Often'], ['rare', 'Rare']]} onPick={x => put({ freq: (x === (fd.freq === 'once' ? 'rare' : fd.freq) ? undefined : x) as Fault['freq'] })} /></div></div>
          </div>
        </>}
      </div>
    </div>
  );
}

// #47: diagnosis timeline. Typed entries (observation, test, result, repair) plus notes and plain events, newest first.
const DT: [DType | 'note', string, string, string, string][] = [['observation', 'Observation', 'Observations', '#4fc3d9', 'What did you notice? e.g. Smells rich at idle once warm'], ['test', 'Test', 'Tests', '#5b84ff', 'What did you check? e.g. Vacuum at idle = 17 inHg (17–21)'], ['result', 'Result', 'Results', '#b48cff', 'What did the tests show?'], ['repair', 'Repair', 'Repairs', '#3fcf8e', 'What will fix it? e.g. Replace the regulator, then re-test'], ['note', 'Note', 'Notes', '', 'Add an update — what you did, found, or what’s next. @ to mention'], ['inspection', 'Inspection', 'Inspection', '#c9d65b', ''], ['ai', 'AI', 'AI', '#8fa9ff', '']];
const VERD = { low: ['Low', 'var(--down)', '#f2685f22'], high: ['High', 'var(--down)', '#f2685f22'], ok: ['OK', 'var(--up)', '#3fcf8e22'] } as const;
/** Text with its manual page references ("Haynes p.142", or a bare "p.142" when the car has one manual) linked to that page. */
export function RefText({ text, mans }: { text: string; mans: Manual[] }): ReactNode {
  const rs = manualRefs(text, mans); if (!rs.length) return <LinkText text={text} />;
  let pos = 0; const out: ReactNode[] = [];
  rs.forEach(r => {
    out.push(<LinkText key={'t' + pos} text={text.slice(pos, r.start)} />);
    out.push(r.href ? <a key={'r' + r.start} href={r.href} target="_blank" rel="noopener noreferrer" title={`Open ${manualName(r.manual)} at page ${r.page}`} style={{ color: 'var(--acc)', whiteSpace: 'nowrap' }}><Icon n="book" s={12} style={{ verticalAlign: -2, marginRight: 3 }} />{r.label}</a>
      : <span key={'r' + r.start} title={`${manualName(r.manual)}, page ${r.page}`} style={{ color: 'var(--acc)', whiteSpace: 'nowrap' }}>{r.label}</span>);
    pos = r.end;
  });
  out.push(<LinkText key="end" text={text.slice(pos)} />);
  return <>{out}</>;
}
function Diagnosis({ f, g, car, cite, me, nav, narrow, done, waiting, patchActivity }: { f: CardForm; g: Calc['g']; car?: Vehicle; cite?: { label: string; n: number }; me: User; nav: Nav; narrow: boolean; done: boolean; waiting: boolean; patchActivity: (a: CardForm['activity']) => void }) {
  // Manual references: the book button (or the task's Manual lookup) puts "Haynes p.142" in the entry; the feed links it to the page.
  const mans = car?.manuals || [], [refOpen, setRefOpen] = useState(false);
  const putRef = (label: string) => {
    setNewNote(cur => { const el = noteRef.current, at = el && document.activeElement === el ? el.selectionStart : cur.length, before = cur.slice(0, at); return before + (before && !/\s$/.test(before) ? ' ' : '') + label + ' ' + cur.slice(at); });
    setRefOpen(false); requestAnimationFrame(() => noteRef.current?.focus());
  };
  useEffect(() => { if (cite) putRef(cite.label); }, [cite?.n]); // eslint-disable-line react-hooks/exhaustive-deps
  const refText = (t: string, k: string): ReactNode => <RefText key={k} text={t} mans={mans} />;
  const [filter, setFilter] = useState<DType | 'note' | 'all'>('all'), [chatOpen, setChatOpen] = useState('');
  const [editingNote, setEditingNote] = useState(''), [editDraft, setEditDraft] = useState(''), [historyOpen, setHistoryOpen] = useState('');
  const [dtype, setDtype] = useState<DType | 'note'>('note');
  // Hide updates: the change log (moves, edits) out of the feed; kept on this device.
  // Automatic updates are folded unless this person chose to show them.
  const [hideUp, setHideUp] = useState(() => localStorage.getItem('garage.hideUpdates') !== '0');
  const toggleUp = () => { localStorage.setItem('garage.hideUpdates', hideUp ? '0' : '1'); setHideUp(!hideUp); };
  const [newNote, setNewNote] = useState('');
  const [pics, setPics] = useState<{ id: string; src: string; video?: boolean; audio?: boolean }[]>([]), [picBusy, setPicBusy] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false); // pick one of the task's own photos to go with the entry
  const addPics = async (fs: File[]) => {
    if (!fs.length || picBusy) return;
    setPicBusy(true);
    try { const up = await Promise.all(fs.map(fl => upload(fl, 1400))); setPics(p => [...p, ...up.map(r => ({ id: r.id, src: r.src, ...(isVideo(r.type) ? { video: true } : isAudio(r.type) ? { audio: true } : {}) }))]); }
    catch (e) { nav.ask({ title: 'Couldn’t add the photo', body: (e as Error).message, label: 'OK', fn: () => {} }); }
    finally { setPicBusy(false); }
  };
  // Voice notes: record with the microphone, then the clip goes with the entry like a photo.
  const recRef = useRef<MediaRecorder | null>(null), [recSecs, setRecSecs] = useState<number | null>(null);
  useEffect(() => () => { const r = recRef.current; if (r && r.state !== 'inactive') { r.onstop = null; r.stop(); r.stream.getTracks().forEach(t => t.stop()); } }, []);
  useEffect(() => { if (recSecs === null) return; const t = setTimeout(() => setRecSecs(s => (s === null ? s : s + 1)), 1000); return () => clearTimeout(t); }, [recSecs]);
  const record = async () => {
    const r = recRef.current;
    if (r && r.state !== 'inactive') { r.stop(); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true }), rec = new MediaRecorder(stream), chunks: Blob[] = [];
      rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      rec.onstop = () => {
        stream.getTracks().forEach(t => t.stop()); setRecSecs(null); recRef.current = null;
        const type = (rec.mimeType || 'audio/webm').split(';')[0], ext = type.includes('mp4') ? 'm4a' : type.split('/')[1] || 'webm';
        if (chunks.length) addPics([new File(chunks, `Voice note ${new Date().toLocaleString('en-AU', { dateStyle: 'medium', timeStyle: 'short' })}.${ext}`, { type })]);
      };
      recRef.current = rec; rec.start(); setRecSecs(0);
    } catch { nav.ask({ title: 'Couldn’t use the microphone', body: 'Allow Garage to use the microphone in your browser’s settings, then try again. Recording needs Garage to be opened over https.', label: 'OK', fn: () => {} }); }
  };
  const [mentionPos, setMentionPos] = useState<number | null>(null);
  const [chosenMentions, setChosenMentions] = useState<Record<string, string>>({});
  const [activeMention, setActiveMention] = useState(0);
  const listId = useId(), noteRef = useRef<HTMLTextAreaElement>(null);
  const beforeMention = mentionPos === null ? '' : newNote.slice(0, mentionPos);
  const mentionMatch = beforeMention.match(/(?:^|\s)@([^@\n]*)$/);
  const mentionQuery = mentionMatch?.[1] ?? '';
  const query = mentionQuery.trim().toLowerCase();
  const matches = mentionMatch ? [
    ...tasks(g).filter(t => t.task.id !== f.id && t.task.title.toLowerCase().includes(query)).slice(0, 4).map(t => ({
      key: 'task:' + t.task.id, token: '@' + t.task.id, label: t.task.title,
      detail: 'Task · ' + (g.vehicles.find(v => v.id === t.vid)?.nickname || g.vehicles.find(v => v.id === t.vid)?.model || COLNAME[t.col]),
    })),
    ...g.users.filter(u => !u.removed && u.name.toLowerCase().includes(query)).slice(0, 4).map(u => ({
      key: 'user:' + u.id, token: '@user:' + u.id, label: u.name, detail: u.id === me.id ? 'User · You' : 'User',
    })),
  ] : [];
  const selected = Math.min(activeMention, Math.max(0, matches.length - 1));
  const moveMention = (pos: number | null) => { setMentionPos(pos); setActiveMention(0); };
  const chooseMention = (match: typeof matches[number]) => {
    if (mentionPos === null) return;
    const start = mentionPos - mentionQuery.length - 1, label = '@' + match.label;
    let token = label;
    for (let n = 2; chosenMentions[token] && chosenMentions[token] !== match.token; n++) token = `${label} (${n})`;
    setNewNote(newNote.slice(0, start) + token + ' ' + newNote.slice(mentionPos));
    setChosenMentions(prev => ({ ...prev, [token]: match.token }));
    requestAnimationFrame(() => {
      noteRef.current?.focus();
      noteRef.current?.setSelectionRange(start + token.length + 1, start + token.length + 1);
      moveMention(null);
    });
    moveMention(null);
  };
  const encodeNote = (note: string) => {
    const tokens = Object.keys(chosenMentions).sort((a, b) => b.length - a.length);
    let out = '';
    for (let i = 0; i < note.length;) {
      const token = tokens.find(t => note.startsWith(t, i) && (i === 0 || !/[\w@]/.test(note[i - 1])) && !/[\w-]/.test(note[i + t.length] || ''));
      if (token) { out += chosenMentions[token]; i += token.length; }
      else out += note[i++];
    }
    return out;
  };
  const who = (id?: string | null) => (id === me.id ? { name: 'You', color: me.color } : person(g, id) || { name: 'Someone', color: '#8d9099' });
  const ftime = (iso: string) => { const x = new Date(iso); return x.toLocaleDateString('en-AU', { month: 'short', day: 'numeric' }) + ' · ' + x.toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' }); };
  const kind = (a: Activity) => (a.kind === 'note' ? a.dtype || 'note' : 'event');
  const n = (k: DType) => f.activity.filter(a => a.dtype === k).length;
  const count = [n('observation') ? n('observation') + ' obs' : '', n('test') ? `${n('test')} test${n('test') > 1 ? 's' : ''}` : '', n('result') ? `${n('result')} result${n('result') > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · ');
  const created = f.activity.find(a => /^Task created|^Created from/.test(a.text));
  const creator = f.id ? who(f.createdBy || null) : who(me.id);
  const list = f.activity.filter(a => a !== created).reverse().filter(a => filter === 'all' || kind(a) === filter);
  // Consecutive tests by the same person share one table; folded, a run of automatic updates becomes one line.
  const groups: Activity[][] = [];
  list.forEach(a => { const last = groups[groups.length - 1]; if ((a.dtype === 'test' && last?.[0].dtype === 'test' && last[0].by === a.by) || (hideUp && kind(a) === 'event' && last && kind(last[0]) === 'event')) last.push(a); else groups.push([a]); });
  const add = () => {
    const t = encodeNote(newNote.trim()); if (!t && !pics.length) return;
    const a = { ...ev(t, me.id, 'note'), ...(pics.length ? { photos: pics } : {}) };
    patchActivity([...f.activity, dtype === 'note' ? a : { ...a, dtype, ...(dtype === 'test' ? { test: parseTest(t) } : {}) }]);
    setNewNote(''); setPics([]); setLinkOpen(false); setChosenMentions({}); moveMention(null);
  };
  const del = (a: Activity) => nav.ask({ title: 'Delete this entry?', body: 'It will be removed from the diagnosis.', label: 'Delete', fn: () => patchActivity(f.activity.filter(x => x.id !== a.id)) });
  const startEdit = (a: Activity) => { setEditingNote(a.id); setEditDraft(a.text); };
  const saveEdit = (a: Activity) => {
    const text = encodeNote(editDraft.trim());
    if (!text || text === a.text) { setEditingNote(''); setEditDraft(''); return; }
    const editedAt = new Date().toISOString();
    patchActivity(f.activity.map(x => x.id === a.id ? {
      ...x, text,
      editHistory: [...(x.editHistory || []), { text: x.text, editedAt, editedBy: me.id }]
    } : x));
    setEditingNote(''); setEditDraft('');
  };
  const body = (a: Activity) => { const ms = mentions(a.text, g); let pos = 0; const nodes: ReactNode[] = []; for (const m of ms) { nodes.push(refText(a.text.slice(pos, m.start), 't' + pos)); nodes.push(m.task ? <button type="button" className="plain" style={{ color: 'var(--acc)' }} key={m.start} onClick={() => { const t = m.task!; nav.open({ kind: 'card', vid: t.vid, form: cardForm(t.task, t.col, t.i) }); }} title={m.label.startsWith('#') ? m.task.task.title : undefined}>{m.label.startsWith('#') ? m.label : '@' + m.task.task.title}</button> : <b key={m.start} style={{ color: 'var(--acc)' }}>{m.label}</b>); pos = m.end; } nodes.push(refText(a.text.slice(pos), 'end')); return nodes; };
  const node = (color: string, hollow?: boolean) => <span style={{ position: 'absolute', left: -25, top: 3, width: 14, height: 14, borderRadius: '50%', boxSizing: 'border-box', background: hollow ? 'var(--card)' : color, border: hollow ? `3px solid ${color}` : undefined }} />;
  // One note can be pinned: it shows at the top of the feed as the task's current status.
  const pin = (a: Activity) => patchActivity(f.activity.map(x => (x.id === a.id ? { ...x, pinned: !a.pinned || undefined } : x.pinned ? { ...x, pinned: undefined } : x)));
  const pinned = f.activity.find(a => a.pinned && a.kind === 'note');
  const head = (label: string, color: string, meta: string, a?: Activity) => <div style={{ display: 'flex', gap: 8, alignItems: 'baseline' }}><span className="mono" style={{ fontSize: 11, fontWeight: 600, color, textTransform: 'uppercase', letterSpacing: '.06em' }}>{label}</span><span style={{ fontSize: 12, color: 'var(--mut)', flex: 1 }}>{meta}</span>{a && a.kind === 'note' && (a.dtype || 'note') === 'note' && me.role !== 'viewer' && <button type="button" className="plain to-fg" onClick={() => startEdit(a)} style={{ fontSize: 11, color: 'var(--mut)' }}>Edit</button>}{a && me.role !== 'viewer' && <button type="button" className="plain to-fg" aria-pressed={!!a.pinned} onClick={() => pin(a)} title={a.pinned ? 'Unpin' : 'Pin to the top as the current status'} style={{ fontSize: 11, color: a.pinned ? 'var(--acc)' : 'var(--mut)', alignSelf: 'center', display: 'flex', alignItems: 'center', gap: 3 }}><Icon n="pin" s={11} />{a.pinned ? 'Pinned' : 'Pin'}</button>}{a && <button type="button" className="plain ghost-del" onClick={() => del(a)} style={{ fontSize: 11, color: 'var(--mut)' }}>Delete</button>}</div>;
  const thumbs = (ps: { id: string; src: string; video?: boolean; audio?: boolean }[], rm?: (id: string) => void) => <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>{ps.map(x => x.audio ? <span key={x.id} style={{ display: 'flex', alignItems: 'center', gap: 4, maxWidth: '100%' }}><audio controls preload="metadata" src={x.src} aria-label="Voice note" style={{ height: 40, width: 260, maxWidth: '100%' }} />{rm && <button type="button" className="plain icon-btn" aria-label="Remove voice note" onClick={() => rm(x.id)}><Icon n="x" s={14} /></button>}</span> : <span key={x.id} style={{ position: 'relative' }}><button type="button" className="plain" aria-label={x.video ? 'Play video' : 'View photo'} onClick={() => nav.view(x.src, x.video)} style={{ position: 'relative', width: 72, height: 72, borderRadius: 10, overflow: 'hidden', background: 'var(--card2)', cursor: x.video ? 'pointer' : 'zoom-in', display: 'block' }}>{x.video ? <VideoThumb src={x.src} /> : <img src={x.src} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}</button>{rm && <button type="button" className="plain" aria-label={x.video ? 'Remove video' : 'Remove photo'} onClick={() => rm(x.id)} style={{ position: 'absolute', top: 4, right: 4, width: 20, height: 20, borderRadius: '50%', background: 'rgba(0,0,0,.7)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon n="x" s={12} /></button>}</span>)}</div>;
  const cur = DT.find(x => x[0] === dtype)!, has = !!newNote.trim() || pics.length > 0;
  return <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><span className="label">Diagnosis</span><span className="mono mut" style={{ fontSize: 11, flex: 1 }}>{count}</span>
      {!hideUp && f.activity.some(a => a.kind !== 'note') && <button type="button" className="plain to-fg" onClick={toggleUp} style={{ height: 28, padding: '0 12px', borderRadius: 999, border: '1px solid var(--line2)', fontSize: 12, color: 'var(--mut)', whiteSpace: 'nowrap' }}>Fold updates</button>}</div>
    {pinned && <div style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: '10px 12px', borderRadius: 12, border: '1px solid var(--accs)', background: 'var(--accs)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: 'var(--acc)' }}><Icon n="pin" s={12} /><span className="mono" style={{ fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.06em' }}>Current status</span><span style={{ color: 'var(--mut)', flex: 1 }}>{who(pinned.by).name} · {ftime(pinned.at)}</span>
        {me.role !== 'viewer' && <button type="button" className="plain to-fg" onClick={() => pin(pinned)} style={{ fontSize: 11, color: 'var(--mut)' }}>Unpin</button>}</div>
      <div style={{ fontSize: 13, lineHeight: 1.5, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{body(pinned)}</div>
      {!!pinned.photos?.length && thumbs(pinned.photos)}
    </div>}
    {me.role !== 'viewer' && <>
    <div onDragOver={e => e.preventDefault()} onDrop={e => { const fs = [...e.dataTransfer.files].filter(x => x.type.startsWith('image/')); if (fs.length) { e.preventDefault(); addPics(fs); } }} style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: 8, borderRadius: 14, border: '1px solid var(--line2)', background: 'var(--card2)' }}>
      <div role="radiogroup" aria-label="Entry type" className="noscroll drag-x" style={{ display: 'flex', gap: 6, overflowX: 'auto', flexWrap: narrow ? 'nowrap' : 'wrap' }}>
        {DT.filter(x => x[0] !== 'inspection' && x[0] !== 'ai').map(x => { const on = dtype === x[0]; return <button key={x[0]} type="button" role="radio" aria-checked={on} className="plain" onClick={() => setDtype(x[0])} style={{ height: 30, padding: '0 11px', borderRadius: 999, flex: 'none', display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: on ? 600 : 400, color: on ? 'var(--fg)' : 'var(--mut)', border: `1px solid ${on ? x[3] || 'var(--fg)' : 'var(--line2)'}`, background: on ? tint(x[3] || '#ffffff', '1f') : 'transparent' }}><span style={{ width: 7, height: 7, borderRadius: '50%', background: x[3] || 'var(--mut)' }} />{x[1]}</button>; })}
      </div>
      <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
        <GrowArea rows={3} taRef={noteRef} aria-label="Add an entry" aria-autocomplete="list"
          aria-controls={mentionMatch ? listId : undefined} aria-activedescendant={matches.length ? `${listId}-${selected}` : undefined}
          placeholder={cur[4]} value={newNote}
          onChange={e => { setNewNote(e.target.value); moveMention(e.target.selectionStart); }}
          onClick={e => moveMention(e.currentTarget.selectionStart)}
          onBlur={() => moveMention(null)}
          onKeyDown={e => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); add(); return; }
            if (!mentionMatch) return;
            if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); moveMention(null); }
            else if (matches.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
              e.preventDefault();
              setActiveMention((selected + (e.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length);
            } else if (matches.length && e.key === 'Enter' && !e.nativeEvent.isComposing) {
              e.preventDefault(); chooseMention(matches[selected]);
            }
          }}
          onKeyUp={e => { if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) moveMention(e.currentTarget.selectionStart); }}
          style={{ width: '100%', minWidth: 0, fontSize: 13, lineHeight: 1.5, minHeight: 64, padding: '7px 4px', background: 'transparent', border: 0, color: 'var(--fg)' }} />
        {mentionMatch && <div id={listId} role="listbox" aria-label="Matching tasks and users"
          style={{ position: 'absolute', left: 0, right: 0, top: '100%', zIndex: 5, maxHeight: 260, overflowY: 'auto', background: 'var(--card)', border: '1px solid var(--line2)', borderRadius: 10, boxShadow: '0 8px 24px rgba(0,0,0,.3)' }}>
          {matches.length ? matches.map((match, i) => <button key={match.key} id={`${listId}-${i}`} type="button" role="option" aria-selected={selected === i} className="plain"
            onMouseDown={e => e.preventDefault()} onClick={() => chooseMention(match)}
            style={{ display: 'block', width: '100%', textAlign: 'left', padding: '8px 10px', background: selected === i ? 'var(--card2)' : undefined }}>
            <b style={{ display: 'block', overflowWrap: 'anywhere' }}>{match.label}</b><span className="mut" style={{ fontSize: 11 }}>{match.detail}</span>
          </button>) : <div className="mut" style={{ padding: '8px 10px', fontSize: 12 }}>No matching tasks or users</div>}
        </div>}
      </div>
      <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 6 }}>
        <span className="mut" style={{ flex: 1, fontSize: 11 }}>{narrow ? '' : '@ to mention · Ctrl+Enter to add'}</span>
        {!!f.photos?.length && <div style={{ position: 'relative', flex: 'none' }}>
          <button type="button" className="plain icon-btn" title="Link a photo from this task" aria-label="Link a photo from this task" aria-expanded={linkOpen} onClick={() => setLinkOpen(!linkOpen)}><Icon n="image" s={17} /></button>
          {linkOpen && <>
            <div className="scrim" onClick={() => setLinkOpen(false)} />
            <div className="menu" role="dialog" aria-label="Task photos" style={{ right: 0, bottom: 40, width: 'min(264px, 80vw)', padding: 10, gap: 8 }}>
              <span className="label">Link a task photo</span>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(72px, 1fr))', gap: 6, maxHeight: 240, overflowY: 'auto' }}>
                {f.photos.map((x, i) => { const on = pics.some(y => y.id === x.id); return (
                  <button key={x.id} type="button" className="plain" aria-pressed={on} aria-label={`Photo ${i + 1}${x.phase ? ', ' + x.phase : ''}`} onClick={() => setPics(p => (on ? p.filter(y => y.id !== x.id) : [...p, { id: x.id, src: x.src }]))}
                    style={{ position: 'relative', aspectRatio: '1', borderRadius: 10, overflow: 'hidden', outline: on ? '2px solid var(--acc)' : '1px solid var(--line2)', outlineOffset: on ? -2 : -1 }}>
                    <img src={x.src} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                    {on && <span style={{ position: 'absolute', top: 4, right: 4, width: 20, height: 20, borderRadius: '50%', background: 'var(--acc)', color: 'var(--accfg)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon n="check" s={12} w={2.6} /></span>}
                  </button>); })}
              </div>
            </div>
          </>}
        </div>}
        {mans.length > 0 && <div style={{ flex: 'none' }}>
          <button type="button" className="plain icon-btn" title="Refer to a manual page" aria-label="Refer to a manual page" aria-expanded={refOpen} onClick={() => setRefOpen(!refOpen)}><Icon n="book" s={17} /></button>
          {refOpen && <>
            <div className="scrim" onClick={() => setRefOpen(false)} />
            <div className="menu" role="dialog" aria-label="Manual page" style={{ left: 0, right: 0, bottom: 40, padding: 10, gap: 8 }}>
              <span className="label">Refer to a manual page</span>
              <ManualSearch mans={mans} onCite={putRef} onEscape={() => setRefOpen(false)} />
            </div>
          </>}
        </div>}
        {typeof MediaRecorder !== 'undefined' && <button type="button" className="plain icon-btn" title={recSecs === null ? 'Record a voice note' : 'Stop recording'} aria-label={recSecs === null ? 'Record a voice note' : 'Stop recording'} aria-pressed={recSecs !== null} disabled={picBusy} onClick={() => void record()} style={{ flex: 'none', width: recSecs === null ? undefined : 'auto', padding: recSecs === null ? undefined : '0 10px', gap: 6, color: recSecs === null ? undefined : 'var(--down)' }}>
          {recSecs === null ? <Icon n="mic" s={17} /> : <><span style={{ width: 9, height: 9, borderRadius: 2, background: 'currentColor' }} /><span className="mono" style={{ fontSize: 12 }}>{Math.floor(recSecs / 60)}:{String(recSecs % 60).padStart(2, '0')}</span></>}
        </button>}
        <label className="plain icon-btn" title="Add photos, videos or audio" aria-label="Add photos, videos or audio" style={{ flex: 'none', cursor: picBusy ? 'wait' : 'pointer', opacity: picBusy ? 0.5 : 1 }}>
          <Icon n="camera" s={17} />
          <input type="file" accept="image/*,video/*,audio/*" multiple disabled={picBusy} onChange={e => { const fs = [...(e.target.files || [])]; e.target.value = ''; addPics(fs); }} style={{ display: 'none' }} />
        </label>
        <button type="button" className="plain" onClick={add} aria-label="Add entry" style={{ height: 34, padding: narrow ? 0 : '0 14px', width: narrow ? 34 : undefined, justifyContent: 'center', borderRadius: 999, fontSize: 13, fontWeight: 600, background: has ? 'var(--fg)' : 'var(--line)', color: has ? 'var(--bg)' : 'var(--mut)', display: 'flex', alignItems: 'center', gap: 6, flex: 'none' }}><Icon n="plus" s={14} w={2.2} />{!narrow && 'Add entry'}</button>
      </div>
    </div>
    {(pics.length > 0 || picBusy) && <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: -4 }}>{thumbs(pics, id => setPics(p => p.filter(x => x.id !== id)))}{picBusy && <span style={{ fontSize: 12, color: 'var(--mut)' }}>Uploading…</span>}</div>}
    </>}
    <div style={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
      {([['all', 'All', ''], ...DT.filter(x => x[0] !== 'inspection').map(x => [x[0], x[2], x[3]])] as [typeof filter, string, string][]).map(([k, l, c]) => { const on = filter === k; return <button key={k} type="button" className="plain to-fg" aria-pressed={on} onClick={() => setFilter(k)} style={{ height: 28, padding: '0 10px', borderRadius: 999, fontSize: 12, display: 'flex', alignItems: 'center', gap: 6, background: on ? 'var(--card2)' : 'transparent', color: on ? 'var(--fg)' : 'var(--mut)', fontWeight: on ? 600 : 400 }}>{c && <span style={{ width: 6, height: 6, borderRadius: '50%', background: c }} />}{l}</button>; })}
    </div>
    <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: 14, paddingLeft: 28, marginTop: 4 }}>
      <div style={{ position: 'absolute', left: 9, top: 8, bottom: 8, width: 2, background: 'var(--line)' }} />
      {groups.map(gr => {
        const a = gr[0], w = who(a.by), k = kind(a), t = DT.find(x => x[0] === k);
        if (k === 'test') return (
          <div key={a.id} style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: 6 }}>
            {node(t![3])}{head('Tests', t![3], `${w.name} · ${ftime(a.at)}`)}
            <div style={{ display: 'flex', flexDirection: 'column', borderRadius: 12, background: 'var(--card2)', padding: '2px 12px' }}>
              {gr.map((x, i) => { const tt = x.test || parseTest(x.text), v = tt.verdict && VERD[tt.verdict]; return (
                <div key={x.id} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 70px 80px 64px', gap: 10, alignItems: 'center', padding: '8px 0', fontSize: 13, borderTop: i ? '1px solid var(--line)' : undefined }}>
                  <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{tt.what}</span><span className="mono" style={{ fontWeight: 700 }}>{tt.reading}</span><span className="mono mut" style={{ fontSize: 11 }}>{tt.spec || '—'}</span>
                  {v ? <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 999, background: v[2], color: v[1], textAlign: 'center' }}>{v[0]}</span> : <button type="button" className="plain ghost-del" onClick={() => del(x)} style={{ fontSize: 11, color: 'var(--mut)', textAlign: 'center' }}>Delete</button>}
                </div>); })}
            </div>
          </div>
        );
        if (k === 'event' && hideUp) return (
          <button key={a.id} type="button" className="plain" aria-expanded={false} onClick={toggleUp} style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 8, padding: '8px 14px', borderRadius: 999, border: '1px dashed var(--line2)', fontSize: 12, color: 'var(--mut)', textAlign: 'left' }}>
            <span style={{ position: 'absolute', left: -23, top: 'calc(50% - 5px)', width: 10, height: 10, boxSizing: 'border-box', borderRadius: '50%', border: '2px solid var(--line2)' }} />
            <span aria-hidden style={{ fontSize: 9 }}>▶</span>
            <span style={{ flex: 1, minWidth: 0 }}><b style={{ color: 'var(--fg)', fontWeight: 500, whiteSpace: 'nowrap' }}>{gr.length} update{gr.length === 1 ? '' : 's'} folded</b>{!narrow && foldSum(gr) ? ' · ' + foldSum(gr) : ''}</span>
            <span style={{ color: 'var(--fg)', fontWeight: 600 }}>Show</span>
          </button>
        );
        const kept = a.photos?.filter(x => k !== 'event' || (f.photos || []).some(y => y.id === x.id)) || []; // a photo removed from the task drops off its event
        if (k === 'event') return (
          <div key={a.id} style={{ position: 'relative', display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', fontSize: 12, color: 'var(--mut)' }}>
            <span style={{ position: 'absolute', left: -23, top: 4, width: 10, height: 10, boxSizing: 'border-box', borderRadius: '50%', border: `2px solid ${/Done/.test(a.text) || /installed/i.test(a.text) ? 'var(--up)' : /photo/i.test(a.text) ? 'var(--warn)' : /part/i.test(a.text) ? '#e8b04b' : 'var(--acc)'}` }} />
            <span style={{ flex: 1 }}><b style={{ color: 'var(--fg)', fontWeight: 500 }}>{w.name}</b> · {body(a)}</span><span className="mono" style={{ fontSize: 10 }}>{ftime(a.at)}</span>
            {kept.length > 0 && <div style={{ flexBasis: '100%' }}>{thumbs(kept)}</div>}
          </div>
        );
        const color = t![3] || w.color, rep = k === 'repair';
        return (
          <div key={a.id} style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: 4 }}>
            {node(color, rep && !done)}{head(t![1], k === 'note' ? 'var(--mut)' : color, rep ? (done ? 'Done' : 'Planned' + (waiting ? ' · waiting on part' : '')) : `${w.name} · ${ftime(a.at)}`, a)}
            {editingNote === a.id ? <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
              <textarea autoFocus aria-label="Edit note" rows={3} value={editDraft} onChange={e => setEditDraft(e.target.value)} style={{ width: '100%', boxSizing: 'border-box', resize: 'vertical', padding: 9, borderRadius: 9, border: '1px solid var(--line2)', background: 'var(--card2)', color: 'var(--fg)', font: 'inherit', fontSize: 13, lineHeight: 1.5 }} />
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn-p" onClick={() => saveEdit(a)} disabled={!editDraft.trim()} style={{ height: 30, padding: '0 12px', fontSize: 12 }}>Save</button>
                <button type="button" className="btn" onClick={() => { setEditingNote(''); setEditDraft(''); }} style={{ height: 30, padding: '0 12px', fontSize: 12 }}>Cancel</button>
              </div>
            </div> : <div style={{ fontSize: 13, lineHeight: 1.5, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', color: rep && !done ? 'var(--mut)' : undefined }}>{body(a)}</div>}
            {k === 'note' && !!a.editHistory?.length && <>
              <button type="button" className="plain" aria-expanded={historyOpen === a.id} onClick={() => setHistoryOpen(historyOpen === a.id ? '' : a.id)} style={{ alignSelf: 'flex-start', fontSize: 11, color: 'var(--mut)', textDecoration: 'underline', textUnderlineOffset: 2 }}>{historyOpen === a.id ? 'Hide edit history' : 'Edit history'}</button>
              {historyOpen === a.id && <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '9px 11px', borderRadius: 10, background: 'var(--card2)' }}>
                {[...a.editHistory].reverse().map((entry, index) => <div key={index} style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                  <span className="mono" style={{ fontSize: 10, color: 'var(--mut)' }}>{who(entry.editedBy).name} · {ftime(entry.editedAt)}</span>
                  <div style={{ fontSize: 12, lineHeight: 1.5, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{body({ ...a, text: entry.text })}</div>
                </div>)}
              </div>}
            </>}
            {!!a.chat?.length && <>
              <button type="button" className="plain" aria-expanded={chatOpen === a.id} onClick={() => setChatOpen(chatOpen === a.id ? '' : a.id)} style={{ alignSelf: 'flex-start', fontSize: 12, color: 'var(--acc)' }}>{chatOpen === a.id ? 'Hide chat' : `View chat · ${a.chat.length} message${a.chat.length === 1 ? '' : 's'}`}</button>
              {chatOpen === a.id && <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '10px 12px', borderRadius: 12, background: 'var(--card2)' }}>
                {a.chat.map((m, i) => <div key={i} style={{ fontSize: 13, lineHeight: 1.5, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}><span className="mono" style={{ fontSize: 10, fontWeight: 600, letterSpacing: '.06em', textTransform: 'uppercase', color: m.role === 'ai' ? color : 'var(--mut)' }}>{m.role === 'ai' ? 'AI' : w.name}</span><div>{m.text}</div></div>)}
              </div>}
            </>}
            {!!a.photos?.length && thumbs(a.photos)}
          </div>
        );
      })}
      <div style={{ position: 'relative', display: 'flex', gap: 10, alignItems: 'center', fontSize: 12, color: 'var(--mut)' }}>
        <span style={{ position: 'absolute', left: -23, top: 4, width: 10, height: 10, borderRadius: '50%', background: creator.color }} />
        <span style={{ flex: 1 }}><b style={{ color: 'var(--fg)', fontWeight: 500 }}>{creator.name}</b> · {f.id ? (created ? created.text.replace('Task created', 'Created task') : 'Created this task') : 'Creating this task'}</span>
        <span className="mono" style={{ fontSize: 10 }}>{f.createdAt || created ? ftime(f.createdAt || created!.at) : f.id ? 'before tracking' : 'now'}</span>
      </div>
    </div>
  </div>;
}

const pillBox = { position: 'relative' as const, height: 36, padding: '0 12px', borderRadius: 999, display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 13, fontWeight: 500, whiteSpace: 'nowrap' as const, cursor: 'pointer' };
/** A pill that opens a native select: keeps keyboard and screen-reader support for free. */
function Pill({ label, value, opts, onPick, fg, bg, dot, icon, line, children }: { label: string; value: string; opts: [string, string][]; onPick: (v: string) => void; fg?: string; bg?: string; dot?: string; icon?: ReactNode; line?: boolean; children: ReactNode }) {
  return (
    <label className="hov" style={{ ...pillBox, color: fg || 'var(--fg)', background: line ? 'transparent' : bg || 'var(--card2)', border: line ? '1px solid var(--line2)' : undefined, paddingLeft: line && icon ? 5 : 12 }}>
      {dot && <span style={{ width: 7, height: 7, borderRadius: '50%', background: dot }} />}{icon}{children}<Icon n="chevron" s={13} style={{ opacity: 0.6 }} />
      <select aria-label={label} value={value} onChange={e => onPick(e.target.value)} style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer' }}>{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
    </label>
  );
}

/** The summary before an inspection is logged (8f): what passed, what failed, and what finishing does. */
function FinishInspection({ title, date, items, next, onBack, onFinish }: { title: string; date: string; items: CheckItem[]; next?: Reminder; onBack: () => void; onFinish: () => void }) {
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); onBack(); } }; window.addEventListener('keydown', h, true); return () => window.removeEventListener('keydown', h, true); }, [onBack]);
  const fails = items.filter(x => x.result === 'fail'), pass = items.length - fails.length, name = (x: CheckItem) => x.label + (x.note?.trim() ? ': ' + x.note.trim() : '');
  const nextDue = next && (next.repeatDays || next.repeatDist) ? [next.repeatDays ? fdate(nextDue0(next, date)).replace(/,? \d{4}$/, '') : ''].filter(Boolean).join('') : '';
  const tile = (n: number, l: string, c: string, bg: string) => <div style={{ flex: 1, borderRadius: 16, padding: 16, background: bg }}><div className="mono" style={{ fontSize: 28, fontWeight: 700, color: c }}>{n}</div><div style={{ fontSize: 13, color: c }}>{l}</div></div>;
  const step = (ic: IconName, c: string, text: ReactNode) => <div style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 14 }}><span style={{ width: 26, height: 26, flex: 'none', borderRadius: '50%', background: tint(c, '22'), color: c, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon n={ic} s={13} /></span><span>{text}</span></div>;
  return (
    <div onClick={onBack} style={{ position: 'fixed', inset: 0, zIndex: 70, background: 'rgba(0,0,0,.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div role="dialog" aria-modal="true" aria-label="Finish inspection" onClick={e => e.stopPropagation()} style={{ width: 'min(440px,100%)', maxHeight: '90vh', overflow: 'auto', background: 'var(--card)', border: '1px solid var(--line2)', borderRadius: 22, padding: 22, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div><div className="mono mut" style={{ fontSize: 11 }}>{title} · {fdate(date).replace(/,? \d{4}$/, '')}</div><div style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 28 }}>Finish inspection</div></div>
        <div style={{ display: 'flex', gap: 10 }}>{tile(pass, 'passed', 'var(--up)', 'rgba(63,207,142,.12)')}{tile(fails.length, 'failed', 'var(--down)', 'rgba(242,104,95,.12)')}</div>
        {fails.length > 0 && <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}><span className="label">Failed</span>
          {fails.map(x => <div key={x.id} style={{ border: '1px solid rgba(242,104,95,.45)', borderRadius: 12, padding: '10px 14px' }}><div style={{ fontWeight: 600 }}>{x.label}</div>{x.note?.trim() && <div style={{ fontSize: 13, color: 'var(--down)' }}>{x.note.trim()}</div>}</div>)}</div>}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}><span className="label">When you finish</span>
          {step('clipboard', '#c9d65b', <>Logged to <b>History</b>{fails.length ? ` with ${fails.length} failed item${fails.length > 1 ? 's' : ''}` : ''}</>)}
          {fails.map(x => <div key={x.id}>{step('plus', '#f2685f', <>New card in Maintenance: <b>{name(x)}</b></>)}</div>)}
          {nextDue && step('arrow', '#8d9099', <>Next check due <b>{nextDue}</b></>)}
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button type="button" className="btn" onClick={onBack} style={{ flex: 1, justifyContent: 'center', height: 44, boxSizing: 'border-box' }}>Back</button>
          <button type="button" className="btn-p" onClick={onFinish} autoFocus style={{ flex: 1, justifyContent: 'center', height: 44 }}>Finish and log</button>
        </div>
      </div>
    </div>
  );
}
const nextDue0 = (r: Reminder, date: string) => rollReminder(r, date, 0).dueDate || date;

function CardDialog({ d, set, calc, store, me, nav, narrow, close, done, dirty }: P<Extract<Dlg, { kind: 'card' }>>) {
  const g = calc.g, f = d.form, vid = d.vid, cid = f.id || f.pid!;
  const [pm, setPm] = useState<PM | null>(null);
  const [askAI, setAskAI] = useState(false);
  const up = (p: Partial<CardForm>) => set({ ...d, form: { ...f, ...p } });
  const ps = g.parts.filter(p => p.cardId === cid), ptot = partsTotal(g, cid), lb = +f.labour || 0;
  const users = people(g);
  const who = (id?: string | null) => person(g, id) || { name: 'Someone', color: '#8d9099' };
  // Changes to an existing task's activity are saved straight away, like parts.
  const patchCard = (p: Pick<Partial<CardForm>, 'activity' | 'photos' | 'files' | 'fault'>) => {
    up(p);
    if (f.id) store.update(g2 => { const b = structuredClone(g2.boards[vid]); (Object.keys(b) as (keyof typeof b)[]).forEach(k => { b[k] = b[k].map(x => (x.id === f.id ? { ...x, ...p } : x)); }); const g3 = { ...g2, boards: { ...g2.boards, [vid]: b } }; return p.activity ? linkBack(g3, f.id!, p.activity.map(a => a.text).join('\n'), me.id) : g3; });
  };
  const patchActivity = (activity: CardForm['activity']) => patchCard({ activity });
  // An Ask AI chat's entry is saved when an answer arrives, which can be after the panel or this task closed: work from the latest form.
  const live = useRef(d), open = useRef(true); live.current = d;
  useEffect(() => () => { open.current = false; }, []);
  const saveAi = (id: string, summary: string, chat: NonNullable<Activity['chat']>) => {
    const put = (l: Activity[]) => { const old = l.find(x => x.id === id), a: Activity = { ...(old || ev('', me.id, 'note')), id, dtype: 'ai', text: summary, chat, chatAt: new Date().toISOString(), summed: false }; return old ? l.map(x => (x.id === id ? a : x)) : [...l, a]; };
    if (open.current) set({ ...live.current, form: { ...live.current.form, activity: put(live.current.form.activity) } });
    if (f.id) store.update(g2 => { const b = structuredClone(g2.boards[vid]); (Object.keys(b) as (keyof typeof b)[]).forEach(k => { b[k] = b[k].map(x => (x.id === f.id ? { ...x, activity: put(x.activity || []) } : x)); }); return { ...g2, boards: { ...g2.boards, [vid]: b } }; });
  };
  // Changes the owner approved in Ask AI: notes and steps go on the task (saved now if it exists), parts on its list as Needed (#153).
  const applyAi = (acts: AiAction[]) => {
    const notes = acts.filter(a => a.k === 'note').map(a => ev(a.text, me.id, 'note')), adds = acts.filter(a => a.k === 'step'), sets = acts.filter(a => a.k === 'set'), parts = acts.filter(a => a.k === 'part');
    const mk = (a: AiAction): CheckItem => ({ id: uid(), label: a.text, result: null, ...(a.spec ? { spec: a.spec } : {}) });
    // New steps replace the list; a step it keeps (same wording) keeps its tick.
    const stepsOf = (old: CheckItem[]) => [...(sets.length ? sets.map(a => { const o = old.find(x => x.label.toLowerCase() === a.text.toLowerCase()); return o ? { ...o, spec: a.spec || o.spec } : mk(a); }) : old), ...adds.map(mk)];
    const put = <T extends { activity?: Activity[]; checklist?: CardForm['checklist'] }>(x: T): T => ({ ...x, activity: [...(x.activity || []), ...notes, ...(acts.length ? [ev(sets.length ? `Replaced the steps and applied ${acts.length - sets.length} other change${acts.length - sets.length === 1 ? '' : 's'} suggested by AI` : `Added ${acts.length} change${acts.length === 1 ? '' : 's'} suggested by AI`, me.id)] : [])], ...(adds.length || sets.length ? { checklist: stepsOf(x.checklist?.length ? x.checklist : cl) } : {}) });
    if (open.current) set({ ...live.current, form: put(live.current.form) });
    store.update(g2 => {
      const b = structuredClone(g2.boards[vid]);
      if (f.id) (Object.keys(b) as (keyof typeof b)[]).forEach(k => { b[k] = b[k].map(x => (x.id === f.id ? put(x) : x)); });
      return { ...g2, boards: { ...g2.boards, [vid]: b }, tools: [...g2.tools, ...acts.filter(a => a.k === 'tool').map(a => wantTool(a.text, `For “${live.current.form.title || f.title}”`, new Date().toISOString(), uid()))], parts: [...g2.parts, ...parts.map(x => ({ id: uid(), vid, cardId: cid, partNo: '', vendor: '', by: me.id, at: new Date().toISOString(), name: x.text, url: '', cost: '' as const, qty: x.qty || 1, status: 'Needed' as const }))] };
    });
  };
  // A copy of this task to start again later: New task and Reminders list it under Saved jobs.
  const saveAsJob = () => {
    const r = jobFromTask(g, vid, { title: f.title, note: f.note, priority: f.priority, lane: f.lane, checklist: f.checklist, labour: +f.labour || 0 }, cid);
    store.update(g2 => track({ ...g2, reminders: [...g2.reminders, r] }, me.id, vid, `saved "${r.title}" as a template`));
    nav.say(`Saved “${r.title}” as a template. Start it from New task or Reminders, under Saved jobs.`);
  };
  // A new reminder filled in from this task (title, description, priority, labour, checklist or parts), to set when it's due.
  const asReminder = () => {
    if (dirty && f.title.trim()) store.update(g2 => saveCard(g2, vid, f, me.id, calc.TODAY));
    nav.open({ kind: 'reminder', vid, form: remFormFromTask(g, vid, { title: f.title, note: f.note, priority: f.priority, lane: f.lane, checklist: f.checklist, labour: +f.labour || 0 }, cid) });
  };
  const [photoBusy, setPhotoBusy] = useState(''), photos = f.photos || [];
  const [receipt, setReceipt] = useState<ReceiptItem[] | null>(null);
  const [receiptBusy, setReceiptBusy] = useState(false);
  const importReceipt = async (file: File, attached = false) => {
    if (receiptBusy) return;
    setReceiptBusy(true);
    try {
      if (!attached) { const ref = await upload(file); patchCard({ files: [...(f.files || []), ref], activity: [...f.activity, ev('Attached receipt', me.id)] }); }
      const items = await receiptItems(file, g.ai?.enabled ? store.ai : undefined);
      setReceipt(items);
    } catch (e) { nav.ask({ title: 'Receipt import', body: (e as Error).message, label: 'OK', fn: () => {} }); }
    finally { setReceiptBusy(false); }
  };
  // Filed from the paperwork inbox with "read receipt": the file is already on the task, so it's only read.
  useEffect(() => { const r = d.receipt; if (r) void fetch(r.src).then(x => x.blob()).then(b => importReceipt(new File([b], r.name, { type: r.type }), true)); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Suggest parts: AI lists what the job needs, from the manual and the car's part numbers; the owner ticks what to add as Needed.
  const [ideas, setIdeas] = useState<{ busy?: boolean; err?: string; list?: (PartIdea & { on: boolean })[] } | null>(null);
  const suggestParts = async () => {
    const cfg = { ...AI0, ...g.ai }, v = g.vehicles.find(x => x.id === vid)!, have = g.parts.filter(p => p.cardId === cid).map(p => p.name.toLowerCase());
    setIdeas({ busy: true });
    try {
      const list = await askParts(cfg.shareManual ? v : { ...v, manuals: [] }, store.ai, [f.title, f.note].filter(Boolean).join('. '), cfg.shareSpecs ? aiData(calc, vid, 'specs') : '', isSmall(cfg));
      setIdeas({ list: list.map(x => ({ ...x, on: !have.includes(x.name.toLowerCase()) })) });
    } catch (e) { setIdeas({ err: (e as Error).message }); }
  };
  const acceptIdeas = () => {
    const items = (ideas?.list || []).filter(x => x.on);
    setIdeas(null);
    if (!items.length) return;
    store.update(g2 => ({ ...g2, parts: [...g2.parts, ...items.map(x => ({ id: uid(), vid, cardId: cid, partNo: x.partNo, vendor: '', by: me.id, at: new Date().toISOString(), name: x.name, url: '', cost: '' as const, qty: x.qty, unit: x.unit, status: 'Needed' as const }))] }));
    addEvent(`Added ${items.length} part${items.length === 1 ? '' : 's'} suggested by AI`);
  };
  const acceptReceipt = () => {
    const items = (receipt || []).filter(x => x.selected && x.name.trim() && Number.isFinite(x.cost) && x.cost >= 0 && Number.isFinite(x.qty) && x.qty >= 1);
    store.update(g2 => ({ ...g2, parts: [...g2.parts, ...items.map(x => ({ id: uid(), vid, cardId: cid, partNo: '', vendor: '', by: me.id, at: new Date().toISOString(), name: x.name.trim(), url: '', cost: x.cost, qty: x.qty, status: 'Ordered' as const }))] }));
    if (items.length) addEvent(`Imported ${items.length} receipt items`);
    setReceipt(null);
  };
  const addPhotos = async (files: File[]) => {
    if (!files.length || photoBusy) return;
    setPhotoBusy('Uploading…');
    const addedPhotos: NonNullable<CardForm['photos']> = [], addedFiles: NonNullable<CardForm['files']> = [];
    const errors: string[] = [];
    try {
      for (const fl of files) {
        try {
          const r = await upload(fl, 1400);
          if (['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(r.type)) addedPhotos.push({ id: r.id, src: r.src });
          else addedFiles.push(r);
        } catch (e) { errors.push(fl.name + ': ' + (e as Error).message); }
      }
      const n = addedPhotos.length + addedFiles.length;
      if (n) patchCard({ photos: [...photos, ...addedPhotos], files: [...(f.files || []), ...addedFiles], activity: [...f.activity, { ...ev(n === 1 ? 'Added a photo or attachment' : `Added ${n} photos and attachments`, me.id), ...(addedPhotos.length ? { photos: addedPhotos.map(x => ({ id: x.id, src: x.src })) } : {}) }] });
      if (errors.length) nav.ask({ title: 'Some files could not be added', body: errors.join('; '), label: 'OK', fn: () => {} });
    } finally { setPhotoBusy(''); }
  };
  const addEvent = (text: string) => patchActivity([...f.activity, ev(text, me.id)]);
  // Links are saved straight away; the dialog's copy of the activity picks up the events they add.
  const relink = (to: string, kind: LinkKind | null) => {
    const g2 = setLink(g, f.id!, to, kind, me.id), a = tasks(g2).find(x => x.task.id === f.id)?.task.activity || [];
    store.update(() => g2); up({ activity: [...f.activity, ...a.filter(x => !f.activity.some(y => y.id === x.id))] });
  };
  const onBoard = f.id ? Object.values(g.boards[vid] || {}).flat().find(x => x.id === f.id) : undefined, sched = !!onBoard?.scheduleId;
  // Done goes through Log service: save the card where it was, then log it (saving the log moves it to Done).
  const logIt = () => {
    const g2 = saveCard(g, vid, { ...f, checklist: cl.length ? cl : f.checklist, col: f.origCol && f.origCol !== 'done' ? f.origCol : 'backlog' }, me.id, calc.TODAY), t = Object.values(g2.boards[vid]).flat().find(x => x.id === cid)!;
    store.update(() => g2);
    const v = g2.vehicles.find(x => x.id === vid)!;
    nav.open({ kind: 'record', vid, form: logForm(g2, vid, t, calc.stats(v).odo, calc.TODAY) });
  };
  const save = () => { if (!f.title.trim()) return; if (f.col === 'done' && f.origCol !== 'done') return logIt(); store.update(g2 => saveCard(g2, vid, f, me.id, calc.TODAY)); done(); };
  const savePm = (e: FormEvent) => {
    e.preventDefault(); e.stopPropagation(); if (!pm || !pm.name.trim()) return;
    const cost = pm.kind !== 'part', data = { name: pm.name.trim(), partNo: cost ? '' : pm.partNo.trim(), url: pm.url.trim(), cost: +pm.cost || 0, qty: cost ? 1 : toQty(pm.qty), unit: cost ? undefined : pm.unit || undefined, status: cost ? 'Installed' as const : pm.status, kind: kindToSave(pm.kind, pm.name.trim()) };
    store.update(g2 => ({ ...g2, parts: pm.id ? g2.parts.map(x => (x.id === pm.id ? { ...x, ...data } : x)) : [...g2.parts, { id: uid(), vid, cardId: cid, vendor: '', by: me.id, at: new Date().toISOString(), ...data }] }));
    addEvent(pm.id ? `Edited ${cost ? COSTNAME[pm.kind as CostKind].toLowerCase() + ' cost' : 'part'} “${data.name}”` : cost ? `Added ${COSTNAME[pm.kind as CostKind].toLowerCase()} cost “${data.name}”` : `Added part “${data.name}” to the parts list`);
    setPm(null);
  };
  const cycle = (id: string, cur: PM['status'], name: string) => {
    const nx = PSTAT[(PSTAT.indexOf(cur) + 1) % PSTAT.length];
    const r = setPartStatus(g, id, nx, me.id);
    store.update(() => r.g);
    if (!f.id) { addEvent(`Marked “${name}” as ${nx === 'In stock' ? 'in stock' : nx.toLowerCase()}`); return; }
    // Keep the dialog's copy of the task in step with the events setPartStatus added on the board.
    const onBoard = Object.values(r.g.boards[vid]).flat().find(x => x.id === f.id)?.activity || [];
    const activity = [...f.activity, ...onBoard.filter(a => !f.activity.some(x => x.id === a.id))].sort((a, b) => a.at.localeCompare(b.at));
    up({ activity, ...(r.moved ? { col: 'parts' as const, origCol: 'parts' as const, origIdx: 0 } : r.ready ? { col: 'backlog' as const, origCol: 'backlog' as const, origIdx: 0 } : {}) });
  };
  const needN = ps.filter(p => p.status === 'Needed' && !isCost(p)).length;
  const repair = laneOf({ type: f.type, lane: f.lane } as Task) === 'repairs';
  const T = calc.TODAY, short = (d: string) => fdate(d).replace(/,? \d{4}$/, '');
  const veh = g.vehicles.find(x => x.id === vid)!, odoNow = calc.stats(veh).odo;
  const rem = onBoard?.scheduleId ? g.reminders.find(r => r.id === onBoard.scheduleId) : undefined, ri = rem && !rem.done ? calc.remInfo(rem, odoNow) : undefined;
  const src = onBoard?.sourceInspectionId ? g.records.find(r => r.id === onBoard.sourceInspectionId) : undefined;
  const snoozed = !!onBoard?.snoozedUntil && onBoard.snoozedUntil > T;
  const dueSt = f.col !== 'backlog' || snoozed ? '' : ri ? (ri.rank === 0 ? 'Overdue · ' + ri.short.replace(/ overdue| over/, '') : ri.rank === 1 ? 'Due · ' + ri.short : '') : src ? 'Due' : '';
  // When the schedule was last done: the newest history entry for it (with its odometer), else the reminder's own date.
  const lastRec = rem ? remHistory(g, rem)[0] : undefined, lastDate = lastRec?.date || rem?.lastDone || '';
  const lastDone = lastDate ? [lastRec && +lastRec.odo > 0 ? calc.dist(+lastRec.odo) : '', fdate(lastDate)].filter(Boolean).join(' · ') : '';
  const every = rem ? [rem.repeatDays ? fmtEvery(+rem.repeatDays) : rem.repeatMonths ? fmtMonths(+rem.repeatMonths) : '', rem.repeatDist ? `${(+rem.repeatDist).toLocaleString()} ${calc.u}` : ''].filter(Boolean).join(' or ') : '';
  const lane = f.lane || laneOf({ type: f.type } as Task), laneC = LANES.find(l => l[0] === lane)![3];
  const remCl = useState(() => (rem?.checklist || []).filter(Boolean).map(label => ({ id: uid(), label, result: null } as CheckItem)))[0];
  const cl = f.checklist?.length ? f.checklist : f.origCol !== 'done' ? remCl : [], insp = cl.length > 0;
  // A pass/fail check (inspection) or a service's steps, ticked off as you go.
  const steps = insp && !rem?.isCheck && f.type !== 'Inspection', pf = insp && !steps; // pf: a pass/fail inspection, which keeps its own layout
  const [title0] = useState(f.title), [editTitle, setEditTitle] = useState(!f.id);
  const [ww0, setWw0] = useState<{ note: string; fault?: Fault } | null>(null); // What's wrong as it was, while editing it
  const [io, setIo] = useState({ odo: String(odoNow), date: T }), [finishing, setFinishing] = useState(false);
  // Phone: the task is full screen with Details / Parts / Diagnosis tabs and its two likely next moves at the bottom.
  const [mtab, setMtab] = useState<'details' | 'parts' | 'check' | 'diag'>('details'), showT = (k: typeof mtab) => !narrow || pf || k === mtab;
  // Desktop: the left side's tabs. Diagnosis is always open on the right.
  const [ltab, setLtab] = useState<'parts' | 'check' | 'photos'>(steps ? 'check' : 'parts'), onL = (k: typeof ltab) => narrow || ltab === k;
  const [hist, setHist] = useState(false), [back, setBack] = useState({ date: '', odo: '', err: '' });
  const [look, setLook] = useState(false), [cite, setCite] = useState<{ label: string; n: number }>(), mans = veh.manuals || [];
  const manBtn = mans.length ? <button type="button" className="plain to-fg" onClick={() => setLook(true)} title="Search this car's manuals" style={{ flex: 'none', height: 32, alignSelf: 'center', padding: '0 12px', borderRadius: 999, border: '1px solid var(--line2)', fontSize: 13, display: 'flex', alignItems: 'center', gap: 6, color: 'var(--mut)', ...(narrow ? { width: 32, padding: 0, justifyContent: 'center' } : {}) }} aria-label="Manual"><Icon n="book" s={13} />{!narrow && 'Manual'}</button> : null;
  const [wbAdd, setWbAdd] = useState<string[]>([]), [wb, setWb] = useState(false), drawOn = (src: string) => { setWbAdd([src]); setWb(true); };
  // The whiteboard opens full screen; a new task needs saving first, since the drawing is stored against it.
  const wbBtn = <button type="button" className="plain to-fg" disabled={!f.id} title={f.id ? 'Open the whiteboard full screen' : 'Add the task first, then draw on its whiteboard'} onClick={() => setWb(true)} style={{ marginLeft: 'auto', flex: 'none', height: 32, alignSelf: 'center', padding: '0 12px', borderRadius: 999, border: '1px solid var(--line2)', fontSize: 13, display: 'flex', alignItems: 'center', gap: 6, color: 'var(--mut)', opacity: f.id ? 1 : 0.5, ...(narrow ? { width: 32, padding: 0, justifyContent: 'center' } : {}) }} aria-label="Whiteboard"><Icon n="whiteboard" s={13} />{!narrow && 'Whiteboard'}</button>; // phone: icon only, so it fits beside the four tabs
  const job = !!f.id && f.origCol !== 'done' && !pf; // an open task: Update and Complete in the footer
  const [confirm, setConfirm] = useState(''); // '' closed; ' ' open; otherwise the odometer problem
  const delTask = () => nav.ask({ title: 'Delete this task?', body: `“${f.title || 'Untitled'}” and its photos and notes will be removed from the board. Service history is not affected.`, label: 'Delete task', fn: () => { store.update(g2 => deleteCard(g2, vid, f.id!)); close(); } });
  const closeX = () => (dirty && f.title.trim() ? save() : close());
  const setItem = (id: string, p: Partial<CheckItem>) => up({ checklist: cl.map(x => (x.id === id ? { ...x, ...p } : x)) });
  const finishIt = () => {
    const g2 = saveCard(g, vid, { ...f, checklist: cl, col: f.origCol && f.origCol !== 'done' ? f.origCol : 'backlog' }, me.id, T), t = Object.values(g2.boards[vid]).flat().find(x => x.id === cid)!;
    const r = saveRecord(g2, vid, { ...logForm(g2, vid, t, odoNow, T), odo: io.odo, date: io.date || T }, me.id, T);
    if ('odoErr' in r) { setConfirm(r.odoErr); return; }
    store.update(() => r.g); done();
  };

  // Labour is now added as a part; the row only stays for tasks saved with labour so that cost can still be edited.
  const [oldLabour] = useState(() => lb > 0);
  const dueIn = f.due ? days(calc.TODAY, f.due) : null;
  const dateRef = useRef<HTMLInputElement>(null);
  const drive = f.drive || 'N/A', dc = DRIVE[drive].color, tc = TCOL[f.type] || 'var(--mut)';
  const added = f.createdAt ? new Date(f.createdAt).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' }) : '';
  const kicker = rem ? [tnum(onBoard || {}), rem.title, every ? '↻ every ' + every : '', ].filter(Boolean).join(' · ')
    : src ? [tnum(onBoard || {}), `Raised by ${src.title}`, short(src.date)].filter(Boolean).join(' · ') : f.id ? [tnum(onBoard || {}), f.createdBy ? `Added by ${f.createdBy === me.id ? 'You' : who(f.createdBy).name}` : '', added].filter(Boolean).join(' · ') : 'New task';
  const btn = narrow ? { height: 44, padding: '0 20px', fontSize: 14 } : { height: 36, padding: '0 16px', fontSize: 13 };
  const row = (i: number) => ({ display: 'flex', gap: 10, alignItems: 'center', padding: '12px 14px', borderTop: i ? '1px solid var(--line)' : undefined });
  const saveDone = () => { if (f.title.trim()) logIt(); };

  const head = (
    <div style={{ padding: narrow ? '14px 16px 14px' : '22px 22px 18px', display: 'flex', flexDirection: 'column', gap: 14, borderBottom: '1px solid var(--line)' }}>
      {narrow && <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <button type="button" className="plain icon-btn" onClick={closeX} title="Close" aria-label="Close"><Icon n="x" /></button>
        <span style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, fontSize: 13, color: 'var(--mut)' }}><span style={{ width: 6, height: 6, borderRadius: '50%', background: laneC }} />{laneName(veh, lane)}</span>
        {mans.length > 0 && <button type="button" className="plain icon-btn" onClick={() => setLook(true)} title="Search this car's manuals" aria-label="Manual"><Icon n="book" /></button>}
        {!insp && g.ai?.enabled && f.title.trim() ? <button type="button" className="plain icon-btn" onClick={() => setAskAI(true)} title="Ask AI about this task" aria-label="Ask AI"><Icon n="sparkle" /></button> : <span style={{ width: 32 }} />}
      </div>}
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 16 }}>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
          <span className="mono mut" style={{ fontSize: 11, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={kicker}>{kicker}</span>
          {editTitle ? <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <input required aria-label="Task title" placeholder="Task title" maxLength={60} value={f.title} onChange={e => up({ title: e.target.value })} autoFocus
              onKeyDown={e => { if (!f.id) return; if (e.key === 'Enter') { e.preventDefault(); if (f.title.trim()) setEditTitle(false); } else if (e.key === 'Escape') { e.nativeEvent.stopPropagation(); up({ title: title0 }); setEditTitle(false); } }}
              style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: narrow ? 24 : 28, lineHeight: 1.2, background: 'transparent', border: f.id ? '1px solid var(--acc)' : 0, borderRadius: f.id ? 10 : 0, padding: f.id ? '2px 10px' : 0, color: 'var(--fg)', width: '100%', minWidth: 0 }} />
            {f.id && <span className="mono mut" style={{ fontSize: 11, flex: 'none' }}>{f.title.length} / 60</span>}
          </span>
            : <button type="button" className="plain dim" onClick={() => setEditTitle(true)} title="Rename" style={{ display: 'flex', alignItems: 'center', gap: 10, fontFamily: 'var(--serif)', fontWeight: 600, fontSize: narrow ? 24 : 28, lineHeight: 1.2, textAlign: 'left' }}>{f.title}<Icon n="pencil" s={16} style={{ opacity: 0.5, flex: 'none' }} /></button>}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', flex: 'none' }} title={`Parts ${calc.money(ptot, true)} + labour ${calc.money(lb, true)}`}>
          <span className="label">Cost so far</span><span className="mono" style={{ fontWeight: 700, fontSize: narrow ? 20 : 26 }}>{calc.money(ptot + lb, true)}</span>
        </div>
        <Assignee users={users} me={me.id} value={f.assignee || ''} onChange={id => up({ assignee: id })} />
        {!narrow && <button type="button" className="plain icon-btn" onClick={close} title="Close" aria-label="Close"><Icon n="x" /></button>}
      </div>
      {/* Lane, status, driving limit, area, priority and target date: always visible chips. */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <Pill label="Lane" value={lane} onPick={v => up({ lane: v as Lane })} opts={LANES.map(([k]) => [k, laneName(veh, k)])} dot={laneC}>{laneName(veh, lane)}</Pill>
          <Pill label="Status" value={f.col} onPick={v => up({ col: v as CardForm['col'] })} opts={COLS.map(([k, l]) => [k, l])} dot={dueSt ? 'var(--down)' : COLS.find(c => c[0] === f.col)![2]} fg={dueSt ? 'var(--down)' : undefined}>{dueSt || COLNAME[f.col]}</Pill>
          {!pf && !rem && <Pill label="Until this is fixed, the car is good for" value={drive} onPick={v => up({ drive: v as Drive })} opts={(Object.keys(DRIVE) as Drive[]).map(k => [k, k === 'N/A' ? 'No driving limits' : `${DRIVE[k].label} until fixed`])}
            fg={drive === 'N/A' ? 'var(--mut)' : dc} bg={drive === 'N/A' ? undefined : tint(dc, '22')} icon={drive !== 'N/A' && <Icon n="alert" s={14} w={2.2} />}>{drive === 'N/A' ? 'No driving limits' : DRIVE[drive].label}</Pill>}

          {f.type === 'Inspection' || f.type === 'Registration' ? <span style={{ ...pillBox, color: tc, background: tint(tc, '22') }}>{f.type}</span>
            : <Pill label="Area" value={areaOf(f.type)} onPick={v => up({ type: v })} opts={AREAS.map(x => [x, x])} fg={tc} bg={tint(tc, '22')}>{areaOf(f.type)}</Pill>}
          {!insp && <Pill label="Priority" value={f.priority} onPick={v => up({ priority: v as CardForm['priority'] })} opts={['High', 'Medium', 'Low'].map(x => [x, x])} dot={PRIO[f.priority]}>{f.priority}</Pill>}
          {!rem && <label className="hov" style={{ ...pillBox, border: '1px solid var(--line2)', color: 'var(--mut)', fontWeight: 400 }}>
            {f.due ? <>Target <b className="mono" style={{ color: 'var(--fg)' }}>{new Date(f.due + 'T00:00').toLocaleDateString('en-AU', { day: 'numeric', month: 'short' })}</b> · {dueIn! < 0 ? `${-dueIn!}d late` : dueIn === 0 ? 'today' : `in ${dueIn} day${dueIn === 1 ? '' : 's'}`}</> : 'Set target date'}
            <input ref={dateRef} type="date" aria-label="Target date" value={f.due} onChange={e => up({ due: e.target.value })} onClick={() => { try { dateRef.current?.showPicker(); } catch { /* older browsers: native input still works */ } }} style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer' }} />
          </label>}
        </div>
      </div>
      {rem && f.id && <button type="button" className="plain dim" onClick={() => setHist(true)} title="Pick from service history" style={{ alignSelf: 'flex-start', minHeight: 36, display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: 'var(--fg)' }}><Icon n="history" s={14} style={{ flex: 'none', color: 'var(--mut)' }} /><span style={{ textDecoration: 'underline', textDecorationColor: 'var(--mut)', textUnderlineOffset: 3 }}>Last done {lastDone ? <b>{lastDone}</b> : 'not logged yet'}</span></button>}
      {rem && !insp && <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', borderRadius: 12, background: 'color-mix(in srgb, var(--info) 14%, transparent)', color: 'var(--info)', fontSize: 13, lineHeight: 1.45 }}>
        <Icon n="bell" s={16} style={{ flex: 'none' }} />
        <span style={{ flex: 1 }}>From the <b>{rem.title}</b> schedule.{ri && (rem.dueDate || rem.dueOdo !== '') ? ` ${ri.rank === 0 ? 'Was due' : 'Due'} ${[rem.dueDate ? short(rem.dueDate) : '', rem.dueOdo !== '' && rem.dueOdo != null ? `${(+rem.dueOdo).toLocaleString()} ${calc.u}` : ''].filter(Boolean).join(' or ')}.` : ''} Moving this to Done logs it to History and sets the next due date.</span>
        <button type="button" className="plain" onClick={() => nav.open({ kind: 'reminder', vid, form: remEditForm(rem) })} style={{ fontWeight: 600, flex: 'none' }}>Edit schedule</button>
      </div>}
      {src && (() => { const ck = src.checks || [], next = g.reminders.find(r => r.id === src.remId); return (
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', borderRadius: 12, background: 'color-mix(in srgb, var(--check) 14%, transparent)', color: 'var(--check)', fontSize: 13, lineHeight: 1.45 }}>
          <Icon n="clipboard" s={16} style={{ flex: 'none' }} />
          <span style={{ flex: 1 }}>Failed in <b>{src.title}</b> on {short(src.date)}{ck.length ? ` · ${ck.filter(x => x.done).length} of ${ck.length} passed` : ''}. The check was logged{next?.dueDate && !next.done ? ` and moved on to ${short(next.dueDate)}` : ''}.</span>
          <button type="button" className="plain" onClick={() => nav.open({ kind: 'entry', vid, id: src.id })} style={{ fontWeight: 600, flex: 'none' }}>Open inspection</button>
        </div>); })()}
    </div>
  );

  return <>
    <Shell bare full={narrow} noCta={job} head={head} title={f.id ? 'Edit task' : 'New task'} width={1100} narrow={narrow} onClose={close} onSave={save} dirty={dirty} valid={!!f.title.trim()} cta={insp ? 'Save for later' : f.id ? 'Save task' : 'Add task'} ctaOff={insp || (sched && f.origCol !== 'done')}
      after={job ? undefined : steps ? <button type="button" className="btn-p" disabled={!f.title.trim()} onClick={saveDone} style={btn}><Icon n="check" s={16} w={2.2} />Done · log it</button>
        : pf ? <button type="button" className="btn-p" disabled={cl.some(x => !x.result)} title={cl.some(x => !x.result) ? 'Mark every item pass or fail first' : undefined} onClick={() => setFinishing(true)} style={{ ...btn, opacity: cl.some(x => !x.result) ? 0.45 : 1, cursor: cl.some(x => !x.result) ? 'not-allowed' : 'pointer' }}><Icon n="check" s={16} w={2.2} />Finish inspection</button>
        : sched && f.origCol !== 'done' ? <button type="button" className="btn-p" disabled={!f.title.trim()} onClick={saveDone} style={btn}><Icon n="check" s={16} w={2.2} />Done · log it</button> : undefined}
      footer={me.role === 'viewer' ? null : job ? <>
        <span style={{ marginRight: 'auto', display: 'flex', gap: 8, alignItems: 'center', flexDirection: 'row-reverse' }}>
          {g.ai?.enabled && f.title.trim() && <button type="button" className="plain" onClick={() => setAskAI(true)} title="Ask AI about this task" aria-label="Ask AI" style={{ ...btn, ...(narrow ? { width: 44, padding: 0, justifyContent: 'center' } : {}), borderRadius: 999, background: 'var(--accs)', color: 'var(--acc)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}><Icon n="sparkle" />{!narrow && 'Ask AI'}</button>}
          <Dots items={[...(sched ? [['Snooze 7 days', () => { store.update(g2 => snoozeCard(saveCard(g2, vid, f, me.id, calc.TODAY), vid, f.id!, me.id, calc.TODAY)); close(); }], ['Skip this time', () => { store.update(g2 => skipCard(g2, vid, f.id!, me.id, calc.TODAY)); close(); }]] as [string, () => void][] : []), ['Open the full log form', saveDone], ...(f.id ? [['Make a reminder from this', asReminder] as [string, () => void], ['Save as template', saveAsJob] as [string, () => void], ['Copy link', () => { navigator.clipboard.writeText(`${location.origin}/task/${encodeURIComponent(f.id!)}`).then(() => nav.say('Link copied'), () => nav.say('Couldn’t copy the link')); }] as [string, () => void]] : []), ...(sched ? [] : [['Delete task', delTask, true] as [string, () => void, boolean]])]} left />
        </span>
        <button type="button" className="btn-p" disabled={!f.title.trim()} onClick={() => setConfirm(' ')} style={{ ...btn, background: 'var(--up)', color: 'var(--upfg)', ...(narrow ? { flex: 1, justifyContent: 'center' } : {}) }}><Icon n="check" s={16} w={2.2} />{narrow ? 'Complete' : 'Complete job'}</button>
        <button type="submit" className="btn" disabled={!f.title.trim()} style={{ ...btn, boxSizing: 'border-box', ...(narrow ? { flex: 1, justifyContent: 'center' } : {}) }}>{narrow ? 'Update' : 'Update job'}</button>
      </> : <>
        {sched && f.origCol !== 'done' && <span style={{ display: 'flex', gap: 16 }}>
          <button type="button" className="plain to-fg" onClick={() => { store.update(g2 => snoozeCard(saveCard(g2, vid, f, me.id, calc.TODAY), vid, f.id!, me.id, calc.TODAY)); close(); }} style={{ color: 'var(--mut)', fontSize: 14 }}>Snooze 7 days</button>
          <button type="button" className="plain to-fg" onClick={() => { store.update(g2 => skipCard(g2, vid, f.id!, me.id, calc.TODAY)); close(); }} title="The schedule moves on to its next date. Nothing is logged." style={{ color: 'var(--mut)', fontSize: 14 }}>Skip this time</button>
        </span>}
        <span style={{ marginRight: 'auto' }}>{f.id && !sched && insp ? <Dots items={[['Delete task', delTask, true]]} left /> : f.id && !sched && <button type="button" className="plain" onClick={delTask} style={{ color: 'var(--down)', fontSize: 14 }}>Delete task</button>}</span>
        {!insp && g.ai?.enabled && f.title.trim() && <button type="button" className="plain" onClick={() => setAskAI(true)} title="Ask AI about this task" style={{ ...btn, borderRadius: 999, background: 'var(--accs)', color: 'var(--acc)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}><Icon n="sparkle" />Ask AI</button>}
        {!insp && <button type="button" className="btn" onClick={close} style={btn}>Cancel</button>}
        {f.id && f.origCol !== 'done' && !sched && !insp && <button type="button" className="btn" disabled={!f.title.trim()} onClick={saveDone} style={{ ...btn, display: 'flex', alignItems: 'center', gap: 8 }}><Icon n="check" s={16} w={2.2} />Done · log it</button>}
      </>}>
      {pf ? <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: narrow ? '18px 16px' : '20px 22px' }}>
        <Head label="Checklist" count={steps ? `${cl.filter(x => x.result === 'pass').length} of ${cl.length} done` : [['pass', 'pass'], ['fail', 'fail']].map(([k, l]) => { const n = cl.filter(x => x.result === k).length; return n ? `${n} ${l}` : ''; }).concat(cl.some(x => !x.result) ? [`${cl.filter(x => !x.result).length} to check`] : []).filter(Boolean).join(' · ')} />
        {cl.map(x => steps ? (
          <button key={x.id} type="button" className="plain" aria-pressed={x.result === 'pass'} onClick={() => setItem(x.id, { result: x.result === 'pass' ? null : 'pass' })} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 12px', borderRadius: 12, background: 'var(--card2)' }}>
            <span style={{ width: 20, height: 20, flex: 'none', borderRadius: 6, border: `2px solid ${x.result === 'pass' ? 'var(--up)' : 'var(--line2)'}`, background: x.result === 'pass' ? 'var(--up)' : 'transparent', color: '#0b0b0b', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{x.result === 'pass' && <Icon n="check" s={12} w={3} />}</span>
            <span style={{ fontSize: 14, color: x.result === 'pass' ? 'var(--mut)' : 'var(--fg)', textDecoration: x.result === 'pass' ? 'line-through' : 'none' }}>{x.label}</span>
          </button>
        ) : (
          <div key={x.id} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, padding: '6px 6px 6px 12px', borderRadius: 12, background: 'var(--card2)', border: `1px solid ${x.result === 'fail' ? 'rgba(242,104,95,.45)' : x.result === 'pass' ? 'rgba(63,207,142,.35)' : 'transparent'}` }}>
            <span style={{ flex: 1, minWidth: 0, fontSize: 14 }}>{x.label}</span>
            {(['pass', 'fail'] as const).map(k => { const on = x.result === k, col = k === 'pass' ? 'var(--up)' : 'var(--down)'; return <button key={k} type="button" className="plain" aria-pressed={on} onClick={() => setItem(x.id, { result: on ? null : k })} style={{ height: 32, padding: '0 12px', borderRadius: 9, display: 'flex', alignItems: 'center', gap: 5, fontSize: 13, fontWeight: 600, border: `1.5px solid ${on ? col : 'var(--line2)'}`, background: on ? (k === 'pass' ? 'rgba(63,207,142,.16)' : 'rgba(242,104,95,.16)') : 'transparent', color: on ? col : 'var(--mut)' }}><Icon n={k === 'pass' ? 'check' : 'x'} s={14} w={2.4} />{k === 'pass' ? 'Pass' : 'Fail'}</button>; })}
            {x.result === 'fail' && <div style={{ flexBasis: '100%', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', paddingRight: 6 }}>
              <input className="field" aria-label={`What's wrong with ${x.label}`} placeholder="What's wrong? (optional)" maxLength={60} value={x.note || ''} onChange={e => setItem(x.id, { note: e.target.value })} style={{ height: 36, flex: '1 1 220px', width: 'auto', background: 'var(--card)' }} />
              <span style={{ fontSize: 11, color: 'var(--mut)' }}>→ Repair card: “{x.label}{x.note?.trim() ? ': ' + x.note.trim() : ''}”</span>
            </div>}
          </div>
        ))}
        {cl.some(x => x.result === 'fail') && <span style={{ fontSize: 12, color: 'var(--down)' }}>A failed item adds its own Repair card to Maintenance when you finish. The check is still logged and rescheduled.</span>}
        {steps ? <span style={{ fontSize: 12, color: 'var(--mut)' }}>Tick steps off as you go; Save for later keeps them. Done · log it records the job in History{rem ? ' and sets the next due date' : ''}.</span> : <Grid><L label={`Odometer (${calc.u})`}><input className="field" type="number" style={mono} value={io.odo} onChange={e => setIo({ ...io, odo: e.target.value })} /></L><L label="Date"><input className="field" type="date" value={io.date} onChange={e => setIo({ ...io, date: e.target.value })} /></L></Grid>}
      </div> :
      <div style={{ display: 'grid', gridTemplateColumns: narrow ? 'minmax(0,1fr)' : 'minmax(0,1.35fr) minmax(0,1fr)', flex: 1, alignContent: 'start', ...(narrow ? {} : { gridTemplateRows: 'minmax(0,1fr)', minHeight: 0 }) }}>
        {narrow && <div role="tablist" className="noscroll drag-x" style={{ display: 'flex', gap: 4, padding: '0 16px', borderBottom: '1px solid var(--line)', overflowX: 'auto' }}>
          {([['diag', 'Diagnosis', f.activity.filter(a => a.kind === 'note').length], ['details', 'Details', 0], ['parts', 'Parts', ps.filter(p => !isCost(p)).length], ['check', 'Steps', cl.length]] as const).map(([k, l, n]) => <button key={k} type="button" role="tab" aria-selected={mtab === k} className="plain" onClick={() => setMtab(k)} style={{ height: 44, padding: '0 10px', flex: 'none', whiteSpace: 'nowrap', fontSize: 14, fontWeight: mtab === k ? 600 : 400, color: mtab === k ? 'var(--fg)' : 'var(--mut)', boxShadow: mtab === k ? 'inset 0 -2px 0 var(--fg)' : undefined }}>{l}{n ? ' ' + n : ''}</button>)}
          {wbBtn}
        </div>}
        {/* Desktop: each column scrolls on its own, without a scrollbar. */}
        <div className="noscroll" style={{ ...(narrow ? {} : { overflowY: 'auto' }), display: showT('diag') && narrow ? 'none' : 'flex', flexDirection: 'column', gap: 22, minWidth: 0, padding: narrow ? '18px 16px' : '20px 22px', [narrow ? 'borderBottom' : 'borderRight']: '1px solid var(--line)' }}>
          {showT('details') && (f.id && !ww0 && (f.note || f.fault) ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '10px 12px', borderRadius: 12, background: 'var(--card2)' }}>
              <div style={{ display: 'flex', alignItems: 'center' }}><span className="label" style={{ color: 'var(--fg)' }}>{repair ? 'What’s wrong' : 'Description'}</span>
                <button type="button" className="plain to-fg" onClick={() => setWw0({ note: f.note, fault: f.fault })} style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--mut)', display: 'flex', alignItems: 'center', gap: 5 }}><Icon n="pencil" s={12} />Edit</button></div>
              {(f.note || f.fault?.symptoms) && <span style={{ fontSize: 14, lineHeight: 1.5 }}><RefText text={f.note || f.fault?.symptoms || ''} mans={veh.manuals || []} /></span>}
              {f.fault && (f.fault.conditions.length > 0 || f.fault.since || f.fault.suspect || f.fault.freq) && <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', fontSize: 12, color: 'var(--mut)' }}>
                {f.fault.conditions.map(c => <span key={c} style={{ height: 22, padding: '0 9px', borderRadius: 999, border: '1px solid var(--line2)', display: 'inline-flex', alignItems: 'center' }}>{c}</span>)}
                {f.fault.since && <span>Since <b className="mono" style={{ color: 'var(--fg)', fontWeight: 500 }}>{f.fault.since}</b></span>}
                {f.fault.suspect && <span>Suspect <span style={{ color: 'var(--fg)' }}>{f.fault.suspect}</span></span>}
                {f.fault.freq && <span style={{ color: 'var(--fg)' }}>{f.fault.freq === 'once' ? 'Rare' : f.fault.freq[0].toUpperCase() + f.fault.freq.slice(1)}</span>}
              </div>}
            </div>
          ) : <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <WhatsWrong note={f.note} setNote={note => up({ note })} fault={f.fault} setFault={fault => up({ fault })} repair={repair} u={calc.u} narrow={narrow} />
            {ww0 && <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}><button type="button" className="btn" onClick={() => { up({ note: ww0.note, fault: ww0.fault }); setWw0(null); }}>Cancel</button><button type="button" className="btn-p" onClick={() => setWw0(null)}>Done</button></div>}
          </div>)}
          {showT('details') && f.id && <TaskLinks g={g} id={f.id} canEdit={me.role !== 'viewer'} open={t => nav.open({ kind: 'card', vid: t.vid, form: cardForm(t.task, t.col, t.i) })} relink={relink} />}
          {showT('details') && sched && narrow && f.origCol !== 'done' && <div style={{ display: 'flex', gap: 18 }}>
            <button type="button" className="plain to-fg" onClick={() => { store.update(g2 => snoozeCard(saveCard(g2, vid, f, me.id, T), vid, f.id!, me.id, T)); close(); }} style={{ color: 'var(--mut)', fontSize: 14 }}>Snooze 7 days</button>
            <button type="button" className="plain to-fg" onClick={() => { store.update(g2 => skipCard(g2, vid, f.id!, me.id, T)); close(); }} style={{ color: 'var(--mut)', fontSize: 14 }}>Skip this time</button></div>}
          {!narrow && <div role="tablist" aria-label="Task sections" style={{ display: 'flex', gap: 4, borderBottom: '1px solid var(--line)', margin: '-6px 0 -8px' }}>
            {([['parts', 'Parts', ps.some(p => !isCost(p)) ? `${ps.filter(p => !isCost(p) && (p.status === 'In stock' || p.status === 'Installed')).length}/${ps.filter(p => !isCost(p)).length}` : ''], ['check', 'Steps', cl.length ? `${cl.filter(x => x.result === 'pass').length}/${cl.length}` : ''], ['photos', 'Photos & files', String(photos.length + (f.files?.length || 0) || '')]] as const).map(([k, l, n]) => <button key={k} type="button" role="tab" aria-selected={ltab === k} className="plain" onClick={() => setLtab(k)} style={{ height: 40, padding: '0 10px', fontSize: 14, display: 'flex', alignItems: 'center', gap: 6, fontWeight: ltab === k ? 600 : 400, color: ltab === k ? 'var(--fg)' : 'var(--mut)', boxShadow: ltab === k ? 'inset 0 -2px 0 var(--fg)' : undefined }}>{l}{n && <span className="mono" style={{ fontSize: 11, padding: '1px 7px', borderRadius: 999, background: 'var(--card2)', color: 'var(--mut)' }}>{n}</span>}</button>)}
            {wbBtn}{manBtn}
          </div>}
          {(narrow ? mtab === 'check' : ltab === 'check') && <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {cl.length > 0 && <span style={{ fontSize: 12, color: 'var(--mut)' }}>{cl.filter(x => x.result === 'pass').length} of {cl.length} done</span>}
            {cl.map(x => <span key={x.id} style={{ display: 'flex', alignItems: 'center', gap: 4, borderRadius: 12, background: 'var(--card2)' }}>
              <button type="button" className="plain" aria-pressed={x.result === 'pass'} onClick={() => up({ checklist: cl.map(y => (y.id === x.id ? { ...y, result: y.result === 'pass' ? null : 'pass' } : y)) })} style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 10, padding: '11px 12px' }}>
                <span style={{ width: 20, height: 20, flex: 'none', borderRadius: 6, border: `2px solid ${x.result === 'pass' ? 'var(--up)' : 'var(--line2)'}`, background: x.result === 'pass' ? 'var(--up)' : 'transparent', color: '#0b0b0b', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{x.result === 'pass' && <Icon n="check" s={12} w={3} />}</span>
                <span style={{ fontSize: 14, textAlign: 'left', color: x.result === 'pass' ? 'var(--mut)' : 'var(--fg)', textDecoration: x.result === 'pass' ? 'line-through' : 'none' }}>{x.label}</span>
              </button>
              <input className="mono" aria-label={`Spec for ${x.label}`} title="The figure this step needs, e.g. torque" placeholder="spec" maxLength={60} value={x.spec || ''} onChange={e => setItem(x.id, { spec: e.target.value || undefined })} style={{ width: 96, flex: 'none', height: 28, padding: '0 8px', borderRadius: 8, border: '1px solid var(--line2)', background: 'transparent', color: x.spec ? 'var(--acc)' : 'var(--fg)', fontSize: 12, textAlign: 'right' }} />
              <button type="button" className="plain ghost-del" aria-label={`Remove step ${x.label}`} title="Remove step" onClick={() => up({ checklist: cl.filter(y => y.id !== x.id) })} style={{ width: 28, height: 28, flex: 'none', marginRight: 6, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--mut)' }}><Icon n="x" s={13} /></button>
            </span>)}
            <input className="field" aria-label="Add a step" placeholder="+ Add a step, then Enter (e.g. Torque caliper bolts | 110 Nm)" maxLength={140} onKeyDown={e => { const v = e.currentTarget.value.trim(); if (e.key === 'Enter') { e.preventDefault(); if (v) { const [label, spec] = v.split('|').map(t => t.trim()); if (label) up({ checklist: [...cl, { id: uid(), label, result: null, ...(spec ? { spec } : {}) }] }); e.currentTarget.value = ''; } } }} style={{ height: 40 }} />
          </div>}
          <div style={{ display: showT('parts') && onL('parts') ? 'flex' : 'none', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><span className="label">Parts</span><span className="mono" style={{ fontSize: 11 }}>{ps.filter(p => !costKind(p)).length || ''}</span>
              {needN > 0 && <button type="button" className="plain" onClick={() => { if (!f.title.trim()) return; store.update(g2 => saveCard(g2, vid, f, me.id, calc.TODAY)); nav.open({ kind: 'shop', cardId: cid }); }} style={{ marginLeft: 'auto', color: 'var(--acc)', fontSize: 13, fontWeight: 500 }}>Order {needN} needed</button>}
            </div>
            <div style={{ borderRadius: 14, background: 'var(--card2)', overflow: 'hidden' }}>
              {ps.map((p, i) => { const url = p.url; return (
                <div key={p.id} style={row(i)}>
                  <button type="button" className="plain to-acc" onClick={() => setPm({ id: p.id, kind: costKind(p) ?? 'part', name: p.name, partNo: p.partNo || '', url: p.url || '', cost: p.cost === 0 || p.cost === '' ? '' : String(p.cost), qty: String(p.qty || 1), unit: p.unit || '', status: p.status })} title={costKind(p) ? 'Edit cost' : 'Edit part'} style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <span style={{ fontSize: 14, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.name || 'Untitled part'}</span>
                    <span className="mono mut" style={{ fontSize: 11, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{[costKind(p) ? COSTNAME[costKind(p)!] : p.partNo, !costKind(p) && fmtQty(p) ? 'Qty ' + fmtQty(p).replace('×', '') : '', url ? url.replace(/^https?:\/\/(www\.)?/, '').split('/')[0] : ''].filter(Boolean).join(' · ') || 'No link'}</span>
                  </button>
                  {/^https?:\/\//i.test(url) && <a href={url} target="_blank" rel="noopener noreferrer" title="Open link" aria-label="Open link" style={{ width: 28, height: 28, flex: 'none', borderRadius: 9, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--acc)' }}><Icon n="arrow" s={14} /></a>}
                  <span className="mono" style={{ fontSize: 14, fontWeight: 600, flex: 'none' }}>{+p.cost ? calc.money(+p.cost * (p.qty || 1), true) : '—'}</span>
                  {!costKind(p) && <button type="button" className="plain" onClick={() => cycle(p.id, p.status, p.name)} title="Click to change status" style={{ height: 28, minWidth: 84, padding: '0 12px', flex: 'none', borderRadius: 999, fontSize: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', whiteSpace: 'nowrap', background: tint(PCOL[p.status], '22'), color: PCOL[p.status] }}>{p.status}</button>}
                  <button type="button" className="plain ghost-del" onClick={() => nav.ask({ title: 'Remove this part?', body: `${p.name || 'This part'} will be removed from the task and the parts list.`, label: 'Remove part', fn: () => store.update(g2 => ({ ...g2, parts: g2.parts.filter(x => x.id !== p.id) })) })} title="Remove" aria-label="Remove part" style={{ width: 26, height: 26, flex: 'none', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--mut)' }}><Icon n="x" s={13} /></button>
                </div>); })}
              {oldLabour && <div style={row(ps.length)}>
                <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}><span style={{ fontSize: 14, fontWeight: 600 }}>Labour</span><span className="mono mut" style={{ fontSize: 11 }}>Added to the cost</span></div>
                <input className="field" type="number" min="0" aria-label={`Labour (${calc.cur})`} placeholder="0" value={f.labour} onChange={e => up({ labour: e.target.value })} style={{ ...mono, width: 110, height: 32, textAlign: 'right', background: 'var(--card)' }} />
              </div>}
              <div onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); const file = e.dataTransfer.files[0]; if (file) void importReceipt(file); }} style={{ ...row(ps.length + (oldLabour ? 1 : 0)), padding: '4px 14px', fontSize: 13, color: 'var(--mut)' }}>
                <button type="button" className="plain to-fg" disabled={receiptBusy} onClick={() => setPm({ kind: 'part', name: '', partNo: '', url: '', cost: '', qty: '1', unit: '', status: 'Needed' })} style={{ display: 'flex', alignItems: 'center', gap: 6, height: 38, color: 'var(--mut)', fontSize: 14 }}><Icon n="plus" s={15} />{receiptBusy ? 'Reading receipt…' : 'Add part'}</button>
                <button type="button" className="plain to-fg" onClick={() => setPm({ kind: 'labour', name: '', partNo: '', url: '', cost: '', qty: '1', unit: '', status: 'Installed' })} title="Labour or shipping: a cost on the job, not a part" style={{ display: 'flex', alignItems: 'center', gap: 6, height: 38, color: 'var(--mut)', fontSize: 14 }}><Icon n="plus" s={15} />Add cost</button>
                {g.ai?.enabled && f.title.trim() && !insp && <button type="button" className="plain to-fg" onClick={suggestParts} title="AI lists the parts this job needs, from the workshop manual" style={{ display: 'flex', alignItems: 'center', gap: 5, height: 38, color: 'var(--mut)', fontSize: 14 }}><Icon n="sparkle" s={14} />Suggest parts</button>}
                <span style={{ marginLeft: 'auto', fontSize: 12 }}>or drop a receipt</span>
              </div>
            </div>
            <NotMine on={f.notMine} set={v => up({ notMine: v })} />
          </div>
          <div style={{ display: showT('details') && onL('photos') ? 'flex' : 'none', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><span className="label">Photos and files</span><span className="mono" style={{ fontSize: 11 }}>{photos.length + (f.files?.length || 0) || ''}</span></div>
            <PhotoGrid photos={photos} files={f.files || []} onView={nav.view} onOpen={nav.preview} onDraw={f.id ? drawOn : undefined} onAdd={fs => void addPhotos(fs)} busy={photoBusy}
              set={nx => { if (nx.length < photos.length) nav.ask({ title: 'Delete this photo?', body: 'The photo will be removed from the task.', label: 'Delete photo', fn: () => patchCard({ photos: nx }) }); else patchCard({ photos: nx }); }}
              setFiles={nx => nav.ask({ title: 'Remove attachment?', body: (f.files || []).find(x => !nx.includes(x))?.name || '', label: 'Remove', fn: () => patchCard({ files: nx }) })} />
          </div>
        </div>

        <div className="noscroll" style={{ ...(narrow ? {} : { overflowY: 'auto' }), display: showT('diag') ? 'flex' : 'none', flexDirection: 'column', gap: 14, minWidth: 0, padding: narrow ? '18px 16px' : '20px 22px' }}>
          <Diagnosis f={f} g={g} car={veh} cite={cite} me={me} nav={nav} narrow={narrow} done={f.col === 'done'} waiting={ps.some(p => !isCost(p) && (p.status === 'Needed' || p.status === 'Ordered'))} patchActivity={patchActivity} />
        </div>
      </div>}
    </Shell>
    {confirm && <div onClick={() => setConfirm('')} style={{ position: 'fixed', inset: 0, zIndex: 70, background: 'rgba(0,0,0,.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div role="dialog" aria-modal="true" aria-label="Complete job" onClick={e => e.stopPropagation()} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setConfirm(''); } }} style={{ width: 'min(440px,100%)', background: 'var(--card)', border: '1px solid var(--line2)', borderRadius: 22, padding: 22, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
          <span style={{ width: 36, height: 36, flex: 'none', borderRadius: '50%', background: 'rgba(63,207,142,.16)', color: 'var(--up)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon n="check" s={16} w={2.4} /></span>
          <div><div style={{ fontWeight: 600, fontSize: 16 }}>Complete “{f.title}”?</div><div style={{ fontSize: 13, color: 'var(--mut)', lineHeight: 1.45 }}>Moves it to Done and saves it to Service history. Parts are marked Installed.</div></div>
        </div>
        <Grid><L label={`Odometer (${calc.u})`}><input className="field" type="number" autoFocus style={mono} value={io.odo} onChange={e => { setIo({ ...io, odo: e.target.value }); setConfirm(' '); }} /></L><L label="Date"><input className="field" type="date" value={io.date} onChange={e => setIo({ ...io, date: e.target.value })} /></L></Grid>
        <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 12px', borderRadius: 10, background: 'var(--card2)', fontSize: 13 }}><span className="mut">Cost · parts + labour</span><span className="mono">{calc.money(ptot + lb, true)}</span></div>
        {confirm.trim() && <span role="alert" style={{ fontSize: 12, color: 'var(--down)' }}>{confirm}</span>}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', alignItems: 'center' }}>
          <button type="button" className="plain" onClick={() => { setConfirm(''); saveDone(); }} style={{ marginRight: 'auto', fontSize: 13, color: 'var(--acc)' }}>More details…</button>
          <button type="button" className="btn" onClick={() => setConfirm('')} style={{ padding: '0 16px' }}>Cancel</button>
          <button type="button" className="btn-p" onClick={finishIt} style={{ padding: '0 16px', background: 'var(--up)', color: 'var(--upfg)' }}>Complete and log</button>
        </div>
      </div>
    </div>}
    {hist && rem && (() => {
      // Matches for this schedule first, then the rest of the car's history, in case it was logged under another name.
      const mine = remHistory(g, rem), rest = g.records.filter(x => x.vid === vid && x.type !== 'Fuel' && !mine.includes(x)).sort((a, b) => b.date.localeCompare(a.date));
      // After the schedule moves on: if it isn't due any more, offer to close the job.
      const after = (g2: Garage, what: string) => {
        const nr = g2.reminders.find(x => x.id === rem.id)!;
        store.update(() => g2); setHist(false); setBack({ date: '', odo: '', err: '' });
        if (nr.done || calc.remInfo(nr, odoNow).rank === 2) nav.ask({ title: 'Close this job?', body: `With ${what} counted, ${rem.title} isn't due ${nr.done ? 'again' : `until ${calc.remInfo(nr, odoNow).due}`}. Close the job and take it off the board? Service history is not affected.`, label: 'Close job', fn: () => { store.update(g3 => deleteCard(g3, vid, f.id!)); close(); } });
        else nav.say(`Counted ${what} as the last ${rem.title}`);
      };
      const pick = (rec: typeof mine[0]) => after(linkReminder(g, rec.id, rem.id, me.id), `“${rec.title}” on ${fdate(rec.date)}`);
      // Not in history: add an entry for it (linked like a picked one), or just set the date.
      const addEntry = () => {
        const r1 = saveRecord(g, vid, { ...remForm(rem, odoNow), date: back.date, odo: back.odo, checks: [], fromReminder: undefined }, me.id);
        if ('odoErr' in r1) { setBack({ ...back, err: r1.odoErr }); return; }
        after(linkReminder(r1.g, r1.g.records[0].id, rem.id, me.id), fdate(back.date));
      };
      const dateOnly = () => after(setLastDone(g, rem.id, back.date, odoNow, me.id), fdate(back.date));
      const hrow = (rec: typeof mine[0]) => { const on = recRems(rec).includes(rem.id); return (
        <button key={rec.id} type="button" className="plain hov" onClick={() => pick(rec)} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 10, textAlign: 'left', width: '100%' }}>
          <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: 'block', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{rec.title || rec.type}</span><span className="mono" style={{ fontSize: 12, color: 'var(--mut)' }}>{[fdate(rec.date), +rec.odo > 0 ? calc.dist(+rec.odo) : ''].filter(Boolean).join(' · ')}</span></span>
          {on && <span style={{ fontSize: 12, color: 'var(--up)', display: 'flex', alignItems: 'center', gap: 4, flex: 'none' }}><Icon n="check" s={12} w={2.4} />Counted</span>}
        </button>); };
      return <div onClick={() => setHist(false)} style={{ position: 'fixed', inset: 0, zIndex: 70, background: 'rgba(0,0,0,.6)', display: 'flex', alignItems: narrow ? 'flex-end' : 'center', justifyContent: 'center', padding: narrow ? 0 : 16 }}>
        <div role="dialog" aria-modal="true" aria-label="Service history" onClick={e => e.stopPropagation()} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setHist(false); } }} style={{ width: narrow ? '100%' : 'min(520px,100%)', maxHeight: '80vh', overflowY: 'auto', boxSizing: 'border-box', background: 'var(--card)', border: '1px solid var(--line2)', borderRadius: narrow ? '24px 24px 0 0' : 20, padding: 20, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><Icon n="history" s={18} /><span style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 24, flex: 1 }}>Service history</span>
            <button type="button" className="plain icon-btn" onClick={() => setHist(false)} title="Close" aria-label="Close"><Icon n="x" /></button></div>
          <div style={{ fontSize: 13, color: 'var(--mut)', lineHeight: 1.45, marginBottom: 6 }}>Pick the entry when {rem.title} was last done. The next due date counts from it.</div>
          {mine.length > 0 && <><span className="label" style={{ marginTop: 4 }}>{rem.title}</span>{mine.map(hrow)}</>}
          {rest.length > 0 && <><span className="label" style={{ marginTop: 10 }}>Other entries</span>{rest.map(hrow)}</>}
          {!mine.length && !rest.length && <span style={{ fontSize: 13, color: 'var(--mut)' }}>Nothing in this car's service history yet.</span>}
          {/* Stays at the bottom while the history scrolls. */}
          <div style={{ position: 'sticky', bottom: 0, margin: '10px -20px -20px', padding: '14px 20px 20px', background: 'var(--card)', borderTop: '1px solid var(--line)', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span className="label">Not in the list? Add it</span>
          <Grid><L label="Date done"><input className="field" type="date" aria-label="Date done" max={calc.TODAY} value={back.date} onChange={e => setBack({ ...back, date: e.target.value, err: '' })} /></L><L label={`Odometer (${calc.u}, optional)`}><input className="field" type="number" aria-label="Odometer" style={mono} value={back.odo} onChange={e => setBack({ ...back, odo: e.target.value, err: '' })} /></L></Grid>
          {back.err && <span role="alert" style={{ fontSize: 12, color: 'var(--down)' }}>{back.err}</span>}
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
            <button type="button" className="btn" disabled={!back.date || back.date > calc.TODAY} onClick={dateOnly} title="Count the schedule from this date without adding a history entry" style={{ padding: '0 16px' }}>Set date only</button>
            <button type="button" className="btn-p" disabled={!back.date || back.date > calc.TODAY} onClick={addEntry}>Add to history</button>
          </div>
          </div>
        </div>
      </div>; })()}
    {look && <div onClick={() => setLook(false)} style={{ position: 'fixed', inset: 0, zIndex: 70, background: 'rgba(0,0,0,.6)', display: 'flex', alignItems: narrow ? 'flex-end' : 'center', justifyContent: 'center', padding: narrow ? 0 : 16 }}>
      <div role="dialog" aria-modal="true" aria-label="Search the manual" onClick={e => e.stopPropagation()} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setLook(false); } }} style={{ width: narrow ? '100%' : 'min(620px,100%)', background: 'var(--card)', border: '1px solid var(--line2)', borderRadius: narrow ? '24px 24px 0 0' : 20, padding: 20, display: 'flex', flexDirection: 'column', gap: 12, boxSizing: 'border-box' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><Icon n="book" s={18} /><span style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 24, flex: 1 }}>Search the manual</span>
          <button type="button" className="plain icon-btn" onClick={() => setLook(false)} aria-label="Close"><Icon n="x" /></button></div>
        <ManualSearch mans={mans} full onCite={label => { setCite({ label, n: Date.now() }); setLook(false); if (narrow) setMtab('diag'); }} />
      </div>
    </div>}
    {finishing && <FinishInspection title={f.title} date={io.date} items={cl} next={rem} onBack={() => setFinishing(false)} onFinish={finishIt} />}
      {ideas && <div onClick={() => !ideas.busy && setIdeas(null)} style={{ position: 'fixed', inset: 0, zIndex: 80, background: 'rgba(0,0,0,.65)', display: 'grid', placeItems: 'center', padding: 16 }}>
        <div role="dialog" aria-modal="true" aria-label="Suggested parts" onClick={e => e.stopPropagation()} style={{ background: 'var(--card)', border: '1px solid var(--line2)', borderRadius: 20, padding: 22, width: 'min(560px,100%)', maxHeight: '85vh', overflow: 'auto', display: 'grid', gap: 10 }}>
          <span style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 24, display: 'flex', alignItems: 'center', gap: 8 }}><Icon n="sparkle" s={18} />Suggested parts</span>
          <span style={{ fontSize: 12, color: 'var(--mut)' }}>For “{f.title}”. Part numbers are only shown when they're in your manual or specs. Tick what to add as Needed.</span>
          {ideas.busy && <div role="status" style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, color: 'var(--mut)' }}><span className="ai-dots" aria-hidden="true"><i /><i /><i /></span>Working out the parts…</div>}
          {ideas.err && <div role="alert" style={{ fontSize: 13, color: 'var(--down)' }}>{ideas.err}</div>}
          {ideas.list && !ideas.list.length && <span style={{ fontSize: 13, color: 'var(--mut)' }}>AI didn't suggest any parts.</span>}
          {ideas.list?.map((x, i) => <label key={i} style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 14, cursor: 'pointer' }}>
            <input type="checkbox" checked={x.on} onChange={e => setIdeas({ list: ideas.list!.map((y, j) => (j === i ? { ...y, on: e.target.checked } : y)) })} />
            <span style={{ flex: 1, minWidth: 0 }}>{x.name}{x.partNo && <span className="mono mut" style={{ fontSize: 12 }}> · {x.partNo}</span>}</span>
            <span className="mono mut" style={{ fontSize: 12 }}>{[x.unit ? `${x.qty} ${x.unit}` : x.qty !== 1 ? '×' + x.qty : '', x.src].filter(Boolean).join(' · ')}</span>
          </label>)}
          <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>{!!ideas.list?.length && <button type="button" className="btn-p" onClick={acceptIdeas}>Add {ideas.list.filter(x => x.on).length} part{ideas.list.filter(x => x.on).length === 1 ? '' : 's'}</button>}<button type="button" className="btn" onClick={() => setIdeas(null)}>{ideas.list?.length ? 'Cancel' : 'Close'}</button></div>
        </div>
      </div>}
      {receipt && <div style={{ position: 'fixed', inset: 0, zIndex: 80, background: 'rgba(0,0,0,.65)', display: 'grid', placeItems: 'center', padding: 16 }}>
        <div role="dialog" aria-modal="true" aria-label="Review receipt items" style={{ background: 'var(--card)', border: '1px solid var(--line2)', borderRadius: 20, padding: 22, width: 'min(600px,100%)', maxHeight: '85vh', overflow: 'auto', display: 'grid', gap: 12 }}>
          <h2 style={{ margin: 0, fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 24 }}>Review receipt items</h2><p style={{ fontSize: 12 }}>The original receipt is attached. Check names, quantities and unit prices before adding.</p>
          {!receipt.length && <p>No items could be extracted. You can add parts manually.</p>}
          {receipt.map((item, i) => <div key={i} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <input type="checkbox" aria-label="Include item" checked={item.selected} onChange={e => setReceipt(receipt.map((x,j) => j === i ? { ...x, selected: e.target.checked } : x))} />
            <input className="field" aria-label="Item name" value={item.name} onChange={e => setReceipt(receipt.map((x,j) => j === i ? { ...x, name: e.target.value } : x))} />
            <input className="field" aria-label="Quantity" type="number" min="1" style={{ width: 65 }} value={item.qty} onChange={e => setReceipt(receipt.map((x,j) => j === i ? { ...x, qty: +e.target.value } : x))} />
            <input className="field" aria-label="Unit price" type="number" min="0" step=".01" style={{ width: 95 }} value={item.cost} onChange={e => setReceipt(receipt.map((x,j) => j === i ? { ...x, cost: +e.target.value } : x))} />
          </div>)}
          <div style={{ display: 'flex', gap: 8 }}><button type="button" className="btn-p" onClick={acceptReceipt}>Add selected parts</button><button type="button" className="btn" onClick={() => setReceipt(null)}>Cancel</button></div>
        </div>
      </div>}
    {pm && (
      <div onClick={() => setPm(null)} style={{ position: 'fixed', inset: 0, zIndex: 70, background: 'rgba(0,0,0,.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
        <form role="dialog" aria-modal="true" aria-label={pm.id ? (pm.kind !== 'part' ? 'Edit cost' : 'Edit part') : pm.kind !== 'part' ? 'Add cost' : 'Add part'} onClick={e => e.stopPropagation()} onSubmit={savePm} style={{ width: 'min(440px,100%)', background: 'var(--card)', border: '1px solid var(--line2)', borderRadius: 22, padding: 22, display: 'flex', flexDirection: 'column', gap: 14, boxShadow: 'var(--shadow)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}><span style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 22 }}>{pm.id ? (pm.kind !== 'part' ? 'Edit cost' : 'Edit part') : pm.kind !== 'part' ? 'Add cost' : 'Add part'}</span><button type="button" className="plain icon-btn" onClick={() => setPm(null)} title="Close" aria-label="Close"><Icon n="x" /></button></div>
          <Grid cols="1fr"><KindPick value={pm.kind} onChange={k => setPm({ ...pm, kind: k })} /></Grid>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: 12 }}>
            <L label="Name"><input className="field" required autoFocus placeholder={pm.kind === 'part' ? 'Front brake pads' : pm.kind === 'shipping' ? 'Freight from the supplier' : 'Workshop labour'} value={pm.name} onChange={e => setPm({ ...pm, name: e.target.value })} /></L>
            {pm.kind === 'part' ? <L label="Part number"><input className="field" style={mono} placeholder="e.g. 1K0 698 151" value={pm.partNo} onChange={e => setPm({ ...pm, partNo: e.target.value })} /></L>
              : <L label={`Amount (${calc.cur})`}><input className="field" type="number" step="0.01" style={mono} value={pm.cost} onChange={e => setPm({ ...pm, cost: e.target.value })} /></L>}
          </div>
          <L label="Link"><input className="field" placeholder="https://…" value={pm.url} onChange={e => setPm({ ...pm, url: e.target.value })} /></L>
          {pm.kind === 'part' && <Grid cols="minmax(0,1fr) 70px 80px minmax(0,1fr)">
            <L label={`Price (${calc.cur})`}><input className="field" type="number" step="0.01" style={mono} value={pm.cost} onChange={e => setPm({ ...pm, cost: e.target.value })} /></L>
            <L label="Qty"><input className="field" type="number" min="0" step="any" style={mono} value={pm.qty} onChange={e => setPm({ ...pm, qty: e.target.value })} /></L>
            <L label="Unit"><UnitSel value={pm.unit} onChange={v => setPm({ ...pm, unit: v })} me={me} u={calc.u} /></L>
            <L label="Status"><select className="field" style={sel} value={pm.status} onChange={e => setPm({ ...pm, status: e.target.value as PM['status'] })}>{PSTAT.map(x => <option key={x}>{x}</option>)}</select></L>
          </Grid>}
          <span style={{ fontSize: 12, color: 'var(--mut)' }}>{pm.kind === 'part' ? 'The price × qty is added to the task estimate. With a unit, the price is per unit.' : 'Added to the task estimate and cost. It isn’t a part, so it never goes on the shopping list or holds the job up.'}</span>
          <div style={{ display: 'flex', gap: 8 }}><button type="submit" className="btn-p" style={{ height: 40, padding: '0 20px' }}>{pm.id ? (pm.kind !== 'part' ? 'Save cost' : 'Save part') : pm.kind !== 'part' ? 'Add cost' : 'Add part'}</button><Cancel onClick={() => setPm(null)} /></div>
        </form>
      </div>
    )}
    {wb && f.id && <Suspense fallback={null}><Whiteboard store={store} vid={vid} taskId={f.id} title={f.title} add={wbAdd} onAdded={() => setWbAdd([])} onClose={() => setWb(false)} /></Suspense>}
    {askAI && <AskAI calc={calc} store={store} vid={vid} form={f} me={me.id} onClose={() => setAskAI(false)} onSave={saveAi} onApply={applyAi} />}
  </>;
}

// ---------- Reminder ----------
const PER = { days: 1, months: 30.42, years: 365 };
/** Phone: one reminder part, edited in its own sheet over the reminder form. Keys stay in here so Esc and Enter don't reach the form. */
function PartSheet({ part, isNew, me, u, onClose, onSave, onRemove }: { part: RemPart; isNew: boolean; me: User; u: Calc['u']; onClose: () => void; onSave: (p: RemPart) => void; onRemove: () => void }) {
  const [p, setP] = useState(part), ok = !!p.name.trim();
  const save = () => { if (ok) onSave({ ...p, name: p.name.trim(), partNo: p.partNo.trim(), qty: toQty(p.qty) }); };
  return (
    <div onClick={e => e.stopPropagation()} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') { e.preventDefault(); save(); } }}
      style={{ position: 'fixed', inset: 0, zIndex: 60, background: 'rgba(0,0,0,.6)', display: 'flex', alignItems: 'flex-end' }}>
      <div role="dialog" aria-modal="true" aria-label={isNew ? 'Add part' : 'Edit part'} style={{ width: '100%', background: 'var(--card)', borderRadius: '22px 22px 0 0', border: '1px solid var(--line2)', padding: '18px 16px calc(18px + env(safe-area-inset-bottom))', display: 'flex', flexDirection: 'column', gap: 14 }}>
        <span style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 22 }}>{isNew ? 'Add part' : 'Edit part'}</span>
        <L label="Part"><input className="field" autoFocus placeholder="Oil filter" value={p.name} onChange={e => setP({ ...p, name: e.target.value })} /></L>
        <L label="Part no. or spec"><input className="field" style={mono} placeholder="W610/3" value={p.partNo} onChange={e => setP({ ...p, partNo: e.target.value })} /></L>
        <Grid><L label="Qty"><input className="field" type="number" min="0" step="any" inputMode="decimal" style={mono} value={p.qty} onChange={e => setP({ ...p, qty: e.target.value as unknown as number })} /></L><L label="Unit"><UnitSel value={p.unit} onChange={v => setP({ ...p, unit: v })} me={me} u={u} /></L></Grid>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <button type="button" className="btn-p" disabled={!ok} onClick={save} style={{ height: 44, padding: '0 22px' }}>{isNew ? 'Add part' : 'Done'}</button>
          <Cancel onClick={onClose} />
          {!isNew && <button type="button" className="plain" onClick={onRemove} style={{ marginLeft: 'auto', height: 44, color: 'var(--down)', fontSize: 14 }}>Remove</button>}
        </div>
      </div>
    </div>
  );
}
/** A part's unit: the ones turned on in Settings, plus whatever it already has. */
function UnitSel({ value, onChange, me, u, label = 'Unit', style }: { value?: string; onChange: (v: string) => void; me: User; u: Calc['u']; label?: string; style?: React.CSSProperties }) {
  const on = unitsOn(me, u), list = UNITS.filter(x => !x.u || on.includes(x.u) || x.u === value);
  return <select className="field" aria-label={label} value={value || ''} onChange={e => onChange(e.target.value)} style={{ ...sel, ...style }}>{list.map(x => <option key={x.u} value={x.u}>{x.label}</option>)}</select>;
}
function ReminderDialog({ d, set, calc, store, me, nav, narrow, close, dirty }: P<Extract<Dlg, { kind: 'reminder' }>>) {
  const f = d.form, u = calc.u, up = (p: Partial<RemForm>) => set({ ...d, form: { ...f, ...p } });
  const addItem = () => { const t = f.newItem.trim(); if (t) up({ checklist: [...f.checklist, t], newItem: '' }); };
  const save = () => { if (!f.title.trim()) return; store.update(g2 => saveReminder(g2, d.vid, f, me.id, calc.TODAY)); close(); };
  // The job itself is done from its card on To-do.
  const todo = () => { const r = calc.g.reminders.find(x => x.id === f.id); if (r) openSchedule(calc.g, nav, d.vid, r, store.update); };
  const reset = () => nav.ask({ title: 'Reset reminder?', body: 'Restart the saved reminder from today and the current odometer. No service record will be created.', label: 'Reset reminder', fn: () => {
    const v = calc.g.vehicles.find(x => x.id === d.vid);
    if (!v) return;
    const odo = calc.stats(v).odo;
    store.update(g2 => ({ ...g2, reminders: g2.reminders.map(r => r.id !== f.id ? r : { ...r, done: false, dueDate: r.repeatDays ? nextDue(calc.TODAY, +r.repeatDays) : calc.TODAY, dueOdo: r.repeatDist ? odo + +r.repeatDist : '' }) }));
    close();
  } });
  const rep = !!(+f.repeatDays || +f.repeatDist), has = !!f.newItem.trim();
  // Repeat is stored in days; years and months are shown when the days convert back exactly (months as in syncRego).
  const [editDue, setEditDue] = useState(false), [pe, setPe] = useState<{ i: number; p: RemPart } | null>(null);
  const [unit, setUnit] = useState<keyof typeof PER>(() => { const n = +f.repeatDays; return !n ? 'days' : n % 365 === 0 ? 'years' : n === Math.round(Math.round(n / 30.42) * 30.42) ? 'months' : 'days'; });
  const [every, setEvery] = useState(() => (+f.repeatDays ? String(+(+f.repeatDays / PER[unit]).toFixed(2)) : ''));
  const putEvery = (n: string, un = unit) => { setEvery(n); setUnit(un); up({ repeatDays: +n > 0 ? String(Math.round(+n * PER[un])) : '' }); };
  const saved = f.id ? calc.g.reminders.find(x => x.id === f.id) : undefined, hs = saved ? remHistory(calc.g, saved) : [], typ = saved && +f.repeatDist ? remGaps(hs).km : null;
  // Set once and rarely changed, so kept behind More options.
  const [more, setMore] = useState(false), [hist, setHist] = useState(false);
  const asks = ([['cost', 'cost'], ['odo', 'odometer'], ['notes', 'notes']] as const).filter(([k]) => f.tpl[k]).map(([, l]) => l);
  const moreSub = [f.isCheck ? 'Check' : 'Service', rep ? (f.repeatFrom === 'fixed' ? 'fixed schedule' : 'counts from when done') : '', asks.length ? 'asks for ' + asks.join(', ') : 'asks for nothing'].filter(Boolean).join(' · ');
  const job = !!f.manual, noun = job ? 'saved job' : 'reminder';
  const del = () => nav.ask({ title: `Delete this ${noun}?`, body: job ? `“${f.title || 'This job'}” will be removed. Tasks started from it stay.` : `“${f.title || 'This reminder'}” will stop repeating and be removed. Past service entries stay.`, label: 'Delete ' + noun, fn: () => { store.update(g2 => ({ ...g2, reminders: g2.reminders.filter(x => x.id !== f.id) })); close(); } });
  const start = () => { if (saved) { if (dirty) store.update(g2 => saveReminder(g2, d.vid, f, me.id, calc.TODAY)); startSaved(calc, store, nav, me, { ...saved, ...(dirty ? { title: f.title, notes: f.notes, labour: +f.labour || undefined, priority: f.priority, checklist: f.checklist, parts: f.parts } : {}) }); } };
  return (
    <Shell title={(f.id ? 'Edit ' : 'New ') + noun} width={720} narrow={narrow} onClose={close} onSave={save} dirty={dirty} valid={!!f.title.trim()} cta={f.id ? 'Save ' + (job ? 'job' : 'reminder') : 'Add ' + (job ? 'job' : 'reminder')}
      footer={<><Cancel onClick={close} />{f.id && <Dots items={job ? [['Start task →', start], ['Delete', del, true]] : [['Open task →', todo], ['Reset', reset], ['Delete', del, true]]} />}</>}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><span className="label">When</span><div className="seg-full seg-card"><Seg value={job ? 'job' : 'sched'} opts={[['sched', 'On a schedule'], ['job', 'Only when I start it']]} onPick={v => up({ manual: v === 'job' })} /></div>
        {job && <span style={{ fontSize: 12, color: 'var(--mut)' }}>A saved job: never due. Start it from New task or Reminders, and the task gets its description, checklist, parts and labour.</span>}</div>
      {more && !job && <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><span className="label">Kind</span><div className="seg-full seg-card"><Seg value={f.isCheck ? 'check' : 'service'} opts={[['service', 'Service'], ['check', 'Check']]} onPick={v => up({ isCheck: v === 'check' })} /></div><span style={{ fontSize: 12, color: 'var(--mut)' }}>{f.isCheck ? 'Pass / fail: each failed item adds a fix-it task to To-do.' : 'A job to do, like an oil change.'}</span></div>}
      <L label={job ? 'Job' : 'Reminder'}><input className="field" required placeholder={job ? 'Swap to track wheels' : 'Valve adjustment'} value={f.title} onChange={e => up({ title: e.target.value })} /></L>
      {job || !f.id ? null : !editDue
        ? <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', borderRadius: 12, background: 'var(--card2)' }}>
            <div style={{ flex: 1, minWidth: 0 }}><span className="label">Next due</span><div className="mono" style={{ fontSize: 14, marginTop: 2 }}>{[f.dueDate ? fdate(f.dueDate) : '', f.dueOdo ? calc.dist(+f.dueOdo) : ''].filter(Boolean).join(' or ') || 'Not set'}</div>
              {hs.length > 0 && <div style={{ fontSize: 12, color: 'var(--mut)', marginTop: 4 }}>Last done {fdate(hs[0].date)}{+hs[0].odo ? ' at ' + calc.dist(hs[0].odo) : ''} · <button type="button" className="plain" aria-expanded={hist} onClick={() => setHist(!hist)} style={{ fontSize: 12, color: 'var(--acc)' }}>{hist ? 'Hide history' : `History (${hs.length})`}</button></div>}</div>
            {<button type="button" className="plain" onClick={() => setEditDue(true)} style={{ fontWeight: 600, flex: 'none', display: 'flex', alignItems: 'center', gap: 6 }}><Icon n="pencil" s={13} />Edit</button>}
          </div>
        : <Grid>
        <L label="Due date"><input className="field" type="date" value={f.dueDate} onChange={e => up({ dueDate: e.target.value })} /></L>
        <L label={`Or at (${u})`}><input className="field" type="number" style={mono} value={f.dueOdo} onChange={e => up({ dueOdo: e.target.value })} /></L>
      </Grid>}
      {saved && hist && !job && <RemHistory r={saved} calc={calc} />}
      {!job && <><Grid>
        <L label="Repeat every"><div style={{ display: 'flex', gap: 6 }}><input className="field" type="number" min="0" step="any" placeholder={unit === 'years' ? 'e.g. 2' : unit === 'months' ? 'e.g. 6' : 'e.g. 182'} aria-label="Repeat every" style={{ ...mono, flex: 1, minWidth: 0 }} value={every} onChange={e => putEvery(e.target.value)} /><select className="field" aria-label="Repeat unit" style={{ ...sel, width: 'auto', flex: 'none' }} value={unit} onChange={e => putEvery(every, e.target.value as keyof typeof PER)}><option value="days">days</option><option value="months">months</option><option value="years">years</option></select></div></L>
        <L label={`Repeat every (${u})`}><input className="field" type="number" min="0" placeholder="e.g. 5000" style={mono} value={f.repeatDist} onChange={e => up({ repeatDist: e.target.value })} /></L>
      </Grid>
      <span style={{ fontSize: 12, color: 'var(--mut)', marginTop: -8 }}>{!f.id && !f.recId ? 'Due now until it’s first done. ' : ''}Whichever comes first. Leave blank for a one-off.</span></>}
      {!job && typ && Math.abs(typ - +f.repeatDist) > 0.1 * +f.repeatDist && <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 12, background: 'var(--accs)', fontSize: 12, lineHeight: 1.45 }}>
        <span style={{ flex: 1 }}>You usually do this every ~{fmtDist(Math.round(typ), u)}. Match the repeat to it?</span>
        <button type="button" className="plain dim" onClick={() => up({ repeatDist: String(Math.round(typ / 100) * 100) })} style={{ fontWeight: 600 }}>Use {(Math.round(typ / 100) * 100).toLocaleString('en-US')}</button>
      </div>}
      {more && rep && !job && <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ minWidth: 0 }}><div style={{ fontSize: 14 }}>Next due counts from</div><div style={{ fontSize: 12, color: 'var(--mut)' }}>{f.repeatFrom === 'fixed' ? 'Keeps the original schedule, even if you do it early or late' : 'Counts from the date and odometer when you log it'}</div></div>
        <div role="radiogroup" style={{ display: 'flex', gap: 4, padding: 4, background: 'var(--card2)', borderRadius: 12 }}>
          {([['done', 'When it’s done'], ['fixed', 'Fixed schedule']] as const).map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={f.repeatFrom === k} className="plain" onClick={() => up({ repeatFrom: k })} style={{ padding: '6px 12px', borderRadius: 9, fontSize: 13, background: f.repeatFrom === k ? 'var(--acc)' : 'transparent', color: f.repeatFrom === k ? 'var(--accfg)' : 'var(--mut)' }}>{l}</button>)}
        </div>
      </div>}
      {(!f.isCheck || job) && <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <Head label="Parts" count={f.parts.length ? `${f.parts.length} part${f.parts.length > 1 ? 's' : ''}` : ''} />
        <span style={{ fontSize: 12, color: 'var(--mut)', marginTop: -4 }}>{job ? 'Added to the task as Needed each time you start it.' : 'Added to the To-do card as Needed each time this comes due.'}</span>
        {!narrow && <>
        {f.parts.map((p, i) => { const put = (q: Partial<RemPart>) => up({ parts: f.parts.map((x, j) => (j === i ? { ...x, ...q } : x)) }); return (
            <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input aria-label={`Part ${i + 1} name`} className="field" placeholder="Oil filter" value={p.name} onChange={e => put({ name: e.target.value })} style={{ height: 36, flex: 3, minWidth: 0, fontSize: 13 }} />
                <input aria-label={`Part ${i + 1} number`} className="field" placeholder="Part no. or spec" value={p.partNo} onChange={e => put({ partNo: e.target.value })} style={{ ...mono, height: 36, flex: 2, minWidth: 0, fontSize: 12 }} />
                <input aria-label={`Part ${i + 1} quantity`} className="field" type="number" min="0" step="any" value={p.qty} onChange={e => put({ qty: e.target.value as unknown as number })} style={{ ...mono, height: 36, width: 72, flex: 'none', fontSize: 13 }} />
                <UnitSel label={`Part ${i + 1} unit`} value={p.unit} onChange={v => put({ unit: v })} me={me} u={u} style={{ height: 36, width: 'auto', flex: 'none', fontSize: 13, padding: '0 8px' }} />
                <button type="button" className="plain ghost-del" onClick={() => up({ parts: f.parts.filter((_, j) => j !== i) })} title="Remove" aria-label={`Remove part ${i + 1}`} style={{ width: 32, height: 32, flex: 'none', borderRadius: 9, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--mut)' }}><Icon n="x" s={14} /></button>
            </div>); })}
        </>}
        {narrow && f.parts.map((p, i) => (
          <div key={i} className="row" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0' }}>
            <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name || 'Untitled part'}</div><div className="mono mut" style={{ fontSize: 11 }}>{[p.partNo, fmtQty({ qty: toQty(p.qty), unit: p.unit }) || '×1'].filter(Boolean).join(' · ')}</div></div>
            <button type="button" className="plain" onClick={() => setPe({ i, p: { ...p } })} style={{ height: 44, padding: '0 6px', fontWeight: 600, fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}><Icon n="pencil" s={13} />Edit</button>
          </div>))}
        <button type="button" className="plain to-fg" onClick={() => (narrow ? setPe({ i: -1, p: { name: '', partNo: '', qty: 1, unit: '' } }) : up({ parts: [...f.parts, { name: '', partNo: '', qty: 1, unit: '' }] }))} style={{ alignSelf: 'flex-start', display: 'flex', alignItems: 'center', gap: 6, height: 36, color: 'var(--mut)', fontSize: 14 }}><Icon n="plus" s={15} />Add part</button>
        {pe && <PartSheet part={pe.p} isNew={pe.i < 0} me={me} u={u} onClose={() => setPe(null)}
          onSave={q => { up({ parts: pe.i < 0 ? [...f.parts, q] : f.parts.map((x, j) => (j === pe.i ? q : x)) }); setPe(null); }}
          onRemove={() => { up({ parts: f.parts.filter((_, j) => j !== pe.i) }); setPe(null); }} />}
      </div>}
      {more && !job && <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <span className="label">When marking done, ask for</span>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {([['cost', 'Cost'], ['odo', 'Odometer'], ['notes', 'Notes']] as const).map(([k, l]) => { const on = f.tpl[k]; return <button key={k} type="button" className="plain" aria-pressed={on} onClick={() => up({ tpl: { ...f.tpl, [k]: !on } })} style={{ display: 'flex', alignItems: 'center', gap: 6, height: 32, padding: '0 12px', borderRadius: 999, border: `1px solid ${on ? 'var(--acc)' : 'var(--line2)'}`, background: on ? 'var(--accs)' : 'transparent', color: on ? 'var(--fg)' : 'var(--mut)', fontSize: 13 }}>{on && <Icon n="check" s={13} w={2.4} />}{l}</button>; })}
        </div>
      </div>}
      {(f.isCheck || job) && <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <Head label="Checklist" count={f.checklist.length ? `${f.checklist.length} item${f.checklist.length > 1 ? 's' : ''}` : ''} />
        {f.checklist.map((t, i) => (
          <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <span style={{ width: 18, height: 18, flex: 'none', borderRadius: 5, border: '2px solid var(--line2)' }} />
            <input aria-label={`Checklist item ${i + 1}`} className="field" value={t} onChange={e => up({ checklist: f.checklist.map((x, j) => (j === i ? e.target.value : x)) })} style={{ height: 36, flex: 1, fontSize: 13 }} />
            <button type="button" className="plain ghost-del" onClick={() => up({ checklist: f.checklist.filter((_, j) => j !== i) })} title="Remove" aria-label="Remove item" style={{ width: 32, height: 32, flex: 'none', borderRadius: 9, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--mut)' }}><Icon n="x" s={14} /></button>
          </div>
        ))}
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <span style={{ width: 18, height: 18, flex: 'none', borderRadius: 5, border: '2px dashed var(--line2)' }} />
          <input aria-label="New checklist item" className="field" placeholder="Add a tick box, e.g. Inspect tyre tread" value={f.newItem} onChange={e => up({ newItem: e.target.value })} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addItem(); } }} style={{ height: 36, flex: 1, fontSize: 13 }} />
          <button type="button" className="plain" onClick={addItem} style={{ height: 36, padding: '0 14px', flex: 'none', borderRadius: 999, fontSize: 13, fontWeight: 600, background: has ? 'var(--acc)' : 'var(--card2)', color: has ? 'var(--accfg)' : 'var(--mut)', display: 'flex', alignItems: 'center' }}>Add</button>
        </div>
      </div>}
      <Grid>
        <L label={`Labour estimate (${calc.g.settings.currency || '$'})`}><input className="field" type="number" min="0" step="any" placeholder="0" aria-label="Labour estimate" style={mono} value={f.labour} onChange={e => up({ labour: e.target.value })} /></L>
        <L label="Priority"><select className="field" aria-label="Priority" style={sel} value={f.priority} onChange={e => up({ priority: e.target.value as RemForm['priority'] })}>{['High', 'Medium', 'Low'].map(x => <option key={x}>{x}</option>)}</select></L>
      </Grid>
      <L label={job ? 'Description' : 'Notes'}><textarea className="field" placeholder={job ? 'Copied into the task, e.g. torque wheel nuts to 100 Nm, recheck after 50 km' : 'Anything to remember, e.g. use the Motul oil, check the rear diff too'} value={f.notes} onChange={e => up({ notes: e.target.value })} style={{ height: 'auto', minHeight: 64, resize: 'vertical', padding: '10px 12px', lineHeight: 1.5 }} /></L>
      {manualRefs(f.notes, calc.g.vehicles.find(x => x.id === d.vid)?.manuals || []).length > 0 && <span style={{ fontSize: 12, color: 'var(--mut)', marginTop: -6 }}>Manual pages: <RefText text={f.notes} mans={calc.g.vehicles.find(x => x.id === d.vid)?.manuals || []} /></span>}
      {!more && !job && <MoreLink onClick={() => setMore(true)} sub={f.id ? moreSub : 'check instead of service, what to ask when done'}>More options</MoreLink>}
      {f.recId && <span style={{ fontSize: 12, color: 'var(--mut)' }}>Set from a history entry: the repeat counts from that entry.</span>}
    </Shell>
  );
}

/** Average distance and days between history entries, oldest to newest. */
const remGaps = (hs: { date: string; odo: number | '' }[]) => {
  const o = hs.filter(h => +h.odo > 0), n = hs.length;
  return { km: o.length > 1 ? (+o[0].odo - +o[o.length - 1].odo) / (o.length - 1) : null, days: n > 1 ? days(hs[n - 1].date, hs[0].date) / (n - 1) : null };
};

// #39: the timeline of services matched to a reminder (Next, then the newest; the rest behind Show all).
function RemHistory({ r, calc }: { r: Reminder; calc: Calc }) {
  const [all, setAll] = useState(false);
  const g = calc.g, hs = remHistory(g, r), v = g.vehicles.find(x => x.id === r.vid);
  if (!hs.length || !v) return null;
  const odo = calc.stats(v).odo, info = calc.remInfo(r, odo);
  const mo = (d: number) => Math.round(d / 30.42), next = r.dueDate || (r.repeatDays && r.lastDone ? nextDue(r.lastDone, +r.repeatDays) : '');
  const gapLine = (k: string, txt: string, late?: boolean) => <div key={k} className="mono" style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 11, color: 'var(--mut)', padding: '2px 0' }}>{txt}{late && <span style={{ color: 'var(--down)' }}>over interval</span>}</div>;
  const dot = (bg: string, extra = {}) => <span style={{ position: 'absolute', left: -21, top: 9, width: 10, height: 10, borderRadius: '50%', background: bg, ...extra }} />;
  const shown = all ? hs : hs.slice(0, 1);
  return <>
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <Head label="History" count={`${hs.length} service${hs.length === 1 ? '' : 's'}`} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', paddingLeft: 22 }}>
          <div style={{ position: 'absolute', left: 5, top: 10, bottom: 10, width: 2, background: 'var(--line)' }} />
          {!r.done && (next || r.dueOdo !== '') && <>
            <div style={{ position: 'relative', display: 'flex', alignItems: 'baseline', gap: 10, padding: '4px 0', fontSize: 13 }}>{dot('var(--card)', { border: '2px dashed #e8b04b' })}<span style={{ fontWeight: 600 }}>Next</span><span style={{ color: 'var(--mut)', flex: 1 }}>{[next ? fdate(next) : '', r.dueOdo !== '' && r.dueOdo != null ? calc.dist(r.dueOdo) : ''].filter(Boolean).join(' or ')}</span><span className="pill" style={{ background: tint(info.color, '22'), color: info.color }}>{info.status}</span></div>
            {(+(r.repeatDist || 0) || +(r.repeatDays || 0)) > 0 && gapLine('sched', [+(r.repeatDist || 0) ? '+' + calc.dist(r.repeatDist) : '', +(r.repeatDays || 0) ? mo(+r.repeatDays!) + ' mo' : ''].filter(Boolean).join(' · ') + ' scheduled')}
          </>}
          {shown.map((h, i) => {
            const prev = hs[i + 1], dk = prev && +h.odo && +prev.odo ? +h.odo - +prev.odo : 0, dd = prev ? days(prev.date, h.date) : 0;
            const late = !!prev && ((+(r.repeatDist || 0) > 0 && dk > +r.repeatDist!) || (+(r.repeatDays || 0) > 0 && dd > +r.repeatDays!));
            const who = person(g, h.by)?.name || (h.where === 'shop' ? 'Workshop' : '');
            return <div key={h.id} style={{ display: 'contents' }}>
              <div style={{ position: 'relative', display: 'flex', alignItems: 'baseline', gap: 10, padding: '4px 0', fontSize: 13 }}>{dot('var(--up)')}<span style={{ width: 92, flex: 'none' }}>{fdate(h.date)}</span><span style={{ color: 'var(--mut)', flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{[who, h.cost != null ? calc.money(h.cost) : ''].filter(Boolean).join(' · ') || h.title}</span><span className="mono">{+h.odo ? calc.dist(h.odo) : ''}</span></div>
              {all && prev && gapLine('g' + h.id, [dk ? '+' + calc.dist(dk) : '', mo(dd) + ' mo'].filter(Boolean).join(' · '), late)}
            </div>;
          })}
        </div>
        {hs.length > 1 && <button type="button" className="plain hov" onClick={() => setAll(!all)} style={{ alignSelf: 'flex-start', display: 'flex', alignItems: 'center', gap: 6, height: 30, padding: '0 12px', marginLeft: 16, borderRadius: 999, border: '1px solid var(--line2)', fontSize: 12 }}>{all ? 'Show less' : `Show all history · ${hs.length - 1} more`}<Icon n="chevron" s={13} style={{ transform: all ? 'rotate(180deg)' : 'none' }} /></button>}
      </div>
    </div>
  </>;
}

// ---------- Odometer ----------
function OdoDialog({ d, set, calc, store, me, narrow, close, dirty }: P<Extract<Dlg, { kind: 'odo' }>>) {
  const f = d.form, u = calc.u, g = calc.g, v = g.vehicles.find(x => x.id === d.vid)!;
  const nx = f.reading.trim() === '' ? f.cur : Number(f.reading);
  const bad = !Number.isSafeInteger(nx) || nx < f.cur || nx < 0;
  const valid = !bad && nx > f.cur;
  const rows = [...(v.odoLog || []).map(x => ({ date: x.date, odo: +x.odo, src: x.src === 'correction' ? 'Correction' : x.src === 'import' ? 'Imported' : 'Odometer update' })),
    ...g.records.filter(r => r.vid === v.id && +r.odo > 0).map(r => ({ date: r.date, odo: +r.odo, src: r.type === 'Fuel' ? 'Fill-up' : r.title }))].sort((a, b) => b.date.localeCompare(a.date) || b.odo - a.odo).slice(0, 6);
  const save = () => { if (!valid) return; store.update(g2 => setOdometer(g2, d.vid, f.cur, String(nx - f.cur), '', me.id, calc.TODAY)); close(); };
  return (
    <Shell title="Update odometer" narrow={narrow} onClose={close} onSave={save} dirty={dirty} valid={valid} cta="Save reading" footer={<Cancel onClick={close} />}>
      {d.pick && <L label="Which car?"><select className="field" style={sel} value={d.vid} onChange={e => set({ ...d, vid: e.target.value, form: odoForm(calc, e.target.value) })}>{g.vehicles.filter(x => !x.sold).map(x => <option key={x.id} value={x.id}>{(x.nickname || x.model) + (x.plate ? ' · ' + x.plate : '')}</option>)}</select></L>}
      <L label={`Odometer reading (${u})`}><input className="field" type="number" min="0" step="1" autoFocus placeholder={String(f.cur)} style={mono} value={f.reading} onChange={e => set({ ...d, form: { ...f, reading: e.target.value } })} /></L>
      {f.reading.trim() !== '' && <div className="mono" style={{ display: 'flex', alignItems: 'baseline', gap: 10, padding: '12px 14px', borderRadius: 12, background: 'var(--card2)' }}>
        <span className="mut" style={{ fontSize: 13 }}>{f.cur.toLocaleString()} {u}</span><span className="mut">→</span><span style={{ fontSize: 18, fontWeight: 700, color: bad ? 'var(--down)' : nx > f.cur ? 'var(--up)' : 'var(--fg)' }}>{Number.isFinite(nx) ? nx.toLocaleString() : '—'} {u}</span>{valid && <span className="mut" style={{ fontSize: 12 }}>+{(nx-f.cur).toLocaleString()} {u}</span>}
      </div>}
      {bad && <span role="alert" style={{ fontSize: 12, color: 'var(--down)' }}>Enter a valid whole-number reading at or above the current odometer. Correct an incorrect historical reading in Service history.</span>}
      {rows.length > 0 && <div style={{ display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', paddingBottom: 6 }}><span className="label">Recent readings</span><span style={{ fontSize: 12, color: 'var(--mut)' }}>≈ {Math.round(calc.kmPerDay(v.id) * 7)} {u}/week</span></div>
        {rows.map((r, i) => <div key={i} className="row" style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '7px 0', fontSize: 13 }}><span style={{ minWidth: 0 }}>{fdate(r.date)} <span className="mut">· {r.src}</span></span><span className="mono" style={{ flex: 'none', whiteSpace: 'nowrap' }}>{r.odo.toLocaleString()} {u}</span></div>)}
      </div>}
    </Shell>
  );
}

// ---------- Add vehicle ----------
function VehicleDialog({ d, set, calc, store, me, nav, narrow, close }: P<Extract<Dlg, { kind: 'vehicle' }>>) {
  const f = d.form, u = calc.u, up = (p: Partial<VehForm>) => set({ ...d, form: { ...f, ...p } });
  const [step, setStep] = useState(1), [then, setThen] = useState<'' | 'book' | 'schedule' | 'file'>('');
  const valid = !!(f.year && f.make.trim() && f.model.trim());
  const save = () => {
    // The first car in the garage is the daily driver unless someone says otherwise.
    const r = addVehicle(calc.g, { ...f, usage: calc.g.vehicles.some(v => !v.sold) ? f.usage : 'daily' }, me.id, calc.TODAY);
    store.update(() => r.g);
    const seeded = SVC_TPL.some(t => f.last?.[t]?.date || f.last?.[t]?.unsure);
    // An import chosen on the last step opens on Service history; otherwise reminders are next.
    close(); nav.go(then ? { view: 'car', activeId: r.id, sec: 'history', importOpen: then } : seeded ? { view: 'car', activeId: r.id } : { view: 'car', activeId: r.id, sec: 'reminders', tplOpen: true });
  };
  const fld = (label: string, input: ReactNode, full?: boolean) => <L label={label} full={full}>{input}</L>;
  const svc: [(typeof SVC_TPL)[number], string][] = [['Oil change', 'Engine oil'], ['Air filter', 'Air filter'], ['Brake fluid change', 'Brake fluid']];
  return (
    <Stepped kicker="Add a car" step={step} steps={3} title={['Identity', 'Registration', 'Last services'][step - 1]} narrow={narrow} onClose={close} onBack={step > 1 ? () => setStep(step - 1) : undefined}
      next={step === 3 ? 'Add car' : 'Next'} final={step === 3} nextOff={step === 1 && !valid} onNext={() => (step === 3 ? save() : setStep(step + 1))}>
      {step === 1 && <Grid>
        {fld('Nickname', <input className="field" autoFocus placeholder="Optional" value={f.nickname} onChange={e => up({ nickname: e.target.value })} />, true)}
        {fld('Make', <input className="field" required placeholder="Mazda" value={f.make} onChange={e => up({ make: e.target.value })} />)}
        {fld('Model', <input className="field" required placeholder="MX-5" value={f.model} onChange={e => up({ model: e.target.value })} />)}
        {fld('Year', <input className="field" type="number" inputMode="numeric" required placeholder="1991" value={f.year} onChange={e => up({ year: e.target.value })} />)}
        {fld(`Odometer (${u})`, <input className="field" type="number" inputMode="numeric" style={mono} value={f.odometer} onChange={e => up({ odometer: e.target.value })} />)}
      </Grid>}
      {step === 2 && <>
        <Grid>
          {fld('Plate', <input className="field" placeholder="ABC-123" style={mono} value={f.plate} onChange={e => up({ plate: e.target.value })} />)}
          {fld('Rego expiry', <DateField label="Rego expiry" value={f.regoExpiry} onChange={x => up({ regoExpiry: x })} placeholder="Not set" />)}
          {fld('Insurance renewal', <DateField label="Insurance renewal" value={f.insuranceRenewal || ''} onChange={x => up({ insuranceRenewal: x })} placeholder="Not set" />, true)}
        </Grid>
        <span style={{ fontSize: 12, color: 'var(--mut)', lineHeight: 1.45 }}>These set your rego and insurance reminders, and stay in step with them.</span>
      </>}
      {step === 3 && <>
        <span style={{ fontSize: 13, color: 'var(--mut)', lineHeight: 1.45 }}>When were these last done? “Not sure” starts the reminder from today instead of showing years overdue.</span>
        {svc.map(([k, l]) => { const s = f.last?.[k] || { date: '', unsure: false }, put = (x: Partial<typeof s>) => up({ last: { ...f.last, [k]: { ...s, ...x } } }); return (
          <div key={k} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span className="label">{l} · last changed</span>
            <div style={{ display: 'flex', gap: 10 }}>
              <span style={{ flex: 1, minWidth: 0 }}>{s.unsure ? <span className="field" style={{ display: 'flex', alignItems: 'center', boxSizing: 'border-box', color: 'var(--mut)' }}>Not sure</span> : <DateField label={`${l} last changed`} value={s.date} onChange={x => put({ date: x > calc.TODAY ? calc.TODAY : x, unsure: false })} placeholder="Skip" />}</span>
              <button type="button" className="plain" aria-pressed={s.unsure} onClick={() => put({ unsure: !s.unsure, date: '' })} style={{ height: 40, padding: '0 12px', borderRadius: 10, fontSize: 13, border: `1px solid ${s.unsure ? 'var(--fg)' : 'var(--line2)'}`, color: s.unsure ? 'var(--fg)' : 'var(--mut)' }}>Not sure</button>
            </div>
          </div>); })}
        <span className="label" style={{ marginTop: 6 }}>Got the paperwork?</span>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {([['book', 'Import service book', 'camera'], ['schedule', 'Import service schedule', 'file'], ['file', 'Import another app’s CSV', 'file']] as const).map(([k, l, ic]) => (
            <button key={k} type="button" className="plain" aria-pressed={then === k} onClick={() => setThen(then === k ? '' : k)} style={{ height: 40, padding: '0 14px', borderRadius: 10, fontSize: 13, display: 'flex', alignItems: 'center', gap: 6, border: `1px solid ${then === k ? 'var(--fg)' : 'var(--line2)'}`, color: then === k ? 'var(--fg)' : 'var(--mut)' }}><Icon n={ic} s={14} />{l}</button>))}
        </div>
        <span style={{ fontSize: 12, color: 'var(--mut)' }}>{then ? `After adding the car, Garage opens the ${then === 'book' ? 'service book' : then === 'file' ? 'file' : 'service schedule'} import.` : 'You can add more reminders later from the car, or import the service book, schedule or another app’s CSV from its Details.'}</span>
      </>}
    </Stepped>
  );
}

// ---------- Part ----------
/** Part, Labour or Shipping. The last two are costs on a job, not parts. */
function KindPick({ value, onChange }: { value: 'part' | CostKind; onChange: (k: 'part' | CostKind) => void }) {
  return <div role="radiogroup" aria-label="Type" style={{ gridColumn: '1/-1', display: 'flex', flexDirection: 'column', gap: 6 }}><span className="label">Type</span><div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
    {(['part', 'labour', 'shipping'] as const).map(k => { const on = value === k; return <button key={k} type="button" role="radio" aria-checked={on} className="plain" onClick={() => onChange(k)} style={{ height: 32, padding: '0 12px', borderRadius: 999, fontSize: 13, border: `1px solid ${on ? 'var(--acc)' : 'var(--line2)'}`, background: on ? 'var(--accs)' : 'transparent', color: on ? 'var(--fg)' : 'var(--mut)' }}>{k === 'part' ? 'Part' : COSTNAME[k]}</button>; })}
  </div></div>;
}
/** What to save as `kind`: a part whose name would read as a cost keeps an explicit 'part'. */
const kindToSave = (kind: 'part' | CostKind, name: string): Part['kind'] => (kind === 'part' ? (costKind({ name }) ? 'part' : undefined) : kind);

function PartDialog({ d, set, calc, store, me, narrow, close, done, dirty }: P<Extract<Dlg, { kind: 'part' }>>) {
  const f = d.form, up = (p: Partial<PartForm>) => set({ ...d, form: { ...f, ...p } }), isCostF = f.kind !== 'part';
  const board = calc.g.boards[d.vid] || emptyBoard();
  const [more, setMore] = useState(() => !!(f.vendor || f.url));
  // One suggestion per vendor, whatever its capitals.
  const vendors = [...new Map(calc.g.parts.map(p => (p.vendor || '').trim()).filter(x => x && x !== 'From the shelf').map(x => [x.toLowerCase(), x])).values()].sort((a, b) => a.localeCompare(b));
  const save = () => {
    if (!f.name.trim()) return;
    const cost = f.kind !== 'part', name = f.name.trim();
    // A cost has no part number, quantity or status; it is just an amount on a job.
    const data = { name, partNo: cost ? '' : f.partNo, vendor: f.vendor, qty: cost ? 1 : toQty(f.qty), unit: cost ? undefined : f.unit || undefined, cost: +f.cost || 0, status: cost ? 'Installed' as const : f.status, cardId: f.cardId || null, url: f.url.trim(), kind: kindToSave(f.kind, name) };
    store.update(g2 => track(f.id ? { ...g2, parts: g2.parts.map(p => (p.id === f.id ? { ...p, ...data } : p)) } : { ...g2, parts: [...g2.parts, { id: uid(), vid: d.vid, ...data, by: me.id, at: new Date().toISOString() }] }, me.id, d.vid, `${f.id ? 'edited' : 'added'} ${cost ? COSTNAME[f.kind as CostKind].toLowerCase() + ' cost' : 'part'} "${data.name}"`));
    done();
  };
  return (
    <Shell title={f.id ? (isCostF ? 'Edit cost' : 'Edit part') : isCostF ? 'Add cost' : 'Add part'} narrow={narrow} onClose={close} onSave={save} dirty={dirty} valid={!!f.name.trim()} cta={f.id ? (isCostF ? 'Save cost' : 'Save part') : isCostF ? 'Add cost' : 'Add part'} footer={<Cancel onClick={close} />}>
      <Grid>
        <KindPick value={f.kind} onChange={k => up({ kind: k })} />
        <L label="Name"><input className="field" required placeholder={isCostF ? (f.kind === 'shipping' ? 'e.g. Freight from the supplier' : 'e.g. Workshop labour') : 'e.g. Front brake pads'} value={f.name} onChange={e => up({ name: e.target.value })} /></L>
        {isCostF ? <L label={`Amount (${calc.cur})`}><input className="field" type="number" step="0.01" style={mono} value={f.cost} onChange={e => up({ cost: e.target.value })} /></L> : <>
        <L label="Part number"><input className="field" style={mono} placeholder="e.g. 1K0 698 151" value={f.partNo} onChange={e => up({ partNo: e.target.value })} /></L>
        <L label="Qty"><div style={{ display: 'flex', gap: 6 }}><input className="field" type="number" min="0" step="any" aria-label="Quantity" style={{ ...mono, flex: 1, minWidth: 0 }} value={f.qty} onChange={e => up({ qty: e.target.value })} /><UnitSel value={f.unit} onChange={v => up({ unit: v })} me={me} u={calc.u} style={{ width: 'auto', flex: 'none' }} /></div></L>
        <L label={f.unit ? `Cost (per ${f.unit})` : 'Cost (each)'}><input className="field" type="number" step="0.01" style={mono} value={f.cost} onChange={e => up({ cost: e.target.value })} /></L>
        <div role="radiogroup" aria-label="Status" style={{ gridColumn: '1/-1', display: 'flex', flexDirection: 'column', gap: 6 }}><span className="label">Status</span><div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {PSTAT.map(x => { const on = f.status === x; return <button key={x} type="button" role="radio" aria-checked={on} className="plain" onClick={() => up({ status: x })} style={{ height: 32, padding: '0 12px', borderRadius: 999, fontSize: 13, border: `1px solid ${on ? 'var(--acc)' : 'var(--line2)'}`, background: on ? 'var(--accs)' : 'transparent', color: on ? 'var(--fg)' : 'var(--mut)' }}>{x}</button>; })}
        </div></div>
        </>}
        {!more && <span style={{ gridColumn: '1/-1' }}><MoreLink onClick={() => setMore(true)}>{isCostF ? 'Supplier, link, task' : 'Vendor, link, task'}</MoreLink></span>}
        {more && <>
        <L label="Vendor"><input className="field" list="part-vendors" value={f.vendor} onChange={e => up({ vendor: e.target.value })} /><datalist id="part-vendors">{vendors.map(x => <option key={x} value={x} />)}</datalist></L>
        <L label="Link" full><input className="field" placeholder="https://…" value={f.url} onChange={e => up({ url: e.target.value })} /></L>
        <L label="For task" full><Lookup label="For task" placeholder="Not linked to a task" empty="No matching tasks" value={f.cardId} onChange={v => up({ cardId: v })}
          items={[{ value: '', label: 'Not linked to a task' }, ...(['backlog', 'next', 'parts', 'progress', 'done'] as Col[]).flatMap(k => board[k].map(c => ({ value: c.id, label: c.title, detail: [tnum(c), COLNAME[k]].filter(Boolean).join(' · ') })))]} /></L>
        </>}
      </Grid>
    </Shell>
  );
}

// ---------- Panels: sell, shopping list ----------
function Panel({ title, sub, onClose, children, foot }: { title: string; sub: string; onClose: () => void; children: ReactNode; foot?: ReactNode }) {
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [onClose]);
  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 55, background: 'rgba(0,0,0,.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div role="dialog" aria-modal="true" aria-label={title} onClick={e => e.stopPropagation()} style={{ width: 'min(720px,100%)', maxHeight: '88vh', display: 'flex', flexDirection: 'column', background: 'var(--card)', border: '1px solid var(--line2)', borderRadius: 22, boxShadow: 'var(--shadow)', overflow: 'hidden' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, padding: '20px 22px 14px', borderBottom: '1px solid var(--line)' }}>
          <div><div style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 24 }}>{title}</div><div style={{ fontSize: 12, color: 'var(--mut)' }}>{sub}</div></div>
          <button type="button" className="plain icon-btn" onClick={onClose} title="Close" aria-label="Close"><Icon n="x" /></button>
        </div>
        {children}
        {foot}
      </div>
    </div>
  );
}

function SellDialog({ d, set, calc, store, me, close, done }: P<Extract<Dlg, { kind: 'sell' }>>) {
  const f = d.form, v = calc.g.vehicles.find(x => x.id === d.vid)!, up = (p: Partial<typeof f>) => set({ ...d, form: { ...f, ...p } });
  const save = (e: FormEvent) => {
    e.preventDefault();
    store.update(g2 => { const vehicles = g2.vehicles.map(x => (x.id === d.vid ? { ...x, sold: { date: f.date || today(), price: f.price === '' ? null : +f.price, to: f.to.trim() } } : x)); return track({ ...g2, vehicles, reminders: syncRego(vehicles, g2.reminders) }, me.id, d.vid, 'marked the car as sold'); });
    done();
  };
  const inp = { height: 40, minWidth: 0, borderRadius: 10, border: '1px solid var(--line2)', background: 'var(--card2)', color: 'var(--fg)', padding: '0 12px', fontSize: 14 };
  return (
    <Panel title="Mark as sold" sub={v.nickname || ''} onClose={close}>
      <form onSubmit={save} style={{ padding: '16px 22px 20px', display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 12 }}>
          <L label="Date sold"><input type="date" style={inp} value={f.date} onChange={e => up({ date: e.target.value })} /></L>
          <L label="Sale price"><input type="number" min="0" placeholder="Optional" style={{ ...inp, ...mono }} value={f.price} onChange={e => up({ price: e.target.value })} /></L>
          <L label="Sold to"><input placeholder="Optional" style={inp} value={f.to} onChange={e => up({ to: e.target.value })} /></L>
        </div>
        <span style={{ fontSize: 13, color: 'var(--mut)', lineHeight: 1.5 }}>Archives the car and stops its reminders. History stays, and you can undo it. Export the paperwork first if the buyer needs it.</span>
        <div style={{ display: 'flex', gap: 8 }}><button type="submit" className="btn-p" style={{ padding: '0 18px' }}>Mark as sold</button><button type="button" className="btn" onClick={close}>Cancel</button></div>
      </form>
    </Panel>
  );
}

const PAPER_NAME = { rego: 'Rego certificate', rwc: 'Roadworthy certificate', insurance: 'Insurance policy' } as const;
const readable = (f: FileRef) => /\.(pdf|eml)$/i.test(f.name) || f.type.startsWith('image/');
/** Emailed-in paperwork that named no task: file each to a task (or a new one), optionally reading it as a receipt. */
function InboxDialog({ calc, store, me, nav, close }: P<Extract<Dlg, { kind: 'inbox' }>>) {
  const g = calc.g, items = g.inbox || [], live = g.vehicles.filter(v => !v.sold), all = tasks(g).filter(x => OPEN.includes(x.col));
  const [to, setTo] = useState<Record<string, string>>({});
  // To workshop: the receipt is read here, and each item is marked as a tool, consumable or spare before anything is saved.
  const [ws, setWs] = useState<{ id: string; busy?: boolean; tidying?: boolean; err?: string; items?: (ReceiptLine & { selected?: boolean })[] } | null>(null);
  // Tidy with AI: shop codes and abbreviations become a name, type, item code and specs. Only the lines' text is sent.
  const tidyWs = async () => {
    if (!ws?.items?.length) return;
    const cur = ws; setWs({ ...cur, tidying: true, err: '' });
    const r = await store.ai({ prompt: receiptTidyPrompt(cur.items!.map(x => x.name)), json: true, temperature: 0 }).catch(e => ({ text: '', error: String((e as Error)?.message || e) }));
    const t = r.error ? [] : parseReceiptTidy(r.text || '', cur.items!.length);
    setWs({ ...cur, tidying: false, err: r.error || (t.some(Boolean) ? '' : 'The AI didn’t return anything usable. Edit the names yourself, or try again.'), items: cur.items!.map((x, i) => (t[i] ? { ...x, ...t[i]!, qty: x.qty } : x)) });
  };
  const readWs = async (it: InboxItem) => {
    const r = it.files.find(readable); if (!r) return;
    setWs({ id: it.id, busy: true });
    try {
      const b = await (await fetch(r.src)).blob(), items = await receiptItems(new File([b], r.name, { type: r.type }), g.ai?.enabled ? store.ai : undefined);
      setWs(items.length ? { id: it.id, items: items.map(x => ({ ...x, as: guessAs(x.name, g) })) } : { id: it.id, err: 'No items with a price were found on this receipt.' });
    } catch (e) { setWs({ id: it.id, err: (e as Error).message }); }
  };
  const fileWs = (it: InboxItem) => {
    const items = (ws?.items || []).filter(x => Number.isFinite(x.qty) && x.qty >= 1), n = items.filter(x => x.as !== 'skip' && x.name.trim()).length;
    store.update(g2 => track(fileToWorkshop(g2, it.id, items, uid, new Date().toISOString()), me.id, null, `added ${n} item${n === 1 ? '' : 's'} from a receipt to the workshop`));
    setWs(null); nav.say(`Added ${n} item${n === 1 ? '' : 's'} to the workshop`);
  };
  const addr = g.mailIn?.enabled ? g.mailIn.address || (g.mailIn.useSmtp ? g.smtp?.user : g.mailIn.user) || '' : '';
  const file = (it: InboxItem, read: boolean) => {
    const v = to[it.id]; if (!v) return;
    const dest = v.startsWith('paper:') ? { vid: v.split(':')[1], paper: v.split(':')[2] as PaperKind } : v.startsWith('new:') ? { vid: v.slice(4), pid: uid() } : { task: v }, out = fileInbox(g, it.id, dest, me.id, calc.TODAY);
    if (out === g) return;
    store.update(g2 => fileInbox(g2, it.id, dest, me.id, calc.TODAY));
    if ('paper' in dest) return nav.say('Filed as paperwork, and added to the history');
    const id = 'task' in dest ? dest.task : dest.pid, hit = tasks(out).find(x => x.task.id === id);
    if (read && hit) nav.open({ kind: 'card', vid: hit.vid, form: cardForm(hit.task, hit.col, hit.i), receipt: it.files.find(readable) });
  };
  return (
    <Panel title="Paperwork inbox" sub={addr ? `Emailed to ${addr} without a task number. Put #12 in the subject to file straight to task 12, or #rego, #insurance or #roadworthy to file it as a car's paperwork.` : 'Emailed paperwork that didn’t name a task.'} onClose={close}>
      <div style={{ overflow: 'auto', padding: '0 22px 18px', display: 'flex', flexDirection: 'column' }}>
        {items.map(it => (
          <div key={it.id} style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '14px 0', borderBottom: '1px solid var(--line)' }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 12 }}>
              <div title={it.subject} style={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{it.subject || '(no subject)'}</div>
              <span style={{ flex: 'none', fontSize: 12, color: 'var(--mut)' }}>{person(g, it.by)?.name || 'Someone'} · {fdate(it.at.slice(0, 10))}</span>
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {it.files.map(f => <button type="button" className="plain" key={f.id} onClick={() => nav.preview(f)} title={`Preview ${f.name}`} style={{ display: 'flex', alignItems: 'center', gap: 6, maxWidth: '100%', height: 30, padding: '0 12px', borderRadius: 999, background: 'var(--card2)', color: 'var(--fg)', fontSize: 12, textDecoration: 'none' }}><Icon n="file" s={13} style={{ flex: 'none' }} /><span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{f.name}</span></button>)}
            </div>
            {me.role !== 'viewer' && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <Lookup label={`File “${it.subject}” to`} placeholder="File to… search tasks" empty="No matching tasks" style={{ flex: '1 1 220px' }} value={to[it.id] || ''} onChange={v => setTo({ ...to, [it.id]: v })}
                items={live.flatMap(v => [...(['rego', 'rwc', 'insurance'] as ('rego' | 'rwc' | 'insurance')[]).sort((a, b) => Number(b === it.kind) - Number(a === it.kind)).map(k => ({ value: `paper:${v.id}:${k}`, label: `${PAPER_NAME[k]} for ${v.nickname || v.model}`, detail: 'Saves it as the car’s paperwork and adds it to the history' })), { value: 'new:' + v.id, label: 'New task on ' + (v.nickname || v.model), detail: v.nickname || v.model }, ...all.filter(x => x.vid === v.id).map(x => ({ value: x.task.id, label: x.task.title, detail: [tnum(x.task), v.nickname || v.model, COLNAME[x.col]].filter(Boolean).join(' · ') }))])} />
              <button type="button" className="btn" disabled={!to[it.id]} onClick={() => file(it, false)}>File</button>
              {it.files.some(readable) && <button type="button" className="btn-p" disabled={!to[it.id]} onClick={() => file(it, true)} title="File it, open the task and read the receipt for parts">File + read receipt</button>}
              {it.files.some(readable) && <button type="button" className="btn" disabled={ws?.id === it.id} onClick={() => readWs(it)} title="Read the receipt and add its items to the workshop as tools, consumables or spares"><Icon n="box" s={14} />To workshop</button>}
              <button type="button" className="plain ghost-del" onClick={() => nav.ask({ title: 'Dismiss this email?', body: 'It leaves the inbox without being filed to a task.', label: 'Dismiss', fn: () => store.update(g2 => ({ ...g2, inbox: (g2.inbox || []).filter(x => x.id !== it.id) })) })} style={{ fontSize: 12, color: 'var(--mut)', marginLeft: 'auto' }}>Dismiss</button>
            </div>}
            {ws?.id === it.id && <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: 12, borderRadius: 12, background: 'var(--card2)' }}>
              {ws.busy && <span style={{ fontSize: 13, color: 'var(--mut)' }}>Reading the receipt…</span>}
              {ws.err && <span role="alert" style={{ fontSize: 13, color: 'var(--down)' }}>{ws.err}</span>}
              {ws.items && g.ai?.enabled && <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <button type="button" className="btn" onClick={tidyWs} disabled={ws.tidying} title="Turn shop codes and abbreviations into a name, type and specs"><Icon n="sparkle" s={15} />{ws.tidying ? 'Tidying…' : 'Tidy with AI'}</button>
                <span className="mut" style={{ fontSize: 12, flex: 1, minWidth: 180 }}>For invoice lines like “554174 SPANNER SET 5PC FLARE MET”. Check what it writes.</span>
              </div>}
              {ws.items?.map((x, i) => (
                <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <input className="field" aria-label="Item" value={x.name} onChange={e => setWs({ ...ws, items: ws.items!.map((y, j) => (j === i ? { ...y, name: e.target.value } : y)) })} style={{ flex: '1 1 200px', opacity: x.as === 'skip' ? 0.5 : 1 }} />
                  <input className="field mono" aria-label="Quantity" type="number" min={1} value={x.qty} onChange={e => setWs({ ...ws, items: ws.items!.map((y, j) => (j === i ? { ...y, qty: +e.target.value } : y)) })} style={{ width: 70, flex: 'none' }} />
                  <select className="field" aria-label={`Add ${x.name} as`} value={x.as} onChange={e => setWs({ ...ws, items: ws.items!.map((y, j) => (j === i ? { ...y, as: e.target.value as ReceiptAs } : y)) })} style={{ width: 140, flex: 'none' }}>
                    <option value="tool">Tool</option><option value="consumable">Consumable</option><option value="spare">Spare part</option><option value="skip">Leave out</option>
                  </select>
                  <button type="button" className="plain icon-btn" aria-label={`Remove ${x.name || 'this item'}`} title="Remove this line" onClick={() => setWs({ ...ws, items: ws.items!.filter((_, j) => j !== i) })} style={{ color: 'var(--mut)', flex: 'none' }}><Icon n="x" s={16} /></button>
                  {(x.type || x.code || !!x.specs?.length) && <div className="mono" style={{ flexBasis: '100%', display: 'flex', gap: 6, flexWrap: 'wrap', fontSize: 11, color: 'var(--mut)', marginTop: -2 }}>
                    {[x.type && ['Type', x.type], x.code && ['Code', x.code], ...(x.specs || []).map(y => [y.k, y.v])].filter(Boolean).map((y, k) => <span key={k} style={{ padding: '3px 9px', borderRadius: 999, background: 'var(--card)' }}>{(y as string[])[0]} <span style={{ color: 'var(--fg)' }}>{(y as string[])[1]}</span></span>)}
                  </div>}
                </div>
              ))}
              {!ws.busy && <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                <button type="button" className="btn" onClick={() => setWs(null)}>Cancel</button>
                {ws.items && <button type="button" className="btn-p" disabled={!ws.items.some(x => x.as !== 'skip' && x.name.trim())} onClick={() => fileWs(it)}>Add to workshop</button>}
              </div>}
            </div>}
          </div>
        ))}
        {!items.length && <div style={{ padding: '28px 0', textAlign: 'center', color: 'var(--mut)', fontSize: 14, lineHeight: 1.5 }}>Nothing waiting.{addr ? ` Forward receipts and paperwork to ${addr}.` : ''}</div>}
      </div>
    </Panel>
  );
}

function ShopDialog({ d, set, calc, store, me, close }: P<Extract<Dlg, { kind: 'shop' }>>) {
  const g = calc.g, live = g.vehicles.filter(v => !v.sold), sc = d.cardId;
  const [copied, setCopied] = useState(false), [tab, setTab] = useState<'buy' | 'wish'>('buy'), [wish, setWish] = useState('');
  const wants = (g.tools || []).filter(t => t.want);
  // Got it: the tool moves off the wishlist into the Workshop's Tools tab.
  const gotIt = (t: Tool) => store.update(g2 => track({ ...g2, tools: g2.tools.map(x => (x.id === t.id ? { ...x, want: undefined, at: new Date().toISOString() } : x)) }, me.id, null, `got the ${t.name || t.type}`));
  const addWish = (e: FormEvent) => { e.preventDefault(); const n = wish.trim(); if (!n) return; store.update(g2 => track({ ...g2, tools: [...g2.tools, wantTool(n, '', new Date().toISOString(), uid())] }, me.id, null, `added the ${n} to the tool wishlist`)); setWish(''); };
  const tabBtn = (k: 'buy' | 'wish', label: string, n: number) => <button key={k} type="button" role="tab" aria-selected={tab === k} className="plain" onClick={() => setTab(k)} style={{ height: 40, padding: '0 10px', fontSize: 14, display: 'flex', alignItems: 'center', gap: 6, fontWeight: tab === k ? 600 : 400, color: tab === k ? 'var(--fg)' : 'var(--mut)', boxShadow: tab === k ? 'inset 0 -2px 0 var(--fg)' : undefined }}>{label}{n > 0 && <span className="mono" style={{ fontSize: 11, padding: '1px 7px', borderRadius: 999, background: 'var(--card2)', color: 'var(--mut)' }}>{n}</span>}</button>;
  const cardT: Record<string, string> = {};
  Object.values(g.boards).forEach(b => Object.values(b).forEach(l => l.forEach(c => { cardT[c.id] = c.title; })));
  const need = g.parts.filter(p => p.status === 'Needed' && !isCost(p) && live.some(v => v.id === p.vid) && (!sc || p.cardId === sc));
  const sum = (l: Part[]) => l.reduce((a, p) => a + +(p.cost || 0) * (p.qty || 1), 0);
  const vName = (id: string) => { const v = live.find(x => x.id === id); return v ? v.nickname || v.model : ''; };
  const NS = 'No supplier yet', by: Record<string, Part[]> = {};
  need.forEach(p => { const k = (p.vendor || '').trim() || NS; (by[k] = by[k] || []).push(p); });
  const keys = Object.keys(by).sort((x, y) => Number(x === NS) - Number(y === NS) || sum(by[y]) - sum(by[x]));
  // Marking ordered goes through setPartStatus, so a Backlog task moves to On hold.
  const mark = (ids: string[]) => store.update(g2 => track(ids.reduce((acc, id) => setPartStatus(acc, id, 'Ordered', me.id).g, g2), me.id, null, `marked ${ids.length} part${ids.length === 1 ? '' : 's'} as ordered`));
  const low = sc ? [] : lowStock(g);
  const lowTxt = low.length ? ['Workshop stock', ...low.map(c => `- [ ] ${c.name} · ${c.qty}${c.unit ? ' ' + c.unit : ''} left`)].join('\n') : '';
  const txt = [...keys.map(k => [k, ...by[k].map(p => '- [ ] ' + p.name + (p.partNo ? ' · ' + p.partNo : '') + (fmtQty(p) ? ' ' + fmtQty(p) : '') + ' · ' + vName(p.vid) + (+p.cost ? ' · ' + calc.money(+p.cost * (p.qty || 1), true) : '') + (p.url ? ' · ' + p.url : ''))].join('\n')), lowTxt].filter(Boolean).join('\n\n');
  return (
    <Panel title="Shopping list" sub={need.length ? `${need.length} part${need.length === 1 ? '' : 's'} · ${keys.length} shop${keys.length === 1 ? '' : 's'}` : low.length ? `${low.length} workshop item${low.length === 1 ? '' : 's'} running low` : 'Parts marked Needed, and workshop stock running low, show up here'} onClose={close}
      foot={tab === 'wish' ? <form onSubmit={addWish} style={{ display: 'flex', gap: 8, padding: '14px 22px', borderTop: '1px solid var(--line)' }}>
        <input className="field" aria-label="Tool you want" placeholder="A tool you want, e.g. Ball joint separator" value={wish} onChange={e => setWish(e.target.value)} />
        <button type="submit" className="btn-p" disabled={!wish.trim()}>Add</button>
      </form> : <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px 22px', borderTop: '1px solid var(--line)' }}>
        <span style={{ fontSize: 13, color: 'var(--mut)' }}>Total <b className="mono" style={{ color: 'var(--fg)', fontWeight: 600 }}>{calc.money(sum(need), true)}</b></span>
        <button className="btn-p" style={{ marginLeft: 'auto' }} onClick={() => navigator.clipboard?.writeText(txt).then(() => setCopied(true), () => {})}>{copied ? 'Copied' : 'Copy as checklist'}</button>
      </div>}>
      {!sc && <div role="tablist" aria-label="Shopping list" style={{ display: 'flex', gap: 8, padding: '0 22px', borderBottom: '1px solid var(--line)' }}>{tabBtn('buy', 'To buy', need.length + low.length)}{tabBtn('wish', 'Tool wishlist', wants.length)}</div>}
      {tab === 'wish' ? <div style={{ overflow: 'auto', padding: '6px 22px 18px', display: 'flex', flexDirection: 'column' }}>
        {wants.map(t => (
          <div key={t.id} className="row" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '11px 0', borderBottom: '1px solid var(--line)' }}>
            <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 14, overflowWrap: 'anywhere' }}>{t.name || t.type}</div>{t.notes && <div style={{ fontSize: 12, color: 'var(--mut)', overflowWrap: 'anywhere' }}>{t.notes}</div>}</div>
            <button type="button" className="plain ghost-del" onClick={() => store.update(g2 => ({ ...g2, tools: g2.tools.filter(x => x.id !== t.id) }))} style={{ fontSize: 12, color: 'var(--mut)', flex: 'none' }}>Remove</button>
            <button type="button" className="btn" onClick={() => gotIt(t)} title="Move it to your Tools in the Workshop" style={{ flex: 'none', height: 30, padding: '0 12px', fontSize: 12 }}>Got it</button>
          </div>
        ))}
        {!wants.length && <div style={{ padding: '40px 0', textAlign: 'center', color: 'var(--mut)', fontSize: 14, lineHeight: 1.5 }}>No tools on the wishlist. Add one below, or from a job: ask AI for the parts and tools, and tick the tools you don’t have.</div>}
      </div> : <div style={{ overflow: 'auto', padding: '6px 22px 18px', display: 'flex', flexDirection: 'column', gap: 18 }}>
        {sc && <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', marginTop: 10, borderRadius: 12, background: 'var(--card2)', fontSize: 13 }}><span style={{ flex: 1 }}>Parts for “{cardT[sc] || 'this task'}”</span><button type="button" className="link" onClick={() => set({ kind: 'shop' })}>Show everything to buy</button></div>}
        {keys.map(k => (
          <div key={k} style={{ display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '12px 0 6px' }}>
              <div style={{ minWidth: 0, display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}><span className="card-t">{k}</span><span className="mono" style={{ fontSize: 12, color: 'var(--mut)' }}>{calc.money(sum(by[k]), true)}</span></div>
              {k === NS && <span style={{ fontSize: 12, color: 'var(--mut)' }}>Set a supplier on each part to group it</span>}
              {by[k].length > 1 && <button type="button" className="plain" onClick={() => mark(by[k].map(p => p.id))} style={{ flex: 'none', fontSize: 13, color: 'var(--acc)', marginLeft: 'auto' }}>Mark all ordered</button>}
            </div>
            {by[k].map(p => (
              <div key={p.id} className="row" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '9px 0' }}>
                <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 14, overflowWrap: 'anywhere' }}>{p.name || 'Untitled part'}</div><div style={{ fontSize: 12, color: 'var(--mut)', overflowWrap: 'anywhere' }}>{[p.partNo, fmtQty(p), vName(p.vid), p.cardId && cardT[p.cardId] ? 'for “' + cardT[p.cardId] + '”' : ''].filter(Boolean).join(' · ')}</div></div>
                {/^https?:\/\//i.test(p.url) && <a href={p.url} target="_blank" rel="noopener noreferrer" style={{ fontSize: 12, color: 'var(--acc)', textDecoration: 'none', flex: 'none' }}>Buy</a>}
                <span className="mono" style={{ fontSize: 13, flex: 'none', minWidth: 70, textAlign: 'right' }}>{+p.cost ? calc.money(+p.cost * (p.qty || 1), true) : '—'}</span>
                <button className="btn" onClick={() => mark([p.id])} title="Mark as ordered" style={{ flex: 'none', height: 30, padding: '0 12px', fontSize: 12 }}>Ordered</button>
              </div>
            ))}
          </div>
        ))}
        {low.length > 0 && <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ padding: '12px 0 6px', display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}><span className="card-t">Workshop stock</span><span style={{ fontSize: 12, color: 'var(--mut)' }}>Running low. Top up the count on the Workshop tab once bought.</span></div>
          {low.map(c => <div key={c.id} className="row" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '9px 0' }}><div style={{ flex: 1, minWidth: 0, fontSize: 14 }}>{c.name}</div><span className="mono" style={{ fontSize: 13, color: 'var(--warn)' }}>{c.qty}{c.unit ? ' ' + c.unit : ''} left</span></div>)}
        </div>}
        {!need.length && !low.length && <div style={{ padding: '40px 0', textAlign: 'center', color: 'var(--mut)', fontSize: 14 }}>Nothing to buy. Every part is ordered, in stock or fitted.</div>}
      </div>}
    </Panel>
  );
}

/** Renders whichever dialog is open. Parts added to a task that's then cancelled are taken back out. */
export function Dialogs({ dlg, setDlg, calc, store, me, nav, narrow }: { dlg: Dlg; setDlg: (d: Dlg | null) => void; calc: Calc; store: Store; me: User; nav: Nav; narrow: boolean }) {
  const init = useRef(JSON.stringify(dlg));
  const kindKey = dlg.kind + ('vid' in dlg ? dlg.vid : '') + ('form' in dlg && 'id' in dlg.form ? dlg.form.id || '' : '') + ('form' in dlg && 'pid' in dlg.form ? (dlg.form as CardForm).pid || '' : '');
  useEffect(() => { init.current = JSON.stringify(dlg); }, [kindKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const dirty = JSON.stringify(dlg) !== init.current;
  const close = () => {
    if (dlg.kind === 'card' && !dlg.form.id && dlg.form.pid) { const pid = dlg.form.pid; store.update(g2 => ({ ...g2, parts: g2.parts.filter(p => p.cardId !== pid) })); }
    setDlg(null);
  };
  const common = { calc, store, me, nav, narrow, close, done: () => setDlg(null), dirty };
  switch (dlg.kind) {
    case 'record': if (dlg.form.fuelMode) return <FuelDialog key="fuel" d={dlg} set={setDlg} {...common} />;
      return <RecordDialog key={kindKey} d={dlg} set={setDlg} {...common} />;
    case 'entry': return <EntryDialog d={dlg} set={setDlg} {...common} />;
    case 'newtask': return <NewTask key={kindKey} vid={dlg.vid} pick={dlg.pick} rem={dlg.rem} calc={calc} store={store} me={me} nav={nav} narrow={narrow} close={close} />;
    case 'card': return <CardDialog key={kindKey} d={dlg} set={setDlg} {...common} />;
    case 'reminder': return <ReminderDialog key={kindKey} d={dlg} set={setDlg} {...common} />;
    case 'odo': return <OdoDialog d={dlg} set={setDlg} {...common} />;
    case 'vehicle': return <VehicleDialog d={dlg} set={setDlg} {...common} />;
    case 'part': return <PartDialog d={dlg} set={setDlg} {...common} />;
    case 'sell': return <SellDialog d={dlg} set={setDlg} {...common} />;
    case 'shop': return <ShopDialog d={dlg} set={setDlg} {...common} />;
    case 'inbox': return <InboxDialog d={dlg} set={setDlg} {...common} />;
  }
}
