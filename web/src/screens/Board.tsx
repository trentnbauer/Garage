import { type DragEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { type Col, COLS, days, DRIVE, fdate, type Lane, laneOf, moveCard, type Part, PRIO, type Task, TCOL, tint } from '../lib/model.ts';
import { LANES, LaneBoard, type LaneCtx, LaneList, laneName, statusOf } from './Lanes.tsx';
import { Modal } from '../ui/Dialog.tsx';
import { usePersisted } from '../lib/store.ts';
import { Seg, Toggle } from './Settings.tsx';
import { Icon } from '../ui/icons.tsx';
import { cardForm, logForm, newCardForm } from '../lib/actions.ts';
import type { Tab } from './Car.tsx';

const TYPES = ['Upgrade', 'Repair', 'Maintenance', 'Bodywork', 'Electrical', 'Interior'];
type Filter = { q: string; prio: string[]; types: string[]; who: string[]; limits: boolean; parts: 'any' | 'needed' | 'ready'; target: boolean };
const F0: Filter = { q: '', prio: [], types: [], who: [], limits: false, parts: 'any', target: false };
const tog = (l: string[], x: string) => (l.includes(x) ? l.filter(y => y !== x) : [...l, x]);
const chip = (on: boolean, color?: string) => ({ height: 30, padding: '0 12px', borderRadius: 999, fontSize: 12, display: 'flex', alignItems: 'center', gap: 6, border: `1px solid ${on ? color || 'var(--acc)' : 'var(--line2)'}`, background: on ? (color ? tint(color, '22') : 'var(--accs)') : 'transparent', color: on ? color || 'var(--fg)' : 'var(--mut)' });
const av = (u: { name: string; color: string }, s: number) => <span style={{ width: s, height: s, flex: 'none', borderRadius: '50%', background: u.color, color: '#0d0e10', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: s < 24 ? 10 : 11, fontWeight: 700 }}>{u.name[0].toUpperCase()}</span>;

export function Board({ calc, car, nav, store, me, narrow }: Tab & { narrow: boolean }) {
  const g = calc.g, T = calc.TODAY, set = g.settings;
  const board = g.boards[car.id] || { backlog: [], parts: [], progress: [], done: [] };
  const [drag, setDrag] = useState<{ id: string; col: Col } | null>(null);
  const [drop, setDrop] = useState<{ col: Col; idx: number } | null>(null);
  const [showOld, setShowOld] = useState(false);
  // Filters are remembered per car on this device. The full row (2a) when it fits, else a Filter button and pills (2b).
  const [filters, setFilters] = usePersisted<Record<string, Filter>>('garage-board-filters', {});
  const fl: Filter = { ...F0, ...filters[car.id] }, setF = (p: Partial<Filter>) => setFilters(all => ({ ...all, [car.id]: { ...F0, ...all[car.id], ...p } }));
  const on = JSON.stringify(fl) !== JSON.stringify(F0);
  const wrap = useRef<HTMLDivElement>(null), [compact, setCompact] = useState(narrow), [panel, setPanel] = useState(false);
  useEffect(() => { const el = wrap.current?.parentElement; if (!el) return; const ro = new ResizeObserver(() => setCompact(narrow || el.clientWidth < 1000)); ro.observe(el); return () => ro.disconnect(); }, [narrow]);
  const people = g.users.filter(u => !u.removed);
  // Board or List and the lane tab, remembered per car on this device.
  const [views, setViews] = usePersisted<Record<string, { view?: 'board' | 'list'; tab?: Lane | 'all' }>>('garage-todo-view', {});
  const vw = views[car.id] || {}, setVw = (p: typeof vw) => setViews(all => ({ ...all, [car.id]: { ...all[car.id], ...p } }));
  const lanes = LANES.map(l => l[0]).filter(l => !car.lanes?.[l]?.hidden), tab = vw.tab && (vw.tab === 'all' || lanes.includes(vw.tab)) ? vw.tab : 'all', list = vw.view === 'list';
  const [editLanes, setEditLanes] = useState(false);

  // Done keeps the three most recent cards plus anything finished within hideDoneDays.
  const hideDays = set.hideDoneDays ?? 7;
  const recDate = (id?: string) => g.records.find(x => x.id === id)?.date;
  const doneAt = (c: typeof board.done[0]) => c.doneAt || recDate(c.autoRec) || '';
  const keep = new Set([...board.done].sort((a, b) => doneAt(b).localeCompare(doneAt(a))).slice(0, 3).map(c => c.id));
  const isOld = (c: typeof board.done[0]) => !keep.has(c.id) && (!doneAt(c) || days(doneAt(c), T) > hideDays);
  const visIdx: Record<Col, number[]> = { backlog: [], parts: [], progress: [], done: [] };
  const pBy: Record<string, Part[]> = {};
  g.parts.forEach(p => { if (p.cardId) (pBy[p.cardId] = pBy[p.cardId] || []).push(p); });
  const ready = (c: Task) => { const ps = pBy[c.id] || []; return ps.length > 0 && ps.every(p => p.status === 'In stock' || p.status === 'Installed'); };
  // Tasks already sitting in Waiting on parts with every part in stock (from before this moved them automatically) go back to the Backlog.
  const stuck = board.parts.filter(ready).map(c => c.id).join();
  useEffect(() => { if (stuck) store.update(g2 => stuck.split(',').reduce((acc, id) => moveCard(acc, car.id, id, 'backlog', 0, null, T), g2)); }, [stuck]); // eslint-disable-line react-hooks/exhaustive-deps
  const match = (c: Task) => (!fl.q || (c.title + ' ' + (c.note || '')).toLowerCase().includes(fl.q.toLowerCase())) && (!fl.prio.length || fl.prio.includes(c.priority)) && (!fl.types.length || fl.types.includes(c.type))
    && (!fl.who.length || fl.who.includes(c.assignee || '')) && (!fl.limits || !!(c.drive && DRIVE[c.drive].rank > 0))
    && (fl.parts === 'any' || (fl.parts === 'ready' ? ready(c) : (pBy[c.id] || []).some(p => p.status === 'Needed' || p.status === 'Ordered'))) && (!fl.target || (!!c.due && days(T, c.due) <= 14));
  // Open columns show High first; the stable sort keeps the dragged order within each priority.
  const pr = (c: Task) => ['High', 'Medium', 'Low'].indexOf(c.priority) >>> 0;
  COLS.forEach(([k]) => { visIdx[k] = board[k].map((_, i) => i).filter(i => (k !== 'done' || showOld || !isOld(board[k][i])) && match(board[k][i])); if (k !== 'done') visIdx[k].sort((a, b) => pr(board[k][a]) - pr(board[k][b])); });
  const vis = (k: Col) => visIdx[k].map(i => board[k][i]);

  const fromIdx = drag ? vis(drag.col).findIndex(x => x.id === drag.id) : -1;
  const noop = drag && drop && drop.col === drag.col && (drop.idx === fromIdx || drop.idx === fromIdx + 1);
  const showAt = (col: Col, i: number) => !!(drag && drop && !noop && drop.col === col && drop.idx === i);
  const over = (col: Col, idx: number) => (e: DragEvent) => { if (!drag) return; e.preventDefault(); e.stopPropagation(); if (!drop || drop.col !== col || drop.idx !== idx) setDrop({ col, idx }); };
  // Done goes through Log service; saving it moves the card.
  const move = (id: string, col: Col, idx: number) => {
    const c = col === 'done' && COLS.some(([k]) => k !== 'done' && board[k].some(x => x.id === id)) ? Object.values(board).flat().find(x => x.id === id) : undefined;
    if (c) nav.open({ kind: 'record', vid: car.id, form: logForm(g, car.id, c, calc.stats(car).odo, T) });
    else store.update(g2 => moveCard(g2, car.id, id, col, idx, me.id, T));
  };
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    if (drag && drop) { const m = visIdx[drop.col]; const idx = drop.idx < m.length ? m[drop.idx] : m.length ? m[m.length - 1] + 1 : 0; move(drag.id, drop.col, idx); }
    setDrag(null); setDrop(null);
  };

  const open = [...board.backlog, ...board.parts, ...board.progress];
  const total = open.length + board.done.length;
  const remaining = calc.money(open.reduce((a, x) => a + (+x.est || 0), 0)), remShown = calc.money(open.filter(match).reduce((a, x) => a + (+x.est || 0), 0));
  const typeCol = (t: string) => TCOL[t] || '#c8c8c8';
  const search = (w: number | string, h: number, ph: string, r: number) => (
    <label style={{ height: h, width: w, flex: 'none', borderRadius: r, border: '1px solid var(--line2)', background: 'var(--card2)', padding: '0 12px', display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--mut)' }}>
      <Icon n="search" s={14} style={{ flex: 'none' }} /><input aria-label={ph} placeholder={ph} value={fl.q} onChange={e => setF({ q: e.target.value })} style={{ all: 'unset', flex: 1, minWidth: 0, color: 'var(--fg)' }} />
    </label>
  );
  const pills: [string, ReactNode, () => void, string?][] = [
    ...fl.types.map(t => [t, 'Type: ' + t, () => setF({ types: tog(fl.types, t) }), typeCol(t)] as [string, ReactNode, () => void, string]),
    ...fl.prio.map(x => ['p' + x, <><span style={{ width: 6, height: 6, borderRadius: '50%', background: PRIO[x] }} />Priority: {x}</>, () => setF({ prio: tog(fl.prio, x) })] as [string, ReactNode, () => void]),
    ...fl.who.map(id => ['w' + id, 'Assigned: ' + (id === me.id ? 'Me' : id ? people.find(u => u.id === id)?.name || 'Someone' : 'Nobody'), () => setF({ who: tog(fl.who, id) })] as [string, ReactNode, () => void]),
    ...(fl.limits ? [['lim', 'Limits driving', () => setF({ limits: false }), '#e8b04b'] as [string, ReactNode, () => void, string]] : []),
    ...(fl.parts !== 'any' ? [['parts', 'Parts: ' + (fl.parts === 'ready' ? 'Ready' : 'Needed'), () => setF({ parts: 'any' })] as [string, ReactNode, () => void]] : []),
    ...(fl.target ? [['tgt', 'Target date', () => setF({ target: false })] as [string, ReactNode, () => void]] : []),
  ];
  const colsShown = COLS.filter(([k]) => set.showDoneCol !== false || k !== 'done');
  const gridCols = colsShown.map(([k]) => (k === 'done' ? 'minmax(200px,.75fr)' : vis(k).length || board[k].length || (drag && drop && drop.col === k) ? 'minmax(240px,1fr)' : 'minmax(170px,.55fr)')).join(' ');
  const line = <div style={{ height: 3, margin: '-5.5px 4px', borderRadius: 2, background: 'var(--acc)' }} />;
  const setLane = (id: string, lane: Lane) => store.update(g2 => ({ ...g2, boards: { ...g2.boards, [car.id]: Object.fromEntries(Object.entries(g2.boards[car.id]).map(([k, l]) => [k, l.map(t => (t.id === id ? { ...t, lane } : t))])) as typeof board } }));
  const ctx: LaneCtx = { calc, car, nav, T, board, vis, pBy, cols: colsShown.map(c => c[0]), lanes, tab, move, setLane };

  return <>
    <div ref={wrap} style={{ display: 'contents' }} />
    {/* One toolbar at every width: search, a Filter button for the rest, and removable pills for what's on. */}
    <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', fontSize: 13, color: 'var(--mut)' }}>
      {!narrow && <div role="radiogroup" aria-label="View" style={{ display: 'flex', gap: 2, padding: 3, borderRadius: 12, border: '1px solid var(--line2)' }}>
        {([['board', 'Board', 'board'], ['list', 'List', 'notes']] as const).map(([k, l, ic]) => { const on = (k === 'list') === list; return <button key={k} type="button" role="radio" aria-checked={on} className="plain" onClick={() => setVw({ view: k })} style={{ height: 28, padding: '0 10px', borderRadius: 9, display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, background: on ? 'var(--card2)' : 'transparent', color: on ? 'var(--fg)' : 'var(--mut)', boxShadow: on ? 'inset 0 0 0 1px var(--line2)' : undefined }}><Icon n={ic} s={14} />{l}</button>; })}
      </div>}
      {search(narrow ? '100%' : compact ? 260 : 220, 36, narrow ? 'Search tasks and notes' : 'Search jobs and notes', 999)}
      <button type="button" className="plain" aria-expanded={panel} onClick={() => setPanel(!panel)} style={{ height: 36, padding: '0 14px', borderRadius: 999, border: `1px solid ${pills.length || panel ? 'var(--acc)' : 'var(--line2)'}`, background: pills.length || panel ? 'var(--card2)' : 'transparent', display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 500, color: 'var(--fg)' }}>
        <Icon n="filter" s={14} />Filter{pills.length > 0 && <span className="mono" style={{ fontSize: 11, padding: '1px 7px', borderRadius: 999, background: 'var(--acc)', color: 'var(--accfg)' }}>{pills.length}</span>}
      </button>
      {pills.map(([k, label, rm, col]) => (
        <span key={k} style={{ height: 30, padding: '0 6px 0 12px', borderRadius: 999, fontSize: 12, display: 'flex', alignItems: 'center', gap: 6, background: col ? tint(col, '22') : 'var(--accs)', color: col || 'var(--fg)' }}>
          {label}<button type="button" className="plain" onClick={rm} aria-label="Remove filter" style={{ width: 20, height: 20, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: col ? undefined : 'var(--mut)' }}><Icon n="x" s={12} w={2.4} /></button>
        </span>
      ))}
      {pills.length > 1 && <button type="button" className="link" onClick={() => setF(F0)}>Clear all</button>}
      <span style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: narrow ? 10 : 12, flexWrap: 'wrap' }}>
        <span>Remaining <b className="mono" style={{ color: 'var(--fg)', fontWeight: 600 }}>{on ? remShown : remaining}</b></span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>Done <b className="mono" style={{ color: 'var(--fg)', fontWeight: 600 }}>{board.done.length}/{total}</b>
          <span aria-hidden="true" style={{ width: narrow ? 44 : 80, height: 5, borderRadius: 3, background: 'var(--card2)', overflow: 'hidden' }}><span style={{ display: 'block', height: '100%', width: `${total ? (board.done.length / total) * 100 : 0}%`, background: 'var(--up)' }} /></span></span>
        {!narrow && <><span aria-hidden="true" style={{ width: 1, height: 22, background: 'var(--line2)' }} />
        <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>{list ? 'Show done' : 'Done column'}<Toggle on={set.showDoneCol !== false} label="Show Done column" onClick={() => store.update(g2 => ({ ...g2, settings: { ...g2.settings, showDoneCol: g2.settings.showDoneCol === false } }))} /></span></>}
      </span>
        {panel && <>
          <div className="scrim" onClick={() => setPanel(false)} />
          <div style={{ position: 'absolute', left: 0, top: 42, zIndex: 41, width: 'min(380px, 100%)', background: 'var(--card)', border: '1px solid var(--line2)', borderRadius: 14, padding: 14, boxShadow: '0 16px 40px rgba(0,0,0,.5)', display: 'flex', flexDirection: 'column', gap: 14, color: 'var(--fg)' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}><span className="label">Type</span>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{TYPES.map(t => <button key={t} type="button" className="plain" aria-pressed={fl.types.includes(t)} onClick={() => setF({ types: tog(fl.types, t) })} style={{ ...chip(fl.types.includes(t), typeCol(t)), height: 28, padding: '0 10px' }}>{t}</button>)}</div></div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}><span className="label">Priority</span>
              <div className="seg-full"><Seg value={fl.prio.length === 1 ? fl.prio[0] : 'Any'} opts={[['Any', 'Any'], ['High', 'High'], ['Medium', 'Medium'], ['Low', 'Low']]} onPick={x => setF({ prio: x === 'Any' ? [] : [x] })} /></div></div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}><span className="label">Assigned to</span>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {[...people.filter(u => u.id === me.id), ...people.filter(u => u.id !== me.id)].map(u => <button key={u.id} type="button" className="plain" aria-pressed={fl.who.includes(u.id)} onClick={() => setF({ who: tog(fl.who, u.id) })} style={{ ...chip(fl.who.includes(u.id)), height: 28, padding: '0 10px 0 4px' }}>{av(u, 20)}{u.id === me.id ? 'Me' : u.name}</button>)}
                <button type="button" className="plain" aria-pressed={fl.who.includes('')} onClick={() => setF({ who: tog(fl.who, '') })} style={{ ...chip(fl.who.includes('')), height: 28, padding: '0 10px' }}>Nobody</button>
              </div></div>
            {([['Limits driving', 'Around town or moving in garage', <Toggle on={fl.limits} label="Limits driving" onClick={() => setF({ limits: !fl.limits })} />],
              ['Parts', 'By what’s in hand', <Seg value={fl.parts} opts={[['any', 'Any'], ['needed', 'Needed'], ['ready', 'Ready']]} onPick={x => setF({ parts: x })} />],
              ['Target date', 'Overdue or due in the next 14 days', <Toggle on={fl.target} label="Target date" onClick={() => setF({ target: !fl.target })} />]] as [string, string, ReactNode][]).map(([t, h, ctl]) => (
              <div key={t} style={{ display: 'flex', alignItems: 'center', gap: 12, borderTop: '1px solid var(--line)', paddingTop: 10 }}>
                <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 14 }}>{t}</div><div style={{ fontSize: 12, color: 'var(--mut)' }}>{h}</div></div>{ctl}
              </div>
            ))}
          </div>
        </>}
    </div>
    {!narrow && <>
      <div role="tablist" aria-label="Lanes" style={{ display: 'flex', alignItems: 'center', gap: 4, borderBottom: '1px solid var(--line)', marginTop: -4 }}>
        {(['all', ...lanes] as (Lane | 'all')[]).map(k => {
          const on = tab === k, l = LANES.find(y => y[0] === k), n = (['backlog', 'parts', 'progress'] as Col[]).reduce((a, c) => a + vis(c).filter(t => k === 'all' || laneOf(t) === k).length, 0);
          const due = k === 'maintenance' && (['backlog'] as Col[]).some(c => vis(c).some(t => laneOf(t) === k && ['due', 'overdue'].includes(statusOf(ctx, t, c))));
          return <button key={k} type="button" role="tab" aria-selected={on} className="plain" onClick={() => setVw({ tab: k })} style={{ height: 40, padding: '0 14px', display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, fontWeight: on ? 600 : 400, color: on ? 'var(--fg)' : 'var(--mut)', boxShadow: on ? `inset 0 -2px 0 ${l ? l[3] : 'var(--fg)'}` : undefined }}>
            {l && <span style={{ width: 7, height: 7, borderRadius: '50%', background: l[3] }} />}{k === 'all' ? 'All' : laneName(car, k)}
            <span className="mono" style={{ fontSize: 11, padding: '1px 7px', borderRadius: 999, background: due ? 'rgba(242,104,95,.18)' : 'var(--card2)', color: due ? 'var(--down)' : 'var(--mut)' }}>{n}</span>
          </button>;
        })}
        <button type="button" className="plain to-fg" onClick={() => setEditLanes(true)} style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--mut)', display: 'flex', alignItems: 'center', gap: 6 }}><Icon n="pencil" s={13} />Edit lanes</button>
      </div>
      {list ? <LaneList {...ctx} /> : <LaneBoard {...ctx} />}
      {editLanes && <EditLanes car={car} onClose={() => setEditLanes(false)} onSave={l => { store.update(g2 => ({ ...g2, vehicles: g2.vehicles.map(v => (v.id === car.id ? { ...v, lanes: l } : v)) })); setEditLanes(false); }} />}
    </>}
    {narrow && <div title="Drag cards between columns · drop on a header to send to the top · moving to Done adds it to service history" style={{ flex: '1 0 auto', display: 'grid', gridTemplateColumns: gridCols, gap: 12, overflowX: 'auto', maxWidth: '100%', paddingBottom: 6, alignItems: 'stretch' }}>
      {colsShown.map(([col, label, dot]) => {
        const list = vis(col), hiddenN = col === 'done' ? board.done.filter(isOld).length : 0;
        return (
          <div key={col} onDragOver={over(col, list.length)} onDrop={onDrop} style={{ background: 'var(--card)', border: `1px solid ${drag && drop?.col === col ? 'rgba(255,255,255,.35)' : 'var(--line)'}`, borderRadius: 20, display: 'flex', flexDirection: 'column', minHeight: 'max(420px, calc(100vh - 250px))', minWidth: 0 }}>
            <div onDragOver={over(col, 0)} style={{ padding: '14px 14px 10px', display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ width: 8, height: 8, borderRadius: '50%', background: dot }} />
              <span style={{ fontWeight: 600, fontSize: 14 }}>{label}</span>
              <span className="mono" style={{ fontSize: 11, color: 'var(--mut)', background: 'var(--card2)', padding: '2px 7px', borderRadius: 999 }}>{on ? `${board[col].filter(match).length}/${board[col].length}` : board[col].length}</span>
              <span className="mono" style={{ fontSize: 11, color: 'var(--mut)', marginLeft: 'auto' }}>{list.length ? calc.money(list.reduce((a, x) => a + (+x.est || 0), 0)) : ''}</span>
              <button className="plain ghost" onClick={() => nav.open({ kind: 'card', vid: car.id, form: newCardForm(col) })} title="Add card" aria-label={`Add card to ${label}`} style={{ width: 26, height: 26, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon n="plus" s={15} /></button>
            </div>
            <div style={{ padding: '4px 10px 12px', display: 'flex', flexDirection: 'column', gap: 8, flex: 1 }}>
              {list.map((cd, i) => {
                const ps = pBy[cd.id] || [], rd = ps.filter(p => p.status === 'In stock' || p.status === 'Installed').length, all = ps.length > 0 && rd === ps.length;
                const drive = cd.drive && cd.drive !== 'N/A' && col !== 'done' ? DRIVE[cd.drive] : null;
                const by = g.users.find(u => u.id === cd.assignee);
                return <div key={cd.id} style={{ display: 'contents' }}>
                  {showAt(col, i) && line}
                  <div className="task" draggable role="button" tabIndex={0} aria-label={cd.title} onClick={() => nav.open({ kind: 'card', vid: car.id, form: cardForm(cd, col, board[col].indexOf(cd)) })} onKeyDown={e => e.key === 'Enter' && nav.open({ kind: 'card', vid: car.id, form: cardForm(cd, col, board[col].indexOf(cd)) })}
                    onDragStart={e => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', cd.id); setTimeout(() => setDrag({ id: cd.id, col }), 0); }}
                    onDragEnd={() => { setDrag(null); setDrop(null); }}
                    onDragOver={e => { if (!drag) return; const r = e.currentTarget.getBoundingClientRect(); over(col, e.clientY < r.top + r.height / 2 ? i : i + 1)(e); }}
                    style={{ opacity: drag?.id === cd.id ? 0.35 : 1 }}>
                    {/* Title and assignee, then one meta row. Notes stay in the task until it's opened. */}
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                      <div style={{ flex: 1, minWidth: 0, fontWeight: 600, fontSize: 14, lineHeight: 1.35, textDecoration: col === 'done' ? 'line-through' : 'none', color: col === 'done' ? 'var(--mut)' : 'var(--fg)' }}>{cd.title}</div>
                      {i > 0 && <button className="plain task-top" onClick={e => { e.stopPropagation(); move(cd.id, col, 0); }} title="Move to top" aria-label="Move to top" style={{ width: 22, height: 22, flex: 'none', borderRadius: 7, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--mut)' }}><Icon n="totop" s={14} /></button>}
                      {by && <span title={'Assigned to ' + by.name} style={{ width: 20, height: 20, flex: 'none', borderRadius: '50%', background: by.color, color: '#0d0e10', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, fontWeight: 700 }}>{by.name[0].toUpperCase()}</span>}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, flexWrap: 'wrap' }}>
                      <span title={cd.priority + ' priority'} aria-label={cd.priority + ' priority'} style={{ width: 8, height: 8, borderRadius: 2, flex: 'none', background: PRIO[cd.priority] }} />
                      <span style={{ padding: '2px 8px', borderRadius: 999, background: tint(TCOL[cd.type] || '#8d9099', '22'), color: TCOL[cd.type] || '#8d9099' }}>{cd.type}</span>
                      {drive && <span title={`${drive.label || cd.drive} until fixed`} style={{ padding: '2px 8px', borderRadius: 999, background: tint(drive.color, '22'), color: drive.color, display: 'flex', alignItems: 'center', gap: 4 }}><Icon n="alert" s={11} w={2.2} />{cd.drive === 'Moving in garage' ? 'Garage' : 'Town'}</span>}
                      <span style={{ flex: 1 }} />
                      {ps.length > 0 && col !== 'done' && <span title={`${rd} of ${ps.length} parts in hand`} className="mono" style={{ display: 'flex', alignItems: 'center', gap: 3, color: all ? 'var(--up)' : 'var(--mut)' }}><Icon n="box" s={12} />{all ? 'Parts ready' : `${rd}/${ps.length}`}</span>}
                      {cd.due && col !== 'done' && <span title="Target date" className="mono" style={{ color: cd.due < T ? 'var(--down)' : 'var(--mut)' }}>{fdate(cd.due).replace(/,? \d{4}$/, '')}</span>}
                      {!!cd.est && <span className="mono" style={{ fontSize: 12, fontWeight: 600 }}>{calc.money(cd.est)}</span>}
                      {col === 'done' && cd.logged && <span style={{ color: 'var(--up)' }}>In history</span>}
                    </div>
                  </div>
                </div>;
              })}
              {((list.length > 0 && showAt(col, list.length)) || (list.length === 0 && showAt(col, 0))) && line}
              {list.length === 0 && !showAt(col, 0) && <div style={{ fontSize: 13, color: 'var(--mut)', border: '1px dashed var(--line2)', borderRadius: 14, padding: '24px 14px' }}>{on && board[col].length ? `No tasks match · ${board[col].length} hidden` : 'Drop cards here'}</div>}
              {hiddenN > 0 && <button className="plain to-fg" onClick={() => setShowOld(!showOld)} style={{ marginTop: 'auto', padding: '8px 4px 0', fontSize: 12, color: 'var(--mut)', display: 'flex', alignItems: 'center', gap: 6 }}><Icon n="archive" s={14} />{showOld ? `Hide ${hiddenN} older than ${hideDays} days` : `${hiddenN} older hidden · Show`}</button>}
            </div>
          </div>
        );
      })}
    </div>}
  </>;
}

function EditLanes({ car, onClose, onSave }: { car: Tab['car']; onClose: () => void; onSave: (l: NonNullable<Tab['car']['lanes']>) => void }) {
  const [l, setL] = useState(() => Object.fromEntries(LANES.map(([k]) => [k, { name: car.lanes?.[k]?.name || '', hidden: !!car.lanes?.[k]?.hidden }])) as Record<Lane, { name: string; hidden: boolean }>);
  return (
    <Modal title="Edit lanes" sub="Rename or hide lanes for this car. Jobs in a hidden lane stay saved." onClose={onClose} width={460}>
      {LANES.map(([k, def, , color]) => (
        <div key={k} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ width: 8, height: 8, borderRadius: '50%', background: color, flex: 'none' }} />
          <input className="field" aria-label={`${def} lane name`} placeholder={def} maxLength={30} value={l[k].name} onChange={e => setL({ ...l, [k]: { ...l[k], name: e.target.value } })} />
          <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--mut)', flex: 'none' }}>Show<Toggle on={!l[k].hidden} label={`Show ${def}`} onClick={() => setL({ ...l, [k]: { ...l[k], hidden: !l[k].hidden } })} /></span>
        </div>
      ))}
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
        <button type="button" className="btn" onClick={onClose}>Cancel</button>
        <button type="button" className="btn-p" onClick={() => onSave(Object.fromEntries(LANES.map(([k]) => [k, { name: l[k].name.trim() || undefined, hidden: l[k].hidden || undefined }])))}>Save lanes</button>
      </div>
    </Modal>
  );
}
