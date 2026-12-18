import { useEffect, useRef, useState } from 'react';
import { Icon } from './icons.tsx';
import { tl } from '../lib/i18n.ts';
import { comparePair, type Shot } from '../lib/shots.ts';
export type { Shot };

const ZOOMS = [1, 1.5, 2, 3];
const round = { border: 0, borderRadius: 999, background: 'rgba(255,255,255,.1)', color: '#f2f2f2', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flex: 'none' } as const;
const SideTag = ({ text }: { text: string }) => <span className="mono" style={{ padding: '2px 8px', borderRadius: 999, fontSize: 10, fontWeight: 600, letterSpacing: '.1em', textTransform: 'uppercase', background: 'color-mix(in srgb, var(--info) 16%, transparent)', color: 'var(--info)' }}>{text}</span>;
const Tag = ({ phase }: { phase: 'before' | 'after' }) => <span className="mono" style={{ padding: '2px 8px', borderRadius: 999, fontSize: 10, fontWeight: 600, letterSpacing: '.1em', textTransform: 'uppercase', background: `color-mix(in srgb, var(${phase === 'before' ? '--warn' : '--up'}) 16%, transparent)`, color: `var(${phase === 'before' ? '--warn' : '--up'})` }}>{phase === 'before' ? tl('Before') : tl('After')}</span>;

