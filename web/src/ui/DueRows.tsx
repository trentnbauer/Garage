import { useState } from 'react';
import type { Nav } from '../App.tsx';
import { cardForm, logForm, remEditForm, remForm, setLastDone } from '../lib/actions.ts';
import { type Calc, fdate, remHistory, tint, type User } from '../lib/model.ts';
import type { Store } from '../lib/store.ts';
import { openSchedule } from './Dialogs.tsx';
import { Icon } from './icons.tsx';
import { DateField } from './Stepped.tsx';
import { tl } from '../lib/i18n.ts';

type Item = ReturnType<Calc['dueFor']>[number];

/** The Due list rows on Home, the car Overview and Reminders: a one-tap Done, why it's stuck, and stale records sorted last. */
export function DueRows({ items, calc, nav, store, me, narrow, showCar }: { items: Item[]; calc: Calc; nav: Nav; store: Store; me: User; narrow: boolean; showCar?: boolean }) {
  const g = calc.g;
  const [fix, setFix] = useState<{ id: string; date: string } | null>(null);
  const stale = (x: Item) => x.kind === 'rem' && calc.stale(x.i);
  const rows = [...items.filter(x => !stale(x)), ...items.filter(stale)];
  const small = { boxSizing: 'border-box', height: 32, padding: '0 12px', fontSize: 12, justifyContent: 'center' } as const;
  return <>{rows.map(x => {
    const vLabel = (x.v.nickname || x.v.model) + (x.v.usage === 'daily' ? ' · Daily' : '');
    const openCard = (c = x.kind === 'task' ? x.c : null, k = x.kind === 'task' ? x.k : null) => { if (!c || !k) return; nav.go({ view: 'car', activeId: x.v.id, sec: 'board' }); nav.open({ kind: 'card', vid: x.v.id, form: cardForm(c, k, (g.boards[x.v.id]?.[k] || []).findIndex(y => y.id === c.id)) }); };
    let key: string, title: string, pill: string, color: string, solid = false, sub: React.ReactNode, done: () => void, go: () => void, open: (() => void) | null, old = false;
    if (x.kind === 'rem') {
      const r = x.r, i = x.i, s = calc.stuck(x.v.id, r.id), odo = calc.stats(x.v).odo;
      key = r.id; title = r.title; color = i.color; old = calc.stale(i);
      go = () => nav.open({ kind: 'reminder', vid: x.v.id, form: remEditForm(r) });
      open = () => openSchedule(g, nav, x.v.id, r, store.update);
      // Rego, insurance and checks keep their own forms (expiry roll-forward, pass/fail); everything else goes through New task's "What did you do?".
      done = () => (r.auto || r.isCheck ? nav.open({ kind: 'record', vid: x.v.id, form: remForm(r, odo, calc.TODAY) }) : nav.open({ kind: 'newtask', vid: x.v.id, rem: r.id }));
      if (old) {
        const yrs = Math.round(i.late / 365), last = r.lastDone || remHistory(g, r)[0]?.date;
        pill = `~${yrs} yr${yrs === 1 ? '' : 's'}`;
        sub = [`~${yrs} year${yrs === 1 ? '' : 's'} overdue`, last ? tl('last done {fdate}', { fdate: fdate(last) }) : '', 'probably a stale record'].filter(Boolean).join(' · ');
      } else {
        pill = i.status;
        sub = <>{i.due}{s?.text && <> · <span style={{ color: 'var(--warn)' }}>{s.text}</span></>}{s?.k === 'parts' && s.part && <>{narrow ? <br /> : ' · '}{tl('{x}, filter {part}', { x: narrow ? tl('Job is On hold') : tl('job On hold'), part: s.part })}</>}</>;
      }
    } else {
      key = x.c.id; title = x.c.title; color = x.color; solid = x.blk; pill = x.blk ? tl('Blocker') : x.status; sub = x.due;
      go = () => openCard(); open = null;
      done = () => nav.open({ kind: 'record', vid: x.v.id, form: logForm(g, x.v.id, x.c, calc.stats(x.v).odo, calc.TODAY) });
    }
    const doneBtn = (primary: boolean) => me.role === 'viewer' ? null : <button className={primary ? 'btn-p' : 'btn'} onClick={done} style={small}><Icon n="check" s={13} w={2.4} />{tl('Done')}</button>;
    return (
      <div key={key} className="row" style={{ display: 'flex', flexWrap: narrow ? 'wrap' : 'nowrap', gap: narrow ? 10 : 14, alignItems: narrow ? 'flex-start' : 'center', padding: '12px 0' }}>
        <span className="pill" style={{ minWidth: 72, textAlign: 'center', background: solid ? color : tint(color, '22'), color: solid ? '#140f05' : color }}>{pill}</span>
        <button className="plain dim" onClick={go} style={{ flex: 1, minWidth: narrow ? 'calc(100% - 92px)' : 0, display: 'flex', flexDirection: 'column', gap: 2, textAlign: 'left' }}>
          <span style={{ fontSize: 14, fontWeight: 500 }}>{title}{showCar && <span style={{ fontWeight: 400, color: 'var(--mut)' }}> · {vLabel}</span>}</span>
          <span style={{ fontSize: 12, color: 'var(--mut)', lineHeight: 1.45 }}>{sub}</span>
        </button>
        <span style={{ display: 'flex', gap: 8, flex: 'none', ...(narrow ? { marginLeft: 86 } : {}) }}>
          {old && fix?.id === key ? <>
            <span style={{ width: 150 }}><DateField label={tl('Last service date')} value={fix.date} onChange={d => setFix({ id: key, date: d > calc.TODAY ? calc.TODAY : d })} placeholder={tl('Pick a date')} /></span>
            <button className="btn-p" disabled={!fix.date} onClick={() => { const r = x.kind === 'rem' ? x.r : null; if (r) store.update(g2 => setLastDone(g2, r.id, fix.date, calc.stats(x.v).odo, me.id)); setFix(null); }} style={{ ...small, height: 40 }}>{tl('Save')}</button>
          </> : old ? <>
            <button className="btn-p" onClick={() => setFix({ id: key, date: '' })} style={small}>{tl('Set last service date')}</button>{doneBtn(false)}
          </> : <>{doneBtn(true)}<button className="btn" onClick={open || go} style={small}>{tl('Open task')}</button></>}
        </span>
      </div>
    );
  })}</>;
}
