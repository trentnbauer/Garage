import { useEffect, useState } from 'react';
import { lowStock } from '../lib/workshop.ts';
import type { Nav } from '../App.tsx';
import { cardForm } from '../lib/actions.ts';
import { lastJob, lastOpened } from '../lib/lastjob.ts';
import { type Calc, COLNAME, COLS, DRIVE, driveLimit, driveText, fdate, isCost, taskCounts, tint, type User, type Vehicle } from '../lib/model.ts';
import type { Store } from '../lib/store.ts';
import { AccountMenu } from '../ui/AccountMenu.tsx';
import { ago, Bell } from '../ui/Notifications.tsx';
import { fuelCar, fuelRecord, odoForm, openSchedule, vehicleForm } from '../ui/Dialogs.tsx';
import { DueRows } from '../ui/DueRows.tsx';
import { Icon } from '../ui/icons.tsx';
import { LogSheet, PlusFab } from './Car.tsx';
import { tl } from '../lib/i18n.ts';

export function Home({ store, me, calc, nav, narrow }: { store: Store; me: User; calc: Calc; nav: Nav; narrow: boolean }) {
  const g = calc.g;
  const [scrolled, setScrolled] = useState(false);
  const [soldOpen, setSoldOpen] = useState(false);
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
  const fv = fuelCar(calc);
  const shopBtn = <button className="btn" onClick={() => nav.open({ kind: 'shop' })} style={{ padding: '0 16px', fontWeight: 600, gap: 8 }}><Icon n="cart" />{tl('Shopping list')}<span className="mono" style={{ fontSize: 11, padding: '2px 8px', borderRadius: 999, background: 'var(--acc)', color: 'var(--accfg)' }}>{needed}</span></button>;
  const inN = (g.inbox || []).length;
  const inboxBtn = inN > 0 && <button className="btn" onClick={() => nav.open({ kind: 'inbox' })} title={tl('Emailed paperwork waiting to be filed to a task')} style={{ padding: '0 16px', fontWeight: 600, gap: 8 }}><Icon n="mail" />{tl('Paperwork')}<span className="mono" style={{ fontSize: 11, padding: '2px 8px', borderRadius: 999, background: 'var(--acc)', color: 'var(--accfg)' }}>{inN}</span></button>;
  const pill = { position: 'absolute', top: 10, right: 10, zIndex: 2, fontSize: 12, fontWeight: 600, padding: '4px 10px', borderRadius: 999, whiteSpace: 'nowrap', maxWidth: 'calc(100% - 20px)', overflow: 'hidden', textOverflow: 'ellipsis', color: '#140f05', boxShadow: '0 2px 8px rgba(0,0,0,.35)' } as const;
  const addCar = () => nav.open({ kind: 'vehicle', form: vehicleForm() });

  return (
    <div className="frame" onScroll={e => setScrolled(e.currentTarget.scrollTop > 8)}>
      {fv && me.role !== 'viewer' && <QuickLog calc={calc} nav={nav} vid={fv} narrow={narrow} />}
      <div style={{ maxWidth: g.settings.fullWidth || narrow ? 'none' : 1680, margin: '0 auto', padding: `0 ${pad}px 112px`, display: 'flex', flexDirection: 'column', gap: 32 }}>
        <div style={{ position: 'sticky', top: 0, zIndex: 30, display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16, padding: `${narrow ? 20 : 40}px 0 16px`, marginBottom: -16, background: g.settings.fullWidth || narrow ? 'var(--bg)' : 'var(--frame)', borderBottom: `1px solid ${scrolled ? 'var(--line)' : 'transparent'}` }}>
          <div>
            <div className="kicker">{(hr < 12 ? tl('Good morning') : hr < 18 ? tl('Good afternoon') : tl('Good evening')) + ', ' + me.name}</div>
            <div className="title" style={{ marginTop: 6 }}>{tl('Which car today?')}</div>
          </div>
          <div style={{ display: 'flex', gap: 8, flex: 'none', alignItems: 'center' }}>
            {!narrow && inboxBtn}{!narrow && shopBtn}
            <Bell big calc={calc} me={me} nav={nav} narrow={narrow} />
            <AccountMenu big bare={narrow} me={me} update={g.update?.name} onSignOut={store.logout} go={view => nav.go({ view })} />
          </div>
        </div>

        {narrow && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{inboxBtn}{shopBtn}</div>}

        <LastJob calc={calc} me={me} nav={nav} narrow={narrow} />

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(min(100%,320px),1fr))', gap: 16 }}>
          {cars.map(({ v, n, lim }) => {
            const urgent = n && n.i.rank < 2;
            return (
              <div key={v.id} className="car-card">
                <div className="car-img" onClick={() => open(v)} title={tl('Open car')}>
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
          {me.role === 'viewer' ? null : narrow ? <button className="plain dashed-add" onClick={addCar} style={{ height: 64, borderRadius: 18, border: '1px dashed var(--line2)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, color: 'var(--mut)', fontSize: 15 }}><Icon n="plus" s={18} />{tl('Add a car')}</button>
            : <button className="plain dashed-add" onClick={addCar} style={{ minHeight: 280, borderRadius: 20, border: '1px dashed var(--line2)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, padding: 20, textAlign: 'center' }}>
              <span style={{ width: 46, height: 46, borderRadius: '50%', border: '1px solid var(--line2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon n="plus" s={20} /></span>
              <span style={{ fontSize: 15, fontWeight: 600 }}>{tl('Add a car')}</span>
              <span style={{ fontSize: 13, color: 'var(--mut)', maxWidth: 220 }}>{tl('Another daily, project or weekend car')}</span>
            </button>}
        </div>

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

/** One tap back into the job this person opened or changed last. */
function LastJob({ calc, me, nav, narrow }: { calc: Calc; me: User; nav: Nav; narrow: boolean }) {
  const x = lastJob(calc.g, me.id, lastOpened(me.id));
  if (!x) return null;
  const v = calc.g.vehicles.find(c => c.id === x.vid)!, color = COLS.find(c => c[0] === x.col)![2], when = ago(x.at);
  const clip = { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } as const;
  return (
    <button className="plain last-job" onClick={() => nav.open({ kind: 'card', vid: x.vid, form: cardForm(x.task, x.col, x.i) })} style={{ width: '100%', minHeight: 72, padding: narrow ? '10px 14px 10px 10px' : '10px 20px 10px 10px', display: 'flex', alignItems: 'center', gap: narrow ? 12 : 16, background: 'var(--card)', border: '1px solid var(--line2)', borderRadius: 20 }}>
      <span aria-hidden="true" style={{ flex: 'none', width: narrow ? 64 : 72, height: 52, borderRadius: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--mut)', background: v.photo ? `center / cover url("${v.photo}")` : 'var(--card2)' }}>{!v.photo && <Icon n="car" s={20} />}</span>
      <span style={{ flex: narrow ? 1 : '0 1 auto', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
        <span style={{ fontSize: 12, color: 'var(--mut)' }}>{x.did === 'opened' ? tl('Last job · opened {when}', { when }) : tl('Last job · updated {when}', { when })}</span>
        <span style={{ fontSize: 15, fontWeight: 600, ...clip }}>{x.task.title}<span style={{ fontWeight: 400, color: 'var(--mut)' }}> · {v.nickname || v.model}</span></span>
      </span>
      {!narrow && <>
        <span className="pill" style={{ flex: 'none', background: tint(color, '22'), color }}>{COLNAME[x.col]}</span>
        <span style={{ flex: '1 1 0', minWidth: 0, fontSize: 13, color: 'var(--mut)', ...clip }}>{x.task.note}</span>
      </>}
      <span style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 4, fontSize: 13, fontWeight: 500 }}>{!narrow && tl('Open job')}<Icon n="arrow" s={narrow ? 18 : 15} /></span>
    </button>
  );
}

/** The floating + on Home: Fill-up, New task and Update odometer, each asking which car first (default: the daily driver). */
function QuickLog({ calc, nav, vid, narrow }: { calc: Calc; nav: Nav; vid: string; narrow: boolean }) {
  const [open, setOpen] = useState(false);
  useEffect(() => { if (!open) return; const h = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); }; window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [open]);
  const pick = (f: () => void) => { setOpen(false); f(); };
  const many = calc.g.vehicles.filter(v => !v.sold).length > 1, edge = narrow ? 18 : 40;
  const item = (ic: 'fuel' | 'clipboard' | 'gauge', color: string, label: string, fn: () => void) =>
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
    </div>}
    <button className="plain" onClick={() => setOpen(!open)} aria-label={open ? tl('Close') : tl('Log something')} aria-expanded={open} aria-haspopup="menu" title={tl('Log something')}
      style={{ position: 'fixed', right: edge, bottom: `calc(${edge}px + env(safe-area-inset-bottom))`, zIndex: 47, width: 56, height: 56, borderRadius: '50%', background: 'var(--acc)', color: 'var(--accfg)', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: 'var(--shadow)' }}>
      <Icon n="plus" s={24} w={2.4} style={{ transition: 'transform .18s', transform: open ? 'rotate(45deg)' : 'none' }} />
    </button>
  </>;
}
