// To-do on desktop: the three lanes as a board (7a) or as tables (7b). Phone uses Board.tsx's own layout.
import { type DragEvent, Fragment, type ReactNode, useState } from 'react';
import { person, addDays, areaOf, type Calc, type Col, COLNAME, COLS, DRIVE, sdate, type Lane, laneOf, type Part, PRIO, type Task, TCOL, tint, type Vehicle, OPEN, tnum, inHand } from '../lib/model.ts';
import { blockers, cardForm, newCardForm } from '../lib/actions.ts';
import type { Nav } from '../App.tsx';
import { Icon } from '../ui/icons.tsx';
import { tl, locale } from '../lib/i18n.ts';

export const LANES: [Lane, string, string, string][] = [
  ['maintenance', tl('Maintenance'), tl('Schedules and inspection fails'), '#5b84ff'],
  ['repairs', tl('Repairs'), tl('Things that are broken or worn'), '#f2685f'],
  ['mods', tl('Mods & cosmetic'), tl('Upgrades, trim and looks'), '#3fcf8e'],
];
export const laneName = (v: Vehicle, l: Lane) => v.lanes?.[l]?.name?.trim() || LANES.find(x => x[0] === l)![1];

export type Status = 'overdue' | 'due' | 'progress' | 'next' | 'parts' | 'backlog' | 'done';
export const STATUS: Record<Status, [string, string]> = { overdue: ['Overdue', '#f2685f'], due: ['Due', '#f2685f'], progress: [tl('In progress'), '#5b84ff'], next: [tl('Do next'), '#b48cff'], parts: [tl('On hold'), '#e8b04b'], backlog: ['Backlog', '#8d9099'], done: ['Done', '#3fcf8e'] };
const ORDER: Status[] = ['overdue', 'due', 'progress', 'next', 'parts', 'backlog', 'done'];

/** What the lane views need from the board. */
export type LaneCtx = {
  calc: Calc; car: Vehicle; nav: Nav; T: string;
  board: Record<Col, Task[]>; vis: (k: Col) => Task[]; pBy: Record<string, Part[]>; cols: Col[]; lanes: Lane[]; tab: Lane | 'all';
  move: (id: string, col: Col, idx: number) => void; setLane: (id: string, lane: Lane) => void;
};

/** Due and Overdue are derived: a schedule card (or a fix from a failed inspection) that hasn't been started. */
export function statusOf(x: LaneCtx, c: Task, col: Col): Status {
  if (col !== 'backlog') return col;
  if (c.snoozedUntil && c.snoozedUntil > x.T) return 'backlog';
  const r = c.scheduleId ? x.calc.g.reminders.find(y => y.id === c.scheduleId && !y.done) : undefined;
  if (r) { const rank = x.calc.remInfo(r, x.calc.stats(x.car).odo).rank; return rank === 0 ? 'overdue' : rank === 1 ? 'due' : 'backlog'; }
  return c.sourceInspectionId ? 'due' : 'backlog';
}
/** When it's due: the schedule's date or distance, else the task's target date. */
function whenOf(x: LaneCtx, c: Task, col: Col): [string, boolean] | null {
  if (col === 'done') return null;
  const r = c.scheduleId ? x.calc.g.reminders.find(y => y.id === c.scheduleId && !y.done) : undefined;
  if (r) { const i = x.calc.remInfo(r, x.calc.stats(x.car).odo); return i.rank === 0 ? [tl('Overdue {replace}', { replace: i.short.replace(' overdue', '').replace(' over', '') }), true] : [r.dueDate ? sdate(r.dueDate) : i.short, false]; }
  return c.due ? [sdate(c.due), c.due < x.T] : null;
}
const srcName = (x: LaneCtx, c: Task) => (c.sourceInspectionId ? x.calc.g.records.find(r => r.id === c.sourceInspectionId)?.title || 'Inspection' : '');

const Avatar = ({ x, id, s }: { x: LaneCtx; id?: string; s: number }) => {
  const u = person(x.calc.g, id);
  return u ? <span title={tl('Assigned to {name}', { name: u.name })} style={{ width: s, height: s, flex: 'none', borderRadius: '50%', background: u.color, color: '#0b0b0b', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, fontWeight: 700 }}>{u.name[0].toUpperCase()}</span> : null;
};
const Bar = ({ c }: { c: Task }) => c.checklist?.length ? <span style={{ display: 'flex', alignItems: 'center', gap: 6 }} title={tl('Checklist')}>
  <span style={{ display: 'flex', gap: 3 }}>{c.checklist.map(i => <span key={i.id} style={{ width: 12, height: 4, borderRadius: 2, background: i.result === 'pass' ? '#3fcf8e' : i.result === 'fail' ? '#f2685f' : 'var(--line2)' }} />)}</span>
  <span className="mono mut" style={{ fontSize: 11 }}>{c.checklist.filter(i => i.result).length}/{c.checklist.length}</span></span> : null;
