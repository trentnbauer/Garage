import { useEffect, useRef, useState } from 'react';
import type { Nav } from '../App.tsx';
import { type Calc, DRIVE, driveLimit, driveText, fdate, sdate, type Sec, SECS, type User, type Vehicle, emptyBoard, OPEN } from '../lib/model.ts';
import type { Store } from '../lib/store.ts';
import { AccountMenu } from '../ui/AccountMenu.tsx';
import { Bell } from '../ui/Notifications.tsx';
import { Icon, type IconName } from '../ui/icons.tsx';
import { Overview } from './Overview.tsx';
import { fuelRecord, odoForm } from '../ui/Dialogs.tsx';
import { cardForm } from '../lib/actions.ts';
import { Board } from './Board.tsx';
import { History } from './History.tsx';
import { Fuel } from './Fuel.tsx';
import { Reminders } from './Reminders.tsx';
import { Notes } from './Notes.tsx';
import { Details } from './Details.tsx';
import { Specs } from './Specs.tsx';
import { TyresTab } from './Tyres.tsx';
import { Parts } from './Parts.tsx';
import { Workshop } from './Workshop.tsx';
import { OfflinePill, SearchBtn } from '../ui/Search.tsx';
import { Photos } from './Photos.tsx';
import { Manual } from './Manual.tsx';
import { Costs } from './Costs.tsx';
import { tl, locale } from '../lib/i18n.ts';
import { tripJournal } from '../lib/route.ts';

export type Tab = { calc: Calc; car: Vehicle; nav: Nav; store: Store; me: User; narrow?: boolean };

// Manual has its own desktop destination and joins Car on phones.
type Group = { k: string; label: string; ic: IconName; secs: Sec[] };
const groupsFor = (phone: boolean, manual: boolean, totals: boolean): Group[] => [
  { k: 'overview', label: tl('Overview'), ic: 'grid', secs: ['overview'] },
  { k: 'jobs', label: tl('Jobs'), ic: 'board', secs: ['board', 'reminders'] },
  { k: 'logbook', label: tl('Logbook'), ic: 'wrench', secs: ['history', 'fuel', ...(totals ? ['costs' as Sec] : [])] },
  { k: 'workshop', label: tl('Workshop'), ic: 'box', secs: ['parts', 'spares', 'consumables', 'tools'] },
  { k: 'car', label: tl('Car'), ic: 'car', secs: ['details', 'specs', 'tyres', 'photos', 'notes', ...(phone && manual ? ['manual' as Sec] : [])] },
  ...(!phone && manual ? [{ k: 'manual', label: tl('Manual'), ic: 'book' as IconName, secs: ['manual' as Sec] }] : []),
];
const SUB: Record<Sec, string> = { overview: tl('Overview'), board: tl('To-do'), reminders: tl('Reminders'), parts: tl('Parts'), history: tl('Service history'), fuel: tl('Fuel log'), costs: tl('Costs'), details: tl('Details'), specs: tl('Specs'), tyres: tl('Tyres'), photos: tl('Photos'), notes: tl('Notes'), manual: tl('Manual'), spares: tl('Spares'), consumables: tl('Consumables'), tools: tl('Tools') };
// The last sub-tab used in each group, so a group opens where you left it.
const lastSub: Record<string, Sec> = {};

