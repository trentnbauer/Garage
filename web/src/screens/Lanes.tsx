// To-do on desktop: the three lanes as a board (7a) or as tables (7b). Phone uses Board.tsx's own layout.
import { type DragEvent, Fragment, type ReactNode, useState } from 'react';
import { type Calc, type Col, COLNAME, COLS, DRIVE, fdate, type Lane, laneOf, type Part, PRIO, type Task, TCOL, tint, type Vehicle } from '../lib/model.ts';
import { cardForm, newCardForm } from '../lib/actions.ts';
import type { Nav } from '../App.tsx';
import { Icon } from '../ui/icons.tsx';

export const LANES: [Lane, string, string, string][] = [
  ['maintenance', 'Maintenance', 'Schedules and inspection fails', '#5b84ff'],
  ['repairs', 'Repairs', 'Things that are broken or worn', '#f2685f'],
  ['mods', 'Mods & cosmetic', 'Upgrades, trim and looks', '#3fcf8e'],
];
export const laneName = (v: Vehicle, l: Lane) => v.lanes?.[l]?.name?.trim() || LANES.find(x => x[0] === l)![1];

export type Status = 'overdue' | 'due' | 'progress' | 'parts' | 'backlog' | 'done';
export const STATUS: Record<Status, [string, string]> = { overdue: ['Overdue', '#f2685f'], due: ['Due', '#f2685f'], progress: ['In progress', '#5b84ff'], parts: ['Waiting on parts', '#e8b04b'], backlog: ['Backlog', '#8d9099'], done: ['Done', '#3fcf8e'] };
const ORDER: Status[] = ['overdue', 'due', 'progress', 'parts', 'backlog', 'done'];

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
  if (r) { const i = x.calc.remInfo(r, x.calc.stats(x.car).odo); return i.rank === 0 ? ['Overdue ' + i.short.replace(' overdue', '').replace(' over', ''), true] : [r.dueDate ? fdate(r.dueDate).replace(/,? \d{4}$/, '') : i.short, false]; }
  return c.due ? [fdate(c.due).replace(/,? \d{4}$/, ''), c.due < x.T] : null;
}
const srcName = (x: LaneCtx, c: Task) => (c.sourceInspectionId ? x.calc.g.records.find(r => r.id === c.sourceInspectionId)?.title || 'Inspection' : '');

const Avatar = ({ x, id, s }: { x: LaneCtx; id?: string; s: number }) => {
  const u = id ? x.calc.g.users.find(y => y.id === id) : undefined;
  return u ? <span title={'Assigned to ' + u.name} style={{ width: s, height: s, flex: 'none', borderRadius: '50%', background: u.color, color: '#0d0e10', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, fontWeight: 700 }}>{u.name[0].toUpperCase()}</span> : null;
};
const Bar = ({ c }: { c: Task }) => c.checklist?.length ? <span style={{ display: 'flex', alignItems: 'center', gap: 6 }} title="Checklist">
  <span style={{ display: 'flex', gap: 3 }}>{c.checklist.map(i => <span key={i.id} style={{ width: 12, height: 4, borderRadius: 2, background: i.result === 'pass' ? '#3fcf8e' : i.result === 'fail' ? '#f2685f' : 'rgba(255,255,255,.16)' }} />)}</span>
  <span className="mono mut" style={{ fontSize: 11 }}>{c.checklist.filter(i => i.result).length}/{c.checklist.length}</span></span> : null;
const PartsTag = ({ ps }: { ps: Part[] }) => {
  if (!ps.length) return null;
  const rd = ps.filter(p => p.status === 'In stock' || p.status === 'Installed').length;
  return rd === ps.length ? <span className="mono" style={{ display: 'flex', alignItems: 'center', gap: 3, color: 'var(--up)', fontSize: 11 }}><Icon n="box" s={11} />Ready</span>
    : <span className="mono mut" title={`${rd} of ${ps.length} parts in hand`} style={{ display: 'flex', alignItems: 'center', gap: 3, fontSize: 11 }}><Icon n="box" s={11} />{rd}/{ps.length}</span>;
};
const Town = ({ c }: { c: Task }) => {
  const d = c.drive && c.drive !== 'N/A' ? DRIVE[c.drive] : null;
  return d ? <span title={`${d.label || c.drive} until fixed`} style={{ padding: '1px 7px', borderRadius: 999, fontSize: 11, background: tint(d.color, '22'), color: d.color, display: 'inline-flex', alignItems: 'center', gap: 4 }}><Icon n="alert" s={11} w={2.2} />{c.drive === 'Moving in garage' ? 'Garage' : 'Town'}</span> : null;
};
const openCard = (x: LaneCtx, c: Task, col: Col) => x.nav.open({ kind: 'card', vid: x.car.id, form: cardForm(c, col, x.board[col].indexOf(c)) });
const laneTasks = (x: LaneCtx, l: Lane, col: Col) => x.vis(col).filter(c => laneOf(c) === l);

