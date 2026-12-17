// Safety recalls on a car's Overview: checked by hand against NHTSA's US list, each one dismissed or turned into a task.
import { useState } from 'react';
import type { Nav } from '../App.tsx';
import { cardForm, newCardForm, saveCard } from '../lib/actions.ts';
import { tasks } from '../lib/mentions.ts';
import { type Calc, fdate, type User, type Vehicle } from '../lib/model.ts';
import { DEMO, type Store } from '../lib/store.ts';
import { fromNhtsa, mergeRecalls, type Recall, recallModels, recallUrl } from '../lib/vin.ts';
import { tl } from '../lib/i18n.ts';
import { ago } from './Notifications.tsx';
import { Icon } from './icons.tsx';

async function lookup(v: Vehicle): Promise<Recall[]> {
  const q = { make: v.make.trim(), model: v.model.trim(), year: String(v.year) };
  if (!DEMO) {
    const r = await fetch(`/api/recalls?${new URLSearchParams(q)}`, { credentials: 'same-origin' });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || tl('Couldn’t reach the recall lookup. Try again later.'));
    return j.recalls;
  }
  for (const m of recallModels(q.model)) { // the demo has no server: ask NHTSA from the browser, as the server would
    const r = await fetch(`https://api.nhtsa.gov/recalls/recallsByVehicle?${new URLSearchParams({ make: q.make, model: m, modelYear: q.year })}`);
    if (r.status === 400) continue; // NHTSA's answer for a model name it doesn't know
    if (!r.ok) throw new Error(tl('Couldn’t reach the recall lookup. Try again later.'));
    const found = ((await r.json())?.results || []).map(fromNhtsa).filter(Boolean) as Recall[];
    if (found.length) return found;
  }
  return [];
}

