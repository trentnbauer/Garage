import { NotMine } from './Dialog.tsx';
import { Assignee } from './Assignee.tsx';
import { Lookup } from './Lookup.tsx';
import { LinkText } from './LinkText.tsx';
import { mentions, tasks } from '../lib/mentions';
import { receiptItems, type ReceiptItem } from '../lib/receipt';
import { createContext, Fragment, type FormEvent, lazy, type ReactNode, Suspense, useContext, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { Nav } from '../App.tsx';
import {
  type PaperKind, type SaveSnap, snapSave, undoSave, cardForm, linkedSteps, tickStep, remFormFromTask, addVehicle, relinkParts, type CardForm, setLink, linksOf, linkReminder, schedParts, takeFromShelf, newRemForm, remEditForm, rollReminder, deleteCard, ev, logCost, logForm, schedCard, skipCard, snoozeCard, newVehForm, partsTotal, partsToSettle, withFates, addToTask, deletedBy, looksLike, type Fate, type RecForm, type RemForm, saveCard, saveRecord, saveReminder, setOdometer, setPartStatus, setLastDone, remForm, TPL0, track, type VehForm, type LastSvcs, seedServices, linkBack, SVC_TPL, fileInbox, startJob, jobFromTask,
} from '../lib/actions.ts';
import { type Manual, type Tool, COSTNAME, costKind, type CostKind, people, person, type Activity, addMonths, AREAS, areaOf, type Calc, type CheckItem, fmtEvery, fmtMonths, type Garage, type Lane, laneOf, type Task, type DType, type Fault, parseTest, type Col, COLNAME, COLS, days, dist as fmtDist, type Reminder, type RemPart, remHistory, fmtQty, toQty, UNITS, unitsOn, DRIVE, type Drive, drivingName, fdate, sdate, fillCheck, isCost, fluidRows, FUELS, lastGrade, nextDue, type Part, PRIO, PSTAT, partSale, type Rec, type RecType, recRems, RTYPES, syncRego, TCOL, tint, today, uid, unusedTotal, type User, type Vehicle, manualName, emptyBoard, OPEN, LINKS, type LinkKind, tnum, type FileRef, type InboxItem, inHand, odoCheck, suggestType } from '../lib/model.ts';
import { PartPrice, PartStatus } from './PartStatus.tsx';
import type { Store } from '../lib/store.ts';
import { dataUrl, isAudio, isVideo, shrink, upload } from '../lib/files.ts';
import { AskAI } from './AskAI.tsx';
import { ShareJob } from './ShareJob.tsx';
import { JobSummaryTab } from './Summary.tsx';
const Whiteboard = lazy(() => import('./Whiteboard.tsx')); // Excalidraw is big: load it when a whiteboard opens
import { AI0, type AiAction, aiData, isSmall } from '../lib/ai.ts';
import { fileToWorkshop, guessAs, lowStock, parseReceiptTidy, type ReceiptAs, type ReceiptLine, receiptTidyPrompt, wantTool } from '../lib/workshop.ts';
import { askParts, findPages, manualRefs, pagesOf, type PartIdea } from '../lib/manual.ts';
import { NewTask } from './NewTask.tsx';
import { FieldNote, FuelDialog, noteLine } from './FuelDialog.tsx';
import { OdometerCamera } from './OdometerCamera.tsx';
import { DupNotes, PhotoGrid, VideoThumb } from './PhotoGrid.tsx';
import { placePhoto, sideLabel } from '../lib/photos.ts';
import { DateField, DrivingChips, Stepped } from './Stepped.tsx';
import { LANES, laneName } from '../screens/Lanes.tsx';
import { Seg, Toggle } from '../screens/Settings.tsx';
import { Icon, type IconName } from './icons.tsx';
import { tl, tlog, locale, tx } from '../lib/i18n.ts';
import { type VinInfo, vinOk } from '../lib/vin.ts';

export type OdoForm = { cur: number; add: string; reading: string; fix: boolean };
export type Dlg =
  | { kind: 'record'; vid: string; form: RecForm; pick?: boolean }
  | { kind: 'card'; vid: string; form: CardForm; receipt?: FileRef } // receipt: an attached file to read for parts as the task opens
  | { kind: 'newtask'; vid: string; pick?: boolean; rem?: string; title?: string } // pick: ask which car first. rem: a due reminder being marked done. title: text to start from
  | { kind: 'ask'; vid: string; pick?: boolean } // Ask AI about a car, with no task. pick: offer the other cars
  | { kind: 'reminder'; vid: string; form: RemForm }
  | { kind: 'odo'; vid: string; form: OdoForm; pick?: boolean }
  | { kind: 'vehicle'; form: VehForm; then?: 'book' | 'file' } // then: the import to open once it's added
  | { kind: 'services'; vid: string; last?: LastSvcs }
  | { kind: 'entry'; vid: string; id: string; edit?: boolean }
  | { kind: 'part'; vid: string; form: PartForm }
  | { kind: 'sell'; vid: string; form: { date: string; price: string; to: string } }
  | { kind: 'shop'; cardId?: string }
  | { kind: 'inbox' };
export type PartForm = { id?: string; kind: 'part' | CostKind; name: string; partNo: string; vendor: string; qty: string; unit: string; cost: string; status: (typeof PSTAT)[number]; cardId: string; url: string; soldPrice: string; soldDate: string; single?: boolean };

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
export const fuelRecord = (calc: Calc, vid: string): RecForm => blankRecord(calc, vid, { type: 'Fuel', title: lastGrade(calc.g, vid), fuelMode: true, partial: false, driving: 'combined', odo: '' });
/** For Add fill-up from Home: the person's main car, else the daily driver (unless they said they have no main car), else the car fuelled most recently. Sold cars are left out. */
export const fuelCar = (calc: Calc, me?: User) => {
  const live = calc.g.vehicles.filter(v => !v.sold), last = calc.g.records.filter(r => r.type === 'Fuel' && live.some(v => v.id === r.vid)).sort((a, b) => b.date.localeCompare(a.date))[0];
  return (live.find(v => v.id === me?.mainCar) || (me?.mainCar === '' ? undefined : live.find(v => v.usage === 'daily')) || live.find(v => v.id === last?.vid) || live[0])?.id;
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

// Set when what the open dialog shows was deleted by someone else: the banner Shell puts on top, with the dialog read-only under it.
const Gone = createContext<ReactNode>(null);
/** Dialog frame: Esc closes; clicking outside saves if something changed and the form is complete, else closes. */
// bare: no padding, `head` replaces the title row and the CTA goes last, so the dialog can lay out full-bleed panes.
function Shell({ title, byLine, width = 520, narrow, onClose, onSave, dirty, valid, cta, footer, children, head, bare, after, ctaOff, full, noCta, onScroll }: {
  onScroll?: React.UIEventHandler; title: string; byLine?: string; width?: number; narrow: boolean; onClose: () => void; onSave: () => void; dirty: boolean; valid: boolean; cta: string; footer?: ReactNode; children: ReactNode; head?: ReactNode; bare?: boolean;
  after?: ReactNode; ctaOff?: boolean; full?: boolean; noCta?: boolean; // after: buttons after the save button. ctaOff: save is the secondary button.
}) {
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [onClose]);
  // Opened from a link, focus is still on the page behind: move it into the dialog so Tab starts here.
  const box = useRef<HTMLFormElement>(null);
  useEffect(() => { if (box.current && !box.current.contains(document.activeElement)) box.current.focus({ preventScroll: true }); }, []);
  const gone = useContext(Gone);
  const submit = (e: FormEvent) => { e.preventDefault(); if (!gone) onSave(); };
  return (
    <div onClick={() => { if (!dirty) onClose(); }} style={{ position: 'fixed', inset: 0, zIndex: 50, background: 'rgba(0,0,0,.6)', display: 'flex', alignItems: narrow ? 'flex-end' : 'center', justifyContent: 'center', padding: narrow ? 0 : 16 }}>
      <form ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} onClick={e => e.stopPropagation()} onSubmit={submit} onScrollCapture={onScroll}
        style={{ outline: 'none', width: `min(${width}px,100%)`, maxHeight: full ? 'none' : narrow ? '94vh' : '90vh', height: full ? '100%' : undefined, overflow: 'auto', background: 'var(--card)', border: full ? 0 : '1px solid var(--line2)', borderRadius: full ? 0 : narrow ? '22px 22px 0 0' : 22, padding: bare ? 0 : narrow ? '18px 16px calc(18px + env(safe-area-inset-bottom))' : 22, display: 'flex', flexDirection: 'column', gap: bare ? 0 : 16, boxShadow: 'var(--shadow)' }}>
        {head || <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}><span style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 24 }}>{title}</span>{byLine && <span style={{ fontSize: 12, color: 'var(--mut)' }}>{byLine}</span>}</div>
          <button type="button" className="plain icon-btn" onClick={onClose} title={tl('Close')} aria-label={tl('Close')}><Icon n="x" /></button>
        </div>}
        {gone}
        {gone ? <div {...{ inert: '' }} style={{ display: 'flex', flexDirection: 'column', gap: 'inherit', opacity: 0.45 }}>{children}</div> : children}
        {!gone && <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', position: 'sticky', bottom: bare ? 0 : narrow ? -18 : -22, margin: bare ? 0 : narrow ? '0 -16px -18px' : '0 -22px -22px', padding: narrow ? '14px 16px calc(14px + env(safe-area-inset-bottom))' : '14px 22px', background: 'var(--card)', borderTop: '1px solid var(--line)', zIndex: 3, ...(full ? { marginTop: 'auto' } : {}) }}>
          {!bare && <button type="submit" className="btn-p" style={{ height: 40, padding: '0 20px' }}>{cta}</button>}
          {footer}
          {bare && !noCta && <button type="submit" className={ctaOff ? 'btn' : 'btn-p'} style={{ height: 44, padding: '0 22px', fontSize: 14, boxSizing: ctaOff ? 'border-box' : undefined }}>{cta}</button>}
          {after}
        </div>}
      </form>
    </div>
  );
}
const Cancel = ({ onClick }: { onClick: () => void }) => <button type="button" className="btn" onClick={onClick} style={{ height: 40, padding: '0 18px', fontSize: 14 }}>{tl('Cancel')}</button>;
/** Reveals a dialog's rarely used fields; sub says what's behind it. */
const MoreLink = ({ onClick, children, sub }: { onClick: () => void; children: ReactNode; sub?: string }) => <button type="button" className="plain" onClick={onClick} style={{ alignSelf: 'flex-start', textAlign: 'left', fontSize: 14, lineHeight: 1.45, color: 'var(--acc)' }}>+ {children}{sub && <span style={{ fontSize: 12, color: 'var(--mut)' }}> · {sub}</span>}</button>;
/** ⋯ in a dialog footer, holding its rarely used actions. Items: [label, action, destructive]. */
/** left: the button sits at the left of its row, so the menu opens rightwards and isn't cut off. */
/** small: a 32px button in a list row, whose menu opens downwards. */
// An item with a sub-list (label, action, dot colour, current) shows that list in place of the menu.
type Sub = [string, () => void, string?, boolean?][];
function Dots({ items, left, small }: { items: [string, () => void, boolean?, Sub?][]; left?: boolean; small?: boolean }) {
  const [open, setOpen0] = useState(false), [sub, setSub] = useState<[string, Sub] | null>(null), setOpen = (v: boolean) => { setOpen0(v); setSub(null); };
  // Escape closes just the menu, not the dialog around it.
  return <span onKeyDown={e => { if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(false); } }} style={{ position: 'relative', marginLeft: small ? undefined : 'auto', flex: 'none' }}>
    <button type="button" className={small ? 'plain to-fg' : 'btn'} aria-label={tl('More actions')} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)} style={{ height: small ? 32 : 40, width: small ? 32 : 40, padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18, lineHeight: 1, borderRadius: small ? 8 : undefined, color: small ? 'var(--mut)' : undefined, background: small && open ? 'var(--card2)' : undefined }}>⋯</button>
    {open && small && <div className="scrim" onClick={() => setOpen(false)} />}
    {open && <div role="menu" style={{ position: 'absolute', [left ? 'left' : 'right']: 0, ...(small ? { top: 36 } : { bottom: 48 }), zIndex: small ? 41 : 5, minWidth: 180, padding: '6px 0', borderRadius: 12, background: 'var(--card2)', border: '1px solid var(--line2)', boxShadow: '0 12px 30px rgba(0,0,0,.5)' }}>
      {sub ? <>
        <button type="button" role="menuitem" className="plain hov" onClick={() => setSub(null)} style={{ display: 'flex', alignItems: 'center', gap: 6, width: '100%', padding: '10px 14px', fontSize: 13, color: 'var(--mut)' }}><Icon n="chevron" s={12} style={{ transform: 'rotate(90deg)' }} />{sub[0]}</button>
        {sub[1].map(([l, fn, c, cur]) => <button key={l} type="button" role="menuitemradio" aria-checked={!!cur} className="plain hov" onClick={() => { setOpen(false); if (!cur) fn(); }} style={{ display: 'flex', alignItems: 'center', gap: 8, width: '100%', padding: '10px 14px', fontSize: 14, color: 'var(--fg)', fontWeight: cur ? 600 : 400 }}><span aria-hidden style={{ width: 7, height: 7, borderRadius: '50%', background: c || 'var(--mut)' }} />{l}{cur && <Icon n="check" s={13} style={{ marginLeft: 'auto' }} />}</button>)}
      </> : items.map(([l, fn, del, more]) => <button key={l} type="button" role="menuitem" aria-haspopup={more ? 'menu' : undefined} className="plain hov" onClick={() => { if (more) return setSub([l, more]); setOpen(false); fn(); }} style={{ display: 'flex', alignItems: 'center', width: '100%', textAlign: 'left', padding: '10px 14px', fontSize: 14, color: del ? 'var(--down)' : 'var(--fg)' }}>{l}{more && <Icon n="chevron" s={12} style={{ marginLeft: 'auto', transform: 'rotate(-90deg)' }} />}</button>)}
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
  const L: Record<string, [string, string]> = { 'part status': [tl('part status'), tl('{n} part statuses')], move: [tl('move'), tl('{n} moves')], assignee: [tl('assignee'), tl('{n} assignees')], estimate: [tl('estimate'), tl('{n} estimates')], type: [tl('type'), tl('{n} types')], photo: [tl('photo'), tl('{n} photos')], edit: [tl('edit'), tl('{n} edits')] };
  return Object.entries(n).map(([k, c]) => (c > 1 ? L[k][1].replace('{n}', String(c)) : L[k][0])).join(', ');
}

// ---------- Log service / Add fill-up / mark done ----------

