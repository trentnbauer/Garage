// Guided New task: Type → Details → Plan (to-do) or Log (already done). Desktop is a centred dialog, phone a bottom sheet.
import { type CSSProperties, type ReactNode, useEffect, useState } from 'react';
import type { Nav } from '../App.tsx';
import { cardForm, logForm, newCardForm, saveCard, saveRecord } from '../lib/actions.ts';
import { AREAS, type Calc, type Col, COLS, DRIVE, type Drive, type Garage, type Lane, PRIO, type Task, TCOL, tint, type User, OPEN } from '../lib/model.ts';
import { type Store, usePersisted } from '../lib/store.ts';
import { LANES, laneName } from '../screens/Lanes.tsx';
import { Icon, type IconName } from './icons.tsx';

const ICON: Record<Lane, IconName> = { maintenance: 'repeat', repairs: 'wrench', mods: 'sparkle' };
const EX: Record<Lane, string> = { maintenance: 'Oil, fluids, tyres, checks', repairs: 'Leaks, noises, faults', mods: 'Wheels, suspension, interior' };
const PH: Record<Lane, string> = { maintenance: 'Oil and filter change', repairs: 'Clutch slipping in 3rd', mods: 'Lowering springs' };
// Suggestion chips: [title, area, colour].
const SUGG: Record<'repairs' | 'mods', [string, string, string][]> = {
  repairs: [['Check engine light', 'Electrical', '#f2685f'], ['Oil leak', 'Engine', '#f2685f'], ['Squealing brakes', 'Brakes', '#f2685f'], ["Won't start", 'Electrical', '#e8b04b']],
  mods: [['Lowering springs', 'Suspension & steering', '#5b84ff'], ['New wheels', 'Wheels & tyres', '#5b84ff'], ['Seat covers', 'Interior', '#b48cff'], ['Window tint', 'Paint, body & rust', '#e8935b']],
};
const DRV: [Drive, string, string, string][] = [['N/A', 'Yes', 'Yes', 'No limits'], ['Around the block', 'Around town', 'Town only', 'Short trips / no highway'], ['Moving in garage', 'No', 'Not safe', 'Not road-safe']];
const START = COLS.filter(c => c[0] !== 'done');

type W = { step: 1 | 2 | 3; lane: Lane | null; done: boolean | null; title: string; area: string; scheduleId?: string; chip?: string; symptom: string; budget: string; drive: Drive;
  priority: Task['priority']; col: Col; assignee: string; due: string; labour: string; doneDate: string; odo: string };

