// Mechanics, from the account menu. Everyone can manage them: they're part of the garage, not an admin setting.
import { type FormEvent, useState } from 'react';
import type { Nav } from '../App.tsx';
import { type Garage, type Mechanic, uid } from '../lib/model.ts';
import type { Store } from '../lib/store.ts';
import { card, Field } from './AdminMail.tsx';
import { Back } from './Settings.tsx';
import { tl } from '../lib/i18n.ts';

export function Mechanics({ store, g, nav, narrow }: { store: Store; g: Garage; nav: Nav; narrow: boolean }) {
  return (
    <div className="frame">
      <div style={{ maxWidth: 720, margin: '0 auto', padding: narrow ? '20px 16px 120px' : '32px 32px 64px', display: 'flex', flexDirection: 'column', gap: narrow ? 16 : 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <Back nav={nav} />
          <span style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 32 }}>{tl('Mechanics')}</span>
        </div>
        <MechanicList store={store} g={g} nav={nav} />
      </div>
    </div>
  );
}

/** Mechanics: names to assign tasks and history to. They don't sign in; tasks assigned to one are logged as theirs when completed. */
function MechanicList({ store, g, nav }: { store: Store; g: Garage; nav: Nav }) {
  const [name, setName] = useState('');
  const all = g.settings.mechanics || [], list = all.filter(m => !m.removed);
  const put = (ms: Mechanic[]) => store.update(g2 => ({ ...g2, settings: { ...g2.settings, mechanics: ms } }));
  const add = (e: FormEvent) => { e.preventDefault(); const n = name.trim(); if (!n) return; put([...all, { id: 'm-' + uid(), name: n.slice(0, 60) }]); setName(''); };
  return (
    <div style={{ ...card, gap: 6 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, marginBottom: 8, flexWrap: 'wrap' }}><span style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('Not users: they can’t sign in. Assign tasks to them, and their completed tasks and services are logged as theirs.')}</span></div>
      {list.map(m => (
        <div key={m.id} className="row" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0' }}>
          <span style={{ width: 30, height: 30, flex: 'none', borderRadius: '50%', background: '#8d9099', color: '#0b0b0b', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700 }}>{m.name[0]?.toUpperCase()}</span>
          <Field value={m.name} aria-label={tl('Name of {name}', { name: m.name })} onSave={v => { const n = v.trim(); if (n) put(all.map(x => (x.id === m.id ? { ...x, name: n.slice(0, 60) } : x))); }} style={{ flex: 1, minWidth: 0, width: 'auto', height: 36 }} />
          <button className="plain ghost-del" style={{ fontSize: 12, color: 'var(--mut)' }} onClick={() => nav.ask({ title: tl('Remove {name}?', { name: m.name }), body: tl('They come off the assign lists. Tasks and history done by them keep their name.'), label: tl('Remove'), fn: () => put(all.map(x => (x.id === m.id ? { ...x, removed: true } : x))) })}>{tl('Remove')}</button>
        </div>))}
      <form onSubmit={add} style={{ display: 'flex', gap: 8, paddingTop: 14, marginTop: 6, borderTop: '1px solid var(--line)' }}>
        <input aria-label={tl('Mechanic name')} className="field" placeholder={tl('Name, e.g. Dave at Westside Motors')} value={name} onChange={e => setName(e.target.value)} style={{ flex: 1, minWidth: 0, width: 'auto' }} />
        <button type="submit" className="btn-p">{tl('Add mechanic')}</button>
      </form>
    </div>
  );
}