function RecordDialog({ d, set, calc, store, me, nav, narrow, close, dirty }: P<Extract<Dlg, { kind: 'record' }>>) {
  const g = calc.g, u = calc.u, f = d.form, vid = d.vid, vol = u === 'km' ? 'L' : 'gal', cur = calc.cur, pu = g.settings.fuelCents ? '¢' : cur;
  // Opened by marking a task done: the task and its reminder are known, so start with just date, odometer and cost.
  const [fromTask] = useState(!!f.linkTask && !f.fuelMode && !f.isCheck), [more, setMore] = useState(!fromTask), quick = !more;
  const v = g.vehicles.find(x => x.id === vid)!, odo = calc.stats(v).odo;
  const fail = !!f.isCheck && f.result === 'fail';
  const up = (p: Partial<RecForm>) => set({ ...d, form: { ...f, ...p } });
  const autoCost = !f.fuelMode && !f.costTouched ? logCost(g, withFates(g, vid, f)) : 0, lb = +(f.labour || 0);
  const costShown = autoCost > 0 ? String(autoCost) : withFates(g, vid, f).cost;
  const rem = f.fromReminder ? g.reminders.find(r => r.id === f.fromReminder) : undefined;
  let banner = '';
  if (rem) {
    if (rem.auto === 'rego') banner = v.regoExpiry ? tl('Renews rego. New expiry {fdate} — the reminder moves with it.', { fdate: fdate(addMonths(v.regoExpiry, +(v.regoTerm || 12))) }) : '';
    else {
      const bits = [rem.repeatDays && f.date ? fdate(nextDue(f.date, +rem.repeatDays)) : '', rem.repeatDist && f.odo ? `${(+f.odo + +rem.repeatDist).toLocaleString(locale())} ${u}` : ''].filter(Boolean);
      banner = (bits.length ? tl('Completes “{title}”. Next due {join}{x}.', { title: rem.title, join: bits.join(' or '), x: rem.repeatFrom === 'fixed' ? tl(' (fixed schedule)') : '' }) : tl('Completes “{title}”. It\'s a one-off, so it moves to Completed.', { title: rem.title })) + (rem.notes ? ' Note: ' + rem.notes : '');
    }
  }
  const tpl = f.tpl || TPL0;
  const showLinks = !f.fuelMode && !f.isCheck && !f.fromCard;
  const c = +f.cost || 0, gal = +(f.gallons || 0), ppu = +(f.ppu || 0) / (g.settings.fuelCents ? 100 : 1), byPpu = f.fuelBy === 'ppu';
  const calcTxt = byPpu ? (ppu && c ? `= ${(c / ppu).toFixed(2)} ${vol} added` : tl('Enter cost and price to work out the amount')) : gal && c ? `= ${calc.ppu(c / gal)} per ${vol}` : tl('Enter cost and {vol} to see {pu}/{vol}', { vol, pu });

  // Fill-ups: this fill's economy against the car's usual, instead of asking up front about partial or missed fills.
  const eu = u === 'km' ? 'L/100km' : 'mpg', econTxt = (e: number) => (u === 'km' ? 100 / e : e).toFixed(1);
  const litres = byPpu ? (ppu ? c / ppu : 0) : gal;
  const chk = f.fuelMode ? fillCheck(g, vid, +f.odo || 0, litres, u) : null;
  // Not a full tank unless ticked; a likely missed fill-up is still flagged.
  const fillAs = f.fillAs || (chk?.verdict === 'missed' ? 'missed' : 'partial');
  const tankCap = fluidRows(v.specs)[0].capacity || '';
  const lastFill = g.records.filter(r => r.vid === vid && r.type === 'Fuel').sort((a, b) => b.date.localeCompare(a.date))[0];
  const ago = (d: string) => { const n = days(d, calc.TODAY); return n <= 0 ? 'today' : n === 1 ? 'yesterday' : tl('{n} days ago', { n }); };
  const live = g.vehicles.filter(x => !x.sold), pickCar = (id: string) => set({ ...d, vid: id, form: { ...f, title: lastGrade(g, id), fillAs: undefined } });

  // Scan: a photo of the pump or receipt fills cost, amount and grade. Read in the browser; AI tries when that can't find them.
  const [scan, setScan] = useState<{ busy?: boolean; ok?: boolean; msg: string } | null>(null);
  const scanPhoto = async (file: File) => {
    setScan({ busy: true, msg: tl('Reading the photo…') });
    const { ocrImage } = await import('../lib/receipt.ts'), { parseFuel, askFuel, toForm } = await import('../lib/fuelscan.ts');
    const text = await ocrImage(file).catch(() => '');
    let s = parseFuel(text), aiErr = '';
    if (!(s.total && s.volume) && g.ai?.enabled) {
      setScan({ busy: true, msg: tl('Couldn’t read it all. Asking AI…') });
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
      ? { ok: true, msg: tl('Filled from the photo{x}: {join}. Check them before saving.{x2}', { x: s.ai ? tl(' by AI') : '', join: got.join(' · '), x2: s.other ? tl(' The receipt is in {x} but this garage counts in {x2}, so enter the volume yourself: Garage doesn’t convert.', { x: s.other === 'L' ? 'litres' : 'gallons', x2: vol === 'L' ? 'litres' : 'gallons' }) : '' }) }
      : { msg: aiErr ? tl('Couldn’t read the amounts, and AI couldn’t either: {aiErr}', { aiErr }) : tl('Couldn’t read the amounts from that photo.{x} Try a sharper, straight-on photo, or enter them.', { x: g.ai?.enabled ? '' : tl(' With AI help on, AI can try.') }) });
  };
  const save = () => {
    if (unanswered) { nav.say(tl('Say what happened to each part first.')); return; }
    if (f.checks?.length) {
      const left = f.checks.filter(x => !(x.state || x.done)).length;
      if (left && !(d as { confirmed?: boolean }).confirmed) {
        nav.ask({ title: tl('Save with unticked checks?'), body: tl('{left} of {length} checklist items aren\'t ticked. They\'ll be saved as not done.', { left, length: f.checks.length }), label: tl('Save anyway'), fn: () => finish() });
        return;
      }
    }
    finish();
  };
  const settle = partsToSettle(g, vid, f), fates = f.fates || {}, unanswered = settle.filter(p => !fates[p.id]).length;
  const setFate = (ps: Part[], x: Fate) => up({ fates: { ...fates, ...Object.fromEntries(ps.map(p => [p.id, x])) } });
  const finish = () => {
    const r = saveRecord(g, vid, f.fuelMode ? { ...f, ppu: String(ppu), partial: fillAs === 'partial', missed: fillAs === 'missed' } : f, me.id, calc.TODAY);
    if ('odoErr' in r) { up({ odoErr: r.odoErr } as Partial<RecForm>); return; }
    store.update(() => r.g); close();
  };
  const odoErr = (f as { odoErr?: string }).odoErr;
  const oc = odoErr ? { kind: 'red' as const, text: odoErr } : odoCheck(g, vid, f.odo, f.date, { u, perDay: calc.kmPerDay(vid), strict: f.type === 'Fuel', emptyOk: f.type !== 'Fuel' });

  const fx = withFates(g, vid, f), ids = fx.usedParts || [], nps = f.newParts || [], usedN = ids.length + nps.length, usedTotal = logCost(g, { ...fx, labour: '' });
  const hidden = (f.usedParts || []).filter(id => !ids.includes(id));
  const showUsed = !f.fuelMode;

  const title = f.fuelMode ? tl('Add fill-up') : f.isCheck ? f.passTitle || 'Check' : quick ? f.title || tl('Mark done') : tl('Log service');
  const cta = f.fuelMode ? tl('Save fill-up') : f.isCheck ? (fail ? tl('Log check') : tl('Log pass')) : fromTask ? tl('Mark done') : tl('Save entry');
  const valid = f.fuelMode ? !!(+f.cost || gal || ppu) : !!f.title.trim() && !unanswered;

  return (
    <Shell title={title} byLine={f.fuelMode && !d.pick ? [v.nickname || v.model, v.plate].filter(Boolean).join(' · ') : quick ? tl('Mark done') : undefined} narrow={narrow} onClose={close} onSave={save} dirty={dirty} valid={valid} cta={cta}
      footer={<><Cancel onClick={close} />{f.type === 'Fuel' && <span className="mono" style={{ marginLeft: 'auto', textAlign: 'right', fontSize: 13, fontWeight: 600, color: (byPpu ? ppu && c : gal && c) ? 'var(--warn)' : 'var(--mut)' }}>{calcTxt}</span>}</>}>
      {f.isCheck && !f.checks?.length && <>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
          {(['pass', 'fail'] as const).map(k => { const on = f.result === k, col = k === 'pass' ? 'var(--up)' : 'var(--down)'; return (
            <button key={k} type="button" className="plain" onClick={() => up({ result: k, title: f.passTitle || f.title })}
              style={{ height: 56, borderRadius: 14, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, fontSize: 16, fontWeight: 700, border: `2px solid ${on ? col : 'var(--line2)'}`, background: on ? (k === 'pass' ? 'rgba(63,207,142,.14)' : 'rgba(242,104,95,.14)') : 'transparent', color: on ? col : 'var(--mut)' }}>
              <Icon n={k === 'pass' ? 'check' : 'x'} s={18} w={2.4} />{k === 'pass' ? tl('Pass') : tl('Fail')}</button>); })}
        </div>
        <span style={{ fontSize: 12, color: 'var(--mut)' }}>{fail ? tl('Logs the check and schedules the next one, and adds a high-priority fix to the Backlog.') : tl('Logs the check in service history and schedules the next one.')}</span>
      </>}
      {d.pick && <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <span className="label">{tl('Which car?')}</span>
        {live.length > 4
          ? <select className="field" aria-label={tl('Which car?')} style={sel} value={vid} onChange={e => pickCar(e.target.value)}>{live.map(x => <option key={x.id} value={x.id}>{(x.nickname || x.model) + (x.plate ? ' · ' + x.plate : '')}</option>)}</select>
          : <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,minmax(0,1fr))', gap: 8 }}>
            {live.map(x => { const on = x.id === vid; return (
              <button key={x.id} type="button" className="plain" aria-pressed={on} onClick={() => pickCar(x.id)} style={{ padding: '10px 12px', borderRadius: 12, border: `2px solid ${on ? 'var(--warn)' : 'var(--line2)'}`, background: on ? '#e8b04b1a' : 'transparent', display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
                <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}><span style={{ fontSize: 14, fontWeight: 600, color: on ? 'var(--warn)' : undefined, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{x.nickname || x.model}</span>{x.plate && <span className="mono" style={{ fontSize: 10, fontWeight: 700, padding: '2px 6px', borderRadius: 5, background: 'var(--fg)', color: 'var(--bg)', flex: 'none' }}>{x.plate}</span>}</span>
                <span className="mono" style={{ fontSize: 11, color: 'var(--mut)' }}>{calc.dist(calc.stats(x).odo)}</span>
              </button>); })}
          </div>}
        <span style={{ fontSize: 12, color: 'var(--mut)' }}>{(v.usage === 'daily' ? tl('Your daily · ') : '') + (lastFill ? 'last filled ' + ago(lastFill.date) : 'no fill-ups yet').replace(/^./, m => (v.usage === 'daily' ? m : m.toUpperCase()))}</span>
      </div>}
      {settle.length > 0 && <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <Head label={tl('What happened to these parts?')} count={unanswered ? tl('{n} to answer', { n: unanswered }) : ''} />
        {settle.map(p => <div key={p.id} role="group" aria-label={p.name || tl('Untitled part')} style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', padding: '10px 12px', borderRadius: 14, background: 'var(--card2)' }}>
          <span style={{ flex: '1 1 160px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}><span style={{ fontSize: 14 }}>{p.name || tl('Untitled part')}</span><span className="mono mut" style={{ fontSize: 11 }}>{[fmtQty(p), +p.cost ? calc.money(+p.cost * (p.qty || 1), true) : '', tl(p.status)].filter(Boolean).join(' · ')}</span></span>
          {([['Installed', tl('Installed')], ['Not used', tl('Not used')], ...(p.status === 'Needed' ? [['Never bought', tl('Never bought')]] : [])] as [Fate, string][]).map(([k, l]) => { const on = fates[p.id] === k; return <button key={k} type="button" className="plain" aria-pressed={on} onClick={() => setFate([p], k)} style={{ height: 36, padding: '0 12px', borderRadius: 999, fontSize: 13, display: 'flex', alignItems: 'center', border: `1px solid ${on ? 'var(--acc)' : 'var(--line2)'}`, background: on ? 'var(--accs)' : 'transparent', color: on ? 'var(--fg)' : 'var(--mut)' }}>{l}</button>; })}
        </div>)}
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <button type="button" className="btn" onClick={() => setFate(settle, 'Installed')}>{tl('All installed')}</button>
          <span style={{ flex: '1 1 220px', fontSize: 12, color: 'var(--mut)' }}>{tl('Not used stays on the job’s cost and out of this entry. Never bought comes off the job.')}</span>
        </div>
      </div>}
      {banner && <div role="status" style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '12px 14px', borderRadius: 12, background: 'rgba(63,207,142,.1)', color: 'var(--up)', fontSize: 13, lineHeight: 1.45 }}><Icon n="check" s={16} style={{ flex: 'none', marginTop: 1 }} /><span>{banner}</span></div>}

      {f.fuelMode && <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <label className="btn" style={{ alignSelf: 'flex-start', height: 38, padding: '0 14px', fontSize: 14, display: 'flex', alignItems: 'center', gap: 8, cursor: scan?.busy ? 'progress' : 'pointer' }}>
          <Icon n="camera" s={16} />{scan?.busy ? tl('Reading…') : tl('Scan pump or receipt')}
          <input type="file" accept="image/*" capture="environment" disabled={scan?.busy} onChange={e => { const fl = e.target.files?.[0]; e.target.value = ''; if (fl) void scanPhoto(fl); }} style={{ display: 'none' }} />
        </label>
        {scan && <span role="status" style={{ fontSize: 12, lineHeight: 1.45, color: scan.busy ? 'var(--mut)' : scan.ok ? 'var(--up)' : 'var(--down)' }}>{scan.msg}</span>}
      </div>}
      <Grid end>
        {!f.fuelMode && !quick && <L label={tl('Type')}><select className="field" style={sel} value={f.type} onChange={e => up({ type: e.target.value as RecForm['type'] })}><option value="Service">{tl('Service')}</option><option value="Repair">{tl('Repair')}</option><option value="Inspection">{tl('Inspection')}</option><option value="Upgrade">{tl('Update / Modification')}</option><option value="Registration">{tl('Registration')}</option><option value="Insurance">{tl('Insurance')}</option><option value="Other">{tl('Other')}</option></select></L>}
        <L label={tl('Date')}><input className="field" type="date" value={f.date} onChange={e => up({ date: e.target.value })} /></L>
        {!f.fuelMode && !quick && <L label={tl('Description')} full><input className="field" required placeholder={tl('Oil and filter change')} value={f.title} onChange={e => up({ title: e.target.value })} /></L>}
        {tpl.odo !== false && <L label={tl('Odometer ({u})', { u })}>
          <input className="field" aria-label={tl('Odometer ({u})', { u })} type="number" placeholder={f.fuelMode ? tl('Last: {dist}', { dist: calc.dist(odo) }) : ''} value={f.odo} aria-describedby="rec-odo" style={{ ...mono, borderColor: noteLine(oc.kind) }} onChange={e => up({ odo: e.target.value, odoErr: '' } as Partial<RecForm>)} />
          <OdometerCamera ai={store.ai} aiEnabled={!!g.ai?.enabled} onReading={reading => up({ odo: reading, odoErr: '' } as Partial<RecForm>)} />
        </L>}
        {tpl.odo !== false && <FieldNote id="rec-odo" c={oc} />}
        {tpl.cost !== false && <L label={tl('Cost')}>
          <input className="field" aria-label={tl('Cost')} type="number" step="0.01" style={mono} value={costShown} onChange={e => up({ cost: e.target.value, costTouched: e.target.value !== '' })} />
          {autoCost > 0 && <span style={{ fontSize: 12, color: 'var(--mut)', textTransform: 'none', letterSpacing: 0, fontFamily: 'Geist, sans-serif' }}>{tl('Parts {money} + labour {money2}. Type over it to set your own.', { money: calc.money(autoCost - lb, true), money2: calc.money(lb, true) })}</span>}
        </L>}
        {!f.fuelMode && f.type !== 'Fuel' && <div style={{ gridColumn: '1/-1' }}><NotMine on={f.notMine} set={v => up({ notMine: v })} /></div>}
        {f.type === 'Fuel' && <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
            <span className="label">{byPpu ? tl('Price per {vol} ({pu})', { vol, pu }) : tl('Fuel added ({vol})', { vol })}</span>
            <div role="tablist" style={{ display: 'flex', gap: 2, padding: 2, background: 'var(--card2)', borderRadius: 8 }}>
              {([['vol', vol + ' added'], ['ppu', pu + '/' + vol]] as const).map(([k, l]) => { const on = (f.fuelBy || 'vol') === k; return <button key={k} type="button" role="tab" aria-selected={on} className="plain mono" onClick={() => up({ fuelBy: k })} style={{ padding: '2px 8px', borderRadius: 6, fontSize: 11, background: on ? 'var(--acc)' : 'transparent', color: on ? 'var(--accfg)' : 'var(--mut)' }}>{l}</button>; })}
            </div>
          </div>
          {byPpu ? <input className="field" aria-label={tl('Price per {vol}', { vol })} type="number" step={g.settings.fuelCents ? '0.1' : '0.001'} style={mono} value={f.ppu || ''} onChange={e => up({ ppu: e.target.value })} />
            : <input className="field" aria-label={tl('Fuel added ({vol})', { vol })} type="number" step="0.01" style={mono} value={f.gallons || ''} onChange={e => up({ gallons: e.target.value })} />}
        </div>}
        {f.fuelMode && <>
          <L label={tl('Fuel grade')}><select className="field" style={sel} value={f.title} onChange={e => up({ title: e.target.value })}>{[...new Set([f.title, lastGrade(g, vid), ...FUELS])].filter(Boolean).map(x => <option key={x} value={x}>{tl(x)}</option>)}</select></L>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span className="label">{tl('This fill')}</span>
            <div className="mono" style={{ height: 40, borderRadius: 10, border: '1px dashed var(--line2)', padding: '0 12px', display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, whiteSpace: 'nowrap', overflow: 'hidden' }}>
              {chk?.econ && fillAs === 'full' ? <><span style={{ fontWeight: 600 }}>{econTxt(chk.econ)} {eu}</span><span className="mut">· {calc.dist(chk.dist)}</span></> : <span className="mut">{chk?.dist ? calc.dist(chk.dist) : '—'}</span>}
            </div>
          </div>
          <label style={{ gridColumn: '1/-1', display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, cursor: 'pointer' }}>
            <input type="checkbox" checked={fillAs === 'full'} onChange={e => up({ fillAs: e.target.checked ? 'full' : 'partial' })} style={{ width: 18, height: 18, accentColor: 'var(--acc)', margin: 0 }} />
            <span>{tl('Full tank')}</span><span style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('Filled to the top. Economy is worked out between full tanks.')}</span>
          </label>
          {chk?.verdict === 'normal' && fillAs === 'full' && <div role="status" style={{ gridColumn: '1/-1', display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 12, background: 'rgba(63,207,142,.1)', color: 'var(--up)', fontSize: 13, lineHeight: 1.45 }}>
            <Icon n="check" s={16} w={2.2} style={{ flex: 'none' }} /><span style={{ flex: 1 }}>{tl('In line with this car’s usual {econTxt} {eu}.', { econTxt: econTxt(chk.median!), eu })}</span>
          </div>}
          {chk && (chk.verdict === 'missed' || (chk.verdict === 'partial' && fillAs === 'full')) && (() => {
            const first = chk.verdict === 'missed' ? 'missed' : 'partial', opts = [first, first === 'missed' ? 'partial' : 'missed', 'full'] as const;
            const lbl = { partial: tl('Partial fill'), missed: tl('Missed a fill-up'), full: tl('It was a full tank') };
            const share = chk.share || 0, part = Math.abs(share - 0.5) < 0.1 ? tl('about half') : `about ${Math.round(share * 100)}% of`;
            const text = chk.verdict === 'missed' ? tl('{dist} since the last fill-up is more than one {x} tank usually gets. Was one not logged?', { dist: calc.dist(chk.gap), x: tankCap || Math.round(chk.tank!) + ' ' + vol })
              : tl('Only {x} {vol} for {dist} is {part} this car’s usual use. Probably not filled to the top.', { x: +chk.used.toFixed(1), vol, dist: calc.dist(chk.dist), part });
            return <div style={{ gridColumn: '1/-1', display: 'flex', flexDirection: 'column', gap: 10, padding: '12px 14px', borderRadius: 12, background: 'rgba(232,176,75,.12)' }}>
              <div role="status" style={{ display: 'flex', gap: 10, alignItems: 'flex-start', color: 'var(--warn)', fontSize: 13, lineHeight: 1.45 }}><Icon n="alert" s={16} w={2.2} style={{ flex: 'none', marginTop: 1 }} /><span>{text}</span></div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', paddingLeft: 26 }}>
                {opts.map(k => { const on = fillAs === k; return <button key={k} type="button" className="plain" aria-pressed={on} onClick={() => up({ fillAs: k })} style={{ height: 30, padding: '0 12px', borderRadius: 999, fontSize: 12, display: 'flex', alignItems: 'center', border: `1px solid ${on ? 'var(--warn)' : 'var(--line2)'}`, background: on ? '#e8b04b1a' : 'transparent', color: on ? 'var(--warn)' : 'var(--mut)' }}>{lbl[k]}</button>; })}
              </div>
            </div>;
          })()}
        </>}
        {showLinks && !quick && <>
          <L label={tl('Done by')}><select className="field" style={sel} value={f.by || f.where || 'diy'} onChange={e => { const v = e.target.value; up(v === 'diy' || v === 'shop' ? { where: v, by: undefined } : { where: 'shop', by: v }); }}><option value="diy">{tl('Me / DIY')}</option><option value="shop">{tl('A workshop')}</option>{people(calc.g).filter(x => x.mech || x.id === f.by).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></L>
        </>}
        {tpl.notes !== false && !quick && <L label={tl('Notes')} full><input className="field" placeholder={f.fuelMode ? tl('Station, or anything unusual') : tl('Anything worth remembering')} value={f.notes} onChange={e => up({ notes: e.target.value })} /></L>}
      </Grid>
      {f.fuelMode && !d.pick && <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--mut)', marginTop: -4 }}><Icon n="fuel" s={13} style={{ flex: 'none' }} />
        {tankCap ? <>{tl('Checks use the {tankCap} tank from Specs ·', { tankCap })} <button type="button" className="plain to-fg" onClick={() => { close(); nav.go({ view: 'car', activeId: vid, sec: 'specs' }); }} style={{ color: 'var(--acc)' }}>{tl('Edit')}</button></>
          : tl('Add the tank size in Specs to catch missed fill-ups')}
      </span>}

      {!!f.checks?.length && (() => {
        const cs = f.checks!, pN = cs.filter(x => x.state === 'pass').length, fN = cs.filter(x => x.state === 'fail').length;
        const setSt = (i: number, val: 'pass' | 'fail') => {
          const checks = cs.map((y, j) => (j === i ? { ...y, state: y.state === val ? undefined : val } : y)), failed = checks.filter(y => y.state === 'fail'), pt = f.passTitle || f.title;
          up({ checks, result: failed.length ? 'fail' : 'pass', title: pt });
        };
        return <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <Head label={tl('Checklist')} count={f.isCheck ? [pN ? pN + ' pass' : '', fN ? fN + ' fail' : '', cs.length - pN - fN ? tl('{x} to check', { x: cs.length - pN - fN }) : ''].filter(Boolean).join(' · ') : `${cs.filter(x => x.done).length} of ${cs.length} done`} />
          {cs.map((x, i) => f.isCheck ? (
            <div key={i} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, padding: '6px 6px 6px 12px', borderRadius: 12, background: 'var(--card2)', border: `1px solid ${x.state === 'fail' ? 'rgba(242,104,95,.45)' : x.state === 'pass' ? 'rgba(63,207,142,.35)' : 'transparent'}` }}>
              <span style={{ flex: 1, minWidth: 0, fontSize: 14 }}>{x.text}</span>
              {(['pass', 'fail'] as const).map(k => { const on = x.state === k, col = k === 'pass' ? 'var(--up)' : 'var(--down)'; return <button key={k} type="button" className="plain" aria-pressed={on} onClick={() => setSt(i, k)} style={{ height: 32, padding: '0 12px', borderRadius: 9, display: 'flex', alignItems: 'center', gap: 5, fontSize: 13, fontWeight: 600, border: `1.5px solid ${on ? col : 'var(--line2)'}`, background: on ? (k === 'pass' ? 'rgba(63,207,142,.16)' : 'rgba(242,104,95,.16)') : 'transparent', color: on ? col : 'var(--mut)' }}><Icon n={k === 'pass' ? 'check' : 'x'} s={14} w={2.4} />{k === 'pass' ? tl('Pass') : tl('Fail')}</button>; })}
              {x.state === 'fail' && <input className="field" aria-label={tl('What\'s wrong with {text}', { text: x.text })} placeholder={tl('What\'s wrong? (optional)')} maxLength={60} value={x.note || ''} onChange={e => up({ checks: cs.map((y, j) => (j === i ? { ...y, note: e.target.value } : y)) })} style={{ flexBasis: '100%', height: 36, marginRight: 6 }} />}
            </div>
          ) : (
            <button key={i} type="button" className="plain" aria-pressed={!!x.done} onClick={() => up({ checks: cs.map((y, j) => (j === i ? { ...y, done: !y.done } : y)) })} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 12, background: 'var(--card2)' }}>
              <span style={{ width: 20, height: 20, flex: 'none', borderRadius: 6, border: `2px solid ${x.done ? 'var(--up)' : 'var(--line2)'}`, background: x.done ? 'var(--up)' : 'transparent', color: '#0b0b0b', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{x.done && <Icon n="check" s={12} w={3} />}</span>
              <span style={{ fontSize: 14, color: x.done ? 'var(--mut)' : 'var(--fg)', textDecoration: x.done ? 'line-through' : 'none' }}>{x.text}</span>
            </button>
          ))}
          {f.isCheck && <span style={{ fontSize: 12, color: fN ? 'var(--down)' : 'var(--mut)' }}>{fN ? tl('Each failed item adds its own high-priority fix to the Backlog. The check is still logged and rescheduled.') : tl('Mark each item. All passing logs the check and schedules the next one.')}</span>}
        </div>;
      })()}

      {quick && <MoreLink onClick={() => setMore(true)}>{tl('Notes, parts, labour, who did it')}</MoreLink>}
      {showUsed && !quick && <Actions list={f.actions || []} set={actions => up({ actions })} />}
      {showUsed && !quick && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <UsedParts g={g} vid={vid} calc={calc} ids={ids} nps={nps} up={p => up(p.usedParts ? { ...p, usedParts: [...p.usedParts, ...hidden] } : p)} />
          <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
            <span className="label">{tl('Labour')}</span>
            <input aria-label={tl('Labour')} className="field" type="number" step="0.01" min="0" placeholder="0" value={f.labour || ''} onChange={e => up({ labour: e.target.value })} style={{ height: 36, width: 120, padding: '0 10px', fontSize: 13, ...mono }} />
            <span style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('Workshop or your own time. Added to the cost.')}</span>
          </div>
          <span style={{ fontSize: 12, color: 'var(--mut)' }}>{usedN ? tl('Saved parts are marked Installed and linked to this entry.{x}', { x: usedTotal && !+f.cost ? tl(' Parts come to {cur}{toFixed}.', { cur, toFixed: usedTotal.toFixed(2) }) : '' }) : tl('Pick from this car’s parts list, or type a new one.')}</span>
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
    <input className="field" autoFocus aria-label={tl('Search the manual or type a page number')} placeholder={full ? tl('A few words, e.g. thermostat housing bolts') : tl('Search, or a page number')} value={q} onChange={e => setQ(e.target.value)}
      onKeyDown={e => { if (e.key === 'Escape' && onEscape) { e.stopPropagation(); onEscape(); } else if (e.key === 'Enter' && hits[0] && !full) { e.preventDefault(); onCite(label(hits[0])); } }} style={{ height: full ? 42 : 36 }} />
    <div style={{ display: 'flex', flexDirection: 'column', maxHeight: full ? 'min(56vh, 520px)' : 260, overflowY: 'auto' }}>
      {!books ? <span className="mut" style={{ fontSize: 12, padding: '6px 2px' }}>{tl('Loading {x}…', { x: mans.length === 1 ? 'the manual' : 'the manuals' })}</span>
        : !q.trim() ? (full ? <span className="mut" style={{ fontSize: 12, padding: '6px 2px' }}>{tl('Searches every page of {join}. A number on its own goes to that page.', { join: mans.map(manualName).join(', ') })}</span> : null)
        : !hits.length ? <span className="mut" style={{ fontSize: 12, padding: '6px 2px' }}>{tl('No page has all of those words.')}</span>
        : hits.map((r, i) => full ? (
          <div key={r.m.id + r.page} style={{ ...row, borderTop: i ? '1px solid var(--line)' : undefined, borderRadius: 0 }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span style={{ fontSize: 14, fontWeight: 600, flex: 1, minWidth: 0 }}>{label(r)}</span>
              {/\.pdf$/i.test(r.m.name) && <a href={`${r.m.src}#page=${r.page}`} target="_blank" rel="noopener noreferrer" style={{ fontSize: 12, color: 'var(--acc)', flex: 'none', whiteSpace: 'nowrap' }}>{tl('Open page')}</a>}
              <button type="button" className="plain" onClick={() => onCite(label(r))} style={{ fontSize: 12, color: 'var(--acc)', fontWeight: 600, flex: 'none', whiteSpace: 'nowrap' }}>{tl('Add to note')}</button>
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
// adding lives with the caller, whose tab row holds "+ Link" on desktop while nothing is linked (hideEmpty).
function TaskLinks({ g, id, canEdit, open, relink, adding, setAdding, hideEmpty }: { g: Garage; id: string; canEdit: boolean; open: (t: ReturnType<typeof tasks>[number]) => void; relink: (to: string, kind: LinkKind | null) => void; adding: boolean; setAdding: (b: boolean) => void; hideEmpty?: boolean }) {
  const ls = linksOf(g, id), [kind, setKind] = useState<LinkKind>('blockedBy'), [to, setTo] = useState('');
  const vid = tasks(g).find(x => x.task.id === id)?.vid, car = (v: string) => g.vehicles.find(x => x.id === v);
  const others = tasks(g).filter(t => t.task.id !== id && !ls.some(l => l.other.task.id === t.task.id)).sort((a, b) => +(a.col === 'done') - +(b.col === 'done') || +(a.vid !== vid) - +(b.vid !== vid) || (b.task.num || 0) - (a.task.num || 0));
  if (!ls.length && (!canEdit || (hideEmpty && !adding))) return null;
  const add = () => { if (!to) return; relink(to, kind); setTo(''); setAdding(false); };
  // One row of chips: "Blocked by #7 Order calipers", amber while it holds this job up, struck through once done.
  return <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}><span className="label" style={{ marginRight: 4 }}>{tl('Linked')}</span>
      {ls.map(({ l, other, label, from }) => { const done = other.col === 'done', warn = l.kind === 'blockedBy' && from === id && !done, c = car(other.vid); return (
        <span key={other.task.id + l.kind} style={{ display: 'inline-flex', alignItems: 'center', maxWidth: '100%', height: 36, borderRadius: 999, background: warn ? 'color-mix(in srgb, var(--warn) 16%, transparent)' : 'var(--card2)' }}>
          <button type="button" className="plain" onClick={() => open(other)} title={[other.task.title, other.vid !== vid ? c?.nickname || c?.model : '', tl(COLNAME[other.col])].filter(Boolean).join(' · ')} style={{ minWidth: 0, height: 36, padding: canEdit ? '0 2px 0 12px' : '0 12px', display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: warn ? 'var(--warn)' : 'var(--mut)' }}>
            <span style={{ flex: 'none' }}>{label}</span><span className="mono" style={{ flex: 'none', fontSize: 12 }}>{tnum(other.task)}</span>
            <span style={{ minWidth: 0, maxWidth: 240, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: done ? 'var(--mut)' : warn ? undefined : 'var(--fg)', textDecoration: done ? 'line-through' : undefined }}>{other.vid !== vid ? (c?.nickname || c?.model) + ' · ' : ''}{other.task.title}</span>
          </button>
          {canEdit && <button type="button" className="plain ghost-del" onClick={() => relink(other.task.id, null)} title={tl('Unlink')} aria-label={tl('Unlink {title}', { title: other.task.title })} style={{ width: 30, height: 36, flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--mut)' }}><Icon n="x" s={12} /></button>}
        </span>); })}
      {canEdit && !adding && <button type="button" className="plain to-fg" onClick={() => setAdding(true)} style={{ height: 36, padding: '0 12px', borderRadius: 999, border: '1px solid var(--line2)', fontSize: 13, color: 'var(--mut)', display: 'flex', alignItems: 'center', gap: 5 }}><Icon n="plus" s={12} />{tl('Link')}</button>}
    </div>
    {adding && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
      <select className="field" aria-label={tl('Link type')} style={{ ...sel, width: 'auto', flex: '0 0 auto' }} value={kind} onChange={e => setKind(e.target.value as LinkKind)}>{LINKS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      <Lookup label={tl('Task to link')} placeholder={tl('Search tasks…')} empty={tl('No matching tasks')} autoFocus style={{ flex: '1 1 200px' }} value={to} onChange={setTo}
        items={others.map(t => ({ value: t.task.id, label: t.task.title, detail: [tnum(t.task), t.vid !== vid ? car(t.vid)?.nickname || car(t.vid)?.model : '', COLNAME[t.col]].filter(Boolean).join(' · ') }))} />
      <span style={{ display: 'flex', gap: 8, marginLeft: 'auto' }}>
        <button type="button" className="btn" onClick={() => { setAdding(false); setTo(''); }}>{tl('Cancel')}</button>
        <button type="button" className="btn-p" disabled={!to} onClick={add}>{tl('Link')}</button>
      </span>
    </div>}
  </div>;
}

// Parts used on a history entry, for the log form and Edit entry. recId: the entry being edited, whose own parts can be picked again.
function UsedParts({ g, vid, calc, ids, nps, up, recId }: { g: Garage; vid: string; calc: Calc; ids: string[]; nps: NonNullable<RecForm['newParts']>; up: (p: Pick<RecForm, 'usedParts' | 'newParts'>) => void; recId?: string }) {
  const usedRows = [
    ...ids.map(id => g.parts.find(p => p.id === id)).filter(Boolean).map(p => ({ key: p!.id, name: p!.name || tl('Untitled part'), meta: costKind(p!) ? COSTNAME[costKind(p!)!] + ' cost' : [p!.partNo, p!.vendor, fmtQty(p!), p!.status !== 'Installed' ? p!.status + ' → Installed' : ''].filter(Boolean).join(' · ') || tl('From parts list'), c: +(p!.cost || 0) * (p!.qty || 1), remove: () => up({ usedParts: ids.filter(x => x !== p!.id) }) })),
    ...nps.map(p => ({ key: p.id, name: p.name, meta: tl('New part · added to the Parts list as installed'), c: +p.cost || 0, remove: () => up({ newParts: nps.filter(x => x.id !== p.id) }) })),
  ];
  const usedTotal = usedRows.reduce((a, r) => a + r.c, 0);
  const avail = g.parts.filter(p => p.vid === vid && !ids.includes(p.id) && (!p.recId || p.recId === recId)).sort((x, y) => PSTAT.indexOf(y.status) - PSTAT.indexOf(x.status));
  const [np, setNp] = useState({ name: '', cost: '' });
  return <>
          <Head label={tl('Parts used')} count={usedRows.length ? `${usedRows.length} · ${calc.money(usedTotal, true)}` : ''} />
          {usedRows.map(r => (
            <div key={r.key} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '8px 8px 8px 12px', borderRadius: 10, background: 'var(--card2)' }}>
              <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}><span style={{ fontSize: 14, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.name}</span><span className="mono mut" style={{ fontSize: 11 }}>{r.meta}</span></span>
              <span className="mono" style={{ fontSize: 13, flex: 'none' }}>{r.c ? calc.money(r.c, true) : '—'}</span>
              <button type="button" className="plain ghost-del" onClick={r.remove} title={tl('Remove from this entry')} aria-label={tl('Remove from this entry')} style={{ width: 28, height: 28, flex: 'none', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--mut)' }}><Icon n="x" s={13} /></button>
            </div>
          ))}
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1.4fr) minmax(0,1fr) 90px auto', gap: 6, alignItems: 'center' }}>
            <Lookup label={tl('Add from parts list')} placeholder={avail.length ? tl('Add from parts list…') : tl('Parts list is empty')} empty={tl('No matching parts')} onChange={v => v && up({ usedParts: [...ids, v] })}
              items={avail.map(p => ({ value: p.id, label: p.name || tl('Untitled'), detail: [p.partNo, p.vendor, p.status].filter(Boolean).join(' · ') }))} />
            <input aria-label={tl('New part')} className="field" placeholder={tl('or a new part')} value={np.name} onChange={e => setNp({ ...np, name: e.target.value })} style={{ height: 36, padding: '0 10px', fontSize: 13 }} />
            <input aria-label={tl('New part price')} className="field" type="number" step="0.01" placeholder={tl('Price')} value={np.cost} onChange={e => setNp({ ...np, cost: e.target.value })} style={{ height: 36, padding: '0 10px', fontSize: 13, ...mono }} />
            <button type="button" className="plain" onClick={() => { if (!np.name.trim()) return; up({ newParts: [...nps, { id: 'n' + uid(), name: np.name.trim(), cost: np.cost }] }); setNp({ name: '', cost: '' }); }} style={{ height: 36, padding: '0 12px', borderRadius: 999, fontSize: 13, fontWeight: 600, display: 'flex', alignItems: 'center', background: np.name.trim() ? 'var(--acc)' : 'var(--card)', color: np.name.trim() ? 'var(--accfg)' : 'var(--mut)' }}>{tl('Add')}</button>
          </div>
  </>;
}

// Actions taken on a history entry: prefilled from the task's Repair entries, editable in the log form and Edit entry.
function Actions({ list, set }: { list: string[]; set: (l: string[]) => void }) {
  const [txt, setTxt] = useState('');
  const add = () => { if (!txt.trim()) return; set([...list, txt.trim()]); setTxt(''); };
  const h = { height: 36, padding: '0 10px', fontSize: 13 };
  return <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
    <Head label={tl('Actions taken')} count={list.length ? String(list.length) : ''} />
    {list.map((a, i) => (
      <div key={i} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        <input className="field" aria-label={tl('Action {x}', { x: i + 1 })} value={a} onChange={e => set(list.map((x, j) => (j === i ? e.target.value : x)))} style={{ ...h, flex: 1, minWidth: 0 }} />
        <button type="button" className="plain ghost-del" onClick={() => set(list.filter((_, j) => j !== i))} title={tl('Remove action')} aria-label={tl('Remove action')} style={{ width: 28, height: 28, flex: 'none', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--mut)' }}><Icon n="x" s={13} /></button>
      </div>
    ))}
    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
      <input className="field" aria-label={tl('New action')} placeholder={tl('What did you do? e.g. Replaced rear caliper')} value={txt} onChange={e => setTxt(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} style={{ ...h, flex: 1, minWidth: 0 }} />
      <button type="button" className="plain" onClick={add} style={{ height: 36, padding: '0 12px', borderRadius: 999, fontSize: 13, fontWeight: 600, background: txt.trim() ? 'var(--acc)' : 'var(--card)', color: txt.trim() ? 'var(--accfg)' : 'var(--mut)' }}>{tl('Add')}</button>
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
    partial: !!rec.partial, missed: !!rec.missed, driving: rec.driving, notMine: !!rec.notMine,
  });
  const [ed, setEd] = useState(() => d.edit && r ? editForm(r) : null);
  const [opened, setOpened] = useState<Record<string, boolean>>({}); // the edit form's folded sections that have been opened
  if (!r) return null;
  const linked = g.boards[r.vid]?.done.find(c => c.id === r.cardId || c.autoRec === r.id);
  const reopen = () => nav.ask({ title: tl('Move back to To-do?'), body: tl('The original task will return to Backlog and this completion record will be removed from History. Task details and attachments are retained.'), label: tl('Move back to To-do'), fn: () => {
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
  const eoc = ed ? odoCheck(g, r.vid, ed.odo, ed.date, { u: calc.u, perDay: calc.kmPerDay(r.vid), skip: r.id, emptyOk: true }) : { kind: '' as const, text: '' };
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
        ? { ...x, ...patch, gallons: ed.gallons === '' ? undefined : +ed.gallons, partial: ed.partial, missed: ed.missed, driving: ed.driving }
        : { ...x, ...patch, notMine: ed.notMine || undefined, actions: actions.length ? actions : undefined }),
    }, me.id, r.vid, fuel ? tx('edited a fill-up') : tx('edited "{title}" in service history', { title: patch.title })));
    stopEdit();
  };
  const del = () => nav.ask({ title: tl('Delete this entry?'), body: tl('“{title}” · {fdate} will be removed from service history, with its attachments. This can’t be undone.', { title: r.title, fdate: fdate(r.date) }), label: tl('Delete entry'), fn: () => { store.update(g2 => track({ ...g2, records: g2.records.filter(x => x.id !== r.id) }, null, r.vid, tx('deleted entry "{title}"', { title: r.title }))); close(); } });
  if (ed) {
    // Notes, actions and parts show as one line each until tapped.
    const fold = (k: string, label: string, sum: string, body: ReactNode) => opened[k] ? body
      : <button type="button" className="plain" onClick={() => setOpened({ ...opened, [k]: true })} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px', borderRadius: 12, background: 'var(--card2)', fontSize: 14 }}><span style={{ flex: 1, textAlign: 'left' }}>{label}</span><span style={{ fontSize: 12, color: 'var(--mut)', maxWidth: '60%', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{sum} ›</span></button>;
    const pn = ed.usedParts.length + ed.newParts.length, pt = ed.usedParts.reduce((a, id) => { const p = g.parts.find(x => x.id === id); return a + (p ? +(p.cost || 0) * (p.qty || 1) : 0); }, 0) + ed.newParts.reduce((a, p) => a + (+p.cost || 0), 0);
    return (
    <Shell title={fuel ? tl('Edit fill-up') : tl('Edit entry')} narrow={narrow} onClose={stopEdit} onSave={saveEdit} dirty valid={valid} cta={fuel ? tl('Save fill-up') : tl('Save entry')} footer={<><Cancel onClick={stopEdit} />{fuel && <DelLink onClick={del}>{tl('Delete')}</DelLink>}</>}>
      <L label={fuel ? tl('Fuel grade') : tl('Title')}><input className="field" required value={ed.title} onChange={e => setEd({ ...ed, title: e.target.value })} /></L>
      {!fuel && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <Pill label={tl('Type')} value={ed.type} onPick={v => setEd({ ...ed, type: v as RecType })} opts={RTYPES.map(t => [t, t === 'Upgrade' ? tl('Update / Modification') : t])}>{ed.type === 'Upgrade' ? tl('Update / Modification') : ed.type}</Pill>
        <Pill label={tl('Done by')} value={ed.where} onPick={v => setEd({ ...ed, where: v })} opts={[['', tl('Done by: not set')], ['diy', 'DIY'], ['shop', tl('Workshop')]]}>{ed.where === 'diy' ? 'DIY' : ed.where === 'shop' ? tl('Workshop') : tl('Done by: not set')}</Pill>
      </div>}
      {fuel ? <Grid>
        <L label={tl('Date')}><DateField label={tl('Date')} value={ed.date} onChange={v => v && setEd({ ...ed, date: v })} /></L>
        <L label={tl('Odometer ({u})', { u: calc.u })}><input className="field" type="number" min="0" placeholder={tl('Unknown')} aria-describedby="ed-odo" style={{ ...mono, borderColor: noteLine(eoc.kind) }} value={ed.odo} onChange={e => setEd({ ...ed, odo: e.target.value })} /></L>
        <FieldNote id="ed-odo" c={eoc} />
        <L label={tl('Cost ({cur})', { cur: calc.cur })}><input className="field" type="number" min="0" step="0.01" style={mono} value={ed.cost} onChange={e => setEd({ ...ed, cost: e.target.value })} /></L>
        <L label={tl('Fuel added ({x})', { x: calc.u === 'km' ? 'L' : 'gal' })}><input className="field" type="number" min="0" step="any" style={mono} value={ed.gallons} onChange={e => setEd({ ...ed, gallons: e.target.value })} /></L>
        <div style={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 2 }}><span style={{ fontSize: 14 }}>{tl('Full tank')}</span><span style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('Filled to the top. Economy is recalculated when this changes.')}</span></span>
          <Toggle on={!ed.partial} label={tl('Full tank')} onClick={() => setEd({ ...ed, partial: !ed.partial })} />
        </div>
        <label style={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--mut)' }}><input type="checkbox" checked={ed.missed} onChange={e => setEd({ ...ed, missed: e.target.checked })} />{tl('Missed a fill-up before this one')}</label>
        <div style={{ gridColumn: '1 / -1' }}><DrivingChips value={ed.driving} onPick={driving => setEd({ ...ed, driving })} /></div>
      </Grid> : <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1.2fr) minmax(0,1fr) minmax(0,1fr)', gap: 8 }}>
        <L label={tl('Date')}><input className="field" type="date" required value={ed.date} onChange={e => setEd({ ...ed, date: e.target.value })} style={{ padding: '0 8px', fontSize: 13 }} /></L>
        <L label={tl('Odometer ({u})', { u: calc.u })}><input className="field" type="number" min="0" placeholder={tl('Unknown')} aria-describedby="ed-odo" style={{ ...mono, borderColor: noteLine(eoc.kind) }} value={ed.odo} onChange={e => setEd({ ...ed, odo: e.target.value })} /></L>
        <L label={tl('Cost ({cur})', { cur: calc.cur })}><input className="field" type="number" min="0" step="0.01" style={mono} value={ed.cost} onChange={e => setEd({ ...ed, cost: e.target.value })} /></L>
        <FieldNote id="ed-odo" c={eoc} />
      </div>}
      {!fuel && <NotMine on={ed.notMine} set={v => setEd({ ...ed, notMine: v })} />}
      {!fuel && <>
        {fold('parts', tl('Parts used'), pn ? `${pn} · ${calc.money(pt, true)}` : tl('None · Add'), <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}><UsedParts g={g} vid={r.vid} calc={calc} ids={ed.usedParts} nps={ed.newParts} up={p => setEd({ ...ed, ...p })} recId={r.id} /></div>)}
        {fold('actions', tl('Actions taken'), ed.actions.length ? String(ed.actions.length) : tl('None · Add'), <Actions list={ed.actions} set={actions => setEd({ ...ed, actions })} />)}
      </>}
      {fold('notes', tl('Notes'), ed.notes.trim() || tl('Add'), <L label={tl('Notes')}><GrowArea className="field" value={ed.notes} onChange={e => setEd({ ...ed, notes: e.target.value })} style={{ height: 'auto', minHeight: 72, padding: '10px 12px', lineHeight: 1.5 }} /></L>)}
    </Shell>
    );
  }
  const card = Object.values(g.boards[r.vid] || {}).flat().find(c => c.autoRec === r.id || (r.cardId && c.id === r.cardId));
  const own = g.parts.filter(p => p.recId === r.id && (!card || p.cardId !== card.id));
  const cardParts = card ? g.parts.filter(p => p.cardId === card.id) : [];
  const cks = r.checks || [], pf = r.type === 'Inspection', by = person(g, r.by);
  const rems = recRems(r).map(id => g.reminders.find(x => x.id === id)).filter((x): x is Reminder => !!x), odoNow = calc.stats(g.vehicles.find(v => v.id === r.vid)!).odo;
  const openRems = g.reminders.filter(x => x.vid === r.vid && !x.done && !x.auto && !x.manual && !rems.includes(x)).sort((a, b) => (b.title.toLowerCase() === r.title.toLowerCase() ? 1 : 0) - (a.title.toLowerCase() === r.title.toLowerCase() ? 1 : 0) || a.title.localeCompare(b.title)); // rego/insurance also move the car's dates, so they're ticked off by logging
  const facts = [{ k: tl('Date'), v: fdate(r.date) }, { k: tl('Odometer'), v: calc.dist(r.odo) }, { k: r.notMine ? tl('Cost (not mine)') : tl('Cost'), v: calc.money(r.cost, true) }, ...(r.type === 'Fuel' && r.gallons ? [{ k: tl('Fuel'), v: r.gallons + ' ' + (calc.u === 'km' ? 'L' : 'gal') }] : []), ...(r.driving ? [{ k: tl('Driving'), v: drivingName(r.driving) }] : [])];
  const line = (p: typeof own[0]) => <div key={p.id} className="row" style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 13, padding: '6px 0' }}><span style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.name || tl('Untitled part')} <span className="mono mut" style={{ fontSize: 11 }}>{[p.partNo, fmtQty(p)].filter(Boolean).join(' ')}</span></span><span className="mono" style={{ fontSize: 12 }}>{+p.cost ? calc.money(+p.cost * (p.qty || 1), true) : '—'}</span></div>;
  return (
    <Shell title={r.title} byLine={[fdate(r.date), by ? tl('logged by {name}', { name: by.name }) : ''].filter(Boolean).join(' · ')} narrow={narrow} onClose={close} onSave={close} dirty={false} valid cta={tl('Close')} footer={<><button type="button" className="btn" onClick={startEdit} style={{ height: 40 }}><Icon n="pencil" s={14} />{tl('Edit')}</button>{linked && <button type="button" className="btn" onClick={reopen}>{tl('Move back to To-do')}</button>}<DelLink onClick={del}>{tl('Delete entry')}</DelLink></>}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <span style={{ fontSize: 12, padding: '3px 10px', borderRadius: 999, background: tint(TCOL[r.type] || '#8d9099', '22'), color: TCOL[r.type] || '#8d9099' }}>{r.type === 'Upgrade' ? tl('Update / Modification') : r.type}</span>
        {r.where && <span style={{ fontSize: 12, padding: '3px 10px', borderRadius: 999, background: 'var(--card2)', color: 'var(--mut)' }}>{r.where === 'shop' ? tl('Workshop') : 'DIY'}</span>}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(110px,1fr))', gap: 8 }}>
        {facts.map(x => <div key={x.k} style={{ padding: '10px 12px', borderRadius: 12, background: 'var(--card2)', display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}><span className="label">{x.k}</span><span className="mono" style={{ fontSize: 14, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{x.v}</span></div>)}
      </div>
      {r.notes && <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><span className="label">{tl('Notes')}</span><div style={{ fontSize: 14, lineHeight: 1.55, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}><RefText text={r.notes} mans={g.vehicles.find(x => x.id === r.vid)?.manuals || []} /></div></div>}
      {!!r.files?.length && <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <Head label={tl('Attachments')} count={String(r.files.length)} />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(88px,1fr))', gap: 8 }}>
          {r.files.map(file => /^image\//i.test(file.type) ? (
            <button key={file.id} type="button" className="plain" title={file.name} aria-label={tl('View {name}', { name: file.name })} onClick={() => nav.view(file.src, false, r.files!.filter(y => /^image\//i.test(y.type)).map(y => ({ src: y.src, title: r.title, meta: y.name })))} style={{ height: 88, borderRadius: 10, overflow: 'hidden', background: 'var(--card2)', cursor: 'zoom-in' }}><img src={file.src} alt={file.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /></button>
          ) : (
            <button type="button" className="plain" key={file.id} onClick={() => nav.preview(file)} title={tl('Preview {name}', { name: file.name })} style={{ minHeight: 88, borderRadius: 10, background: 'var(--card2)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6, padding: 8, color: 'var(--fg)', textDecoration: 'none', overflowWrap: 'anywhere', textAlign: 'center', fontSize: 12 }}><Icon n="clip" s={18} />{file.name || tl('Open file')}</button>
          ))}
        </div>
      </div>}
      {cks.length > 0 && <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <Head label={tl('Checklist')} count={`${cks.filter(c => c.done).length} of ${cks.length} ${pf ? 'passed' : 'done'}`} />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: '4px 16px' }}>{cks.map((c, i) => <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'baseline', fontSize: 13, padding: '3px 0' }}><span className="mono" style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', minWidth: 34, color: c.done ? 'var(--up)' : 'var(--down)' }}>{c.done ? (pf ? tl('Pass') : tl('Done')) : pf ? tl('Fail') : tl('Skip')}</span><span>{c.text}</span></div>)}</div>
      </div>}
      {!!r.actions?.length && <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}><Head label={tl('Actions taken')} count={String(r.actions.length)} />{r.actions.map((a, i) => <div key={i} className="row" style={{ fontSize: 13, padding: '6px 0', overflowWrap: 'anywhere' }}>{a}</div>)}</div>}
      {own.length > 0 && <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}><Head label={tl('Parts used')} count={calc.money(own.reduce((a, p) => a + +(p.cost || 0) * (p.qty || 1), 0), true)} />{own.map(line)}</div>}
      {r.type !== 'Fuel' && <>
        {rems.map(rem => (
          <div key={rem.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: 14, borderRadius: 14, border: '1px solid var(--line)', background: 'var(--card2)' }}>
            <div style={{ flex: 1, minWidth: 0 }}><span className="label">{tl('Reminder')}</span><div style={{ fontWeight: 600, fontSize: 15, marginTop: 2 }}>{rem.title}</div><div style={{ fontSize: 12, color: 'var(--mut)' }}>{rem.done ? tl('Completed') : calc.remInfo(rem, odoNow).short}</div></div>
            <button type="button" className="plain" onClick={() => nav.open({ kind: 'reminder', vid: r.vid, form: remEditForm(rem) })} style={{ fontWeight: 600, flex: 'none' }}>{tl('Edit reminder')}</button>
          </div>
        ))}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <button type="button" className="btn" onClick={() => nav.open({ kind: 'reminder', vid: r.vid, form: { ...newRemForm(), title: rems.length ? '' : r.title, recId: r.id } })} style={{ height: 36 }}><Icon n="plus" s={14} />{tl('Set reminder')}</button>
          {openRems.length > 0 && <Lookup label={tl('Tick off a reminder with this entry')} placeholder={rems.length ? tl('Tick off another reminder…') : tl('Tick off a reminder…')} empty={tl('No matching reminders')} style={{ flex: '1 1 200px' }}
            items={openRems.map(x => ({ value: x.id, label: x.title, detail: x.priority }))}
            onChange={v => { const x = openRems.find(y => y.id === v); if (x) nav.ask({ title: tl('Tick off “{title}”?', { title: x.title }), body: tl('This entry ({fdate}) counts as the time it was done, and the next due date counts from it.', { fdate: fdate(r.date) }), label: tl('Tick off'), fn: () => store.update(g2 => linkReminder(g2, r.id, x.id, me.id)) }); }} />}
        </div>
      </>}
      {card && <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 14, borderRadius: 14, border: '1px solid var(--line)', background: 'var(--card2)' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
          <div style={{ minWidth: 0 }}><span className="label">{tl('From To-do')}</span><div style={{ fontWeight: 600, fontSize: 15, marginTop: 2 }}>{card.title}</div><div style={{ fontSize: 12, color: 'var(--mut)' }}>{[areaOf(card.type), card.priority + ' priority', card.doneAt ? 'done ' + fdate(card.doneAt) : ''].filter(Boolean).join(' · ')}</div></div>
        </div>
        {card.note && <div style={{ fontSize: 13, lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>{card.note}</div>}
        {cardParts.length > 0 && <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}><span className="label">{tl('Parts · {money}', { money: calc.money(partsTotal(g, card.id), true) })}</span>{cardParts.map(line)}</div>}
      </div>}
    </Shell>
  );
}

// ---------- Task ----------
type PM = { id?: string; kind: 'part' | CostKind; name: string; partNo: string; url: string; cost: string; qty: string; unit: string; status: (typeof PSTAT)[number]; single?: boolean };
// #47: the pinned fault on a Repair task. Edit opens the fields in place.
/** Textarea that grows with its content instead of scrolling. */
export function GrowArea({ value, style, taRef, ...p }: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { value: string; taRef?: React.RefObject<HTMLTextAreaElement> }) {
  const own = useRef<HTMLTextAreaElement>(null), ref = taRef || own;
  useLayoutEffect(() => { const el = ref.current; if (el) { el.style.height = 'auto'; el.style.height = el.scrollHeight + 2 + 'px'; } }, [value, ref]);
  return <textarea ref={ref} value={value} {...p} style={{ ...style, resize: 'none', overflow: 'hidden' }} />;
}

const CONDS = [tl('Cold start'), tl('Warm engine'), tl('At idle'), tl('In gear'), tl('Under load'), tl('A/C on'), tl('Braking'), tl('Wet weather'), tl('Hot weather'), tl('Cold weather')];
// Description plus, for repairs, the fault details. Edited in place and saved with the task.
function WhatsWrong({ note, setNote, fault, setFault, repair, u, narrow, actions }: { note: string; setNote: (s: string) => void; fault?: Fault; setFault: (f: Fault | undefined) => void; repair: boolean; u: string; narrow: boolean; actions?: ReactNode }) {
  const [custom, setCustom] = useState<string | null>(null);
  const [conds, setConds] = useState(false);
  const shut = () => { setConds(false); setCustom(null); };
  const fd: Fault = fault || { symptoms: '', conditions: [] };
  const put = (p: Partial<Fault>) => { const n = { ...fd, ...p }; setFault(n.symptoms || n.conditions.length || n.since || n.suspect || n.freq ? n : undefined); };
  const inner = { borderRadius: 10, border: '1px solid var(--line2)', background: 'var(--card)', color: 'var(--fg)', fontSize: 14 };
  const chip = (on: boolean) => ({ display: 'flex', alignItems: 'center', gap: 6, height: 32, padding: '0 16px', borderRadius: 999, fontSize: 13, border: `1px solid ${on ? 'var(--acc)' : 'var(--line2)'}`, background: on ? 'var(--accs)' : 'transparent', color: on ? 'var(--fg)' : 'var(--mut)' });
  const addCustom = () => { const c = (custom || '').trim(); if (c && !fd.conditions.includes(c)) put({ conditions: [...fd.conditions, c] }); setCustom(null); };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <Head label={repair ? tl('What’s wrong') : tl('Description')} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: 12, borderRadius: 14, border: '1px solid var(--line2)', background: 'var(--card2)' }}>
        <GrowArea aria-label={repair ? tl('What’s wrong') : tl('Description')} placeholder={repair ? tl('What happens? e.g. Pedal goes soft after a few hard stops') : tl('What needs doing, in a line or two')} value={note} onChange={e => setNote(e.target.value)} rows={2}
          style={{ ...inner, padding: '12px 12px', lineHeight: 1.5, minHeight: 70, borderColor: 'var(--line2)' }} />
        {repair && <>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {fd.conditions.map(c => <button key={c} type="button" className="plain to-fg" aria-pressed onClick={() => setConds(true)} style={chip(true)}><Icon n="check" s={13} w={2.4} />{c}</button>)}
            <button type="button" className="plain to-fg" onClick={() => setConds(true)} style={{ ...chip(false), borderStyle: 'dashed' }}>{tl('+ When it happens')}</button>
          </div>
          {conds && <div onClick={shut} style={{ position: 'fixed', inset: 0, zIndex: 70, background: 'rgba(0,0,0,.6)', display: 'flex', alignItems: narrow ? 'flex-end' : 'center', justifyContent: 'center', padding: narrow ? 0 : 16 }}>
          <div role="dialog" aria-modal="true" aria-label={tl('When it happens')} onClick={e => e.stopPropagation()} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); shut(); } }} style={{ width: narrow ? '100%' : 'min(480px,100%)', boxSizing: 'border-box', background: 'var(--card)', border: '1px solid var(--line2)', borderRadius: narrow ? '24px 24px 0 0' : 20, padding: 22, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}><div style={{ flex: 1 }}><div style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 22 }}>{tl('When it happens')}</div><div style={{ fontSize: 13, color: 'var(--mut)' }}>{tl('Pick any that apply.')}</div></div>
            <button type="button" className="plain icon-btn" onClick={shut} title={tl('Close')} aria-label={tl('Close')}><Icon n="x" /></button></div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }} role="group" aria-label={tl('When it happens')}>
            {[...CONDS, ...fd.conditions.filter(c => !CONDS.includes(c))].map(c => { const on = fd.conditions.includes(c); return <button key={c} type="button" className="plain to-fg" aria-pressed={on} onClick={() => put({ conditions: on ? fd.conditions.filter(x => x !== c) : [...fd.conditions, c] })} style={chip(on)}>{on && <Icon n="check" s={13} w={2.4} />}{c}</button>; })}
            {custom === null
              ? <button type="button" className="plain to-fg" onClick={() => setCustom('')} style={{ ...chip(false), borderStyle: 'dashed' }}>{tl('+ Custom')}</button>
              : <input autoFocus aria-label={tl('Custom condition')} placeholder={tl('e.g. Over bumps')} value={custom} onChange={e => setCustom(e.target.value)} onBlur={addCustom} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addCustom(); } else if (e.key === 'Escape') { e.stopPropagation(); setCustom(null); } }} style={{ ...inner, height: 32, padding: '0 14px', borderRadius: 999, width: 150 }} />}
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}><button type="button" className="btn-p" autoFocus onClick={shut}>{tl('Done')}</button></div>
          </div></div>}
          <div style={{ display: 'grid', gridTemplateColumns: narrow ? 'minmax(0,1fr)' : 'minmax(0,1fr) auto', gap: 10, alignItems: 'start' }}>
            <L label={tl('First noticed')}><input placeholder={tl('Odometer, {u}', { u })} value={fd.since || ''} onChange={e => put({ since: e.target.value })} style={{ ...inner, height: 40, padding: '0 12px', fontFamily: 'var(--mono)' }} /></L>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><span className="label">{tl('How often')}</span><div className="seg-full seg-card"><Seg value={fd.freq === 'once' ? 'rare' : fd.freq || ''} opts={[['always', tl('Always')], ['often', tl('Often')], ['rare', tl('Rare')]]} onPick={x => put({ freq: (x === (fd.freq === 'once' ? 'rare' : fd.freq) ? undefined : x) as Fault['freq'] })} /></div></div>
          </div>
        </>}
        {actions}
      </div>
    </div>
  );
}