export function RecallCard({ calc, car, nav, store, me }: { calc: Calc; car: Vehicle; nav: Nav; store: Store; me: User }) {
  const [busy, setBusy] = useState(false), [err, setErr] = useState(''), [showGone, setShowGone] = useState(false), [open, setOpen] = useState('');
  const edit = me.role !== 'viewer', can = !!(car.make && car.model && car.year);
  const rc = car.recalls, live = rc?.items.filter(r => !r.dismissed) || [], gone = rc ? rc.items.length - live.length : 0;
  const name = [car.year, car.make, car.model].filter(Boolean).join(' ');
  const setItems = (f: (items: Recall[]) => Recall[], at?: string) => store.update(g => ({ ...g, vehicles: g.vehicles.map(v => (v.id === car.id ? { ...v, recalls: { at: at || v.recalls?.at || new Date().toISOString(), items: f(v.recalls?.items || []) } } : v)) }));

  const check = async () => {
    setBusy(true); setErr('');
    try { const found = await lookup(car); setItems(old => mergeRecalls(car.recalls ? old : undefined, found), new Date().toISOString()); }
    catch (e) { setErr(e instanceof Error && !(e instanceof TypeError) ? e.message : tl('Couldn’t reach the recall lookup. Try again later.')); } // TypeError: no network
    setBusy(false);
  };
  const toTask = (r: Recall) => {
    const f = { ...newCardForm('backlog'), title: tl('Recall {id}: {title}', { id: r.id, title: r.title }), priority: 'High' as const, lane: 'repairs' as const,
      note: [r.summary, r.consequence && tl('Risk: {x}', { x: r.consequence }), r.remedy && tl('Fix: {x}', { x: r.remedy }), recallUrl(r.id)].filter(Boolean).join('\n\n') };
    store.update(g => setItemsIn(saveCard(g, car.id, f, me.id, calc.TODAY), car.id, r.id, { task: f.pid, fresh: false }));
    nav.say(tl('Added to the To-do board'));
  };
  const job = (id?: string) => (id ? tasks(calc.g).find(x => x.task.id === id) : undefined);

  return (
    <div className="card s2" style={{ gap: 4 }}>
      <div className="card-h" style={{ marginBottom: 2, gap: 10 }}>
        <span className="card-t">{tl('Safety recalls · US campaigns')}</span>
        {rc && <span style={{ fontSize: 12, color: 'var(--mut)', marginLeft: 'auto' }}>{tl('Checked {when}', { when: ago(rc.at) })}</span>}
        {edit && can && <button className={rc ? 'btn' : 'btn-p'} onClick={check} disabled={busy} style={{ height: 32, fontSize: 12, padding: '0 14px', marginLeft: rc ? 0 : 'auto' }}>{busy ? tl('Checking…') : rc ? tl('Check again') : tl('Check for recalls')}</button>}
      </div>
      <p style={{ margin: '0 0 4px', fontSize: 12, color: 'var(--mut)', lineHeight: 1.45 }}>
        {!can ? tl('Add the make, model and year in Car details to look up recalls.')
          : rc ? tl('From the US NHTSA for a {car}. US-market cars only: check with the maker if this car was sold elsewhere.', { car: name })
          : tl('Not checked yet. Looks up US-market recalls for a {car}.', { car: name })}
      </p>
      {err && <p role="alert" style={{ margin: 0, fontSize: 13, color: 'var(--down)' }}>{err}</p>}
      {rc && !live.length && <span style={{ fontSize: 13, color: 'var(--mut)' }}>{rc.items.length ? tl('No open recalls.') : tl('NHTSA lists no recalls for this make, model and year.')}</span>}
      {live.map(r => { const t = job(r.task), more = open === r.id; return (
        <div key={r.id} style={{ display: 'flex', gap: 12, padding: '10px 0', borderTop: '1px solid var(--line)' }}>
          <span aria-hidden="true" style={{ flex: 'none', width: 30, height: 30, borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', background: t ? 'var(--accs)' : 'color-mix(in srgb, var(--down) 14%, transparent)', color: t ? 'var(--acc)' : 'var(--down)' }}><Icon n={t ? 'check' : 'alert'} s={15} /></span>
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span style={{ fontSize: 14, fontWeight: 600 }}>{r.title}{r.fresh && <span className="pill" style={{ marginLeft: 8, background: 'var(--accs)', color: 'var(--acc)' }}>{tl('New')}</span>}</span>
            <span className="mono" style={{ fontSize: 11, color: 'var(--mut)' }}>{tl('Campaign {id}', { id: r.id })}{r.date && ' · ' + fdate(r.date)}</span>
            {t ? <button type="button" className="link" onClick={() => nav.open({ kind: 'card', vid: t.vid, form: cardForm(t.task, t.col, t.i) })} style={{ alignSelf: 'flex-start', fontSize: 13 }}>{tl('Task added · {title}', { title: t.task.title })}</button>
              : <span style={{ fontSize: 13, lineHeight: 1.45, ...(more ? {} : { display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }) }}>{r.summary}{more && r.consequence && <><br /><br /><b>{tl('Risk')}:</b> {r.consequence}</>}{more && r.remedy && <><br /><br /><b>{tl('Fix')}:</b> {r.remedy}</>}</span>}
            {!t && <span style={{ display: 'flex', gap: 12, fontSize: 12 }}><button type="button" className="link" onClick={() => setOpen(more ? '' : r.id)} aria-expanded={more}>{more ? tl('Less') : tl('More')}</button><a className="link" href={recallUrl(r.id)} target="_blank" rel="noreferrer">{tl('NHTSA page')}</a></span>}
          </div>
          {edit && !t && <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            <button className="btn-p" onClick={() => toTask(r)} style={{ height: 32, fontSize: 12, padding: '0 12px' }}>{tl('Add as task')}</button>
            <button className="btn" onClick={() => setItems(items => items.map(x => (x.id === r.id ? { ...x, dismissed: true, fresh: false } : x)))} style={{ height: 32, fontSize: 12, padding: '0 12px' }}>{tl('Dismiss')}</button>
          </div>}
        </div>
      ); })}
      {gone > 0 && <div style={{ display: 'flex', flexDirection: 'column', gap: 6, borderTop: '1px solid var(--line)', paddingTop: 8 }}>
        <button type="button" className="link" onClick={() => setShowGone(!showGone)} aria-expanded={showGone} style={{ alignSelf: 'flex-start', fontSize: 12 }}>{gone === 1 ? tl('1 dismissed') : tl('{n} dismissed', { n: gone })} · {showGone ? tl('Hide') : tl('Show')}</button>
        {showGone && rc!.items.filter(r => r.dismissed).map(r => <span key={r.id} style={{ display: 'flex', gap: 10, fontSize: 13, color: 'var(--mut)' }}><span style={{ flex: 1 }}>{r.title} · {r.id}</span>{edit && <button type="button" className="link" onClick={() => setItems(items => items.map(x => (x.id === r.id ? { ...x, dismissed: false } : x)))} style={{ fontSize: 12 }}>{tl('Restore')}</button>}</span>)}
      </div>}
    </div>
  );
}

const setItemsIn = (g: Calc['g'], vid: string, id: string, patch: Partial<Recall>) => ({ ...g, vehicles: g.vehicles.map(v => (v.id === vid && v.recalls ? { ...v, recalls: { ...v.recalls, items: v.recalls.items.map(x => (x.id === id ? { ...x, ...patch } : x)) } } : v)) });