export function NewTask({ vid, calc, store, me, nav, narrow, close }: { vid: string; calc: Calc; store: Store; me: User; nav: Nav; narrow: boolean; close: () => void }) {
  const g = calc.g, car = g.vehicles.find(v => v.id === vid)!, odoNow = calc.stats(car).odo;
  const [views] = usePersisted<Record<string, { tab?: Lane | 'all' }>>('garage-todo-view', {});
  const t0 = views[vid]?.tab;
  const [w, setW] = useState<W>({ step: 1, lane: t0 && t0 !== 'all' ? t0 : null, done: null, title: '', area: 'General', symptom: '', budget: '', drive: 'N/A', priority: 'Medium', col: 'backlog', assignee: me.id, due: '', labour: '', doneDate: '', odo: '' });
  const up = (p: Partial<W>) => setW(x => ({ ...x, ...p }));
  // A tap outside closes only before anything is typed, so a stray tap doesn't lose a half-made task.
  const outside = () => { if (w.step === 1 && !w.title.trim()) close(); };
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); }; window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [close]);

  const lanes = LANES.filter(([k]) => !car.lanes?.[k]?.hidden);
  const laneC = w.lane ? LANES.find(l => l[0] === w.lane)![3] : '#8d9099';
  const users = g.users.filter(x => !x.removed);
  const rems = calc.activeRems(car, odoNow);
  const ok = w.step === 1 ? !!w.lane && w.done !== null : w.step === 2 ? !!w.title.trim() : true;
  const next = () => { if (ok) up({ step: (w.step + 1) as 2 | 3 }); };
  const back = () => up({ step: (w.step - 1) as 1 | 2 });

  const submit = (open: boolean) => {
    if (!w.lane || !w.title.trim()) return;
    const T = calc.TODAY, b = g.boards[vid];
    // A due schedule may already have its card on the board (raised when it came due): use that one instead of adding a second.
    const hit = w.scheduleId ? OPEN.flatMap(k => b[k].map((c, i) => ({ c, k, i }))).find(x => x.c.scheduleId === w.scheduleId) : undefined;
    const note = w.lane === 'mods' ? [w.symptom.trim(), w.budget.trim() ? 'Budget ' + calc.money(+w.budget.replace(/[^\d.]/g, '') || 0) : ''].filter(Boolean).join(' · ') : w.symptom.trim();
    const fields = { title: w.title.trim(), lane: w.lane, type: w.area, priority: w.priority, drive: w.lane === 'repairs' ? w.drive : 'N/A' as Drive, assignee: w.done ? '' : w.assignee, due: w.done ? '' : w.due, labour: w.done ? '' : w.labour };
    const base = hit ? { ...cardForm(hit.c, hit.k, hit.i), ...fields, note: note || cardForm(hit.c, hit.k, hit.i).note } : { ...newCardForm('backlog'), ...fields, note };
    const col: Col = w.done ? hit?.k || 'backlog' : w.col;
    let g2: Garage = saveCard(g, vid, { ...base, col }, me.id, T);
    const id = base.id || base.pid!;
    if (w.scheduleId && !hit) g2 = { ...g2, boards: { ...g2.boards, [vid]: { ...g2.boards[vid], [col]: g2.boards[vid][col].map(c => (c.id === id ? { ...c, scheduleId: w.scheduleId } : c)) } } };
    if (w.done) {
      // Logging through History moves the card to Done and rolls a linked reminder forward.
      const t = g2.boards[vid][col].find(c => c.id === id)!;
      const lf = logForm(g2, vid, t, odoNow, T); // the job is done, so its schedule's checklist is too
      const r = saveRecord(g2, vid, { ...lf, checks: lf.checks?.map(x => ({ ...x, done: true, state: x.state === 'fail' ? x.state : undefined })), result: undefined, date: w.doneDate || T, odo: w.odo || String(odoNow) }, me.id, T);
      if ('g' in r) g2 = r.g;
    }
    store.update(() => g2);
    close();
    if (open) { const k: Col = w.done ? 'done' : col, i = g2.boards[vid][k].findIndex(c => c.id === id); if (i > -1) nav.open({ kind: 'card', vid, form: cardForm(g2.boards[vid][k][i], k, i) }); }
  };

  // ---------- bits ----------
  const pill = (h: number): CSSProperties => ({ height: h, padding: `0 ${narrow ? 14 : 12}px`, borderRadius: 999, fontSize: narrow || h > 30 ? 13 : 12, display: 'inline-flex', alignItems: 'center', gap: 6, border: '1px solid var(--line2)', background: 'transparent', color: 'var(--mut)' });
  const seg = (on: boolean, c?: string): CSSProperties => ({ flex: 1, minWidth: 0, height: 44, borderRadius: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, fontSize: 14, border: `1px solid ${on ? c || 'var(--acc)' : 'var(--line2)'}`, background: on ? tint(c || '#5b84ff', '22') : 'transparent', color: on ? 'var(--fg)' : 'var(--mut)' });
  // Plain functions, not components, so inputs inside them keep focus between renders.
  const lbl = (t: string) => <span className="label">{t}</span>;
  const fld = (label: string, input: ReactNode) => <label style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}><span className="label">{label}</span>{input}</label>;
  const help = (t: string) => <span style={{ fontSize: 12, color: 'var(--mut)' }}>{t}</span>;

  const doneSeg = (
    <div style={{ display: 'flex', gap: 4, padding: 3, borderRadius: 12, background: 'var(--card2)' }}>
      {([[false, 'Still to do'], [true, narrow ? 'Already done' : 'Already done — log it']] as const).map(([d, t]) => {
        const on = w.done === d;
        return <button key={t} type="button" className="plain" aria-pressed={on} onClick={() => up({ done: d })} style={{ flex: 1, height: narrow ? 40 : 36, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 9, fontSize: narrow ? 14 : 13, fontWeight: 600, background: on ? (d ? 'var(--up)' : 'var(--acc)') : 'transparent', color: on ? (d ? '#0b0b0b' : 'var(--accfg)') : 'var(--mut)' }}>{t}</button>;
      })}
    </div>
  );

  const step1 = narrow ? <>
    {doneSeg}
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {lanes.map(([k, , , c]) => { const on = w.lane === k; return (
        <button key={k} type="button" className="plain" aria-pressed={on} onClick={() => setW(x => ({ ...x, lane: k, chip: undefined, scheduleId: undefined, step: x.done === null ? 1 : 2 }))} style={{ minHeight: 76, borderRadius: 20, padding: '14px 16px', display: 'flex', alignItems: 'center', gap: 14, textAlign: 'left', background: 'var(--card2)', border: `2px solid ${on ? c : 'transparent'}`, color: 'var(--fg)' }}>
          <Icon n={ICON[k]} s={26} style={on ? { color: c } : undefined} /><span><span style={{ display: 'block', fontWeight: 700, fontSize: 16 }}>{laneName(car, k)}</span><span style={{ display: 'block', fontSize: 12, opacity: 0.75 }}>{EX[k]}</span></span>
        </button>); })}
    </div>
  </> : <>
    {lbl('Is it done yet?')}
    {doneSeg}
    {w.done !== null && help(w.done ? 'Skips the board — saves straight to service history and completes any linked reminder.' : 'Goes on the To-do board. You can log it as done later.')}
    <div style={{ fontSize: 16, fontWeight: 600 }}>What kind of job is it?</div>
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {lanes.map(([k, , desc, c]) => { const on = w.lane === k, bc = on ? c : 'var(--line2)'; return (
        <button key={k} type="button" className="plain" aria-pressed={on} onClick={() => setW(x => ({ ...x, lane: k, ...(x.lane !== k ? { chip: undefined, scheduleId: undefined } : {}) }))} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '14px 16px', borderRadius: 14, border: `2px solid ${bc}`, background: 'transparent', textAlign: 'left' }}>
          <span style={{ width: 40, height: 40, borderRadius: '50%', flex: 'none', background: tint(c, '22'), color: c, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon n={ICON[k]} s={20} /></span>
          <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: 'block', fontSize: 15, fontWeight: 600 }}>{laneName(car, k)}</span><span style={{ display: 'block', fontSize: 13, color: 'var(--mut)' }}>{desc} · {EX[k]}</span></span>
          <span style={{ width: 22, height: 22, borderRadius: '50%', flex: 'none', border: `2px solid ${bc}`, background: on ? c : 'transparent', color: '#0b0b0b', display: 'flex', alignItems: 'center', justifyContent: 'center', boxSizing: 'border-box' }}>{on && <Icon n="check" s={12} w={3} />}</span>
        </button>); })}
    </div>
  </>;

  const chips: { key: string; title: string; area: string; c: string; meta?: string; sid?: string }[] = w.lane === 'maintenance'
    ? rems.map(({ r, i }) => ({ key: r.id, title: r.title, area: AREAS.includes(r.title) ? r.title : areaFor(r.title), c: i.color, meta: i.rank === 0 ? 'Overdue' : i.short, sid: r.id }))
    : w.lane ? SUGG[w.lane].map(([t, a, c]) => ({ key: t, title: t, area: a, c })) : [];
  const step2 = <>
    {!narrow && lbl(w.done ? 'What did you do?' : 'What needs doing?')}
    <input className="field" autoFocus aria-label={w.done ? 'What did you do?' : 'What needs doing?'} placeholder={w.lane ? PH[w.lane] : ''} maxLength={60} value={w.title} onChange={e => up({ title: e.target.value })} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); next(); } }} style={{ height: 48, fontSize: 15 }} />
    {chips.length > 0 && <>
      {!narrow && lbl(w.lane === 'maintenance' ? 'Due on this car — tap one' : w.lane === 'mods' ? 'Ideas' : 'Common')}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {chips.map(s => { const on = w.chip === s.key; return (
          <button key={s.key} type="button" className="plain" aria-pressed={on} onClick={() => up(on ? { chip: undefined, scheduleId: undefined, title: '' } : { chip: s.key, scheduleId: s.sid, title: s.title.slice(0, 60), area: s.area })} style={{ ...pill(narrow ? 36 : 30), fontWeight: 600, color: 'var(--fg)', ...(on ? { borderColor: 'var(--acc)', background: 'var(--accs)' } : {}) }}>
            <span style={{ width: 7, height: 7, borderRadius: '50%', background: s.c }} />{s.title}{s.meta && <span style={{ color: 'var(--mut)', fontWeight: 400 }}>{s.meta}</span>}
          </button>); })}
      </div>
    </>}
    {lbl('Area')}
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{AREAS.map(a => <button key={a} type="button" className="plain" aria-pressed={w.area === a} onClick={() => up({ area: a })} style={{ ...pill(narrow ? 36 : 32), ...(w.area === a ? { borderColor: TCOL[a] || '#a3a6ad', background: tint(TCOL[a] || '#a3a6ad', '22'), color: TCOL[a] || '#a3a6ad' } : {}) }}>{a}</button>)}</div>
    {w.lane === 'maintenance' && !narrow && chips.length > 0 && help('Picking a due schedule links it — finishing the task rolls the reminder forward.')}
    {w.lane === 'repairs' && <>
      {!narrow && <>{lbl("What's happening?")}
      <textarea className="field" aria-label="What's happening?" placeholder="When it happens, noises, warning lights…" value={w.symptom} onChange={e => up({ symptom: e.target.value })} style={{ minHeight: 72, padding: '10px 12px', lineHeight: 1.5, resize: 'vertical' }} /></>}
      {lbl('Can it still be driven?')}
      <div style={{ display: 'flex', gap: 8 }}>
        {DRV.map(([d, t, ts, sub]) => { const on = w.drive === d, c = DRIVE[d].color; return (
          <button key={d} type="button" className="plain" aria-pressed={on} onClick={() => up({ drive: d })} style={{ flex: 1, minWidth: 0, minHeight: narrow ? 44 : 52, borderRadius: 12, border: `1px solid ${on ? c : 'var(--line2)'}`, background: on ? tint(c, '22') : 'transparent', color: on ? 'var(--fg)' : 'var(--mut)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2, fontSize: 13 }}>
            <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}><span style={{ width: 6, height: 6, borderRadius: '50%', background: c }} />{narrow ? ts : t}</span>
            {!narrow && <span style={{ fontSize: 11, color: 'var(--mut)' }}>{sub}</span>}
          </button>); })}
      </div>
    </>}
    {w.lane === 'mods' && !narrow && <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,2fr)', gap: 12 }}>
      {fld('Budget', <input className="field mono" inputMode="decimal" placeholder="$0" value={w.budget} onChange={e => up({ budget: e.target.value })} />)}
      {fld('The idea', <input className="field" placeholder="Look you're after, links, inspiration" value={w.symptom} onChange={e => up({ symptom: e.target.value })} />)}
    </div>}
  </>;

  const colName = START.find(c => c[0] === w.col)![1];
  const preview = <>
    {!narrow && lbl('Preview')}
    {!narrow && <div className="task" style={{ cursor: 'default' }}>
      <span className="label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span style={{ width: 6, height: 6, borderRadius: '50%', background: laneC }} />{w.lane && laneName(car, w.lane)} · {w.done ? 'Done' : colName}</span>
      <span style={{ fontSize: 14, fontWeight: 600 }}>{w.title.trim()}</span>
      <span style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 11 }}>
        <span className="pill" style={{ background: tint(TCOL[w.area] || '#a3a6ad', '22'), color: TCOL[w.area] || '#a3a6ad' }}>{w.area}</span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 4, color: 'var(--mut)' }}><span style={{ width: 7, height: 7, borderRadius: 2, background: PRIO[w.priority] }} />{w.priority}</span>
        {w.lane === 'repairs' && DRIVE[w.drive].rank > 0 && <span style={{ color: DRIVE[w.drive].color }}>⚠ {DRIVE[w.drive].label || w.drive} only</span>}
      </span>
    </div>}
  </>;
  const step3 = w.done ? <>
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: 12 }}>
      {fld('Date done', <input className="field" type="date" max={calc.TODAY} value={w.doneDate} onChange={e => up({ doneDate: e.target.value })} />)}
      {fld(`Odometer (${calc.u})`, <input className="field mono" type="number" inputMode="numeric" placeholder={String(odoNow)} value={w.odo} onChange={e => up({ odo: e.target.value })} />)}
    </div>
    {preview}
    {help('Saves to History. Linked reminders roll forward.')}
  </> : <>
    {lbl('Priority')}
    <div style={{ display: 'flex', gap: 8 }}>{(['High', 'Medium', 'Low'] as const).map(p => <button key={p} type="button" className="plain" aria-pressed={w.priority === p} onClick={() => up({ priority: p })} style={seg(w.priority === p)}><span style={{ width: 8, height: 8, borderRadius: 2, background: PRIO[p] }} />{p}</button>)}</div>
    {lbl('Start it in')}
    <div style={{ display: 'flex', flexDirection: narrow ? 'column' : 'row', gap: 8 }}>{START.map(([k, t, c]) => { const on = w.col === k; return <button key={k} type="button" className="plain" aria-pressed={on} onClick={() => up({ col: k })} style={{ ...seg(on, k === 'backlog' ? 'var(--acc)' : c), ...(k === 'backlog' && on ? { background: 'var(--accs)' } : {}), ...(narrow ? { flex: 'none', justifyContent: 'flex-start', padding: '0 14px' } : {}) }}><span style={{ width: 7, height: 7, borderRadius: '50%', background: c }} />{t}</button>; })}</div>
    {!narrow && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,minmax(0,1fr))', gap: 12 }}>
      {fld('Assign to', <select className="field" value={w.assignee} onChange={e => up({ assignee: e.target.value })} style={{ padding: '0 10px' }}><option value="">Nobody</option>{users.map(u => <option key={u.id} value={u.id}>{u.id === me.id ? 'You' : u.name}</option>)}</select>)}
      {fld('Due by', <input className="field" type="date" value={w.due} onChange={e => up({ due: e.target.value })} />)}
      {fld('Labour est.', <input className="field mono" type="number" inputMode="decimal" min={0} placeholder="0" value={w.labour} onChange={e => up({ labour: e.target.value })} />)}
    </div>}
    {preview}
    {help(`Goes into ${colName}. Open it to add parts, photos and diagnosis.`)}
  </>;

  const body = w.step === 1 ? step1 : w.step === 2 ? step2 : step3;
  const primary = w.step < 3 ? <>Continue{!narrow && <Icon n="arrow" s={14} />}</> : <>{w.done ? 'Log it' : 'Add task'}{!narrow && <Icon n="check" s={14} />}</>;
  const pBtn = <button type="button" className="btn-p" disabled={!ok} onClick={() => (w.step < 3 ? next() : submit(false))} style={{ height: narrow ? 48 : 40, padding: '0 20px', justifyContent: 'center', ...(narrow ? { flex: 1 } : {}), ...(ok ? {} : { background: 'var(--card2)', color: 'var(--mut)', cursor: 'default' }) }}>{primary}</button>;
  const btn = (label: string, fn: () => void) => <button type="button" className="btn" onClick={fn} style={{ height: narrow ? 48 : 40, padding: '0 18px', fontSize: 14, justifyContent: 'center', boxSizing: 'border-box', ...(narrow ? { flex: 1 } : {}) }}>{label}</button>;
  const STEP = ['Type', 'Details', w.done ? 'Log' : 'Plan'][w.step - 1];
  const bars = (n: number, wd?: number) => Array.from({ length: 3 }, (_, i) => <span key={i} style={{ flex: wd ? 'none' : 1, width: wd, height: wd ? 4 : 3, borderRadius: 2, background: i < n ? 'var(--acc)' : 'var(--line2)' }} />);

  if (narrow) return (
    <div onClick={outside} style={{ position: 'fixed', inset: 0, zIndex: 50, background: 'rgba(0,0,0,.6)', display: 'flex', alignItems: 'flex-end' }}>
      <div role="dialog" aria-modal="true" aria-label="New task" onClick={e => e.stopPropagation()} style={{ width: '100%', height: 'min(640px,94vh)', overflow: 'auto', background: 'var(--card)', borderTop: '1px solid var(--line2)', borderRadius: '22px 22px 0 0', padding: '10px 18px 0', display: 'flex', flexDirection: 'column', gap: 12, boxSizing: 'border-box' }}>
        <span aria-hidden="true" style={{ alignSelf: 'center', width: 36, height: 4, borderRadius: 2, background: 'var(--line2)', flex: 'none' }} />
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <span style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 24 }}>{w.step === 1 ? 'New task' : w.step === 2 ? laneName(car, w.lane!) : w.done ? 'Log it' : 'Plan it'}</span>
          <span aria-label={`Step ${w.step} of 3`} style={{ display: 'flex', gap: 4 }}>{bars(w.step, 18)}</span>
        </div>
        {body}
        <div style={{ display: 'flex', gap: 10, position: 'sticky', bottom: 0, marginTop: 'auto', margin: 'auto -18px 0', padding: '12px 18px calc(18px + env(safe-area-inset-bottom))', background: 'var(--card)', zIndex: 3 }}>
          {w.step === 1 ? btn('Cancel', close) : btn('Back', back)}
          {pBtn}
        </div>
      </div>
    </div>
  );
  return (
    <div onClick={outside} style={{ position: 'fixed', inset: 0, zIndex: 50, background: 'rgba(0,0,0,.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div role="dialog" aria-modal="true" aria-label="New task" onClick={e => e.stopPropagation()} style={{ width: 'min(640px,100%)', height: 'min(720px,90vh)', overflow: 'auto', background: 'var(--card)', border: '1px solid var(--line2)', borderRadius: 22, padding: 22, display: 'flex', flexDirection: 'column', gap: 16, boxShadow: '0 24px 60px rgba(0,0,0,.5)', boxSizing: 'border-box' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}><span style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 24 }}>New task</span><span style={{ fontSize: 12, color: 'var(--mut)' }}>{[car.nickname || car.model, car.plate].filter(Boolean).join(' · ')}</span></div>
          <button type="button" className="plain icon-btn" onClick={close} title="Close" aria-label="Close"><Icon n="x" /></button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', gap: 6 }}>{bars(w.step)}</div>
          <span className="label">Step {w.step} of 3 · {STEP}</span>
        </div>
        {body}
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', position: 'sticky', bottom: -22, margin: 'auto -22px -22px', padding: '14px 22px', background: 'var(--card)', borderTop: '1px solid var(--line)', zIndex: 3 }}>
          {btn('Cancel', close)}
          <span style={{ flex: 1 }} />
          {w.step > 1 && btn('Back', back)}
          {w.step === 3 && btn(w.done ? 'Log and open' : 'Add and open', () => submit(true))}
          {pBtn}
        </div>
      </div>
    </div>
  );
}

// shortcut: keyword match from a schedule's title to an area; falls back to General.
const AREA_KW: [RegExp, string][] = [[/brake/i, 'Brakes'], [/tyre|tire|wheel|rotat|align/i, 'Wheels & tyres'], [/coolant|radiator|thermostat/i, 'Cooling'], [/oil|filter|spark|belt|engine/i, 'Engine'], [/fuel|intake|air filter/i, 'Fuel & intake'], [/clutch|gearbox|diff|transmission/i, 'Drivetrain'], [/batter|light|electr/i, 'Electrical'], [/exhaust/i, 'Exhaust'], [/suspension|steer|shock/i, 'Suspension & steering']];
const areaFor = (t: string) => AREA_KW.find(([re]) => re.test(t))?.[1] || 'General';