// ---------- Board (7a) ----------
export function LaneBoard(x: LaneCtx) {
  const [drag, setDrag] = useState<{ id: string; lane: Lane } | null>(null);
  const [drop, setDrop] = useState<{ col: Col; lane: Lane; idx: number } | null>(null);
  const [more, setMore] = useState<Record<string, boolean>>({});
  const grid = `150px ${x.cols.map(k => (k === 'done' ? 'minmax(0,.8fr)' : 'minmax(0,1fr)')).join(' ')}`;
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
      <span />
      {x.cols.map(k => { const l = shownLanes.flatMap(ln => laneTasks(x, ln, k)), c = COLS.find(y => y[0] === k)!; return (
        <div key={k} style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <span style={{ width: 8, height: 8, borderRadius: '50%', background: c[2] }} /><span style={{ fontWeight: 600, fontSize: 14 }}>{COLNAME[k]}</span>
          <span className="mono mut" style={{ fontSize: 11, background: 'var(--card2)', padding: '2px 7px', borderRadius: 999 }}>{l.length}</span>
          <span className="mono mut" style={{ fontSize: 11, marginLeft: 'auto' }}>{l.length ? money(l) : ''}</span>
          <button className="plain ghost" onClick={() => x.nav.open({ kind: 'card', vid: x.car.id, form: { ...newCardForm(k), lane: x.tab === 'all' ? undefined : x.tab } })} title="Add a job" aria-label={`Add a job to ${COLNAME[k]}`} style={{ width: 24, height: 24, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon n="plus" s={15} /></button>
        </div>); })}
    </div>
    {shownLanes.map(ln => {
      const [, , desc, color] = LANES.find(y => y[0] === ln)!;
      const open = (['backlog', 'parts', 'progress'] as Col[]).flatMap(k => laneTasks(x, ln, k).map(c => statusOf(x, c, k)));
      const due = open.filter(s => s === 'due' || s === 'overdue').length;
      const openL = (['backlog', 'parts', 'progress'] as Col[]).flatMap(k => laneTasks(x, ln, k));
      const cap = x.tab === 'all' && ln !== 'maintenance' ? 6 : Infinity;
      return (
        <section key={ln} aria-label={laneName(x.car, ln)} style={{ display: 'grid', gridTemplateColumns: grid, gap: 12, background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 20, padding: 12 }}>
          <div style={{ padding: '6px 4px', display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'flex-start' }}>
            <span style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}><span style={{ width: 7, height: 7, borderRadius: '50%', background: color, flex: 'none', transform: 'translateY(-3px)' }} /><span style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 20, lineHeight: 1.1 }}>{laneName(x.car, ln)}</span></span>
            <span style={{ fontSize: 12, color: 'var(--mut)', lineHeight: 1.4 }}>{desc}</span>
            {due ? <span style={{ fontSize: 11, padding: '2px 7px', borderRadius: 6, background: 'rgba(242,104,95,.16)', color: 'var(--down)' }}>{due} due</span>
              : <span className="mono mut" style={{ fontSize: 11 }}>{openL.length} open · {money(openL)}</span>}
          </div>
          {x.cols.map(k => {
            const cell = laneTasks(x, ln, k), key = ln + ':' + k, shown = more[key] ? cell : cell.slice(0, cap);
            const at = (i: number) => !!(drag && drop && drop.col === k && drop.lane === ln && drop.idx === i);
            return (
              <div key={k} onDragOver={over(k, ln, cell.length)} onDrop={onDrop} style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0, minHeight: 52, borderRadius: 12, outline: drag && drop?.col === k && drop.lane === ln ? '1px solid rgba(255,255,255,.25)' : undefined }}>
                {shown.map((c, i) => <Fragment key={c.id}>
                  {at(i) && line}
                  <Compact x={x} c={c} col={k} dragging={drag?.id === c.id} onDragStart={() => setDrag({ id: c.id, lane: ln })} onOver={e => { const r = e.currentTarget.getBoundingClientRect(); over(k, ln, e.clientY < r.top + r.height / 2 ? i : i + 1)(e); }} />
                </Fragment>)}
                {at(cell.length) && line}
                {cell.length > shown.length && <button className="plain dashed" onClick={() => setMore({ ...more, [key]: true })} style={{ boxSizing: 'border-box', height: 32, borderRadius: 10, fontSize: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}>{cell.length - shown.length} more<Icon n="chevron" s={12} /></button>}
                {more[key] && cell.length > cap && <button className="plain dashed" onClick={() => setMore({ ...more, [key]: false })} style={{ boxSizing: 'border-box', height: 32, borderRadius: 10, fontSize: 12 }}>Show fewer</button>}
                {!cell.length && !at(0) && k !== 'done' && <div style={{ fontSize: 12, color: 'var(--mut)', border: '1px dashed var(--line2)', borderRadius: 10, padding: '12px' }}>Drop cards here</div>}
              </div>
            );
          })}
        </section>
      );
    })}
  </div>;
}

