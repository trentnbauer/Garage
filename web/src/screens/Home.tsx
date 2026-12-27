import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { lowStock } from '../lib/workshop.ts';
import type { Nav } from '../App.tsx';
import { cardForm } from '../lib/actions.ts';
import { lastOpened, mergeOpened, recentJobs, saveOpened } from '../lib/lastjob.ts';
import { type Calc, COLNAME, COLS, DRIVE, driveLimit, driveText, fdate, isCost, taskCounts, tint, type User, type Vehicle } from '../lib/model.ts';
import { DEMO, type Store } from '../lib/store.ts';
import { AccountMenu } from '../ui/AccountMenu.tsx';
import { UpdateBanner } from '../ui/Releases.tsx';
import { ago, Bell } from '../ui/Notifications.tsx';
import { GettingStarted } from '../ui/GettingStarted.tsx';
import { Modal } from '../ui/Dialog.tsx';
import { Migrate } from '../ui/Migrate.tsx';
import { type Bring, ImportChoice } from './Onboarding.tsx';
import { fuelCar, fuelRecord, odoForm, openSchedule, vehicleForm } from '../ui/Dialogs.tsx';
import { DueRows } from '../ui/DueRows.tsx';
import { OfflinePill } from '../ui/Search.tsx';
import { Icon, type IconName } from '../ui/icons.tsx';
import { LogSheet, PlusFab } from './Car.tsx';
import { tl } from '../lib/i18n.ts';

