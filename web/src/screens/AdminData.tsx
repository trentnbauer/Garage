import { type ChangeEvent, type FormEvent, useState } from 'react';
import type { Nav } from '../App.tsx';
import { type Calc, type Garage, type User, download, today } from '../lib/model.ts';
import { DEMO, type Store } from '../lib/store.ts';
import { AdminBackups } from './AdminBackups.tsx';
import { Icon } from '../ui/icons.tsx';
import { Migrate } from '../ui/Migrate.tsx';
import { card } from './AdminMail.tsx';
import { tl } from '../lib/i18n.ts';

export function AdminData({store, me, calc, nav}: {store: Store; me: User; calc: Calc; nav: Nav}) {
 const g=calc.g; const [mig,setMig]=useState(false), [dataMsg,setDataMsg]=useState(''), [resetTxt,setResetTxt]=useState('');
  const backup = () => { const { vehicles, records, reminders, parts, boards, notes, settings, shelf, consumables, tools } = g; download(`garage-backup-${today()}.json`, JSON.stringify({ app: 'garage', version: 3, vehicles, records, reminders, parts, boards, notes, settings, shelf, consumables, tools }, null, 2), 'application/json'); setDataMsg(tl('Backup downloaded.')); };
  const importBackup = async (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]; e.target.value = ''; if (!f) return;
    let d: Partial<Garage>;
    try { d = JSON.parse(await f.text()); if (!Array.isArray(d.vehicles)) throw new Error(); } catch { setDataMsg(tl('That file is not a Garage backup.')); return; }
    nav.ask({ title: tl('Replace everything with this backup?'), body: tl('Your cars, history, reminders, parts, tasks, notes and workshop stock will be replaced with the {length} car{x} in “{name}”. People and sign-in settings stay.', { length: d.vehicles!.length, x: d.vehicles!.length === 1 ? '' : 's', name: f.name }), label: tl('Import backup'),
      fn: () => { store.update(g2 => ({ ...g2, vehicles: d.vehicles!, records: d.records || [], reminders: d.reminders || [], parts: d.parts || [], boards: d.boards || {}, notes: d.notes || {}, shelf: d.shelf || [], consumables: d.consumables || [], tools: d.tools || [], settings: { ...g2.settings, ...(d.settings || {}) } })); setDataMsg(tl('Imported {length} vehicles.', { length: d.vehicles!.length })); } });
  };
  const reset = (e: FormEvent) => {
    e.preventDefault(); if (resetTxt.trim() !== 'RESET') return;
    const s0 = { vehicles: [], records: [], reminders: [], parts: [], boards: {}, notes: {}, shelf: [], consumables: [], tools: [] };
    store.update(g2 => ({ ...g2, vehicles: s0.vehicles, records: s0.records, reminders: s0.reminders, parts: s0.parts, boards: s0.boards, notes: s0.notes, shelf: s0.shelf, consumables: s0.consumables, tools: s0.tools }));
    setResetTxt(''); setDataMsg(tl('Garage cleared.')); nav.go({ activeId: '' });
  };

 return <><div style={{display:'grid',gap:16}}>          <div style={{ ...card, gridColumn: '1/-1', gap: 14 }}>
            <span className="card-t">{tl('Data')}</span>
            <span style={{ fontSize: 13, color: 'var(--mut)' }}>{tl('Everything is saved on your Garage server, so it\'s the same on every device you sign in from. Import or export Garage data, or migrate from another app.')}</span>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button className="btn-p" onClick={backup}><Icon n="download" s={15} />{tl('Export data (JSON)')}</button>
              <label className="btn" style={{ cursor: 'pointer', padding: '0 16px' }}><Icon n="upload" s={15} />{tl('Import backup')}<input type="file" accept="application/json,.json" onChange={importBackup} style={{ display: 'none' }} /></label>
              <button className="btn" style={{ padding: '0 16px' }} onClick={() => setMig(true)}><Icon n="swap" s={15} />{tl('Migrate from another app')}</button>
            </div>
            {dataMsg && <span role="status" style={{ fontSize: 12, color: 'var(--up)' }}>{dataMsg}</span>}

          </div>

          {!DEMO && <AdminBackups store={store} nav={nav} />}

          <div style={{ ...card, gridColumn: '1/-1', gap: 12, border: '1px solid rgba(242,104,95,.3)' }}>
            <div><div className="card-t" style={{ color: 'var(--down)' }}>{tl('Danger zone')}</div><div style={{ fontSize: 13, color: 'var(--mut)', lineHeight: 1.5 }}>{tl('Reset replaces every car, entry, reminder, part, task and note with an empty garage. Create a backup first — this can\'t be undone.')}</div></div>
            <form onSubmit={reset} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <input aria-label={tl('Type RESET to confirm')} placeholder={tl('Type RESET to confirm')} value={resetTxt} onChange={e => setResetTxt(e.target.value)} style={{ height: 40, width: 220, maxWidth: '100%', borderRadius: 10, border: '1px solid var(--line2)', background: 'var(--card2)', color: 'var(--fg)', padding: '0 12px', fontSize: 14, fontFamily: 'var(--mono)' }} />
              {(() => { const ok = resetTxt.trim() === 'RESET'; return <button type="submit" className="plain" aria-disabled={!ok} style={{ cursor: ok ? 'pointer' : 'not-allowed', height: 36, padding: '0 16px', borderRadius: 999, fontSize: 13, fontWeight: 600, display: 'flex', alignItems: 'center', background: ok ? 'var(--down)' : 'var(--card2)', color: ok ? '#140f05' : 'var(--mut)' }}>{tl('Clear garage')}</button>; })()}
            </form>
          </div></div>{mig && <Migrate calc={calc} store={store} me={me} onClose={() => setMig(false)} />}</>;
}
