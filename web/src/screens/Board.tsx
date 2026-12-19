import { type ReactNode, useEffect, useRef, useState } from 'react';
import { people as peopleOf, AREAS, areaOf, type Col, COLS, days, DRIVE, type Lane, laneOf, moveCard, type Part, PRIO, type Task, TCOL, tint, emptyBoard, isCost, OPEN, taskCounts, tnum, inHand, jobMoney } from '../lib/model.ts';
import { LANES, LaneBoard, type LaneCtx, LaneList, laneName, PhoneLanes, PhoneLaneSwitch, statusOf } from './Lanes.tsx';
import { Modal } from '../ui/Dialog.tsx';
import { usePersisted } from '../lib/store.ts';
import { Seg, Toggle } from './Settings.tsx';
import { Icon } from '../ui/icons.tsx';
import { bulkEdit, logForm, skipCard, snoozeCard } from '../lib/actions.ts';
import { BulkEdit } from '../ui/BulkEdit.tsx';
import type { Tab } from './Car.tsx';
import { tl } from '../lib/i18n.ts';

type Filter = { q: string; prio: string[]; effort: string[]; types: string[]; who: string[]; limits: boolean; parts: 'any' | 'needed' | 'ready'; target: boolean };
const F0: Filter = { q: '', prio: [], effort: [], types: [], who: [], limits: false, parts: 'any', target: false };
const tog = (l: string[], x: string) => (l.includes(x) ? l.filter(y => y !== x) : [...l, x]);
const chip = (on: boolean, color?: string) => ({ height: 30, padding: '0 12px', borderRadius: 999, fontSize: 12, display: 'flex', alignItems: 'center', gap: 6, border: `1px solid ${on ? color || 'var(--acc)' : 'var(--line2)'}`, background: on ? (color ? tint(color, '22') : 'var(--accs)') : 'transparent', color: on ? color || 'var(--fg)' : 'var(--mut)' });
const av = (u: { name: string; color: string }, s: number) => <span style={{ width: s, height: s, flex: 'none', borderRadius: '50%', background: u.color, color: '#0b0b0b', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: s < 24 ? 10 : 11, fontWeight: 700 }}>{u.name[0].toUpperCase()}</span>;

