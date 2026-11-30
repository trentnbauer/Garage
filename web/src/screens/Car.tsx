import { useEffect, useRef, useState } from 'react';
import type { Nav } from '../App.tsx';
import { type Calc, DRIVE, driveLimit, fdate, type Lane, PRIO, type Sec, SECS, type Task, TCOL, tint, type User, type Vehicle } from '../lib/model.ts';
import { type Store, usePersisted } from '../lib/store.ts';
import { LANES } from './Lanes.tsx';
import { AccountMenu } from '../ui/AccountMenu.tsx';
import { Bell } from '../ui/Notifications.tsx';
import { Icon, type IconName } from '../ui/icons.tsx';
import { Overview } from './Overview.tsx';
import { fuelRecord, odoForm } from '../ui/Dialogs.tsx';
import { cardForm, newCardForm, saveCard } from '../lib/actions.ts';
import { Board } from './Board.tsx';
import { History } from './History.tsx';
import { Fuel } from './Fuel.tsx';
import { Reminders } from './Reminders.tsx';
import { Notes } from './Notes.tsx';
import { Details } from './Details.tsx';
import { Specs } from './Specs.tsx';
import { Parts } from './Parts.tsx';
import { Photos } from './Photos.tsx';
import { Manual } from './Manual.tsx';

export type Tab = { calc: Calc; car: Vehicle; nav: Nav; store: Store; me: User; narrow?: boolean };

const NAV: [Sec, string, IconName, string][] = [
  ['overview', 'Overview', 'grid', 'Overview'], ['details', 'Details', 'car', 'Car details'], ['specs', 'Specs', 'ruler', 'Specs'],
  ['board', 'To-do', 'board', 'To-do'], ['photos', 'Photos', 'image', 'Build photos'], ['history', 'History', 'wrench', 'Service history'],
  ['fuel', 'Fuel', 'fuel', 'Fuel log'], ['reminders', 'Reminders', 'bell', 'Reminders'], ['parts', 'Parts', 'box', 'Parts'], ['notes', 'Notes', 'notes', 'Notes'], ['manual', 'Manual', 'book', 'Workshop manual'],
];
// Phone tab strip, in the mock-up's order; Overview is the house icon.
const MTABS: Sec[] = ['overview', 'reminders', 'board', 'specs', 'parts', 'details', 'notes', 'fuel', 'photos', 'history', 'manual'];
const SHORT: Partial<Record<Sec, string>> = { details: 'Details', board: 'To-do', photos: 'Photos', history: 'History', fuel: 'Fuel', manual: 'Manual' };

