import { useEffect, useState } from 'react';
import type { User } from '../lib/model.ts';
import { Icon } from './icons.tsx';
import { WHATS_NEW } from './Releases.tsx';
import { DEMO } from '../lib/store.ts';

/** Avatar pill with the account menu. `big` is the home-page size (44px), otherwise the car header size (36px). `bare` shows the avatar alone. */
export function AccountMenu({ me, big, bare, onSwitch, onSignOut, go }: { me: User; big?: boolean; bare?: boolean; onSwitch: () => void; onSignOut: () => void; go: (view: 'settings' | 'admin' | 'mechanics') => void }) {
  const [open, setOpen] = useState(false);
  const [version, setVersion] = useState<string>(() => import.meta.env.VITE_DEMO_VERSION || '');
  useEffect(() => {
    if (!open || version) return;
    let active = true;
    fetch('/api/state', { credentials: 'same-origin' }).then(r => r.ok ? r.json() : null).then(j => { if (active && typeof j?.appVersion === 'string') setVersion(j.appVersion); }).catch(() => {});
    return () => { active = false; };
  }, [open, version]);
  const av = big ? 34 : 28;
  return (
    <div style={{ position: 'relative' }}>
      {bare ? <button className="plain" onClick={() => setOpen(!open)} title={`${me.name} · account`} aria-label="Account" aria-expanded={open}
        style={{ width: 36, height: 36, borderRadius: '50%', background: me.color, color: '#0d0e10', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 14, boxShadow: open ? '0 0 0 2px var(--frame), 0 0 0 4px var(--fg)' : undefined }}>{(me.name || '?')[0].toUpperCase()}</button>
      : <button className="plain hov" onClick={() => setOpen(!open)} title="Account" aria-expanded={open}
        style={{ height: big ? 44 : 36, padding: big ? '0 12px 0 5px' : '0 10px 0 4px', borderRadius: 999, border: '1px solid var(--line2)', display: 'flex', alignItems: 'center', gap: 8, background: open ? 'var(--card2)' : 'transparent' }}>
        <span style={{ width: av, height: av, borderRadius: '50%', background: me.color, color: '#0d0e10', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 14 }}>{(me.name || '?')[0].toUpperCase()}</span>
        <span style={{ fontSize: 13, fontWeight: 500 }}>{me.name}</span>
        <Icon n="chevron" s={14} style={{ opacity: 0.6, transform: open ? 'rotate(180deg)' : 'none' }} />
      </button>}
      {open && <>
        <div className="scrim" onClick={() => setOpen(false)} />
        <div className="menu" style={{ right: 0, top: big ? 52 : 44 }}>
          <div style={{ padding: '8px 10px 10px', borderBottom: '1px solid var(--line)', marginBottom: 4 }}>
            <div style={{ fontSize: 13, fontWeight: 600 }}>{me.name}</div>
            <div style={{ fontSize: 11, color: 'var(--mut)' }}>{(me.role === 'admin' ? 'Admin' : 'Member') + ' · this device'}</div>
          </div>
          {me.role === 'admin' && <button className="menu-i" onClick={() => { setOpen(false); go('admin'); }}><Icon n="shield" />Admin settings</button>}
          <button className="menu-i" onClick={() => { setOpen(false); go('settings'); }}><Icon n="gear" />Settings</button>
          <button className="menu-i" onClick={() => { setOpen(false); go('mechanics'); }}><Icon n="wrench" />Mechanics</button>
          {!DEMO && <button className="menu-i" onClick={() => { setOpen(false); window.dispatchEvent(new Event(WHATS_NEW)); }}><Icon n="sparkle" />What’s new</button>}
          <button className="menu-i" onClick={() => { setOpen(false); onSwitch(); }}><Icon n="users" />Switch person</button>
          <button className="menu-i danger" onClick={() => { setOpen(false); onSignOut(); }}><Icon n="logout" />Sign out of this device</button>
          <div style={{ borderTop: '1px solid var(--line)', marginTop: 4, padding: '8px 10px', fontSize: 11, color: 'var(--mut)' }}>Garage · {version ? (version.startsWith('v') || version === 'dev' ? version : `v${version}`) : 'Version unavailable'}</div>
        </div>
      </>}
    </div>
  );
}