export function Board({ calc, car, nav, store, me, narrow }: Tab & { narrow: boolean }) {
  const g = calc.g, T = calc.TODAY, set = g.settings;
  const board = g.boards[car.id] || emptyBoard();
  const showOld = false; // phone and desktop show recent Done only
  // Filters are remembered per car on this device. The full row (2a) when it fits, else a Filter button and pills (2b).
  const [filters, setFilters] = usePersisted<Record<string, Filter>>('garage-board-filters', {});
  // Search text is for this visit only, so a forgotten search can't hide jobs next time; the other filters are remembered.
  const [q, setQ] = useState('');
  useEffect(() => setQ(''), [car.id]);
  const fl: Filter = { ...F0, ...filters[car.id], q }, setF = ({ q: nq, ...p }: Partial<Filter>) => { if (nq !== undefined) setQ(nq); if (Object.keys(p).length) setFilters(all => ({ ...all, [car.id]: { ...F0, ...all[car.id], ...p, q: '' } })); };
  const on = JSON.stringify(fl) !== JSON.stringify(F0);
  const wrap = useRef<HTMLDivElement>(null), [compact, setCompact] = useState(narrow), [panel, setPanel] = useState(false);
  useEffect(() => { const el = wrap.current?.parentElement; if (!el) return; const ro = new ResizeObserver(() => setCompact(narrow || el.clientWidth < 1000)); ro.observe(el); return () => ro.disconnect(); }, [narrow]);
  const people = peopleOf(g);
  // Board or List and the lane tab, remembered per car on this device.
  const [views, setViews] = usePersisted<Record<string, { view?: 'board' | 'list'; tab?: Lane | 'all' }>>('garage-todo-view', {});
  const vw = views[car.id] || {}, setVw = (p: typeof vw) => setViews(all => ({ ...all, [car.id]: { ...all[car.id], ...p } }));
  const lanes = LANES.map(l => l[0]).filter(l => !car.lanes?.[l]?.hidden), tab = vw.tab && (vw.tab === 'all' || lanes.includes(vw.tab)) ? vw.tab : 'all', list = vw.view === 'list';
  const [bulk, setBulk] = useState(false);
  const [editLanes, setEditLanes] = useState(false), [viewMenu, setViewMenu] = useState(false);

  // Done keeps the three most recent cards plus anything finished within hideDoneDays.
  const hideDays = set.hideDoneDays ?? 7;
  const recDate = (id?: string) => g.records.find(x => x.id === id)?.date;
  const doneAt = (c: typeof board.done[0]) => c.doneAt || recDate(c.autoRec) || '';
  const keep = new Set([...board.done].sort((a, b) => doneAt(b).localeCompare(doneAt(a))).slice(0, 3).map(c => c.id));
  const isOld = (c: typeof board.done[0]) => !keep.has(c.id) && (!doneAt(c) || days(doneAt(c), T) > hideDays);
  const visIdx: Record<Col, number[]> = { backlog: [], next: [], parts: [], progress: [], done: [] };
  const pBy: Record<string, Part[]> = {};
  g.parts.forEach(p => { if (p.cardId && !isCost(p)) (pBy[p.cardId] = pBy[p.cardId] || []).push(p); });
  const ready = (c: Task) => { const ps = pBy[c.id] || []; return ps.length > 0 && inHand(ps).length === ps.length; };
  const match = (c: Task) => (!fl.q || (tnum(c) + ' ' + c.title + ' ' + (c.note || '')).toLowerCase().includes(fl.q.toLowerCase())) && (!fl.prio.length || fl.prio.includes(c.priority)) && (!fl.effort.length || fl.effort.includes(c.effort || 'Unknown')) && (!fl.types.length || fl.types.includes(areaOf(c.type)))
    && (!fl.who.length || fl.who.includes(c.assignee || '')) && (!fl.limits || !!(c.drive && DRIVE[c.drive].rank > 0))
    && (fl.parts === 'any' || (fl.parts === 'ready' ? ready(c) : (pBy[c.id] || []).some(p => !isCost(p) && (p.status === 'Needed' || p.status === 'Ordered')))) && (!fl.target || (!!c.due && days(T, c.due) <= 14));
  // Open columns show High first; the stable sort keeps the dragged order within each priority.
  const pr = (c: Task) => ['High', 'Medium', 'Low'].indexOf(c.priority) >>> 0;
  COLS.forEach(([k]) => { visIdx[k] = board[k].map((_, i) => i).filter(i => (k !== 'done' || showOld || !isOld(board[k][i])) && match(board[k][i])); if (k !== 'done') visIdx[k].sort((a, b) => pr(board[k][a]) - pr(board[k][b])); });
  const vis = (k: Col) => visIdx[k].map(i => board[k][i]);

  // Done goes through Log service; saving it moves the card.
  const move = (id: string, col: Col, idx: number) => {
    const c = col === 'done' && COLS.some(([k]) => k !== 'done' && board[k].some(x => x.id === id)) ? Object.values(board).flat().find(x => x.id === id) : undefined;
    if (c) nav.open({ kind: 'record', vid: car.id, form: logForm(g, car.id, c, calc.stats(car).odo, T) });
    else store.update(g2 => moveCard(g2, car.id, id, col, idx, me.id, T));
  };


  const open = [...board.backlog, ...board.next, ...board.parts, ...board.progress];
  const counts = taskCounts(board);
  const money = jobMoney(g.parts, on ? open.filter(match) : open);
  const typeCol = (t: string) => TCOL[t] || '#c8c8c8';
  const search = (w: number | string, h: number, ph: string, r: number) => (
    <label style={{ height: h, width: w, flex: 'none', borderRadius: r, border: '1px solid var(--line2)', background: 'var(--card2)', padding: '0 12px', display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--mut)' }}>
      <Icon n="search" s={14} style={{ flex: 'none' }} /><input aria-label={ph} placeholder={ph} value={fl.q} onChange={e => setF({ q: e.target.value })} style={{ all: 'unset', flex: 1, minWidth: 0, color: 'var(--fg)' }} />
      {fl.q && <button type="button" className="plain to-fg" aria-label={tl('Clear search')} title={tl('Clear search')} onClick={e => { e.preventDefault(); setF({ q: '' }); }} style={{ flex: 'none', display: 'flex', padding: 2, color: 'var(--mut)' }}><Icon n="x" s={14} /></button>}
    </label>
  );
  const pills: [string, ReactNode, () => void, string?][] = [
    ...fl.types.map(t => [t, tl('Type: {t}', { t: tl(t) }), () => setF({ types: tog(fl.types, t) }), typeCol(t)] as [string, ReactNode, () => void, string]),
    ...fl.prio.map(x => ['p' + x, <><span style={{ width: 6, height: 6, borderRadius: '50%', background: PRIO[x] }} />{tl('Priority: {x}', { x: tl(x) })}</>, () => setF({ prio: tog(fl.prio, x) })] as [string, ReactNode, () => void]),
    ...fl.effort.map(x => ['e' + x, tl('Effort: {x}', { x: tl(x) }), () => setF({ effort: tog(fl.effort, x) })] as [string, ReactNode, () => void]),
    ...fl.who.map(id => ['w' + id, tl('Assigned: {x}', { x: (id === me.id ? tl('Me') : id ? people.find(u => u.id === id)?.name || tl('Someone') : tl('Nobody')) }), () => setF({ who: tog(fl.who, id) })] as [string, ReactNode, () => void]),
    ...(fl.limits ? [['lim', tl('Limits driving'), () => setF({ limits: false }), '#e8b04b'] as [string, ReactNode, () => void, string]] : []),
    ...(fl.parts !== 'any' ? [['parts', tl('Parts: {x}', { x: (fl.parts === 'ready' ? tl('Ready') : tl('Needed')) }), () => setF({ parts: 'any' })] as [string, ReactNode, () => void]] : []),
    ...(fl.target ? [['tgt', tl('Target date'), () => setF({ target: false })] as [string, ReactNode, () => void]] : []),
  ];
  // Do next is optional; it stays visible while it holds cards so they can't go missing.
  const shown = (k: Col) => (k !== 'done' || set.showDoneCol !== false) && (k !== 'next' || !!set.showNextCol || board.next.length > 0);
  // Desktop columns run from what's happening now to what's finished.
  const colsShown = COLS.filter(([k]) => shown(k));
  const setLane = (id: string, lane: Lane) => store.update(g2 => ({ ...g2, boards: { ...g2.boards, [car.id]: Object.fromEntries(Object.entries(g2.boards[car.id]).map(([k, l]) => [k, l.map(t => (t.id === id ? { ...t, lane } : t))])) as typeof board } }));
  const ctx: LaneCtx = { calc, car, nav, T, board, vis, pBy, cols: colsShown.map(c => c[0]), lanes, tab, move, setLane };
  const phone = { ...ctx, cols: (narrow ? COLS.map(c => c[0]).filter(shown) : ctx.cols), setTab: (l: Lane) => setVw({ tab: l }), snooze: (id: string) => store.update(g2 => snoozeCard(g2, car.id, id, me.id, T)), skip: (id: string) => store.update(g2 => skipCard(g2, car.id, id, me.id, T)) };

  return <>
    <div ref={wrap} style={{ display: 'contents' }} />
    {narrow && <PhoneLaneSwitch x={phone} counts={Object.fromEntries(lanes.map(l => { const t = OPEN.flatMap(c => vis(c).filter(x => laneOf(x) === l).map(x => statusOf(ctx, x, c))); return [l, [t.length, t.some(s => s === 'due' || s === 'overdue')]]; })) as Record<Lane, [number, boolean]>} />}
    {/* One toolbar at every width: search, a Filter button for the rest, and removable pills for what's on. */}
    <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', fontSize: 13, color: 'var(--mut)' }}>
      {!narrow && <div role="radiogroup" aria-label={tl('View')} style={{ display: 'flex', gap: 2, padding: 3, borderRadius: 14, border: '1px solid var(--line2)' }}>
        {([['board', tl('Board'), 'board'], ['list', tl('List'), 'notes']] as const).map(([k, l, ic]) => { const on = (k === 'list') === list; return <button key={k} type="button" role="radio" aria-checked={on} className="plain" onClick={() => setVw({ view: k })} style={{ height: 28, padding: '0 10px', borderRadius: 10, display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, background: on ? 'var(--card2)' : 'transparent', color: on ? 'var(--fg)' : 'var(--mut)', boxShadow: on ? 'inset 0 0 0 1px var(--line2)' : undefined }}><Icon n={ic} s={14} />{tl(l)}</button>; })}
      </div>}
      {search(narrow ? 'calc(100% - 46px)' : compact ? 260 : 220, 36, narrow ? tl('Search jobs') : tl('Search jobs and notes'), 999)}
      <button type="button" className="plain" aria-expanded={panel} onClick={() => setPanel(!panel)} style={{ height: 36, padding: '0 14px', borderRadius: 999, border: `1px solid ${pills.length || panel ? 'var(--acc)' : 'var(--line2)'}`, background: pills.length || panel ? 'var(--card2)' : 'transparent', display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 500, color: 'var(--fg)', ...(narrow ? { width: 36, padding: 0, justifyContent: 'center' } : {}) }} aria-label={tl('Filter')}>
        <Icon n="filter" s={14} />{!narrow && tl('Filter')}{pills.length > 0 && <span className="mono" style={{ fontSize: 11, padding: '1px 7px', borderRadius: 999, background: 'var(--acc)', color: 'var(--accfg)' }}>{pills.length}</span>}
      </button>
      {!narrow && list && <button type="button" className="plain" onClick={() => setBulk(true)} style={{ height: 36, padding: '0 14px', borderRadius: 999, border: '1px solid var(--line2)', display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 500, color: 'var(--fg)' }}><Icon n="pencil" s={14} />{tl('Edit several')}</button>}
      {bulk && <BulkEdit jobs={OPEN.flatMap(k => vis(k))} lanes={lanes.map(l => [l, laneName(car, l)])} onClose={() => setBulk(false)} onApply={(ids, p) => store.update(g2 => bulkEdit(g2, car.id, ids, p))} />}
      {pills.map(([k, label, rm, col]) => (
        <span key={k} style={{ height: 30, padding: '0 6px 0 12px', borderRadius: 999, fontSize: 12, display: 'flex', alignItems: 'center', gap: 6, background: col ? tint(col, '22') : 'var(--accs)', color: col || 'var(--fg)' }}>
          {label}<button type="button" className="plain" onClick={rm} aria-label={tl('Remove filter')} style={{ width: 20, height: 20, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: col ? undefined : 'var(--mut)' }}><Icon n="x" s={12} w={2.4} /></button>
        </span>
      ))}
      {pills.length > 1 && <button type="button" className="link" onClick={() => setF(F0)}>{tl('Clear all')}</button>}
      {!narrow && <span style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 10 }}>
        <span style={{ whiteSpace: 'nowrap' }}>{money.spent > 0 && <><b className="mono" style={{ color: 'var(--fg)', fontWeight: 600 }}>{calc.money(money.spent)}</b> {tl('spent ·')} </>}<b className="mono" style={{ color: 'var(--fg)', fontWeight: 600 }}>{calc.money(money.toGo)}</b> {tl('to go ·')} {money.unpriced > 0 && <span style={{ color: 'var(--warn)' }} title={tl('Parts on open jobs with no price yet: not counted in the totals')}>{tl('{n} unpriced', { n: money.unpriced })} · </span>}<b className="mono" style={{ color: 'var(--fg)', fontWeight: 600 }}>{tl('{done} of {total}', { done: counts.done, total: counts.total })}</b> {tl('done')}</span>
        <span style={{ position: 'relative' }}>
          <button type="button" className="plain" aria-label={tl('View options')} title={tl('View options')} aria-expanded={viewMenu} onClick={() => setViewMenu(!viewMenu)} style={{ width: 36, height: 36, borderRadius: '50%', border: '1px solid var(--line2)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--fg)', fontSize: 16, letterSpacing: 1 }}>⋯</button>
          {viewMenu && <>
            <div className="scrim" onClick={() => setViewMenu(false)} />
            <div className="menu" style={{ right: 0, top: 42, width: 250, color: 'var(--fg)' }}>
              <label className="menu-i" style={{ justifyContent: 'space-between' }}>{list ? tl('Show done') : tl('Show Done column')}<Toggle on={set.showDoneCol !== false} label={tl('Show Done column')} onClick={() => store.update(g2 => ({ ...g2, settings: { ...g2.settings, showDoneCol: g2.settings.showDoneCol === false } }))} /></label>
              {!list && <label className="menu-i" style={{ justifyContent: 'space-between' }}>{tl('Show Do next column')}<Toggle on={!!set.showNextCol} label={tl('Show Do next column')} onClick={() => store.update(g2 => ({ ...g2, settings: { ...g2.settings, showNextCol: !g2.settings.showNextCol } }))} /></label>}
              <button type="button" className="menu-i" style={{ borderTop: '1px solid var(--line)', borderRadius: 0, marginTop: 4 }} onClick={() => { setViewMenu(false); setEditLanes(true); }}><Icon n="pencil" s={14} />{tl('Edit lanes')}</button>
            </div>
          </>}
        </span>
      </span>}
        {panel && <>
          <div className="scrim" onClick={() => setPanel(false)} />
          <div style={{ position: 'absolute', left: 0, top: 42, zIndex: 41, width: 'min(380px, 100%)', background: 'var(--card)', border: '1px solid var(--line2)', borderRadius: 14, padding: 14, boxShadow: 'var(--shadow)', display: 'flex', flexDirection: 'column', gap: 14, color: 'var(--fg)' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}><span className="label">{tl('Type')}</span>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{AREAS.map(t => <button key={t} type="button" className="plain" aria-pressed={fl.types.includes(t)} onClick={() => setF({ types: tog(fl.types, t) })} style={{ ...chip(fl.types.includes(t), typeCol(t)), height: 28, padding: '0 10px' }}>{tl(t)}</button>)}</div></div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}><span className="label">{tl('Priority')}</span>
              <div className="seg-full"><Seg value={fl.prio.length === 1 ? fl.prio[0] : 'Any'} opts={[['Any', tl('Any')], ['High', tl('High')], ['Medium', tl('Medium')], ['Low', tl('Low')]]} onPick={x => setF({ prio: x === 'Any' ? [] : [x] })} /></div></div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}><span className="label">{tl('Effort')}</span>
              <div className="seg-full"><Seg value={fl.effort.length === 1 ? fl.effort[0] : 'Any'} opts={[['Any', tl('Any')], ['Low', tl('Low')], ['Medium', tl('Medium')], ['High', tl('High')], ['Unknown', tl('Unknown')]]} onPick={x => setF({ effort: x === 'Any' ? [] : [x] })} /></div></div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}><span className="label">{tl('Assigned to')}</span>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {[...people.filter(u => u.id === me.id), ...people.filter(u => u.id !== me.id)].map(u => <button key={u.id} type="button" className="plain" aria-pressed={fl.who.includes(u.id)} onClick={() => setF({ who: tog(fl.who, u.id) })} style={{ ...chip(fl.who.includes(u.id)), height: 28, padding: '0 10px 0 4px' }}>{av(u, 20)}{u.id === me.id ? tl('Me') : u.name}</button>)}
                <button type="button" className="plain" aria-pressed={fl.who.includes('')} onClick={() => setF({ who: tog(fl.who, '') })} style={{ ...chip(fl.who.includes('')), height: 28, padding: '0 10px' }}>{tl('Nobody')}</button>
              </div></div>
            {([[tl('Limits driving'), tl('Around town or moving in garage'), <Toggle on={fl.limits} label={tl('Limits driving')} onClick={() => setF({ limits: !fl.limits })} />],
              ['Parts', tl('By what’s in hand'), <Seg value={fl.parts} opts={[['any', tl('Any')], ['needed', tl('Needed')], ['ready', tl('Ready')]]} onPick={x => setF({ parts: x })} />],
              [tl('Target date'), tl('Overdue or due in the next 14 days'), <Toggle on={fl.target} label={tl('Target date')} onClick={() => setF({ target: !fl.target })} />]] as [string, string, ReactNode][]).map(([t, h, ctl]) => (
              <div key={t} style={{ display: 'flex', alignItems: 'center', gap: 12, borderTop: '1px solid var(--line)', paddingTop: 10 }}>
                <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 14 }}>{t}</div><div style={{ fontSize: 12, color: 'var(--mut)' }}>{h}</div></div>{ctl}
              </div>
            ))}
          </div>
        </>}
    </div>
    {on && (() => { const all = [...board.backlog, ...board.parts, ...board.progress], hid = all.length - all.filter(match).length; return hid > 0 && (
      <div role="status" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 14px', borderRadius: 12, background: 'var(--accs)', fontSize: 13 }}>
        <Icon n="filter" s={14} style={{ flex: 'none' }} /><span style={{ flex: 1 }}>{tl('{hid} of {length} open job{x} hidden by your {x2}{x3}{x4}.', { hid, length: all.length, x: all.length === 1 ? '' : 's', x2: fl.q ? 'search' : '', x3: fl.q && pills.length ? tl(' and ') : '', x4: pills.length ? 'filters' : '' })}</span>
        <button type="button" className="link" style={{ fontSize: 13 }} onClick={() => setF(F0)}>{tl('Show all')}</button>
      </div>); })()}
    {!narrow && <>
      <div role="tablist" aria-label={tl('Lanes')} style={{ display: 'flex', alignItems: 'center', gap: 4, borderBottom: '1px solid var(--line)', marginTop: -4 }}>
        {(['all', ...lanes] as (Lane | 'all')[]).map(k => {
          const on = tab === k, l = LANES.find(y => y[0] === k), n = OPEN.reduce((a, c) => a + vis(c).filter(t => k === 'all' || laneOf(t) === k).length, 0);
          const due = k === 'maintenance' && (['backlog'] as Col[]).some(c => vis(c).some(t => laneOf(t) === k && ['due', 'overdue'].includes(statusOf(ctx, t, c))));
          return <button key={k} type="button" role="tab" aria-selected={on} className="plain" onClick={() => setVw({ tab: k })} style={{ height: 40, padding: '0 14px', display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, fontWeight: on ? 600 : 400, color: on ? 'var(--fg)' : 'var(--mut)', boxShadow: on ? `inset 0 -2px 0 ${l ? l[3] : 'var(--fg)'}` : undefined }}>
            {l && <span style={{ width: 7, height: 7, borderRadius: '50%', background: l[3] }} />}{k === 'all' ? tl('All') : laneName(car, k)}
            <span className="mono" style={{ fontSize: 11, padding: '1px 7px', borderRadius: 999, background: due ? 'rgba(242,104,95,.18)' : 'var(--card2)', color: due ? 'var(--down)' : 'var(--mut)' }}>{n}</span>
          </button>;
        })}
      </div>
      {list ? <LaneList {...ctx} /> : <LaneBoard {...ctx} />}
      {editLanes && <EditLanes car={car} onClose={() => setEditLanes(false)} onSave={l => { store.update(g2 => ({ ...g2, vehicles: g2.vehicles.map(v => (v.id === car.id ? { ...v, lanes: l } : v)) })); setEditLanes(false); }} />}
    </>}
    {narrow && <PhoneLanes {...phone} />}
  </>;
}