/** Photos and videos full screen: close, arrows and thumbnails through the set, a caption, zoom (buttons, double-click, pinch, drag to look around) and Before/After compare. On a phone: swipe for the next photo, swipe down to close. */
export function Lightbox({ src, video, set, narrow, sideName, onClose }: { src: string; video?: boolean; set?: Shot[]; narrow: boolean; sideName: (s: 'left' | 'right') => string; onClose: () => void }) {
  const shots = set?.some(x => x.src === src) ? set : [{ src, video }];
  const [i, setI] = useState(() => Math.max(0, shots.findIndex(x => x.src === src)));
  const [z, setZ] = useState(1), [at, setAt] = useState({ x: 0, y: 0 }), [cmp, setCmp] = useState(false);
  const cur = shots[i], many = shots.length > 1, pair = comparePair(shots, i), comparing = cmp && !!pair;
  const go = (n: number) => { setI((n + shots.length) % shots.length); setZ(1); setAt({ x: 0, y: 0 }); };
  const zoomTo = (n: number) => { const v = Math.min(3, Math.max(1, n)); setZ(v); if (v === 1) setAt({ x: 0, y: 0 }); };
  const zoomIn = () => zoomTo(ZOOMS.find(x => x > z + 0.01) ?? 3), zoomOut = () => zoomTo([...ZOOMS].reverse().find(x => x < z - 0.01) ?? 1);
  const close = useRef(onClose); close.current = onClose;
  const st = useRef({ go, zoomIn, zoomOut, zoomTo, i }); st.current = { go, zoomIn, zoomOut, zoomTo, i };

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const s = st.current;
      if (e.key === 'Escape') { e.stopImmediatePropagation(); close.current(); }
      else if (e.key === 'ArrowLeft') s.go(s.i - 1);
      else if (e.key === 'ArrowRight') s.go(s.i + 1);
      else if (e.key === '+' || e.key === '=') s.zoomIn();
      else if (e.key === '-') s.zoomOut();
      else if (e.key === '0') s.zoomTo(1);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', h, true); return () => window.removeEventListener('keydown', h, true);
  }, []);

  // Pointers: one drags (pans when zoomed, swipes when not), two pinch.
  const onImg = useRef(false), pts = useRef(new Map<number, { x: number; y: number }>()), g = useRef<{ x: number; y: number; at: { x: number; y: number }; d?: number; z: number; t: number } | null>(null);
  const down = (e: React.PointerEvent) => {
    onImg.current = e.target !== e.currentTarget;
    if (cur.video || (e.target as HTMLElement).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId); pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const ps = [...pts.current.values()];
    g.current = { x: e.clientX, y: e.clientY, at, z, t: Date.now(), d: ps.length === 2 ? Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y) : undefined };
  };
  const move = (e: React.PointerEvent) => {
    if (!pts.current.has(e.pointerId) || !g.current) return;
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const ps = [...pts.current.values()], s = g.current;
    if (ps.length === 2 && s.d) zoomTo(s.z * Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y) / s.d);
    else if (z > 1) setAt({ x: s.at.x + e.clientX - s.x, y: s.at.y + e.clientY - s.y });
  };
  const up = (e: React.PointerEvent) => {
    const s = g.current, pinched = pts.current.size > 1;
    pts.current.delete(e.pointerId);
    if (!s || pinched || pts.current.size) return;
    g.current = null;
    const dx = e.clientX - s.x, dy = e.clientY - s.y;
    if (z > 1 || Date.now() - s.t > 800) return;
    if (many && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) go(i + (dx < 0 ? 1 : -1));
    else if (narrow && dy > 80 && dy > Math.abs(dx)) onClose();
  };

  const caption = <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
    {cur.title && <span style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: narrow ? 20 : 22, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{cur.title}</span>}
    <div className="mono" style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: '#8f8f8f', minWidth: 0 }}>
      {cur.phase && <Tag phase={cur.phase} />}{cur.side && <SideTag text={sideName(cur.side)} />}
      <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{[cur.meta, many && !narrow ? tl('{n} of {total}', { n: i + 1, total: shots.length }) : ''].filter(Boolean).join(' · ')}</span>
    </div>
  </div>;
  const closeBtn = <button type="button" onClick={onClose} title={tl('Close')} aria-label={tl('Close')} style={{ ...round, width: 44, height: 44 }}><Icon n="x" s={20} /></button>;
  const cmpBtn = pair && <button type="button" aria-pressed={comparing} onClick={() => { setCmp(!cmp); zoomTo(1); }} style={{ ...round, borderRadius: 10, height: narrow ? 44 : 40, padding: '0 14px', gap: 8, fontSize: narrow ? 14 : 13, fontWeight: 600, flex: narrow ? 1 : 'none', background: comparing ? '#ececec' : 'rgba(255,255,255,.1)', color: comparing ? '#0b0b0b' : '#f2f2f2' }}>
    {!narrow && <Icon n="compare" s={16} />}{comparing && narrow ? tl('Back to one photo') : tl('Compare before and after')}</button>;
  const arrow = (d: -1 | 1, style?: React.CSSProperties) => <button type="button" onClick={e => { e.stopPropagation(); go(i + d); }} title={d < 0 ? tl('Previous photo') : tl('Next photo')} aria-label={d < 0 ? tl('Previous photo') : tl('Next photo')} style={{ ...round, width: narrow ? 44 : 48, height: narrow ? 44 : 48, ...style }}><Icon n="chevron" s={22} w={2.2} style={{ transform: `rotate(${d < 0 ? 90 : -90}deg)` }} /></button>;

  const stage = comparing ? <div style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: narrow ? 'minmax(0,1fr)' : 'repeat(2,minmax(0,1fr))', gridTemplateRows: narrow ? 'repeat(2,minmax(0,1fr))' : 'minmax(0,1fr)', gap: narrow ? 8 : 12, margin: narrow ? '0 12px' : '0 24px' }}>
    {pair!.map(p => <figure key={p.src} style={{ margin: 0, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ flex: 1, minHeight: 0, borderRadius: 14, overflow: 'hidden', background: '#0e0e0e', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><img src={p.src} alt={p.phase === 'before' ? tl('Before') : tl('After')} style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} /></div>
      <figcaption className="mono" style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: '#8f8f8f' }}><Tag phase={p.phase!} />{p.side && <SideTag text={sideName(p.side)} />}{p.meta}</figcaption>
    </figure>)}
  </div>
    : <div onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onClick={() => { if (!onImg.current && z === 1 && !cur.video) onClose(); }} onDoubleClick={() => { if (!cur.video) zoomTo(z > 1 ? 1 : 2); }}
      style={{ flex: 1, minHeight: 0, position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', margin: narrow ? 0 : '0 24px', touchAction: 'none', cursor: cur.video ? 'default' : z > 1 ? 'grab' : 'zoom-in' }}>
      {cur.video ? <video key={cur.src} src={cur.src} controls autoPlay playsInline aria-label={tl('Video')} style={{ maxWidth: '100%', maxHeight: '100%' }} />
        : <img key={cur.src} src={cur.src} alt={cur.phase ? (cur.phase === 'before' ? tl('Before') : tl('After')) : tl('Photo')} draggable={false}
          style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', transform: `translate(${at.x}px,${at.y}px) scale(${z})`, transition: g.current ? 'none' : 'transform .15s', userSelect: 'none' }} />}
      {many && !narrow && <>{arrow(-1, { position: 'absolute', left: 12, top: '50%', marginTop: -24, background: 'rgba(0,0,0,.55)' })}{arrow(1, { position: 'absolute', right: 12, top: '50%', marginTop: -24, background: 'rgba(0,0,0,.55)' })}</>}
    </div>;

  return <div role="dialog" aria-modal="true" aria-label={tl('Photo')} style={{ position: 'fixed', inset: 0, zIndex: 80, background: '#050505', color: '#f2f2f2', display: 'flex', flexDirection: 'column' }}>
    {narrow ? <>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '14px 12px 8px 16px' }}>
        <span className="mono" style={{ fontSize: 13, color: '#a8a8a8' }}>{many ? `${i + 1} / ${shots.length}` : ''}</span>{closeBtn}
      </div>
      {stage}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: '14px 16px calc(20px + env(safe-area-inset-bottom))' }}>
        {(cur.title || cur.phase || cur.meta) && caption}
        {(many || pair) && <div style={{ display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'space-between' }}>{many && arrow(-1)}{cmpBtn}{many && arrow(1)}</div>}
        {!cur.video && <span style={{ fontSize: 12, color: '#8f8f8f', textAlign: 'center' }}>{many ? tl('Swipe for the next photo · pinch or double-tap to zoom · swipe down to close') : tl('Pinch or double-tap to zoom · swipe down to close')}</span>}
      </div>
    </> : <>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, padding: '16px 20px 12px 24px' }}>
        {caption}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {!comparing && !cur.video && <div role="group" aria-label={tl('Zoom')} style={{ display: 'flex', alignItems: 'center', gap: 2, padding: 2, borderRadius: 10, background: 'rgba(255,255,255,.08)' }}>
            {([['minus', tl('Zoom out'), zoomOut], ['', tl('Fit to screen'), () => zoomTo(1)], ['plus', tl('Zoom in'), zoomIn]] as const).map(([n, l, fn]) =>
              <button key={l} type="button" onClick={fn} title={l} aria-label={l} className={n ? undefined : 'mono'} style={{ ...round, borderRadius: 8, background: 'transparent', height: 36, minWidth: n ? 36 : 56, fontSize: 12, fontWeight: 600 }}>{n ? <Icon n={n} s={18} /> : z === 1 ? tl('Fit') : `${Math.round(z * 100)}%`}</button>)}
          </div>}
          {cmpBtn}
          <span style={{ width: 4 }} />{closeBtn}
        </div>
      </div>
      {stage}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, padding: '14px 24px 18px', minHeight: 48 }}>
        <div role="tablist" aria-label={tl('Photos')} style={{ display: 'flex', gap: 8, overflowX: 'auto', minWidth: 0 }}>
          {many && shots.map((x, k) => <button key={x.src} type="button" role="tab" aria-selected={k === i} aria-label={tl('Photo {n}', { n: k + 1 })} onClick={() => go(k)}
            style={{ flex: 'none', width: 64, height: 48, padding: 0, border: 0, borderRadius: 8, overflow: 'hidden', cursor: 'pointer', boxShadow: k === i ? '0 0 0 2px #ececec inset' : 'none', opacity: k === i ? 1 : 0.55, background: x.video ? '#1d1d1d' : `center / cover url("${x.src}")` }}>{x.video && <Icon n="camera" s={16} />}</button>)}
        </div>
        <span style={{ fontSize: 12, color: '#8f8f8f', whiteSpace: 'nowrap' }}>{[many ? tl('← → next photo') : '', cur.video ? '' : tl('double-click to zoom, drag to look around'), tl('Esc closes')].filter(Boolean).join(' · ')}</span>
      </div>
    </>}
  </div>;
}