const PartsTag = ({ ps }: { ps: Part[] }) => {
  if (!ps.length) return null;
  const rd = inHand(ps).length;
  return rd === ps.length ? <span className="mono" style={{ display: 'flex', alignItems: 'center', gap: 3, color: 'var(--up)', fontSize: 11 }}><Icon n="box" s={11} />{tl('Ready')}</span>
    : <span className="mono mut" title={tl('{rd} of {length} parts in hand', { rd, length: ps.length })} style={{ display: 'flex', alignItems: 'center', gap: 3, fontSize: 11 }}><Icon n="box" s={11} />{rd}/{ps.length}</span>;
};
const Num = ({ c }: { c: Task }) => (c.num ? <span className="mono" style={{ fontSize: 11, color: 'var(--mut)', flex: 'none' }}>#{c.num}</span> : null);
/** While a task it's blocked by is still open: "Blocked · #12", or "#12 +1". */
const Blocked = ({ calc, c, col, short }: { calc: Calc; c: Task; col: Col; short?: boolean }) => {
  if (col === 'done') return null;
  const bs = c.links?.some(l => l.kind === 'blockedBy') ? blockers(calc.g, c.id) : [];
  return bs.length ? <span title={tl('Blocked by {join}', { join: bs.map(b => `${tnum(b)} ${b.title}`).join(', ') })} style={{ fontSize: 11, color: 'var(--warn)', display: 'flex', alignItems: 'center', gap: 3, whiteSpace: 'nowrap', flex: 'none' }}><Icon n="lock" s={11} />{short ? '' : tl('Blocked · ')}{tnum(bs[0]) || bs[0].title}{bs.length > 1 ? ` +${bs.length - 1}` : ''}</span> : null;
};
const Town = ({ c }: { c: Task }) => {
  const d = c.drive && c.drive !== 'N/A' ? DRIVE[c.drive] : null;
  return d ? <span title={tl('{label} until fixed', { label: d.label })} style={{ padding: '1px 7px', borderRadius: 999, fontSize: 11, fontWeight: 600, background: tint(d.color, '22'), color: d.color, display: 'inline-flex', alignItems: 'center', gap: 4, whiteSpace: 'nowrap' }}><Icon n="alert" s={11} w={2.2} />{d.label}</span> : null;
};
const openCard = (x: LaneCtx, c: Task, col: Col) => x.nav.open({ kind: 'card', vid: x.car.id, form: cardForm(c, col, x.board[col].indexOf(c)) });
export const blocks = (c: Task) => !!(c.drive && DRIVE[c.drive]?.rank > 0);
/** A lane's cards in one column. Driving-limit blockers pin to the top; with one lane shown (alone), blockers from the other lanes pin there too, whatever the filter. */
const laneTasks = (x: LaneCtx, l: Lane, col: Col, alone = false) => {
  const own = x.vis(col).filter(c => laneOf(c) === l);
  if (col === 'done') return own;
  const away = alone ? x.board[col].filter(c => blocks(c) && laneOf(c) !== l) : [];
  return [...own.filter(blocks), ...away, ...own.filter(c => !blocks(c))];
};

// ---------- Board (7a) ----------
export function LaneBoard(x: LaneCtx) {
  const [drag, setDrag] = useState<{ id: string; lane: Lane } | null>(null);
  const [drop, setDrop] = useState<{ col: Col; lane: Lane; idx: number } | null>(null);
  const [more, setMore] = useState<Record<string, boolean>>({});
  // Each lane is a card with a one-line header; with one lane picked its tab already names it.
  const all = x.tab === 'all';
  const grid = `${x.cols.map(k => (k === 'done' ? 'minmax(0,.8fr)' : 'minmax(0,1fr)')).join(' ')}`;
  const over = (col: Col, lane: Lane, idx: number) => (e: DragEvent) => { if (!drag) return; e.preventDefault(); e.stopPropagation(); if (drop?.col !== col || drop.lane !== lane || drop.idx !== idx) setDrop({ col, lane, idx }); };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    if (drag && drop) {
      const cell = laneTasks(x, drop.lane, drop.col), at = cell[drop.idx], last = cell[cell.length - 1];
      const idx = at ? x.board[drop.col].indexOf(at) : last ? x.board[drop.col].indexOf(last) + 1 : 0;
      if (drop.lane !== drag.lane) x.setLane(drag.id, drop.lane);
      x.move(drag.id, drop.col, idx);
    }
    setDrag(null); setDrop(null);
  };
  const line = <div style={{ height: 3, margin: '-4.5px 2px', borderRadius: 2, background: 'var(--acc)' }} />;
  const shownLanes = x.tab === 'all' ? x.lanes : [x.tab];
  const money = (l: Task[]) => x.calc.money(l.reduce((a, c) => a + (+c.est || 0), 0), true);

  return <div onDragEnd={() => { setDrag(null); setDrop(null); }} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
    <div style={{ display: 'grid', gridTemplateColumns: grid, gap: 12, padding: '0 13px' }}>
      {x.cols.map(k => { const l = shownLanes.flatMap(ln => laneTasks(x, ln, k, !all)), c = COLS.find(y => y[0] === k)!; return (
        <div key={k} style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <span style={{ width: 8, height: 8, borderRadius: '50%', background: c[2] }} /><span style={{ fontWeight: 600, fontSize: 14 }}>{tl(COLNAME[k])}</span>
          <span className="mono mut" style={{ fontSize: 11, background: 'var(--card2)', padding: '2px 7px', borderRadius: 999 }}>{l.length}</span>
          <span className="mono mut" style={{ fontSize: 11, marginLeft: 'auto' }}>{l.length ? money(l) : ''}</span>
          <button className="plain ghost" onClick={() => x.nav.open({ kind: 'card', vid: x.car.id, form: { ...newCardForm(k), lane: x.tab === 'all' ? undefined : x.tab } })} title={tl('Add a job')} aria-label={tl('Add a job to {x}', { x: COLNAME[k] })} style={{ width: 24, height: 24, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon n="plus" s={15} /></button>
        </div>); })}
    </div>
    {shownLanes.map(ln => {
      const [, , desc, color] = LANES.find(y => y[0] === ln)!;
      // Counts every card that shows as due or overdue, in any column, not only those still in Backlog.
      const due = OPEN.flatMap(k => laneTasks(x, ln, k).filter(c => ['due', 'overdue'].includes(statusOf(x, c, k)) || !!whenOf(x, c, k)?.[1])).length;
      const openL = OPEN.flatMap(k => laneTasks(x, ln, k));
      const cap = x.tab === 'all' && ln !== 'maintenance' ? 6 : Infinity;
      return (
        <section key={ln} aria-label={laneName(x.car, ln)} style={{ display: 'flex', flexDirection: 'column', gap: 10, background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 20, padding: 12 }}>
          {all && <div style={{ padding: '2px 4px', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', minWidth: 0 }}>
            <span style={{ width: 7, height: 7, borderRadius: '50%', background: color, flex: 'none' }} />
            <span style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 18, lineHeight: 1.1 }}>{laneName(x.car, ln)}</span>
            <span style={{ fontSize: 12, color: 'var(--mut)' }}>{desc}</span>
            <span style={{ marginLeft: 'auto', display: 'flex', gap: 8, alignItems: 'center' }}>
              {due > 0 && <span style={{ fontSize: 11, padding: '2px 7px', borderRadius: 6, background: 'rgba(242,104,95,.16)', color: 'var(--down)' }}>{tl('{due} due', { due })}</span>}
              <span className="mono mut" style={{ fontSize: 11 }}>{tl('{length} open · {money}', { length: openL.length, money: money(openL) })}</span>
            </span>
          </div>}
          <div style={{ display: 'grid', gridTemplateColumns: grid, gap: 12 }}>
          {x.cols.map(k => {
            const cell = laneTasks(x, ln, k, !all), key = ln + ':' + k, shown = more[key] ? cell : cell.slice(0, cap);
            const at = (i: number) => !!(drag && drop && drop.col === k && drop.lane === ln && drop.idx === i);
            return (
              <div key={k} onDragOver={over(k, ln, cell.length)} onDrop={onDrop} style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0, minHeight: 52, borderRadius: 12, outline: drag && drop?.col === k && drop.lane === ln ? '1px solid var(--mut)' : undefined }}>
                {shown.map((c, i) => <Fragment key={c.id}>
                  {at(i) && line}
                  <Compact x={x} c={c} col={k} away={laneOf(c) !== ln ? laneName(x.car, laneOf(c)) : ''} dragging={drag?.id === c.id} onDragStart={() => setDrag({ id: c.id, lane: laneOf(c) })} onOver={e => { const r = e.currentTarget.getBoundingClientRect(); over(k, ln, e.clientY < r.top + r.height / 2 ? i : i + 1)(e); }} />
                </Fragment>)}
                {at(cell.length) && line}
                {cell.length > shown.length && <button className="plain dashed" onClick={() => setMore({ ...more, [key]: true })} style={{ boxSizing: 'border-box', height: 32, borderRadius: 10, fontSize: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}>{tl('{x} more', { x: cell.length - shown.length })}<Icon n="chevron" s={12} /></button>}
                {more[key] && cell.length > cap && <button className="plain dashed" onClick={() => setMore({ ...more, [key]: false })} style={{ boxSizing: 'border-box', height: 32, borderRadius: 10, fontSize: 12 }}>{tl('Show fewer')}</button>}
                {!cell.length && !at(0) && k !== 'done' && <div style={{ fontSize: 12, color: 'var(--mut)', border: '1px dashed var(--line2)', borderRadius: 10, padding: '12px' }}>{tl('Drop cards here')}</div>}
              </div>
            );
          })}
          </div>
        </section>
      );
    })}
  </div>;
}

/** away: the lane a pinned blocker belongs to, when it's shown under another lane. */
function Compact({ x, c, col, away, dragging, onDragStart, onOver }: { x: LaneCtx; c: Task; col: Col; away: string; dragging: boolean; onDragStart: () => void; onOver: (e: DragEvent<HTMLDivElement>) => void }) {
  const st = statusOf(x, c, col), w = whenOf(x, c, col), src = srcName(x, c), ps = x.pBy[c.id] || [], done = col === 'done';
  const pin = !done && blocks(c) ? DRIVE[c.drive!] : null;
  const meta: ReactNode[] = [
    pin ? null : <Town key="t" c={c} />,
    c.scheduleId && !done ? <Icon key="s" n="repeat" s={11} style={{ color: 'var(--mut)' }} /> : null,
    w ? <span key="w" style={{ fontSize: 11, whiteSpace: 'nowrap', color: w[1] || st === 'overdue' ? 'var(--down)' : 'var(--mut)' }}>{w[0]}</span> : null,
    src ? <span key="src" style={{ fontSize: 11, color: 'var(--mut)', display: 'flex', alignItems: 'center', gap: 3, minWidth: 0 }}><Icon n="clipboard" s={11} /><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{src}</span></span> : null,
    <Bar key="b" c={c} />,
  ].filter(Boolean);
  const right = [!done && <PartsTag key="p" ps={ps} />, !!c.est && <span key="e" className="mono" style={{ fontSize: 11, fontWeight: 600 }}>{x.calc.money(c.est, true)}</span>, done && c.logged && <span key="h" style={{ fontSize: 11, color: 'var(--up)' }}>{tl('In history')}</span>].filter(Boolean);
  return (
    <div className="task" draggable role="button" tabIndex={0} aria-label={c.title} onClick={() => openCard(x, c, col)} onKeyDown={e => e.key === 'Enter' && openCard(x, c, col)}
      onDragStart={e => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', c.id); setTimeout(onDragStart, 0); }} onDragOver={onOver}
      style={{ borderRadius: 10, padding: '8px 10px', gap: 4, opacity: dragging ? 0.35 : 1, borderColor: pin ? pin.color : st === 'due' || st === 'overdue' ? 'rgba(242,104,95,.45)' : undefined, borderStyle: away ? 'dashed' : undefined, overflow: 'hidden' }}>
      {pin && <div style={{ margin: '-8px -10px 4px', padding: '4px 10px', background: pin.color, color: '#140f05', fontSize: 11, fontWeight: 800, letterSpacing: '.03em', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: 5 }}><Icon n="alert" s={11} w={2.4} />{tl('{label} · pinned', { label: pin.label })}</div>}
      <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
        <span title={tl('{priority} priority', { priority: tl(c.priority) })} style={{ width: 8, height: 8, borderRadius: 2, flex: 'none', background: c.scheduleId ? TCOL[c.type] || PRIO[c.priority] : PRIO[c.priority] }} />
        <Num c={c} />
        <span style={{ flex: 1, minWidth: 0, fontSize: 13, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textDecoration: done ? 'line-through' : undefined, color: done ? 'var(--mut)' : undefined }}>{c.title}</span>
        <Blocked calc={x.calc} c={c} col={col} short />
        <Avatar x={x} id={c.assignee} s={18} />
      </div>
      {(meta.length > 0 || right.length > 0) && <div style={{ display: 'flex', alignItems: 'center', gap: 8, paddingLeft: 15, minWidth: 0 }}>{meta}<span style={{ flex: 1 }} />{right}</div>}
      {away && <span style={{ paddingLeft: 15, fontSize: 11, color: 'var(--mut)' }}>{tl('Shown although {away} is filtered out', { away })}</span>}
    </div>
  );
}

// ---------- List (7b) ----------
type SortK = 'status' | 'job' | 'type' | 'parts' | 'when' | 'cost';
const COLS_L: [SortK | '', string, string][] = [['', '', '22px'], ['job', tl('Job'), 'minmax(0,1fr)'], ['status', tl('Status'), '150px'], ['type', tl('Area'), '140px'], ['parts', tl('Parts'), '88px'], ['when', tl('When'), '96px'], ['cost', tl('Cost'), '84px'], ['', '', '28px']];
const GRID_L = COLS_L.map(c => c[2]).join(' ');

export function LaneList(x: LaneCtx) {
  const [sort, setSort] = useState<{ k: SortK; up: boolean }>({ k: 'status', up: true });
  const [more, setMore] = useState<Record<string, boolean>>({});
  const shownLanes = x.tab === 'all' ? x.lanes : [x.tab];
  const pr = (c: Task) => ['High', 'Medium', 'Low'].indexOf(c.priority) >>> 0;
  return <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
    {shownLanes.map(ln => {
      const [, , , color] = LANES.find(y => y[0] === ln)!;
      const rows = x.cols.flatMap(k => laneTasks(x, ln, k).map(c => ({ c, col: k, st: statusOf(x, c, k) })));
      const key = (r: typeof rows[0]): string | number => sort.k === 'status' ? ORDER.indexOf(r.st) * 10 + pr(r.c) : sort.k === 'job' ? r.c.title.toLowerCase() : sort.k === 'type' ? areaOf(r.c.type) : sort.k === 'parts' ? (x.pBy[r.c.id] || []).length : sort.k === 'when' ? whenOf(x, r.c, r.col)?.[0] || '~' : -(+r.c.est || 0);
      rows.sort((a, b) => { const p = key(a), q = key(b); return (p < q ? -1 : p > q ? 1 : 0) * (sort.up ? 1 : -1); });
      const open = rows.filter(r => r.col !== 'done'), due = open.filter(r => r.st === 'due' || r.st === 'overdue').length;
      const cap = x.tab !== 'all' ? Infinity : ln === 'repairs' ? 10 : ln === 'mods' ? 6 : Infinity, shown = more[ln] ? rows : rows.slice(0, cap);
      return (
        <section key={ln} aria-label={laneName(x.car, ln)} style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 16, overflow: 'hidden' }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, padding: '14px 14px 10px' }}>
            <span style={{ width: 7, height: 7, borderRadius: '50%', background: color, transform: 'translateY(-3px)' }} />
            <span style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 20 }}>{laneName(x.car, ln)}</span>
            <span className="mut" style={{ fontSize: 12 }}>{[due ? `${due} due` : '', `${open.length} open`, ln !== 'maintenance' ? x.calc.money(open.reduce((a, r) => a + (+r.c.est || 0), 0), true) : ''].filter(Boolean).join(' · ')}</span>
          </div>
          <div role="row" className="label" style={{ display: 'grid', gridTemplateColumns: GRID_L, gap: 12, alignItems: 'center', height: 34, padding: '0 14px', borderTop: '1px solid var(--line)', borderBottom: '1px solid var(--line)' }}>
            {COLS_L.map(([k, l], i) => k ? <button key={i} className="plain" aria-sort={sort.k === k ? (sort.up ? 'ascending' : 'descending') : undefined} onClick={() => setSort({ k, up: sort.k === k ? !sort.up : true })} style={{ display: 'flex', alignItems: 'center', gap: 4, justifyContent: k === 'cost' ? 'flex-end' : undefined, color: sort.k === k ? 'var(--fg)' : undefined }}>{l}{sort.k === k && <Icon n="chevron" s={11} style={{ transform: sort.up ? undefined : 'rotate(180deg)' }} />}</button> : <span key={i} />)}
          </div>
          {!rows.length && <div style={{ padding: '16px 14px', fontSize: 13, color: 'var(--mut)' }}>{tl('Nothing here.')}</div>}
          {shown.map(({ c, col, st }) => {
            const w = whenOf(x, c, col), src = srcName(x, c), [sl, sc] = STATUS[st], tc = TCOL[areaOf(c.type)] || '#8d9099';
            return (
              <div key={c.id} className="trow" role="button" tabIndex={0} onClick={() => openCard(x, c, col)} onKeyDown={e => e.key === 'Enter' && e.target === e.currentTarget && openCard(x, c, col)}
                style={{ display: 'grid', gridTemplateColumns: GRID_L, gap: 12, alignItems: 'center', minHeight: 40, padding: '0 14px', borderBottom: '1px solid var(--line)', cursor: 'pointer', background: st === 'due' || st === 'overdue' ? 'rgba(242,104,95,.04)' : undefined }}>
                <span style={{ width: 8, height: 8, borderRadius: 2, background: c.scheduleId ? tc : PRIO[c.priority] }} />
                <span style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                  <Num c={c} />
                  <span style={{ fontSize: 13, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textDecoration: col === 'done' ? 'line-through' : undefined, color: col === 'done' ? 'var(--mut)' : undefined }}>{c.title}</span>
                  {c.scheduleId && col !== 'done' && <Icon n="repeat" s={12} style={{ color: 'var(--mut)', flex: 'none' }} />}
                  <Town c={c} /><Blocked calc={x.calc} c={c} col={col} short /><Bar c={c} />
                  {src && <span style={{ fontSize: 11, color: 'var(--mut)', display: 'flex', alignItems: 'center', gap: 3, whiteSpace: 'nowrap' }}><Icon n="clipboard" s={11} />{src}</span>}
                </span>
                <span onClick={e => e.stopPropagation()}>
                  <label className="hov" style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', gap: 5, height: 24, padding: '0 8px', borderRadius: 999, fontSize: 11, background: tint(sc, '22'), color: sc, cursor: 'pointer' }}>
                    <span style={{ width: 5, height: 5, borderRadius: '50%', background: sc }} />{sl}<Icon n="chevron" s={11} style={{ opacity: 0.7 }} />
                    <select aria-label={tl('Move {title}', { title: c.title })} value={col} onChange={e => { const k = e.target.value as Col; x.move(c.id, k, x.board[k].length); }} style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer' }}>
                      {COLS.map(([k]) => <option key={k} value={k}>{tl(COLNAME[k])}</option>)}
                    </select>
                  </label>
                </span>
                <span><span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 999, background: tint(tc, '22'), color: tc }}>{areaOf(c.type)}</span></span>
                <span>{col !== 'done' && <PartsTag ps={x.pBy[c.id] || []} />}</span>
                <span style={{ fontSize: 12, color: w?.[1] ? 'var(--down)' : 'var(--mut)', whiteSpace: 'nowrap' }}>{w?.[0]}</span>
                <span className="mono" style={{ fontSize: 12, fontWeight: 600, textAlign: 'right' }}>{c.est ? x.calc.money(c.est, true) : ''}</span>
                <Avatar x={x} id={c.assignee} s={20} />
              </div>
            );
          })}
          {rows.length > shown.length && <button className="plain to-fg" onClick={() => setMore({ ...more, [ln]: true })} style={{ width: '100%', height: 36, fontSize: 12, color: 'var(--mut)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}>{tl('Show {x} more', { x: rows.length - shown.length })}<Icon n="chevron" s={12} /></button>}
        </section>
      );
    })}
  </div>;
}

