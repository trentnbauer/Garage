// Build photos: every task with photos, newest first, grouped Before / After as tagged in the task.
import { useState } from 'react';
import { cardForm } from '../lib/actions.ts';
import { upload } from '../lib/files.ts';
import { placePhoto, sideLabel } from '../lib/photos.ts';
import { DupNotes } from '../ui/PhotoGrid.tsx';
import { COLS, fdate, type Task } from '../lib/model.ts';
import { Icon } from '../ui/icons.tsx';
import type { Tab } from './Car.tsx';
import { tl } from '../lib/i18n.ts';

export function Photos({ calc, car, nav, store }: Tab) {
  const b = calc.g.boards[car.id], gallery = car.gallery || [];
  const [busy, setBusy] = useState(false), [dups, setDups] = useState<string[]>([]), name = car.nickname || car.model;
  const gallerySet = gallery.map(p => ({ src: p.src, title: tl('Car photos'), meta: [name, p.at ? fdate(p.at.slice(0, 10)) : ''].filter(Boolean).join(' · ') }));
  const setGallery = (fn: (l: typeof gallery) => typeof gallery) => store.update(g => ({ ...g, vehicles: g.vehicles.map(v => (v.id === car.id ? { ...v, gallery: fn(v.gallery || []) } : v)) }));
  const add = async (files: File[]) => {
    if (!files.length || busy) return;
    setBusy(true);
    try {
      const at = new Date().toISOString(), added: typeof gallery = [];
      const notes: string[] = [];
      for (const f of files) {
        const { photo, note } = await placePhoto(calc.g, car.id, f, [...gallery, ...added], () => upload(f, 1800), at);
        if (photo) added.push(photo);
        if (note) notes.push(note);
      }
      setGallery(l => [...added, ...l]); setDups(notes);
    } catch (e) { nav.ask({ title: tl('Couldn’t add photos'), body: (e as Error).message, label: 'OK', fn: () => {} }); }
    finally { setBusy(false); }
  };
  const addBtn = (
    <label className="btn" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); void add([...e.dataTransfer.files].filter(x => x.type.startsWith('image/'))); }} style={{ cursor: busy ? 'wait' : 'pointer', alignSelf: 'flex-start' }}><Icon n="camera" s={15} />{busy ? tl('Uploading…') : tl('Add photos')}
      <input type="file" accept="image/*" multiple disabled={busy} onChange={e => { const fs = [...(e.target.files || [])]; e.target.value = ''; void add(fs); }} style={{ display: 'none' }} /></label>
  );
  const carPhotos = gallery.length > 0 && (
    <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <span className="card-t">{tl('Car photos')}</span>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(120px,1fr))', gap: 8 }}>
        {gallery.map((p, i) => (
          <div key={p.id} style={{ position: 'relative', height: 120 }}>
            <button type="button" className="plain" aria-label={tl('Car photo {x}', { x: i + 1 })} onClick={() => nav.view(p.src, false, gallerySet)} style={{ width: '100%', height: '100%', borderRadius: 10, backgroundImage: `url("${p.src}")`, backgroundSize: 'cover', backgroundPosition: 'center', cursor: 'zoom-in' }} />
            <button type="button" className="plain" title={tl('Delete photo')} aria-label={tl('Delete car photo {x}', { x: i + 1 })} onClick={() => nav.ask({ title: tl('Delete this photo?'), body: tl('It will be removed from this car.'), label: tl('Delete photo'), fn: () => setGallery(l => l.filter(x => x.id !== p.id)) })} style={{ position: 'absolute', top: 4, right: 4, width: 24, height: 24, borderRadius: '50%', background: 'rgba(0,0,0,.65)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon n="x" s={12} /></button>
          </div>
        ))}
      </div>
    </div>
  );
  const items = COLS.flatMap(([k, name, dot]) => (b?.[k] || []).map((c: Task, idx) => {
    const ph = (c.photos || []).filter(p => p?.src); if (!ph.length) return null;
    const d = c.doneAt || (c.createdAt || '').slice(0, 10);
    const groups = [['Before', ph.filter(p => p.phase === 'before')], ['After', ph.filter(p => p.phase === 'after')], [ph.some(p => p.phase) ? tl('Other') : tl('Photos'), ph.filter(p => !p.phase)]] as const;
    const gs = groups.filter(g => g[1].length), meta = [car.nickname || car.model, d ? fdate(d) : ''].filter(Boolean).join(' · ');
    return { c, k, idx, d, name, dot, groups: gs, set: gs.flatMap(g => g[1]).map(p => ({ src: p.src, phase: p.phase, side: p.side, sideName: p.side && sideLabel(calc.g.settings, p.side, car), title: c.title, meta })) };
  })).filter(x => !!x).sort((a, z) => (z!.d || '').localeCompare(a!.d || ''));
  if (!items.length) return <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>{addBtn}<DupNotes notes={dups} onDismiss={() => setDups([])} />{carPhotos || <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 20, padding: '40px 20px', textAlign: 'center', color: 'var(--mut)', fontSize: 14, lineHeight: 1.6 }}>{tl('No photos yet. Add photos of the car here, or add them to a task on the board and tag them Before or After.')}</div>}</div>;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {addBtn}<DupNotes notes={dups} onDismiss={() => setDups([])} />{carPhotos}
      {items.map(t => t && (
        <div key={t.c.id} style={{ display: 'grid', gridTemplateColumns: '120px minmax(0,1fr)', gap: 16 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, paddingTop: 16, borderTop: `2px solid ${t.dot}` }}><span className="mono" style={{ fontSize: 12 }}>{t.d ? fdate(t.d) : ''}</span><span style={{ fontSize: 11, color: 'var(--mut)' }}>{t.name}</span></div>
          <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 14, padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <button type="button" className="plain to-acc" onClick={() => nav.open({ kind: 'card', vid: car.id, form: cardForm(t.c, t.k, t.idx) })} style={{ fontWeight: 600, fontSize: 15 }}>{t.c.title}</button>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,220px),1fr))', gap: 12 }}>
              {t.groups.map(([label, ps]) => (
                <div key={label} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <span className="label">{tl(label)}</span>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(96px,1fr))', gap: 6 }}>
                    {ps.map(p => <button key={p.id} type="button" className="plain" aria-label={tl('{label} photo, {title}', { label: tl(label), title: t.c.title })} onClick={() => nav.view(p.src, false, t.set)} style={{ height: 96, borderRadius: 10, backgroundImage: `url("${p.src}")`, backgroundSize: 'cover', backgroundPosition: 'center', cursor: 'zoom-in' }} />)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