export function Car({ store, me, calc, car, nav, narrow }: { store: Store; me: User; calc: Calc; car: Vehicle; nav: Nav; narrow: boolean }) {
  const g = calc.g, sec = nav.ui.sec;
  const [scrolled, setScrolled] = useState(false);
  const [carMenu, setCarMenu] = useState(false);
  const tab: Tab = { calc, car, nav, store, me, narrow };
  const board = g.boards[car.id] || emptyBoard();
  const lim = driveLimit(board);
  const limN = OPEN.reduce((a, k) => a + board[k].filter(c => c.drive && DRIVE[c.drive].rank > 0).length, 0);
  const full = g.settings.fullWidth || narrow;
  // Each section opens at the top rather than where the last one was scrolled to.
  const pane = useRef<HTMLDivElement>(null);
  useEffect(() => { pane.current?.scrollTo(0, 0); }, [sec, car.id]);
  const name = car.nickname || car.model;
  const kicker = [car.year, car.nickname ? `${car.make} ${car.model}` : car.make].filter(Boolean).join(' · ');
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => { strip.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [sec]);
  const groups = groupsFor(narrow, !!(car.manuals || []).length, g.settings.showTotals !== false);
  const grp = groups.find(x => x.secs.includes(sec));
  if (grp) lastSub[grp.k] = sec;
  const goGroup = (x: Group) => nav.go({ sec: lastSub[x.k] && x.secs.includes(lastSub[x.k]) ? lastSub[x.k] : x.secs[0] });
  const [logMenu, setLogMenu] = useState(false);
  // A driving limit colours the whole header, with the warning in the middle; it opens the task.
  const limBg = lim ? DRIVE[lim.drive!].color : undefined;
  const limBar = lim && (
    <button className="plain" onClick={() => { nav.go({ sec: 'board' }); const k = OPEN.find(c => board[c].some(x => x.id === lim.id))!; nav.open({ kind: 'card', vid: car.id, form: cardForm(lim, k, board[k].findIndex(x => x.id === lim.id)) }); }} title={tl('View task')}
      style={{ flex: narrow ? undefined : '1 1 220px', ...(narrow ? { width: '100%', boxSizing: 'border-box' } : {}), minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 1, padding: narrow ? '0 14px 12px' : 0 }}>
      <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 800, fontSize: narrow ? 15 : 17, letterSpacing: '-.01em', textTransform: 'uppercase' }}><Icon n="alert" s={narrow ? 16 : 18} w={2.2} />{driveText(lim.drive)}</span>
      <span style={{ fontSize: 12, color: 'var(--mut)', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{tl('Until “{title}” is fixed{x}', { title: lim.title, x: limN > 1 ? (limN > 2 ? tl(' · {x} more tasks also limit driving', { x: limN - 1 }) : tl(' · 1 more task also limits driving')) : '' })}</span>
    </button>
  );
  const trips = tripJournal(calc.g.settings.tripUrl, car.id);
  const subTabs = grp && grp.secs.length > 1 && (
    <nav ref={strip} aria-label={tl('{label} sections', { label: grp.label })} className="noscroll drag-x" style={{ display: 'flex', gap: 8, overflowX: 'auto', ...(narrow ? { padding: '0 14px 12px' } : {}) }}>
      {grp.secs.map(k => { const on = sec === k; return (
        <button key={k} className="plain" onClick={() => nav.go({ sec: k })} aria-current={on ? 'page' : undefined} title={tl(SECS[k])}
          style={{ flex: 'none', height: 36, padding: '0 14px', borderRadius: 999, fontSize: 13, fontWeight: on ? 600 : 500, color: on ? 'var(--fg)' : 'var(--dim, #a8a8a8)', border: `1px solid ${on ? 'var(--acc)' : 'var(--line2)'}`, background: on ? 'var(--accs)' : 'transparent' }}>{SUB[k]}</button>
      ); })}
      {grp.k === 'logbook' && trips && <a href={trips} target="_blank" rel="noreferrer" title={tl('Opens the trips made with this car in Trip')}
        style={{ flex: 'none', height: 36, padding: '0 14px', borderRadius: 999, fontSize: 13, fontWeight: 500, color: 'var(--dim, #a8a8a8)', border: '1px solid var(--line2)', textDecoration: 'none', display: 'flex', alignItems: 'center', gap: 6, boxSizing: 'border-box' }}>{tl('Trip journal')}<span aria-hidden="true">↗</span></a>}
    </nav>
  );

  return (
    <>
      {narrow && me.role !== 'viewer' && <LogFab calc={calc} car={car} nav={nav} store={store} me={me} />}

      <div className="frame" style={{ display: 'flex', overflow: 'clip' }}>
        <nav className="noscroll" aria-label={tl('Car sections')} style={{ width: 88, flex: 'none', borderRight: '1px solid var(--line)', display: narrow ? 'none' : 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, padding: '16px 0', height: '100%', overflowY: 'auto', background: 'var(--bg)' }}>
          <button className="plain" onClick={() => nav.go({ view: 'home' })} title={tl('Back to garage')} style={{ width: 36, height: 36, borderRadius: 10, background: 'var(--acc)', color: 'var(--accfg)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 14, marginBottom: 14 }}>G</button>
          {groups.map(x => (
            <button key={x.k} className={'nav-i' + (grp === x ? ' on' : '')} onClick={() => goGroup(x)} title={x.secs.map(k => SECS[k]).join(', ')} aria-current={grp === x ? 'page' : undefined}>
              <Icon n={x.ic} s={18} /><span>{x.label}</span>
            </button>
          ))}
        </nav>

        <div ref={pane} className="noscroll" onScroll={e => setScrolled(e.currentTarget.scrollTop > 8)} style={{ flex: 1, minWidth: 0, height: '100%', overflowY: 'auto', padding: narrow ? '0 14px 100px' : '0 28px 48px', display: 'grid', gridTemplateColumns: 'minmax(0,1fr)', gridAutoRows: 'max-content', alignContent: 'start', gap: 16 }}>
          {narrow ? (
          <header style={{ position: 'sticky', top: 0, zIndex: 30, margin: '0 -14px', background: 'var(--bg)', borderBottom: '1px solid var(--line)' }}>
            {/* Only the car row and the warning take the limit colour; the tabs below keep their normal look. */}
            <div className={lim ? 'lim' : undefined} style={{ background: limBg, padding: '14px 0 0', marginBottom: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '0 14px 12px' }}>
              <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
                <button className="plain" onClick={() => setCarMenu(!carMenu)} title={tl('Switch car')} aria-expanded={carMenu} style={{ display: 'flex', alignItems: 'center', gap: 8, maxWidth: '100%' }}>
                  <span style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 28, lineHeight: 1.1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</span>
                  {car.plate && <span className="rego">{car.plate}</span>}
                  <Icon n="chevron" s={18} style={{ opacity: 0.6, flex: 'none' }} />
                </button>
                <div className="mono" style={{ fontSize: 11, letterSpacing: '.04em', color: 'var(--mut)', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{car.vin ? tl('VIN {vin}', { vin: car.vin }) : kicker}</div>
                {carMenu && <CarMenu calc={calc} car={car} nav={nav} close={() => setCarMenu(false)} />}
              </div>
              <OfflinePill nav={nav} narrow />
              <SearchBtn nav={nav} />
              <Bell calc={calc} me={me} nav={nav} narrow />
              <AccountMenu bare me={me} update={calc.g.update?.name} onSignOut={store.logout} go={view => nav.go({ view })} />
            </div>
            {limBar}
            </div>
            <nav aria-label={tl('Car sections')} style={{ display: 'grid', gridTemplateColumns: `repeat(${groups.length},minmax(0,1fr))`, gap: 6, padding: '0 14px 12px' }}>
              {groups.map(x => { const on = grp === x; return (
                <button key={x.k} className="plain" onClick={() => goGroup(x)} aria-current={on ? 'page' : undefined}
                  style={{ height: 36, padding: '0 2px', borderRadius: 999, textAlign: 'center', justifyContent: 'center', fontSize: groups.length > 4 ? 12 : 13, fontWeight: on ? 600 : 500, color: on ? 'var(--fg)' : 'var(--dim, #a8a8a8)', border: `1px solid ${on ? 'var(--acc)' : 'var(--line2)'}`, background: on ? 'var(--accs)' : 'transparent', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{x.label}</button>
              ); })}
            </nav>
            {subTabs}
          </header>
          ) : (
          <header className={lim ? 'lim' : undefined} style={{ position: 'sticky', top: 0, zIndex: 30, display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', margin: narrow ? '0 -14px' : '0 -28px', padding: narrow ? '14px 14px 12px' : '20px 28px 14px', background: limBg || (full ? 'var(--bg)' : 'var(--frame)'), borderBottom: `1px solid ${scrolled ? 'var(--line)' : 'transparent'}` }}>
            {/* Kicker above the name; the VIN lives in Details. */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
              <span className="mono" style={{ fontSize: 11, letterSpacing: '.04em', color: 'var(--mut)' }}>{kicker}</span>
              <div style={{ position: 'relative' }}>
                <button className="plain" onClick={() => setCarMenu(!carMenu)} title={tl('Switch car')} aria-expanded={carMenu} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: narrow ? 28 : 38, lineHeight: 1.05 }}>{name}</span>
                  {car.plate && <span className="rego">{car.plate}</span>}
                  <Icon n="chevron" s={18} style={{ opacity: 0.6 }} />
                </button>
                {carMenu && <CarMenu calc={calc} car={car} nav={nav} close={() => setCarMenu(false)} />}
              </div>
            </div>
            {limBar}
            {/* One group, so the actions wrap together instead of leaving one button alone on a row. */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginLeft: 'auto' }}>
            {me.role !== 'viewer' && <>
            <div style={{ position: 'relative' }}>
              <button className="btn-p" onClick={() => setLogMenu(!logMenu)} aria-expanded={logMenu} title={tl('Log a fill-up, a task or the odometer')}><Icon n="plus" w={2.2} />{tl('Log')}<Icon n="chevron" s={14} style={{ opacity: 0.7 }} /></button>
              {logMenu && <LogMenu calc={calc} car={car} nav={nav} close={() => setLogMenu(false)} />}
            </div>
            <span aria-hidden="true" style={{ width: 1, height: 28, background: 'var(--line2)' }} />
            </>}
            <OfflinePill nav={nav} narrow={narrow} />
            <SearchBtn nav={nav} />
            <Bell calc={calc} me={me} nav={nav} narrow={narrow} />
            <AccountMenu bare me={me} update={calc.g.update?.name} onSignOut={store.logout} go={view => nav.go({ view })} />
            </div>
          </header>
          )}

          {car.sold && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: '12px 16px', borderRadius: 14, border: '1px solid var(--line2)', background: 'var(--card)' }}>
              <span className="label">{tl('Archived')}</span>
              <span style={{ fontSize: 14, flex: 1, minWidth: 200 }}>{tl('Sold {fdate}{x}{x2}. Reminders are off; history is kept.', { fdate: fdate(car.sold.date), x: car.sold.to ? ' to ' + car.sold.to : '', x2: car.sold.price != null ? ' for ' + calc.money(car.sold.price) : '' })}</span>
            </div>
          )}
          {!narrow && subTabs}

          {sec === 'overview' ? <Overview calc={calc} car={car} nav={nav} narrow={narrow} store={store} me={me} />
            : sec === 'costs' ? <Costs calc={calc} car={car} nav={nav} />
            : sec === 'board' ? <Board {...tab} narrow={narrow} />
            : sec === 'history' ? <History {...tab} />
            : sec === 'fuel' ? <Fuel {...tab} />
            : sec === 'reminders' ? <Reminders {...tab} />
            : sec === 'notes' ? <Notes {...tab} />
            : sec === 'details' ? <Details {...tab} />
            : sec === 'specs' ? <Specs {...tab} />
            : sec === 'tyres' ? <TyresTab {...tab} />
            : sec === 'parts' ? <Parts {...tab} />
            : sec === 'spares' || sec === 'consumables' || sec === 'tools' ? <Workshop {...tab} sec={sec} />
            : sec === 'photos' ? <Photos {...tab} />
            : sec === 'manual' ? <Manual {...tab} />
            : null}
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
      <button className="menu-i" onClick={() => nav.go({ view: 'home' })} style={{ color: 'var(--mut)', borderTop: '1px solid var(--line)', marginTop: 4, borderRadius: 0 }}>{tl('All cars')}</button>
    </div>
  </>;
}

const lastFuel = (calc: Calc, car: Vehicle) => {
  const last = calc.g.records.filter(r => r.vid === car.id && r.type === 'Fuel').sort((a, b) => b.date.localeCompare(a.date))[0];
  return last ? tl('Last {date}', { date: (last.date.slice(0, 4) === calc.TODAY.slice(0, 4) ? sdate : fdate)(last.date) }) + (last.title ? ' · ' + last.title : '') : tl('First fill-up');
};

/** Desktop: the Log ▾ menu, the same things as the phone's + sheet. */
function LogMenu({ calc, car, nav, close }: { calc: Calc; car: Vehicle; nav: Nav; close: () => void }) {
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); }; window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [close]);
  const pick = (f: () => void) => { close(); f(); };
  const tile = (bg: string, fg: string) => ({ width: 36, height: 36, borderRadius: 10, flex: 'none', background: bg, color: fg, display: 'flex', alignItems: 'center', justifyContent: 'center' } as const);
  const two = (a: string, b: string) => <span style={{ flex: 1, minWidth: 0 }}><span style={{ display: 'block', fontSize: 14, fontWeight: 600 }}>{a}</span><span style={{ display: 'block', fontSize: 12, color: 'var(--mut)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{b}</span></span>;
  return <>
    <div className="scrim" onClick={close} />
    <div className="menu" role="menu" style={{ right: 0, top: 46, width: 300 }}>
      <button className="menu-i" role="menuitem" onClick={() => pick(() => nav.open({ kind: 'record', vid: car.id, form: fuelRecord(calc, car.id), pick: calc.g.vehicles.filter(v => !v.sold).length > 1 }))}><span style={tile('var(--fuel)', 'var(--fuelfg)')}><Icon n="fuel" s={18} /></span>{two(tl('Fill-up'), lastFuel(calc, car))}</button>
      <button className="menu-i" role="menuitem" onClick={() => pick(() => nav.open({ kind: 'newtask', vid: car.id }))}><span style={tile('var(--acc)', 'var(--accfg)')}><Icon n="wrench" s={18} /></span>{two(tl('New task'), tl('Service, repair, upgrade…'))}</button>
      <button className="menu-i" role="menuitem" onClick={() => pick(() => nav.open({ kind: 'odo', vid: car.id, form: odoForm(calc, car.id) }))}><span style={tile('var(--card2)', 'var(--fg)')}><Icon n="gauge" s={18} /></span>{two(tl('Update odometer'), `${Number(calc.stats(car).odo).toLocaleString(locale())} ${calc.u}`)}</button>
      {calc.g.ai?.enabled && <button className="menu-i" role="menuitem" onClick={() => pick(() => nav.open({ kind: 'ask', vid: car.id }))}><span style={tile('var(--accs)', 'var(--acc)')}><Icon n="sparkle" s={18} /></span>{two(tl('Ask AI'), tl('A question or a photo, no job needed'))}</button>}
    </div>
  </>;
}

/** Phone: the + button and its "Log for <car>" sheet. */
function LogFab({ calc, car, nav }: { calc: Calc; car: Vehicle; nav: Nav; store: Store; me: User }) {
  const [open, setOpen] = useState(false);
  return <>
    <PlusFab open={open} onClick={() => setOpen(true)} />
    {open && <LogSheet calc={calc} car={car} nav={nav} close={() => setOpen(false)} />}
  </>;
}

/** The phone's + button, the same on Home and Car. */
export function PlusFab({ open, onClick }: { open: boolean; onClick: () => void }) {
  return <button className="plain page-fab" onClick={onClick} aria-label={tl('Log something')} aria-expanded={open} aria-haspopup="dialog" title={tl('Log something')} style={{ position: 'fixed', right: 18, bottom: 'calc(18px + env(safe-area-inset-bottom))', zIndex: 46, width: 56, height: 56, borderRadius: '50%', background: 'var(--acc)', color: 'var(--accfg)', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: 'var(--shadow)' }}><Icon n="plus" s={24} w={2.4} /></button>;
}

/** Phone: the Log sheet. pick: more than one car, so each dialog asks which (Home). */
export function LogSheet({ calc, car, nav, close, pick: many }: { calc: Calc; car: Vehicle; nav: Nav; close: () => void; pick?: boolean }) {
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); }; window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [close]);
  const pick = (f: () => void) => { close(); f(); };
  const multi = many ?? calc.g.vehicles.filter(v => !v.sold).length > 1;
  const tile = { flex: 1, minWidth: 0, minHeight: 130, borderRadius: 20, padding: 16, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 10, textAlign: 'left' } as const;
  return (
    <div onClick={close} style={{ position: 'fixed', inset: 0, zIndex: 50, background: 'rgba(0,0,0,.6)', display: 'flex', alignItems: 'flex-end' }}>
      <div role="dialog" aria-modal="true" aria-label={many ? tl('Log something') : tl('Log for {x}', { x: car.nickname || car.model })} onClick={e => e.stopPropagation()} style={{ width: '100%', background: 'var(--card)', borderTop: '1px solid var(--line2)', borderRadius: '24px 24px 0 0', padding: '10px 16px calc(20px + env(safe-area-inset-bottom))', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <span aria-hidden="true" style={{ alignSelf: 'center', width: 36, height: 4, borderRadius: 2, background: 'var(--line2)' }} />
        <div style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 24, margin: '4px 2px 0' }}>{many ? tl('Log something') : tl('Log for {x}', { x: car.nickname || car.model })}</div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button className="plain fill-big" onClick={() => pick(() => nav.open({ kind: 'record', vid: car.id, form: fuelRecord(calc, car.id), pick: multi }))} style={{ ...tile, background: 'var(--fuel)', color: 'var(--fuelfg)' }}>
            <Icon n="fuel" s={26} /><span><span style={{ display: 'block', fontWeight: 700, fontSize: 16 }}>{tl('Fill-up')}</span><span style={{ display: 'block', fontSize: 12, opacity: 0.75, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{many ? tl('Pick the car next') : lastFuel(calc, car)}</span></span>
          </button>
          <button className="plain dim" onClick={() => pick(() => nav.open({ kind: 'newtask', vid: car.id, pick: many }))} style={{ ...tile, background: 'var(--acc)', color: 'var(--accfg)' }}>
            <Icon n="wrench" s={26} /><span><span style={{ display: 'block', fontWeight: 700, fontSize: 16 }}>{tl('New task')}</span><span style={{ display: 'block', fontSize: 12, opacity: 0.75, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{tl('Service, repair, upgrade…')}</span></span>
          </button>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button className="plain hov" onClick={() => pick(() => nav.open({ kind: 'odo', vid: car.id, form: odoForm(calc, car.id), pick: many }))} style={{ flex: 1, minWidth: 0, height: 56, padding: '0 16px', borderRadius: 14, border: '1px solid var(--line2)', display: 'flex', alignItems: 'center', gap: 10, textAlign: 'left' }}>
            <Icon n="gauge" s={18} /><span style={{ minWidth: 0 }}><span style={{ display: 'block', fontWeight: 600 }}>{tl('Update odometer')}</span>{!many && <span className="mono mut" style={{ display: 'block', fontSize: 12 }}>{Number(calc.stats(car).odo).toLocaleString(locale())} {calc.u}</span>}</span>
          </button>
          {calc.g.ai?.enabled && <button className="plain dim" onClick={() => pick(() => nav.open({ kind: 'ask', vid: car.id, pick: many }))} style={{ flex: 'none', height: 56, padding: '0 20px', borderRadius: 14, background: 'var(--accs)', color: 'var(--acc)', display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600 }}><Icon n="sparkle" s={18} />{tl('Ask AI')}</button>}
        </div>
      </div>
    </div>
  );
}
