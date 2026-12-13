import { useState } from 'react';
import type { Nav } from '../App.tsx';
import type { Calc, User, Vehicle } from '../lib/model.ts';
import type { Store } from '../lib/store.ts';
import { askBook, type BookEntry, importBook } from '../lib/bookscan.ts';
import { dataUrl, shrink } from '../lib/files.ts';
import { Modal } from './Dialog.tsx';
import { Icon } from './icons.tsx';

const MAX = 8; // what /api/ai takes in one go

/** Photos of the car's service book → AI reads the entries → the owner checks them → they join the history. */
export function BookImport({ calc, car, store, me, nav, onClose }: { calc: Calc; car: Vehicle; store: Store; me: User; nav: Nav; onClose: () => void }) {
  const g = calc.g, aiOn = !!g.ai?.enabled;
  const [pics, setPics] = useState<File[]>([]), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const [rows, setRows] = useState<(BookEntry & { on: boolean })[] | null>(null);
  const read = async () => {
    setBusy(true); setErr('');
    try {
      const images = await Promise.all(pics.map(f => shrink(f, 1600, 0.8).then(dataUrl)));
      const got = await askBook(store.ai, images, calc.u, calc.TODAY);
      if (!got.length) setErr('No entries could be read from those photos. Try sharper, straight-on photos of the pages, in good light.');
      else setRows(got.map(e => ({ ...e, on: true })));
    } catch (e) { setErr((e as Error).message || 'The photos couldn’t be read.'); }
    setBusy(false);
  };
  const chosen = (rows || []).filter(r => r.on);
  const add = () => {
    store.update(g2 => importBook(g2, car.id, chosen.map(({ on: _, ...e }) => e), me.id));
    nav.say(`Added ${chosen.length} entr${chosen.length === 1 ? 'y' : 'ies'} to the service history`);
    onClose();
  };
  const edit = (i: number, p: Partial<BookEntry & { on: boolean }>) => setRows(rows!.map((r, j) => (j === i ? { ...r, ...p } : r)));

  return <Modal title="Import a service book" sub={rows ? 'Check what was read. Untick anything wrong, or fix it, then add.' : 'Take a photo of each page of the service book. AI reads the stamped entries, and you check them before they’re added.'} onClose={onClose} width={640}>
    {!rows && <>
      {!aiOn && <div role="alert" style={{ fontSize: 13, color: 'var(--warn)' }}>AI help is off. An admin can turn it on in Admin settings → AI help.</div>}
      <label className="btn" style={{ alignSelf: 'flex-start', cursor: aiOn ? 'pointer' : 'default', opacity: aiOn ? 1 : 0.45, padding: '0 16px', height: 44 }}>
        <Icon n="camera" s={16} />{pics.length ? 'Add more pages' : 'Choose photos'}
        <input type="file" accept="image/*" multiple disabled={!aiOn || busy} aria-label="Photos of the service book" style={{ display: 'none' }}
          onChange={e => { const fs = [...(e.target.files || [])]; e.target.value = ''; setPics(p => [...p, ...fs].slice(0, MAX)); setErr(''); }} />
      </label>
      {pics.length > 0 && <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        {pics.map((f, i) => <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
          <Icon n="image" s={14} style={{ flex: 'none', color: 'var(--mut)' }} /><span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.name || `Page ${i + 1}`}</span>
          <button type="button" className="plain icon-btn" disabled={busy} onClick={() => setPics(pics.filter((_, j) => j !== i))} title="Remove" aria-label={`Remove ${f.name || 'page'}`}><Icon n="x" s={14} /></button>
        </div>)}
        {pics.length >= MAX && <span style={{ fontSize: 12, color: 'var(--mut)' }}>Up to {MAX} pages at a time. Import the rest afterwards.</span>}
      </div>}
      {err && <span role="alert" style={{ fontSize: 13, color: 'var(--down)' }}>{err}</span>}
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
        <button type="button" className="btn" onClick={onClose} style={{ height: 40, padding: '0 16px', boxSizing: 'border-box' }}>Cancel</button>
        <button type="button" className="btn-p" disabled={!pics.length || busy || !aiOn} onClick={read} style={{ height: 40, padding: '0 16px' }}>{busy ? 'Reading…' : `✦ Read ${pics.length || ''} page${pics.length === 1 ? '' : 's'}`}</button>
      </div>
    </>}
    {rows && <>
      <div style={{ display: 'flex', flexDirection: 'column', border: '1px solid var(--line)', borderRadius: 14 }}>
        {rows.map((r, i) => <div key={i} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '12px 14px', borderTop: i ? '1px solid var(--line)' : undefined, opacity: r.on ? 1 : 0.5 }}>
          <input type="checkbox" checked={r.on} onChange={e => edit(i, { on: e.target.checked })} aria-label={`Add “${r.title}”`} style={{ marginTop: 12, width: 18, height: 18, flex: 'none' }} />
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
            <input className="field" value={r.title} aria-label="What was done" onChange={e => edit(i, { title: e.target.value })} />
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <input className="field" type="date" max={calc.TODAY} value={r.date} aria-label="Date" onChange={e => edit(i, { date: e.target.value })} style={{ flex: '1 1 140px', minWidth: 0 }} />
              <input className="field mono" type="number" value={r.odo} placeholder={`Odometer (${calc.u})`} aria-label="Odometer" onChange={e => edit(i, { odo: e.target.value === '' ? '' : Math.max(0, Math.round(+e.target.value)) })} style={{ flex: '1 1 120px', minWidth: 0 }} />
              <input className="field mono" type="number" value={r.cost ?? ''} placeholder="Cost" aria-label="Cost" onChange={e => edit(i, { cost: e.target.value === '' ? null : Math.max(0, +e.target.value) })} style={{ flex: '1 1 90px', minWidth: 0 }} />
            </div>
            {r.notes && <span style={{ fontSize: 12, color: 'var(--mut)' }}>{r.notes}</span>}
          </div>
        </div>)}
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, alignItems: 'center' }}>
        <button type="button" className="plain" onClick={() => setRows(null)} style={{ marginRight: 'auto', fontSize: 13, color: 'var(--acc)' }}>Back to photos</button>
        <button type="button" className="btn-p" disabled={!chosen.length || chosen.some(r => !r.title.trim() || !r.date || r.date > calc.TODAY)} onClick={add} style={{ height: 40, padding: '0 16px' }}>Add {chosen.length} entr{chosen.length === 1 ? 'y' : 'ies'}</button>
      </div>
    </>}
  </Modal>;
}