export function Car({ store, me, calc, car, nav, narrow }: { store: Store; me: User; calc: Calc; car: Vehicle; nav: Nav; narrow: boolean }) {
  const g = calc.g, sec = nav.ui.sec;
  const [scrolled, setScrolled] = useState(false);
  const [carMenu, setCarMenu] = useState(false);
  const st = calc.stats(car);
  const tab: Tab = { calc, car, nav, store, me, narrow };
  const board = g.boards[car.id] || { backlog: [], parts: [], progress: [], done: [] };
  const lim = driveLimit(board);
  const limN = (['backlog', 'parts', 'progress'] as const).reduce((a, k) => a + board[k].filter(c => c.drive && DRIVE[c.drive].rank > 0).length, 0);
  const full = g.settings.fullWidth || narrow;
  // Each section opens at the top rather than where the last one was scrolled to.
  const pane = useRef<HTMLDivElement>(null);
  useEffect(() => { pane.current?.scrollTo(0, 0); }, [sec, car.id]);
  const name = car.nickname || car.model;
  const kicker = [car.year, car.nickname ? `${car.make} ${car.model}` : car.make].filter(Boolean).join(' · ');
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => { strip.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [sec]);

  return (
    <>
      {narrow && <LogFab calc={calc} car={car} nav={nav} store={store} me={me} />}

      <div className="frame" style={{ display: 'flex', overflow: 'clip' }}>
        <nav className="noscroll" aria-label="Car sections" style={{ width: 88, flex: 'none', borderRight: '1px solid var(--line)', display: narrow ? 'none' : 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, padding: '16px 0', height: '100%', overflowY: 'auto', background: 'var(--bg)' }}>
          <button className="plain" onClick={() => nav.go({ view: 'home' })} title="Back to garage" style={{ width: 36, height: 36, borderRadius: 10, background: 'var(--acc)', color: 'var(--accfg)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 14, marginBottom: 14 }}>G</button>
          {NAV.filter(([k]) => k !== 'manual' || (car.manuals || []).length).map(([k, label, ic, title]) => (
            <button key={k} className={'nav-i' + (sec === k ? ' on' : '')} onClick={() => nav.go({ sec: k })} title={title} aria-current={sec === k ? 'page' : undefined}>
              <Icon n={ic} s={k === 'overview' ? 20 : 18} /><span>{label}</span>
            </button>
          ))}
        </nav>

        <div ref={pane} className="noscroll" onScroll={e => setScrolled(e.currentTarget.scrollTop > 8)} style={{ flex: 1, minWidth: 0, height: '100%', overflowY: 'auto', padding: narrow ? '0 14px 100px' : '0 28px 48px', display: 'grid', gridTemplateColumns: 'minmax(0,1fr)', gridAutoRows: 'max-content', alignContent: 'start', gap: 16 }}>
          {narrow ? (
          <header style={{ position: 'sticky', top: 0, zIndex: 30, margin: '0 -14px', padding: '14px 0 0', background: 'var(--bg)', borderBottom: '1px solid var(--line)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '0 14px 12px' }}>
              <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
                <button className="plain" onClick={() => setCarMenu(!carMenu)} title="Switch car" aria-expanded={carMenu} style={{ display: 'flex', alignItems: 'center', gap: 8, maxWidth: '100%' }}>
                  <span style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 28, lineHeight: 1.1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</span>
                  {car.plate && <span className="rego">{car.plate}</span>}
                  <Icon n="chevron" s={18} style={{ opacity: 0.6, flex: 'none' }} />
                </button>
                <div className="mono" style={{ fontSize: 11, letterSpacing: '.04em', color: 'var(--mut)', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{car.vin ? 'VIN ' + car.vin : kicker}</div>
                {carMenu && <CarMenu calc={calc} car={car} nav={nav} close={() => setCarMenu(false)} />}
              </div>
              <Bell calc={calc} me={me} nav={nav} narrow />
              <AccountMenu bare me={me} onSwitch={store.logout} onSignOut={store.logout} go={view => nav.go({ view })} />
            </div>
            <nav ref={strip} aria-label="Car sections" className="noscroll" style={{ display: 'flex', gap: 8, overflowX: 'auto', padding: '0 14px 12px' }}>
              {MTABS.filter(k => k !== 'manual' || (car.manuals || []).length).map(k => {
                const on = sec === k;
                return <button key={k} className="plain" onClick={() => nav.go({ sec: k })} aria-current={on ? 'page' : undefined} title={SECS[k]} aria-label={k === 'overview' ? 'Overview' : undefined}
                  style={{ flex: 'none', height: 36, padding: k === 'overview' ? '0 14px' : '0 16px', borderRadius: 999, display: 'flex', alignItems: 'center', fontSize: 14, fontWeight: on ? 600 : 500, color: on ? 'var(--fg)' : '#a8a8a8', border: `1px solid ${on ? 'var(--acc)' : 'var(--line2)'}`, background: on ? 'var(--accs)' : 'transparent' }}>
                  {k === 'overview' ? <Icon n="home" s={17} /> : SHORT[k] || SECS[k]}</button>;
              })}
            </nav>
          </header>
          ) : (
          <header style={{ position: 'sticky', top: 0, zIndex: 30, display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', margin: narrow ? '0 -14px' : '0 -28px', padding: narrow ? '14px 14px 12px' : '20px 28px 14px', background: full ? 'var(--bg)' : 'var(--frame)', borderBottom: `1px solid ${scrolled ? 'var(--line)' : 'transparent'}` }}>
            {/* Kicker above the name; the VIN lives in Details. */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
              <span className="mono" style={{ fontSize: 11, letterSpacing: '.04em', color: 'var(--mut)' }}>{kicker}</span>
              <div style={{ position: 'relative' }}>
                <button className="plain" onClick={() => setCarMenu(!carMenu)} title="Switch car" aria-expanded={carMenu} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: narrow ? 28 : 38, lineHeight: 1.05 }}>{name}</span>
                  {car.plate && <span className="rego">{car.plate}</span>}
                  <Icon n="chevron" s={18} style={{ opacity: 0.6 }} />
                </button>
                {carMenu && <CarMenu calc={calc} car={car} nav={nav} close={() => setCarMenu(false)} />}
              </div>
            </div>
            {/* One group, so the actions wrap together instead of leaving one button alone on a row. */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginLeft: 'auto' }}>
            <button className="btn mono" onClick={() => nav.open({ kind: 'odo', vid: car.id, form: odoForm(calc, car.id) })} title="Update the odometer"><Icon n="gauge" s={15} />{Number(st.odo).toLocaleString()} {calc.u}</button>
            {!narrow && sec !== 'fuel' && <button className="btn-fuel" onClick={() => nav.open({ kind: 'record', vid: car.id, form: fuelRecord(calc, car.id) })}><Icon n="fuel" s={15} />Fill-up</button>}
            <button className="btn-p" onClick={() => nav.open({ kind: 'card', vid: car.id, form: newCardForm('backlog') })} title="Add a job to To-do. Pick Done to log one you've already finished."><Icon n="plus" w={2.2} />New task</button>
            <span aria-hidden="true" style={{ width: 1, height: 28, background: 'var(--line2)' }} />
            <Bell calc={calc} me={me} nav={nav} narrow={narrow} />
            <AccountMenu bare me={me} onSwitch={store.logout} onSignOut={store.logout} go={view => nav.go({ view })} />
            </div>
          </header>
          )}

          {car.sold && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: '12px 16px', borderRadius: 14, border: '1px solid var(--line2)', background: 'var(--card)' }}>
              <span className="label">Archived</span>
              <span style={{ fontSize: 14, flex: 1, minWidth: 200 }}>Sold {fdate(car.sold.date)}{car.sold.to ? ' to ' + car.sold.to : ''}{car.sold.price != null ? ' for ' + calc.money(car.sold.price) : ''}. Reminders are off; history is kept.</span>
            </div>
          )}
          {lim && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '14px 18px', borderRadius: 16, background: DRIVE[lim.drive!].color, color: '#140f05', flexWrap: 'wrap' }}>
              <Icon n="alert" s={22} w={2.2} style={{ flex: 'none' }} />
              <div style={{ flex: 1, minWidth: 220 }}>
                <div style={{ fontWeight: 800, fontSize: 17, letterSpacing: '-.01em', textTransform: 'uppercase' }}>{DRIVE[lim.drive!].label || lim.drive} only</div>
                <div style={{ fontSize: 13, opacity: 0.8 }}>Until “{lim.title}” is fixed{limN > 1 ? ` · ${limN - 1} more task${limN > 2 ? 's' : ''} also limit driving` : ''}</div>
              </div>
              <button className="plain" onClick={() => { nav.go({ sec: 'board' }); const k = (['backlog', 'parts', 'progress'] as const).find(c => board[c].some(x => x.id === lim.id))!; nav.open({ kind: 'card', vid: car.id, form: cardForm(lim, k, board[k].findIndex(x => x.id === lim.id)) }); }} style={{ height: 36, padding: '0 16px', borderRadius: 999, background: 'rgba(0,0,0,.82)', color: '#fff', fontSize: 13, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>View task<Icon n="arrow" s={14} /></button>
            </div>
          )}

          {sec === 'overview' ? <Overview calc={calc} car={car} nav={nav} />
            : sec === 'board' ? <Board {...tab} narrow={narrow} />
            : sec === 'history' ? <History {...tab} />
            : sec === 'fuel' ? <Fuel {...tab} />
            : sec === 'reminders' ? <Reminders {...tab} />
            : sec === 'notes' ? <Notes {...tab} />
            : sec === 'details' ? <Details {...tab} />
            : sec === 'specs' ? <Specs {...tab} />
            : sec === 'parts' ? <Parts {...tab} />
            : sec === 'photos' ? <Photos {...tab} />
            : sec === 'manual' ? <Manual {...tab} />
            : <div className="card" style={{ alignItems: 'flex-start', gap: 6 }}><span className="card-t">{SECS[sec]}</span><span className="mut" style={{ fontSize: 13 }}>This section isn’t built yet. It’s coming in the next updates.</span></div>}
        </div>
      </div>
    </>
  );
}

function CarMenu({ calc, car, nav, close }: { calc: Calc; car: Vehicle; nav: Nav; close: () => void }) {
  return <>
    <div className="scrim" onClick={close} />
    <div className="menu" style={{ left: 0, top: 54, minWidth: 260 }}>
      {calc.g.vehicles.map(v => (
        <button key={v.id} className="menu-i" onClick={() => { close(); nav.go({ activeId: v.id }); }} style={{ background: v.id === car.id ? 'var(--card2)' : undefined }}>
          <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: 'block', fontSize: 14, fontWeight: 600 }}>{v.nickname || v.model}</span><span style={{ display: 'block', fontSize: 11, color: 'var(--mut)' }}>{v.year} {v.make} {v.model}</span></span>
          {v.plate && <span className="mono" style={{ fontSize: 11, fontWeight: 700, padding: '2px 6px', borderRadius: 5, background: 'var(--fg)', color: 'var(--bg)' }}>{v.plate}</span>}
        </button>
      ))}
      <button className="menu-i" onClick={() => nav.go({ view: 'home' })} style={{ color: 'var(--mut)', borderTop: '1px solid var(--line)', marginTop: 4, borderRadius: 0 }}>All cars</button>
    </div>
  </>;
}

