import { type CSSProperties, type FormEvent, useEffect, useState } from 'react';
import { ssoNames, UCOLORS } from '../lib/model.ts';
import { DEMO, type Store } from '../lib/store.ts';
import { passkeySignIn, pkError } from '../lib/passkey.ts';
import { Join } from './FirstVisit.tsx';
import { Icon, type IconName } from '../ui/icons.tsx';
import { tl } from '../lib/i18n.ts';

const FEATURES: [IconName, string, string][] = [
  ['wrench', tl('Service history'), tl('Every job with parts, costs, notes and receipts.')],
  ['bell', tl('Reminders that know'), tl('Due by date or distance, estimated from how you drive.')],
  ['board', tl('To-do'), tl('Services, repairs and mods in one place. Due jobs appear by themselves; finish one and it goes into history.')],
  ['file', tl('Ready to sell'), tl('Export a paperwork pack for the next owner in one click.')],
];

export function Login({ store, narrow }: { store: Store; narrow: boolean }) {
  const g = store.g!, on = g.auth.signins;
  const oauth = on && !!g.auth.google, only = oauth && g.auth.oEnforce !== false; // only: OAuth2 is enforced, so no profiles
  const users = only ? [] : g.users.filter(u => !u.removed);
  const [pinFor, setPinFor] = useState<string | null>(null);
  const [pin, setPin] = useState(''), [err, setErr] = useState(''), [setupCode, setSetupCode] = useState('');
  const [adding, setAdding] = useState(false), [invite, setInvite] = useState<{ id: string; code: string } | null>(null);
  const [tfa, setTfa] = useState<{ ticket: string; name: string; totp?: boolean; passkey?: boolean } | null>(null), [code, setCode] = useState('');
  const pkOn = g.auth.tfaPasskey !== false && !DEMO;
  // Back from the OAuth2 provider: an error to show, or the second step to finish.
  useEffect(() => {
    const q = new URLSearchParams(location.search), e = q.get('oauth'), t = q.get('tfa'), iu = q.get('user'), ic = q.get('setup');
    if (iu && ic && !only) setInvite({ id: iu, code: ic.toUpperCase().slice(0, 12) });
    if (!e && !t && !(iu || ic)) return;
    if (e) setErr(e);
    if (t) setTfa({ ticket: t, name: q.get('name') || '', totp: q.get('totp') === '1', passkey: q.get('passkey') === '1' });
    history.replaceState(null, '', location.pathname);
  }, []);
  const pkGo = async (ticket?: string) => { setErr(''); try { await passkeySignIn(ticket); await store.api('GET', '/api/state'); } catch (e) { setErr(pkError(e)); } };
  const [nu, setNu] = useState({ name: '', pin: '', color: UCOLORS[users.length % UCOLORS.length] });
  const needPin = (u: typeof users[0]) => on || u.role === 'admin';
  const px = users.find(u => u.id === pinFor), setting = !!px && !px.hasPin;
  const needSetup = setting && g.users.some(u => u.hasPin); // the server asks for an admin's setup code once anyone has a PIN
  const canCode = !!px && !!px.hasTotp && !px.must2 && g.auth.tfaTotp !== false && !setting; // with two-factor required, the code comes after the PIN, not instead of it
  const result = (r: { error?: string; ticket?: string; totp?: boolean; passkey?: boolean }, name: string) => { if (r.ticket) { setTfa({ ticket: r.ticket, name, totp: r.totp, passkey: r.passkey }); setPinFor(null); setCode(''); setErr(''); } else if (r.error) { setErr(r.error); setPin(''); } };

  const pick = async (u: typeof users[0]) => {
    setAdding(false); setErr('');
    if (u.hasPin || needPin(u)) { setPinFor(u.id); setPin(''); setTfa(null); return; }
    result(await store.login(u.id, {}), u.name);
  };
  const submitPin = async (e: FormEvent) => {
    e.preventDefault(); if (!px) return;
    if (setting && pin.length < 4) { setErr(tl('Use at least 4 digits')); return; }
    if (needSetup && !setupCode.trim()) { setErr(tl('Enter the setup code an admin gave you.')); return; }
    result(await store.login(px.id, setting ? { newPin: pin, ...(needSetup ? { setupCode } : {}) } : { pin }), px.name);
  };
  const submitAdd = async (e: FormEvent) => {
    e.preventDefault(); const name = nu.name.trim(); if (!name || on) return;
    if (nu.pin && nu.pin.length < 4) { setErr(tl('PINs need at least 4 digits')); return; }
    const r = await store.addUser(name, nu.color, nu.pin); if (r) setErr(r);
  };
  const digits = (v: string) => v.replace(/\D/g, '').slice(0, 8);
  if (invite) return <Join store={store} u={users.find(u => u.id === invite.id)} code={invite.code} narrow={narrow} onSignIn={() => setInvite(null)} signedIn={(r, name) => { setInvite(null); result(r, name); }} />;

  return (
    <div className="frame" style={{ display: 'flex', flexDirection: 'row-reverse', flexWrap: 'wrap', alignContent: 'stretch' }}>{/* sign-in first: on top on phones, on the right on desktop. wrap-reverse here opened phones scrolled to the hero, the top cut off */}
      <div style={{ flex: '1 1 440px', minWidth: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '48px 32px', background: 'var(--card)', borderLeft: '1px solid var(--line)' }}>
        <div style={{ width: 'min(480px,100%)', display: 'flex', flexDirection: 'column', gap: 24 }}>
          <div>
            <div className="kicker">{tl('Sign in')}</div>
            <div className="title" style={{ marginTop: 6 }}>{only ? tl('Sign in to the garage') : tl('Who’s in the garage?')}</div>
          </div>
          {oauth && !tfa && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            {(g.auth.sso || []).map(p => <a key={p.key} href={`/api/oauth/start?p=${p.key}`} className="plain" style={{ boxSizing: 'border-box', height: 48, padding: '0 22px', borderRadius: 999, background: '#fff', color: '#1f1f1f', fontWeight: 600, fontSize: 14, display: 'flex', alignItems: 'center', gap: 10, alignSelf: 'flex-start', textDecoration: 'none' }}><Icon n="lock" s={18} />{tl('Continue with {name}', { name: p.name })}</a>)}
          </div>}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(130px,1fr))', gap: 12 }}>
            {users.map(u => (
              <button key={u.id} className={'who' + (pinFor === u.id ? ' on' : '')} onClick={() => pick(u)}>
                <span style={{ width: 64, height: 64, borderRadius: '50%', background: u.color, color: '#0b0b0b', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 26, fontWeight: 700 }}>{(u.name || '?')[0].toUpperCase()}</span>
                <span style={{ fontWeight: 600, fontSize: 15 }}>{u.name}</span>
                <span style={{ fontSize: 11, color: 'var(--mut)' }}>{(u.role === 'admin' ? tl('Admin · ') : '') + (u.hasPin ? 'PIN' : needPin(u) ? tl('Create a PIN') : tl('Tap to sign in'))}</span>
              </button>
            ))}
            {!on && (
              <button className="who-add" onClick={() => { setAdding(true); setPinFor(null); setErr(''); }}>
                <span style={{ width: 64, height: 64, borderRadius: '50%', border: '2px dashed currentColor', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon n="plus" s={24} /></span>
                <span style={{ fontWeight: 600, fontSize: 15 }}>{tl('Add person')}</span>
              </button>
            )}
          </div>

          {px && (
            <form className="box" onSubmit={submitPin}>
              <span style={{ fontSize: 14 }}>{setting ? tl('Create a PIN for') : canCode ? tl('PIN or authenticator code for') : tl('PIN for')} <b>{px.name}</b></span>
              {needSetup && <input className="field" autoComplete="one-time-code" autoCapitalize="characters" spellCheck={false} placeholder={tl('Setup code from an admin, e.g. K7MQ-2XPA')} aria-label={tl('Setup code')} value={setupCode} onChange={e => { setSetupCode(e.target.value.toUpperCase().slice(0, 12)); setErr(''); }} style={{ fontFamily: 'var(--mono)', letterSpacing: '.1em' }} />}
              <div style={{ display: 'flex', gap: 8 }}>
                <input className="field" type="password" inputMode="numeric" autoFocus autoComplete={setting ? 'new-password' : 'current-password'} placeholder={canCode ? tl('PIN or code') : 'PIN'} aria-label={canCode ? tl('PIN or authenticator code') : 'PIN'} value={pin} onChange={e => { const v = digits(e.target.value).slice(0, 8); setPin(v); setErr('');
                  // pinLen is only sent when an admin turned on signing in without Enter. A shorter PIN would cut off a 6-digit code, so then Enter it is.
                  if (!setting && px.pinLen && v.length === px.pinLen && (!canCode || px.pinLen >= 6)) { const f = e.target.form; setTimeout(() => f?.requestSubmit()); } }} style={{ fontFamily: 'var(--mono)', letterSpacing: '.3em' }} />
                <button type="submit" className="btn-p" style={{ height: 40, padding: '0 18px' }}>{tl('Sign in')}</button>
              </div>
              {err && <span role="alert" style={{ fontSize: 12, color: 'var(--down)' }}>{err}</span>}
              {pkOn && !!px.passkeys?.length && !setting && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', paddingTop: 4 }}><span style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('Or use')}</span>
                {pkOn && !!px.passkeys?.length && !setting && <button type="button" className="btn" style={{ boxSizing: 'border-box', height: 30, padding: '0 12px', fontSize: 12 }} onClick={() => pkGo()}><Icon n="lock" s={14} />{tl('Passkey')}</button>}</div>}
            </form>
          )}

          {tfa && (
            <form className="box" style={{ border: '1px solid var(--acc)' }} onSubmit={async e => { e.preventDefault(); const r = await store.loginTotp(tfa.ticket, code); if (r) { setErr(r); setCode(''); } }}>
              <span style={{ fontSize: 14 }}>{tl('Two-factor for')} <b>{tfa.name}</b></span>
              {tfa.totp !== false && <div style={{ display: 'flex', gap: 8 }}>
                <input className="field" inputMode="numeric" autoComplete="one-time-code" autoFocus placeholder={tl('6-digit code')} aria-label={tl('Authenticator code')} value={code} onChange={e => { const v = digits(e.target.value).slice(0, 6); setCode(v); setErr(''); if (v.length === 6) { const f = e.target.form; setTimeout(() => f?.requestSubmit()); } }} style={{ flex: 1, fontFamily: 'var(--mono)', letterSpacing: '.2em' }} />
                <button type="submit" className="btn-p" style={{ height: 40 }}>{tl('Verify')}</button>
              </div>}
              {tfa.passkey && pkOn && <button type="button" className="btn" onClick={() => pkGo(tfa.ticket)} style={{ alignSelf: 'flex-start' }}><Icon n="lock" s={15} />{tl('Use a passkey')}</button>}
              {err && <span role="alert" style={{ fontSize: 12, color: 'var(--down)' }}>{err}</span>}
              <button type="button" className="plain" onClick={() => { setTfa(null); setErr(''); }} style={{ alignSelf: 'flex-start', fontSize: 12, color: 'var(--mut)' }}>{tl('Cancel')}</button>
            </form>
          )}

          {adding && (
            <form className="box" onSubmit={submitAdd} style={{ gap: 12 }}>
              <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: 12 }}>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><span className="label">{tl('Name')}</span><input className="field" required placeholder={tl('e.g. Alex')} value={nu.name} onChange={e => setNu({ ...nu, name: e.target.value })} /></label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><span className="label">{tl('PIN (optional)')}</span><input className="field" type="password" inputMode="numeric" autoComplete="new-password" placeholder={tl('4–8 digits')} value={nu.pin} onChange={e => setNu({ ...nu, pin: digits(e.target.value) })} style={{ fontFamily: 'var(--mono)' }} /></label>
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <span className="label">{tl('Colour')}</span>
                {UCOLORS.map(c => <button key={c} type="button" title={tl('Colour')} aria-label={tl('Colour {c}', { c })} aria-pressed={nu.color === c} onClick={() => setNu({ ...nu, color: c })} className="plain" style={{ width: 24, height: 24, borderRadius: '50%', background: c, boxShadow: `0 0 0 ${nu.color === c ? 2 : 0}px var(--fg)` }} />)}
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="submit" className="btn-p" style={{ padding: '0 18px' }}>{tl('Create & sign in')}</button>
                <button type="button" className="btn" style={{ padding: '0 16px' }} onClick={() => setAdding(false)}>{tl('Cancel')}</button>
              </div>
              {err && <span role="alert" style={{ fontSize: 12, color: 'var(--down)' }}>{err}</span>}
            </form>
          )}
          {pkOn && users.some(u => u.passkeys?.length) && !px && !tfa && <button type="button" className="btn" onClick={() => pkGo()} style={{ height: 44, alignSelf: 'flex-start' }}><Icon n="lock" s={16} />{tl('Sign in with a passkey')}</button>}
          {!px && !adding && err && <span role="alert" style={{ fontSize: 12, color: 'var(--down)' }}>{err}</span>}

          <span style={{ fontSize: 12, color: 'var(--mut)', lineHeight: 1.5 }}>
            {only ? tl('Sign in with {ssoNames}. Only accounts an admin has allowed can get in.', { ssoNames: ssoNames(g.auth) }) : oauth ? tl('Continue with {ssoNames}, or pick your profile and use your PIN, an authenticator code or a passkey.', { ssoNames: ssoNames(g.auth) }) : on ? tl('Everyone signs in with their PIN, an authenticator code or a passkey. Ask an admin to add you.') : tl('Sign-ins are off: anyone here can pick or make a profile. Admin profiles still need a PIN. Turn sign-ins on in Admin settings before opening Garage to the internet.')}
          </span>
        </div>
      </div>

      <div style={{ flex: '1 1 440px', minWidth: 0, padding: '48px clamp(24px,5vw,72px)', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 32, background: 'radial-gradient(90% 60% at 0% 0%, var(--accs), transparent 70%)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ width: 40, height: 40, borderRadius: 11, background: 'var(--acc)', color: 'var(--accfg)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 20 }}>G</span>
          <span style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 28 }}>{tl('Garage')}</span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, maxWidth: 520 }}>
          <div style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 'clamp(32px,3.4vw,46px)', lineHeight: 1.08, textWrap: 'balance' } as CSSProperties}>{tl('Every car you keep, and everything you\'ve done to it.')}</div>
          <div style={{ fontSize: 15, color: 'var(--mut)', lineHeight: 1.6, textWrap: 'pretty' } as CSSProperties}>{tl('A self-hosted logbook for project and daily cars. Service history, reminders, the to-do board and the paperwork, all in one place and shared with whoever works on them with you.')}</div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,230px),1fr))', gap: '18px 24px', maxWidth: 620 }}>
          {FEATURES.map(([ic, t, d]) => (
            <div key={t} style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
              <span style={{ width: 32, height: 32, flex: 'none', borderRadius: 9, background: 'var(--accs)', color: 'var(--acc)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon n={ic} /></span>
              <div style={{ minWidth: 0 }}><div style={{ fontSize: 14, fontWeight: 600 }}>{t}</div><div style={{ fontSize: 13, color: 'var(--mut)', lineHeight: 1.5 }}>{d}</div></div>
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <span className="label" style={{ letterSpacing: '.14em' }}>{tl('Your data')}</span>
          <span style={{ fontSize: 13, color: 'var(--mut)' }}>{tl('Runs on your own server. Nothing leaves it unless you turn on AI help or email.')}</span>
        </div>
      </div>
    </div>
  );
}
