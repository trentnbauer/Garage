import { useState } from 'react';
import type { Nav } from '../App.tsx';
import { type Calc, distIn, fmtEvery, TEMPLATES, tplApplies, type User, type Vehicle } from '../lib/model.ts';
import type { Store } from '../lib/store.ts';
import { key, type SchedJob } from '../lib/manual.ts';
import { monthsToDays, scheduleFromPhotos, scheduleFromText, scheduleRem, tplFor } from '../lib/schedimport.ts';
import { dataUrl, shrink } from '../lib/files.ts';
import { track } from '../lib/actions.ts';
import { Modal } from './Dialog.tsx';
import { Icon } from './icons.tsx';
import { tl, locale, tx } from '../lib/i18n.ts';

type Row = { on: boolean; title: string; months: string; dist: string; tpl: string };

/** The maker's service schedule → reminders: type it in, or let AI read photos or a PDF of it, then check each item and its matching template. */
export function ScheduleImport({ calc, car, store, me, nav, onClose }: { calc: Calc; car: Vehicle; store: Store; me: User; nav: Nav; onClose: () => void }) {
  const g = calc.g, u = calc.u, aiOn = !!g.ai?.enabled, odo = calc.stats(car).odo;
  const tpls = TEMPLATES.filter(tp => tplApplies(tp, car));
  const have = new Set(g.reminders.filter(r => r.vid === car.id && !r.done).map(r => key(r.title)));
  const already = (r: Row) => have.has(key(r.tpl || r.title));
  const blank = (): Row => ({ on: true, title: '', months: '', dist: '', tpl: '' });
  const [rows, setRows] = useState<Row[]>([blank()]), [busy, setBusy] = useState(''), [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);

  // A template's own intervals fill an item that has none yet.
  const withTpl = (r: Row, name: string): Row => {
    const tp = tpls.find(t => t[0] === name), fill = !!tp && !r.months && !r.dist;
    return { ...r, tpl: name, ...(fill ? { months: String(Math.round(tp![2] / (365 / 12))), dist: distIn(tp![3], u) ? String(distIn(tp![3], u)) : '' } : {}) };
  };
  const edit = (i: number, p: Partial<Row>) => setRows(rows.map((r, j) => {
    if (j !== i) return r;
    const nx = { ...r, ...p };
    return p.title !== undefined ? withTpl(nx, (tplFor(nx.title) && tpls.some(t => t[0] === tplFor(nx.title)![0]) ? tplFor(nx.title)![0] : '')) : nx;
  }));
  const fromJobs = (jobs: SchedJob[], how: string) => {
    if (!jobs.length) { setMsg({ ok: false, t: tl('No intervals could be read from {how}. Try a clearer copy, or type them in.', { how }) }); return; }
    const got = jobs.map(j => { const tp = tplFor(j.title), name = tp && tpls.some(t => t[0] === tp[0]) ? tp[0] : '';
      const r: Row = { on: true, title: j.title, months: j.days ? String(Math.round(j.days / (365 / 12))) : '', dist: j.dist ? String(j.dist) : '', tpl: name };
      return { ...r, on: !already(r) }; });
    setRows([...rows.filter(r => r.title.trim()), ...got]);
    setMsg({ ok: true, t: tl('✦ Read {length} interval{x} from {how}. Check them against the schedule before adding.', { length: jobs.length, x: jobs.length === 1 ? '' : 's', how }) });
  };
  const run = async (what: string, fn: () => Promise<void>) => { setBusy(what); setMsg(null); try { await fn(); } catch (e) { setMsg({ ok: false, t: (e as Error).message || tl('That couldn’t be read.') }); } setBusy(''); };
  const scan = (files: File[]) => run(tl('Reading the photos…'), async () => {
    const images = await Promise.all(files.slice(0, 8).map(f => shrink(f, 1600, 0.8).then(dataUrl)));
    fromJobs(await scheduleFromPhotos(store.ai, images, u), files.length === 1 ? tl('the photo') : tl('the photos'));
  });
  const pdf = (f: File) => run(`Reading ${f.name}…`, async () => {
    const { readPages } = await import('../lib/manual.ts');
    const pages = await readPages(f, t => setBusy(t));
    setBusy(tl('Asking AI…'));
    fromJobs(await scheduleFromText(store.ai, f.name, pages, u), f.name);
  });

  const valid = (r: Row) => r.title.trim() && (+r.months > 0 || +r.dist > 0);
  const chosen = rows.filter(r => r.on && valid(r));
  const add = () => {
    store.update(g2 => {
      const rems = chosen.map(r => scheduleRem({ title: r.title, days: monthsToDays(Math.round(+r.months) || 0), dist: +r.dist > 0 ? Math.round(+r.dist) : 0 }, r.tpl, car.id, odo, u, g2.records, calc.TODAY));
      return track({ ...g2, reminders: [...g2.reminders, ...rems] }, me.id, car.id, (rems.length === 1 ? tx('added {length} reminder from the service schedule', { length: rems.length }) : tx('added {length} reminders from the service schedule', { length: rems.length })));
    });
    nav.say(tl('Added {length} reminder{x} from the service schedule', { length: chosen.length, x: chosen.length === 1 ? '' : 's' }));
    onClose();
  };
  const small = { height: 40, padding: '0 14px', boxSizing: 'border-box' as const, fontSize: 13 };

  return <Modal title={tl('Import service schedule')} sub={tl('The maker\'s maintenance intervals, as reminders. Type them in, or let AI read photos or a PDF of the schedule. Each item is matched to a template where one fits.')} onClose={onClose} width={680}>
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
      <label className="btn" title={aiOn ? tl('Photos of the schedule pages') : tl('Needs AI help')} style={{ ...small, cursor: aiOn && !busy ? 'pointer' : 'default', opacity: aiOn && !busy ? 1 : 0.45 }}>
        <Icon n="camera" s={15} />{tl('Scan photos')}
        <input type="file" accept="image/*" multiple disabled={!aiOn || !!busy} aria-label={tl('Photos of the service schedule')} style={{ display: 'none' }} onChange={e => { const fs = [...(e.target.files || [])]; e.target.value = ''; if (fs.length) scan(fs); }} />
      </label>
      <label className="btn" title={aiOn ? tl('A PDF with the schedule') : tl('Needs AI help')} style={{ ...small, cursor: aiOn && !busy ? 'pointer' : 'default', opacity: aiOn && !busy ? 1 : 0.45 }}>
        <Icon n="file" s={15} />{tl('Upload PDF')}
        <input type="file" accept="application/pdf,.pdf" disabled={!aiOn || !!busy} aria-label={tl('PDF of the service schedule')} style={{ display: 'none' }} onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) pdf(f); }} />
      </label>
      {!aiOn && <span style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('Scanning needs AI help, which an admin can turn on in Admin settings → AI help.')}</span>}
    </div>
    {busy && <div role="status" style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, color: 'var(--mut)' }}><span className="ai-dots" aria-hidden="true"><i /><i /><i /></span>{busy}</div>}
    {msg && <span role={msg.ok ? 'status' : 'alert'} style={{ fontSize: 13, color: msg.ok ? 'var(--mut)' : 'var(--down)' }}>{msg.t}</span>}

    <div style={{ display: 'flex', flexDirection: 'column', border: '1px solid var(--line)', borderRadius: 14 }}>
      {rows.map((r, i) => <div key={i} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '12px 14px', borderTop: i ? '1px solid var(--line)' : undefined, opacity: r.on ? 1 : 0.5 }}>
        <input type="checkbox" checked={r.on} onChange={e => edit(i, { on: e.target.checked })} aria-label={tl('Add {x}', { x: r.title || 'this item' })} style={{ marginTop: 12, width: 18, height: 18, flex: 'none' }} />
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <input className="field" list="sched-tpls" value={r.title} placeholder={tl('What, e.g. Oil change')} aria-label={tl('Item')} onChange={e => edit(i, { title: e.target.value })} />
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('Every')}</span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><input className="field mono" type="number" min="0" inputMode="numeric" value={r.months} placeholder="–" aria-label={tl('Every how many months')} onChange={e => edit(i, { months: e.target.value })} style={{ width: 64, boxSizing: 'border-box' }} /><span style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('months or')}</span></span>
            <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><input className="field mono" type="number" min="0" inputMode="numeric" value={r.dist} placeholder="–" aria-label={tl('Every how many {u}', { u })} onChange={e => edit(i, { dist: e.target.value })} style={{ width: 104, boxSizing: 'border-box' }} /><span style={{ fontSize: 12, color: 'var(--mut)' }}>{u}</span></span>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', fontSize: 12, color: 'var(--mut)' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>{tl('Template')}
              <select value={r.tpl} aria-label={tl('Matching template')} onChange={e => setRows(rows.map((x, j) => (j === i ? withTpl(x, e.target.value) : x)))} style={{ height: 28, borderRadius: 999, border: '1px solid var(--line2)', background: 'transparent', color: r.tpl ? 'var(--fg)' : 'var(--mut)', fontSize: 12, padding: '0 8px' }}>
                <option value="">{tl('None')}</option>
                {tpls.map(tp => <option key={tp[0]} value={tp[0]}>{tp[0]}</option>)}
              </select>
            </label>
            {r.tpl && <span>{tl('Adds as “{tpl}”', { tpl: r.tpl })}{TEMPLATES.find(t => t[0] === r.tpl)![5].length ? tl(' with its checklist') : ''}</span>}
            {already(r) && <span style={{ color: 'var(--warn)' }}>{tl('· already a reminder')}</span>}
            {r.title.trim() && !valid(r) && <span style={{ color: 'var(--warn)' }}>{tl('· needs months or {u}', { u })}</span>}
          </div>
        </div>
        <button type="button" className="plain icon-btn" onClick={() => setRows(rows.length > 1 ? rows.filter((_, j) => j !== i) : [blank()])} title={tl('Remove')} aria-label={tl('Remove {x}', { x: r.title || 'this item' })}><Icon n="x" s={14} /></button>
      </div>)}
    </div>
    <datalist id="sched-tpls">{tpls.map(tp => <option key={tp[0]} value={tp[0]}>{[tl('Every {fmtEvery}', { fmtEvery: fmtEvery(tp[2]) }), tp[3] ? `${tp[3].toLocaleString(locale())} km` : ''].filter(Boolean).join(' or ')}</option>)}</datalist>
    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, alignItems: 'center' }}>
      <button type="button" className="plain" onClick={() => setRows([...rows, blank()])} style={{ marginRight: 'auto', fontSize: 13, color: 'var(--acc)', display: 'flex', alignItems: 'center', gap: 4 }}><Icon n="plus" s={13} />{tl('Add an item')}</button>
      <button type="button" className="btn" onClick={onClose} style={{ ...small }}>{tl('Cancel')}</button>
      <button type="button" className="btn-p" disabled={!chosen.length || !!busy} onClick={add} style={{ ...small }}>{tl('Add {length} reminder{x}', { length: chosen.length, x: chosen.length === 1 ? '' : 's' })}</button>
    </div>
  </Modal>;
}