function Compact({ x, c, col, dragging, onDragStart, onOver }: { x: LaneCtx; c: Task; col: Col; dragging: boolean; onDragStart: () => void; onOver: (e: DragEvent<HTMLDivElement>) => void }) {
  const st = statusOf(x, c, col), w = whenOf(x, c, col), src = srcName(x, c), ps = x.pBy[c.id] || [], done = col === 'done';
  const meta: ReactNode[] = [
    <Town key="t" c={c} />,
    c.scheduleId && !done ? <Icon key="s" n="repeat" s={11} style={{ color: 'var(--mut)' }} /> : null,
    w ? <span key="w" style={{ fontSize: 11, color: w[1] || st === 'overdue' ? 'var(--down)' : 'var(--mut)' }}>{w[0]}</span> : null,
    src ? <span key="src" style={{ fontSize: 11, color: 'var(--mut)', display: 'flex', alignItems: 'center', gap: 3, minWidth: 0 }}><Icon n="clipboard" s={11} /><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{src}</span></span> : null,
    <Bar key="b" c={c} />,
  ].filter(Boolean);
  const right = [!done && <PartsTag key="p" ps={ps} />, !!c.est && <span key="e" className="mono" style={{ fontSize: 11, fontWeight: 600 }}>{x.calc.money(c.est, true)}</span>, done && c.logged && <span key="h" style={{ fontSize: 11, color: 'var(--up)' }}>In history</span>].filter(Boolean);
  return (
    <div className="task" draggable role="button" tabIndex={0} aria-label={c.title} onClick={() => openCard(x, c, col)} onKeyDown={e => e.key === 'Enter' && openCard(x, c, col)}
      onDragStart={e => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', c.id); setTimeout(onDragStart, 0); }} onDragOver={onOver}
      style={{ borderRadius: 10, padding: '8px 10px', gap: 4, opacity: dragging ? 0.35 : 1, borderColor: st === 'due' || st === 'overdue' ? 'rgba(242,104,95,.45)' : undefined }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 7, minWidth: 0 }}>
        <span title={c.priority + ' priority'} style={{ width: 8, height: 8, borderRadius: 2, flex: 'none', background: c.scheduleId ? TCOL[c.type] || PRIO[c.priority] : PRIO[c.priority] }} />
        <span style={{ flex: 1, minWidth: 0, fontSize: 13, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textDecoration: done ? 'line-through' : undefined, color: done ? 'var(--mut)' : undefined }}>{c.title}</span>
        <Avatar x={x} id={c.assignee} s={18} />
      </div>
      {(meta.length > 0 || right.length > 0) && <div style={{ display: 'flex', alignItems: 'center', gap: 8, paddingLeft: 15, minWidth: 0 }}>{meta}<span style={{ flex: 1 }} />{right}</div>}
    </div>
  );
}