// #47: diagnosis timeline. Typed entries (observation, test, result, repair) plus notes and plain events, newest first.
const DT: [DType | 'note', string, string, string, string][] = [['observation', tl('Observation'), tl('Observations'), '#4fc3d9', tl('What did you notice? e.g. Smells rich at idle once warm')], ['test', tl('Test'), tl('Tests'), '#5b84ff', tl('What did you check? e.g. Vacuum at idle = 17 inHg (17–21)')], ['result', tl('Result'), tl('Results'), '#b48cff', tl('What did the tests show?')], ['repair', tl('Repair'), tl('Repairs'), '#3fcf8e', tl('What will fix it? e.g. Replace the regulator, then re-test')], ['note', tl('Note'), tl('Notes'), '', tl('Add an update — what you did, found, or what’s next. @ to mention')], ['inspection', tl('Inspection'), 'Inspection', '#c9d65b', ''], ['ai', 'AI', 'AI', '#8fa9ff', '']];
const VERD = { low: ['Low', 'var(--down)', '#f2685f22'], high: ['High', 'var(--down)', '#f2685f22'], ok: ['OK', 'var(--up)', '#3fcf8e22'] } as const;
/** Text with its manual page references ("Haynes p.142", or a bare "p.142" when the car has one manual) linked to that page. */
export function RefText({ text, mans }: { text: string; mans: Manual[] }): ReactNode {
  const rs = manualRefs(text, mans); if (!rs.length) return <LinkText text={text} />;
  let pos = 0; const out: ReactNode[] = [];
  rs.forEach(r => {
    out.push(<LinkText key={'t' + pos} text={text.slice(pos, r.start)} />);
    out.push(r.href ? <a key={'r' + r.start} href={r.href} target="_blank" rel="noopener noreferrer" title={tl('Open {manualName} at page {page}', { manualName: manualName(r.manual), page: r.page })} style={{ color: 'var(--acc)', whiteSpace: 'nowrap' }}><Icon n="book" s={12} style={{ verticalAlign: -2, marginRight: 3 }} />{r.label}</a>
      : <span key={'r' + r.start} title={tl('{manualName}, page {page}', { manualName: manualName(r.manual), page: r.page })} style={{ color: 'var(--acc)', whiteSpace: 'nowrap' }}>{r.label}</span>);
    pos = r.end;
  });
  out.push(<LinkText key="end" text={text.slice(pos)} />);
  return <>{out}</>;
}
// The job's notes. On a phone the entry box is a sheet opened by the Add update button, which shows on every tab (feed false: the button only).
function Diagnosis({ f, g, car, cite, me, nav, narrow, done, patchActivity, feed = true, onDraft }: { f: CardForm; g: Calc['g']; car?: Vehicle; cite?: { label: string; n: number }; me: User; nav: Nav; narrow: boolean; done: boolean; patchActivity: (a: CardForm['activity']) => void; feed?: boolean; onDraft?: (text: string) => void }) {
  // Manual references: the book button (or the task's Manual lookup) puts "Haynes p.142" in the entry; the feed links it to the page.
  const mans = car?.manuals || [], [refOpen, setRefOpen] = useState(false);
  const putRef = (label: string) => {
    setNewNote(cur => { const el = noteRef.current, at = el && document.activeElement === el ? el.selectionStart : cur.length, before = cur.slice(0, at); return before + (before && !/\s$/.test(before) ? ' ' : '') + label + ' ' + cur.slice(at); });
    setRefOpen(false); requestAnimationFrame(() => noteRef.current?.focus());
  };
  const [sheet, setSheet] = useState(false);
  useEffect(() => { if (cite) { if (narrow) setSheet(true); putRef(cite.label); } }, [cite?.n]); // eslint-disable-line react-hooks/exhaustive-deps
  const refText = (t: string, k: string): ReactNode => <RefText key={k} text={t} mans={mans} />;
  const [chatOpen, setChatOpen] = useState('');
  const [editingNote, setEditingNote] = useState(''), [editDraft, setEditDraft] = useState(''), [historyOpen, setHistoryOpen] = useState('');
  const [dtype, setDtype] = useState<DType | 'note'>('note');
  // Automatic updates (moves, estimate, part statuses) fold into one small line per run; the runs that are open, by their first update's id.
  const [unfolded, setUnfolded] = useState<Set<string>>(new Set());
  // Automatic updates are hidden until asked for; the choice is kept on this device (#40).
  const [showAuto, setShowAuto0] = useState(() => localStorage.getItem('garage-auto') === '1');
  const setShowAuto = (v: boolean) => { localStorage.setItem('garage-auto', v ? '1' : '0'); setShowAuto0(v); };
  const [newNote, setNewNote] = useState('');
  const [pics, setPics] = useState<{ id: string; src: string; video?: boolean; audio?: boolean }[]>([]), [picBusy, setPicBusy] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false); // pick one of the task's own photos to go with the entry
  const addPics = async (fs: File[]) => {
    if (!fs.length || picBusy) return;
    setPicBusy(true);
    try { const up = await Promise.all(fs.map(fl => upload(fl, 1400))); setPics(p => [...p, ...up.map(r => ({ id: r.id, src: r.src, ...(isVideo(r.type) ? { video: true } : isAudio(r.type) ? { audio: true } : {}) }))]); }
    catch (e) { nav.ask({ title: tl('Couldn’t add the photo'), body: (e as Error).message, label: 'OK', fn: () => {} }); }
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
        if (chunks.length) addPics([new File(chunks, tl('Voice note {toLocaleString}.{ext}', { toLocaleString: new Date().toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' }), ext }), { type })]);
      };
      recRef.current = rec; rec.start(); setRecSecs(0);
    } catch { nav.ask({ title: tl('Couldn’t use the microphone'), body: tl('Allow Garage to use the microphone in your browser’s settings, then try again. Recording needs Garage to be opened over https.'), label: 'OK', fn: () => {} }); }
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
      detail: tl('Task · {x}', { x: (g.vehicles.find(v => v.id === t.vid)?.nickname || g.vehicles.find(v => v.id === t.vid)?.model || COLNAME[t.col]) }),
    })),
    ...g.users.filter(u => !u.removed && u.name.toLowerCase().includes(query)).slice(0, 4).map(u => ({
      key: 'user:' + u.id, token: '@user:' + u.id, label: u.name, detail: u.id === me.id ? tl('User · You') : tl('User'),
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
  const who = (id?: string | null) => (id === me.id ? { name: tl('You'), color: me.color } : person(g, id) || { name: tl('Someone'), color: '#8d9099' });
  const ftime = (iso: string) => { const x = new Date(iso); return x.toLocaleDateString(locale(), { month: 'short', day: 'numeric' }) + ' · ' + x.toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit' }); };
  const kind = (a: Activity) => (a.kind === 'note' ? a.dtype || 'note' : 'event');
  const created = f.activity.find(a => /^Task created|^Created from/.test(a.text));
  const creator = f.id ? who(f.createdBy || null) : who(me.id);
  const list = f.activity.filter(a => a !== created).reverse(), autoN = list.filter(a => kind(a) === 'event').length;
  // Consecutive tests by the same person share one table; a run of automatic updates becomes one line.
  const groups: Activity[][] = [], many = new Set(list.map(a => a.by).filter(Boolean)).size > 1; // the author's face only helps when more than one person wrote here
  list.forEach(a => { const last = groups[groups.length - 1]; if ((a.dtype === 'test' && last?.[0].dtype === 'test' && last[0].by === a.by) || (kind(a) === 'event' && last && kind(last[0]) === 'event')) last.push(a); else groups.push([a]); });
  const add = () => {
    const t = encodeNote(newNote.trim()); if (!t && !pics.length) return;
    const a = { ...ev(t, me.id, 'note'), ...(pics.length ? { photos: pics } : {}) };
    patchActivity([...f.activity, dtype === 'note' ? a : { ...a, dtype, ...(dtype === 'test' ? { test: parseTest(t) } : {}) }]);
    setNewNote(''); setPics([]); setLinkOpen(false); setChosenMentions({}); moveMention(null); setSheet(false);
  };
  const del = (a: Activity) => nav.ask({ title: tl('Delete this entry?'), body: tl('It will be removed from the diagnosis.'), label: tl('Delete'), fn: () => patchActivity(f.activity.filter(x => x.id !== a.id)) });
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
  const body = (a: Activity) => { const text = a.kind === 'event' ? tlog(a.text) : a.text, ms = mentions(text, g); let pos = 0; const nodes: ReactNode[] = []; for (const m of ms) { nodes.push(refText(text.slice(pos, m.start), 't' + pos)); nodes.push(m.task ? <button type="button" className="plain" style={{ color: 'var(--acc)' }} key={m.start} onClick={() => { const t = m.task!; nav.open({ kind: 'card', vid: t.vid, form: cardForm(t.task, t.col, t.i) }); }} title={m.label.startsWith('#') ? m.task.task.title : undefined}>{m.label.startsWith('#') ? m.label : '@' + m.task.task.title}</button> : <b key={m.start} style={{ color: 'var(--acc)' }}>{m.label}</b>); pos = m.end; } nodes.push(refText(text.slice(pos), 'end')); return nodes; };
  const node = (color: string, hollow?: boolean) => <span style={{ position: 'absolute', left: -18, top: 24, width: 8, height: 8, borderRadius: '50%', boxSizing: 'border-box', background: hollow ? 'var(--card)' : color, border: hollow ? `3px solid ${color}` : undefined }} />;
  // One note can be pinned: it shows at the top of the feed as the task's current status.
  const pin = (a: Activity) => patchActivity(f.activity.map(x => (x.id === a.id ? { ...x, pinned: !a.pinned || undefined } : x.pinned ? { ...x, pinned: undefined } : x)));
  const pinned = f.activity.find(a => a.pinned && a.kind === 'note');
  // A test keeps its text when it becomes something else, and gets its reading read again when it becomes a test (#38).
  const retype = (a: Activity, t: DType | 'note') => patchActivity(f.activity.map(x => (x.id === a.id ? { ...x, dtype: t === 'note' ? undefined : t, test: t === 'test' ? parseTest(x.text) : undefined } : x)));
  const head = (label: string, color: string, meta: string, a?: Activity) => <div style={{ display: 'flex', gap: 8, alignItems: 'center', minHeight: 32 }}><span className="mono" style={{ fontSize: 12, fontWeight: 600, color, textTransform: 'uppercase', letterSpacing: '.06em' }}>{label}</span><span title={meta + (a?.pinned ? ' · ' + tl('Pinned') : '')} style={{ fontSize: 13, color: 'var(--mut)', flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{meta}{a?.pinned ? ' · ' + tl('Pinned') : ''}</span>{a && me.role !== 'viewer' && <Dots small items={[...(a.kind === 'note' && !['ai', 'inspection', 'test'].includes(a.dtype || '') ? [[tl('Edit'), () => startEdit(a)] as [string, () => void]] : []), [a.pinned ? tl('Unpin') : tl('Pin'), () => pin(a)], ...(a.kind === 'note' && !['ai', 'inspection'].includes(a.dtype || '') ? [[tl('Change type'), () => {}, false, DT.filter(x => x[0] !== 'inspection' && x[0] !== 'ai').map(x => [x[1], () => retype(a, x[0]), x[3], (a.dtype || 'note') === x[0]])] as [string, () => void, boolean, Sub]] : []), [tl('Delete entry'), () => del(a), true]]} />}</div>;
  const face = (w: { name: string; color: string }) => <span role="img" aria-label={w.name} title={w.name} style={{ width: 24, height: 24, flex: 'none', borderRadius: '50%', background: w.color, color: '#0b0b0b', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 600 }}>{w.name[0]?.toUpperCase()}</span>;
  const thumbs = (ps: { id: string; src: string; video?: boolean; audio?: boolean }[], rm?: (id: string) => void) => <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>{ps.map(x => x.audio ? <span key={x.id} style={{ display: 'flex', alignItems: 'center', gap: 4, maxWidth: '100%' }}><audio controls preload="metadata" src={x.src} aria-label={tl('Voice note')} style={{ height: 40, width: 260, maxWidth: '100%' }} />{rm && <button type="button" className="plain icon-btn" aria-label={tl('Remove voice note')} onClick={() => rm(x.id)}><Icon n="x" s={14} /></button>}</span> : <span key={x.id} style={{ position: 'relative' }}><button type="button" className="plain" aria-label={x.video ? tl('Play video') : tl('View photo')} onClick={() => nav.view(x.src, x.video, ps.filter(y => !y.audio).map(y => ({ ...y, title: f.title })))} style={{ position: 'relative', width: rm ? 72 : 44, height: rm ? 72 : 44, borderRadius: rm ? 10 : 8, overflow: 'hidden', background: 'var(--card2)', cursor: x.video ? 'pointer' : 'zoom-in', display: 'block' }}>{x.video ? <VideoThumb src={x.src} /> : <img src={x.src} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}</button>{rm && <button type="button" className="plain" aria-label={x.video ? tl('Remove video') : tl('Remove photo')} onClick={() => rm(x.id)} style={{ position: 'absolute', top: 4, right: 4, width: 20, height: 20, borderRadius: '50%', background: 'rgba(0,0,0,.7)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon n="x" s={12} /></button>}</span>)}</div>;
  const cur = DT.find(x => x[0] === dtype)!, has = !!newNote.trim() || pics.length > 0;
  // While it's a Note, suggest a type from the words; × hides it until the box is cleared (#38).
  const [noSug, setNoSug] = useState(false), st0 = dtype === 'note' && !noSug ? suggestType(newNote) : '', sug = st0 ? DT.find(x => x[0] === st0) : undefined;
  useEffect(() => { if (!newNote.trim()) setNoSug(false); }, [newNote]);
  useEffect(() => { onDraft?.(has ? newNote.trim() || tl('A photo') : ''); }, [newNote, has]);
  const box = <>
    <div onDragOver={e => e.preventDefault()} onDrop={e => { const fs = [...e.dataTransfer.files].filter(x => x.type.startsWith('image/')); if (fs.length) { e.preventDefault(); addPics(fs); } }} style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: 8, borderRadius: 14, border: '1px solid var(--line2)', background: 'var(--card2)' }}>
      <div role="radiogroup" aria-label={tl('Entry type')} className="noscroll drag-x" style={{ display: 'flex', gap: 6, overflowX: 'auto', flexWrap: narrow ? 'nowrap' : 'wrap' }}>
        {DT.filter(x => x[0] !== 'inspection' && x[0] !== 'ai').map(x => { const on = dtype === x[0]; return <button key={x[0]} type="button" role="radio" aria-checked={on} className="plain" onClick={() => setDtype(x[0])} style={{ height: 30, padding: '0 11px', borderRadius: 999, flex: 'none', display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: on ? 600 : 400, color: on ? 'var(--fg)' : 'var(--mut)', border: `1px solid ${on ? x[3] || 'var(--fg)' : 'var(--line2)'}`, background: on ? tint(x[3] || '#ffffff', '1f') : 'transparent' }}><span style={{ width: 7, height: 7, borderRadius: '50%', background: x[3] || 'var(--mut)' }} />{x[1]}</button>; })}
      </div>
      <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
        <GrowArea rows={narrow ? 6 : 1} taRef={noteRef} aria-label={tl('Add an entry')} aria-autocomplete="list"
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
          style={{ width: '100%', minWidth: 0, fontSize: 14, lineHeight: 1.5, minHeight: narrow ? 144 : 0, padding: '7px 4px', background: 'transparent', border: 0, color: 'var(--fg)' }} />
        {mentionMatch && <div id={listId} role="listbox" aria-label={tl('Matching tasks and users')}
          style={{ position: 'absolute', left: 0, right: 0, top: '100%', zIndex: 5, maxHeight: 260, overflowY: 'auto', background: 'var(--card)', border: '1px solid var(--line2)', borderRadius: 10, boxShadow: '0 8px 24px rgba(0,0,0,.3)' }}>
          {matches.length ? matches.map((match, i) => <button key={match.key} id={`${listId}-${i}`} type="button" role="option" aria-selected={selected === i} className="plain"
            onMouseDown={e => e.preventDefault()} onClick={() => chooseMention(match)}
            style={{ display: 'block', width: '100%', textAlign: 'left', padding: '8px 10px', background: selected === i ? 'var(--card2)' : undefined }}>
            <b style={{ display: 'block', overflowWrap: 'anywhere' }}>{match.label}</b><span className="mut" style={{ fontSize: 11 }}>{match.detail}</span>
          </button>) : <div className="mut" style={{ padding: '8px 10px', fontSize: 12 }}>{tl('No matching tasks or users')}</div>}
        </div>}
      </div>
      {sug && <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 6px 6px 10px', borderRadius: 10, background: tint(sug[3], '1a'), fontSize: 13 }}>
        <span aria-hidden style={{ width: 7, height: 7, flex: 'none', borderRadius: '50%', background: sug[3] }} />
        <span style={{ flex: 1 }}>{tl('This reads like a {x}', { x: sug[1] })}</span>
        <button type="button" className="btn" onClick={() => setDtype(sug[0])} style={{ height: 30, padding: '0 12px', fontSize: 12 }}>{tl('Make it a {x}', { x: sug[1] })}</button>
        <button type="button" className="plain icon-btn" aria-label={tl('Hide this suggestion')} onClick={() => setNoSug(true)} style={{ width: 30, height: 30 }}><Icon n="x" s={14} /></button>
      </div>}
      <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 6 }}>
        <span className="mut" style={{ flex: 1, fontSize: 11 }}>{narrow ? '' : tl('Grows as you type · Ctrl+Enter to add')}</span>
        {!!f.photos?.length && <div style={{ position: 'relative', flex: 'none' }}>
          <button type="button" className="plain icon-btn" title={tl('Link a photo from this task')} aria-label={tl('Link a photo from this task')} aria-expanded={linkOpen} onClick={() => setLinkOpen(!linkOpen)}><Icon n="image" s={17} /></button>
          {linkOpen && <>
            <div className="scrim" onClick={() => setLinkOpen(false)} />
            <div className="menu" role="dialog" aria-label={tl('Task photos')} style={{ right: 0, bottom: 40, width: 'min(264px, 80vw)', padding: 10, gap: 8 }}>
              <span className="label">{tl('Link a task photo')}</span>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(72px, 1fr))', gap: 6, maxHeight: 240, overflowY: 'auto' }}>
                {f.photos.map((x, i) => { const on = pics.some(y => y.id === x.id); return (
                  <button key={x.id} type="button" className="plain" aria-pressed={on} aria-label={tl('Photo {x}{x2}', { x: i + 1, x2: x.phase ? ', ' + x.phase : '' })} onClick={() => setPics(p => (on ? p.filter(y => y.id !== x.id) : [...p, { id: x.id, src: x.src }]))}
                    style={{ position: 'relative', aspectRatio: '1', borderRadius: 10, overflow: 'hidden', outline: on ? '2px solid var(--acc)' : '1px solid var(--line2)', outlineOffset: on ? -2 : -1 }}>
                    <img src={x.src} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                    {on && <span style={{ position: 'absolute', top: 4, right: 4, width: 20, height: 20, borderRadius: '50%', background: 'var(--acc)', color: 'var(--accfg)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon n="check" s={12} w={2.6} /></span>}
                  </button>); })}
              </div>
            </div>
          </>}
        </div>}
        {mans.length > 0 && <div style={{ flex: 'none' }}>
          <button type="button" className="plain icon-btn" title={tl('Refer to a manual page')} aria-label={tl('Refer to a manual page')} aria-expanded={refOpen} onClick={() => setRefOpen(!refOpen)}><Icon n="book" s={17} /></button>
          {refOpen && <>
            <div className="scrim" onClick={() => setRefOpen(false)} />
            <div className="menu" role="dialog" aria-label={tl('Manual page')} style={{ left: 0, right: 0, bottom: 40, padding: 10, gap: 8 }}>
              <span className="label">{tl('Refer to a manual page')}</span>
              <ManualSearch mans={mans} onCite={putRef} onEscape={() => setRefOpen(false)} />
            </div>
          </>}
        </div>}
        {typeof MediaRecorder !== 'undefined' && <button type="button" className="plain icon-btn" title={recSecs === null ? tl('Record a voice note') : tl('Stop recording')} aria-label={recSecs === null ? tl('Record a voice note') : tl('Stop recording')} aria-pressed={recSecs !== null} disabled={picBusy} onClick={() => void record()} style={{ flex: 'none', width: recSecs === null ? undefined : 'auto', padding: recSecs === null ? undefined : '0 10px', gap: 6, color: recSecs === null ? undefined : 'var(--down)' }}>
          {recSecs === null ? <Icon n="mic" s={17} /> : <><span style={{ width: 9, height: 9, borderRadius: 2, background: 'currentColor' }} /><span className="mono" style={{ fontSize: 12 }}>{Math.floor(recSecs / 60)}:{String(recSecs % 60).padStart(2, '0')}</span></>}
        </button>}
        <label className="plain icon-btn" title={tl('Add photos, videos or audio')} aria-label={tl('Add photos, videos or audio')} style={{ flex: 'none', cursor: picBusy ? 'wait' : 'pointer', opacity: picBusy ? 0.5 : 1 }}>
          <Icon n="camera" s={17} />
          <input type="file" accept="image/*,video/*,audio/*" multiple disabled={picBusy} onChange={e => { const fs = [...(e.target.files || [])]; e.target.value = ''; addPics(fs); }} style={{ display: 'none' }} />
        </label>
        <button type="button" className="plain" onClick={add} aria-label={tl('Add entry')} style={{ height: 34, padding: narrow ? 0 : '0 14px', width: narrow ? 34 : undefined, justifyContent: 'center', borderRadius: 999, fontSize: 13, fontWeight: 600, background: 'var(--fg)', color: 'var(--bg)', opacity: has ? 1 : 0.85, display: 'flex', alignItems: 'center', gap: 6, flex: 'none' }}>{narrow && <Icon n="plus" s={14} w={2.2} />}{!narrow && tl('Add entry')}</button>
      </div>
    </div>
    {(pics.length > 0 || picBusy) && <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginTop: -4 }}>{thumbs(pics, id => setPics(p => p.filter(x => x.id !== id)))}{picBusy && <span style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('Uploading…')}</span>}</div>}
  </>;
  const pinBox = pinned && <div style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: '10px 12px', borderRadius: 12, border: '1px solid var(--accs)', background: 'var(--accs)' }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: 'var(--acc)' }}><Icon n="pin" s={12} /><span className="mono" style={{ fontWeight: 600, textTransform: 'uppercase', letterSpacing: '.06em' }}>{tl('Pinned')}</span><span style={{ color: 'var(--mut)', flex: 1 }}>{who(pinned.by).name} · {ftime(pinned.at)}</span>
      {me.role !== 'viewer' && <button type="button" className="plain to-fg" onClick={() => pin(pinned)} style={{ fontSize: 11, color: 'var(--mut)' }}>{tl('Unpin')}</button>}</div>
    <div style={{ fontSize: 14, lineHeight: 1.5, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{body(pinned)}</div>
    {!!pinned.photos?.length && thumbs(pinned.photos)}
  </div>;
  const addBtn = narrow && me.role !== 'viewer' && <>
    <button type="button" className="btn-p" onClick={() => { setSheet(true); requestAnimationFrame(() => noteRef.current?.focus()); }} style={{ position: 'fixed', right: 16, bottom: 'calc(88px + env(safe-area-inset-bottom))', zIndex: 4, height: 44, padding: '0 18px', borderRadius: 999, fontSize: 14, boxShadow: 'var(--shadow)', display: sheet ? 'none' : 'flex', alignItems: 'center', gap: 6 }}><Icon n="plus" s={16} w={2.2} />{tl('Add update')}</button>
    {/* The sheet stays mounted when closed, so a half-written update is kept. */}
    <div onClick={() => setSheet(false)} style={{ position: 'fixed', inset: 0, zIndex: 60, background: 'rgba(0,0,0,.6)', display: sheet ? 'flex' : 'none', alignItems: 'flex-end' }}>
      <div role="dialog" aria-modal="true" aria-label={tl('Add update')} onClick={e => e.stopPropagation()} onKeyDown={e => { if (e.key === 'Escape' && !mentionMatch) { e.stopPropagation(); setSheet(false); } }} style={{ width: '100%', boxSizing: 'border-box', background: 'var(--card)', borderTop: '1px solid var(--line2)', borderRadius: '24px 24px 0 0', padding: '10px 16px calc(16px + env(safe-area-inset-bottom))', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <span aria-hidden style={{ alignSelf: 'center', width: 40, height: 4, borderRadius: 2, background: 'var(--line2)' }} />
        {box}
      </div>
    </div>
  </>;
  if (!feed) return null; // phone: Add update only shows on the Notes tab
  return <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
    {pinBox}
    {!narrow && me.role !== 'viewer' && box}
    {addBtn}
    <div className="job-feed" style={{ display: 'flex', flexDirection: 'column', paddingLeft: 18, marginTop: 4 }}>
      {groups.map(gr => {
        const a = gr[0], w = who(a.by), k = kind(a), t = DT.find(x => x[0] === k);
        if (k === 'test') return (
          <div key={a.id} id={'entry-' + a.id} style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: 6, scrollMarginTop: 80 }}>
            {node(t![3])}{head(tl('Tests'), t![3], `${w.name} · ${ftime(a.at)}`)}
            <div style={{ display: 'flex', flexDirection: 'column', borderRadius: 12, background: 'var(--card2)', padding: '2px 12px' }}>
              {gr.map((x, i) => { const tt = x.test || parseTest(x.text), v = tt.verdict && VERD[tt.verdict]; return (
                <div key={x.id} style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 70px 80px 64px', gap: 10, alignItems: 'center', padding: '8px 0', fontSize: 13, borderTop: i ? '1px solid var(--line)' : undefined }}>
                  <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{tt.what}</span><span className="mono" style={{ fontWeight: 700 }}>{tt.reading}</span><span className="mono mut" style={{ fontSize: 11 }}>{tt.spec || '—'}</span>
                  {v ? <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 999, background: v[2], color: v[1], textAlign: 'center' }}>{v[0]}</span> : <button type="button" className="plain ghost-del" onClick={() => del(x)} style={{ fontSize: 11, color: 'var(--mut)', textAlign: 'center' }}>{tl('Delete')}</button>}
                </div>); })}
            </div>
          </div>
        );
        const line = (x: Activity) => { const kept = x.photos?.filter(p => (f.photos || []).some(y => y.id === p.id)) || []; return ( // a photo removed from the task drops off its event
          <div key={x.id} style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', fontSize: 12, color: 'var(--mut)' }}>
            <span style={{ flex: 1 }} title={who(x.by).name}><span className="mono" style={{ fontSize: 11 }}>{ftime(x.at)}</span> · {body(x)}</span>
            {kept.length > 0 && <div style={{ flexBasis: '100%' }}>{thumbs(kept)}</div>}
          </div>); };
        if (k === 'event' && !showAuto) return null;
        if (k === 'event') { const on = gr.length === 1 || unfolded.has(a.id); return (
          <div key={a.id} style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: 6 }}>
            {gr.length > 1 && <button type="button" className="plain to-fg" aria-expanded={on} onClick={() => { const nx = new Set(unfolded); if (on) nx.delete(a.id); else nx.add(a.id); setUnfolded(nx); }} style={{ alignSelf: 'flex-start', minHeight: 32, display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--mut)', textAlign: 'left' }}>
              <Icon n="chevron" s={12} style={{ flex: 'none', transform: on ? undefined : 'rotate(-90deg)' }} />
              <span><b style={{ color: 'var(--fg)', fontWeight: 500 }}>{tl('{n} automatic updates', { n: gr.length })}</b>{!narrow && foldSum(gr) ? ' · ' + foldSum(gr) : ''}</span>
            </button>}
            {on && <div style={{ display: 'flex', flexDirection: 'column', gap: 6, paddingLeft: gr.length > 1 ? 20 : 0 }}>{gr.map(line)}</div>}
          </div>); }
        const color = t![3] || w.color;
        return (
          <div key={a.id} id={'entry-' + a.id} style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: 4, scrollMarginTop: 80 }}>
            {node(color, false)}{head(t![1], k === 'note' ? 'var(--mut)' : color, ftime(a.at), a)}
            {editingNote === a.id ? <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
              <textarea autoFocus aria-label={tl('Edit note')} rows={3} value={editDraft} onChange={e => setEditDraft(e.target.value)} style={{ width: '100%', boxSizing: 'border-box', resize: 'vertical', padding: 9, borderRadius: 9, border: '1px solid var(--line2)', background: 'var(--card2)', color: 'var(--fg)', font: 'inherit', fontSize: 14, lineHeight: 1.5 }} />
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn-p" onClick={() => saveEdit(a)} disabled={!editDraft.trim()} style={{ height: 30, padding: '0 12px', fontSize: 12 }}>{tl('Save')}</button>
                <button type="button" className="btn" onClick={() => { setEditingNote(''); setEditDraft(''); }} style={{ height: 30, padding: '0 12px', fontSize: 12 }}>{tl('Cancel')}</button>
              </div>
            </div> : <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}><div style={{ flex: 1, minWidth: 0, fontSize: 14, lineHeight: 1.5, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{body(a)}</div>{many && face(w)}</div>}
            {k === 'note' && !!a.editHistory?.length && <>
              <button type="button" className="plain" aria-expanded={historyOpen === a.id} onClick={() => setHistoryOpen(historyOpen === a.id ? '' : a.id)} style={{ alignSelf: 'flex-start', fontSize: 11, color: 'var(--mut)', textDecoration: 'underline', textUnderlineOffset: 2 }}>{historyOpen === a.id ? tl('Hide edit history') : tl('Edit history')}</button>
              {historyOpen === a.id && <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '9px 11px', borderRadius: 10, background: 'var(--card2)' }}>
                {[...a.editHistory].reverse().map((entry, index) => <div key={index} style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                  <span className="mono" style={{ fontSize: 10, color: 'var(--mut)' }}>{who(entry.editedBy).name} · {ftime(entry.editedAt)}</span>
                  <div style={{ fontSize: 12, lineHeight: 1.5, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{body({ ...a, text: entry.text })}</div>
                </div>)}
              </div>}
            </>}
            {!!a.chat?.length && <>
              <button type="button" className="plain" aria-expanded={chatOpen === a.id} onClick={() => setChatOpen(chatOpen === a.id ? '' : a.id)} style={{ alignSelf: 'flex-start', fontSize: 12, color: 'var(--acc)' }}>{chatOpen === a.id ? tl('Hide chat') : tl('View chat · {length} message{x}', { length: a.chat.length, x: a.chat.length === 1 ? '' : 's' })}</button>
              {chatOpen === a.id && <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '10px 12px', borderRadius: 12, background: 'var(--card2)' }}>
                {a.chat.map((m, i) => <div key={i} style={{ fontSize: 13, lineHeight: 1.5, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}><span className="mono" style={{ fontSize: 10, fontWeight: 600, letterSpacing: '.06em', textTransform: 'uppercase', color: m.role === 'ai' ? color : 'var(--mut)' }}>{m.role === 'ai' ? 'AI' : w.name}</span><div>{m.text}</div></div>)}
              </div>}
            </>}
            {!!a.photos?.length && thumbs(a.photos)}
          </div>
        );
      })}
      {autoN > 0 && <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: 'var(--mut)', minHeight: 40 }}>
        <span style={{ flex: 1 }}>{showAuto ? '' : autoN === 1 ? tl('1 automatic update hidden') : tl('{n} automatic updates hidden', { n: autoN })}</span>
        <button type="button" className="plain to-fg" onClick={() => setShowAuto(!showAuto)} style={{ height: 32, padding: '0 8px', fontSize: 13, color: 'var(--fg)' }}>{showAuto ? tl('Hide automatic updates') : tl('Show')}</button>
      </div>}
      <div style={{ position: 'relative', display: 'flex', gap: 10, alignItems: 'center', fontSize: 12, color: 'var(--mut)' }}>
        <span style={{ position: 'absolute', left: -18, top: 17, width: 8, height: 8, borderRadius: '50%', background: creator.color }} />
        <span style={{ flex: 1 }}><b style={{ color: 'var(--fg)', fontWeight: 500 }}>{creator.name}</b> · {f.id ? (created ? created.text.replace('Task created', 'Created task') : tl('Created this task')) : tl('Creating this task')}</span>
        <span className="mono" style={{ fontSize: 10 }}>{f.createdAt || created ? ftime(f.createdAt || created!.at) : f.id ? tl('before tracking') : 'now'}</span>
      </div>
    </div>
  </div>;
}