export function Home({ store, me, calc, nav, narrow }: { store: Store; me: User; calc: Calc; nav: Nav; narrow: boolean }) {
  const g = calc.g;
  const [scrolled, setScrolled] = useState(false);
  const [soldOpen, setSoldOpen] = useState(false);
  const [importing, setImporting] = useState<'' | 'pick' | 'lube'>(''), [src, setSrc] = useState<Bring>('lube');
  const open = (v: Vehicle) => nav.go({ view: 'car', activeId: v.id, sec: (g.settings.defaultSec as Nav['ui']['sec']) || 'overview' });
  const live = g.vehicles.filter(v => !v.sold), sold = g.vehicles.filter(v => v.sold);
  const hr = new Date().getHours();
  const pad = narrow ? 16 : 40;

  const counts = live.reduce((a, v) => { const c = taskCounts(g.boards[v.id]); return { done: a.done + c.done, total: a.total + c.total }; }, { done: 0, total: 0 });
  const cars = live.map(v => {
    const st = calc.stats(v), rems = calc.activeRems(v, st.odo), n = rems[0], lim = driveLimit(g.boards[v.id] || {});
    return { v, n, lim };
  });
  const needed = g.parts.filter(p => p.status === 'Needed' && !isCost(p) && live.some(v => v.id === p.vid)).length + lowStock(g).length;

  const due = calc.dueFor(live, false);
  const nBlk = due.filter(x => x.kind === 'task' && x.blk).length, nOver = due.filter(x => x.rank === 0 && !(x.kind === 'task' && x.blk)).length, nSoon = due.filter(x => x.rank === 1).length;
  const fv = fuelCar(calc, me);
  const act = (icon: IconName, label: string, n: number, go: () => void, title = label) => narrow
    ? <button className="plain hov" onClick={go} title={title} aria-label={n ? `${label}, ${n}` : label} style={{ position: 'relative', flex: 'none', width: 44, height: 44, borderRadius: '50%', border: '1px solid var(--line2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <Icon n={icon} s={18} />{n > 0 && <span style={{ position: 'absolute', top: -4, right: -4, minWidth: 18, height: 18, padding: '0 4px', borderRadius: 999, background: 'var(--acc)', color: 'var(--accfg)', fontSize: 10, fontWeight: 700, lineHeight: '18px', textAlign: 'center' }}>{n}</span>}
    </button>
    : <button className="btn" onClick={go} title={title} style={{ padding: '0 16px', fontWeight: 600, gap: 8 }}><Icon n={icon} /><span className="act-t">{label}</span>{n > 0 && <span className="mono" style={{ fontSize: 11, padding: '2px 8px', borderRadius: 999, background: 'var(--acc)', color: 'var(--accfg)' }}>{n}</span>}</button>;
  const searchBtn = act('search', tl('Search'), 0, nav.search, tl('Search everything (Ctrl+K)'));
  const shopBtn = act('cart', tl('Shopping list'), needed, () => nav.open({ kind: 'shop' }));
  const inN = (g.inbox || []).length;
  const inboxBtn = inN > 0 && act('mail', tl('Paperwork'), inN, () => nav.open({ kind: 'inbox' }), tl('Emailed paperwork waiting to be filed to a task'));
  const pill = { position: 'absolute', top: 10, right: 10, zIndex: 2, fontSize: 12, fontWeight: 600, padding: '4px 10px', borderRadius: 999, whiteSpace: 'nowrap', maxWidth: 'calc(100% - 20px)', overflow: 'hidden', textOverflow: 'ellipsis', color: '#140f05', boxShadow: '0 2px 8px rgba(0,0,0,.35)' } as const;
  const addBtn = me.role !== 'viewer' && act('plus', tl('Add a car'), 0, () => nav.open({ kind: 'vehicle', form: vehicleForm() }));
  const fab = !!fv && me.role !== 'viewer';

  return (
    <div className="frame" onScroll={e => setScrolled(e.currentTarget.scrollTop > 8)}>
      {fab && <QuickLog calc={calc} nav={nav} vid={fv} narrow={narrow} />}
      <div style={{ maxWidth: g.settings.fullWidth || narrow ? 'none' : 1680, margin: '0 auto', padding: `0 ${pad}px calc(140px + env(safe-area-inset-bottom))`, display: 'flex', flexDirection: 'column', gap: 32 }}>
        <div style={{ position: 'sticky', top: 0, zIndex: 30, display: 'flex', alignItems: narrow ? 'center' : 'flex-start', justifyContent: 'space-between', gap: narrow ? 8 : 16, padding: `${narrow ? 16 : 40}px 0 16px`, marginBottom: narrow ? -32 : -16, background: g.settings.fullWidth || narrow ? 'var(--bg)' : 'var(--frame)', borderBottom: `1px solid ${scrolled ? 'var(--line)' : 'transparent'}` }}>
          {narrow ? <div className="title" style={{ fontSize: 26, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{tl('Garage')}</div> : <div>
            <div className="kicker">{(hr < 12 ? tl('Good morning') : hr < 18 ? tl('Good afternoon') : tl('Good evening')) + ', ' + me.name}</div>
            <div className="title" style={{ marginTop: 6 }}>{live.length ? tl('Which car today?') : tl('Your garage')}</div>
          </div>}
          <div style={{ display: 'flex', gap: narrow ? 6 : 8, flex: narrow ? 'none' : '0 1 auto', minWidth: 0, alignItems: 'center' }}>
            <OfflinePill nav={nav} narrow={narrow} />
            {narrow ? <>{searchBtn}{inboxBtn}{shopBtn}{addBtn}</> : <Actions>{searchBtn}{inboxBtn}{shopBtn}{addBtn}</Actions>}
            <Bell big calc={calc} me={me} nav={nav} narrow={narrow} />
            <AccountMenu big bare={narrow} me={me} update={g.update?.name} onSignOut={store.logout} go={view => nav.go({ view })} />
          </div>
        </div>

        {me.role === 'admin' && !DEMO && <UpdateBanner />}
        <LastJob calc={calc} me={me} nav={nav} narrow={narrow} fab={fab} />

        {me.role === 'viewer' && <GettingStarted store={store} me={me} calc={calc} nav={nav} />}
        {!live.length && <div className="card" style={{ alignItems: 'center', textAlign: 'center', gap: 12, padding: narrow ? '40px 20px' : '56px 20px' }}>
          <Icon n="car" s={36} w={1.5} style={{ color: 'var(--mut)' }} />
          <h2 style={{ margin: 0, fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 24 }}>{tl('Nothing parked here yet')}</h2>
          <span style={{ fontSize: 14, color: 'var(--mut)', lineHeight: 1.5 }}>{me.role === 'viewer' ? tl('Cars show up here once someone adds one.') : tl('Add a car to start logging fill-ups, services and jobs.')}</span>
          {me.role !== 'viewer' && <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center', marginTop: 4 }}>
            <button type="button" className="btn-p" onClick={() => nav.open({ kind: 'vehicle', form: vehicleForm() })} style={{ height: 38 }}><Icon n="plus" />{tl('Add a car')}</button>
            <button type="button" className="btn" onClick={() => setImporting('pick')}><Icon n="download" />{tl('Import')}</button>
          </div>}
        </div>}
        {importing === 'pick' && <Modal title={tl('What are you bringing across?')} sub={tl('Choose where your records are now.')} width={560} onClose={() => setImporting('')}>
          <ImportChoice value={src} onPick={setSrc} />
          {src !== 'lube' && <span role="status" style={{ fontSize: 13, color: 'var(--mut)' }}>{tl('You’ll add the car first, then the import opens.')}</span>}
          <button type="button" className="btn-p" onClick={() => { if (src === 'lube') return setImporting('lube'); setImporting(''); nav.open({ kind: 'vehicle', form: vehicleForm(), then: src }); }} style={{ alignSelf: 'flex-end' }}>{tl('Continue')}</button>
        </Modal>}
        {importing === 'lube' && <Migrate calc={calc} store={store} me={me} onClose={() => setImporting('')} />}

        {live.length > 0 && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(min(100%,320px),1fr))', gap: 16 }}>
          {cars.map(({ v, n, lim }) => {
            const urgent = n && n.i.rank < 2;
            return (
              <div key={v.id} className="car-card">
                <div className="car-img" onClick={() => open(v)} title={tl('Open car')}>
                  {live.length > 1 && me.mainCar === v.id && <span style={{ ...pill, right: 'auto', left: 10, background: 'var(--card)', color: 'var(--fg)' }}>{tl('Your main car')}</span>}
                  {urgent
                    ? <button className="plain car-pill" title={tl('Open the job card')} onClick={e => { e.stopPropagation(); openSchedule(g, nav, v.id, n.r, store.update); }} style={{ ...pill, background: n.i.color }}>
                        {`${n.i.rank === 0 ? tl('Overdue') : tl('Due')} · ${n.r.title}`}
                      </button>
                    : <span style={{ ...pill, background: '#3fcf8e' }}>{tl('All clear')}</span>}
                  {lim && (
                    <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, zIndex: 2, display: 'flex', alignItems: 'center', gap: 8, padding: '9px 12px', background: DRIVE[lim.drive!].color, color: '#140f05', fontWeight: 800, fontSize: 13, textTransform: 'uppercase', letterSpacing: '.02em' }}>
                      <Icon n="alert" w={2.4} style={{ flex: 'none' }} /><span style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{driveText(lim.drive)}</span>
                    </div>
                  )}
                  {v.photo
                    ? <div role="img" aria-label={tl('Car photo')} style={{ width: '100%', height: '100%', backgroundImage: `url("${v.photo}")`, backgroundSize: 'cover', backgroundPosition: `${v.photoFrame?.x ?? 50}% ${v.photoFrame?.y ?? 50}%`, transform: `scale(${v.photoFrame?.zoom ?? 1})`, transformOrigin: `${v.photoFrame?.x ?? 50}% ${v.photoFrame?.y ?? 50}%` }} />
                    : <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'radial-gradient(120% 90% at 50% 0%, var(--accs), transparent 70%)' }}>
                        <span style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 54, lineHeight: 1, letterSpacing: '-.02em', color: 'var(--acc)' }}>{(v.model || v.make || '').split(' ')[0].slice(0, 6)}</span>
                      </div>}
                </div>
                <button className="plain" onClick={() => open(v)} style={{ padding: '12px 10px 10px', display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
                    <div className="mono" style={{ fontSize: 12, letterSpacing: '.04em', color: 'var(--mut)', lineHeight: 1.3 }}>{v.year} · {v.make} {v.model}</div>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                      <div style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 26, lineHeight: 1.1, minWidth: 0 }}>{v.nickname || v.model}</div>
                      {v.plate && <span className="rego">{v.plate}</span>}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 8 }} />{/* stats slot, kept for the design's spacing */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 13, color: 'var(--mut)' }}>
                    <span>{n ? `${n.r.title} · ${n.i.short}` : tl('Nothing scheduled')}</span>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 4, color: 'var(--fg)', fontWeight: 500 }}>{tl('Open')}<Icon n="arrow" s={15} /></span>
                  </div>
                </button>
              </div>
            );
          })}
        </div>}

        {me.role !== 'viewer' && <GettingStarted store={store} me={me} calc={calc} nav={nav} />}

        {due.length > 0 && (
          <div className="card" style={{ gap: 4 }}>
            <div className="card-h" style={{ marginBottom: 8 }}>
              <span className="card-t">{tl('Due')}</span>
              <span className="mono mut" style={{ fontSize: 11, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                <span>{[nBlk ? `${nBlk} blocker${nBlk > 1 ? 's' : ''}` : '', `${nOver} overdue`, tl('{nSoon} due soon', { nSoon }), counts.total ? `${counts.done} of ${counts.total} done` : ''].filter(Boolean).join(' · ')}</span>
              </span>
            </div>
            <DueRows items={due} calc={calc} nav={nav} store={store} me={me} narrow={narrow} showCar />
          </div>
        )}

        {sold.length > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <button className="plain" onClick={() => setSoldOpen(!soldOpen)} aria-expanded={soldOpen} style={{ alignSelf: 'flex-start', display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--mut)' }}>
              <span className="label">{tl('Sold & archived')}</span><span className="mono" style={{ fontSize: 11 }}>{sold.length}</span><span>{soldOpen ? '▴' : '▾'}</span>
            </button>
            {soldOpen && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(min(100%,280px),1fr))', gap: 10 }}>
                {sold.map(v => (
                  <button key={v.id} className="plain" onClick={() => open(v)} style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 2, opacity: 0.8 }}>
                    <span style={{ fontWeight: 600, fontSize: 15 }}>{v.nickname || v.model}</span>
                    <span style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('{year} {make} {model} · sold {fdate}{x}', { year: v.year, make: v.make, model: v.model, fdate: fdate(v.sold!.date), x: v.sold!.to ? ' to ' + v.sold!.to : '' })}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

      </div>
    </div>
  );
}

/** Home's top buttons on one line, as icons and counts only while their labels don't fit. Measured, since labels differ by language. */
function Actions({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const fit = () => { const el = ref.current; if (!el) return; el.classList.remove('icons'); el.classList.toggle('icons', el.scrollWidth > el.clientWidth); };
  useLayoutEffect(fit);
  useEffect(() => { window.addEventListener('resize', fit); void document.fonts?.ready.then(fit); return () => window.removeEventListener('resize', fit); }, []);
  return <div ref={ref} className="acts">{children}</div>;
}

/** One tap back into the job this person opened or changed last; its arrow lists the few before it (5 on a phone, 3 on desktop). */
function LastJob({ calc, me, nav, narrow, fab }: { calc: Calc; me: User; nav: Nav; narrow: boolean; fab: boolean }) {
  const [open, setOpen] = useState(false), [, synced] = useState(0);
  const toggleRef = useRef<HTMLButtonElement>(null), menuRef = useRef<HTMLDivElement>(null);
  // Jobs opened on this person's other devices.
  useEffect(() => {
    if (DEMO) return;
    void fetch('/api/opened', { credentials: 'same-origin' }).then(r => (r.ok ? r.json() : null)).then(j => { if (Array.isArray(j?.opened)) { saveOpened(me.id, mergeOpened(lastOpened(me.id), j.opened)); synced(n => n + 1); } }).catch(() => {});
  }, [me.id]);
  const close = () => { setOpen(false); toggleRef.current?.focus(); };
  useEffect(() => { if (!open) return; menuRef.current?.querySelector<HTMLElement>('[role=menuitem]')?.focus(); const h = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); }; window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [open]);
  // Arrows, Home and End move between the jobs; Tab leaves the menu and closes it.
  const keys = (e: React.KeyboardEvent) => {
    const items = [...(menuRef.current?.querySelectorAll<HTMLElement>('[role=menuitem]') || [])], at = items.indexOf(document.activeElement as HTMLElement), n = items.length;
    const to = { ArrowDown: (at + 1) % n, ArrowUp: (at - 1 + n) % n, Home: 0, End: n - 1 }[e.key];
    if (to != null) { e.preventDefault(); items[to]?.focus(); } else if (e.key === 'Tab') setOpen(false);
  };
  const list = recentJobs(calc.g, me.id, lastOpened(me.id), narrow ? 5 : 3), x = list[0];
  if (!x) return null;
  const carOf = (j: typeof x) => calc.g.vehicles.find(c => c.id === j.vid)!;
  const v = carOf(x), color = COLS.find(c => c[0] === x.col)![2], when = ago(x.at), car = v.nickname || v.model, opened = x.did === 'opened';
  const clip = { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } as const;
  const go = (j: typeof x) => { setOpen(false); nav.open({ kind: 'card', vid: j.vid, form: cardForm(j.task, j.col, j.i) }); };
  const pic = (c: Vehicle, w: number, h: number, r: number | string) => <span aria-hidden="true" style={{ flex: 'none', width: w, height: h, borderRadius: r, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--mut)', background: c.photo ? `center / cover url("${c.photo}")` : 'var(--card2)' }}>{!c.photo && <Icon n="car" s={20} />}</span>;
  const sub = (j: typeof x) => { const car = carOf(j).nickname || carOf(j).model, when = ago(j.at); return j.did === 'opened' ? tl('{car} · opened {when}', { car, when }) : tl('{car} · updated {when}', { car, when }); };
  // The chevron points to where the list opens: up from the phone's bottom bar, down from desktop's strip.
  const toggle = list.length > 1 && <button ref={toggleRef} type="button" className="plain" onClick={() => setOpen(!open)} aria-label={tl('Recent jobs')} aria-haspopup="menu" aria-expanded={open} style={{ flex: 'none', width: 40, height: 40, borderRadius: '50%', background: 'var(--card2)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--fg)' }}><Icon n="chevron" s={18} style={{ transform: narrow !== open ? 'rotate(180deg)' : 'none' }} /></button>;
  const menu = open && <>
    <div className="scrim" onClick={close} style={narrow ? { zIndex: 34, background: 'rgba(0,0,0,.5)' } : undefined} />
    <div ref={menuRef} className="menu" role="menu" aria-label={tl('Recent jobs')} onKeyDown={keys} style={narrow ? { position: 'fixed', left: 16, right: 16, bottom: 'calc(96px + env(safe-area-inset-bottom))', zIndex: 36 } : { top: 'calc(100% + 8px)', left: 0, width: 520, maxWidth: '100%' }}>
      <span style={{ fontSize: 12, color: 'var(--mut)', padding: '8px 10px 6px' }}>{tl('Recent jobs')}</span>
      {list.map((j, k) => { const c = COLS.find(cc => cc[0] === j.col)![2]; return (
        <button key={j.task.id} className="menu-i" role="menuitem" onClick={() => go(j)} style={{ gap: 12, padding: '8px 10px', background: k === 0 ? 'var(--card2)' : undefined }}>
          {pic(carOf(j), 40, 40, '50%')}
          <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span style={{ fontSize: 14, fontWeight: 600, ...clip }}>{j.task.title}</span>
            <span style={{ fontSize: 12, color: 'var(--mut)', ...clip }}>{sub(j)}</span>
          </span>
          <span className="pill" style={{ flex: 'none', background: tint(c, '22'), color: c }}>{COLNAME[j.col]}</span>
        </button>
      ); })}
    </div>
  </>;
  // Phone: a bar at the bottom, beside the + button (56px wide, 18px from the corner).
  if (narrow) return (
    <div style={{ position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 35, background: 'var(--bg)', borderTop: '1px solid var(--line2)', padding: `12px ${fab ? 84 : 16}px calc(18px + env(safe-area-inset-bottom)) 16px` }}>
      {menu}
      <div className="last-job" style={{ position: 'relative', zIndex: 35, width: '100%', height: 56, paddingLeft: 8, display: 'flex', alignItems: 'center', gap: 8, background: 'var(--card)', border: '1px solid var(--line2)', borderRadius: 999 }}>
        {toggle}
        <button className="plain" onClick={() => go(x)} aria-label={tl('Last job: {title}', { title: x.task.title })} style={{ flex: 1, minWidth: 0, height: '100%', padding: '0 18px 0 0', display: 'flex', alignItems: 'center', gap: 12, borderRadius: 999 }}>
          {pic(v, 40, 40, '50%')}
          <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2, textAlign: 'left' }}>
            <span style={{ fontSize: 14, fontWeight: 600, ...clip }}>{x.task.title}</span>
            <span style={{ fontSize: 12, color: 'var(--mut)', ...clip }}>{sub(x)}</span>
          </span>
          <Icon n="arrow" style={{ flex: 'none' }} />
        </button>
      </div>
    </div>
  );
  return (
    <div className="last-job" style={{ position: 'relative', width: '100%', minHeight: 72, paddingLeft: 10, display: 'flex', alignItems: 'center', gap: 12, background: 'var(--card)', border: '1px solid var(--line2)', borderRadius: 20 }}>
      {toggle}
      <button className="plain" onClick={() => go(x)} style={{ flex: 1, minWidth: 0, alignSelf: 'stretch', padding: '10px 20px 10px 0', display: 'flex', alignItems: 'center', gap: 16, borderRadius: 20 }}>
        {pic(v, 72, 52, 10)}
        <span style={{ flex: '0 1 auto', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3, textAlign: 'left' }}>
          <span style={{ fontSize: 12, color: 'var(--mut)' }}>{opened ? tl('Last job · opened {when}', { when }) : tl('Last job · updated {when}', { when })}</span>
          <span style={{ fontSize: 15, fontWeight: 600, ...clip }}>{x.task.title}<span style={{ fontWeight: 400, color: 'var(--mut)' }}> · {car}</span></span>
        </span>
        <span className="pill" style={{ flex: 'none', background: tint(color, '22'), color }}>{COLNAME[x.col]}</span>
        <span style={{ flex: '1 1 0', minWidth: 0, fontSize: 13, color: 'var(--mut)', textAlign: 'left', ...clip }}>{x.task.note}</span>
        <span style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 4, fontSize: 13, fontWeight: 500 }}>{tl('Open job')}<Icon n="arrow" s={15} /></span>
      </button>
      {menu}
    </div>
  );
}