// ---------- List (7b) ----------
type SortK = 'status' | 'job' | 'type' | 'parts' | 'when' | 'cost';
const COLS_L: [SortK | '', string, string][] = [['', '', '22px'], ['job', 'Job', 'minmax(0,1fr)'], ['status', 'Status', '150px'], ['type', 'Type', '116px'], ['parts', 'Parts', '88px'], ['when', 'When', '96px'], ['cost', 'Cost', '84px'], ['', '', '28px']];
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
      const key = (r: typeof rows[0]): string | number => sort.k === 'status' ? ORDER.indexOf(r.st) * 10 + pr(r.c) : sort.k === 'job' ? r.c.title.toLowerCase() : sort.k === 'type' ? r.c.type : sort.k === 'parts' ? (x.pBy[r.c.id] || []).length : sort.k === 'when' ? whenOf(x, r.c, r.col)?.[0] || '~' : -(+r.c.est || 0);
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
          {!rows.length && <div style={{ padding: '16px 14px', fontSize: 13, color: 'var(--mut)' }}>Nothing here.</div>}
          {shown.map(({ c, col, st }) => {
            const w = whenOf(x, c, col), src = srcName(x, c), [sl, sc] = STATUS[st], tc = TCOL[c.type] || '#8d9099';
            return (
              <div key={c.id} className="trow" role="button" tabIndex={0} onClick={() => openCard(x, c, col)} onKeyDown={e => e.key === 'Enter' && e.target === e.currentTarget && openCard(x, c, col)}
                style={{ display: 'grid', gridTemplateColumns: GRID_L, gap: 12, alignItems: 'center', minHeight: 40, padding: '0 14px', borderBottom: '1px solid var(--line)', cursor: 'pointer', background: st === 'due' || st === 'overdue' ? 'rgba(242,104,95,.04)' : undefined }}>
                <span style={{ width: 8, height: 8, borderRadius: 2, background: c.scheduleId ? tc : PRIO[c.priority] }} />
                <span style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                  <span style={{ fontSize: 13, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textDecoration: col === 'done' ? 'line-through' : undefined, color: col === 'done' ? 'var(--mut)' : undefined }}>{c.title}</span>
                  {c.scheduleId && col !== 'done' && <Icon n="repeat" s={12} style={{ color: 'var(--mut)', flex: 'none' }} />}
                  <Town c={c} /><Bar c={c} />
                  {src && <span style={{ fontSize: 11, color: 'var(--mut)', display: 'flex', alignItems: 'center', gap: 3, whiteSpace: 'nowrap' }}><Icon n="clipboard" s={11} />{src}</span>}
                </span>
                <span onClick={e => e.stopPropagation()}>
                  <label className="hov" style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', gap: 5, height: 24, padding: '0 8px', borderRadius: 999, fontSize: 11, background: tint(sc, '22'), color: sc, cursor: 'pointer' }}>
                    <span style={{ width: 5, height: 5, borderRadius: '50%', background: sc }} />{sl}<Icon n="chevron" s={11} style={{ opacity: 0.7 }} />
                    <select aria-label={`Move ${c.title}`} value={col} onChange={e => { const k = e.target.value as Col; x.move(c.id, k, x.board[k].length); }} style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer' }}>
                      {COLS.map(([k]) => <option key={k} value={k}>{COLNAME[k]}</option>)}
                    </select>
                  </label>
                </span>
                <span><span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 999, background: tint(tc, '22'), color: tc }}>{c.type}</span></span>
                <span>{col !== 'done' && <PartsTag ps={x.pBy[c.id] || []} />}</span>
                <span style={{ fontSize: 12, color: w?.[1] ? 'var(--down)' : 'var(--mut)', whiteSpace: 'nowrap' }}>{w?.[0]}</span>
                <span className="mono" style={{ fontSize: 12, fontWeight: 600, textAlign: 'right' }}>{c.est ? x.calc.money(c.est, true) : ''}</span>
                <Avatar x={x} id={c.assignee} s={20} />
              </div>
            );
          })}
          {rows.length > shown.length && <button className="plain to-fg" onClick={() => setMore({ ...more, [ln]: true })} style={{ width: '100%', height: 36, fontSize: 12, color: 'var(--mut)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}>Show {rows.length - shown.length} more<Icon n="chevron" s={12} /></button>}
        </section>
      );
    })}
  </div>;
}
