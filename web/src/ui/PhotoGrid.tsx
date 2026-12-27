import { useEffect, useRef, useState } from 'react';
import type { FileRef, Task } from '../lib/model.ts';
import { sideLabel } from '../lib/photos.ts';
import { Icon } from './icons.tsx';
import type { Shot } from './Lightbox.tsx';
import { isVideo } from '../lib/files.ts';
import { tl } from '../lib/i18n.ts';

/** A video's first frame with a play badge. #t=0.1 makes iOS Safari draw a frame instead of a blank box. */
export const VideoThumb = ({ src }: { src: string }) => <>
  <video src={src + '#t=0.1'} muted playsInline preload="metadata" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block', pointerEvents: 'none' }} />
  <span aria-hidden="true" style={{ position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%,-50%)', width: 28, height: 28, borderRadius: '50%', background: 'rgba(0,0,0,.65)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, paddingLeft: 2, boxSizing: 'border-box', pointerEvents: 'none' }}>▶</span>
</>;

/** A photo filling its tile. An <img>, not a background, so tiles off the screen aren't downloaded until they're scrolled to. */
export const Thumb = ({ src }: { src: string }) => <img src={src} alt="" loading="lazy" decoding="async" draggable={false} style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 10, display: 'block' }} />;

type Photo = NonNullable<Task['photos']>[number];
const tint = (v: string) => ({ background: `color-mix(in srgb, var(${v}) 16%, transparent)`, color: `var(${v})` });
const pill = { padding: '2px 7px', borderRadius: 999, fontFamily: 'var(--mono)', fontSize: 10, fontWeight: 600, letterSpacing: '.08em', textTransform: 'uppercase' } as const;
/** A photo's Before/After and side tags as small pills. */
export const PhotoTags = ({ phase, side, sideName }: { phase?: 'before' | 'after'; side?: 'left' | 'right'; sideName: (s: 'left' | 'right') => string }) => <>
  {phase && <span style={{ ...pill, ...tint(phase === 'before' ? '--warn' : '--up') }}>{phase === 'before' ? tl('Before') : tl('After')}</span>}
  {side && <span style={{ ...pill, ...tint('--info') }}>{sideName(side)}</span>}
</>;

/** What happened to repeat photos: linked from elsewhere on the car, or already here. */
export const DupNotes = ({ notes, onDismiss }: { notes: string[]; onDismiss: () => void }) => !notes.length ? null : (
  <div role="status" style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '12px 14px', borderRadius: 12, ...tint('--warn'), background: 'color-mix(in srgb, var(--warn) 12%, transparent)', fontSize: 13, lineHeight: 1.45 }}>
    <Icon n="alert" s={16} w={2.2} style={{ flex: 'none', marginTop: 2 }} />
    <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>{notes.map((n, i) => <span key={i}>{n}</span>)}</div>
    <button type="button" className="plain" onClick={onDismiss} style={{ fontSize: 12, color: 'var(--dim)', padding: '2px 4px' }}>{tl('Dismiss')}</button>
  </div>);