// ---------- Phone (8a–8c) ----------
const GROUPS: [string, Status[], string][] = [[tl('Due now'), ['overdue', 'due'], '#f2685f'], [tl('In progress'), ['progress'], '#5b84ff'], [tl('Do next'), ['next'], '#b48cff'], [tl('On hold'), ['parts'], '#e8b04b'], ['Backlog', ['backlog'], '#8d9099'], ['Done', ['done'], '#3fcf8e']];
export type PhoneCtx = LaneCtx & { setTab: (l: Lane) => void; snooze: (id: string) => void; skip: (id: string) => void };

export function PhoneLaneSwitch({ x, counts }: { x: PhoneCtx; counts: Record<Lane, [number, boolean]> }) {
  const tab = x.tab === 'all' ? 'maintenance' : x.tab;
  return (
    <div role="tablist" aria-label={tl('Lanes')} style={{ display: 'flex', gap: 4, padding: 4, background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14 }}>
      {x.lanes.map(l => { const on = tab === l, [, nm, , c] = LANES.find(y => y[0] === l)!, [n, due] = counts[l]; return (
        <button key={l} type="button" role="tab" aria-selected={on} className="plain" onClick={() => x.setTab(l)} style={{ flex: 1, height: 40, borderRadius: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, fontSize: 14, fontWeight: on ? 600 : 400, color: on ? 'var(--fg)' : 'var(--mut)', background: on ? 'var(--card2)' : 'transparent', boxShadow: on ? `inset 0 -2px 0 ${c}` : undefined, minWidth: 0 }}>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{x.car.lanes?.[l]?.name?.trim() || (l === 'maintenance' ? tl('Maint.') : l === 'mods' ? tl('Mods') : nm)}</span>
          <span className="mono" style={{ fontSize: 11, color: due ? 'var(--down)' : 'var(--mut)' }}>{n}</span>
        </button>); })}
    </div>
  );
}

