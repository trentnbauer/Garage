import { useState } from 'react';
import { fdate, fmtEvery, fmtMonths, TEMPLATES, templateRem, tplApplies } from '../lib/model.ts';
import { Modal } from '../ui/Dialog.tsx';
import { openSchedule } from '../ui/Dialogs.tsx';
import { Icon } from '../ui/icons.tsx';
import type { Tab } from './Car.tsx';
import { newRemForm, remEditForm } from '../lib/actions.ts';

export function Reminders({ calc, car, nav, store, me, narrow }: Tab) {
  const g = calc.g, u = calc.u;
  const [tplOpen, setTplOpen0] = useState(!!nav.ui.tplOpen);
  const setTplOpen = (v: boolean) => { setTplOpen0(v); if (!v && nav.ui.tplOpen) nav.go({ tplOpen: false }); };
  const odo = calc.stats(car).odo, active = calc.activeRems(car, odo);
  const done = g.reminders.filter(r => r.vid === car.id && r.done);
  const have = new Set(active.map(x => x.r.title.toLowerCase()));
  const presets = TEMPLATES.filter(tp => tplApplies(tp, car) && !(tp[0] === 'Battery tender check' && have.has('storage check')));
  const del = (id: string, title: string, body: string) => nav.ask({ title: 'Delete this reminder?', body: `“${title}” ${body}`, label: 'Delete reminder', fn: () => store.update(g2 => ({ ...g2, reminders: g2.reminders.filter(x => x.id !== id) })) });

  const [tab, setTab] = useState<'all' | 'over' | 'soon' | 'done'>('all');
  const over = active.filter(x => x.i.rank === 0), soon = active.filter(x => x.i.rank > 0);
  const tabs = [['all', 'All', active.length + done.length], ['over', 'Overdue', over.length], ['soon', 'Coming up', soon.length], ['done', 'Completed', done.length]] as const;
  const last = (r: (typeof active)[0]['r']) => r.lastDone || calc.g.records.filter(x => x.vid === car.id && x.title.toLowerCase() === r.title.toLowerCase()).map(x => x.date).sort().pop() || '';
  // Grouped rows like the Overview Due card. Clicking a row edits it; Delete lives in the edit dialog.
  const group = (label: string, dot: string, list: typeof active) => list.length > 0 && <>
    <div className="label" style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}><span style={{ width: 7, height: 7, borderRadius: '50%', background: dot }} />{label} <span className="mono">{list.length}</span></div>
    <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 16, overflow: 'hidden' }}>
      {list.map(({ r, i }, n) => {
        const every = [r.repeatDays ? fmtEvery(+r.repeatDays) : r.repeatMonths ? fmtMonths(+r.repeatMonths) : '', r.repeatDist ? `${(+r.repeatDist).toLocaleString()} ${u}` : ''].filter(Boolean).join(' or ');
        const repeat = [r.auto === 'rego' ? 'Auto from rego expiry' : '', every ? `↻ Every ${every}` : 'One-off'].filter(Boolean).join(' · '), ld = last(r);
        const edit = () => nav.open({ kind: 'reminder', vid: car.id, form: remEditForm(r) });
        return (
          <div key={r.id} className="trow" role="button" tabIndex={0} title="Edit reminder" onClick={edit} onKeyDown={e => e.key === 'Enter' && e.target === e.currentTarget && edit()}
            style={{ display: 'grid', gridTemplateColumns: narrow ? 'minmax(0,1fr) auto' : 'minmax(0,1.4fr) minmax(0,1fr) auto auto', gap: narrow ? '10px 16px' : 16, alignItems: 'center', padding: narrow ? '14px 16px' : '12px 18px', borderTop: n ? '1px solid var(--line)' : undefined, cursor: 'pointer' }}>
            <div style={{ minWidth: 0 }}><div style={{ fontWeight: 600, fontSize: 15 }}>{r.title}</div><div style={{ fontSize: 12, color: 'var(--mut)' }}>{repeat}</div></div>
            <span title={i.due} style={{ fontSize: 13, color: i.rank === 0 ? 'var(--down)' : 'var(--mut)', minWidth: 0, alignSelf: narrow ? 'start' : undefined, textAlign: narrow ? 'right' : undefined }}>{i.short}</span>
            <div title="Interval used since last done" style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
              <div style={{ width: narrow ? undefined : 120, flex: narrow ? 1 : 'none', height: 5, borderRadius: 3, background: 'var(--card2)' }}><div style={{ height: '100%', borderRadius: 3, width: i.pct, background: i.rank === 0 ? i.color : i.rank === 1 ? i.color : '#4a4a4a' }} /></div>
              <span className="mono mut" style={{ fontSize: 11, width: 36, textAlign: 'right' }}>{i.pct}</span>
              {!narrow && <span className="mono mut" style={{ fontSize: 11, whiteSpace: 'nowrap', width: 120 }}>{ld ? 'Last ' + fdate(ld).replace(/ (\w{3})\w+ /, ' $1 ') : ''}</span>}
            </div>
            <button className="btn" onClick={e => { e.stopPropagation(); openSchedule(g, nav, car.id, r, store.update); }} title="Open this job's card on To-do" style={{ height: 34, padding: '0 14px', fontSize: 13 }}>Open task<Icon n="arrow" s={14} /></button>
          </div>
        );
      })}
    </div>
  </>;

  return <>
    <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
      <div role="tablist" className="noscroll" style={{ display: 'flex', gap: 4, padding: 4, background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 12, flexWrap: narrow ? 'nowrap' : 'wrap', overflowX: 'auto', maxWidth: '100%' }}>
        {tabs.map(([k, l, n]) => <button key={k} role="tab" aria-selected={tab === k} className="plain" onClick={() => setTab(k)} style={{ flex: 'none', padding: '6px 12px', borderRadius: 9, fontSize: 13, background: tab === k ? 'var(--card2)' : 'transparent', color: tab === k ? 'var(--fg)' : 'var(--mut)' }}>{l} <span className="mono" style={{ fontSize: 11, opacity: 0.6 }}>{n}</span></button>)}
      </div>
      <span style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 14 }}>
        <button className="plain to-fg" onClick={() => setTplOpen(true)} style={{ fontSize: 13, color: 'var(--mut)' }}>From template</button>
        <button className="btn-p" onClick={() => nav.open({ kind: 'reminder', vid: car.id, form: newRemForm() })}><Icon n="plus" s={15} w={2.2} />New reminder</button>
      </span>
    </div>

    {tplOpen && (
      <Modal title="Reminder templates" sub="Due dates count from the last matching entry in this car's history." onClose={() => setTplOpen(false)}>
        {presets.map(tp => {
          const added = have.has(tp[0].toLowerCase()) || (tp[0] === 'Brake fluid change' && have.has('brake fluid'));
          const km = tp[3] ? (u === 'km' ? tp[3].toLocaleString() + ' km' : (Math.round((tp[3] * 0.62) / 100) * 100).toLocaleString() + ' mi') : '';
          return (
            <div key={tp[0]} className="row" style={{ display: 'flex', gap: 14, alignItems: 'flex-start', padding: '14px 0' }}>
              <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}><span style={{ fontWeight: 600, fontSize: 15 }}>{tp[0]}</span>{tp[4] && <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 999, background: 'var(--accs)', color: 'var(--acc)' }}>Pass / fail</span>}</div>
                <span className="mono mut" style={{ fontSize: 11 }}>{['Every ' + fmtEvery(tp[2]), km].filter(Boolean).join(' or ')}</span>
                <span style={{ fontSize: 12, color: 'var(--mut)', lineHeight: 1.5 }}>{tp[5].join(' · ')}</span>
              </div>
              {added
                ? <span style={{ flex: 'none', height: 32, display: 'flex', alignItems: 'center', gap: 4, fontSize: 13, color: 'var(--up)' }}><Icon n="check" s={14} w={2.4} />Added</span>
                : <button className="btn-p" style={{ flex: 'none', height: 32, padding: '0 14px', gap: 4 }} onClick={() => store.update(g2 => {
                    const r = templateRem(tp, car.id, odo, u, g2.records, calc.TODAY);
                    return { ...g2, reminders: [...g2.reminders, r], log: [{ id: r.id, at: new Date().toISOString(), by: me.id, vid: car.id, text: `added reminder "${tp[0]}" (due ${fdate(r.dueDate)})` }, ...g2.log] };
                  })}><Icon n="plus" s={13} w={2.4} />Add</button>}
            </div>
          );
        })}
      </Modal>
    )}

    {(tab === 'all' || tab === 'over') && group('Overdue', 'var(--down)', over)}
    {(tab === 'all' || tab === 'soon') && group('Coming up', 'var(--up)', soon)}
    {!active.length && tab !== 'done' && <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 16, padding: '28px 18px', color: 'var(--mut)', fontSize: 14 }}>No reminders yet. Add one, or start from a template.</div>}

    {(tab === 'all' || tab === 'done') && done.length > 0 && <>
      <div className="mono" style={{ fontSize: 11, letterSpacing: '.12em', textTransform: 'uppercase', color: 'var(--mut)', marginTop: 8 }}>Completed</div>
      {done.map(r => (
        <div key={r.id} style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '10px 0', borderBottom: '1px solid var(--line)', color: 'var(--mut)', fontSize: 13 }}>
          <span style={{ flex: 1, textDecoration: 'line-through' }}>{r.title}</span>
          <button className="plain" style={{ color: 'var(--acc)' }} onClick={() => store.update(g2 => ({ ...g2, reminders: g2.reminders.map(x => (x.id === r.id ? { ...x, done: false } : x)) }))}>Restore</button>
          <button className="plain" style={{ color: 'var(--mut)' }} onClick={() => del(r.id, r.title, 'will be removed permanently.')}>Delete</button>
        </div>
      ))}
    </>}
  </>;
}