const pillBox = { position: 'relative' as const, height: 36, padding: '0 12px', borderRadius: 999, display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 13, fontWeight: 500, whiteSpace: 'nowrap' as const, cursor: 'pointer' };
/** A pill that opens a native select: keeps keyboard and screen-reader support for free. */
function Pill({ label, value, opts, onPick, fg, bg, dot, icon, line, title, children }: { title?: string; label: string; value: string; opts: [string, string][]; onPick: (v: string) => void; fg?: string; bg?: string; dot?: string; icon?: ReactNode; line?: boolean; children: ReactNode }) {
  return (
    <label className="hov" title={title} style={{ ...pillBox, color: fg || 'var(--fg)', background: line ? 'transparent' : bg || 'var(--card2)', border: line ? '1px solid var(--line2)' : undefined, paddingLeft: line && icon ? 5 : 12 }}>
      {dot && <span style={{ width: 7, height: 7, borderRadius: '50%', background: dot }} />}{icon}{children}<Icon n="chevron" s={13} style={{ opacity: 0.6 }} />
      <select aria-label={label} value={value} onChange={e => onPick(e.target.value)} style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer' }}>{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
    </label>
  );
}

/** The summary before an inspection is logged (8f): what passed, what failed, and what finishing does. */
function FinishInspection({ title, date, items, next, onBack, onFinish }: { title: string; date: string; items: CheckItem[]; next?: Reminder; onBack: () => void; onFinish: () => void }) {
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); onBack(); } }; window.addEventListener('keydown', h, true); return () => window.removeEventListener('keydown', h, true); }, [onBack]);
  const fails = items.filter(x => x.result === 'fail'), pass = items.length - fails.length, name = (x: CheckItem) => x.label + (x.note?.trim() ? ': ' + x.note.trim() : '');
  const nextDue = next && (next.repeatDays || next.repeatDist) ? [next.repeatDays ? sdate(nextDue0(next, date)) : ''].filter(Boolean).join('') : '';
  const tile = (n: number, l: string, c: string, bg: string) => <div style={{ flex: 1, borderRadius: 16, padding: 16, background: bg }}><div className="mono" style={{ fontSize: 28, fontWeight: 700, color: c }}>{n}</div><div style={{ fontSize: 13, color: c }}>{l}</div></div>;
  const step = (ic: IconName, c: string, text: ReactNode) => <div style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 14 }}><span style={{ width: 26, height: 26, flex: 'none', borderRadius: '50%', background: tint(c, '22'), color: c, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon n={ic} s={13} /></span><span>{text}</span></div>;
  return (
    <div onClick={onBack} style={{ position: 'fixed', inset: 0, zIndex: 70, background: 'rgba(0,0,0,.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div role="dialog" aria-modal="true" aria-label={tl('Finish inspection')} onClick={e => e.stopPropagation()} style={{ width: 'min(440px,100%)', maxHeight: '90vh', overflow: 'auto', background: 'var(--card)', border: '1px solid var(--line2)', borderRadius: 22, padding: 22, display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div><div className="mono mut" style={{ fontSize: 11 }}>{title} · {sdate(date)}</div><div style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 28 }}>{tl('Finish inspection')}</div></div>
        <div style={{ display: 'flex', gap: 10 }}>{tile(pass, 'passed', 'var(--up)', 'rgba(63,207,142,.12)')}{tile(fails.length, 'failed', 'var(--down)', 'rgba(242,104,95,.12)')}</div>
        {fails.length > 0 && <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}><span className="label">{tl('Failed')}</span>
          {fails.map(x => <div key={x.id} style={{ border: '1px solid rgba(242,104,95,.45)', borderRadius: 12, padding: '10px 14px' }}><div style={{ fontWeight: 600 }}>{x.label}</div>{x.note?.trim() && <div style={{ fontSize: 13, color: 'var(--down)' }}>{x.note.trim()}</div>}</div>)}</div>}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}><span className="label">{tl('When you finish')}</span>
          {step('clipboard', '#c9d65b', <>{tl('Logged to')} <b>{tl('History')}</b>{fails.length ? tl(' with {length} failed item{x}', { length: fails.length, x: fails.length > 1 ? 's' : '' }) : ''}</>)}
          {fails.map(x => <div key={x.id}>{step('plus', '#f2685f', <>{tl('New card in Maintenance:')} <b>{name(x)}</b></>)}</div>)}
          {nextDue && step('arrow', '#8d9099', <>{tl('Next check due')} <b>{nextDue}</b></>)}
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button type="button" className="btn" onClick={onBack} style={{ flex: 1, justifyContent: 'center', height: 44, boxSizing: 'border-box' }}>{tl('Back')}</button>
          <button type="button" className="btn-p" onClick={onFinish} autoFocus style={{ flex: 1, justifyContent: 'center', height: 44 }}>{tl('Finish and log')}</button>
        </div>
      </div>
    </div>
  );
}
/** "2× Copper washer", "4.5 L Engine oil". */
const partLabel = (p: Part) => (p.unit ? `${+p.qty} ${p.unit} ${p.name}` : +p.qty > 1 ? `${+p.qty}× ${p.name}` : p.name);
/** The part a step uses; single-use parts in the warning colour. */
function PartChip({ p, narrow, onRemove }: { p: Part; narrow: boolean; onRemove?: () => void }) {
  const text = partLabel(p) + (p.single ? ' · ' + tl('single use') : '');
  return <span title={text} style={{ flex: 'none', maxWidth: narrow ? 150 : 240, display: 'flex', alignItems: 'center', height: 26, paddingLeft: 8, paddingRight: onRemove ? 0 : 8, borderRadius: 6, fontSize: 12, background: p.single ? 'color-mix(in srgb, var(--warn) 14%, transparent)' : 'var(--card)', color: p.single ? 'var(--warn)' : 'var(--mut)' }}>
    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{text}</span>
    {onRemove && <button type="button" className="plain" aria-label={tl('Remove part {name}', { name: p.name })} title={tl('Remove part')} onClick={onRemove} style={{ width: 26, height: 26, flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'inherit' }}><Icon n="x" s={11} w={2.4} /></button>}
  </span>;
}
const nextDue0 = (r: Reminder, date: string) => rollReminder(r, date, 0).dueDate || date;

function CardDialog({ d, set, calc, store, me, nav, narrow, close, done, dirty }: P<Extract<Dlg, { kind: 'card' }>>) {
  const g = calc.g, f = d.form, vid = d.vid, cid = f.id || f.pid!;
  const [pm, setPm] = useState<PM | null>(null);
  const [newLinkOpen, setNewLinkOpen] = useState(false), [newLinkTo, setNewLinkTo] = useState(''), [newLinkKind, setNewLinkKind] = useState<LinkKind>('blockedBy');
  const [draftLinks, setDraftLinks] = useState<{ to: string; kind: LinkKind }[]>([]);
  const [askAI, setAskAI] = useState(false), [sharing, setSharing] = useState(false);
  const up = (p: Partial<CardForm>) => set({ ...d, form: { ...f, ...p } });
  const ps = g.parts.filter(p => p.cardId === cid), ptot = partsTotal(g, cid), lb = +f.labour || 0;
  const users = people(g);
  const who = (id?: string | null) => person(g, id) || { name: tl('Someone'), color: '#8d9099' };
  // Changes to an existing task's activity are saved straight away, like parts.
  const patchCard = (p: Pick<Partial<CardForm>, 'activity' | 'photos' | 'files' | 'fault' | 'summary'>) => {
    up(p);
    if (f.id) store.update(g2 => { const b = structuredClone(g2.boards[vid]); (Object.keys(b) as (keyof typeof b)[]).forEach(k => { b[k] = b[k].map(x => (x.id === f.id ? { ...x, ...p } : x)); }); const g3 = { ...g2, boards: { ...g2.boards, [vid]: b } }; return p.activity ? linkBack(g3, f.id!, p.activity.map(a => a.text).join('\n'), me.id) : g3; });
  };
  const patchActivity = (activity: CardForm['activity']) => patchCard({ activity });
  // A Summary line's date opens its entry in the notes; one from a linked job opens that job.
  const jump = (id: string) => {
    if (!f.activity.some(a => a.id === id)) { const t = tasks(g).find(x => (x.task.activity || []).some(a => a.id === id)); if (t) nav.open({ kind: 'card', vid: t.vid, form: cardForm(t.task, t.col, t.i) }); return; }
    if (narrow) setMtab('diag');
    requestAnimationFrame(() => document.getElementById('entry-' + id)?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
  };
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
    const fields = Object.fromEntries(acts.filter(a => a.k === 'field').map(a => [a.field!, a.text])) as Partial<Pick<Task, 'priority' | 'drive' | 'effort'>>;
    const put = <T extends { activity?: Activity[]; checklist?: CardForm['checklist'] }>(x: T): T => ({ ...x, ...fields, activity: [...(x.activity || []), ...notes, ...(acts.length ? [ev(sets.length ? (acts.length - sets.length === 1 ? tx('Replaced the steps and applied 1 other change suggested by AI') : tx('Replaced the steps and applied {n} other changes suggested by AI', { n: acts.length - sets.length })) : acts.length === 1 ? tx('Added 1 change suggested by AI') : tx('Added {n} changes suggested by AI', { n: acts.length }), me.id)] : [])], ...(adds.length || sets.length ? { checklist: stepsOf(x.checklist?.length ? x.checklist : cl) } : {}) });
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
    store.update(g2 => track({ ...g2, reminders: [...g2.reminders, r] }, me.id, vid, tx('saved "{title}" as a template', { title: r.title })));
    nav.say(tl('Saved “{title}” as a template. Start it from New task or Reminders, under Saved jobs.', { title: r.title }));
  };
  // A new reminder filled in from this task (title, description, priority, labour, checklist or parts), to set when it's due.
  const asReminder = () => {
    if (dirty && f.title.trim()) store.update(g2 => saveCard(g2, vid, f, me.id, calc.TODAY));
    nav.open({ kind: 'reminder', vid, form: remFormFromTask(g, vid, { title: f.title, note: f.note, priority: f.priority, lane: f.lane, checklist: f.checklist, labour: +f.labour || 0 }, cid) });
  };
  const [photoBusy, setPhotoBusy] = useState(''), [dups, setDups] = useState<string[]>([]), photos = f.photos || [];
  const [receipt, setReceipt] = useState<ReceiptItem[] | null>(null);
  const [receiptBusy, setReceiptBusy] = useState(false);
  const importReceipt = async (file: File, attached = false) => {
    if (receiptBusy) return;
    setReceiptBusy(true);
    try {
      if (!attached) { const ref = await upload(file); patchCard({ files: [...(f.files || []), ref], activity: [...f.activity, ev(tx('Attached receipt'), me.id)] }); }
      const items = await receiptItems(file, g.ai?.enabled ? store.ai : undefined);
      setReceipt(items);
    } catch (e) { nav.ask({ title: tl('Receipt import'), body: (e as Error).message, label: 'OK', fn: () => {} }); }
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
    addEvent(items.length === 1 ? tx('Added 1 part suggested by AI') : tx('Added {n} parts suggested by AI', { n: items.length }));
  };
  const acceptReceipt = () => {
    const items = (receipt || []).filter(x => x.selected && x.name.trim() && Number.isFinite(x.cost) && x.cost >= 0 && Number.isFinite(x.qty) && x.qty >= 1);
    store.update(g2 => ({ ...g2, parts: [...g2.parts, ...items.map(x => ({ id: uid(), vid, cardId: cid, partNo: '', vendor: '', by: me.id, at: new Date().toISOString(), name: x.name.trim(), url: '', cost: x.cost, qty: x.qty, status: 'Ordered' as const }))] }));
    if (items.length) addEvent(tx('Imported {length} receipt items', { length: items.length }));
    setReceipt(null);
  };
  const addPhotos = async (files: File[]) => {
    if (!files.length || photoBusy) return;
    setPhotoBusy(tl('Uploading…'));
    const addedPhotos: NonNullable<CardForm['photos']> = [], addedFiles: NonNullable<CardForm['files']> = [];
    const errors: string[] = [], dupNotes: string[] = [];
    try {
      for (const fl of files) {
        try {
          if (/^image\/(jpeg|png|webp|gif|heic|heif)$/i.test(fl.type)) {
            const { photo, note } = await placePhoto(g, vid, fl, [...photos, ...addedPhotos], () => upload(fl, 1400), new Date().toISOString());
            if (photo) addedPhotos.push(photo);
            if (note) dupNotes.push(note);
            continue;
          }
          const r = await upload(fl, 1400);
          if (['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(r.type)) addedPhotos.push({ id: r.id, src: r.src });
          else addedFiles.push(r);
        } catch (e) { errors.push(fl.name + ': ' + (e as Error).message); }
      }
      const n = addedPhotos.length + addedFiles.length;
      if (n) patchCard({ photos: [...photos, ...addedPhotos], files: [...(f.files || []), ...addedFiles], activity: [...f.activity, { ...ev(n === 1 ? tx('Added a photo or attachment') : tx('Added {n} photos and attachments', { n }), me.id), ...(addedPhotos.length ? { photos: addedPhotos.map(x => ({ id: x.id, src: x.src })) } : {}) }] });
      setDups(dupNotes);
      if (errors.length) nav.ask({ title: tl('Some files could not be added'), body: errors.join('; '), label: 'OK', fn: () => {} });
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
    let g2 = saveCard(g, vid, { ...f, checklist: cl.length ? cl : f.checklist, col: f.origCol && f.origCol !== 'done' ? f.origCol : 'backlog' }, me.id, calc.TODAY);
    for (const link of draftLinks) g2 = setLink(g2, cid, link.to, link.kind, me.id);
    const t = Object.values(g2.boards[vid]).flat().find(x => x.id === cid)!;
    store.update(() => g2);
    const v = g2.vehicles.find(x => x.id === vid)!;
    nav.open({ kind: 'record', vid, form: logForm(g2, vid, t, calc.stats(v).odo, calc.TODAY) });
  };
  const save = () => { if (!f.title.trim()) return; if (f.col === 'done' && f.origCol !== 'done') return logIt(); store.update(g2 => { let next = saveCard(g2, vid, f, me.id, calc.TODAY); for (const link of draftLinks) next = setLink(next, cid, link.to, link.kind, me.id); return next; }); done(); };
  const savePm = (e: FormEvent) => {
    e.preventDefault(); e.stopPropagation(); if (!pm || !pm.name.trim()) return;
    const cost = pm.kind !== 'part', data = { name: pm.name.trim(), partNo: cost ? '' : pm.partNo.trim(), url: pm.url.trim(), cost: +pm.cost || 0, qty: cost ? 1 : toQty(pm.qty), unit: cost ? undefined : pm.unit || undefined, status: cost ? 'Installed' as const : pm.status, kind: kindToSave(pm.kind, pm.name.trim()), single: cost ? undefined : pm.single || undefined };
    store.update(g2 => ({ ...g2, parts: pm.id ? g2.parts.map(x => (x.id === pm.id ? { ...x, ...data } : x)) : [...g2.parts, { id: uid(), vid, cardId: cid, vendor: '', by: me.id, at: new Date().toISOString(), ...data }] }));
    addEvent(pm.id ? (cost ? tx('Edited {kind} cost “{name}”', { kind: pm.kind, name: data.name }) : tx('Edited part “{name}”', { name: data.name })) : cost ? tx('Added {kind} cost “{name}”', { kind: pm.kind, name: data.name }) : tx('Added part “{name}” to the parts list', { name: data.name }));
    setPm(null);
  };
  const setStatus = (id: string, nx: PM['status'], name: string) => {
    const r = setPartStatus(g, id, nx, me.id);
    store.update(() => r.g);
    if (!f.id) { addEvent(tx('Marked “{name}” as {status}', { name, status: nx.toLowerCase() })); return; }
    // Keep the dialog's copy of the task in step with the events setPartStatus added on the board.
    const onBoard = Object.values(r.g.boards[vid]).flat().find(x => x.id === f.id)?.activity || [];
    const activity = [...f.activity, ...onBoard.filter(a => !f.activity.some(x => x.id === a.id))].sort((a, b) => a.at.localeCompare(b.at));
    up({ activity, ...(r.moved ? { col: 'parts' as const, origCol: 'parts' as const, origIdx: 0 } : r.ready ? { col: 'backlog' as const, origCol: 'backlog' as const, origIdx: 0 } : {}) });
  };
  const needN = ps.filter(p => p.status === 'Needed' && !isCost(p)).length;
  const listPicks = [
    ...g.parts.filter(p => p.vid === vid && !p.cardId && !p.recId && !isCost(p) && !['Installed', 'Not used', 'Sold'].includes(p.status)).map(p => ({ value: 'p:' + p.id, label: p.name || tl('Untitled part'), detail: [p.partNo, p.vendor, tl(p.status)].filter(Boolean).join(' · ') })),
    ...(g.shelf || []).filter(x => x.qty >= 1).map(x => ({ value: 's:' + x.id, label: x.name, detail: [x.partNo, tl('Spare'), tl('{n} on hand', { n: x.qty })].filter(Boolean).join(' · ') })),
  ];
  const addFromList = (v: string) => {
    const hit = listPicks.find(x => x.value === v); if (!hit) return;
    store.update(g2 => addToTask(g2, vid, cid, v[0] === 'p' ? { part: v.slice(2) } : { spare: v.slice(2) }, me.id));
    addEvent(tx('Added part “{name}” to the parts list', { name: hit.label }));
  };
  const loose = f.col === 'done' ? [] : g.parts.filter(p => listPicks.some(x => x.value === 'p:' + p.id) && looksLike(p, f.title + ' ' + f.note));
  const [unticked, setUnticked] = useState<string[]>([]);
  const repair = laneOf({ type: f.type, lane: f.lane } as Task) === 'repairs';
  const T = calc.TODAY, short = (d: string) => sdate(d);
  const veh = g.vehicles.find(x => x.id === vid)!, odoNow = calc.stats(veh).odo;
  const rem = onBoard?.scheduleId ? g.reminders.find(r => r.id === onBoard.scheduleId) : undefined, ri = rem && !rem.done ? calc.remInfo(rem, odoNow) : undefined;
  const src = onBoard?.sourceInspectionId ? g.records.find(r => r.id === onBoard.sourceInspectionId) : undefined;
  const snoozed = !!onBoard?.snoozedUntil && onBoard.snoozedUntil > T;
  const dueSt = f.col !== 'backlog' || snoozed ? '' : ri ? (ri.rank === 0 ? tl('Overdue · {replace}', { replace: ri.short.replace(/ overdue| over/, '') }) : ri.rank === 1 ? tl('Due · {short}', { short: ri.short }) : '') : src ? tl('Due') : '';
  // When the schedule was last done: the newest history entry for it (with its odometer), else the reminder's own date.
  const lastRec = rem ? remHistory(g, rem)[0] : undefined, lastDate = lastRec?.date || rem?.lastDone || '';
  const lastDone = lastDate ? [lastRec && +lastRec.odo > 0 ? calc.dist(+lastRec.odo) : '', fdate(lastDate)].filter(Boolean).join(' · ') : '';
  const every = rem ? [rem.repeatDays ? fmtEvery(+rem.repeatDays) : rem.repeatMonths ? fmtMonths(+rem.repeatMonths) : '', rem.repeatDist ? `${(+rem.repeatDist).toLocaleString(locale())} ${calc.u}` : ''].filter(Boolean).join(' or ') : '';
  const lane = f.lane || laneOf({ type: f.type } as Task), laneC = LANES.find(l => l[0] === lane)![3];
  const remCl = useState(() => (rem?.checklist || []).filter(Boolean).map(label => ({ id: uid(), label, result: null } as CheckItem)))[0];
  const cl = f.checklist?.length ? f.checklist : f.origCol !== 'done' ? remCl : [], insp = cl.length > 0;
  // A pass/fail check (inspection) or a service's steps, ticked off as you go.
  const steps = insp && !rem?.isCheck && f.type !== 'Inspection', pf = insp && !steps; // pf: a pass/fail inspection, which keeps its own layout
  const [title0] = useState(f.title), [editTitle, setEditTitle] = useState(!f.id);
  const [ww0, setWw0] = useState<{ note: string; fault?: Fault } | null>(null); // What's wrong as it was, while editing it
  const [io, setIo] = useState({ odo: String(odoNow), date: T }), [finishing, setFinishing] = useState(false);
  // Phone: the task is full screen with Details / Parts / Diagnosis tabs and its two likely next moves at the bottom.
  const [mtab, setMtab] = useState<'details' | 'parts' | 'check' | 'diag' | 'photos' | 'manual' | 'summary'>('diag'), showT = (k: typeof mtab) => !narrow || pf || k === mtab;
  // Desktop: the left side's tabs. Diagnosis is always open on the right.
  const [ltab, setLtab] = useState<'parts' | 'check' | 'photos' | 'manual' | 'summary'>(f.summary && f.id && !pf ? 'summary' : steps ? 'check' : 'parts'), onL = (k: typeof ltab) => narrow || ltab === k;
  const [hist, setHist] = useState(false), [back, setBack] = useState({ date: '', odo: '', err: '' });
  // The prefilled reading is the current one, so it only warns once changed.
  const ioc = io.odo === String(odoNow) ? { kind: '' as const, text: '' } : odoCheck(g, vid, io.odo, io.date || T, { u: calc.u, perDay: calc.kmPerDay(vid) });
  const boc = back.date ? odoCheck(g, vid, back.odo, back.date, { u: calc.u, perDay: calc.kmPerDay(vid) }) : { kind: '' as const, text: '' };
  const [look, setLook] = useState(false), [cite, setCite] = useState<{ label: string; n: number }>(), mans = veh.manuals || [];
  const [pickStep, setPickStep] = useState(''), [specFor, setSpecFor] = useState(''), [partFor, setPartFor] = useState(''); // the step whose manual page, spec or part is being picked
  // #45: open sub-tasks and blocking jobs on this car, shown with this job's steps when switched on.
  const linked = f.id && !pf && f.origCol !== 'done' ? linkedSteps(g, f.id, vid) : [], [combo, setCombo] = useState(false), both = combo && linked.length > 0;
  const stepParts = ps.filter(p => !isCost(p));
  // Manual pages this job cites, in its notes, description and steps, for the Manual tab.
  const cited = (() => {
    const m = new Map<string, { label: string; href: string; notes: number; steps: number[] }>();
    const put = (text: string, step?: number) => manualRefs(text, mans).forEach(r => { const k = r.manual.id + ':' + r.page, x = m.get(k) || { label: `${manualName(r.manual)} p.${r.page}`, href: r.href, notes: 0, steps: [] }; if (step) x.steps.push(step); else x.notes++; m.set(k, x); });
    f.activity.forEach(a => { if (a.kind === 'note') put(a.text); }); put(f.note);
    cl.forEach((x, i) => { if (x.page) put(x.page, i + 1); });
    return [...m.values()];
  })();
  const [wbAdd, setWbAdd] = useState<string[]>([]), [wb, setWb] = useState(false), drawOn = (src: string) => { setWbAdd([src]); setWb(true); };
  // The whiteboard opens full screen; a new task needs saving first, since the drawing is stored against it.
  const wbBtn = <button type="button" className="plain to-fg" disabled={!f.id} title={f.id ? tl('Open the whiteboard full screen') : tl('Add the task first, then draw on its whiteboard')} onClick={() => setWb(true)} style={{ marginLeft: 'auto', flex: 'none', height: 32, alignSelf: 'center', padding: '0 12px', borderRadius: 999, border: '1px solid var(--line2)', fontSize: 13, display: 'flex', alignItems: 'center', gap: 6, color: 'var(--mut)', opacity: f.id ? 1 : 0.5, ...(narrow ? { width: 32, padding: 0, justifyContent: 'center' } : {}) }} aria-label={tl('Whiteboard')}><Icon n="whiteboard" s={13} />{!narrow && <span className="tab-x-label">{tl('Whiteboard')}</span>}</button>; // phone: icon only, so it fits beside the four tabs
  const job = !!f.id && f.origCol !== 'done' && !pf; // an open task: Update and Complete in the footer
  const [confirm, setConfirm] = useState(''); // '' closed; ' ' open; otherwise the odometer problem
  const delTask = () => nav.ask({ title: tl('Delete this task?'), body: tl('“{x}” and its photos and notes will be removed from the board. Service history is not affected.', { x: f.title || tl('Untitled') }), label: tl('Delete task'), fn: () => { store.update(g2 => track(deleteCard(g2, vid, f.id!), me.id, vid, tx('deleted task "{title}"', { title: f.title || 'Untitled' }), f.id)); close(); } });
  // An entry typed but not added: ask before closing throws it away. Skipped while another confirm is up (its own Escape closes it).
  const draft = useRef('');
  // What Update job saves (notes, parts and photos save as they're added): the footer says whether any of it is unsaved (#36).
  const keyOf = (x: CardForm) => JSON.stringify([x.title, x.type, x.priority, x.labour, x.drive, x.effort, x.note, x.assignee, x.due, x.lane, x.checklist, x.col, x.notMine]);
  const savedAs = useRef(keyOf(f)), unsaved = keyOf(f) !== savedAs.current;
  // Autosave: an open job saves about a second after the last change. Update job saves and closes; finishing still goes through Complete job.
  const autoOk = job && !!f.title.trim() && f.col !== 'done' && me.role !== 'viewer';
  // Undo: for 10 seconds after an autosave the footer offers to put back what it stored (the form as it was, and the stored job).
  const savedForm = useRef(f), [undo, setUndo] = useState<{ snap: SaveSnap; form: CardForm; what: string } | null>(null), [undone, setUndone] = useState('');
  const FL: [keyof CardForm, string][] = [['title', tl('title')], ['type', tl('area')], ['priority', tl('priority')], ['labour', tl('labour')], ['drive', tl('driving limit')], ['effort', tl('effort')], ['note', tl('description')], ['assignee', tl('assignee')], ['due', tl('target date')], ['lane', tl('lane')], ['checklist', tl('steps')], ['col', tl('status')], ['notMine', tl('not my cost')]];
  useEffect(() => {
    setUndo(null);
    if (!autoOk || !unsaved) return;
    const t = window.setTimeout(() => {
      const snap = snapSave(g, vid, f.id!), was = savedForm.current, what = FL.filter(([k]) => JSON.stringify(was[k] ?? '') !== JSON.stringify(f[k] ?? '')).map(x => x[1]).join(', ');
      store.update(g2 => saveCard(g2, vid, f, me.id, calc.TODAY)); savedAs.current = keyOf(f); savedForm.current = f;
      if (snap) setUndo({ snap, form: was, what });
    }, 1000);
    return () => window.clearTimeout(t);
  }, [keyOf(f), autoOk]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!undo) return; const t = window.setTimeout(() => setUndo(null), 10000); return () => window.clearTimeout(t); }, [undo]);
  useEffect(() => { if (!undone) return; const t = window.setTimeout(() => setUndone(''), 4000); return () => window.clearTimeout(t); }, [undone]);
  const undoIt = () => {
    if (!undo || !f.id) return;
    const { snap, form: was, what } = undo, keep = new Set((snap.task.activity || []).map(a => a.id));
    store.update(g2 => undoSave(g2, vid, f.id!, snap, me.id));
    savedAs.current = keyOf(was); savedForm.current = was;
    up({ ...Object.fromEntries(FL.map(([k]) => [k, was[k]])), activity: f.activity.filter(a => keep.has(a.id) || !(a.kind === 'event' && a.by === me.id && Date.parse(a.at || '') >= snap.at - 1000)).map(a => (a.kind === 'event' ? (snap.task.activity || []).find(x => x.id === a.id) || a : a)) });
    setUndo(null); setUndone(what);
  };
  // Keep the open feed in step with what autosave (and grouping) stored, so later note edits don't write an old feed back.
  useEffect(() => {
    const st = f.id ? tasks(g).find(x => x.task.id === f.id)?.task.activity : null; if (!st) return;
    const m = new Map(f.activity.map(a => [a.id, a])); let ch = false;
    st.forEach(a => { if (m.get(a.id)?.text !== a.text) { m.set(a.id, a); ch = true; } });
    if (ch) up({ activity: [...m.values()].sort((a, b) => (a.at || '').localeCompare(b.at || '')) });
  }, [g]); // eslint-disable-line react-hooks/exhaustive-deps
  const guard = (go: () => void) => () => {
    if (!draft.current) return go();
    if (document.querySelector('[role=alertdialog]')) return;
    const t = draft.current;
    nav.ask({ title: tl('Discard this note?'), body: tl('“{x}” hasn’t been added to the job.', { x: t.length > 60 ? t.slice(0, 57) + '…' : t }), label: tl('Discard'), cancel: tl('Keep writing'), fn: go });
  };
  // An open job: ×, Escape and clicking outside all keep what's unsaved. A new task: × saves, Escape discards.
  const closeX = guard(() => ((f.id ? unsaved : dirty) && f.title.trim() ? save() : close())), leave = f.id ? closeX : guard(close);
  const setItem = (id: string, p: Partial<CheckItem>) => up({ checklist: cl.map(x => (x.id === id ? { ...x, ...p } : x)) });
  const finishIt = () => {
    const g2 = saveCard(g, vid, { ...f, checklist: cl, col: f.origCol && f.origCol !== 'done' ? f.origCol : 'backlog' }, me.id, T), t = Object.values(g2.boards[vid]).flat().find(x => x.id === cid)!;
    // Parts to ask about: finish in Log service, which asks.
    const lf = { ...logForm(g2, vid, t, odoNow, T), odo: io.odo, date: io.date || T };
    if (partsToSettle(g2, vid, lf).length) { store.update(() => g2); nav.open({ kind: 'record', vid, form: lf }); return; }
    const r = saveRecord(g2, vid, { ...logForm(g2, vid, t, odoNow, T), odo: io.odo, date: io.date || T }, me.id, T);
    if ('odoErr' in r) { setConfirm(r.odoErr); return; }
    store.update(() => r.g); done();
  };

  // Labour is now added as a part; the row only stays for tasks saved with labour so that cost can still be edited.
  const [oldLabour] = useState(() => lb > 0);
  const dueIn = f.due ? days(calc.TODAY, f.due) : null;
  const dateRef = useRef<HTMLInputElement>(null);
  const drive = f.drive || 'N/A', dc = DRIVE[drive].color, tc = TCOL[f.type] || 'var(--mut)';
  const added = f.createdAt ? new Date(f.createdAt).toLocaleDateString(locale(), { day: 'numeric', month: 'short' }) : '';
  const carName = veh.nickname || veh.model, num = tnum(onBoard || {});
  const kicker = rem ? [carName, rem.title, every ? '↻ every ' + every : ''].filter(Boolean).join(' · ')
    : src ? [carName, tl('Raised by {title}', { title: src.title }), short(src.date)].filter(Boolean).join(' · ') : f.id ? [carName, f.createdBy ? tl('Added by {x}', { x: f.createdBy === me.id ? tl('You') : who(f.createdBy).name }) : '', added].filter(Boolean).join(' · ') : tl('New task');
  // Scrolled down, the header shrinks to the title, chips and cost; back near the top it grows again (the gap stops it flickering at the edge).
  const [compact, setCompact] = useState(false), [more, setMore] = useState(false), [linking, setLinking] = useState(false);
  // When the chips don't fit, priority and effort shorten to P and E with their colour, and the driving limit to its icon. tightAt: the width they stopped fitting at.
  // The small (scrolled) header keeps worded chips while the title still gets 240px beside them; cTightAt works like tightAt.
  const chipRow = useRef<HTMLDivElement>(null), cRow = useRef<HTMLSpanElement>(null), [tightAt, setTightAt] = useState(0), [cTightAt, setCTightAt] = useState(0), tight = (compact ? cTightAt > 0 : tightAt > 0) && !narrow;
  useLayoutEffect(() => {
    const row = compact ? cRow.current?.parentElement : chipRow.current; if (!row) return;
    const check = () => {
      const w = row.clientWidth;
      if (compact) { if (cTightAt) { if (w > cTightAt) setCTightAt(0); } else if (w - cRow.current!.offsetWidth < 240) setCTightAt(w); return; }
      if (tightAt) { if (w > tightAt) setTightAt(0); return; }
      if (row.scrollWidth > w + 1) setTightAt(w);
    };
    check(); const ro = new ResizeObserver(check); ro.observe(row); return () => ro.disconnect();
  });
  const onScroll = (e: React.UIEvent) => { const y = (e.target as HTMLElement).scrollTop; if (y > 40 && !compact) setCompact(true); else if (y < 8 && compact) setCompact(false); };
  const statusPill = <Pill label={tl('Status')} value={f.col} onPick={v => up({ col: v as CardForm['col'] })} line={!narrow} opts={COLS.map(([k, l]) => [k, l])} dot={dueSt ? 'var(--down)' : COLS.find(c => c[0] === f.col)![2]} fg={dueSt ? 'var(--down)' : undefined}>{dueSt || COLNAME[f.col]}</Pill>;
  const drivePill = !pf && !rem && <Pill label={tl('Until this is fixed, the car is good for')} value={drive} onPick={v => up({ drive: v as Drive })} opts={(Object.keys(DRIVE) as Drive[]).map(k => [k, k === 'N/A' ? tl('No driving limits') : tl('{label} until fixed', { label: DRIVE[k].label })])}
    fg={drive === 'N/A' ? 'var(--mut)' : dc} bg={drive === 'N/A' ? undefined : tint(dc, '22')} icon={drive !== 'N/A' && <Icon n="alert" s={14} w={2.2} />} title={tight && drive !== 'N/A' ? DRIVE[drive].label : undefined}>{drive === 'N/A' ? (tight ? '—' : tl('No driving limits')) : tight ? null : DRIVE[drive].label}</Pill>;
  const prioPill = !pf && <Pill label={tl('Priority')} value={f.priority} onPick={v => up({ priority: v as CardForm['priority'] })} line={!narrow} opts={['High', 'Medium', 'Low'].map(x => [x, x])} dot={narrow ? PRIO[f.priority] : undefined} title={tight ? tl('Priority: {x}', { x: tl(f.priority) }) : undefined}>{narrow ? tl(f.priority) : compact && !tight ? <><span style={{ width: 7, height: 7, borderRadius: '50%', background: PRIO[f.priority] }} />{tl(f.priority)}</> : tight ? <><span style={{ color: 'var(--mut)', fontWeight: 400 }}>P:</span><span style={{ width: 7, height: 7, borderRadius: '50%', background: PRIO[f.priority] }} /></> : <><span style={{ color: 'var(--mut)', fontWeight: 400 }}>{tl('Priority:')}</span><span style={{ width: 7, height: 7, borderRadius: '50%', background: PRIO[f.priority] }} />{tl(f.priority)}</>}</Pill>;
  const effortPill = <Pill label={tl('Effort')} value={f.effort || ''} onPick={v => up({ effort: (v || undefined) as CardForm['effort'] })} opts={[['', tl('Unknown')], ['Low', tl('Low')], ['Medium', tl('Medium')], ['High', tl('High')]]} line={!narrow} fg={f.effort || !narrow ? undefined : 'var(--mut)'} title={tight ? tl('Effort: {x}', { x: tl(f.effort || 'Unknown') }) : undefined}>{narrow ? tl(f.effort || 'Unknown') : tight ? <><span style={{ color: 'var(--mut)', fontWeight: 400 }}>E:</span><span style={{ width: 7, height: 7, borderRadius: '50%', boxSizing: 'border-box', background: f.effort ? PRIO[f.effort] : 'transparent', border: f.effort ? undefined : '1.5px solid var(--mut)' }} /></> : <><span style={{ color: 'var(--mut)', fontWeight: 400 }}>{tl('Effort:')}</span>{tl(f.effort || 'Unknown')}</>}</Pill>;
  const lanePill = <Pill label={tl('Lane')} value={lane} onPick={v => up({ lane: v as Lane })} opts={LANES.map(([k]) => [k, laneName(veh, k)])} dot={laneC}>{laneName(veh, lane)}</Pill>;
  const areaPill = f.type === 'Inspection' || f.type === 'Registration' ? <span style={{ ...pillBox, color: tc, background: tint(tc, '22') }}>{tl(f.type)}</span>
    : <Pill label={tl('Area')} value={areaOf(f.type)} onPick={v => up({ type: v })} opts={AREAS.map(x => [x, x])} fg={tc} bg={tint(tc, '22')}>{areaOf(f.type)}</Pill>;
  const dueShort = f.due ? new Date(f.due + 'T00:00').toLocaleDateString(locale(), { day: 'numeric', month: 'short' }) : '';
  const datePill = !rem && <label className="hov" style={{ ...pillBox, border: '1px solid var(--line2)', color: 'var(--mut)', fontWeight: 400 }}>
    {f.due ? <>{tl('Target')} <b className="mono" style={{ color: 'var(--fg)' }}>{dueShort}</b> · {dueIn! < 0 ? `${-dueIn!}d late` : dueIn === 0 ? 'today' : tl('in {dueIn} day{x}', { dueIn, x: dueIn === 1 ? '' : 's' })}</> : tl('Set target date')}
    <input ref={dateRef} type="date" aria-label={tl('Target date')} value={f.due} onChange={e => up({ due: e.target.value })} onClick={() => { try { dateRef.current?.showPicker(); } catch { /* older browsers: native input still works */ } }} style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer' }} />
  </label>;
  const fold = { overflow: 'hidden', transition: 'max-height .25s ease, opacity .25s ease', maxHeight: compact ? 0 : 60, opacity: compact ? 0 : 1 };
  const btn = narrow ? { height: 44, padding: '0 20px', fontSize: 14 } : { height: 36, padding: '0 16px', fontSize: 13 };
  const row = (i: number) => ({ display: 'flex', gap: 10, alignItems: 'center', padding: '12px 14px', borderTop: i ? '1px solid var(--line)' : undefined });
  const saveDone = () => { if (f.title.trim()) logIt(); };

  const head = (
    <div className="job-head" style={{ padding: compact ? (narrow ? '8px 16px' : '12px 22px') : narrow ? '14px 16px' : '20px 22px 16px', transition: 'padding .25s ease', display: 'flex', flexDirection: 'column', gap: compact ? 6 : 12, borderBottom: '1px solid var(--line)', boxShadow: compact ? 'var(--shadow)' : undefined, ...(narrow ? { position: 'sticky', top: 0, zIndex: 4, background: 'var(--card)' } : {}) }}>
      {narrow && !compact && <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: -8 }}>
        <span className="mono mut" style={{ flex: 1, minWidth: 0, fontSize: 11, overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' }} title={kicker}>{kicker}</span>
        {mans.length > 0 && <button type="button" className="plain icon-btn" onClick={() => setLook(true)} title={tl('Search this car\'s manuals')} aria-label={tl('Manual')}><Icon n="book" /></button>}
        {!insp && g.ai?.enabled && f.title.trim() ? <button type="button" className="plain icon-btn" onClick={() => setAskAI(true)} title={tl('Ask AI about this task')} aria-label={tl('Ask AI')}><Icon n="sparkle" /></button> : null}
        <button type="button" className="plain icon-btn" onClick={closeX} title={tl('Close')} aria-label={tl('Close')}><Icon n="x" /></button>
      </div>}
      <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
          {!narrow && <span className="mono mut" style={{ ...fold, fontSize: 11, whiteSpace: 'nowrap', textOverflow: 'ellipsis' }} title={kicker}>{kicker}</span>}
          {/* Desktop: status, driving limit, priority and effort go under the title, and beside it once the header shrinks; lane, area and target date fold out. Phone: they're on the Details tab. */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            {narrow && compact && <button type="button" className="plain icon-btn" onClick={closeX} title={tl('Close')} aria-label={tl('Close')} style={{ flex: 'none' }}><Icon n="x" /></button>}
            {num && !(narrow && compact) && <span className="mono mut" style={{ fontSize: 13, flex: 'none' }}>{num}</span>}
            <span style={{ minWidth: 0, flex: 1, display: 'flex' }}>
          {editTitle ? <span style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0 }}>
              <input required aria-label={tl('Task title')} placeholder={tl('Task title')} maxLength={60} value={f.title} onChange={e => up({ title: e.target.value })} autoFocus
                onKeyDown={e => { if (!f.id) return; if (e.key === 'Enter') { e.preventDefault(); if (f.title.trim()) setEditTitle(false); } else if (e.key === 'Escape') { e.nativeEvent.stopPropagation(); up({ title: title0 }); setEditTitle(false); } }}
                style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: compact ? (narrow ? 18 : 20) : narrow ? 24 : 28, transition: 'font-size .25s ease', lineHeight: 1.2, background: 'transparent', border: f.id ? '1px solid var(--acc)' : 0, borderRadius: f.id ? 10 : 0, padding: f.id ? '2px 10px' : 0, color: 'var(--fg)', width: '100%', minWidth: 0 }} />
              {f.id && <span className="mono mut" style={{ fontSize: 11, flex: 'none' }}>{f.title.length} / 60</span>}
            </span>
              : <button type="button" className="plain dim" onClick={() => setEditTitle(true)} title={tl('Rename')} style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', minWidth: 0, overflow: 'hidden', fontFamily: 'var(--serif)', fontWeight: 600, fontSize: compact ? (narrow ? 18 : 20) : narrow ? 24 : 28, transition: 'font-size .25s ease', lineHeight: 1.2, textAlign: 'left' }}><span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.title}</span><Icon n="pencil" s={16} style={{ opacity: 0.5, flex: 'none' }} /></button>}
            </span>
            {narrow && compact && <span style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 'none' }}>
              <span role="img" aria-label={dueSt || COLNAME[f.col]} title={dueSt || COLNAME[f.col]} style={{ width: 8, height: 8, borderRadius: '50%', background: dueSt ? 'var(--down)' : COLS.find(c => c[0] === f.col)![2] }} />
              {drive !== 'N/A' && !pf && !rem && <span role="img" aria-label={DRIVE[drive].label} title={DRIVE[drive].label} style={{ display: 'flex', color: dc }}><Icon n="alert" s={15} w={2.2} /></span>}
            </span>}
            {!narrow && compact && <span ref={cRow} style={{ display: 'flex', gap: 8, flex: 'none', marginLeft: 'auto' }}>{statusPill}{drivePill}{prioPill}{tight && effortPill}</span>}
          </div>
          {!narrow && !compact && <div ref={chipRow} style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, overflow: 'hidden', marginTop: 4 }}>
            {statusPill}{drivePill}{prioPill}{effortPill}
            <button type="button" className="plain to-fg" aria-expanded={more} onClick={() => setMore(!more)} style={{ height: 36, padding: '0 8px', borderRadius: 999, display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: 'var(--mut)', whiteSpace: 'nowrap' }}>{[laneName(veh, lane), f.type === 'Inspection' || f.type === 'Registration' ? tl(f.type) : areaOf(f.type), rem ? '' : dueShort || tl('No date')].filter(Boolean).join(' · ')}<Icon n="chevron" s={13} style={{ transform: more ? 'rotate(180deg)' : undefined }} /></button>
          </div>}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', flex: 'none' }} title={tl('Parts {money} + labour {money2}', { money: calc.money(ptot, true), money2: calc.money(lb, true) })}>
          <span className="label" style={fold}>{tl('Cost so far')}</span><span className="mono" style={{ fontWeight: 700, fontSize: compact ? 16 : narrow ? 20 : 24, transition: 'font-size .25s ease' }}>{calc.money(ptot + lb, true)}</span>
        </div>
        {!(narrow && compact) && <Assignee users={users} me={me.id} value={f.assignee || ''} onChange={id => up({ assignee: id })} size={narrow ? 32 : 40} />}
        {!narrow && <button type="button" className="plain icon-btn" onClick={leave} title={tl('Close')} aria-label={tl('Close')}><Icon n="x" /></button>}
      </div>
      {!narrow && more && !compact && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>{lanePill}{areaPill}{datePill}</div>}
      {!compact && rem && f.id && <button type="button" className="plain dim" onClick={() => setHist(true)} title={tl('Pick from service history')} style={{ alignSelf: 'flex-start', minHeight: 36, display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: 'var(--fg)' }}><Icon n="history" s={14} style={{ flex: 'none', color: 'var(--mut)' }} /><span style={{ textDecoration: 'underline', textDecorationColor: 'var(--mut)', textUnderlineOffset: 3 }}>{tl('Last done')} {lastDone ? <b>{lastDone}</b> : tl('not logged yet')}</span></button>}
      {!compact && rem && !insp && <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', borderRadius: 12, background: 'color-mix(in srgb, var(--info) 14%, transparent)', color: 'var(--info)', fontSize: 13, lineHeight: 1.45 }}>
        <Icon n="bell" s={16} style={{ flex: 'none' }} />
        <span style={{ flex: 1 }}>{tl('From the')} <b>{rem.title}</b> {tl('schedule.{x} Moving this to Done logs it to History and sets the next due date.', { x: ri && (rem.dueDate || rem.dueOdo !== '') ? ` ${ri.rank === 0 ? 'Was due' : 'Due'} ${[rem.dueDate ? short(rem.dueDate) : '', rem.dueOdo !== '' && rem.dueOdo != null ? `${(+rem.dueOdo).toLocaleString(locale())} ${calc.u}` : ''].filter(Boolean).join(' or ')}.` : '' })}</span>
        <button type="button" className="plain" onClick={() => nav.open({ kind: 'reminder', vid, form: remEditForm(rem) })} style={{ fontWeight: 600, flex: 'none' }}>{tl('Edit schedule')}</button>
      </div>}
      {!compact && src && (() => { const ck = src.checks || [], next = g.reminders.find(r => r.id === src.remId); return (
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', borderRadius: 12, background: 'color-mix(in srgb, var(--check) 14%, transparent)', color: 'var(--check)', fontSize: 13, lineHeight: 1.45 }}>
          <Icon n="clipboard" s={16} style={{ flex: 'none' }} />
          <span style={{ flex: 1 }}>{tl('Failed in')} <b>{src.title}</b> {tl('on {short}', { short: short(src.date) })}{ck.length ? ` · ${ck.filter(x => x.done).length} of ${ck.length} passed` : ''}{tl('. The check was logged{x}.', { x: next?.dueDate && !next.done ? tl(' and moved on to {short}', { short: short(next.dueDate) }) : '' })}</span>
          <button type="button" className="plain" onClick={() => nav.open({ kind: 'entry', vid, id: src.id })} style={{ fontWeight: 600, flex: 'none' }}>{tl('Open inspection')}</button>
        </div>); })()}
    </div>
  );

  return <>
    <Shell bare full={narrow} noCta={job} head={head} onScroll={onScroll} title={f.id ? tl('Edit task') : tl('New task')} width={1280} narrow={narrow} onClose={leave} onSave={save} dirty={f.id ? false : dirty} valid={!!f.title.trim()} cta={insp ? tl('Save for later') : f.id ? tl('Save task') : tl('Add task')} ctaOff={insp || (sched && f.origCol !== 'done')}
      after={job ? undefined : steps ? <button type="button" className="btn-p" disabled={!f.title.trim()} onClick={saveDone} style={btn}><Icon n="check" s={16} w={2.2} />{tl('Done · log it')}</button>
        : pf ? <button type="button" className="btn-p" disabled={cl.some(x => !x.result)} title={cl.some(x => !x.result) ? tl('Mark every item pass or fail first') : undefined} onClick={() => setFinishing(true)} style={{ ...btn, opacity: cl.some(x => !x.result) ? 0.45 : 1, cursor: cl.some(x => !x.result) ? 'not-allowed' : 'pointer' }}><Icon n="check" s={16} w={2.2} />{tl('Finish inspection')}</button>
        : sched && f.origCol !== 'done' ? <button type="button" className="btn-p" disabled={!f.title.trim()} onClick={saveDone} style={btn}><Icon n="check" s={16} w={2.2} />{tl('Done · log it')}</button> : undefined}
      footer={me.role === 'viewer' ? null : job ? <>
        <span style={{ marginRight: 'auto', display: 'flex', gap: 8, alignItems: 'center', flexDirection: 'row-reverse' }}>
          {undo && !unsaved && <button type="button" className="plain to-fg" onClick={undoIt} title={tl('Put back: {what}', { what: undo.what })} style={{ height: 32, padding: '0 8px', borderRadius: 8, fontSize: 12, fontWeight: 500, color: 'var(--acc)', marginLeft: -4 }}>{tl('Undo')}</button>}
          {undone ? <span role="status" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, whiteSpace: 'nowrap', color: 'var(--mut)', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}><Icon n="history" s={13} />{narrow ? <span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>{tl('Undone: {what}', { what: undone })}</span> : tl('Undone: {what}', { what: undone })}</span> : <span role="status" title={unsaved && !autoOk ? tl('Update job saves these changes') : undefined} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, whiteSpace: 'nowrap', color: unsaved && !autoOk ? 'var(--warn)' : 'var(--mut)' }}>
            {unsaved ? <span aria-hidden style={{ width: 7, height: 7, borderRadius: '50%', background: autoOk ? 'var(--mut)' : 'var(--warn)' }} /> : <Icon n="check" s={13} w={2.4} style={{ color: 'var(--up)' }} />}
            {narrow ? <span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>{unsaved ? (autoOk ? tl('Saving…') : tl('Unsaved changes')) : tl('Saved')}</span> : unsaved ? (autoOk ? tl('Saving…') : tl('Unsaved changes')) : tl('Saved')}
          </span>}
          {g.ai?.enabled && f.title.trim() && <button type="button" className="plain" onClick={() => setAskAI(true)} title={tl('Ask AI about this task')} aria-label={tl('Ask AI')} style={{ ...btn, ...(narrow ? { width: 44, padding: 0, justifyContent: 'center' } : {}), borderRadius: 999, background: 'var(--accs)', color: 'var(--acc)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}><Icon n="sparkle" />{!narrow && tl('Ask AI')}</button>}
          <Dots items={[...(sched ? [[tl('Snooze 7 days'), () => { store.update(g2 => snoozeCard(saveCard(g2, vid, f, me.id, calc.TODAY), vid, f.id!, me.id, calc.TODAY)); close(); }], [tl('Skip this time'), () => { store.update(g2 => skipCard(g2, vid, f.id!, me.id, calc.TODAY)); close(); }]] as [string, () => void][] : []), [tl('Open the full log form'), saveDone], ...(f.id ? [[tl('Make a reminder from this'), asReminder] as [string, () => void], [tl('Save as template'), saveAsJob] as [string, () => void], [tl('Share with a mechanic'), () => setSharing(true)] as [string, () => void], [tl('Copy link'), () => { navigator.clipboard.writeText(`${location.origin}/task/${encodeURIComponent(f.id!)}`).then(() => nav.say(tl('Link copied')), () => nav.say(tl('Couldn’t copy the link'))); }] as [string, () => void]] : []), ...(sched ? [] : [[tl('Delete task'), delTask, true] as [string, () => void, boolean]])]} left />
        </span>
        <button type="button" className="btn-p" disabled={!f.title.trim()} onClick={() => setConfirm(' ')} style={{ ...btn, background: 'var(--up)', color: 'var(--upfg)', ...(narrow ? { flex: 1, justifyContent: 'center' } : {}) }}><Icon n="check" s={16} w={2.2} />{narrow ? tl('Complete') : tl('Complete job')}</button>
        <button type="submit" className="btn" disabled={!f.title.trim()} style={{ ...btn, boxSizing: 'border-box', ...(narrow ? { flex: 1, justifyContent: 'center' } : {}) }}>{narrow ? tl('Update') : tl('Update job')}</button>
      </> : <>
        {sched && f.origCol !== 'done' && <span style={{ display: 'flex', gap: 16 }}>
          <button type="button" className="plain to-fg" onClick={() => { store.update(g2 => snoozeCard(saveCard(g2, vid, f, me.id, calc.TODAY), vid, f.id!, me.id, calc.TODAY)); close(); }} style={{ color: 'var(--mut)', fontSize: 14 }}>{tl('Snooze 7 days')}</button>
          <button type="button" className="plain to-fg" onClick={() => { store.update(g2 => skipCard(g2, vid, f.id!, me.id, calc.TODAY)); close(); }} title={tl('The schedule moves on to its next date. Nothing is logged.')} style={{ color: 'var(--mut)', fontSize: 14 }}>{tl('Skip this time')}</button>
        </span>}
        <span style={{ marginRight: 'auto' }}>{f.id && !sched && insp ? <Dots items={[[tl('Delete task'), delTask, true]]} left /> : f.id && !sched && <button type="button" className="plain" onClick={delTask} style={{ color: 'var(--down)', fontSize: 14 }}>{tl('Delete task')}</button>}</span>
        {!insp && g.ai?.enabled && f.title.trim() && <button type="button" className="plain" onClick={() => setAskAI(true)} title={tl('Ask AI about this task')} style={{ ...btn, borderRadius: 999, background: 'var(--accs)', color: 'var(--acc)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}><Icon n="sparkle" />{tl('Ask AI')}</button>}
        {!insp && <button type="button" className="btn" onClick={close} style={btn}>{tl('Cancel')}</button>}
        {f.id && f.origCol !== 'done' && !sched && !insp && <button type="button" className="btn" disabled={!f.title.trim()} onClick={saveDone} style={{ ...btn, display: 'flex', alignItems: 'center', gap: 8 }}><Icon n="check" s={16} w={2.2} />{tl('Done · log it')}</button>}
      </>}>
      {pf ? <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: narrow ? '18px 16px' : '20px 22px' }}>
        <Head label={tl('Checklist')} count={steps ? `${cl.filter(x => x.result === 'pass').length} of ${cl.length} done` : [['pass', 'pass'], ['fail', 'fail']].map(([k, l]) => { const n = cl.filter(x => x.result === k).length; return n ? `${n} ${l}` : ''; }).concat(cl.some(x => !x.result) ? [tl('{length} to check', { length: cl.filter(x => !x.result).length })] : []).filter(Boolean).join(' · ')} />
        {cl.map(x => steps ? (
          <button key={x.id} type="button" className="plain" aria-pressed={x.result === 'pass'} onClick={() => setItem(x.id, { result: x.result === 'pass' ? null : 'pass' })} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 12px', borderRadius: 12, background: 'var(--card2)' }}>
            <span style={{ width: 20, height: 20, flex: 'none', borderRadius: 6, border: `2px solid ${x.result === 'pass' ? 'var(--up)' : 'var(--line2)'}`, background: x.result === 'pass' ? 'var(--up)' : 'transparent', color: '#0b0b0b', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{x.result === 'pass' && <Icon n="check" s={12} w={3} />}</span>
            <span style={{ fontSize: 14, color: x.result === 'pass' ? 'var(--mut)' : 'var(--fg)', textDecoration: x.result === 'pass' ? 'line-through' : 'none' }}>{x.label}</span>
          </button>
        ) : (
          <div key={x.id} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, padding: '6px 6px 6px 12px', borderRadius: 12, background: 'var(--card2)', border: `1px solid ${x.result === 'fail' ? 'rgba(242,104,95,.45)' : x.result === 'pass' ? 'rgba(63,207,142,.35)' : 'transparent'}` }}>
            <span style={{ flex: 1, minWidth: 0, fontSize: 14 }}>{x.label}</span>
            {(['pass', 'fail'] as const).map(k => { const on = x.result === k, col = k === 'pass' ? 'var(--up)' : 'var(--down)'; return <button key={k} type="button" className="plain" aria-pressed={on} onClick={() => setItem(x.id, { result: on ? null : k })} style={{ height: 32, padding: '0 12px', borderRadius: 9, display: 'flex', alignItems: 'center', gap: 5, fontSize: 13, fontWeight: 600, border: `1.5px solid ${on ? col : 'var(--line2)'}`, background: on ? (k === 'pass' ? 'rgba(63,207,142,.16)' : 'rgba(242,104,95,.16)') : 'transparent', color: on ? col : 'var(--mut)' }}><Icon n={k === 'pass' ? 'check' : 'x'} s={14} w={2.4} />{k === 'pass' ? tl('Pass') : tl('Fail')}</button>; })}
            {x.result === 'fail' && <div style={{ flexBasis: '100%', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', paddingRight: 6 }}>
              <input className="field" aria-label={tl('What\'s wrong with {label}', { label: x.label })} placeholder={tl('What\'s wrong? (optional)')} maxLength={60} value={x.note || ''} onChange={e => setItem(x.id, { note: e.target.value })} style={{ height: 36, flex: '1 1 220px', width: 'auto', background: 'var(--card)' }} />
              <span style={{ fontSize: 11, color: 'var(--mut)' }}>{tl('→ Repair card: “{label}{x}”', { label: x.label, x: x.note?.trim() ? ': ' + x.note.trim() : '' })}</span>
            </div>}
          </div>
        ))}
        {cl.some(x => x.result === 'fail') && <span style={{ fontSize: 12, color: 'var(--down)' }}>{tl('A failed item adds its own Repair card to Maintenance when you finish. The check is still logged and rescheduled.')}</span>}
        {steps ? <span style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('Tick steps off as you go; Save for later keeps them. Done · log it records the job in History{x}.', { x: rem ? tl(' and sets the next due date') : '' })}</span> : <Grid><L label={tl('Odometer ({u})', { u: calc.u })}><input className="field" type="number" aria-describedby="io-odo" style={{ ...mono, borderColor: noteLine(ioc.kind) }} value={io.odo} onChange={e => setIo({ ...io, odo: e.target.value })} /></L><L label={tl('Date')}><input className="field" type="date" value={io.date} onChange={e => setIo({ ...io, date: e.target.value })} /></L><FieldNote id="io-odo" c={ioc} /></Grid>}
      </div> :
      <div style={{ display: 'grid', gridTemplateColumns: narrow ? 'minmax(0,1fr)' : 'minmax(0,1.35fr) minmax(0,1fr)', flex: 1, alignContent: 'start', ...(narrow ? {} : { gridTemplateRows: 'minmax(0,1fr)', minHeight: 0 }) }}>
        {narrow && <div role="tablist" className="noscroll drag-x" style={{ display: 'flex', gap: 4, padding: '0 16px', borderBottom: '1px solid var(--line)', overflowX: 'auto' }}>
          {([['diag', tl('Notes'), f.activity.filter(a => a.kind === 'note').length], ...(f.id && !pf ? [['summary', tl('Summary'), 0]] : []), ['details', tl('Details'), 0], ['parts', tl('Parts'), ps.filter(p => !isCost(p)).length], ['check', tl('Steps'), cl.length], ['photos', tl('Photos'), photos.length + (f.files?.length || 0)], ...(mans.length ? [['manual', tl('Manual'), cited.length]] : [])] as [typeof mtab, string, number][]).map(([k, l, n]) => <button key={k} type="button" role="tab" aria-selected={mtab === k} className="plain" onClick={() => setMtab(k)} style={{ height: 44, padding: '0 10px', flex: 'none', whiteSpace: 'nowrap', fontSize: 14, fontWeight: mtab === k ? 600 : 400, color: mtab === k ? 'var(--fg)' : 'var(--mut)', boxShadow: mtab === k ? 'inset 0 -2px 0 var(--fg)' : undefined }}>{l}{n ? ' ' + n : ''}</button>)}
        </div>}
        {/* Desktop: each column scrolls on its own, without a scrollbar. */}
        <div className="noscroll" style={{ ...(narrow ? {} : { overflowY: 'auto' }), display: showT('diag') && narrow ? 'none' : 'flex', flexDirection: 'column', gap: 22, minWidth: 0, padding: narrow ? '18px 16px' : '20px 22px', [narrow ? 'borderBottom' : 'borderRight']: '1px solid var(--line)' }}>
          {showT('details') && (f.id && !ww0 && (f.note || f.fault) ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '10px 12px', borderRadius: 12, background: 'var(--card2)' }}>
              <div style={{ display: 'flex', alignItems: 'center' }}><span className="label" style={{ color: 'var(--fg)' }}>{repair ? tl('What’s wrong') : tl('Description')}</span>
                <button type="button" className="plain to-fg" onClick={() => setWw0({ note: f.note, fault: f.fault })} style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--mut)', display: 'flex', alignItems: 'center', gap: 5 }}><Icon n="pencil" s={12} />{tl('Edit')}</button></div>
              {(f.note || f.fault?.symptoms) && <span style={{ fontSize: 14, lineHeight: 1.5 }}><RefText text={f.note || f.fault?.symptoms || ''} mans={veh.manuals || []} /></span>}
              {f.fault && (f.fault.conditions.length > 0 || f.fault.since || f.fault.freq) && <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', fontSize: 12, color: 'var(--mut)' }}>
                {f.fault.conditions.map(c => <span key={c} style={{ height: 22, padding: '0 9px', borderRadius: 999, border: '1px solid var(--line2)', display: 'inline-flex', alignItems: 'center' }}>{c}</span>)}
                {f.fault.since && <span>{tl('Since')} <b className="mono" style={{ color: 'var(--fg)', fontWeight: 500 }}>{f.fault.since}</b></span>}
                {f.fault.freq && <span style={{ color: 'var(--fg)' }}>{f.fault.freq === 'once' ? tl('Rare') : f.fault.freq[0].toUpperCase() + f.fault.freq.slice(1)}</span>}
              </div>}
            </div>
          ) : <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <WhatsWrong note={f.note} setNote={note => up({ note })} fault={f.fault} setFault={fault => up({ fault })} repair={repair} u={calc.u} narrow={narrow} actions={ww0 && <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}><button type="button" className="btn" onClick={() => { up({ note: ww0.note, fault: ww0.fault }); setWw0(null); }}>{tl('Cancel')}</button><button type="button" className="btn-p" onClick={() => setWw0(null)}>{tl('Done')}</button></div>} />
          </div>)}
          {narrow && showT('details') && <div style={{ borderRadius: 14, background: 'var(--card2)' }}>
            {([[tl('Status'), statusPill], [tl('Driving limit'), drivePill], [tl('Priority'), prioPill], [tl('Effort'), effortPill], [tl('Lane'), lanePill], [tl('Area'), areaPill], [tl('Target date'), datePill], [tl('Whiteboard'), wbBtn]] as [string, ReactNode][]).filter(x => x[1]).map(([l, el], i) =>
              <div key={l} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 52, padding: '0 8px 0 14px', borderTop: i ? '1px solid var(--line)' : undefined }}><span style={{ fontSize: 14, color: 'var(--mut)' }}>{l}</span>{el}</div>)}
          </div>}
          {showT('details') && f.id && <TaskLinks g={g} id={f.id} canEdit={me.role !== 'viewer'} open={t => nav.open({ kind: 'card', vid: t.vid, form: cardForm(t.task, t.col, t.i) })} relink={relink} adding={linking} setAdding={setLinking} hideEmpty={!narrow} />}
          {showT('details') && !f.id && me.role !== 'viewer' && <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span className="label" style={{ marginRight: 4 }}>{tl('Linked')}</span>
              {draftLinks.map((l, i) => { const other = tasks(g).find(t => t.task.id === l.to); return other ? <span key={l.to} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, height: 32, padding: '0 10px', borderRadius: 999, background: 'var(--card2)', fontSize: 13 }}>
                <span style={{ color: 'var(--mut)' }}>{LINKS.find(x => x[0] === l.kind)?.[1]}</span><span className="mono">{tnum(other.task)}</span><span>{other.task.title}</span>
                <button type="button" className="plain" aria-label={tl('Unlink')} onClick={() => setDraftLinks(a => a.filter((_, j) => j !== i))}><Icon n="x" s={12} /></button>
              </span> : null; })}
              {!newLinkOpen && <button type="button" className="plain to-fg" onClick={() => setNewLinkOpen(true)} style={{ height: 36, padding: '0 12px', borderRadius: 999, border: '1px solid var(--line2)', fontSize: 13, color: 'var(--mut)', display: 'flex', alignItems: 'center', gap: 5 }}><Icon n="plus" s={12} />{tl('Link')}</button>}
            </div>
            {newLinkOpen && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <select className="field" aria-label={tl('Link type')} style={{ ...sel, width: 'auto', flex: '0 0 auto' }} value={newLinkKind} onChange={e => setNewLinkKind(e.target.value as LinkKind)}>{LINKS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              <Lookup label={tl('Task to link')} placeholder={tl('Search tasks…')} empty={tl('No matching tasks')} autoFocus style={{ flex: '1 1 200px' }} value={newLinkTo} onChange={setNewLinkTo}
                items={tasks(g).filter(t => !draftLinks.some(x => x.to === t.task.id)).map(t => ({ value: t.task.id, label: t.task.title, detail: [tnum(t.task), t.vid !== vid ? g.vehicles.find(v => v.id === t.vid)?.nickname || g.vehicles.find(v => v.id === t.vid)?.model : '', COLNAME[t.col]].filter(Boolean).join(' · ') }))} />
              <span style={{ display: 'flex', gap: 8, marginLeft: 'auto' }}>
                <button type="button" className="btn" onClick={() => { setNewLinkOpen(false); setNewLinkTo(''); }}>{tl('Cancel')}</button>
                <button type="button" className="btn-p" disabled={!newLinkTo} onClick={() => { if (newLinkTo && !draftLinks.some(x => x.to === newLinkTo)) setDraftLinks(a => [...a, { to: newLinkTo, kind: newLinkKind }]); setNewLinkTo(''); setNewLinkOpen(false); }}>{tl('Link')}</button>
              </span>
            </div>}
          </div>}
          {showT('details') && sched && narrow && f.origCol !== 'done' && <div style={{ display: 'flex', gap: 18 }}>
            <button type="button" className="plain to-fg" onClick={() => { store.update(g2 => snoozeCard(saveCard(g2, vid, f, me.id, T), vid, f.id!, me.id, T)); close(); }} style={{ color: 'var(--mut)', fontSize: 14 }}>{tl('Snooze 7 days')}</button>
            <button type="button" className="plain to-fg" onClick={() => { store.update(g2 => skipCard(g2, vid, f.id!, me.id, T)); close(); }} style={{ color: 'var(--mut)', fontSize: 14 }}>{tl('Skip this time')}</button></div>}
          {!narrow && <div role="tablist" aria-label={tl('Task sections')} style={{ containerType: 'inline-size', display: 'flex', gap: 4, borderBottom: '1px solid var(--line)', margin: '-6px 0 -8px' }}>
            {([...(f.id && !pf ? [['summary', tl('Summary'), '']] : []), ['parts', tl('Parts'), ps.some(p => !isCost(p)) ? `${inHand(ps.filter(p => !isCost(p))).length}/${ps.filter(p => !isCost(p)).length}` : ''], ['check', tl('Steps'), cl.length ? `${cl.filter(x => x.result === 'pass').length}/${cl.length}` : ''], ['photos', tl('Photos & files'), String(photos.length + (f.files?.length || 0) || '')], ...(mans.length ? [['manual', tl('Manual'), String(cited.length || '')]] : [])] as [typeof ltab, string, string][]).map(([k, l, n]) => <button key={k} type="button" role="tab" aria-selected={ltab === k} className="plain" onClick={() => setLtab(k)} style={{ height: 40, padding: '0 10px', fontSize: 14, whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', gap: 6, fontWeight: ltab === k ? 600 : 400, color: ltab === k ? 'var(--fg)' : 'var(--mut)', boxShadow: ltab === k ? 'inset 0 -2px 0 var(--fg)' : undefined }}>{l}{n && <span className="mono" style={{ fontSize: 11, padding: '1px 7px', borderRadius: 999, background: 'var(--card2)', color: 'var(--mut)' }}>{n}</span>}</button>)}
            <span style={{ marginLeft: 'auto', flex: 'none', display: 'flex', gap: 8 }}>
              {f.id && me.role !== 'viewer' && !linking && !linksOf(g, f.id).length && <button type="button" className="plain to-fg" onClick={() => setLinking(true)} aria-label={tl('Link')} title={tl('Link another job')} style={{ height: 32, alignSelf: 'center', padding: '0 12px', borderRadius: 999, border: '1px solid var(--line2)', fontSize: 13, color: 'var(--mut)', display: 'flex', alignItems: 'center', gap: 5 }}><Icon n="plus" s={12} /><span className="tab-x-label">{tl('Link')}</span></button>}
              {wbBtn}
            </span>
          </div>}
          {f.id && !pf && (narrow ? mtab === 'summary' : ltab === 'summary') && <JobSummaryTab f={f} g={g} me={me} store={store} onPatch={summary => patchCard({ summary })} onJump={jump} />}
          {(narrow ? mtab === 'check' : ltab === 'check') && <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {linked.length > 0 && <div className="seg-card" style={{ alignSelf: 'flex-start' }}><Seg value={both ? 'all' : 'one'} opts={[['one', tl('This job')], ['all', tl('With linked jobs · {n}', { n: linked.length })]]} onPick={v => setCombo(v === 'all')} /></div>}
            {(cl.length > 0 || both) && (() => { const all = [...cl, ...(both ? linked.flatMap(x => x.task.checklist!) : [])], n = all.filter(x => x.result === 'pass').length; return <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div role="progressbar" aria-label={tl('Steps done')} aria-valuemin={0} aria-valuemax={all.length} aria-valuenow={n} style={{ flex: 1, height: 4, borderRadius: 2, background: 'var(--card2)' }}><div style={{ width: `${all.length ? (n / all.length) * 100 : 0}%`, height: '100%', borderRadius: 2, background: 'var(--up)' }} /></div>
              <span style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('{done} of {length}', { done: n, length: all.length })}</span></div>; })()}
            {both && <span className="label">{tl('{num} {title} · this job', { num: tnum(tasks(g).find(x => x.task.id === f.id)?.task || {}), title: f.title })}</span>}
            {cl.map(x => <div key={x.id} className="step-row" style={{ display: 'flex', flexDirection: 'column', borderRadius: 12, background: 'var(--card2)' }}><span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <button type="button" className="plain" aria-pressed={x.result === 'pass'} onClick={() => up({ checklist: cl.map(y => (y.id === x.id ? { ...y, result: y.result === 'pass' ? null : 'pass' } : y)) })} style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 10, padding: '11px 12px' }}>
                <span style={{ width: 20, height: 20, flex: 'none', borderRadius: 6, border: `2px solid ${x.result === 'pass' ? 'var(--up)' : 'var(--line2)'}`, background: x.result === 'pass' ? 'var(--up)' : 'transparent', color: '#0b0b0b', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{x.result === 'pass' && <Icon n="check" s={12} w={3} />}</span>
                <span style={{ fontSize: 14, textAlign: 'left', color: x.result === 'pass' ? 'var(--mut)' : 'var(--fg)', textDecoration: x.result === 'pass' ? 'line-through' : 'none' }}>{x.label}</span>
              </button>
              {x.page ? <span style={{ flex: 'none', display: 'flex', alignItems: 'center', height: 30, borderRadius: 999, background: 'var(--accs)', fontSize: 13, paddingLeft: 10 }}><RefText text={x.page} mans={mans} />
                <button type="button" className="plain" aria-label={tl('Remove page {page}', { page: x.page })} title={tl('Remove page')} onClick={() => setItem(x.id, { page: undefined })} style={{ width: 28, height: 30, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--acc)' }}><Icon n="x" s={12} w={2.4} /></button></span>
                : !narrow && mans.length > 0 && <button type="button" className="plain to-fg step-x" aria-expanded={pickStep === x.id} onClick={() => setPickStep(pickStep === x.id ? '' : x.id)} title={tl('Link a manual page to this step')} style={{ flex: 'none', height: 32, padding: '0 8px', borderRadius: 8, display: 'flex', alignItems: 'center', gap: 5, fontSize: 13, color: 'var(--mut)', whiteSpace: 'nowrap' }}><Icon n="book" s={13} />{tl('+ page')}</button>}
              {x.spec || specFor === x.id ? <input className="mono" autoFocus={specFor === x.id} onBlur={() => setSpecFor('')} aria-label={tl('Spec for {label}', { label: x.label })} title={tl('The figure this step needs, e.g. torque')} placeholder={tl('spec')} maxLength={60} value={x.spec || ''} onChange={e => setItem(x.id, { spec: e.target.value || undefined })} style={{ width: 96, flex: 'none', height: 28, padding: '0 8px', borderRadius: 8, border: '1px solid var(--line2)', background: 'transparent', color: x.spec ? 'var(--acc)' : 'var(--fg)', fontSize: 12, textAlign: 'right' }} />
                : !narrow && <button type="button" className="plain to-fg step-x" onClick={() => setSpecFor(x.id)} title={tl('The figure this step needs, e.g. torque')} style={{ flex: 'none', height: 32, padding: '0 8px', borderRadius: 8, fontSize: 13, color: 'var(--mut)', whiteSpace: 'nowrap' }}>{tl('+ spec')}</button>}
              {x.part && g.parts.some(p => p.id === x.part) ? <PartChip p={g.parts.find(p => p.id === x.part)!} narrow={narrow} onRemove={() => setItem(x.id, { part: undefined })} />
                : !narrow && stepParts.length > 0 && <button type="button" className="plain to-fg step-x" aria-expanded={partFor === x.id} onClick={() => setPartFor(partFor === x.id ? '' : x.id)} title={tl('A part this step uses, from this job’s parts')} style={{ flex: 'none', height: 32, padding: '0 8px', borderRadius: 8, fontSize: 13, color: 'var(--mut)', whiteSpace: 'nowrap' }}>{tl('+ part')}</button>}
              {narrow ? <Dots small items={[...(!x.spec ? [[tl('Add spec'), () => setSpecFor(x.id)] as [string, () => void]] : []), ...(!x.page && mans.length ? [[tl('Link a manual page'), () => setPickStep(x.id)] as [string, () => void]] : []), ...(!x.part && stepParts.length ? [[tl('Attach a part'), () => setPartFor(x.id)] as [string, () => void]] : []), [tl('Delete step'), () => up({ checklist: cl.filter(y => y.id !== x.id) }), true]]} />
              : <button type="button" className="plain ghost-del step-x" aria-label={tl('Remove step {label}', { label: x.label })} title={tl('Remove step')} onClick={() => up({ checklist: cl.filter(y => y.id !== x.id) })} style={{ width: 28, height: 28, flex: 'none', marginRight: 6, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--mut)' }}><Icon n="x" s={13} /></button>}
            </span>
            {pickStep === x.id && <div style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '0 10px 10px' }}><ManualSearch mans={mans} onCite={page => { setItem(x.id, { page }); setPickStep(''); }} onEscape={() => setPickStep('')} /></div>}
            {partFor === x.id && <div role="group" aria-label={tl('Attach a part to {label}', { label: x.label })} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setPartFor(''); } }} style={{ display: 'flex', flexWrap: 'wrap', gap: 6, padding: '0 10px 10px' }}>
              {stepParts.map(p => <button key={p.id} type="button" className="plain to-fg" onClick={() => { setItem(x.id, { part: p.id }); setPartFor(''); }} style={{ height: 32, padding: '0 12px', borderRadius: 999, border: '1px solid var(--line2)', fontSize: 13, color: 'var(--mut)' }}>{partLabel(p)}</button>)}
              <button type="button" className="plain to-fg" onClick={() => setPartFor('')} style={{ height: 32, padding: '0 10px', fontSize: 13, color: 'var(--mut)' }}>{tl('Cancel')}</button></div>}
            </div>)}
            <input className="field" aria-label={tl('Add a step')} placeholder={tl('+ Add a step, then Enter (e.g. Torque caliper bolts | 110 Nm)')} maxLength={140} onKeyDown={e => { const v = e.currentTarget.value.trim(); if (e.key === 'Enter') { e.preventDefault(); if (v) { const [label, spec] = v.split('|').map(t => t.trim()); if (label) up({ checklist: [...cl, { id: uid(), label, result: null, ...(spec ? { spec } : {}) }] }); e.currentTarget.value = ''; } } }} style={{ height: 40 }} />
            {both && linked.map(o => <Fragment key={o.task.id}>
              <span className="label" style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6 }}><span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{[tnum(o.task), o.task.title].filter(Boolean).join(' ')}</span>
                <button type="button" className="plain" onClick={() => nav.open({ kind: 'card', vid, form: cardForm(o.task, o.col, o.i) })} style={{ flex: 'none', height: 32, color: 'var(--acc)', fontSize: 13, fontFamily: 'var(--sans)', letterSpacing: 0, textTransform: 'none' }}>{tl('Open ›')}</button></span>
              {o.task.checklist!.map(x => { const p = x.part ? g.parts.find(y => y.id === x.part) : undefined; return <div key={x.id} style={{ display: 'flex', alignItems: 'center', gap: 4, borderRadius: 12, background: 'var(--card2)', paddingRight: 8 }}>
                <button type="button" className="plain" aria-pressed={x.result === 'pass'} disabled={me.role === 'viewer'} onClick={() => store.update(g2 => tickStep(g2, o.task.id, x.id, me.id))} style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 10, padding: '11px 12px' }}>
                  <span style={{ width: 20, height: 20, flex: 'none', borderRadius: 6, border: `2px solid ${x.result === 'pass' ? 'var(--up)' : 'var(--line2)'}`, background: x.result === 'pass' ? 'var(--up)' : 'transparent', color: '#0b0b0b', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{x.result === 'pass' && <Icon n="check" s={12} w={3} />}</span>
                  <span style={{ fontSize: 14, textAlign: 'left', color: x.result === 'pass' ? 'var(--mut)' : 'var(--fg)', textDecoration: x.result === 'pass' ? 'line-through' : 'none' }}>{x.label}</span>
                </button>
                {x.spec && <span className="mono" style={{ flex: 'none', fontSize: 12, padding: '2px 8px', borderRadius: 6, background: 'var(--accs)', color: 'var(--acc)', whiteSpace: 'nowrap' }}>{x.spec}</span>}
                {p && <PartChip p={p} narrow={narrow} />}
              </div>; })}
            </Fragment>)}
          </div>}
          <div style={{ display: showT('parts') && onL('parts') ? 'flex' : 'none', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><span className="label">{tl('Parts')}</span><span className="mono" style={{ fontSize: 11 }}>{ps.filter(p => !costKind(p)).length || ''}</span>
              {ps.some(p => p.cost === '' && p.status !== 'Not used') && <span className="mono" style={{ fontSize: 11, color: 'var(--warn)' }}>{tl('{n} unpriced', { n: ps.filter(p => p.cost === '' && p.status !== 'Not used').length })}</span>}
              {unusedTotal(ps, cid) > 0 && <span className="mono mut" style={{ fontSize: 11 }}>{tl('Job cost {money} · {money2} not used', { money: calc.money(ptot + lb, true), money2: calc.money(unusedTotal(ps, cid), true) })}</span>}
              {needN > 0 && <button type="button" className="plain" onClick={() => { if (!f.title.trim()) return; store.update(g2 => saveCard(g2, vid, f, me.id, calc.TODAY)); nav.open({ kind: 'shop', cardId: cid }); }} style={{ marginLeft: 'auto', color: 'var(--acc)', fontSize: 13, fontWeight: 500 }}>{tl('Order {needN} needed', { needN })}</button>}
            </div>
            <div style={{ borderRadius: 14, background: 'var(--card2)', overflow: 'hidden' }}>
              {ps.map((p, i) => { const url = p.url; return (
                <div key={p.id} style={row(i)}>
                  <button type="button" className="plain to-acc" onClick={() => setPm({ id: p.id, kind: costKind(p) ?? 'part', name: p.name, partNo: p.partNo || '', url: p.url || '', cost: p.cost === 0 || p.cost === '' ? '' : String(p.cost), qty: String(p.qty || 1), unit: p.unit || '', status: p.status, single: p.single })} title={costKind(p) ? tl('Edit cost') : tl('Edit part')} style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <span style={{ fontSize: 14, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{p.name || tl('Untitled part')}</span>
                    <span className="mono mut" style={{ fontSize: 11, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{[costKind(p) ? COSTNAME[costKind(p)!] : p.partNo, !costKind(p) && fmtQty(p) ? tl('Qty {replace}', { replace: fmtQty(p).replace('×', '') }) : '', url ? url.replace(/^https?:\/\/(www\.)?/, '').split('/')[0] : ''].filter(Boolean).join(' · ') || tl('No link')}</span>
                  </button>
                  {/^https?:\/\//i.test(url) && <a href={url} target="_blank" rel="noopener noreferrer" title={tl('Open link')} aria-label={tl('Open link')} style={{ width: 28, height: 28, flex: 'none', borderRadius: 9, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--acc)' }}><Icon n="arrow" s={14} /></a>}
                  <PartPrice p={p} money={calc.money} style={{ fontSize: 14, fontWeight: 600 }} />
                  {!costKind(p) && (p.status === 'Sold' ? <span style={{ fontSize: 12, color: 'var(--mut)', flex: 'none' }}>{tl('Sold')}</span> : <PartStatus value={p.status} onPick={s => setStatus(p.id, s, p.name)} />)}
                  <button type="button" className="plain ghost-del" onClick={() => nav.ask({ title: tl('Remove this part?'), body: tl('{x} will be removed from the task and the parts list.', { x: p.name || tl('This part') }), label: tl('Remove part'), fn: () => store.update(g2 => ({ ...g2, parts: g2.parts.filter(x => x.id !== p.id) })) })} title={tl('Remove')} aria-label={tl('Remove part')} style={{ width: 26, height: 26, flex: 'none', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--mut)' }}><Icon n="x" s={13} /></button>
                </div>); })}
              {oldLabour && <div style={row(ps.length)}>
                <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}><span style={{ fontSize: 14, fontWeight: 600 }}>{tl('Labour')}</span><span className="mono mut" style={{ fontSize: 11 }}>{tl('Added to the cost')}</span></div>
                <input className="field" type="number" min="0" aria-label={tl('Labour ({cur})', { cur: calc.cur })} placeholder="0" value={f.labour} onChange={e => up({ labour: e.target.value })} style={{ ...mono, width: 110, height: 32, textAlign: 'right', background: 'var(--card)' }} />
              </div>}
              <div onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); const file = e.dataTransfer.files[0]; if (file) void importReceipt(file); }} style={{ ...row(ps.length + (oldLabour ? 1 : 0)), padding: '4px 14px', fontSize: 13, color: 'var(--mut)' }}>
                <button type="button" className="plain to-fg" disabled={receiptBusy} onClick={() => setPm({ kind: 'part', name: '', partNo: '', url: '', cost: '', qty: '1', unit: '', status: 'Needed' })} style={{ display: 'flex', alignItems: 'center', gap: 6, height: 38, color: 'var(--mut)', fontSize: 14 }}><Icon n="plus" s={15} />{receiptBusy ? tl('Reading receipt…') : tl('Add part')}</button>
                <button type="button" className="plain to-fg" onClick={() => setPm({ kind: 'labour', name: '', partNo: '', url: '', cost: '', qty: '1', unit: '', status: 'Installed' })} title={tl('Labour or shipping: a cost on the job, not a part')} style={{ display: 'flex', alignItems: 'center', gap: 6, height: 38, color: 'var(--mut)', fontSize: 14 }}><Icon n="plus" s={15} />{tl('Add cost')}</button>
                {g.ai?.enabled && f.title.trim() && !insp && <button type="button" className="plain to-fg" onClick={suggestParts} title={tl('AI lists the parts this job needs, from the workshop manual')} style={{ display: 'flex', alignItems: 'center', gap: 5, height: 38, color: 'var(--mut)', fontSize: 14 }}><Icon n="sparkle" s={14} />{tl('Suggest parts')}</button>}
                <span style={{ marginLeft: 'auto', fontSize: 12 }}>{tl('or drop a receipt')}</span>
              </div>
            </div>
            {loose.length > 0 && <div role="group" aria-label={tl('These look like they belong here')} style={{ border: '1px solid var(--line)', borderRadius: 14, padding: '10px 14px', display: 'flex', flexDirection: 'column', gap: 4 }}>
              <span className="label">{tl('These look like they belong here')}</span>
              {loose.map(p => <label key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 36, fontSize: 14, cursor: 'pointer', textTransform: 'none', letterSpacing: 0 }}>
                <input type="checkbox" checked={!unticked.includes(p.id)} onChange={() => setUnticked(unticked.includes(p.id) ? unticked.filter(x => x !== p.id) : [...unticked, p.id])} />
                <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>{p.name}</span><span className="mut" style={{ fontSize: 12, flex: 'none' }}>{tl(p.status)}</span>
              </label>)}
              {loose.some(p => !unticked.includes(p.id)) && <button type="button" className="btn" style={{ alignSelf: 'flex-start', marginTop: 4 }} onClick={() => { const add = loose.filter(p => !unticked.includes(p.id)); store.update(g2 => add.reduce((a, p) => addToTask(a, vid, cid, { part: p.id }, me.id), g2)); add.forEach(p => addEvent(tx('Added part “{name}” to the parts list', { name: p.name }))); }}>{tl('Add to this job')}</button>}
            </div>}
            {listPicks.length > 0 && <Lookup label={tl('Add from parts list')} placeholder={tl('Add from parts list or spares…')} empty={tl('No matching parts')} onChange={addFromList} items={listPicks} />}
            <NotMine on={f.notMine} set={v => up({ notMine: v })} />
          </div>
          <div style={{ display: (narrow ? mtab === 'photos' : ltab === 'photos') ? 'flex' : 'none', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><span className="label">{tl('Photos and files')}</span><span className="mono" style={{ fontSize: 11 }}>{photos.length + (f.files?.length || 0) || ''}</span></div>
            <DupNotes notes={dups} onDismiss={() => setDups([])} />
            <PhotoGrid photos={photos} files={f.files || []} title={f.title} sideName={s => sideLabel(g.settings, s, g.vehicles.find(x => x.id === vid))} onView={nav.view} onOpen={nav.preview} onDraw={f.id ? drawOn : undefined} onAdd={fs => void addPhotos(fs)} busy={photoBusy}
              set={nx => { if (nx.length < photos.length) nav.ask({ title: tl('Delete this photo?'), body: tl('The photo will be removed from the task.'), label: tl('Delete photo'), fn: () => patchCard({ photos: nx }) }); else patchCard({ photos: nx }); }}
              setFiles={nx => nav.ask({ title: tl('Remove attachment?'), body: (f.files || []).find(x => !nx.includes(x))?.name || '', label: tl('Remove'), fn: () => patchCard({ files: nx }) })} />
          </div>
          {(narrow ? mtab === 'manual' : ltab === 'manual') && <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <span style={{ fontSize: 13, color: 'var(--mut)' }}>{tl('Pages cited in this job’s notes and steps')}</span>
            {cited.length ? <div style={{ borderRadius: 14, background: 'var(--card2)', overflow: 'hidden' }}>
              {cited.map((c, i) => <div key={c.label} style={row(i)}>
                <Icon n="book" s={16} style={{ flex: 'none', color: 'var(--mut)' }} />
                <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}><span style={{ fontSize: 14, fontWeight: 600 }}>{c.label}</span>
                  <span style={{ fontSize: 12, color: 'var(--mut)' }}>{[c.notes ? (c.notes === 1 ? tl('cited in 1 note') : tl('cited in {n} notes', { n: c.notes })) : '', c.steps.length ? tl('step {x}', { x: c.steps.join(', ') }) : ''].filter(Boolean).join(' · ')}</span></span>
                {c.href && <a href={c.href} target="_blank" rel="noopener noreferrer" style={{ flex: 'none', fontSize: 13, color: 'var(--acc)' }}>{tl('Open page')}</a>}
              </div>)}
            </div> : <span style={{ fontSize: 13, color: 'var(--mut)' }}>{tl('No pages cited yet. Link one to a step, or use the book button in a note.')}</span>}
            <button type="button" className="btn" onClick={() => setLook(true)} style={{ alignSelf: 'flex-start', display: 'flex', alignItems: 'center', gap: 8 }}><Icon n="book" s={15} />{tl('Search this car’s manuals')}</button>
          </div>}
        </div>

        {/* Phone, on another tab: only its Add update button shows. */}
        <div className="noscroll" style={{ ...(narrow ? {} : { overflowY: 'auto' }), display: showT('diag') ? 'flex' : 'contents', flexDirection: 'column', gap: 14, minWidth: 0, padding: narrow ? '18px 16px 90px' : '20px 22px' }}>
          <Diagnosis onDraft={t => { draft.current = t; }} feed={showT('diag')} f={f} g={g} car={veh} cite={cite} me={me} nav={nav} narrow={narrow} done={f.col === 'done'} patchActivity={patchActivity} />
        </div>
      </div>}
    </Shell>
    {confirm && <div onClick={() => setConfirm('')} style={{ position: 'fixed', inset: 0, zIndex: 70, background: 'rgba(0,0,0,.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div role="dialog" aria-modal="true" aria-label={tl('Complete job')} onClick={e => e.stopPropagation()} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setConfirm(''); } }} style={{ width: 'min(440px,100%)', background: 'var(--card)', border: '1px solid var(--line2)', borderRadius: 22, padding: 22, display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
          <span style={{ width: 36, height: 36, flex: 'none', borderRadius: '50%', background: 'rgba(63,207,142,.16)', color: 'var(--up)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon n="check" s={16} w={2.4} /></span>
          <div><div style={{ fontWeight: 600, fontSize: 16 }}>{tl('Complete “{title}”?', { title: f.title })}</div><div style={{ fontSize: 13, color: 'var(--mut)', lineHeight: 1.45 }}>{ps.some(p => !isCost(p) && !p.recId && !['Installed', 'Not used', 'Sold'].includes(p.status)) ? tl('Moves it to Done and saves it to Service history. You’ll be asked what happened to its parts.') : tl('Moves it to Done and saves it to Service history.')}</div></div>
        </div>
        <Grid><L label={tl('Odometer ({u})', { u: calc.u })}><input className="field" type="number" autoFocus aria-describedby="io-odo2" style={{ ...mono, borderColor: noteLine(ioc.kind) }} value={io.odo} onChange={e => { setIo({ ...io, odo: e.target.value }); setConfirm(' '); }} /></L><L label={tl('Date')}><input className="field" type="date" value={io.date} onChange={e => setIo({ ...io, date: e.target.value })} /></L>{!confirm.trim() && <FieldNote id="io-odo2" c={ioc} />}</Grid>
        <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px 12px', borderRadius: 10, background: 'var(--card2)', fontSize: 13 }}><span className="mut">{tl('Cost · parts + labour')}</span><span className="mono">{calc.money(ptot + lb, true)}</span></div>
        {confirm.trim() && <span role="alert" style={{ fontSize: 12, color: 'var(--down)' }}>{confirm}</span>}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', alignItems: 'center' }}>
          <button type="button" className="plain" onClick={() => { setConfirm(''); saveDone(); }} style={{ marginRight: 'auto', fontSize: 13, color: 'var(--acc)' }}>{tl('More details…')}</button>
          <button type="button" className="btn" onClick={() => setConfirm('')} style={{ padding: '0 16px' }}>{tl('Cancel')}</button>
          <button type="button" className="btn-p" onClick={finishIt} style={{ padding: '0 16px', background: 'var(--up)', color: 'var(--upfg)' }}>{tl('Complete and log')}</button>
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
        if (nr.done || calc.remInfo(nr, odoNow).rank === 2) nav.ask({ title: tl('Close this job?'), body: tl('With {what} counted, {title} isn\'t due {x}. Close the job and take it off the board? Service history is not affected.', { what, title: rem.title, x: nr.done ? 'again' : tl('until {due}', { due: calc.remInfo(nr, odoNow).due }) }), label: tl('Close job'), fn: () => { store.update(g3 => deleteCard(g3, vid, f.id!)); close(); } });
        else nav.say(tl('Counted {what} as the last {title}', { what, title: rem.title }));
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
          {on && <span style={{ fontSize: 12, color: 'var(--up)', display: 'flex', alignItems: 'center', gap: 4, flex: 'none' }}><Icon n="check" s={12} w={2.4} />{tl('Counted')}</span>}
        </button>); };
      return <div onClick={() => setHist(false)} style={{ position: 'fixed', inset: 0, zIndex: 70, background: 'rgba(0,0,0,.6)', display: 'flex', alignItems: narrow ? 'flex-end' : 'center', justifyContent: 'center', padding: narrow ? 0 : 16 }}>
        <div role="dialog" aria-modal="true" aria-label={tl('Service history')} onClick={e => e.stopPropagation()} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setHist(false); } }} style={{ width: narrow ? '100%' : 'min(520px,100%)', maxHeight: '80vh', overflowY: 'auto', boxSizing: 'border-box', background: 'var(--card)', border: '1px solid var(--line2)', borderRadius: narrow ? '24px 24px 0 0' : 20, padding: 20, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><Icon n="history" s={18} /><span style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 24, flex: 1 }}>{tl('Service history')}</span>
            <button type="button" className="plain icon-btn" onClick={() => setHist(false)} title={tl('Close')} aria-label={tl('Close')}><Icon n="x" /></button></div>
          <div style={{ fontSize: 13, color: 'var(--mut)', lineHeight: 1.45, marginBottom: 6 }}>{tl('Pick the entry when {title} was last done. The next due date counts from it.', { title: rem.title })}</div>
          {mine.length > 0 && <><span className="label" style={{ marginTop: 4 }}>{rem.title}</span>{mine.map(hrow)}</>}
          {rest.length > 0 && <><span className="label" style={{ marginTop: 10 }}>{tl('Other entries')}</span>{rest.map(hrow)}</>}
          {!mine.length && !rest.length && <span style={{ fontSize: 13, color: 'var(--mut)' }}>{tl('Nothing in this car\'s service history yet.')}</span>}
          {/* Stays at the bottom while the history scrolls. */}
          <div style={{ position: 'sticky', bottom: 0, margin: '10px -20px -20px', padding: '14px 20px 20px', background: 'var(--card)', borderTop: '1px solid var(--line)', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span className="label">{tl('Not in the list? Add it')}</span>
          <Grid><L label={tl('Date done')}><input className="field" type="date" aria-label={tl('Date done')} max={calc.TODAY} value={back.date} onChange={e => setBack({ ...back, date: e.target.value, err: '' })} /></L><L label={tl('Odometer ({u}, optional)', { u: calc.u })}><input className="field" type="number" aria-label={tl('Odometer')} aria-describedby="back-odo" style={{ ...mono, borderColor: noteLine(boc.kind) }} value={back.odo} onChange={e => setBack({ ...back, odo: e.target.value, err: '' })} /><OdometerCamera ai={store.ai} aiEnabled={!!calc.g.ai?.enabled} onReading={reading => setBack({ ...back, odo: reading, err: '' })} /></L>{!back.err && <FieldNote id="back-odo" c={boc} />}</Grid>
          {back.err && <span role="alert" style={{ fontSize: 12, color: 'var(--down)' }}>{back.err}</span>}
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
            <button type="button" className="btn" disabled={!back.date || back.date > calc.TODAY} onClick={dateOnly} title={tl('Count the schedule from this date without adding a history entry')} style={{ padding: '0 16px' }}>{tl('Set date only')}</button>
            <button type="button" className="btn-p" disabled={!back.date || back.date > calc.TODAY} onClick={addEntry}>{tl('Add to history')}</button>
          </div>
          </div>
        </div>
      </div>; })()}
    {look && <div onClick={() => setLook(false)} style={{ position: 'fixed', inset: 0, zIndex: 70, background: 'rgba(0,0,0,.6)', display: 'flex', alignItems: narrow ? 'flex-end' : 'center', justifyContent: 'center', padding: narrow ? 0 : 16 }}>
      <div role="dialog" aria-modal="true" aria-label={tl('Search the manual')} onClick={e => e.stopPropagation()} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setLook(false); } }} style={{ width: narrow ? '100%' : 'min(620px,100%)', background: 'var(--card)', border: '1px solid var(--line2)', borderRadius: narrow ? '24px 24px 0 0' : 20, padding: 20, display: 'flex', flexDirection: 'column', gap: 12, boxSizing: 'border-box' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><Icon n="book" s={18} /><span style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 24, flex: 1 }}>{tl('Search the manual')}</span>
          <button type="button" className="plain icon-btn" onClick={() => setLook(false)} aria-label={tl('Close')}><Icon n="x" /></button></div>
        <ManualSearch mans={mans} full onCite={label => { setCite({ label, n: Date.now() }); setLook(false); if (narrow) setMtab('diag'); }} />
      </div>
    </div>}
    {finishing && <FinishInspection title={f.title} date={io.date} items={cl} next={rem} onBack={() => setFinishing(false)} onFinish={finishIt} />}
      {ideas && <div onClick={() => !ideas.busy && setIdeas(null)} style={{ position: 'fixed', inset: 0, zIndex: 80, background: 'rgba(0,0,0,.65)', display: 'grid', placeItems: 'center', padding: 16 }}>
        <div role="dialog" aria-modal="true" aria-label={tl('Suggested parts')} onClick={e => e.stopPropagation()} style={{ background: 'var(--card)', border: '1px solid var(--line2)', borderRadius: 20, padding: 22, width: 'min(560px,100%)', maxHeight: '85vh', overflow: 'auto', display: 'grid', gap: 10 }}>
          <span style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 24, display: 'flex', alignItems: 'center', gap: 8 }}><Icon n="sparkle" s={18} />{tl('Suggested parts')}</span>
          <span style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('For “{title}”. Part numbers are only shown when they\'re in your manual or specs. Tick what to add as Needed.', { title: f.title })}</span>
          {ideas.busy && <div role="status" style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, color: 'var(--mut)' }}><span className="ai-dots" aria-hidden="true"><i /><i /><i /></span>{tl('Working out the parts…')}</div>}
          {ideas.err && <div role="alert" style={{ fontSize: 13, color: 'var(--down)' }}>{ideas.err}</div>}
          {ideas.list && !ideas.list.length && <span style={{ fontSize: 13, color: 'var(--mut)' }}>{tl('AI didn\'t suggest any parts.')}</span>}
          {ideas.list?.map((x, i) => <label key={i} style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 14, cursor: 'pointer' }}>
            <input type="checkbox" checked={x.on} onChange={e => setIdeas({ list: ideas.list!.map((y, j) => (j === i ? { ...y, on: e.target.checked } : y)) })} />
            <span style={{ flex: 1, minWidth: 0 }}>{x.name}{x.partNo && <span className="mono mut" style={{ fontSize: 12 }}> · {x.partNo}</span>}</span>
            <span className="mono mut" style={{ fontSize: 12 }}>{[x.unit ? `${x.qty} ${x.unit}` : x.qty !== 1 ? '×' + x.qty : '', x.src].filter(Boolean).join(' · ')}</span>
          </label>)}
          <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>{!!ideas.list?.length && <button type="button" className="btn-p" onClick={acceptIdeas}>{tl('Add')} {ideas.list.filter(x => x.on).length} {tl('part')}{ideas.list.filter(x => x.on).length === 1 ? '' : 's'}</button>}<button type="button" className="btn" onClick={() => setIdeas(null)}>{ideas.list?.length ? tl('Cancel') : tl('Close')}</button></div>
        </div>
      </div>}
      {receipt && <div style={{ position: 'fixed', inset: 0, zIndex: 80, background: 'rgba(0,0,0,.65)', display: 'grid', placeItems: 'center', padding: 16 }}>
        <div role="dialog" aria-modal="true" aria-label={tl('Review receipt items')} style={{ background: 'var(--card)', border: '1px solid var(--line2)', borderRadius: 20, padding: 22, width: 'min(600px,100%)', maxHeight: '85vh', overflow: 'auto', display: 'grid', gap: 12 }}>
          <h2 style={{ margin: 0, fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 24 }}>{tl('Review receipt items')}</h2><p style={{ fontSize: 12 }}>{tl('The original receipt is attached. Check names, quantities and unit prices before adding.')}</p>
          {!receipt.length && <p>{tl('No items could be extracted. You can add parts manually.')}</p>}
          {receipt.map((item, i) => <div key={i} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <input type="checkbox" aria-label={tl('Include item')} checked={item.selected} onChange={e => setReceipt(receipt.map((x,j) => j === i ? { ...x, selected: e.target.checked } : x))} />
            <input className="field" aria-label={tl('Item name')} value={item.name} onChange={e => setReceipt(receipt.map((x,j) => j === i ? { ...x, name: e.target.value } : x))} />
            <input className="field" aria-label={tl('Quantity')} type="number" min="1" style={{ width: 65 }} value={item.qty} onChange={e => setReceipt(receipt.map((x,j) => j === i ? { ...x, qty: +e.target.value } : x))} />
            <input className="field" aria-label={tl('Unit price')} type="number" min="0" step=".01" style={{ width: 95 }} value={item.cost} onChange={e => setReceipt(receipt.map((x,j) => j === i ? { ...x, cost: +e.target.value } : x))} />
          </div>)}
          <div style={{ display: 'flex', gap: 8 }}><button type="button" className="btn-p" onClick={acceptReceipt}>{tl('Add selected parts')}</button><button type="button" className="btn" onClick={() => setReceipt(null)}>{tl('Cancel')}</button></div>
        </div>
      </div>}
    {pm && (
      <div onClick={() => setPm(null)} style={{ position: 'fixed', inset: 0, zIndex: 70, background: 'rgba(0,0,0,.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
        <form role="dialog" aria-modal="true" aria-label={pm.id ? (pm.kind !== 'part' ? tl('Edit cost') : tl('Edit part')) : pm.kind !== 'part' ? tl('Add cost') : tl('Add part')} onClick={e => e.stopPropagation()} onSubmit={savePm} style={{ width: 'min(440px,100%)', background: 'var(--card)', border: '1px solid var(--line2)', borderRadius: 22, padding: 22, display: 'flex', flexDirection: 'column', gap: 14, boxShadow: 'var(--shadow)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}><span style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 22 }}>{pm.id ? (pm.kind !== 'part' ? tl('Edit cost') : tl('Edit part')) : pm.kind !== 'part' ? tl('Add cost') : tl('Add part')}</span><button type="button" className="plain icon-btn" onClick={() => setPm(null)} title={tl('Close')} aria-label={tl('Close')}><Icon n="x" /></button></div>
          <Grid cols="1fr"><KindPick value={pm.kind} onChange={k => setPm({ ...pm, kind: k })} /></Grid>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: 12 }}>
            <L label={tl('Name')}><input className="field" required autoFocus placeholder={pm.kind === 'part' ? tl('Front brake pads') : pm.kind === 'shipping' ? tl('Freight from the supplier') : tl('Workshop labour')} value={pm.name} onChange={e => setPm({ ...pm, name: e.target.value })} /></L>
            {pm.kind === 'part' ? <L label={tl('Part number')}><input className="field" style={mono} placeholder="e.g. 1K0 698 151" value={pm.partNo} onChange={e => setPm({ ...pm, partNo: e.target.value })} /></L>
              : <L label={tl('Amount ({cur})', { cur: calc.cur })}><input className="field" type="number" step="0.01" style={mono} value={pm.cost} onChange={e => setPm({ ...pm, cost: e.target.value })} /></L>}
          </div>
          <L label={tl('Link')}><input className="field" placeholder="https://…" value={pm.url} onChange={e => setPm({ ...pm, url: e.target.value })} /></L>
          {pm.kind === 'part' && <Grid cols="minmax(0,1fr) 70px 80px minmax(0,1fr)">
            <L label={tl('Price ({cur})', { cur: calc.cur })}><input className="field" type="number" step="0.01" style={mono} value={pm.cost} onChange={e => setPm({ ...pm, cost: e.target.value })} /></L>
            <L label={tl('Qty')}><input className="field" type="number" min="0" step="any" style={mono} value={pm.qty} onChange={e => setPm({ ...pm, qty: e.target.value })} /></L>
            <L label={tl('Unit')}><UnitSel value={pm.unit} onChange={v => setPm({ ...pm, unit: v })} me={me} u={calc.u} /></L>
            <L label={tl('Status')}><select className="field" style={sel} value={pm.status} onChange={e => setPm({ ...pm, status: e.target.value as PM['status'] })}>{PSTAT.filter(x => x !== 'Sold' || pm.status === 'Sold').map(x => <option key={x} value={x}>{tl(x)}</option>)}</select></L>
          </Grid>}
          {pm.kind === 'part' && <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, minHeight: 44 }}><input type="checkbox" checked={!!pm.single} onChange={e => setPm({ ...pm, single: e.target.checked })} style={{ width: 18, height: 18, accentColor: 'var(--acc)', margin: '2px 0 0', flex: 'none' }} />
            <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}><span style={{ fontSize: 14, fontWeight: 600 }}>{tl('Single use')}</span><span style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('Must be new each time. Shown on the step you attach it to.')}</span></span></label>}
          <span style={{ fontSize: 12, color: 'var(--mut)' }}>{pm.kind === 'part' ? tl('The price × qty is added to the task estimate. With a unit, the price is per unit.') : tl('Added to the task estimate and cost. It isn’t a part, so it never goes on the shopping list or holds the job up.')}</span>
          <div style={{ display: 'flex', gap: 8 }}><button type="submit" className="btn-p" style={{ height: 40, padding: '0 20px' }}>{pm.id ? (pm.kind !== 'part' ? tl('Save cost') : tl('Save part')) : pm.kind !== 'part' ? tl('Add cost') : tl('Add part')}</button><Cancel onClick={() => setPm(null)} /></div>
        </form>
      </div>
    )}
    {wb && f.id && <Suspense fallback={null}><Whiteboard store={store} vid={vid} taskId={f.id} title={f.title} add={wbAdd} onAdded={() => setWbAdd([])} onClose={() => setWb(false)} /></Suspense>}
    {sharing && <ShareJob calc={calc} car={veh} store={store} form={f} me={me.id} from={me.name !== 'You' ? me.name : ''} onClose={() => setSharing(false)} />}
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
      <div role="dialog" aria-modal="true" aria-label={isNew ? tl('Add part') : tl('Edit part')} style={{ width: '100%', background: 'var(--card)', borderRadius: '22px 22px 0 0', border: '1px solid var(--line2)', padding: '18px 16px calc(18px + env(safe-area-inset-bottom))', display: 'flex', flexDirection: 'column', gap: 14 }}>
        <span style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 22 }}>{isNew ? tl('Add part') : tl('Edit part')}</span>
        <L label={tl('Part')}><input className="field" autoFocus placeholder={tl('Oil filter')} value={p.name} onChange={e => setP({ ...p, name: e.target.value })} /></L>
        <L label={tl('Part no. or spec')}><input className="field" style={mono} placeholder="W610/3" value={p.partNo} onChange={e => setP({ ...p, partNo: e.target.value })} /></L>
        <Grid><L label={tl('Qty')}><input className="field" type="number" min="0" step="any" inputMode="decimal" style={mono} value={p.qty} onChange={e => setP({ ...p, qty: e.target.value as unknown as number })} /></L><L label={tl('Unit')}><UnitSel value={p.unit} onChange={v => setP({ ...p, unit: v })} me={me} u={u} /></L></Grid>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <button type="button" className="btn-p" disabled={!ok} onClick={save} style={{ height: 44, padding: '0 22px' }}>{isNew ? tl('Add part') : tl('Done')}</button>
          <Cancel onClick={onClose} />
          {!isNew && <button type="button" className="plain" onClick={onRemove} style={{ marginLeft: 'auto', height: 44, color: 'var(--down)', fontSize: 14 }}>{tl('Remove')}</button>}
        </div>
      </div>
    </div>
  );
}
/** A part's unit: the ones turned on in Settings, plus whatever it already has. */
function UnitSel({ value, onChange, me, u, label = tl('Unit'), style }: { value?: string; onChange: (v: string) => void; me: User; u: Calc['u']; label?: string; style?: React.CSSProperties }) {
  const on = unitsOn(me, u), list = UNITS.filter(x => !x.u || on.includes(x.u) || x.u === value);
  return <select className="field" aria-label={label} value={value || ''} onChange={e => onChange(e.target.value)} style={{ ...sel, ...style }}>{list.map(x => <option key={x.u} value={x.u}>{tl(x.label)}</option>)}</select>;
}
function ReminderDialog({ d, set, calc, store, me, nav, narrow, close, dirty }: P<Extract<Dlg, { kind: 'reminder' }>>) {
  const f = d.form, u = calc.u, up = (p: Partial<RemForm>) => set({ ...d, form: { ...f, ...p } });
  const addItem = () => { const t = f.newItem.trim(); if (t) up({ checklist: [...f.checklist, t], newItem: '' }); };
  const save = () => { if (!f.title.trim()) return; store.update(g2 => saveReminder(g2, d.vid, f, me.id, calc.TODAY)); close(); };
  // The job itself is done from its card on To-do.
  const todo = () => { const r = calc.g.reminders.find(x => x.id === f.id); if (r) openSchedule(calc.g, nav, d.vid, r, store.update); };
  const reset = () => nav.ask({ title: tl('Reset reminder?'), body: tl('Restart the saved reminder from today and the current odometer. No service record will be created.'), label: tl('Reset reminder'), fn: () => {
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
  const moreSub = [f.isCheck ? tl('Check') : tl('Service'), rep ? (f.repeatFrom === 'fixed' ? tl('fixed schedule') : tl('counts from when done')) : '', asks.length ? tl('asks for {join}', { join: asks.join(', ') }) : tl('asks for nothing')].filter(Boolean).join(' · ');
  const job = !!f.manual, noun = job ? tl('saved job') : 'reminder';
  const del = () => nav.ask({ title: tl('Delete this {noun}?', { noun }), body: job ? tl('“{x}” will be removed. Tasks started from it stay.', { x: f.title || tl('This job') }) : tl('“{x}” will stop repeating and be removed. Past service entries stay.', { x: f.title || tl('This reminder') }), label: tl('Delete {noun}', { noun }), fn: () => { store.update(g2 => track({ ...g2, reminders: g2.reminders.filter(x => x.id !== f.id) }, me.id, d.vid, tx('deleted reminder "{title}"', { title: f.title }), f.id)); close(); } });
  const start = () => { if (saved) { if (dirty) store.update(g2 => saveReminder(g2, d.vid, f, me.id, calc.TODAY)); startSaved(calc, store, nav, me, { ...saved, ...(dirty ? { title: f.title, notes: f.notes, labour: +f.labour || undefined, priority: f.priority, checklist: f.checklist, parts: f.parts } : {}) }); } };
  return (
    <Shell title={(f.id ? tl('Edit ') : tl('New ')) + noun} width={720} narrow={narrow} onClose={close} onSave={save} dirty={dirty} valid={!!f.title.trim()} cta={f.id ? tl('Save {x}', { x: (job ? 'job' : 'reminder') }) : tl('Add {x}', { x: (job ? 'job' : 'reminder') })}
      footer={<><Cancel onClick={close} />{f.id && <Dots items={job ? [[tl('Start task →'), start], ['Delete', del, true]] : [[tl('Open task →'), todo], ['Reset', reset], ['Delete', del, true]]} />}</>}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><span className="label">{tl('When')}</span><div className="seg-full seg-card"><Seg value={job ? 'job' : 'sched'} opts={[['sched', tl('On a schedule')], ['job', tl('Only when I start it')]]} onPick={v => up({ manual: v === 'job' })} /></div>
        {job && <span style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('A saved job: never due. Start it from New task or Reminders, and the task gets its description, checklist, parts and labour.')}</span>}</div>
      {more && !job && <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><span className="label">{tl('Kind')}</span><div className="seg-full seg-card"><Seg value={f.isCheck ? 'check' : 'service'} opts={[['service', tl('Service')], ['check', tl('Check')]]} onPick={v => up({ isCheck: v === 'check' })} /></div><span style={{ fontSize: 12, color: 'var(--mut)' }}>{f.isCheck ? tl('Pass / fail: each failed item adds a fix-it task to To-do.') : tl('A job to do, like an oil change.')}</span></div>}
      <L label={job ? tl('Job') : tl('Reminder')}><input className="field" required placeholder={job ? tl('Swap to track wheels') : tl('Valve adjustment')} value={f.title} onChange={e => up({ title: e.target.value })} /></L>
      {job || !f.id ? null : !editDue
        ? <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 12px', borderRadius: 12, background: 'var(--card2)' }}>
            <div style={{ flex: 1, minWidth: 0 }}><span className="label">{tl('Next due')}</span><div className="mono" style={{ fontSize: 14, marginTop: 2 }}>{[f.dueDate ? fdate(f.dueDate) : '', f.dueOdo ? calc.dist(+f.dueOdo) : ''].filter(Boolean).join(' or ') || tl('Not set')}</div>
              {hs.length > 0 && <div style={{ fontSize: 12, color: 'var(--mut)', marginTop: 4 }}>{tl('Last done {fdate}{x} ·', { fdate: fdate(hs[0].date), x: +hs[0].odo ? ' at ' + calc.dist(hs[0].odo) : '' })} <button type="button" className="plain" aria-expanded={hist} onClick={() => setHist(!hist)} style={{ fontSize: 12, color: 'var(--acc)' }}>{hist ? tl('Hide history') : tl('History ({length})', { length: hs.length })}</button></div>}</div>
            {<button type="button" className="plain" onClick={() => setEditDue(true)} style={{ fontWeight: 600, flex: 'none', display: 'flex', alignItems: 'center', gap: 6 }}><Icon n="pencil" s={13} />{tl('Edit')}</button>}
          </div>
        : <Grid>
        <L label={tl('Due date')}><input className="field" type="date" value={f.dueDate} onChange={e => up({ dueDate: e.target.value })} /></L>
        <L label={tl('Or at ({u})', { u })}><input className="field" type="number" style={mono} value={f.dueOdo} onChange={e => up({ dueOdo: e.target.value })} /></L>
      </Grid>}
      {saved && hist && !job && <RemHistory r={saved} calc={calc} />}
      {!job && <><Grid>
        <L label={tl('Repeat every')}><div style={{ display: 'flex', gap: 6 }}><input className="field" type="number" min="0" step="any" placeholder={unit === 'years' ? 'e.g. 2' : unit === 'months' ? 'e.g. 6' : 'e.g. 182'} aria-label={tl('Repeat every')} style={{ ...mono, flex: 1, minWidth: 0 }} value={every} onChange={e => putEvery(e.target.value)} /><select className="field" aria-label={tl('Repeat unit')} style={{ ...sel, width: 'auto', flex: 'none' }} value={unit} onChange={e => putEvery(every, e.target.value as keyof typeof PER)}><option value="days">{tl('days')}</option><option value="months">{tl('months')}</option><option value="years">{tl('years')}</option></select></div></L>
        <L label={tl('Repeat every ({u})', { u })}><input className="field" type="number" min="0" placeholder="e.g. 5000" style={mono} value={f.repeatDist} onChange={e => up({ repeatDist: e.target.value })} /></L>
      </Grid>
      <span style={{ fontSize: 12, color: 'var(--mut)', marginTop: -8 }}>{tl('{x}Whichever comes first. Leave blank for a one-off.', { x: !f.id && !f.recId ? tl('Due now until it’s first done. ') : '' })}</span></>}
      {!job && typ && Math.abs(typ - +f.repeatDist) > 0.1 * +f.repeatDist && <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 12, background: 'var(--accs)', fontSize: 12, lineHeight: 1.45 }}>
        <span style={{ flex: 1 }}>{tl('You usually do this every ~{fmtDist}. Match the repeat to it?', { fmtDist: fmtDist(Math.round(typ), u) })}</span>
        <button type="button" className="plain dim" onClick={() => up({ repeatDist: String(Math.round(typ / 100) * 100) })} style={{ fontWeight: 600 }}>{tl('Use {toLocaleString}', { toLocaleString: (Math.round(typ / 100) * 100).toLocaleString(locale()) })}</button>
      </div>}
      {more && rep && !job && <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ minWidth: 0 }}><div style={{ fontSize: 14 }}>{tl('Next due counts from')}</div><div style={{ fontSize: 12, color: 'var(--mut)' }}>{f.repeatFrom === 'fixed' ? tl('Keeps the original schedule, even if you do it early or late') : tl('Counts from the date and odometer when you log it')}</div></div>
        <div role="radiogroup" style={{ display: 'flex', gap: 4, padding: 4, background: 'var(--card2)', borderRadius: 12 }}>
          {([['done', tl('When it’s done')], ['fixed', tl('Fixed schedule')]] as const).map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={f.repeatFrom === k} className="plain" onClick={() => up({ repeatFrom: k })} style={{ padding: '6px 12px', borderRadius: 9, fontSize: 13, background: f.repeatFrom === k ? 'var(--acc)' : 'transparent', color: f.repeatFrom === k ? 'var(--accfg)' : 'var(--mut)' }}>{l}</button>)}
        </div>
      </div>}
      {(!f.isCheck || job) && <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <Head label={tl('Parts')} count={f.parts.length ? `${f.parts.length} part${f.parts.length > 1 ? 's' : ''}` : ''} />
        <span style={{ fontSize: 12, color: 'var(--mut)', marginTop: -4 }}>{job ? tl('Added to the task as Needed each time you start it.') : tl('Added to the To-do card as Needed each time this comes due.')}</span>
        {!narrow && <>
        {f.parts.map((p, i) => { const put = (q: Partial<RemPart>) => up({ parts: f.parts.map((x, j) => (j === i ? { ...x, ...q } : x)) }); return (
            <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input aria-label={tl('Part {x} name', { x: i + 1 })} className="field" placeholder={tl('Oil filter')} value={p.name} onChange={e => put({ name: e.target.value })} style={{ height: 36, flex: 3, minWidth: 0, fontSize: 13 }} />
                <input aria-label={tl('Part {x} number', { x: i + 1 })} className="field" placeholder={tl('Part no. or spec')} value={p.partNo} onChange={e => put({ partNo: e.target.value })} style={{ ...mono, height: 36, flex: 2, minWidth: 0, fontSize: 12 }} />
                <input aria-label={tl('Part {x} quantity', { x: i + 1 })} className="field" type="number" min="0" step="any" value={p.qty} onChange={e => put({ qty: e.target.value as unknown as number })} style={{ ...mono, height: 36, width: 72, flex: 'none', fontSize: 13 }} />
                <UnitSel label={tl('Part {x} unit', { x: i + 1 })} value={p.unit} onChange={v => put({ unit: v })} me={me} u={u} style={{ height: 36, width: 'auto', flex: 'none', fontSize: 13, padding: '0 8px' }} />
                <button type="button" className="plain ghost-del" onClick={() => up({ parts: f.parts.filter((_, j) => j !== i) })} title={tl('Remove')} aria-label={tl('Remove part {x}', { x: i + 1 })} style={{ width: 32, height: 32, flex: 'none', borderRadius: 9, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--mut)' }}><Icon n="x" s={14} /></button>
            </div>); })}
        </>}
        {narrow && f.parts.map((p, i) => (
          <div key={i} className="row" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0' }}>
            <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.name || tl('Untitled part')}</div><div className="mono mut" style={{ fontSize: 11 }}>{[p.partNo, fmtQty({ qty: toQty(p.qty), unit: p.unit }) || '×1'].filter(Boolean).join(' · ')}</div></div>
            <button type="button" className="plain" onClick={() => setPe({ i, p: { ...p } })} style={{ height: 44, padding: '0 6px', fontWeight: 600, fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}><Icon n="pencil" s={13} />{tl('Edit')}</button>
          </div>))}
        <button type="button" className="plain to-fg" onClick={() => (narrow ? setPe({ i: -1, p: { name: '', partNo: '', qty: 1, unit: '' } }) : up({ parts: [...f.parts, { name: '', partNo: '', qty: 1, unit: '' }] }))} style={{ alignSelf: 'flex-start', display: 'flex', alignItems: 'center', gap: 6, height: 36, color: 'var(--mut)', fontSize: 14 }}><Icon n="plus" s={15} />{tl('Add part')}</button>
        {pe && <PartSheet part={pe.p} isNew={pe.i < 0} me={me} u={u} onClose={() => setPe(null)}
          onSave={q => { up({ parts: pe.i < 0 ? [...f.parts, q] : f.parts.map((x, j) => (j === pe.i ? q : x)) }); setPe(null); }}
          onRemove={() => { up({ parts: f.parts.filter((_, j) => j !== pe.i) }); setPe(null); }} />}
      </div>}
      {more && !job && <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <span className="label">{tl('When marking done, ask for')}</span>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {([['cost', tl('Cost')], ['odo', tl('Odometer')], ['notes', tl('Notes')]] as const).map(([k, l]) => { const on = f.tpl[k]; return <button key={k} type="button" className="plain" aria-pressed={on} onClick={() => up({ tpl: { ...f.tpl, [k]: !on } })} style={{ display: 'flex', alignItems: 'center', gap: 6, height: 32, padding: '0 12px', borderRadius: 999, border: `1px solid ${on ? 'var(--acc)' : 'var(--line2)'}`, background: on ? 'var(--accs)' : 'transparent', color: on ? 'var(--fg)' : 'var(--mut)', fontSize: 13 }}>{on && <Icon n="check" s={13} w={2.4} />}{tl(l)}</button>; })}
        </div>
      </div>}
      {(f.isCheck || job) && <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <Head label={tl('Checklist')} count={f.checklist.length ? `${f.checklist.length} item${f.checklist.length > 1 ? 's' : ''}` : ''} />
        {f.checklist.map((t, i) => (
          <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <span style={{ width: 18, height: 18, flex: 'none', borderRadius: 5, border: '2px solid var(--line2)' }} />
            <input aria-label={tl('Checklist item {x}', { x: i + 1 })} className="field" value={t} onChange={e => up({ checklist: f.checklist.map((x, j) => (j === i ? e.target.value : x)) })} style={{ height: 36, flex: 1, fontSize: 13 }} />
            <button type="button" className="plain ghost-del" onClick={() => up({ checklist: f.checklist.filter((_, j) => j !== i) })} title={tl('Remove')} aria-label={tl('Remove item')} style={{ width: 32, height: 32, flex: 'none', borderRadius: 9, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--mut)' }}><Icon n="x" s={14} /></button>
          </div>
        ))}
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <span style={{ width: 18, height: 18, flex: 'none', borderRadius: 5, border: '2px dashed var(--line2)' }} />
          <input aria-label={tl('New checklist item')} className="field" placeholder={tl('Add a tick box, e.g. Inspect tyre tread')} value={f.newItem} onChange={e => up({ newItem: e.target.value })} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addItem(); } }} style={{ height: 36, flex: 1, fontSize: 13 }} />
          <button type="button" className="plain" onClick={addItem} style={{ height: 36, padding: '0 14px', flex: 'none', borderRadius: 999, fontSize: 13, fontWeight: 600, background: has ? 'var(--acc)' : 'var(--card2)', color: has ? 'var(--accfg)' : 'var(--mut)', display: 'flex', alignItems: 'center' }}>{tl('Add')}</button>
        </div>
      </div>}
      <Grid>
        <L label={tl('Labour estimate ({x})', { x: calc.g.settings.currency || '$' })}><input className="field" type="number" min="0" step="any" placeholder="0" aria-label={tl('Labour estimate')} style={mono} value={f.labour} onChange={e => up({ labour: e.target.value })} /></L>
        <L label={tl('Priority')}><select className="field" aria-label={tl('Priority')} style={sel} value={f.priority} onChange={e => up({ priority: e.target.value as RemForm['priority'] })}>{['High', 'Medium', 'Low'].map(x => <option key={x} value={x}>{tl(x)}</option>)}</select></L>
      </Grid>
      <L label={job ? tl('Description') : tl('Notes')}><textarea className="field" placeholder={job ? tl('Copied into the task, e.g. torque wheel nuts to 100 Nm, recheck after 50 km') : tl('Anything to remember, e.g. use the Motul oil, check the rear diff too')} value={f.notes} onChange={e => up({ notes: e.target.value })} style={{ height: 'auto', minHeight: 64, resize: 'vertical', padding: '10px 12px', lineHeight: 1.5 }} /></L>
      {manualRefs(f.notes, calc.g.vehicles.find(x => x.id === d.vid)?.manuals || []).length > 0 && <span style={{ fontSize: 12, color: 'var(--mut)', marginTop: -6 }}>{tl('Manual pages:')} <RefText text={f.notes} mans={calc.g.vehicles.find(x => x.id === d.vid)?.manuals || []} /></span>}
      {!more && !job && <MoreLink onClick={() => setMore(true)} sub={f.id ? moreSub : tl('check instead of service, what to ask when done')}>{tl('More options')}</MoreLink>}
      {f.recId && <span style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('Set from a history entry: the repeat counts from that entry.')}</span>}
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
  const gapLine = (k: string, txt: string, late?: boolean) => <div key={k} className="mono" style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 11, color: 'var(--mut)', padding: '2px 0' }}>{txt}{late && <span style={{ color: 'var(--down)' }}>{tl('over interval')}</span>}</div>;
  const dot = (bg: string, extra = {}) => <span style={{ position: 'absolute', left: -21, top: 9, width: 10, height: 10, borderRadius: '50%', background: bg, ...extra }} />;
  const shown = all ? hs : hs.slice(0, 1);
  return <>
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <Head label={tl('History')} count={`${hs.length} service${hs.length === 1 ? '' : 's'}`} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', paddingLeft: 22 }}>
          <div style={{ position: 'absolute', left: 5, top: 10, bottom: 10, width: 2, background: 'var(--line)' }} />
          {!r.done && (next || r.dueOdo !== '') && <>
            <div style={{ position: 'relative', display: 'flex', alignItems: 'baseline', gap: 10, padding: '4px 0', fontSize: 13 }}>{dot('var(--card)', { border: '2px dashed #e8b04b' })}<span style={{ fontWeight: 600 }}>{tl('Next')}</span><span style={{ color: 'var(--mut)', flex: 1 }}>{[next ? fdate(next) : '', r.dueOdo !== '' && r.dueOdo != null ? calc.dist(r.dueOdo) : ''].filter(Boolean).join(' or ')}</span><span className="pill" style={{ background: tint(info.color, '22'), color: info.color }}>{info.status}</span></div>
            {(+(r.repeatDist || 0) || +(r.repeatDays || 0)) > 0 && gapLine('sched', [+(r.repeatDist || 0) ? '+' + calc.dist(r.repeatDist) : '', +(r.repeatDays || 0) ? mo(+r.repeatDays!) + ' mo' : ''].filter(Boolean).join(' · ') + ' scheduled')}
          </>}
          {shown.map((h, i) => {
            const prev = hs[i + 1], dk = prev && +h.odo && +prev.odo ? +h.odo - +prev.odo : 0, dd = prev ? days(prev.date, h.date) : 0;
            const late = !!prev && ((+(r.repeatDist || 0) > 0 && dk > +r.repeatDist!) || (+(r.repeatDays || 0) > 0 && dd > +r.repeatDays!));
            const who = person(g, h.by)?.name || (h.where === 'shop' ? tl('Workshop') : '');
            return <div key={h.id} style={{ display: 'contents' }}>
              <div style={{ position: 'relative', display: 'flex', alignItems: 'baseline', gap: 10, padding: '4px 0', fontSize: 13 }}>{dot('var(--up)')}<span style={{ width: 92, flex: 'none' }}>{fdate(h.date)}</span><span style={{ color: 'var(--mut)', flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{[who, h.cost != null ? calc.money(h.cost) : ''].filter(Boolean).join(' · ') || h.title}</span><span className="mono">{+h.odo ? calc.dist(h.odo) : ''}</span></div>
              {all && prev && gapLine('g' + h.id, [dk ? '+' + calc.dist(dk) : '', mo(dd) + ' mo'].filter(Boolean).join(' · '), late)}
            </div>;
          })}
        </div>
        {hs.length > 1 && <button type="button" className="plain hov" onClick={() => setAll(!all)} style={{ alignSelf: 'flex-start', display: 'flex', alignItems: 'center', gap: 6, height: 30, padding: '0 12px', marginLeft: 16, borderRadius: 999, border: '1px solid var(--line2)', fontSize: 12 }}>{all ? tl('Show less') : tl('Show all history · {x} more', { x: hs.length - 1 })}<Icon n="chevron" s={13} style={{ transform: all ? 'rotate(180deg)' : 'none' }} /></button>}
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
  const oc = bad ? { kind: '' as const, text: '' } : odoCheck(g, d.vid, f.reading, calc.TODAY, { u, perDay: calc.kmPerDay(d.vid), strict: true });
  const rows = [...(v.odoLog || []).map(x => ({ date: x.date, odo: +x.odo, src: x.src === 'correction' ? tl('Correction') : x.src === 'import' ? tl('Imported') : tl('Odometer update') })),
    ...g.records.filter(r => r.vid === v.id && +r.odo > 0).map(r => ({ date: r.date, odo: +r.odo, src: r.type === 'Fuel' ? tl('Fill-up') : r.title }))].sort((a, b) => b.date.localeCompare(a.date) || b.odo - a.odo).slice(0, 6);
  const save = () => { if (!valid) return; store.update(g2 => setOdometer(g2, d.vid, f.cur, String(nx - f.cur), '', me.id, calc.TODAY)); close(); };
  return (
    <Shell title={tl('Update odometer')} narrow={narrow} onClose={close} onSave={save} dirty={dirty} valid={valid} cta={tl('Save reading')} footer={<Cancel onClick={close} />}>
      {d.pick && <L label={tl('Which car?')}><select className="field" style={sel} value={d.vid} onChange={e => set({ ...d, vid: e.target.value, form: odoForm(calc, e.target.value) })}>{g.vehicles.filter(x => !x.sold).map(x => <option key={x.id} value={x.id}>{(x.nickname || x.model) + (x.plate ? ' · ' + x.plate : '')}</option>)}</select></L>}
      <L label={tl('Odometer reading ({u})', { u })}>
        <input className="field" type="number" min="0" step="1" autoFocus placeholder={String(f.cur)} aria-describedby="odo-note" style={{ ...mono, borderColor: noteLine(bad ? 'red' : oc.kind) }} value={f.reading} onChange={e => set({ ...d, form: { ...f, reading: e.target.value } })} />
        <OdometerCamera ai={store.ai} aiEnabled={!!g.ai?.enabled} onReading={reading => set({ ...d, form: { ...f, reading } })} />
      </L>
      {f.reading.trim() !== '' && <div className="mono" style={{ display: 'flex', alignItems: 'baseline', gap: 10, padding: '12px 14px', borderRadius: 12, background: 'var(--card2)' }}>
        <span className="mut" style={{ fontSize: 13 }}>{f.cur.toLocaleString(locale())} {u}</span><span className="mut">→</span><span style={{ fontSize: 18, fontWeight: 700, color: bad ? 'var(--down)' : oc.kind === 'amber' ? 'var(--warn)' : nx > f.cur ? 'var(--up)' : 'var(--fg)' }}>{Number.isFinite(nx) ? nx.toLocaleString(locale()) : '—'} {u}</span>{valid && <span className="mut" style={{ fontSize: 12 }}>+{(nx-f.cur).toLocaleString(locale())} {u}</span>}
      </div>}
      {bad ? <span id="odo-note" role="alert" style={{ fontSize: 12, color: 'var(--down)' }}>{tl('Enter a valid whole-number reading at or above the current odometer. Correct an incorrect historical reading in Service history.')}</span> : <FieldNote id="odo-note" c={oc} />}
      {rows.length > 0 && <div style={{ display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', paddingBottom: 6 }}><span className="label">{tl('Recent readings')}</span><span style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('≈ {round} {u}/week', { round: Math.round(calc.kmPerDay(v.id) * 7), u })}</span></div>
        {rows.map((r, i) => <div key={i} className="row" style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '7px 0', fontSize: 13 }}><span style={{ minWidth: 0 }}>{fdate(r.date)} <span className="mut">· {r.src}</span></span><span className="mono" style={{ flex: 'none', whiteSpace: 'nowrap' }}>{r.odo.toLocaleString(locale())} {u}</span></div>)}
      </div>}
    </Shell>
  );
}

// ---------- Add vehicle ----------
/** VIN with Look up, which fills in what it finds. */
export function VinField({ f, up, store }: { f: VehForm; up: (p: Partial<VehForm>) => void; store: Store }) {
  const [vinMsg, setVinMsg] = useState<{ ok: boolean; t: string } | null>(null), [vinBusy, setVinBusy] = useState(false);
  const lookup = async () => {
    setVinBusy(true); setVinMsg(null);
    const r = await store.api('GET', '/api/vin/' + encodeURIComponent((f.vin || '').trim()));
    setVinBusy(false);
    if (!r.ok) return setVinMsg({ ok: false, t: r.json.error || tl('Couldn’t look that up.') });
    const x = r.json as VinInfo;
    up({ ...(x.year ? { year: String(x.year) } : {}), ...(x.make ? { make: x.make } : {}), ...(x.model ? { model: x.model } : {}), engine: x.engine || f.engine, transmission: x.transmission || f.transmission, fuelSystem: x.fuelSystem || f.fuelSystem });
    setVinMsg({ ok: true, t: [tl('Filled in from the VIN. Check them, as the lookup knows some markets better than others.'), x.engine && tl('Engine: {x}', { x: x.engine })].filter(Boolean).join(' ') });
  };
  return <>
        <L label={tl('VIN (optional)')} full><span style={{ display: 'flex', gap: 8 }}>
          <input className="field" placeholder={tl('17 letters and digits, to fill in the rest')} style={{ ...mono, flex: 1, minWidth: 0 }} maxLength={17} value={f.vin || ''} onChange={e => { up({ vin: e.target.value }); setVinMsg(null); }} onKeyDown={e => { if (e.key === 'Enter' && vinOk(f.vin)) { e.preventDefault(); void lookup(); } }} />
          <button type="button" className="btn" disabled={!vinOk(f.vin) || vinBusy} onClick={lookup} style={{ flex: 'none' }}>{vinBusy ? tl('Looking up…') : tl('Look up')}</button>
        </span></L>
        {vinMsg && <span role={vinMsg.ok ? 'status' : 'alert'} style={{ gridColumn: '1 / -1', fontSize: 12, lineHeight: 1.45, color: vinMsg.ok ? 'var(--mut)' : 'var(--down)' }}>{vinMsg.t}</span>}
  </>;
}

/** When each usual service was last done. */
function LastServices({ last, set, TODAY }: { last?: LastSvcs; set: (l: LastSvcs) => void; TODAY: string }) {
  const svc: [(typeof SVC_TPL)[number], string][] = [['Oil change', 'Engine oil'], ['Air filter', 'Air filter'], ['Brake fluid change', 'Brake fluid']];
  return <>
        <span style={{ fontSize: 13, color: 'var(--mut)', lineHeight: 1.45 }}>{tl('When were these last done? “Not sure” starts the reminder from today instead of showing years overdue.')}</span>
        {svc.map(([k, l]) => { const s = last?.[k] || { date: '', unsure: false }, put = (x: Partial<typeof s>) => set({ ...last, [k]: { ...s, ...x } }); return (
          <div key={k} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span className="label">{tl('{l} · last changed', { l })}</span>
            <div style={{ display: 'flex', gap: 10 }}>
              <span style={{ flex: 1, minWidth: 0 }}>{s.unsure ? <span className="field" style={{ display: 'flex', alignItems: 'center', boxSizing: 'border-box', color: 'var(--mut)' }}>{tl('Not sure')}</span> : <DateField label={tl('{l} last changed', { l })} value={s.date} onChange={x => put({ date: x > TODAY ? TODAY : x, unsure: false })} placeholder={tl('Skip')} />}</span>
              <button type="button" className="plain" aria-pressed={s.unsure} onClick={() => put({ unsure: !s.unsure, date: '' })} style={{ height: 40, padding: '0 12px', borderRadius: 10, fontSize: 13, border: `1px solid ${s.unsure ? 'var(--fg)' : 'var(--line2)'}`, color: s.unsure ? 'var(--fg)' : 'var(--mut)' }}>{tl('Not sure')}</button>
            </div>
          </div>); })}
  </>;
}

/** Last-service dates for a car added without them (Finish setting up, on Home). */
function ServicesDialog({ d, set, calc, store, narrow, close, done, dirty }: P<Extract<Dlg, { kind: 'services' }>>) {
  const v = calc.g.vehicles.find(x => x.id === d.vid);
  return <Shell title={tl('Last services')} byLine={v && (v.nickname || v.model)} narrow={narrow} onClose={close} dirty={dirty} valid cta={tl('Save')} footer={<Cancel onClick={close} />}
    onSave={() => { store.update(g => seedServices(g, d.vid, d.last, calc.TODAY)); done(); }}>
    <LastServices last={d.last} set={last => set({ ...d, last })} TODAY={calc.TODAY} />
  </Shell>;
}

function VehicleDialog({ d, set, calc, store, me, nav, narrow, close }: P<Extract<Dlg, { kind: 'vehicle' }>>) {
  const f = d.form, u = calc.u, up = (p: Partial<VehForm>) => set({ ...d, form: { ...f, ...p } });
  const [step, setStep] = useState(1), [then, setThen] = useState<'' | 'book' | 'schedule' | 'file'>(d.then || '');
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
  return (
    <Stepped kicker={tl('Add a car')} step={step} steps={3} title={[tl('Identity'), tl('Registration'), tl('Last services')][step - 1]} narrow={narrow} onClose={close} onBack={step > 1 ? () => setStep(step - 1) : undefined}
      next={step === 3 ? tl('Add car') : tl('Next')} final={step === 3} nextOff={step === 1 && !valid} onNext={() => (step === 3 ? save() : setStep(step + 1))}>
      {step === 1 && <Grid>
        <VinField f={f} up={up} store={store} />
        {fld(tl('Nickname'), <input className="field" placeholder={tl('Optional')} value={f.nickname} onChange={e => up({ nickname: e.target.value })} />, true)}
        {fld(tl('Make'), <input className="field" required placeholder={tl('Mazda')} value={f.make} onChange={e => up({ make: e.target.value })} />)}
        {fld(tl('Model'), <input className="field" required placeholder={tl('MX-5')} value={f.model} onChange={e => up({ model: e.target.value })} />)}
        {fld(tl('Year'), <input className="field" type="number" inputMode="numeric" required placeholder="1991" value={f.year} onChange={e => up({ year: e.target.value })} />)}
        {fld(tl('Odometer ({u})', { u }), <input className="field" type="number" inputMode="numeric" style={mono} value={f.odometer} onChange={e => up({ odometer: e.target.value })} />)}
      </Grid>}
      {step === 2 && <>
        <Grid>
          {fld(tl('Plate'), <input className="field" placeholder={tl('ABC-123')} style={mono} value={f.plate} onChange={e => up({ plate: e.target.value })} />)}
          {fld(tl('Rego expiry'), <DateField label={tl('Rego expiry')} value={f.regoExpiry} onChange={x => up({ regoExpiry: x })} placeholder={tl('Not set')} />)}
          {fld(tl('Insurance renewal'), <DateField label={tl('Insurance renewal')} value={f.insuranceRenewal || ''} onChange={x => up({ insuranceRenewal: x })} placeholder={tl('Not set')} />, true)}
        </Grid>
        <span style={{ fontSize: 12, color: 'var(--mut)', lineHeight: 1.45 }}>{tl('These set your rego and insurance reminders, and stay in step with them.')}</span>
      </>}
      {step === 3 && <>
        <LastServices last={f.last} set={last => up({ last })} TODAY={calc.TODAY} />
        <span className="label" style={{ marginTop: 6 }}>{tl('Got the paperwork?')}</span>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {([['book', tl('Import service book'), 'camera'], ['schedule', tl('Import service schedule'), 'file'], ['file', tl('Import another app’s CSV'), 'file']] as const).map(([k, l, ic]) => (
            <button key={k} type="button" className="plain" aria-pressed={then === k} onClick={() => setThen(then === k ? '' : k)} style={{ height: 40, padding: '0 14px', borderRadius: 10, fontSize: 13, display: 'flex', alignItems: 'center', gap: 6, border: `1px solid ${then === k ? 'var(--fg)' : 'var(--line2)'}`, color: then === k ? 'var(--fg)' : 'var(--mut)' }}><Icon n={ic} s={14} />{l}</button>))}
        </div>
        <span style={{ fontSize: 12, color: 'var(--mut)' }}>{then ? tl('After adding the car, Garage opens the {x} import.', { x: then === 'book' ? 'service book' : then === 'file' ? 'file' : 'service schedule' }) : tl('You can add more reminders later from the car, or import the service book, schedule or another app’s CSV from its Details.')}</span>
      </>}
    </Stepped>
  );
}

// ---------- Part ----------
/** Part, Labour, Shipping or Fuel. The latter three are costs on a job, not parts. */
function KindPick({ value, onChange }: { value: 'part' | CostKind; onChange: (k: 'part' | CostKind) => void }) {
  return <div role="radiogroup" aria-label={tl('Type')} style={{ gridColumn: '1/-1', display: 'flex', flexDirection: 'column', gap: 6 }}><span className="label">{tl('Type')}</span><div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
    {(['part', 'labour', 'shipping', 'fuel'] as const).map(k => { const on = value === k; return <button key={k} type="button" role="radio" aria-checked={on} className="plain" onClick={() => onChange(k)} style={{ height: 32, padding: '0 12px', borderRadius: 999, fontSize: 13, border: `1px solid ${on ? 'var(--acc)' : 'var(--line2)'}`, background: on ? 'var(--accs)' : 'transparent', color: on ? 'var(--fg)' : 'var(--mut)' }}>{k === 'part' ? tl('Part') : COSTNAME[k]}</button>; })}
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
  const selling = !isCostF && f.status === 'Sold', ok = !!f.name.trim() && (!selling || (f.soldPrice !== '' && +f.soldPrice >= 0));
  const sale = selling && f.soldPrice !== '' ? partSale({ cost: +f.cost || 0, qty: toQty(f.qty), sold: { price: +f.soldPrice, date: '' } } as Part) : null;
  const save = () => {
    if (!ok) return;
    const cost = f.kind !== 'part', name = f.name.trim(), sold = !cost && f.status === 'Sold';
    // A cost has no part number, quantity or status; it is just an amount on a job.
    const data = { name, partNo: cost ? '' : f.partNo, vendor: f.vendor, qty: cost ? 1 : toQty(f.qty), unit: cost ? undefined : f.unit || undefined, cost: +f.cost || 0, status: cost ? 'Installed' as const : f.status, cardId: f.cardId || null, url: f.url.trim(), kind: kindToSave(f.kind, name), single: cost ? undefined : f.single || undefined, sold: sold ? { price: Math.round(+f.soldPrice * 100) / 100, date: f.soldDate || today() } : undefined };
    store.update(g2 => track(f.id ? { ...g2, parts: g2.parts.map(p => (p.id === f.id ? { ...p, ...data } : p)) } : { ...g2, parts: [...g2.parts, { id: uid(), vid: d.vid, ...data, by: me.id, at: new Date().toISOString() }] }, me.id, d.vid, cost ? (f.id ? tx('edited {kind} cost "{name}"', { kind: f.kind, name: data.name }) : tx('added {kind} cost "{name}"', { kind: f.kind, name: data.name })) : f.id ? tx('edited part "{name}"', { name: data.name }) : tx('added part "{name}"', { name: data.name })));
    done();
  };
  return (
    <Shell title={f.id ? (isCostF ? tl('Edit cost') : tl('Edit part')) : isCostF ? tl('Add cost') : tl('Add part')} narrow={narrow} onClose={close} onSave={save} dirty={dirty} valid={ok} cta={f.id ? (isCostF ? tl('Save cost') : tl('Save part')) : isCostF ? tl('Add cost') : tl('Add part')} footer={<Cancel onClick={close} />}>
      <Grid>
        <KindPick value={f.kind} onChange={k => up({ kind: k })} />
        <L label={tl('Name')}><input className="field" required placeholder={isCostF ? (f.kind === 'shipping' ? tl('e.g. Freight from the supplier') : f.kind === 'fuel' ? tl('e.g. Fuel for the trip') : tl('e.g. Workshop labour')) : tl('e.g. Front brake pads')} value={f.name} onChange={e => up({ name: e.target.value })} /></L>
        {isCostF ? <L label={tl('Amount ({cur})', { cur: calc.cur })}><input className="field" type="number" step="0.01" style={mono} value={f.cost} onChange={e => up({ cost: e.target.value })} /></L> : <>
        <L label={tl('Part number')}><input className="field" style={mono} placeholder="e.g. 1K0 698 151" value={f.partNo} onChange={e => up({ partNo: e.target.value })} /></L>
        <L label={tl('Qty')}><div style={{ display: 'flex', gap: 6 }}><input className="field" type="number" min="0" step="any" aria-label={tl('Quantity')} style={{ ...mono, flex: 1, minWidth: 0 }} value={f.qty} onChange={e => up({ qty: e.target.value })} /><UnitSel value={f.unit} onChange={v => up({ unit: v })} me={me} u={calc.u} style={{ width: 'auto', flex: 'none' }} /></div></L>
        <L label={f.unit ? tl('Cost (per {unit})', { unit: f.unit }) : tl('Cost (each)')}><input className="field" type="number" step="0.01" style={mono} value={f.cost} onChange={e => up({ cost: e.target.value })} /></L>
        <div role="radiogroup" aria-label={tl('Status')} style={{ gridColumn: '1/-1', display: 'flex', flexDirection: 'column', gap: 6 }}><span className="label">{tl('Status')}</span><div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {PSTAT.map(x => { const on = f.status === x; return <button key={x} type="button" role="radio" aria-checked={on} className="plain" onClick={() => up({ status: x })} style={{ height: 32, padding: '0 12px', borderRadius: 999, fontSize: 13, border: `1px solid ${on ? 'var(--acc)' : 'var(--line2)'}`, background: on ? 'var(--accs)' : 'transparent', color: on ? 'var(--fg)' : 'var(--mut)' }}>{tl(x)}</button>; })}
        </div></div>
        <label style={{ gridColumn: '1/-1', display: 'flex', alignItems: 'flex-start', gap: 10, minHeight: 44 }}><input type="checkbox" checked={!!f.single} onChange={e => up({ single: e.target.checked })} style={{ width: 18, height: 18, accentColor: 'var(--acc)', margin: '2px 0 0', flex: 'none' }} />
          <span style={{ display: 'flex', flexDirection: 'column', gap: 2 }}><span style={{ fontSize: 14, fontWeight: 600 }}>{tl('Single use')}</span><span style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('Must be new each time. Shown on the step you attach it to.')}</span></span></label>
        {selling && <>
          <L label={tl('Sold for ({cur}, all of them)', { cur: calc.cur })}><input className="field" type="number" min="0" step="0.01" required autoFocus style={mono} value={f.soldPrice} onChange={e => up({ soldPrice: e.target.value })} /></L>
          <L label={tl('Sold on')}><input className="field" type="date" value={f.soldDate || today()} onChange={e => up({ soldDate: e.target.value })} /></L>
          {sale && <span style={{ gridColumn: '1/-1', fontSize: 13, color: sale.net < 0 ? 'var(--down)' : 'var(--up)' }}>{sale.net < 0 ? tl('A loss of {money} on the {money2} it cost. It’s added to the car’s costs.', { money: calc.money(-sale.net, true), money2: calc.money(sale.paid, true) }) : tl('A profit of {money} on the {money2} it cost.', { money: calc.money(sale.net, true), money2: calc.money(sale.paid, true) })}</span>}
        </>}
        </>}
        {!more && <span style={{ gridColumn: '1/-1' }}><MoreLink onClick={() => setMore(true)}>{isCostF ? tl('Supplier, link, task') : tl('Vendor, link, task')}</MoreLink></span>}
        {more && <>
        <L label={tl('Vendor')}><input className="field" list="part-vendors" value={f.vendor} onChange={e => up({ vendor: e.target.value })} /><datalist id="part-vendors">{vendors.map(x => <option key={x} value={x} />)}</datalist></L>
        <L label={tl('Link')} full><input className="field" placeholder="https://…" value={f.url} onChange={e => up({ url: e.target.value })} /></L>
        <L label={tl('For task')} full><Lookup label={tl('For task')} placeholder={tl('Not linked to a task')} empty={tl('No matching tasks')} value={f.cardId} onChange={v => up({ cardId: v })}
          items={[{ value: '', label: tl('Not linked to a task') }, ...(['backlog', 'next', 'parts', 'progress', 'done'] as Col[]).flatMap(k => board[k].map(c => ({ value: c.id, label: c.title, detail: [tnum(c), COLNAME[k]].filter(Boolean).join(' · ') })))]} /></L>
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
          <button type="button" className="plain icon-btn" onClick={onClose} title={tl('Close')} aria-label={tl('Close')}><Icon n="x" /></button>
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
    store.update(g2 => { const vehicles = g2.vehicles.map(x => (x.id === d.vid ? { ...x, sold: { date: f.date || today(), price: f.price === '' ? null : +f.price, to: f.to.trim() } } : x)); return track({ ...g2, vehicles, reminders: syncRego(vehicles, g2.reminders) }, me.id, d.vid, tx('marked the car as sold')); });
    done();
  };
  const inp = { height: 40, minWidth: 0, borderRadius: 10, border: '1px solid var(--line2)', background: 'var(--card2)', color: 'var(--fg)', padding: '0 12px', fontSize: 14 };
  return (
    <Panel title={tl('Mark as sold')} sub={v.nickname || ''} onClose={close}>
      <form onSubmit={save} style={{ padding: '16px 22px 20px', display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 12 }}>
          <L label={tl('Date sold')}><input type="date" style={inp} value={f.date} onChange={e => up({ date: e.target.value })} /></L>
          <L label={tl('Sale price')}><input type="number" min="0" placeholder={tl('Optional')} style={{ ...inp, ...mono }} value={f.price} onChange={e => up({ price: e.target.value })} /></L>
          <L label={tl('Sold to')}><input placeholder={tl('Optional')} style={inp} value={f.to} onChange={e => up({ to: e.target.value })} /></L>
        </div>
        <span style={{ fontSize: 13, color: 'var(--mut)', lineHeight: 1.5 }}>{tl('Archives the car and stops its reminders. History stays, and you can undo it. Export the paperwork first if the buyer needs it.')}</span>
        <div style={{ display: 'flex', gap: 8 }}><button type="submit" className="btn-p" style={{ padding: '0 18px' }}>{tl('Mark as sold')}</button><button type="button" className="btn" onClick={close}>{tl('Cancel')}</button></div>
      </form>
    </Panel>
  );
}

const PAPER_NAME = { rego: tl('Rego certificate'), rwc: tl('Roadworthy certificate'), insurance: tl('Insurance policy') } as const;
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
    setWs({ ...cur, tidying: false, err: r.error || (t.some(Boolean) ? '' : tl('The AI didn’t return anything usable. Edit the names yourself, or try again.')), items: cur.items!.map((x, i) => (t[i] ? { ...x, ...t[i]!, qty: x.qty } : x)) });
  };
  const readWs = async (it: InboxItem) => {
    const r = it.files.find(readable); if (!r) return;
    setWs({ id: it.id, busy: true });
    try {
      const b = await (await fetch(r.src)).blob(), items = await receiptItems(new File([b], r.name, { type: r.type }), g.ai?.enabled ? store.ai : undefined);
      setWs(items.length ? { id: it.id, items: items.map(x => ({ ...x, as: guessAs(x.name, g) })) } : { id: it.id, err: tl('No items with a price were found on this receipt.') });
    } catch (e) { setWs({ id: it.id, err: (e as Error).message }); }
  };
  const fileWs = (it: InboxItem) => {
    const items = (ws?.items || []).filter(x => Number.isFinite(x.qty) && x.qty >= 1), n = items.filter(x => x.as !== 'skip' && x.name.trim()).length;
    store.update(g2 => track(fileToWorkshop(g2, it.id, items, uid, new Date().toISOString()), me.id, null, (n === 1 ? tx('added {n} item from a receipt to the workshop', { n }) : tx('added {n} items from a receipt to the workshop', { n }))));
    setWs(null); nav.say(tl('Added {n} item{x} to the workshop', { n, x: n === 1 ? '' : 's' }));
  };
  const addr = g.mailIn?.enabled ? g.mailIn.address || (g.mailIn.useSmtp ? g.smtp?.user : g.mailIn.user) || '' : '';
  const file = (it: InboxItem, read: boolean) => {
    const v = to[it.id]; if (!v) return;
    const dest = v.startsWith('paper:') ? { vid: v.split(':')[1], paper: v.split(':')[2] as PaperKind } : v.startsWith('new:') ? { vid: v.slice(4), pid: uid() } : { task: v }, out = fileInbox(g, it.id, dest, me.id, calc.TODAY);
    if (out === g) return;
    store.update(g2 => fileInbox(g2, it.id, dest, me.id, calc.TODAY));
    if ('paper' in dest) return nav.say(tl('Filed as paperwork, and added to the history'));
    const id = 'task' in dest ? dest.task : dest.pid, hit = tasks(out).find(x => x.task.id === id);
    if (read && hit) nav.open({ kind: 'card', vid: hit.vid, form: cardForm(hit.task, hit.col, hit.i), receipt: it.files.find(readable) });
  };
  return (
    <Panel title={tl('Paperwork inbox')} sub={addr ? tl('Emailed to {addr} without a task number. Put #12 in the subject to file straight to task 12, or #rego, #insurance or #roadworthy to file it as a car\'s paperwork.', { addr }) : tl('Emailed paperwork that didn’t name a task.')} onClose={close}>
      <div style={{ overflow: 'auto', padding: '0 22px 18px', display: 'flex', flexDirection: 'column' }}>
        {items.map(it => (
          <div key={it.id} style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '14px 0', borderBottom: '1px solid var(--line)' }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 12 }}>
              <div title={it.subject} style={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{it.subject || tl('(no subject)')}</div>
              <span style={{ flex: 'none', fontSize: 12, color: 'var(--mut)' }}>{person(g, it.by)?.name || tl('Someone')} · {fdate(it.at.slice(0, 10))}</span>
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {it.files.map(f => <button type="button" className="plain" key={f.id} onClick={() => nav.preview(f)} title={tl('Preview {name}', { name: f.name })} style={{ display: 'flex', alignItems: 'center', gap: 6, maxWidth: '100%', height: 30, padding: '0 12px', borderRadius: 999, background: 'var(--card2)', color: 'var(--fg)', fontSize: 12, textDecoration: 'none' }}><Icon n="file" s={13} style={{ flex: 'none' }} /><span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{f.name}</span></button>)}
            </div>
            {me.role !== 'viewer' && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <Lookup label={tl('File “{subject}” to', { subject: it.subject })} placeholder={tl('File to… search tasks')} empty={tl('No matching tasks')} style={{ flex: '1 1 220px' }} value={to[it.id] || ''} onChange={v => setTo({ ...to, [it.id]: v })}
                items={live.flatMap(v => [...(['rego', 'rwc', 'insurance'] as ('rego' | 'rwc' | 'insurance')[]).sort((a, b) => Number(b === it.kind) - Number(a === it.kind)).map(k => ({ value: `paper:${v.id}:${k}`, label: tl('{x} for {x2}', { x: PAPER_NAME[k], x2: v.nickname || v.model }), detail: tl('Saves it as the car’s paperwork and adds it to the history') })), { value: 'new:' + v.id, label: tl('New task on {x}', { x: (v.nickname || v.model) }), detail: v.nickname || v.model }, ...all.filter(x => x.vid === v.id).map(x => ({ value: x.task.id, label: x.task.title, detail: [tnum(x.task), v.nickname || v.model, COLNAME[x.col]].filter(Boolean).join(' · ') }))])} />
              <button type="button" className="btn" disabled={!to[it.id]} onClick={() => file(it, false)}>{tl('File')}</button>
              {it.files.some(readable) && <button type="button" className="btn-p" disabled={!to[it.id]} onClick={() => file(it, true)} title={tl('File it, open the task and read the receipt for parts')}>{tl('File + read receipt')}</button>}
              {it.files.some(readable) && <button type="button" className="btn" disabled={ws?.id === it.id} onClick={() => readWs(it)} title={tl('Read the receipt and add its items to the workshop as tools, consumables or spares')}><Icon n="box" s={14} />{tl('To workshop')}</button>}
              <button type="button" className="plain ghost-del" onClick={() => nav.ask({ title: tl('Dismiss this email?'), body: tl('It leaves the inbox without being filed to a task.'), label: tl('Dismiss'), fn: () => store.update(g2 => ({ ...g2, inbox: (g2.inbox || []).filter(x => x.id !== it.id) })) })} style={{ fontSize: 12, color: 'var(--mut)', marginLeft: 'auto' }}>{tl('Dismiss')}</button>
            </div>}
            {ws?.id === it.id && <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: 12, borderRadius: 12, background: 'var(--card2)' }}>
              {ws.busy && <span style={{ fontSize: 13, color: 'var(--mut)' }}>{tl('Reading the receipt…')}</span>}
              {ws.err && <span role="alert" style={{ fontSize: 13, color: 'var(--down)' }}>{ws.err}</span>}
              {ws.items && g.ai?.enabled && <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <button type="button" className="btn" onClick={tidyWs} disabled={ws.tidying} title={tl('Turn shop codes and abbreviations into a name, type and specs')}><Icon n="sparkle" s={15} />{ws.tidying ? tl('Tidying…') : tl('Tidy with AI')}</button>
                <span className="mut" style={{ fontSize: 12, flex: 1, minWidth: 180 }}>{tl('For invoice lines like “554174 SPANNER SET 5PC FLARE MET”. Check what it writes.')}</span>
              </div>}
              {ws.items?.map((x, i) => (
                <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <input className="field" aria-label={tl('Item')} value={x.name} onChange={e => setWs({ ...ws, items: ws.items!.map((y, j) => (j === i ? { ...y, name: e.target.value } : y)) })} style={{ flex: '1 1 200px', opacity: x.as === 'skip' ? 0.5 : 1 }} />
                  <input className="field mono" aria-label={tl('Quantity')} type="number" min={1} value={x.qty} onChange={e => setWs({ ...ws, items: ws.items!.map((y, j) => (j === i ? { ...y, qty: +e.target.value } : y)) })} style={{ width: 70, flex: 'none' }} />
                  <select className="field" aria-label={tl('Add {name} as', { name: x.name })} value={x.as} onChange={e => setWs({ ...ws, items: ws.items!.map((y, j) => (j === i ? { ...y, as: e.target.value as ReceiptAs } : y)) })} style={{ width: 140, flex: 'none' }}>
                    <option value="tool">{tl('Tool')}</option><option value="consumable">{tl('Consumable')}</option><option value="spare">{tl('Spare part')}</option><option value="skip">{tl('Leave out')}</option>
                  </select>
                  <button type="button" className="plain icon-btn" aria-label={tl('Remove {x}', { x: x.name || 'this item' })} title={tl('Remove this line')} onClick={() => setWs({ ...ws, items: ws.items!.filter((_, j) => j !== i) })} style={{ color: 'var(--mut)', flex: 'none' }}><Icon n="x" s={16} /></button>
                  {(x.type || x.code || !!x.specs?.length) && <div className="mono" style={{ flexBasis: '100%', display: 'flex', gap: 6, flexWrap: 'wrap', fontSize: 11, color: 'var(--mut)', marginTop: -2 }}>
                    {[x.type && ['Type', x.type], x.code && ['Code', x.code], ...(x.specs || []).map(y => [y.k, y.v])].filter(Boolean).map((y, k) => <span key={k} style={{ padding: '3px 9px', borderRadius: 999, background: 'var(--card)' }}>{(y as string[])[0]} <span style={{ color: 'var(--fg)' }}>{(y as string[])[1]}</span></span>)}
                  </div>}
                </div>
              ))}
              {!ws.busy && <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                <button type="button" className="btn" onClick={() => setWs(null)}>{tl('Cancel')}</button>
                {ws.items && <button type="button" className="btn-p" disabled={!ws.items.some(x => x.as !== 'skip' && x.name.trim())} onClick={() => fileWs(it)}>{tl('Add to workshop')}</button>}
              </div>}
            </div>}
          </div>
        ))}
        {!items.length && <div style={{ padding: '28px 0', textAlign: 'center', color: 'var(--mut)', fontSize: 14, lineHeight: 1.5 }}>{tl('Nothing waiting.{x}', { x: addr ? tl(' Forward receipts and paperwork to {addr}.', { addr }) : '' })}</div>}
      </div>
    </Panel>
  );
}