/** The task photo grid: tiles with remove ×, draw ✎ (only once the task is saved), a tag button (Before/After and side), and an "Add or drop" tile. */
export function PhotoGrid({ photos, files = [], set, setFiles, title, sideName = s => sideLabel({}, s), onView, onOpen, onDraw, onAdd, busy, three }: {
  photos: Photo[]; files?: FileRef[]; set: (p: Photo[]) => void; setFiles?: (f: FileRef[]) => void; title?: string; sideName?: (s: 'left' | 'right') => string; onView: (src: string, video?: boolean, set?: Shot[]) => void; onOpen?: (f: FileRef) => void; onDraw?: (src: string) => void;
  onAdd: (fs: File[]) => void; busy?: string; three?: boolean;
}) {
  const [open, setOpen] = useState<{ id: string; right: boolean } | null>(null), menu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const out = (e: PointerEvent) => { if (!menu.current?.parentElement?.contains(e.target as Node)) setOpen(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(null); } };
    document.addEventListener('pointerdown', out); window.addEventListener('keydown', esc, true);
    return () => { document.removeEventListener('pointerdown', out); window.removeEventListener('keydown', esc, true); };
  }, [open]);
  const shots: Shot[] = [...photos.map(p => ({ src: p.src, phase: p.phase, side: p.side, sideName: p.side && sideName(p.side), title })), ...files.filter(f => isVideo(f.type)).map(f => ({ src: f.src, video: true, title, meta: f.name }))];
  const tag = (p: Photo, k: 'phase' | 'side', v: string) => set(photos.map(x => (x.id === p.id ? { ...x, [k]: x[k] === v ? undefined : v } : x)));
  const seg = (p: Photo, k: 'phase' | 'side', label: string, opts: [string, string][]) => <>
    <span className="label">{label}</span>
    <div role="radiogroup" aria-label={label} style={{ display: 'grid', gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: 4, padding: 3, borderRadius: 10, background: 'var(--card)' }}>
      {opts.map(([v, l]) => { const on = p[k] === v; return <button key={v} type="button" role="radio" aria-checked={on} className="plain" onClick={() => tag(p, k, v)} style={{ height: 32, borderRadius: 8, fontSize: 12, fontWeight: 600, textAlign: 'center', background: on ? 'var(--acc)' : 'transparent', color: on ? 'var(--accfg)' : 'var(--dim)' }}>{l}</button>; })}
    </div>
  </>;
  const dot = { position: 'absolute', width: 22, height: 22, borderRadius: '50%', background: 'rgba(0,0,0,.65)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' } as const;
  return (
    <div style={{ display: 'grid', gridTemplateColumns: three ? 'repeat(3,minmax(0,1fr))' : 'repeat(auto-fill,minmax(100px,108px))', gap: 8, alignItems: 'start' }}>
      {photos.map((p, i) => (
        <div key={p.id} style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ position: 'relative', height: three ? 104 : 96, borderRadius: 10, overflow: 'hidden', background: 'var(--card2)' }}>
            <button type="button" className="plain" aria-label={tl('View photo {x}', { x: i + 1 })} onClick={() => onView(p.src, false, shots)} style={{ width: '100%', height: '100%', cursor: 'zoom-in' }}><Thumb src={p.src} /></button>
            {onDraw && <button type="button" className="plain" title={tl('Draw on this photo in the whiteboard')} aria-label={tl('Draw on photo {x}', { x: i + 1 })} onClick={() => onDraw(p.src)} style={{ ...dot, right: 4, bottom: 4 }}><Icon n="whiteboard" s={11} /></button>}
            <button type="button" className="plain" title={tl('Remove photo')} aria-label={tl('Remove photo {x}', { x: i + 1 })} onClick={() => set(photos.filter(x => x.id !== p.id))} style={{ ...dot, top: 4, right: 4 }}><Icon n="x" s={12} /></button>
          </div>
          <button type="button" className="plain" aria-expanded={open?.id === p.id} title={tl('Tag before or after, and the side')} aria-label={tl('Tags for photo {x}', { x: i + 1 })}
            onClick={e => { const r = e.currentTarget.getBoundingClientRect(); setOpen(open?.id === p.id ? null : { id: p.id, right: r.left + 236 > window.innerWidth - 8 }); }}
            style={{ minHeight: 28, padding: '3px 4px', borderRadius: 8, border: `1px solid ${open?.id === p.id ? 'var(--fg)' : 'var(--line2)'}`, display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center' }}>
            {p.phase || p.side ? <PhotoTags phase={p.phase} side={p.side} sideName={sideName} /> : <span style={{ fontSize: 12, color: 'var(--mut)', padding: '0 4px' }}>{tl('+ Tag')}</span>}
          </button>
          {open?.id === p.id && <div ref={menu} role="dialog" aria-label={tl('Tag this photo')} style={{ position: 'absolute', top: '100%', marginTop: 4, [open.right ? 'right' : 'left']: 0, zIndex: 5, width: 236, boxSizing: 'border-box', padding: 12, borderRadius: 14, background: 'var(--card2)', border: '1px solid var(--line2)', boxShadow: 'var(--shadow)', display: 'flex', flexDirection: 'column', gap: 8 }}>
            {seg(p, 'phase', tl('When'), [['before', tl('Before')], ['after', tl('After')]])}
            {seg(p, 'side', tl('Side'), [['left', sideName('left')], ['right', sideName('right')]])}
            <span style={{ fontSize: 11, color: 'var(--mut)', lineHeight: 1.4 }}>{tl('Tap a selected one again to clear it.')}</span>
          </div>}
        </div>
      ))}
      {files.filter(file => isVideo(file.type)).map(file => <div key={file.id} style={{ position: 'relative', height: three ? 104 : 96, borderRadius: 10, overflow: 'hidden', background: 'var(--card2)' }}>
        <button type="button" className="plain" aria-label={tl('Play {name}', { name: file.name })} title={file.name} onClick={() => onView(file.src, true, shots)} style={{ width: '100%', height: '100%', cursor: 'pointer', display: 'block' }}><VideoThumb src={file.src} /></button>
        {setFiles && <button type="button" className="plain" title={tl('Remove video')} aria-label={tl('Remove {name}', { name: file.name })} onClick={() => setFiles(files.filter(x => x.id !== file.id))} style={{ ...dot, top: 4, right: 4 }}><Icon n="x" s={12} /></button>}
      </div>)}
      {files.filter(file => !isVideo(file.type)).map(file => { const dot2 = file.name.lastIndexOf('.'), stem = dot2 > 0 ? file.name.slice(0, dot2) : file.name, ext = dot2 > 0 ? file.name.slice(dot2 + 1) : '';
        return <div key={file.id} style={{ position: 'relative', height: three ? 104 : 96, boxSizing: 'border-box', padding: '10px 8px 8px', borderRadius: 10, background: 'var(--card2)', display: 'flex', flexDirection: 'column', gap: 6 }}>
          <Icon n="file" s={18} style={{ color: 'var(--mut)' }} />
          {onOpen ? <button type="button" className="plain to-acc" onClick={() => onOpen(file)} title={tl('Preview {name}', { name: file.name })} style={{ fontSize: 12, lineHeight: 1.3, textAlign: 'left', color: 'var(--acc)', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', overflowWrap: 'anywhere', paddingRight: 4 }}>{stem}</button>
            : <a href={file.src} download={file.name} title={file.name} style={{ fontSize: 12, lineHeight: 1.3, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', overflowWrap: 'anywhere' }}>{stem}</a>}
          {ext && <span className="mono" style={{ marginTop: 'auto', fontSize: 10, color: 'var(--mut)', textTransform: 'uppercase' }}>{ext}</span>}
          {setFiles && <button type="button" className="plain" title={tl('Remove file')} aria-label={tl('Remove {name}', { name: file.name })} onClick={() => setFiles(files.filter(x => x.id !== file.id))} style={{ ...dot, top: 4, right: 4 }}><Icon n="x" s={12} /></button>}
        </div>; })}
      <label className="drop" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); onAdd([...e.dataTransfer.files]); }} style={{ cursor: 'pointer', height: three ? 104 : 96, borderRadius: 10, border: '1px dashed var(--line2)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 4, color: 'var(--mut)', fontSize: 12 }}>
        <Icon n="camera" s={18} /><span style={{ textAlign: 'center', padding: '0 6px' }}>{busy || tl('Add or drop')}</span>
        <input type="file" multiple disabled={!!busy} onChange={e => { const fs = [...(e.target.files || [])]; e.target.value = ''; onAdd(fs); }} style={{ display: 'none' }} />
      </label>
    </div>
  );
}
