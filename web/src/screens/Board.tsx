import { type DragEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { type Col, COLS, days, DRIVE, fdate, moveCard, type Part, PRIO, type Task, TCOL, tint } from '../lib/model.ts';
import { usePersisted } from '../lib/store.ts';
import { Seg, Toggle } from './Settings.tsx';
import { Icon } from '../ui/icons.tsx';
import { cardForm, newCardForm } from '../lib/actions.ts';
import { blankRecord } from '../ui/Dialogs.tsx';
import type { Tab } from './Car.tsx';

const TYPES = ['Upgrade', 'Repair', 'Maintenance', 'Bodywork', 'Electrical', 'Interior'];
type Filter = { q: string; prio: string[]; types: string[]; who: string[]; limits: boolean; parts: 'any' | 'needed' | 'ready'; target: boolean };
const F0: Filter = { q: '', prio: [], types: [], who: [], limits: false, parts: 'any', target: false };
const tog = (l: string[], x: string) => (l.includes(x) ? l.filter(y => y !== x) : [...l, x]);
const divider = <span style={{ width: 1, height: 20, background: 'var(--line2)', margin: '0 4px', flex: 'none' }} />;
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
  const move = (id: string, col: Col, idx: number) => store.update(g2 => moveCard(g2, car.id, id, col, idx, me.id, T));
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    if (drag && drop) { const m = visIdx[drop.col]; const idx = drop.idx < m.length ? m[drop.idx] : m.length ? m[m.length - 1] + 1 : 0; move(drag.id, drop.col, idx); }
    setDrag(null); setDrop(null);
  };

  const open = [...board.backlog, ...board.parts, ...board.progress];
  const total = open.length + board.done.length, shownN = COLS.reduce((a, [k]) => a + board[k].filter(match).length, 0);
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
    ...(fl.q ? [['q', `“${fl.q}”`, () => setF({ q: '' })] as [string, ReactNode, () => void]] : []),
  ];
  const colsShown = COLS.filter(([k]) => set.showDoneCol !== false || k !== 'done');
  const gridCols = colsShown.map(([k]) => (vis(k).length || board[k].length || (drag && drop && drop.col === k) ? 'minmax(240px,1fr)' : 'minmax(170px,.55fr)')).join(' ');
  const line = <div style={{ height: 3, margin: '-5.5px 4px', borderRadius: 2, background: 'var(--acc)' }} />;

  return <>
    <div ref={wrap} style={{ display: 'contents' }} />
    {compact ? (
      <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', fontSize: 13, color: 'var(--mut)' }}>
        <button type="button" className="plain" aria-expanded={panel} onClick={() => setPanel(!panel)} style={{ height: 34, padding: '0 14px', borderRadius: 999, border: `1px solid ${on || panel ? 'var(--acc)' : 'var(--line2)'}`, background: on || panel ? 'var(--card2)' : 'transparent', display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 500, color: 'var(--fg)' }}>
          <Icon n="filter" s={14} />Filter{pills.length > 0 && <span className="mono" style={{ fontSize: 11, padding: '1px 7px', borderRadius: 999, background: 'var(--acc)', color: 'var(--accfg)' }}>{pills.length}</span>}
        </button>
        {pills.map(([k, label, rm, col]) => (
          <span key={k} style={{ height: 30, padding: '0 6px 0 12px', borderRadius: 999, fontSize: 12, display: 'flex', alignItems: 'center', gap: 6, background: col ? tint(col, '22') : 'var(--accs)', color: col || 'var(--fg)' }}>
            {label}<button type="button" className="plain" onClick={rm} aria-label="Remove filter" style={{ width: 20, height: 20, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: col ? undefined : 'var(--mut)' }}><Icon n="x" s={12} w={2.4} /></button>
          </span>
        ))}
        {on && <button type="button" className="link" onClick={() => setF(F0)}>Clear all</button>}
        <span style={{ marginLeft: 'auto' }}>Remaining <b className="mono" style={{ color: 'var(--fg)', fontWeight: 500 }}>{on ? remShown : remaining}</b>{on ? <> of {remaining} · showing <b className="mono" style={{ color: 'var(--fg)', fontWeight: 500 }}>{shownN} of {total}</b></> : <> · Done <b className="mono" style={{ color: 'var(--fg)', fontWeight: 500 }}>{board.done.length} of {total}</b></>}</span>
        {panel && <>
          <div className="scrim" onClick={() => setPanel(false)} />
          <div style={{ position: 'absolute', left: 0, top: 42, zIndex: 41, width: 'min(380px, 100%)', background: 'var(--card)', border: '1px solid var(--line2)', borderRadius: 14, padding: 14, boxShadow: '0 16px 40px rgba(0,0,0,.5)', display: 'flex', flexDirection: 'column', gap: 14, color: 'var(--fg)' }}>
            {search('100%', 36, 'Search titles and notes', 10)}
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
    ) : <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap', fontSize: 13, color: 'var(--mut)' }}>
        <span>Remaining <b className="mono" style={{ color: 'var(--fg)', fontWeight: 500 }}>{remaining}</b></span>
        <span>Done <b className="mono" style={{ color: 'var(--fg)', fontWeight: 500 }}>{board.done.length} of {total}</b></span>
        <span style={{ marginLeft: 'auto' }}>Drag between columns · drop on a header to send to the top · moving to Done adds it to service history</span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>Show Done<Toggle on={g.settings.showDoneCol !== false} label="Show Done column" onClick={() => store.update(g2 => ({ ...g2, settings: { ...g2.settings, showDoneCol: g2.settings.showDoneCol === false } }))} /></span>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        {search(200, 34, 'Search tasks', 999)}
        {divider}<span className="label">Priority</span>
        {['High', 'Medium', 'Low'].map(x => <button key={x} type="button" className="plain to-fg" aria-pressed={fl.prio.includes(x)} onClick={() => setF({ prio: tog(fl.prio, x) })} style={chip(fl.prio.includes(x))}><span style={{ width: 6, height: 6, borderRadius: '50%', background: PRIO[x] }} />{x}</button>)}
        {divider}<span className="label">Type</span>
        {TYPES.map(t => <button key={t} type="button" className="plain to-fg" aria-pressed={fl.types.includes(t)} onClick={() => setF({ types: tog(fl.types, t) })} style={chip(fl.types.includes(t), typeCol(t))}>{t}</button>)}
        {divider}
        {people.map(u => { const sel = fl.who.includes(u.id); return <button key={u.id} type="button" className="plain dim" title={u.name} aria-label={'Assigned to ' + u.name} aria-pressed={sel} onClick={() => setF({ who: tog(fl.who, u.id) })} style={{ borderRadius: '50%', opacity: sel ? 1 : 0.45, boxShadow: sel ? '0 0 0 2px var(--frame), 0 0 0 4px var(--fg)' : 'none' }}>{av(u, 26)}</button>; })}
        <button type="button" className="plain to-fg" aria-pressed={fl.limits} onClick={() => setF({ limits: !fl.limits })} style={{ ...chip(fl.limits, '#e8b04b'), marginLeft: 4 }}><Icon n="alert" s={13} w={2.2} />Limits driving</button>
        <span className="mono" style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--mut)' }}>Showing {shownN} of {total}</span>
        {on && <button type="button" className="link" onClick={() => setF(F0)}>Clear</button>}
      </div>
    </>}
    <div style={{ flex: '1 0 auto', display: 'grid', gridTemplateColumns: gridCols, gap: 12, overflowX: 'auto', maxWidth: '100%', paddingBottom: 6, alignItems: 'stretch' }}>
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
                const notes = (cd.activity || []).filter(a => a.kind === 'note').length, drive = cd.drive && cd.drive !== 'N/A' && col !== 'done' ? DRIVE[cd.drive] : null;
                const by = g.users.find(u => u.id === cd.assignee);
                return <div key={cd.id} style={{ display: 'contents' }}>
                  {showAt(col, i) && line}
                  <div className="task" draggable role="button" tabIndex={0} aria-label={cd.title} onClick={() => nav.open({ kind: 'card', vid: car.id, form: cardForm(cd, col, board[col].indexOf(cd)) })} onKeyDown={e => e.key === 'Enter' && nav.open({ kind: 'card', vid: car.id, form: cardForm(cd, col, board[col].indexOf(cd)) })}
                    onDragStart={e => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', cd.id); setTimeout(() => setDrag({ id: cd.id, col }), 0); }}
                    onDragEnd={() => { setDrag(null); setDrop(null); }}
                    onDragOver={e => { if (!drag) return; const r = e.currentTarget.getBoundingClientRect(); over(col, e.clientY < r.top + r.height / 2 ? i : i + 1)(e); }}
                    style={{ opacity: drag?.id === cd.id ? 0.35 : 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 999, background: tint(TCOL[cd.type] || '#8d9099', '22'), color: TCOL[cd.type] || '#8d9099' }}>{cd.type}</span>
                      {drive && <span title="Drivability until fixed" style={{ fontSize: 11, padding: '2px 8px', borderRadius: 999, background: tint(drive.color, '22'), color: drive.color }}>{drive.label || cd.drive}</span>}
                      <span style={{ flex: 1 }} />
                      {i > 0 && <button className="plain task-top" onClick={e => { e.stopPropagation(); move(cd.id, col, 0); }} title="Move to top" aria-label="Move to top" style={{ width: 24, height: 24, borderRadius: 7, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--mut)' }}><Icon n="totop" s={14} /></button>}
                    </div>
                    <div style={{ fontWeight: 500, fontSize: 14, lineHeight: 1.35, textDecoration: col === 'done' ? 'line-through' : 'none', color: col === 'done' ? 'var(--mut)' : 'var(--fg)' }}>{cd.title}</div>
                    {cd.note && !set.compact && <div style={{ fontSize: 12, color: 'var(--mut)', lineHeight: 1.4 }}>{cd.note}</div>}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 }}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: 5, color: 'var(--mut)' }}><span style={{ width: 6, height: 6, borderRadius: '50%', background: PRIO[cd.priority] }} />{cd.priority}</span>
                      <span className="mono">{cd.est ? calc.money(cd.est) : ''}</span>
                      {cd.due && col !== 'done' && <span title="Target date" className="mono" style={{ color: cd.due < T ? 'var(--down)' : 'var(--mut)' }}>{fdate(cd.due).replace(/,? \d{4}$/, '')}</span>}
                      {!!cd.photos?.length && <span title="Photos" className="mono" style={{ display: 'flex', alignItems: 'center', gap: 3, color: 'var(--mut)' }}><Icon n="camera" s={12} />{cd.photos.length}</span>}
                      {notes > 0 && <span title="Updates" className="mono" style={{ display: 'flex', alignItems: 'center', gap: 3, color: 'var(--mut)' }}><Icon n="chat" s={12} />{notes}</span>}
                      {ps.length > 0 && <span title={`${rd} of ${ps.length} parts in hand`} className="mono" style={{ display: 'flex', alignItems: 'center', gap: 3, color: all ? 'var(--up)' : 'var(--mut)' }}><Icon n="box" s={12} />{all && col !== 'done' ? 'Parts ready' : `${rd}/${ps.length}`}</span>}
                      {by && <span title={'Assigned to ' + by.name} style={{ marginLeft: 'auto', width: 20, height: 20, flex: 'none', borderRadius: '50%', background: by.color, color: '#0d0e10', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, fontWeight: 700 }}>{by.name[0].toUpperCase()}</span>}
                      {col === 'done' && !cd.logged && <button className="plain" onClick={e => { e.stopPropagation(); nav.open({ kind: 'record', vid: car.id, form: blankRecord(calc, car.id, { type: cd.type === 'Repair' ? 'Repair' : cd.type === 'Maintenance' ? 'Service' : 'Upgrade', title: cd.title, cost: String(cd.est || ''), fromCard: cd.id, usedParts: g.parts.filter(p => p.cardId === cd.id && !p.recId).map(p => p.id) }) }); }} style={{ marginLeft: 'auto', color: 'var(--acc)', fontWeight: 500 }}>Log it</button>}
                      {col === 'done' && cd.logged && <span style={{ marginLeft: 'auto', color: 'var(--up)' }}>In history</span>}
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
    </div>
  </>;
}
