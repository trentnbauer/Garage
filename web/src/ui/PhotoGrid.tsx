import type { FileRef, Task } from '../lib/model.ts';
import { Icon } from './icons.tsx';
import type { Shot } from './Lightbox.tsx';
import { isVideo } from '../lib/files.ts';
import { tl } from '../lib/i18n.ts';

/** A video's first frame with a play badge. #t=0.1 makes iOS Safari draw a frame instead of a blank box. */
export const VideoThumb = ({ src }: { src: string }) => <>
  <video src={src + '#t=0.1'} muted playsInline preload="metadata" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block', pointerEvents: 'none' }} />
  <span aria-hidden="true" style={{ position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%,-50%)', width: 28, height: 28, borderRadius: '50%', background: 'rgba(0,0,0,.65)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, paddingLeft: 2, boxSizing: 'border-box', pointerEvents: 'none' }}>▶</span>
</>;

type Photo = NonNullable<Task['photos']>[number];
/** The task photo grid: tiles with remove ×, draw ✎ (only once the task is saved), a Before/After tag, and an "Add or drop" tile. */
export function PhotoGrid({ photos, files = [], set, setFiles, title, onView, onOpen, onDraw, onAdd, busy, three }: {
  photos: Photo[]; files?: FileRef[]; set: (p: Photo[]) => void; setFiles?: (f: FileRef[]) => void; title?: string; onView: (src: string, video?: boolean, set?: Shot[]) => void; onOpen?: (f: FileRef) => void; onDraw?: (src: string) => void;
  onAdd: (fs: File[]) => void; busy?: string; three?: boolean;
}) {
  const shots: Shot[] = [...photos.map(p => ({ src: p.src, phase: p.phase, title })), ...files.filter(f => isVideo(f.type)).map(f => ({ src: f.src, video: true, title, meta: f.name }))];
  const dot = { position: 'absolute', width: 22, height: 22, borderRadius: '50%', background: 'rgba(0,0,0,.65)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' } as const;
  return (
    <div style={{ display: 'grid', gridTemplateColumns: three ? 'repeat(3,minmax(0,1fr))' : 'repeat(auto-fill,minmax(100px,108px))', gap: 8 }}>
      {photos.map((p, i) => (
        <div key={p.id} style={{ position: 'relative', height: three ? 104 : 96, borderRadius: 10, overflow: 'hidden', background: 'var(--card2)' }}>
          <button type="button" className="plain" aria-label={tl('View photo {x}', { x: i + 1 })} onClick={() => onView(p.src, false, shots)} style={{ width: '100%', height: '100%', backgroundImage: `url("${p.src}")`, backgroundSize: 'cover', backgroundPosition: 'center', cursor: 'zoom-in' }} />
          {onDraw && <button type="button" className="plain" title={tl('Draw on this photo in the whiteboard')} aria-label={tl('Draw on photo {x}', { x: i + 1 })} onClick={() => onDraw(p.src)} style={{ ...dot, right: 4, bottom: 4 }}><Icon n="whiteboard" s={11} /></button>}
          <button type="button" className="plain" title={tl('Tag as before or after')} onClick={() => set(photos.map(x => (x.id === p.id ? { ...x, phase: !x.phase ? 'before' : x.phase === 'before' ? 'after' : undefined } : x)))} style={{ position: 'absolute', left: 4, bottom: 4, height: 20, padding: '0 7px', borderRadius: 999, fontSize: 10, fontWeight: 600, display: 'flex', alignItems: 'center', background: p.phase ? 'var(--acc)' : 'rgba(0,0,0,.65)', color: p.phase ? 'var(--accfg)' : '#fff' }}>{p.phase === 'before' ? tl('Before') : p.phase === 'after' ? tl('After') : tl('+ Tag')}</button>
          <button type="button" className="plain" title={tl('Remove photo')} aria-label={tl('Remove photo {x}', { x: i + 1 })} onClick={() => set(photos.filter(x => x.id !== p.id))} style={{ ...dot, top: 4, right: 4 }}><Icon n="x" s={12} /></button>
        </div>
      ))}
      {files.filter(file => isVideo(file.type)).map(file => <div key={file.id} style={{ position: 'relative', height: three ? 104 : 96, borderRadius: 10, overflow: 'hidden', background: 'var(--card2)' }}>
        <button type="button" className="plain" aria-label={tl('Play {name}', { name: file.name })} title={file.name} onClick={() => onView(file.src, true, shots)} style={{ width: '100%', height: '100%', cursor: 'pointer', display: 'block' }}><VideoThumb src={file.src} /></button>
        {setFiles && <button type="button" className="plain" title={tl('Remove video')} aria-label={tl('Remove {name}', { name: file.name })} onClick={() => setFiles(files.filter(x => x.id !== file.id))} style={{ ...dot, top: 4, right: 4 }}><Icon n="x" s={12} /></button>}
      </div>)}
      {files.filter(file => !isVideo(file.type)).map(file => <div key={file.id} style={{ position: 'relative', minHeight: 96, padding: 8, borderRadius: 10, background: 'var(--card2)', overflowWrap: 'anywhere' }}>
        {onOpen ? <button type="button" className="plain to-acc" onClick={() => onOpen(file)} title={tl('Preview {name}', { name: file.name })} style={{ fontSize: 12, textAlign: 'left', color: 'var(--acc)', overflowWrap: 'anywhere' }}>{file.name}</button> : <a href={file.src} download={file.name} style={{ fontSize: 12 }}>{file.name}</a>}
        {setFiles && <button type="button" className="plain" aria-label={tl('Remove {name}', { name: file.name })} onClick={() => setFiles(files.filter(x => x.id !== file.id))}><Icon n="x" s={12} /></button>}
      </div>)}
      <label className="drop" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); onAdd([...e.dataTransfer.files]); }} style={{ cursor: 'pointer', height: three ? 104 : 96, borderRadius: 10, border: '1px dashed var(--line2)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 4, color: 'var(--mut)', fontSize: 12 }}>
        <Icon n="camera" s={18} /><span style={{ textAlign: 'center', padding: '0 6px' }}>{busy || tl('Add or drop')}</span>
        <input type="file" multiple disabled={!!busy} onChange={e => { const fs = [...(e.target.files || [])]; e.target.value = ''; onAdd(fs); }} style={{ display: 'none' }} />
      </label>
    </div>
  );
}
