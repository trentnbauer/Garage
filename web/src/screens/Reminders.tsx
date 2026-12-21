import { useState } from 'react';
import { distIn, fdate, fmtEvery, fmtMonths, TEMPLATES, templateRem, tplApplies } from '../lib/model.ts';
import { Modal } from '../ui/Dialog.tsx';
import { openSchedule, startSaved } from '../ui/Dialogs.tsx';
import { Icon } from '../ui/icons.tsx';
import type { Tab } from './Car.tsx';
import { newRemForm, remEditForm, remForm, track } from '../lib/actions.ts';
import { AI0, aiData, isSmall } from '../lib/ai.ts';
import { askParts, askSchedule, askTypicalSchedule, key, type SchedJob, srcLink } from '../lib/manual.ts';
import { tl, locale, tx } from '../lib/i18n.ts';

export function Reminders({ calc, car, nav, store, me, narrow }: Tab) {
  const g = calc.g, u = calc.u;
  const [tplOpen, setTplOpen0] = useState(!!nav.ui.tplOpen);
  const setTplOpen = (v: boolean) => { setTplOpen0(v); if (!v && nav.ui.tplOpen) nav.go({ tplOpen: false }); };
  const odo = calc.stats(car).odo, active = calc.activeRems(car, odo);
  const done = g.reminders.filter(r => r.vid === car.id && r.done && !r.manual), jobs = g.reminders.filter(r => r.vid === car.id && r.manual);
  const have = new Set(active.map(x => x.r.title.toLowerCase()));
  const presets = TEMPLATES.filter(tp => tplApplies(tp, car) && !(tp[0] === 'Battery tender check' && have.has('storage check')));
  const del = (id: string, title: string, body: string) => nav.ask({ title: tl('Delete this reminder?'), body: `“${title}” ${body}`, label: tl('Delete reminder'), fn: () => store.update(g2 => track({ ...g2, reminders: g2.reminders.filter(x => x.id !== id) }, me.id, car.id, tx('deleted reminder "{title}"', { title }), id)) });

  // Suggest with AI: the manual's schedule when it's shared, otherwise the maker's usual one from what the AI knows. The owner ticks which become reminders,
  // and AI can list each one's parts and fluids too (one request per reminder).
  const [sched, setSched] = useState<{ busy?: boolean; err?: string; jobs?: (SchedJob & { on: boolean })[]; skipped?: number; est?: boolean; fill?: boolean; step?: string; note?: string } | null>(null);
  const cfg = { ...AI0, ...g.ai }, canAi = !!g.ai?.enabled, fromManual = cfg.shareManual && !!car.manuals?.length;
  const readSched = async () => {
    setSched({ busy: true, est: !fromManual });
    try {
      const r = fromManual ? await askSchedule(car, store.ai, isSmall(cfg), u) : await askTypicalSchedule(car, store.ai, u);
      setSched({ est: !fromManual, fill: true, jobs: r.jobs.map(j => ({ ...j, on: !have.has(j.title.toLowerCase()) && ![...have].some(h => key(h) === key(j.title)) })), skipped: r.skipped });
    } catch (e) { setSched({ est: !fromManual, err: (e as Error).message }); }
  };
  const addSched = async () => {
    if (!sched?.jobs) return;
    const picked = sched.jobs.filter(j => j.on), parts: Record<string, NonNullable<ReturnType<typeof templateRem>['parts']>> = {};
    let failed = 0;
    if (sched.fill) for (const [n, j] of picked.entries()) {
      setSched({ ...sched, step: tl('Listing parts for “{title}” ({x} of {length})…', { title: j.title, x: n + 1, length: picked.length }) });
      try { parts[j.title] = (await askParts(cfg.shareManual ? car : { ...car, manuals: [] }, store.ai, j.title, cfg.shareSpecs ? aiData(calc, car.id, 'specs') : '', isSmall(cfg))).map(p => ({ name: p.name, partNo: p.partNo, qty: p.qty, ...(p.unit ? { unit: p.unit } : {}) })); }
      catch { failed++; }
    }
    const what = sched.est ? tl('suggested by AI') : tl('from the manual\'s schedule');
    store.update(g2 => {
      const add = picked.map(j => ({ ...templateRem([j.title, new RegExp(j.title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), j.days || 0, j.dist || '', false, []], car.id, odo, u, g2.records, calc.TODAY), ...(j.days ? {} : { repeatDays: '' as const, dueDate: '' }),
        ...(parts[j.title]?.length ? { parts: parts[j.title] } : {}),
        notes: j.src ? tl('Interval from {src}', { src: j.src }) : sched.est ? tl('Interval suggested by AI from the make and model. Check it against the owner’s manual.') : '' }));
      return add.length ? { ...g2, reminders: [...g2.reminders, ...add], log: [{ id: add[0].id, at: new Date().toISOString(), by: me.id, vid: car.id, text: tx('added {length} reminder{x} {what}', { length: add.length, x: add.length === 1 ? '' : 's', what }) }, ...g2.log] } : g2;
    });
    setSched(failed ? { note: tl('Added {length} reminder{x}. AI couldn’t list parts for {failed} of them; add those by editing the reminder.', { length: picked.length, x: picked.length === 1 ? '' : 's', failed }) } : null);
  };
  const [tab, setTab] = useState<'all' | 'over' | 'soon' | 'jobs' | 'done'>('all');
  const over = active.filter(x => x.i.rank === 0), soon = active.filter(x => x.i.rank > 0);
  const tabs = [['all', tl('All'), active.length + jobs.length + done.length], ['over', tl('Overdue'), over.length], ['soon', tl('Coming up'), soon.length], ['jobs', tl('Saved jobs'), jobs.length], ['done', tl('Completed'), done.length]] as const;
  const last = (r: (typeof active)[0]['r']) => r.lastDone || calc.g.records.filter(x => x.vid === car.id && x.title.toLowerCase() === r.title.toLowerCase()).map(x => x.date).sort().pop() || '';
  // Grouped rows like the Overview Due card. Clicking a row edits it; Delete lives in the edit dialog.
  const group = (label: string, dot: string, list: typeof active) => list.length > 0 && <>
    <div className="label" style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}><span style={{ width: 7, height: 7, borderRadius: '50%', background: dot }} />{label} <span className="mono">{list.length}</span></div>
    <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 16, overflow: 'hidden' }}>
      {list.map(({ r, i }, n) => {
        const every = [r.repeatDays ? fmtEvery(+r.repeatDays) : r.repeatMonths ? fmtMonths(+r.repeatMonths) : '', r.repeatDist ? `${(+r.repeatDist).toLocaleString(locale())} ${u}` : ''].filter(Boolean).join(' or ');
        const repeat = [r.auto === 'rego' ? tl('Auto from rego expiry') : '', every ? `↻ Every ${every}` : tl('One-off')].filter(Boolean).join(' · '), ld = last(r);
        const edit = () => nav.open({ kind: 'reminder', vid: car.id, form: remEditForm(r) }), stuck = calc.stuck(car.id, r.id);
        // Done goes through New task's "What did you do?" with this reminder picked; rego, insurance and checks keep their own forms.
        const done = () => (r.auto || r.isCheck ? nav.open({ kind: 'record', vid: car.id, form: remForm(r, odo, calc.TODAY) }) : nav.open({ kind: 'newtask', vid: car.id, rem: r.id }));
        return (
          <div key={r.id} className="trow" role="button" tabIndex={0} title={tl('Edit reminder')} onClick={edit} onKeyDown={e => e.key === 'Enter' && e.target === e.currentTarget && edit()}
            style={{ display: 'grid', gridTemplateColumns: narrow ? 'minmax(0,1fr) auto' : 'minmax(0,1.4fr) minmax(0,1fr) auto auto', gap: narrow ? '10px 16px' : 16, alignItems: 'center', padding: narrow ? '14px 16px' : '12px 18px', borderTop: n ? '1px solid var(--line)' : undefined, cursor: 'pointer' }}>
            <div style={{ minWidth: 0 }}><div style={{ fontWeight: 600, fontSize: 15 }}>{r.title}</div><div style={{ fontSize: 12, color: 'var(--mut)' }}>{repeat}</div></div>
            <span title={i.due} style={{ fontSize: 13, color: i.rank === 0 ? 'var(--down)' : 'var(--mut)', minWidth: 0, alignSelf: narrow ? 'start' : undefined, textAlign: narrow ? 'right' : undefined }}>{calc.stale(i) ? tl('~{round} yrs overdue · probably a stale record', { round: Math.round(i.late / 365) }) : i.short}{stuck?.text && <span style={{ color: 'var(--warn)' }}> · {stuck.text}</span>}</span>
            <div title={tl('Interval used since last done')} style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
              <div style={{ width: narrow ? undefined : 120, flex: narrow ? 1 : 'none', height: 5, borderRadius: 3, background: 'var(--card2)' }}><div style={{ height: '100%', borderRadius: 3, width: i.pct, background: i.rank === 0 ? i.color : i.rank === 1 ? i.color : '#4a4a4a' }} /></div>
              <span className="mono mut" style={{ fontSize: 11, width: 36, textAlign: 'right' }}>{i.pct}</span>
              {!narrow && <span className="mono mut" style={{ fontSize: 11, whiteSpace: 'nowrap', width: 120 }}>{ld ? tl('Last {date}', { date: fdate(ld) }) : ''}</span>}
            </div>
            <span style={{ display: 'flex', gap: 8, gridColumn: narrow ? '1 / -1' : undefined }}>
              <button className="btn-p" onClick={e => { e.stopPropagation(); done(); }} title={tl('Log it as done')} style={{ height: 34, padding: '0 14px', fontSize: 13 }}><Icon n="check" s={14} w={2.4} />{tl('Done')}</button>
              <button className="btn" onClick={e => { e.stopPropagation(); openSchedule(g, nav, car.id, r, store.update); }} title={tl('Open this job\'s card on To-do')} style={{ height: 34, padding: '0 14px', fontSize: 13 }}>{tl('Open task')}<Icon n="arrow" s={14} /></button>
            </span>
          </div>
        );
      })}
    </div>
  </>;

  return <>
    <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
      <div role="tablist" className="noscroll drag-x" style={{ display: 'flex', gap: 4, padding: 4, background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 12, flexWrap: narrow ? 'nowrap' : 'wrap', overflowX: 'auto', maxWidth: '100%' }}>
        {tabs.map(([k, l, n]) => <button key={k} role="tab" aria-selected={tab === k} className="plain" onClick={() => setTab(k)} style={{ flex: 'none', padding: '6px 12px', borderRadius: 9, fontSize: 13, background: tab === k ? 'var(--card2)' : 'transparent', color: tab === k ? 'var(--fg)' : 'var(--mut)' }}>{l} <span className="mono" style={{ fontSize: 11, opacity: 0.6 }}>{n}</span></button>)}
      </div>
      <span style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 14 }}>
        {canAi && <button className="plain to-fg" onClick={readSched} title={fromManual ? tl('AI reads the maintenance schedule in the workshop manual and can list each job’s parts') : tl('AI suggests the maker’s usual schedule for this car and can list each job’s parts')} style={{ fontSize: 13, color: 'var(--mut)', display: 'flex', alignItems: 'center', gap: 5 }}><Icon n="sparkle" s={13} />{tl('Suggest with AI')}</button>}
        <button className="plain to-fg" onClick={() => setTplOpen(true)} style={{ fontSize: 13, color: 'var(--mut)' }}>{tl('From template')}</button>
        <button className="plain to-fg" onClick={() => nav.open({ kind: 'reminder', vid: car.id, form: newRemForm(true) })} title={tl('A job you repeat but not on a schedule. Start it whenever you need it.')} style={{ fontSize: 13, color: 'var(--mut)' }}>{tl('New saved job')}</button>
        <button className="btn-p" onClick={() => nav.open({ kind: 'reminder', vid: car.id, form: newRemForm() })}><Icon n="plus" s={15} w={2.2} />{tl('New reminder')}</button>
      </span>
    </div>

    {sched && (
      <Modal title={sched.est ? tl('Suggested schedule') : tl('Schedule from the manual')} sub={sched.est ? tl('AI\'s idea of the maker\'s usual schedule for this car, without a manual to check it against. Compare it with the owner\'s manual or service book before relying on it. Tick the ones to add; due dates count from the last matching entry in this car\'s history.') : tl('Intervals AI read from the workshop manual. Tick the ones to add as reminders; due dates count from the last matching entry in this car\'s history.')} onClose={() => !sched.step && setSched(null)}>
        {sched.busy && <div role="status" style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, color: 'var(--mut)', padding: '14px 0' }}><span className="ai-dots" aria-hidden="true"><i /><i /><i /></span>{sched.est ? tl('Working out the schedule…') : tl('Reading the maintenance schedule…')}</div>}
        {sched.step && <div role="status" style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, color: 'var(--mut)', padding: '14px 0' }}><span className="ai-dots" aria-hidden="true"><i /><i /><i /></span>{sched.step}</div>}
        {sched.note && <div role="status" style={{ fontSize: 13, color: 'var(--mut)', padding: '14px 0' }}>{sched.note}</div>}
        {sched.err && <div role="alert" style={{ fontSize: 13, color: 'var(--down)', padding: '14px 0' }}>{sched.err}</div>}
        {sched.jobs && !sched.jobs.length && <div style={{ fontSize: 13, color: 'var(--mut)', padding: '14px 0' }}>{sched.est ? tl('AI didn’t suggest any intervals for this car. Check its make, model and engine on Details.') : tl('AI found no intervals it could check against the manual.')}</div>}
        {sched.jobs?.map((j, n) => {
          const link = srcLink(j.src, car.manuals || []), dist = j.dist ? j.dist.toLocaleString(locale()) + ' ' + u : '';
          return (
            <label key={n} className="row" style={{ display: 'flex', gap: 12, alignItems: 'flex-start', padding: '12px 0', cursor: 'pointer' }}>
              <input type="checkbox" checked={j.on} onChange={e => setSched({ ...sched, jobs: sched.jobs!.map((x, i) => (i === n ? { ...x, on: e.target.checked } : x)) })} style={{ marginTop: 3 }} />
              <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
                <span style={{ fontWeight: 600, fontSize: 15 }}>{j.title}{have.has(j.title.toLowerCase()) && <span style={{ fontWeight: 400, fontSize: 12, color: 'var(--mut)' }}> {tl('· already a reminder')}</span>}</span>
                <span className="mono mut" style={{ fontSize: 11 }}>{tl('Every {join}', { join: [j.days ? fmtEvery(j.days) : '', dist].filter(Boolean).join(' or ') })}{j.src && <> · {link ? <a href={link} target="_blank" rel="noopener noreferrer" onClick={e => e.stopPropagation()} style={{ color: 'var(--acc)' }}>{j.src}</a> : j.src}</>}</span>
              </span>
            </label>
          );
        })}
        {!!sched.skipped && <span style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('Skipped {skipped} that didn’t match the manual’s figures.', { skipped: sched.skipped })}</span>}
        {!!sched.jobs?.length && <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 13, paddingTop: 12, cursor: 'pointer' }}><input type="checkbox" checked={!!sched.fill} disabled={!!sched.step} onChange={e => setSched({ ...sched, fill: e.target.checked })} style={{ marginTop: 2 }} /><span>{tl('Also list each one’s parts and fluids')}<span style={{ display: 'block', fontSize: 12, color: 'var(--mut)' }}>{tl('One AI request per reminder. Part numbers are kept only when they’re in your manual or specs.')}</span></span></label>}
        {!!sched.jobs?.length && <div style={{ display: 'flex', gap: 8, paddingTop: 12 }}><button className="btn-p" onClick={() => void addSched()} disabled={!!sched.step || !sched.jobs.some(j => j.on)}>{tl('Add')} {sched.jobs.filter(j => j.on).length} {tl('reminder')}{sched.jobs.filter(j => j.on).length === 1 ? '' : 's'}</button><button className="plain to-fg" onClick={() => setSched(null)} style={{ color: 'var(--mut)', fontSize: 14 }}>{tl('Cancel')}</button></div>}
      </Modal>
    )}

    {tplOpen && (
      <Modal title={tl('Reminder templates')} sub={tl('Due dates count from the last matching entry in this car\'s history.')} onClose={() => setTplOpen(false)}>
        {presets.map(tp => {
          const added = have.has(tp[0].toLowerCase()) || (tp[0] === 'Brake fluid change' && have.has('brake fluid'));
          const km = distIn(tp[3], u) ? distIn(tp[3], u).toLocaleString(locale()) + ' ' + u : '';
          return (
            <div key={tp[0]} className="row" style={{ display: 'flex', gap: 14, alignItems: 'flex-start', padding: '14px 0' }}>
              <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}><span style={{ fontWeight: 600, fontSize: 15 }}>{tp[0]}</span>{tp[4] && <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 999, background: 'var(--accs)', color: 'var(--acc)' }}>{tl('Pass / fail')}</span>}</div>
                <span className="mono mut" style={{ fontSize: 11 }}>{[tl('Every {fmtEvery}', { fmtEvery: fmtEvery(tp[2]) }), km].filter(Boolean).join(' or ')}</span>
                <span style={{ fontSize: 12, color: 'var(--mut)', lineHeight: 1.5 }}>{tp[5].join(' · ')}</span>
              </div>
              {added
                ? <span style={{ flex: 'none', height: 32, display: 'flex', alignItems: 'center', gap: 4, fontSize: 13, color: 'var(--up)' }}><Icon n="check" s={14} w={2.4} />{tl('Added')}</span>
                : <button className="btn-p" style={{ flex: 'none', height: 32, padding: '0 14px', gap: 4 }} onClick={() => store.update(g2 => {
                    const r = templateRem(tp, car.id, odo, u, g2.records, calc.TODAY);
                    return { ...g2, reminders: [...g2.reminders, r], log: [{ id: r.id, at: new Date().toISOString(), by: me.id, vid: car.id, text: tx('added reminder "{x}" (due {fdate})', { x: tp[0], fdate: fdate(r.dueDate) }) }, ...g2.log] };
                  })}><Icon n="plus" s={13} w={2.4} />{tl('Add')}</button>}
            </div>
          );
        })}
      </Modal>
    )}

    {(tab === 'all' || tab === 'over') && group(tl('Overdue'), 'var(--down)', over)}
    {(tab === 'all' || tab === 'soon') && group(tl('Coming up'), 'var(--up)', soon)}
    {(tab === 'all' || tab === 'jobs') && jobs.length > 0 && <>
      <div className="label" style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}><Icon n="file" s={13} />{tl('Saved jobs')} <span className="mono">{jobs.length}</span></div>
      <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 16, overflow: 'hidden' }}>
        {jobs.map((r, n) => {
          const edit = () => nav.open({ kind: 'reminder', vid: car.id, form: remEditForm(r) }), cl = (r.checklist || []).length, pn = (r.parts || []).length;
          const sub = [cl ? tl('{cl} checklist item{x}', { cl, x: cl === 1 ? '' : 's' }) : '', pn ? `${pn} part${pn === 1 ? '' : 's'}` : '', r.labour ? calc.money(r.labour, true) + ' labour' : ''].filter(Boolean).join(' · ') || tl('Only when you start it');
          return (
            <div key={r.id} className="trow" role="button" tabIndex={0} title={tl('Edit saved job')} onClick={edit} onKeyDown={e => e.key === 'Enter' && e.target === e.currentTarget && edit()}
              style={{ display: 'flex', gap: 16, alignItems: 'center', padding: narrow ? '14px 16px' : '12px 18px', borderTop: n ? '1px solid var(--line)' : undefined, cursor: 'pointer' }}>
              <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontWeight: 600, fontSize: 15, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.title}</div><div style={{ fontSize: 12, color: 'var(--mut)' }}>{sub}</div></div>
              {me.role !== 'viewer' && <button className="btn-p" onClick={e => { e.stopPropagation(); startSaved(calc, store, nav, me, r); }} title={tl('Start a task from this job')} style={{ height: 34, padding: '0 14px', fontSize: 13, flex: 'none' }}><Icon n="plus" s={14} w={2.4} />{tl('Start')}</button>}
            </div>
          );
        })}
      </div>
    </>}
    {!active.length && !jobs.length && tab !== 'done' && <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 16, padding: '28px 18px', color: 'var(--mut)', fontSize: 14 }}>{tl('No reminders yet. Add one, or start from a template.')}</div>}

    {(tab === 'all' || tab === 'done') && done.length > 0 && <>
      <div className="mono" style={{ fontSize: 11, letterSpacing: '.12em', textTransform: 'uppercase', color: 'var(--mut)', marginTop: 8 }}>{tl('Completed')}</div>
      {done.map(r => (
        <div key={r.id} style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '10px 0', borderBottom: '1px solid var(--line)', color: 'var(--mut)', fontSize: 13 }}>
          <span style={{ flex: 1, textDecoration: 'line-through' }}>{r.title}</span>
          <button className="plain" style={{ color: 'var(--acc)' }} onClick={() => store.update(g2 => ({ ...g2, reminders: g2.reminders.map(x => (x.id === r.id ? { ...x, done: false } : x)) }))}>{tl('Restore')}</button>
          <button className="plain" style={{ color: 'var(--mut)' }} onClick={() => del(r.id, r.title, tl('will be removed permanently.'))}>{tl('Delete')}</button>
        </div>
      ))}
    </>}
  </>;
}