export function PhoneLanes(x: PhoneCtx) {
  const ln = x.tab === 'all' ? 'maintenance' : x.tab;
  const [sheet, setSheet] = useState<{ c: Task; col: Col } | null>(null);
  const [more, setMore] = useState<Record<string, boolean>>({});
  const [swiped, setSwiped] = useState('');
  const rows = x.cols.flatMap(k => laneTasks(x, ln, k, true).map(c => ({ c, col: k, st: statusOf(x, c, k) })));
  const pr = (c: Task) => ['High', 'Medium', 'Low'].indexOf(c.priority) >>> 0, pinned = (r: { c: Task; col: Col }) => (r.col !== 'done' && blocks(r.c) ? 0 : 1);
  return <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
    {GROUPS.map(([label, sts, color]) => {
      const list = rows.filter(r => sts.includes(r.st)).sort((a, b) => pinned(a) - pinned(b) || ORDER.indexOf(a.st) - ORDER.indexOf(b.st) || pr(a.c) - pr(b.c));
      if (!list.length) return null;
      const cap = ln === 'maintenance' || label === 'Due now' ? Infinity : 3, shown = more[label] ? list : list.slice(0, cap);
      const tot = list.reduce((a, r) => a + (+r.c.est || 0), 0);
      return <section key={label} aria-label={label} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div className="label" style={{ display: 'flex', alignItems: 'center', gap: 8 }}><span style={{ width: 6, height: 6, borderRadius: '50%', background: color }} />{label} <span className="mono">{list.length}</span>{ln !== 'maintenance' && tot > 0 && <span className="mono" style={{ marginLeft: 'auto', color: 'var(--fg)', letterSpacing: 0, fontSize: 12 }}>{x.calc.money(tot, true)}</span>}</div>
        <div style={{ background: label === 'Due now' ? 'rgba(242,104,95,.06)' : 'var(--card)', border: `1px solid ${label === 'Due now' ? 'rgba(242,104,95,.25)' : 'var(--line)'}`, borderRadius: 16, overflow: 'hidden' }}>
          {shown.map(({ c, col, st }, i) => <PhoneRow key={c.id} x={x} c={c} col={col} st={st} first={i === 0} away={laneOf(c) !== ln ? laneName(x.car, laneOf(c)) : ''} open={swiped === c.id} setOpen={o => setSwiped(o ? c.id : '')} onStatus={() => setSheet({ c, col })} />)}
          {list.length > shown.length && <button className="plain to-fg" onClick={() => setMore({ ...more, [label]: true })} style={{ width: '100%', height: 44, borderTop: '1px solid var(--line)', fontSize: 13, color: 'var(--mut)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}>{tl('{x} more', { x: list.length - shown.length })}<Icon n="chevron" s={12} /></button>}
        </div>
      </section>;
    })}
    {!rows.length && <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 16, padding: '24px 16px', fontSize: 14, color: 'var(--mut)' }}>{tl('Nothing in {laneName} yet. Tap + to add a job.', { laneName: laneName(x.car, ln) })}</div>}
    {sheet && <StatusSheet x={x} c={sheet.c} col={sheet.col} onClose={() => setSheet(null)} />}
  </div>;
}

function PhoneRow({ x, c, col, st, first, away, open, setOpen, onStatus }: { x: PhoneCtx; c: Task; col: Col; st: Status; first: boolean; away: string; open: boolean; setOpen: (o: boolean) => void; onStatus: () => void }) {
  const pin = col !== 'done' && blocks(c) ? DRIVE[c.drive!] : null;
  const [dx, setDx] = useState(0), [start, setStart] = useState<[number, number] | null>(null);
  const w = whenOf(x, c, col), src = srcName(x, c), [sl, sc] = STATUS[st], sched = !!c.scheduleId && col !== 'done';
  const reveal = col === 'done' ? 0 : sched ? 168 : 84, off = open ? -reveal : 0;
  const sub: ReactNode[] = [
    w ? <span key="w" style={{ color: w[1] || st === 'overdue' ? 'var(--down)' : 'var(--mut)' }}>{w[0]}</span> : null,
    <Town key="t" c={c} />,
    <Blocked key="bl" calc={x.calc} c={c} col={col} />,
    src ? <span key="s" style={{ display: 'flex', alignItems: 'center', gap: 3, minWidth: 0, overflow: 'hidden' }}><Icon n="clipboard" s={11} /><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{src}</span></span> : null,
    <Bar key="b" c={c} />,
    col !== 'done' ? <PartsTag key="p" ps={x.pBy[c.id] || []} /> : null,
    pin ? <span key="pin" style={{ color: pin.color, whiteSpace: 'nowrap' }}>{tl('pinned{x}', { x: away ? ' · ' + away : '' })}</span> : null,
  ].filter(Boolean);
  const act = (bg: string, fg: string, ic: 'check' | 'bell', l: string, fn: () => void) => <button type="button" className="plain" onClick={() => { setOpen(false); fn(); }} style={{ width: 84, height: '100%', background: bg, color: fg, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 4, fontSize: 12, fontWeight: 600 }}><Icon n={ic} s={18} />{l}</button>;
  return (
    <div style={{ position: 'relative', overflow: 'hidden', borderTop: first ? undefined : '1px solid var(--line)' }}>
      {reveal > 0 && <div aria-hidden={!open} style={{ position: 'absolute', top: 0, bottom: 0, right: 0, display: 'flex' }}>
        {sched && act('var(--card2)', 'var(--fg)', 'bell', tl('Snooze'), () => x.snooze(c.id))}
        {act('#3fcf8e', '#0b0b0b', 'check', tl('Done'), () => x.move(c.id, 'done', 0))}
      </div>}
      <div role="button" tabIndex={0} onClick={() => (open ? setOpen(false) : openCard(x, c, col))} onKeyDown={e => e.key === 'Enter' && openCard(x, c, col)}
        onTouchStart={e => setStart([e.touches[0].clientX, e.touches[0].clientY])}
        onTouchMove={e => { if (!start || !reveal) return; const ddx = e.touches[0].clientX - start[0]; if (Math.abs(ddx) > Math.abs(e.touches[0].clientY - start[1])) setDx(Math.max(-reveal, Math.min(0, off + ddx))); }}
        onTouchEnd={() => { if (start && dx) setOpen(dx < -reveal / 2); setStart(null); setDx(0); }}
        style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 10, minHeight: 56, padding: '8px 12px 8px 14px', background: pin ? `linear-gradient(${tint(pin.color, '14')},${tint(pin.color, '14')}), var(--card)` : st === 'due' || st === 'overdue' ? '#1a1312' : 'var(--card)', transform: `translateX(${dx || off}px)`, transition: start ? undefined : 'transform .18s ease-out', cursor: 'pointer' }}>
        <span style={{ width: 8, height: 8, borderRadius: c.scheduleId ? '50%' : 2, flex: 'none', background: c.scheduleId ? TCOL[c.type] || '#8d9099' : PRIO[c.priority] }} />
        <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
          <span style={{ fontSize: 14, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textDecoration: col === 'done' ? 'line-through' : undefined, color: col === 'done' ? 'var(--mut)' : undefined }}>{c.num ? <span className="mono" style={{ fontSize: 12, fontWeight: 400, color: 'var(--mut)', marginRight: 6 }}>#{c.num}</span> : null}{c.title}</span>
          {sub.length > 0 && <span style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '2px 8px', fontSize: 12, color: 'var(--mut)', minWidth: 0 }}>{sub}</span>}
        </span>
        <button type="button" className="plain" onClick={e => { e.stopPropagation(); onStatus(); }} aria-label={tl('{sl}: move {title}', { sl, title: c.title })} style={{ flex: 'none', height: 28, padding: '0 10px', borderRadius: 999, fontSize: 12, background: tint(sc, '22'), color: sc, display: 'flex', alignItems: 'center', gap: 5 }}>
          <span style={{ width: 5, height: 5, borderRadius: '50%', background: sc }} />{sl}<Icon n="chevron" s={12} style={{ opacity: 0.7 }} />
        </button>
      </div>
    </div>
  );
}