/** Phone: the + button and its "Log for <car>" sheet. */
function LogFab({ calc, car, nav, store, me }: { calc: Calc; car: Vehicle; nav: Nav; store: Store; me: User }) {
  const [open, setOpen] = useState(false);
  useEffect(() => { if (!open) return; const h = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); }; window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [open]);
  if (nav.ui.sec === 'board') return <NewJob calc={calc} car={car} nav={nav} store={store} me={me} />;
  const last = calc.g.records.filter(r => r.vid === car.id && r.type === 'Fuel').sort((a, b) => b.date.localeCompare(a.date))[0];
  const pick = (f: () => void) => { setOpen(false); f(); };
  const tile = { flex: 1, minWidth: 0, minHeight: 130, borderRadius: 20, padding: 16, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 10, textAlign: 'left' } as const;
  return <>
    <button className="plain" onClick={() => setOpen(true)} aria-label="Log something" aria-expanded={open} title="Log something" style={{ position: 'fixed', right: 18, bottom: 'calc(18px + env(safe-area-inset-bottom))', zIndex: 46, width: 60, height: 60, borderRadius: '50%', background: 'var(--acc)', color: 'var(--accfg)', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 10px 30px rgba(0,0,0,.5)' }}><Icon n="plus" s={26} w={2.4} /></button>
    {open && <div onClick={() => setOpen(false)} style={{ position: 'fixed', inset: 0, zIndex: 50, background: 'rgba(0,0,0,.6)', display: 'flex', alignItems: 'flex-end' }}>
      <div role="dialog" aria-modal="true" aria-label={`Log for ${car.nickname || car.model}`} onClick={e => e.stopPropagation()} style={{ width: '100%', background: 'var(--card)', borderTop: '1px solid var(--line2)', borderRadius: '24px 24px 0 0', padding: '10px 16px calc(20px + env(safe-area-inset-bottom))', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <span aria-hidden="true" style={{ alignSelf: 'center', width: 36, height: 4, borderRadius: 2, background: 'var(--line2)' }} />
        <div style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 24, margin: '4px 2px 0' }}>Log for {car.nickname || car.model}</div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button className="plain fill-big" onClick={() => pick(() => nav.open({ kind: 'record', vid: car.id, form: fuelRecord(calc, car.id) }))} style={{ ...tile, background: '#e8b04b', color: '#1a1408' }}>
            <Icon n="fuel" s={26} /><span><span style={{ display: 'block', fontWeight: 700, fontSize: 16 }}>Fill-up</span><span style={{ display: 'block', fontSize: 12, opacity: 0.75, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{last ? `Last ${fdate(last.date).replace(' ' + calc.TODAY.slice(0, 4), '')}${last.title ? ' · ' + last.title : ''}` : 'First fill-up'}</span></span>
          </button>
          <button className="plain dim" onClick={() => pick(() => nav.open({ kind: 'card', vid: car.id, form: newCardForm('backlog') }))} style={{ ...tile, background: 'var(--acc)', color: 'var(--accfg)' }}>
            <Icon n="wrench" s={26} /><span><span style={{ display: 'block', fontWeight: 700, fontSize: 16 }}>New task</span><span style={{ display: 'block', fontSize: 12, opacity: 0.75, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>Service, repair, upgrade…</span></span>
          </button>
        </div>
        <button className="plain hov" onClick={() => pick(() => nav.open({ kind: 'odo', vid: car.id, form: odoForm(calc, car.id) }))} style={{ height: 52, padding: '0 16px', borderRadius: 14, border: '1px solid var(--line2)', display: 'flex', alignItems: 'center', gap: 10, fontWeight: 600 }}>
          <Icon n="gauge" s={18} /><span style={{ flex: 1 }}>Update odometer</span><span className="mono mut" style={{ fontWeight: 500 }}>{Number(calc.stats(car).odo).toLocaleString()} {calc.u}</span>
        </button>
      </div>
    </div>}
  </>;
}

const JOB_TYPES = ['Repair', 'Maintenance', 'Upgrade', 'Bodywork', 'Electrical'];
/** 8g: on To-do the + adds a job. Title, lane, type and priority; the rest is added in the task. */
function NewJob({ calc, car, nav, store, me }: { calc: Calc; car: Vehicle; nav: Nav; store: Store; me: User }) {
  const [views] = usePersisted<Record<string, { tab?: Lane | 'all' }>>('garage-todo-view', {});
  const t0 = views[car.id]?.tab;
  const [f, setF] = useState<{ title: string; lane: Lane; type: string; priority: Task['priority'] } | null>(null);
  const start = () => { const lane = t0 && t0 !== 'all' ? t0 : 'repairs'; setF({ title: '', lane, type: lane === 'mods' ? 'Upgrade' : lane === 'maintenance' ? 'Maintenance' : 'Repair', priority: 'Medium' }); };
  useEffect(() => { if (!f) return; const h = (e: KeyboardEvent) => { if (e.key === 'Escape') setF(null); }; window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [f]);
  const add = (open: boolean) => {
    if (!f?.title.trim()) return;
    const form = { ...newCardForm('backlog'), title: f.title.trim(), lane: f.lane, type: f.type, priority: f.priority };
    const g2 = saveCard(calc.g, car.id, form, me.id, calc.TODAY), i = g2.boards[car.id].backlog.findIndex(c => c.id === form.pid);
    store.update(() => g2); setF(null);
    if (open && i > -1) nav.open({ kind: 'card', vid: car.id, form: cardForm(g2.boards[car.id].backlog[i], 'backlog', i) });
  };
  const seg = (on: boolean, c?: string) => ({ flex: 1, height: 44, borderRadius: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, fontSize: 14, border: `1px solid ${on ? c || 'var(--acc)' : 'var(--line2)'}`, background: on ? tint(c || '#5b84ff', '22') : 'transparent', color: on ? 'var(--fg)' : 'var(--mut)' } as const);
  return <>
    <button className="plain" onClick={start} aria-label="New job" title="New job" style={{ position: 'fixed', right: 18, bottom: 'calc(18px + env(safe-area-inset-bottom))', zIndex: 46, width: 60, height: 60, borderRadius: '50%', background: 'var(--acc)', color: 'var(--accfg)', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 10px 30px rgba(0,0,0,.5)' }}><Icon n="plus" s={26} w={2.4} /></button>
    {f && <div onClick={() => setF(null)} style={{ position: 'fixed', inset: 0, zIndex: 50, background: 'rgba(0,0,0,.6)', display: 'flex', alignItems: 'flex-end' }}>
      <form role="dialog" aria-modal="true" aria-label="New job" onClick={e => e.stopPropagation()} onSubmit={e => { e.preventDefault(); add(false); }} style={{ width: '100%', background: 'var(--card)', borderTop: '1px solid var(--line2)', borderRadius: '22px 22px 0 0', padding: '10px 18px calc(18px + env(safe-area-inset-bottom))', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <span aria-hidden="true" style={{ alignSelf: 'center', width: 36, height: 4, borderRadius: 2, background: 'var(--line2)' }} />
        <div style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 24 }}>New job</div>
        <input className="field" autoFocus required aria-label="Job title" placeholder="What needs doing?" maxLength={60} value={f.title} onChange={e => setF({ ...f, title: e.target.value })} style={{ height: 48, fontSize: 15 }} />
        <span className="label">Lane</span>
        <div style={{ display: 'flex', gap: 8 }}>{LANES.filter(([k]) => !car.lanes?.[k]?.hidden).map(([k, , , c]) => <button key={k} type="button" className="plain" aria-pressed={f.lane === k} onClick={() => setF({ ...f, lane: k })} style={seg(f.lane === k, c)}><span style={{ width: 7, height: 7, borderRadius: '50%', background: c }} />{car.lanes?.[k]?.name?.trim() || (k === 'maintenance' ? 'Maint.' : k === 'mods' ? 'Mods' : 'Repairs')}</button>)}</div>
        <span className="label">Type</span>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{JOB_TYPES.map(t => { const on = f.type === t, c = TCOL[t]; return <button key={t} type="button" className="plain" aria-pressed={on} onClick={() => setF({ ...f, type: t })} style={{ height: 36, padding: '0 14px', borderRadius: 999, fontSize: 13, border: `1px solid ${on ? c : 'var(--line2)'}`, background: on ? tint(c, '22') : 'transparent', color: on ? c : 'var(--mut)' }}>{t}</button>; })}</div>
        <span className="label">Priority</span>
        <div style={{ display: 'flex', gap: 8 }}>{(['High', 'Medium', 'Low'] as const).map(p => <button key={p} type="button" className="plain" aria-pressed={f.priority === p} onClick={() => setF({ ...f, priority: p })} style={seg(f.priority === p)}><span style={{ width: 8, height: 8, borderRadius: 2, background: PRIO[p] }} />{p}</button>)}</div>
        <span style={{ fontSize: 12, color: 'var(--mut)' }}>Goes into Backlog. Open it to add parts, photos and diagnosis.</span>
        <div style={{ display: 'flex', gap: 10 }}>
          <button type="button" className="btn" onClick={() => add(true)} style={{ flex: 1, justifyContent: 'center', height: 48, boxSizing: 'border-box' }}>Add and open</button>
          <button type="submit" className="btn-p" style={{ flex: 1, justifyContent: 'center', height: 48 }}>Add</button>
        </div>
      </form>
    </div>}
  </>;
}