function ShopDialog({ d, set, calc, store, me, close }: P<Extract<Dlg, { kind: 'shop' }>>) {
  const g = calc.g, live = g.vehicles.filter(v => !v.sold), sc = d.cardId;
  const [copied, setCopied] = useState(false), [tab, setTab] = useState<'buy' | 'wish'>('buy'), [wish, setWish] = useState('');
  const wants = (g.tools || []).filter(t => t.want);
  // Got it: the tool moves off the wishlist into the Workshop's Tools tab.
  const gotIt = (t: Tool) => store.update(g2 => track({ ...g2, tools: g2.tools.map(x => (x.id === t.id ? { ...x, want: undefined, at: new Date().toISOString() } : x)) }, me.id, null, tx('got the {x}', { x: t.name || t.type })));
  const addWish = (e: FormEvent) => { e.preventDefault(); const n = wish.trim(); if (!n) return; store.update(g2 => track({ ...g2, tools: [...g2.tools, wantTool(n, '', new Date().toISOString(), uid())] }, me.id, null, tx('added the {n} to the tool wishlist', { n }))); setWish(''); };
  const tabBtn = (k: 'buy' | 'wish', label: string, n: number) => <button key={k} type="button" role="tab" aria-selected={tab === k} className="plain" onClick={() => setTab(k)} style={{ height: 40, padding: '0 10px', fontSize: 14, display: 'flex', alignItems: 'center', gap: 6, fontWeight: tab === k ? 600 : 400, color: tab === k ? 'var(--fg)' : 'var(--mut)', boxShadow: tab === k ? 'inset 0 -2px 0 var(--fg)' : undefined }}>{label}{n > 0 && <span className="mono" style={{ fontSize: 11, padding: '1px 7px', borderRadius: 999, background: 'var(--card2)', color: 'var(--mut)' }}>{n}</span>}</button>;
  const cardT: Record<string, string> = {};
  Object.values(g.boards).forEach(b => Object.values(b).forEach(l => l.forEach(c => { cardT[c.id] = c.title; })));
  const need = g.parts.filter(p => p.status === 'Needed' && !isCost(p) && live.some(v => v.id === p.vid) && (!sc || p.cardId === sc));
  const sum = (l: Part[]) => l.reduce((a, p) => a + +(p.cost || 0) * (p.qty || 1), 0);
  const vName = (id: string) => { const v = live.find(x => x.id === id); return v ? v.nickname || v.model : ''; };
  const NS = tl('No supplier yet'), by: Record<string, Part[]> = {};
  need.forEach(p => { const k = (p.vendor || '').trim() || NS; (by[k] = by[k] || []).push(p); });
  const keys = Object.keys(by).sort((x, y) => Number(x === NS) - Number(y === NS) || sum(by[y]) - sum(by[x]));
  // Marking ordered goes through setPartStatus, so a Backlog task moves to On hold.
  const mark = (ids: string[]) => store.update(g2 => track(ids.reduce((acc, id) => setPartStatus(acc, id, 'Ordered', me.id).g, g2), me.id, null, (ids.length === 1 ? tx('marked {length} part as ordered', { length: ids.length }) : tx('marked {length} parts as ordered', { length: ids.length }))));
  const low = sc ? [] : lowStock(g);
  const lowTxt = low.length ? [tl('Workshop stock'), ...low.map(c => `- [ ] ${c.name} · ${c.qty}${c.unit ? ' ' + c.unit : ''} left`)].join('\n') : '';
  const txt = [...keys.map(k => [k, ...by[k].map(p => '- [ ] ' + p.name + (p.partNo ? ' · ' + p.partNo : '') + (fmtQty(p) ? ' ' + fmtQty(p) : '') + ' · ' + vName(p.vid) + (+p.cost ? ' · ' + calc.money(+p.cost * (p.qty || 1), true) : '') + (p.url ? ' · ' + p.url : ''))].join('\n')), lowTxt].filter(Boolean).join('\n\n');
  return (
    <Panel title={tl('Shopping list')} sub={need.length ? tl('{length} part{x} · {length2} shop{x2}', { length: need.length, x: need.length === 1 ? '' : 's', length2: keys.length, x2: keys.length === 1 ? '' : 's' }) : low.length ? tl('{length} workshop item{x} running low', { length: low.length, x: low.length === 1 ? '' : 's' }) : tl('Parts marked Needed, and workshop stock running low, show up here')} onClose={close}
      foot={tab === 'wish' ? <form onSubmit={addWish} style={{ display: 'flex', gap: 8, padding: '14px 22px', borderTop: '1px solid var(--line)' }}>
        <input className="field" aria-label={tl('Tool you want')} placeholder={tl('A tool you want, e.g. Ball joint separator')} value={wish} onChange={e => setWish(e.target.value)} />
        <button type="submit" className="btn-p" disabled={!wish.trim()}>{tl('Add')}</button>
      </form> : <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px 22px', borderTop: '1px solid var(--line)' }}>
        <span style={{ fontSize: 13, color: 'var(--mut)' }}>{tl('Total')} <b className="mono" style={{ color: 'var(--fg)', fontWeight: 600 }}>{calc.money(sum(need), true)}</b></span>
        <button className="btn-p" style={{ marginLeft: 'auto' }} onClick={() => navigator.clipboard?.writeText(txt).then(() => setCopied(true), () => {})}>{copied ? tl('Copied') : tl('Copy as checklist')}</button>
      </div>}>
      {!sc && <div role="tablist" aria-label={tl('Shopping list')} style={{ display: 'flex', gap: 8, padding: '0 22px', borderBottom: '1px solid var(--line)' }}>{tabBtn('buy', tl('To buy'), need.length + low.length)}{tabBtn('wish', tl('Tool wishlist'), wants.length)}</div>}
      {tab === 'wish' ? <div style={{ overflow: 'auto', padding: '6px 22px 18px', display: 'flex', flexDirection: 'column' }}>
        {wants.map(t => (
          <div key={t.id} className="row" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '11px 0', borderBottom: '1px solid var(--line)' }}>
            <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 14, overflowWrap: 'anywhere' }}>{t.name || t.type}</div>{t.notes && <div style={{ fontSize: 12, color: 'var(--mut)', overflowWrap: 'anywhere' }}>{t.notes}</div>}</div>
            <button type="button" className="plain ghost-del" onClick={() => store.update(g2 => ({ ...g2, tools: g2.tools.filter(x => x.id !== t.id) }))} style={{ fontSize: 12, color: 'var(--mut)', flex: 'none' }}>{tl('Remove')}</button>
            <button type="button" className="btn" onClick={() => gotIt(t)} title={tl('Move it to your Tools in the Workshop')} style={{ flex: 'none', height: 30, padding: '0 12px', fontSize: 12 }}>{tl('Got it')}</button>
          </div>
        ))}
        {!wants.length && <div style={{ padding: '40px 0', textAlign: 'center', color: 'var(--mut)', fontSize: 14, lineHeight: 1.5 }}>{tl('No tools on the wishlist. Add one below, or from a job: ask AI for the parts and tools, and tick the tools you don’t have.')}</div>}
      </div> : <div style={{ overflow: 'auto', padding: '6px 22px 18px', display: 'flex', flexDirection: 'column', gap: 18 }}>
        {sc && <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', marginTop: 10, borderRadius: 12, background: 'var(--card2)', fontSize: 13 }}><span style={{ flex: 1 }}>{tl('Parts for “{x}”', { x: cardT[sc] || 'this task' })}</span><button type="button" className="link" onClick={() => set({ kind: 'shop' })}>{tl('Show everything to buy')}</button></div>}
        {keys.map(k => (
          <div key={k} style={{ display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '12px 0 6px' }}>
              <div style={{ minWidth: 0, display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}><span className="card-t">{k}</span><span className="mono" style={{ fontSize: 12, color: 'var(--mut)' }}>{calc.money(sum(by[k]), true)}</span></div>
              {k === NS && <span style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('Set a supplier on each part to group it')}</span>}
              {by[k].length > 1 && <button type="button" className="plain" onClick={() => mark(by[k].map(p => p.id))} style={{ flex: 'none', fontSize: 13, color: 'var(--acc)', marginLeft: 'auto' }}>{tl('Mark all ordered')}</button>}
            </div>
            {by[k].map(p => (
              <div key={p.id} className="row" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '9px 0' }}>
                <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 14, overflowWrap: 'anywhere' }}>{p.name || tl('Untitled part')}</div><div style={{ fontSize: 12, color: 'var(--mut)', overflowWrap: 'anywhere' }}>{[p.partNo, fmtQty(p), vName(p.vid), p.cardId && cardT[p.cardId] ? 'for “' + cardT[p.cardId] + '”' : ''].filter(Boolean).join(' · ')}</div></div>
                {/^https?:\/\//i.test(p.url) && <a href={p.url} target="_blank" rel="noopener noreferrer" style={{ fontSize: 12, color: 'var(--acc)', textDecoration: 'none', flex: 'none' }}>{tl('Buy')}</a>}
                <PartPrice p={p} money={calc.money} style={{ fontSize: 13, minWidth: 70, textAlign: 'right' }} />
                <button className="btn" onClick={() => mark([p.id])} title={tl('Mark as ordered')} style={{ flex: 'none', height: 30, padding: '0 12px', fontSize: 12 }}>{tl('Ordered')}</button>
              </div>
            ))}
          </div>
        ))}
        {low.length > 0 && <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ padding: '12px 0 6px', display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}><span className="card-t">{tl('Workshop stock')}</span><span style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('Running low. Top up the count on the Workshop tab once bought.')}</span></div>
          {low.map(c => <div key={c.id} className="row" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '9px 0' }}><div style={{ flex: 1, minWidth: 0, fontSize: 14 }}>{c.name}</div><span className="mono" style={{ fontSize: 13, color: 'var(--warn)' }}>{tl('{qty}{x} left', { qty: c.qty, x: c.unit ? ' ' + c.unit : '' })}</span></div>)}
        </div>}
        {!need.length && !low.length && <div style={{ padding: '40px 0', textAlign: 'center', color: 'var(--mut)', fontSize: 14 }}>{tl('Nothing to buy. Every part is ordered, in stock or fitted.')}</div>}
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
  // Someone else deleted the job, part or reminder this dialog has open.
  const g = calc.g, id = 'form' in dlg && 'id' in dlg.form ? dlg.form.id : undefined;
  const lost = !id ? null : dlg.kind === 'card' ? !tasks(g).some(t => t.task.id === id) && tl('job') : dlg.kind === 'part' ? !g.parts.some(p => p.id === id) && tl('part') : dlg.kind === 'reminder' ? !g.reminders.some(r => r.id === id) && tl('reminder') : null;
  const body = view();
  if (!lost) return body;
  const d = deletedBy(g, id!), who = d?.by ? g.users.find(u => u.id === d.by)?.name : '';
  const mine = dlg.kind === 'card' ? [dlg.form.title, dlg.form.note] : dlg.kind === 'part' ? [dlg.form.name, dlg.form.partNo, dlg.form.url] : dlg.kind === 'reminder' ? [dlg.form.title, dlg.form.notes] : [];
  const banner = <div role="alert" style={{ display: 'flex', gap: 12, alignItems: 'flex-start', padding: '12px 14px', borderRadius: 12, background: 'color-mix(in srgb, var(--down) 12%, transparent)', border: '1px solid color-mix(in srgb, var(--down) 35%, transparent)' }}>
    <span style={{ color: 'var(--down)', flex: 'none', marginTop: 1 }}><Icon n="trash" s={18} /></span>
    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 4 }}>
      <span style={{ fontWeight: 600 }}>{who ? tl('{name} deleted this {what}', { name: who, what: lost }) : tl('This {what} was deleted', { what: lost })}</span>
      <span style={{ fontSize: 13, color: 'var(--mut)', lineHeight: 1.45 }}>{d ? new Date(d.at).toLocaleString(locale(), { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + '. ' : ''}{tl('Your unsaved changes can’t be saved to it. Copy them first if you need them.')}</span>
      <div style={{ display: 'flex', gap: 8, marginTop: 6, flexWrap: 'wrap' }}>
        <button type="button" className="btn" onClick={() => { void navigator.clipboard?.writeText(mine.filter(Boolean).join('\n\n')); nav.say(tl('Copied')); }}>{tl('Copy my changes')}</button>
        <button type="button" className="btn-p" onClick={() => setDlg(null)}>{tl('Close')}</button>
      </div>
    </div>
  </div>;
  return <Gone.Provider value={banner}>{body}</Gone.Provider>;
  function view() {
  switch (dlg.kind) {
    case 'record': if (dlg.form.fuelMode) return <FuelDialog key="fuel" d={dlg} set={setDlg} {...common} />;
      return <RecordDialog key={kindKey} d={dlg} set={setDlg} {...common} />;
    case 'entry': return <EntryDialog d={dlg} set={setDlg} {...common} />;
    case 'newtask': return <NewTask key={kindKey} vid={dlg.vid} pick={dlg.pick} rem={dlg.rem} title={dlg.title} calc={calc} store={store} me={me} nav={nav} narrow={narrow} close={close} />;
    case 'ask': return <AskAI calc={calc} store={store} vid={dlg.vid} me={me.id} onPick={dlg.pick ? vid => setDlg({ ...dlg, vid }) : undefined} onClose={close}
      onOpen={id => { const x = tasks(g).find(y => y.task.id === id); if (x) nav.open({ kind: 'card', vid: x.vid, form: cardForm(x.task, x.col, x.i) }); }} />;
    case 'card': return <CardDialog key={kindKey} d={dlg} set={setDlg} {...common} />;
    case 'reminder': return <ReminderDialog key={kindKey} d={dlg} set={setDlg} {...common} />;
    case 'odo': return <OdoDialog d={dlg} set={setDlg} {...common} />;
    case 'vehicle': return <VehicleDialog d={dlg} set={setDlg} {...common} />;
    case 'services': return <ServicesDialog d={dlg} set={setDlg} {...common} />;
    case 'part': return <PartDialog d={dlg} set={setDlg} {...common} />;
    case 'sell': return <SellDialog d={dlg} set={setDlg} {...common} />;
    case 'shop': return <ShopDialog d={dlg} set={setDlg} {...common} />;
    case 'inbox': return <InboxDialog d={dlg} set={setDlg} {...common} />;
  }
  }
}