/** 8c: move a job without dragging. Schedule jobs also get Snooze and Skip. */
function StatusSheet({ x, c, col, onClose }: { x: PhoneCtx; c: Task; col: Col; onClose: () => void }) {
  const r = c.scheduleId ? x.calc.g.reminders.find(y => y.id === c.scheduleId) : undefined;
  const every = r ? [r.repeatDays ? 'every ' + Math.round(+r.repeatDays / 30.4) + ' months' : '', r.repeatDist ? `${(+r.repeatDist).toLocaleString(locale())} ${x.calc.u}` : ''].filter(Boolean).join(' or ') : '';
  const sched = !!r && col !== 'done';
  const skipTo = r ? rollPreview(x, r) : '';
  const row = (dot: string | null, ic: 'bell' | 'arrow' | null, t: string, sub: string, fn: () => void, on?: boolean) => (
    <button type="button" className="plain hov" onClick={() => { onClose(); fn(); }} style={{ display: 'flex', alignItems: 'center', gap: 14, minHeight: 52, padding: '6px 18px', width: '100%', boxSizing: 'border-box', opacity: on ? 0.5 : 1 }} disabled={on}>
      {dot ? <span style={{ width: 8, height: 8, borderRadius: '50%', background: dot, flex: 'none', margin: '0 4px' }} /> : <Icon n={ic!} s={16} style={{ flex: 'none' }} />}
      <span style={{ display: 'flex', flexDirection: 'column', textAlign: 'left' }}><span style={{ fontSize: 15 }}>{t}</span>{sub && <span style={{ fontSize: 12, color: 'var(--mut)' }}>{sub}</span>}</span>
    </button>
  );
  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 55, background: 'rgba(0,0,0,.55)', display: 'flex', alignItems: 'flex-end' }}>
      <div role="dialog" aria-modal="true" aria-label={tl('Move {title}', { title: c.title })} onClick={e => e.stopPropagation()} style={{ width: '100%', background: 'var(--card)', borderTop: '1px solid var(--line2)', borderRadius: '22px 22px 0 0', padding: '10px 0 calc(16px + env(safe-area-inset-bottom))' }}>
        <span aria-hidden="true" style={{ display: 'block', margin: '0 auto 10px', width: 36, height: 4, borderRadius: 2, background: 'var(--line2)' }} />
        <div style={{ padding: '0 18px 12px', borderBottom: '1px solid var(--line)' }}><div style={{ fontSize: 17, fontWeight: 600 }}>{c.title}</div>{every && <div className="mut" style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 4 }}><Icon n="repeat" s={12} />{every[0].toUpperCase() + every.slice(1)}</div>}</div>
        <div className="label" style={{ padding: '12px 18px 4px' }}>{tl('Move to')}</div>
        {row('#5b84ff', null, tl('In progress'), tl('Start it'), () => x.move(c.id, 'progress', 0), col === 'progress')}
        {row('#b48cff', null, tl('Do next'), '', () => x.move(c.id, 'next', 0), col === 'next')}
        {row('#e8b04b', null, tl('On hold'), '', () => x.move(c.id, 'parts', 0), col === 'parts')}
        {row('#3fcf8e', null, tl('Done'), tl('Opens Log service, prefilled'), () => x.move(c.id, 'done', 0), col === 'done')}
        {row('#8d9099', null, tl('Backlog'), sched ? tl('Keeps it due') : '', () => x.move(c.id, 'backlog', 0), col === 'backlog')}
        {sched && <div style={{ borderTop: '1px solid var(--line)', marginTop: 6, paddingTop: 6 }}>
          {row(null, 'bell', tl('Snooze 7 days'), tl('Back in Due now in a week'), () => x.snooze(c.id))}
          {row(null, 'arrow', tl('Skip this time'), `${skipTo ? tl('Next due ') + skipTo + ' · ' : ''}nothing logged`, () => x.skip(c.id))}
        </div>}
      </div>
    </div>
  );
}
const rollPreview = (x: LaneCtx, r: NonNullable<ReturnType<LaneCtx['calc']['g']['reminders']['find']>>) => {
  const d = r.repeatDays ? sdate(addDays(x.T, +r.repeatDays)) : '';
  return d;
};
