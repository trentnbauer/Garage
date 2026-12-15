import { useState } from 'react';
import type { User } from '../lib/model.ts';
import { Icon } from './icons.tsx';
import { WHATS_NEW } from './Releases.tsx';
import { appVersion, DEMO } from '../lib/store.ts';
import { installHint, installed, promptInstall } from '../screens/Tour.tsx';
import { tl } from '../lib/i18n.ts';

/** Avatar pill with the account menu. `big` is the home-page size (44px), otherwise the car header size (36px). `bare` shows the avatar alone. */
/** update: the newest release's name when this server runs an older one. */
export function AccountMenu({ me, big, bare, update, onSignOut, go }: { me: User; big?: boolean; bare?: boolean; update?: string; onSignOut: () => void; go: (view: 'settings' | 'admin' | 'mechanics') => void }) {
  const [open, setOpen] = useState(false), [hint, setHint] = useState('');
  const install = async () => { const r = await promptInstall(); if (r === null) setHint(installHint()); else setOpen(false); };
  const vtag = (x: string) => (x.startsWith('v') || x === 'dev' ? x : `v${x}`), version = appVersion();
  const av = big ? 34 : 28;
  return (
    <div style={{ position: 'relative' }}>
      {bare ? <button className="plain" onClick={() => { setOpen(!open); setHint(''); }} title={tl('{name} · account', { name: me.name })} aria-label={tl('Account')} aria-expanded={open}
        style={{ width: 36, height: 36, borderRadius: '50%', background: me.color, color: '#0b0b0b', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 14, boxShadow: open ? '0 0 0 2px var(--frame), 0 0 0 4px var(--fg)' : undefined }}>{(me.name || '?')[0].toUpperCase()}</button>
      : <button className="plain hov" onClick={() => { setOpen(!open); setHint(''); }} title={tl('Account')} aria-expanded={open}
        style={{ height: big ? 44 : 36, padding: big ? '0 12px 0 5px' : '0 10px 0 4px', borderRadius: 999, border: '1px solid var(--line2)', display: 'flex', alignItems: 'center', gap: 8, background: open ? 'var(--card2)' : 'transparent' }}>
        <span style={{ width: av, height: av, borderRadius: '50%', background: me.color, color: '#0b0b0b', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 14 }}>{(me.name || '?')[0].toUpperCase()}</span>
        <span style={{ fontSize: 13, fontWeight: 500 }}>{me.name}</span>
        <Icon n="chevron" s={14} style={{ opacity: 0.6, transform: open ? 'rotate(180deg)' : 'none' }} />
      </button>}
      {open && <>
        <div className="scrim" onClick={() => setOpen(false)} />
        <div className="menu" style={{ right: 0, top: big ? 52 : 44 }}>
          <div style={{ padding: '8px 10px 10px', borderBottom: '1px solid var(--line)', marginBottom: 4 }}>
            <div style={{ fontSize: 13, fontWeight: 600 }}>{me.name}</div>
            <div style={{ fontSize: 11, color: 'var(--mut)' }}>{tl('{x} · this device', { x: (me.role === 'admin' ? tl('Admin') : tl('Member')) })}</div>
          </div>
          {me.role === 'admin' && <button className="menu-i" onClick={() => { setOpen(false); go('admin'); }}><Icon n="shield" />{tl('Admin settings')}</button>}
          <button className="menu-i" onClick={() => { setOpen(false); go('settings'); }}><Icon n="gear" />{tl('Settings')}</button>
          <button className="menu-i" onClick={() => { setOpen(false); go('mechanics'); }}><Icon n="wrench" />{tl('Mechanics')}</button>
          {!DEMO && <button className="menu-i" onClick={() => { setOpen(false); window.dispatchEvent(new Event(WHATS_NEW)); }}><Icon n="sparkle" />{tl('What’s new')}</button>}
          {!installed() && <button className="menu-i" onClick={install}><Icon n="download" />{tl('Install Garage on this device')}</button>}
          {hint && <div role="status" style={{ padding: '4px 10px 8px', fontSize: 11, color: 'var(--mut)', lineHeight: 1.4, maxWidth: 220 }}>{hint}</div>}
          <button className="menu-i danger" onClick={() => { setOpen(false); onSignOut(); }}><Icon n="logout" />{tl('Sign out of this device')}</button>
          <div style={{ borderTop: '1px solid var(--line)', marginTop: 4, padding: '8px 10px', fontSize: 11, color: 'var(--mut)' }}>{tl('Garage')}{version && <> · {vtag(version)}</>}{update && vtag(update) !== vtag(version) && <span style={{ color: 'var(--warn)' }}> {tl('· {vtag} available', { vtag: vtag(update) })}</span>}</div>
        </div>
      </>}
    </div>
  );
}