/** The floating + on Home: Fill-up, New task, Update odometer and Ask AI, each asking which car first (default: the daily driver). */
function QuickLog({ calc, nav, vid, narrow }: { calc: Calc; nav: Nav; vid: string; narrow: boolean }) {
  const [open, setOpen] = useState(false);
  useEffect(() => { if (!open) return; const h = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); }; window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [open]);
  const pick = (f: () => void) => { setOpen(false); f(); };
  const many = calc.g.vehicles.filter(v => !v.sold).length > 1, edge = narrow ? 18 : 40;
  const item = (ic: 'fuel' | 'clipboard' | 'gauge' | 'sparkle', color: string, label: string, fn: () => void) =>
    <button className="menu-i" role="menuitem" onClick={() => pick(fn)} style={{ height: 48, gap: 14, fontSize: 15 }}><Icon n={ic} s={18} style={{ color }} />{label}</button>;
  // Phone: the same + button and Log sheet as a car's.
  const car = calc.g.vehicles.find(v => v.id === vid);
  if (narrow && car) return <><PlusFab open={open} onClick={() => setOpen(true)} />{open && <LogSheet calc={calc} car={car} nav={nav} pick={many} close={() => setOpen(false)} />}</>;
  return <>
    {open && <div className="scrim" onClick={() => setOpen(false)} style={{ zIndex: 45, background: narrow ? 'rgba(0,0,0,.5)' : undefined }} />}
    {open && <div className="menu" role="menu" aria-label={tl('Log something')} style={{ position: 'fixed', right: edge, bottom: `calc(${edge + 72}px + env(safe-area-inset-bottom))`, top: 'auto', width: 240, zIndex: 47, padding: 8 }}>
      {item('fuel', 'var(--warn)', tl('Fill-up'), () => nav.open({ kind: 'record', vid, form: fuelRecord(calc, vid), pick: many }))}
      {item('clipboard', 'var(--fg)', tl('New task'), () => nav.open({ kind: 'newtask', vid, pick: many }))}
      {item('gauge', 'var(--fg)', tl('Update odometer'), () => nav.open({ kind: 'odo', vid, form: odoForm(calc, vid), pick: many }))}
      {calc.g.ai?.enabled && item('sparkle', 'var(--acc)', tl('Ask AI'), () => nav.open({ kind: 'ask', vid, pick: many }))}
    </div>}
    <button className="plain page-fab" onClick={() => setOpen(!open)} aria-label={open ? tl('Close') : tl('Log something')} aria-expanded={open} aria-haspopup="menu" title={tl('Log something')}
      style={{ position: 'fixed', right: edge, bottom: `calc(${edge}px + env(safe-area-inset-bottom))`, zIndex: 47, width: 56, height: 56, borderRadius: '50%', background: 'var(--acc)', color: 'var(--accfg)', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: 'var(--shadow)' }}>
      <Icon n="plus" s={24} w={2.4} style={{ transition: 'transform .18s', transform: open ? 'rotate(45deg)' : 'none' }} />
    </button>
  </>;
}
