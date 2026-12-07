// What's new (account menu, anyone) and the update notice admins see once per session while a newer release is out.
import { useEffect, useState } from 'react';
import { Modal } from './Dialog.tsx';

type Rel = { name: string; date: string; url: string; items: string[] };
type Info = { current: string; releases: Rel[]; all: Rel[]; source: string };
const CMD = 'docker compose pull && docker compose up -d';
/** The account menu opens What's new with this event. */
export const WHATS_NEW = 'garage:whatsnew';
/** The update notification opens the update notice with this event. */
export const SHOW_UPDATE = 'garage:update';

export function Releases({ admin }: { admin: boolean }) {
  const [info, setInfo] = useState<Info | null>(null), [show, setShow] = useState<'' | 'update' | 'news'>(''), [copied, setCopied] = useState(false);
  useEffect(() => {
    let on = true;
    fetch('/api/releases', { credentials: 'same-origin' }).then(r => (r.ok ? r.json() : null)).then(j => { if (on && j) setInfo(j); }).catch(() => {});
    const h = () => setShow('news'), u = () => setShow('update'); window.addEventListener(WHATS_NEW, h); window.addEventListener(SHOW_UPDATE, u);
    return () => { on = false; window.removeEventListener(WHATS_NEW, h); window.removeEventListener(SHOW_UPDATE, u); };
  }, []);
  useEffect(() => {
    if (!admin || !info?.releases.length) return;
    try {
      if (sessionStorage.getItem('garage-upd-shown') || Number(localStorage.getItem('garage-upd-remind') || 0) > Date.now()) return;
      sessionStorage.setItem('garage-upd-shown', '1');
    } catch { /* storage blocked: shown each load */ }
    setShow('update');
  }, [admin, info]);
  if (!show) return null;

  const upd = show === 'update', list = (upd ? info?.releases : info?.all) || [], ver = 'v' + (info?.current || '').replace(/^v/, '');
  const close = () => setShow('');
  return (
    <Modal width={600} title={upd ? `Garage ${list[0]?.name || ''} is available` : 'What’s new'} sub={!info ? 'Loading…' : upd ? `You’re on ${ver}. Run this where Garage’s compose file is to update:` : `You’re on ${ver}.`} onClose={close}>
      {upd && <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 10, border: '1px solid var(--line2)', background: 'var(--card2)' }}>
        <code className="mono" style={{ flex: 1, fontSize: 12.5 }}>{CMD}</code>
        <button type="button" className="plain dim" style={{ fontSize: 12.5 }} onClick={() => navigator.clipboard?.writeText(CMD).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }).catch(() => {})}>{copied ? 'Copied' : 'Copy'}</button>
      </div>}
      <div style={{ display: 'flex', flexDirection: 'column', maxHeight: 360, overflow: 'auto' }}>
        {info && !list.length && <p style={{ fontSize: 13.5, color: 'var(--mut)' }}>No release notes to show.</p>}
        {list.map(r => <div key={r.url} style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '14px 0', borderTop: '1px solid var(--line)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}><a href={r.url} target="_blank" rel="noopener noreferrer" style={{ fontWeight: 600, fontSize: 14, color: 'var(--fg)' }}>{r.name} ↗</a><span className="mono" style={{ fontSize: 12, color: 'var(--mut)' }}>{r.date}</span></div>
          {r.items.map((it, i) => <div key={i} style={{ display: 'flex', gap: 10, fontSize: 13.5, color: 'var(--mut)', lineHeight: 1.5 }}><span aria-hidden="true">–</span><span>{it}</span></div>)}
        </div>)}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span style={{ flex: 1, fontSize: 12, color: 'var(--mut)' }}>{info?.source === 'none' ? 'Couldn’t reach GitHub' : 'From GitHub releases'}</span>
        {upd && <button type="button" className="btn" onClick={() => { try { localStorage.setItem('garage-upd-remind', String(Date.now() + 86_400_000)); } catch { /* */ } close(); }}>Remind me tomorrow</button>}
        <button type="button" className="btn-p" onClick={close}>{upd ? 'Close' : 'Got it'}</button>
      </div>
    </Modal>
  );
}