function EditLanes({ car, onClose, onSave }: { car: Tab['car']; onClose: () => void; onSave: (l: NonNullable<Tab['car']['lanes']>) => void }) {
  const [l, setL] = useState(() => Object.fromEntries(LANES.map(([k]) => [k, { name: car.lanes?.[k]?.name || '', hidden: !!car.lanes?.[k]?.hidden }])) as Record<Lane, { name: string; hidden: boolean }>);
  return (
    <Modal title={tl('Edit lanes')} sub={tl('Rename or hide lanes for this car. Jobs in a hidden lane stay saved.')} onClose={onClose} width={460}>
      {LANES.map(([k, def, , color]) => (
        <div key={k} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ width: 8, height: 8, borderRadius: '50%', background: color, flex: 'none' }} />
          <input className="field" aria-label={tl('{def} lane name', { def })} placeholder={def} maxLength={30} value={l[k].name} onChange={e => setL({ ...l, [k]: { ...l[k], name: e.target.value } })} />
          <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--mut)', flex: 'none' }}>{tl('Show')}<Toggle on={!l[k].hidden} label={tl('Show {def}', { def })} onClick={() => setL({ ...l, [k]: { ...l[k], hidden: !l[k].hidden } })} /></span>
        </div>
      ))}
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
        <button type="button" className="btn" onClick={onClose}>{tl('Cancel')}</button>
        <button type="button" className="btn-p" onClick={() => onSave(Object.fromEntries(LANES.map(([k]) => [k, { name: l[k].name.trim() || undefined, hidden: l[k].hidden || undefined }])))}>{tl('Save lanes')}</button>
      </div>
    </Modal>
  );
}
