import { type FormEvent, type ReactNode, useEffect, useState } from 'react';
import type { Nav } from '../App.tsx';
import { type Calc, has2fa, oauthOnly, ssoNames, type User } from '../lib/model.ts';
import { DEMO, type Store } from '../lib/store.ts';
import { EnvTab } from './AdminEnv.tsx';
import { AiTab, aiStatus, EmailTab, Locked, MailInTab, PushTab, smtpStatus } from './AdminMail.tsx';
import { TunnelTab, tunStatus } from './AdminTunnel.tsx';
import { CS0, LIGHT, SecurityTab, csStatus } from './AdminCrowdSec.tsx';
import { OAuthCard, oauthProblem } from './AdminOAuth.tsx';
import { Field } from './AdminMail.tsx';
import { Back, Seg, Toggle } from './Settings.tsx';

import { AdminData } from './AdminData.tsx';
import { StepUp } from './StepUp.tsx';
import { PhotoTags } from '../ui/PhotoGrid.tsx';
import { sideLabel } from '../lib/photos.ts';
import { tripJournal } from '../lib/route.ts';
import { LANGS, tl, tlog, locale } from '../lib/i18n.ts';

type ActivityEntry = { id: string; at: string; by: string | null; vid: string | null; text: string; source?: string; method?: string; ip?: string | null; device?: string | null };
type TabKey = 'access' | 'garage' | 'people' | 'ai' | 'email' | 'tunnel' | 'crowdsec' | 'log' | 'env' | 'data';
const card = { background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 20, padding: 20, display: 'flex', flexDirection: 'column' as const, gap: 14 };
const Row = ({ label, hint, children }: { label: string; hint: string; children: ReactNode }) => (
  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', paddingTop: 14, borderTop: '1px solid var(--line)' }}>
    <div style={{ minWidth: 0, flex: '1 1 260px' }}><div style={{ fontSize: 14 }}>{label}</div><div style={{ fontSize: 12, color: 'var(--mut)' }}>{hint}</div></div>{children}
  </div>
);
const ago = (iso: string) => { const m = Math.round((Date.now() - +new Date(iso)) / 60000); if (m < 1) return tl('just now'); if (m < 60) return m + 'm ago'; const h = Math.round(m / 60); if (h < 24) return h + 'h ago'; const d = Math.round(h / 24); return d < 30 ? d + 'd ago' : new Date(iso).toLocaleDateString(locale(), { month: 'short', day: 'numeric' }); };

export function Admin({ store, me, calc, nav, narrow }: { store: Store; me: User; calc: Calc; nav: Nav; narrow: boolean }) {
  const g = calc.g, a = g.auth, only = oauthOnly(a), users = g.users.filter(u => !u.removed), admins = users.filter(u => u.role === 'admin');
  const tab = (nav.ui.adminTab as TabKey) || 'people', setTab = (k: TabKey) => nav.go({ adminTab: k });
  const view = g.stepUp ? null : tab; // two-factor "Admin settings only": nothing shows until this session confirms it
  const [msg, setMsg] = useState(''), [pMsg, setPMsg] = useState('');
  const [inv, setInv] = useState({ name: '', email: '', role: 'member', lang: '' }), [invMsg, setInvMsg] = useState('');
  const [all, setAll] = useState(false);
  const setAuth = async (p: Record<string, unknown>) => { const r = await store.api('PUT', '/api/admin/auth', p); setMsg(r.ok ? '' : r.json.error || ''); };
  const [setup, setSetup] = useState<{ id: string; name: string; code: string } | null>(null), [copied, setCopied] = useState(false); // a one-time code, shown once
  // The invite link opens the sign-in screen on their profile with the code filled in.
  const inviteLink = (x: { id: string; code: string }) => `${location.origin}/?user=${encodeURIComponent(x.id)}&setup=${encodeURIComponent(x.code)}`;
  const copyLink = async () => { if (!setup) return; try { await navigator.clipboard.writeText(inviteLink(setup)); setCopied(true); } catch { setPMsg(tl('Couldn’t copy. Select the link and copy it instead.')); } };
  const patch = async (id: string, p: Record<string, unknown>) => { const r = await store.api('PATCH', `/api/admin/users/${id}`, p); setPMsg(r.ok ? '' : r.json.error || ''); if (typeof r.json.code === 'string') { setSetup({ id, name: users.find(u => u.id === id)?.name || '', code: r.json.code }); setCopied(false); } };
  const invite = async (e: FormEvent) => { e.preventDefault(); if (!inv.name.trim()) return; const r = await store.api('POST', '/api/admin/users', inv); if (r.ok) { setInv({ name: '', email: '', role: 'member', lang: '' }); setInvMsg(`${inv.name.trim()} can now pick their profile on the sign-in screen.${r.json.emailed ? tl(' Their invite was emailed to {trim}.', { trim: inv.email.trim() }) : ''}`); if (typeof r.json.code === 'string' && typeof r.json.id === 'string') { setSetup({ id: r.json.id, name: inv.name.trim(), code: r.json.code }); setCopied(false); } } else setInvMsg(r.json.error || ''); };
  const cs = { ...CS0, ...g.crowdsec }, csOk = !!(!cs.fail2ban && cs.enabled && cs.lapiUrl && cs.hasKey && cs.banAfter);
  const totpOn = a.tfaTotp !== false, pkOn = a.tfaPasskey !== false, req = a.tfaRequire || 'off';
  const badge = (t: string, c: string) => ({ t, bg: c + '22', fg: c });
  const tabs: [TabKey, string, { t: string; bg: string; fg: string } | null][] = [
    ['people', tl('People & roles'), badge(String(users.length), '#8d9099')], ['access', tl('Sign-in'), null], ['garage', tl('Garage'), null], ['ai', tl('AI help'), badge(...aiStatus(g))], ['email', tl('Email & push'), badge(...smtpStatus(g))],
    ['tunnel', tl('Cloudflare tunnel'), badge(...tunStatus(g))], ['crowdsec', tl('Security'), cs.fail2ban ? badge(tl('Active'), LIGHT.on) : badge(...csStatus(g))], ['log', tl('Activity log'), null], ['data', tl('Data'), null], ['env', tl('Export .env'), null]];
  const [signIns, setSignIns] = useState<ActivityEntry[]>([]);
  const [signInError, setSignInError] = useState('');
  const { api } = store;
  useEffect(() => {
    if (tab !== 'log' || DEMO) return;
    let active = true;
    setSignInError('');
    api('GET', '/api/admin/security-activity').then(result => {
      if (!active) return;
      if (result.ok) setSignIns(result.json.entries as ActivityEntry[]);
      else setSignInError(tl('Couldn’t load security activity.'));
    }).catch(() => { if (active) setSignInError(tl('Couldn’t load security activity.')); });
    return () => { active = false; };
  }, [api, tab]);
  const log: ActivityEntry[] = [...signIns, ...(g.log || []).filter(l => !/^(signed in|signed out)$/.test(l.text))]
    .sort((a, b) => b.at.localeCompare(a.at));
  const shown = all ? log : log.slice(0, 12);
  const who = (id: string | null) => g.users.find(u => u.id === id) || { name: id === 'crowdsec' ? 'CrowdSec' : tl('Someone'), color: '#8d9099' };
  const carName = (id: string | null) => { const v = g.vehicles.find(x => x.id === id); return v ? v.nickname || v.model : ''; };

  return (
    <div className="frame">
      <div style={{ maxWidth: 1120, margin: '0 auto', padding: narrow ? '20px 16px 120px' : '32px 32px 64px', display: 'flex', flexDirection: 'column', gap: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
          <Back nav={nav} />
          <span style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: narrow ? 28 : 38, lineHeight: 1.1 }}>{tl('Admin settings')}</span>
          <span className="mono" style={{ marginLeft: 'auto', fontSize: 11, letterSpacing: '.12em', textTransform: 'uppercase', color: 'var(--mut)' }}>{tl('Admins only · changes save as you go, secrets have their own Save')}</span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: narrow ? 'minmax(0,1fr)' : '200px minmax(0,1fr)', gap: 20, alignItems: 'start' }}>
          <nav aria-label={tl('Admin sections')} className="noscroll drag-x" style={{ position: 'sticky', top: 16, zIndex: 5, display: 'flex', flexDirection: narrow ? 'row' : 'column', gap: 2, overflowX: 'auto', background: 'var(--bg)' }}>
            {tabs.map(([k, label, b]) => (
              <button key={k} className="plain hov" aria-current={tab === k ? 'page' : undefined} onClick={() => setTab(k)} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '9px 12px', borderRadius: 10, fontSize: 14, background: tab === k ? 'var(--accs)' : 'transparent', boxShadow: tab === k ? 'inset 0 0 0 1px var(--acc)' : undefined, color: tab === k ? 'var(--fg)' : 'var(--mut)', whiteSpace: 'nowrap' }}>
                <span style={{ flex: 1, minWidth: 0 }}>{label}</span>{b && (label === 'People & roles' ? <span style={{ fontSize: 10, padding: '2px 7px', borderRadius: 999, background: b.bg, color: b.fg }}>{b.t}</span> : <span role="img" aria-label={b.t} title={b.t} style={{ width: 8, height: 8, flexShrink: 0, borderRadius: '50%', background: b.fg }} />)}
              </button>
            ))}
          </nav>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
            {g.stepUp && <StepUp store={store} why={tl('Two-factor is required for Admin settings. Confirm with your authenticator app or a passkey; this browser then stays confirmed until it signs out.')} />}
            {view === 'access' && <>
              <div style={card}>
                <div><div className="card-t">{tl('Sign-in methods')}</div><div style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('How people get into the garage.')}</div></div>
                <Locked g={g} re={/^AUTH_/} />
                <Row label={tl('Sign-ins enabled')} hint={a.signins ? tl('Everyone must sign in with a PIN, authenticator code, passkey or OAuth2.') : tl('Off: anyone at the sign-in screen can pick or make a profile. Admins still need a PIN. Home network only.')}><Toggle on={a.signins} label={tl('Sign-ins enabled')} onClick={() => setAuth({ signins: !a.signins })} /></Row>
                {a.signins && <Row label={tl('Profiles & PINs')} hint={only ? tl('Off while OAuth2 is enforced — everyone signs in through {ssoNames}.', { ssoNames: ssoNames(a) }) : tl('Pick a profile, then enter its PIN or an authenticator code. Profiles without a PIN create one at first sign-in.')}><Toggle on={!only} label={tl('Profiles & PINs')} onClick={() => { if (only) setAuth({ oEnforce: false }); }} /></Row>}
                {a.signins && <Row label={tl('OAuth2 / OpenID Connect')} hint={!a.google ? tl('Off: no OAuth2 buttons on the sign-in screen.') : only ? tl('Enforced: everyone signs in through {ssoNames}. Profiles & PINs are off.', { ssoNames: ssoNames(a) }) : tl('On: {ssoNames} sign-in beside profiles and PINs. People can link their account in Settings → Security.', { ssoNames: ssoNames(a) })}><Seg value={!a.google ? 'off' : only ? 'enforced' : 'on'} opts={[['off', tl('Off')], ['on', tl('On')], ['enforced', tl('Enforced')]]} onPick={v => { const pb = oauthProblem(g, me.email, !!Object.keys(me.oauthLinks || {}).length); if (v !== 'off' && !a.google && pb) { setMsg(tl('{pb}, then switch OAuth2 on.', { pb })); return; } setAuth(v === 'off' ? { google: false } : { google: true, oEnforce: v === 'enforced' }); }} /></Row>}
                {!a.signins && !a.google && <Row label={tl('Sign in without Enter')} hint={csOk ? tl('The PIN box signs in as soon as the last digit is in. The sign-in screen learns each PIN’s length (after its next use, for PINs set before this), so CrowdSec’s blocks for failed sign-ins are what stop guessing.') : tl('Needs CrowdSec on, with blocks after failed sign-ins (Admin settings → Security → CrowdSec): the sign-in screen would learn each PIN’s length.')}><Toggle on={!!a.pinAuto && csOk} label={tl('Sign in without Enter')} onClick={() => csOk && setAuth({ pinAuto: !a.pinAuto })} /></Row>}
                {(() => { const t = g.tunnel, ready = !!(t?.enabled && t.allow.trim() && t.accessAud && t.accessDomain);
                  return <Row label={tl('Sign in through Cloudflare Access')} hint={ready ? tl('Opening Garage at the App URL signs you in as the person Cloudflare Access let in, matched by the email in People & roles (or a linked account). It counts as two-factor: no second step, and Admin settings open without confirming. Signing out signs you straight back in while you’re behind Access.') : tl('Needs the Cloudflare tunnel running with an App URL and an allowed list (Admin settings → Cloudflare tunnel), applied with the token permission Access: Organizations, Identity Providers, and Groups (Read).')}><Toggle on={!!a.cfAccess && ready} label={tl('Sign in through Cloudflare Access')} onClick={() => ready && setAuth({ cfAccess: !a.cfAccess })} /></Row>; })()}
                {msg && <span role="alert" style={{ fontSize: 12, color: 'var(--down)' }}>{msg}</span>}
              </div>
              <div style={card}>
                <div><div className="card-t">{tl('Two-factor')}</div><div style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('A second step after a PIN or OAuth2, for profiles and OAuth2 accounts alike. People set it up in Settings → Two-factor sign-in.')}</div></div>
                <Row label={tl('Authenticator apps (TOTP)')} hint={tl('6-digit codes from Google Authenticator, 1Password, Authy and others.')}><Toggle on={totpOn} label={tl('Authenticator apps (TOTP)')} onClick={() => setAuth({ tfaTotp: !totpOn })} /></Row>
                <Row label={tl('Passkeys')} hint={tl('Face ID, Touch ID, Windows Hello or a security key. Also lets people sign in without a password.')}><Toggle on={pkOn} label={tl('Passkeys')} onClick={() => setAuth({ tfaPasskey: !pkOn })} /></Row>
                <Row label={tl('Require two-factor')} hint={req === 'off' ? tl('People can turn it on for themselves.') : req === 'settings' ? tl('Everyone signs in as usual. Admins confirm with their authenticator app or a passkey before Admin settings open.') : tl('Anyone covered who hasn’t set it up is sent to Settings to do it straight after signing in.')}>
                  <Seg value={req} opts={[['off', tl('Optional')], ['settings', tl('Admin settings only')], ['admins', tl('Admins')], ['all', tl('Everyone')]]} onPick={v => setAuth({ tfaRequire: v })} />
                </Row>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {users.map(u => { const need = req === 'all' || (req === 'admins' && u.role === 'admin'), on = has2fa(u, a); return (
                    <div key={u.id} className="row" style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 13, padding: '6px 0' }}><span>{u.name}{u.role === 'admin' ? tl(' · Admin') : ''}</span><span style={{ fontSize: 12, color: on ? 'var(--up)' : need ? 'var(--warn)' : 'var(--mut)' }}>{on ? tl('App') : need ? tl('Not set up — required') : tl('Not set up')}</span></div>); })}
                </div>
              </div>
              <OAuthCard store={store} g={g} nav={nav} myEmail={me.email} linked={!!Object.keys(me.oauthLinks || {}).length} setMsg={setMsg} />
            </>}

            {view === 'people' && (
              <div style={{ ...card, gap: 6 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, marginBottom: 8, flexWrap: 'wrap' }}><span className="card-t">{tl('People & roles')}</span><span style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('Admins can change sign-in methods and roles')}</span></div>
                {users.map(u => { const lastAdmin = u.role === 'admin' && admins.length <= 1; return (
                  <div key={u.id} className="row" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', flexWrap: 'wrap' }}>
                    <span style={{ width: 30, height: 30, flex: 'none', borderRadius: '50%', background: u.color, color: '#0b0b0b', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700 }}>{u.name[0]?.toUpperCase()}</span>
                    <div style={{ flex: 1, minWidth: 140 }}><div style={{ fontWeight: 500 }}>{u.name} {u.id === me.id && <span style={{ fontSize: 11, color: 'var(--acc)' }}>{tl('You')}</span>}</div><div className="mono mut" style={{ fontSize: 11 }}>{[a.google ? '' : u.hasPin ? 'PIN' : tl('No PIN yet'), u.hasTotp ? tl('authenticator app') : '', u.passkeys?.length ? `${u.passkeys.length} passkey${u.passkeys.length > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · ')}</div></div>
                    <Field value={u.email || ''} type="email" aria-label={tl('Email for {name}', { name: u.name })} placeholder={tl('Email, for OAuth2 sign-in')} onSave={v => patch(u.id, { email: v })} style={{ flex: '1 1 200px', width: 'auto', height: 36, fontSize: 13 }} />
                    <select aria-label={tl('Role for {name}', { name: u.name })} value={u.role} disabled={lastAdmin} title={lastAdmin ? tl('Garage needs at least one admin') : tl('Role')} onChange={e => patch(u.id, { role: e.target.value })} style={{ height: 36, opacity: lastAdmin ? 0.5 : 1, borderRadius: 10, border: '1px solid var(--line2)', background: 'var(--card2)', color: 'var(--fg)', padding: '0 8px', fontSize: 13 }}><option value="admin">{tl('Admin')}</option><option value="member">{tl('Member')}</option><option value="viewer">{tl('View only')}</option></select>
                    {u.id !== me.id && ((!only && u.hasPin) || u.hasTotp || !!u.passkeys?.length) && <button className="plain to-fg" style={{ fontSize: 12, color: 'var(--mut)' }} onClick={() => nav.ask({ title: tl('Reset {name}’s sign-in?', { name: u.name }), body: a.google ? tl('Their authenticator app and passkeys are cleared, and they’re signed out everywhere.') : tl('Their PIN, authenticator app and passkeys are cleared, and they’re signed out everywhere. You get a one-time setup code to give them for their new PIN.'), label: tl('Reset sign-in'), fn: () => patch(u.id, { resetPin: true }) })}>{tl('Reset sign-in')}</button>}
                    {u.id !== me.id && !only && !u.hasPin && <button className="plain to-fg" style={{ fontSize: 12, color: 'var(--mut)' }} onClick={() => patch(u.id, { setupCode: true })}>{tl('Setup code')}</button>}
                    {u.id !== me.id && !lastAdmin && <button className="plain ghost-del" style={{ fontSize: 12, color: 'var(--mut)' }} onClick={() => nav.ask({ title: tl('Remove {name}?', { name: u.name }), body: tl('They can no longer sign in. Their history entries keep their name.'), label: tl('Remove'), fn: () => patch(u.id, { removed: true }) })}>{tl('Remove')}</button>}
                  </div>); })}
                {pMsg && <span role="alert" style={{ fontSize: 12, color: 'var(--down)' }}>{pMsg}</span>}
                {!only && setup && <div role="status" style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: '10px 12px', borderRadius: 10, border: '1px solid var(--acc)', fontSize: 13 }}>
                  <span>{tl('Setup code for')} <b>{setup.name}</b>:</span><b className="mono" style={{ fontSize: 16, letterSpacing: '.1em' }}>{setup.code}</b>
                  <span className="mut" style={{ fontSize: 12, flex: '1 1 200px' }}>{tl('Give it to them in person or by message, or send the invite link, which fills it in. It works once, for 7 days, to create their PIN. It isn’t shown again.')}</span>
                  <input className="field mono" readOnly aria-label={tl('Invite link for {name}', { name: setup.name })} value={inviteLink(setup)} onFocus={e => e.currentTarget.select()} style={{ flex: '1 1 100%', height: 34, fontSize: 12 }} />
                  <button className="btn" style={{ height: 34, padding: '0 14px', fontSize: 13 }} onClick={copyLink}>{copied ? tl('Copied') : tl('Copy invite link')}</button>
                  <button className="plain to-fg" style={{ fontSize: 12, color: 'var(--mut)' }} onClick={() => setSetup(null)}>{tl('Done')}</button></div>}
                <form onSubmit={invite} style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 14, marginTop: 6, borderTop: '1px solid var(--line)' }}>
                  <span className="label">{tl('Add someone')}</span>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <input aria-label={tl('Name')} className="field" placeholder={tl('Name')} value={inv.name} onChange={e => setInv({ ...inv, name: e.target.value })} style={{ flex: '1 1 140px', width: 'auto' }} />
                    <input aria-label={tl('Email')} type="email" className="field" placeholder={tl('Email, for OAuth2 sign-in (optional)')} value={inv.email} onChange={e => setInv({ ...inv, email: e.target.value })} style={{ flex: '1 1 200px', width: 'auto' }} />
                    <select aria-label={tl('Role')} className="field" value={inv.role} onChange={e => setInv({ ...inv, role: e.target.value })} style={{ width: 'auto', flex: 'none', padding: '0 8px' }}><option value="member">{tl('Member')}</option><option value="viewer">{tl('View only')}</option><option value="admin">{tl('Admin')}</option></select>
                    {Object.keys(LANGS).length > 1 && <select aria-label={tl('Language for their invite and account')} className="field" value={inv.lang} onChange={e => setInv({ ...inv, lang: e.target.value })} style={{ width: 'auto', flex: 'none', padding: '0 8px' }}><option value="">{tl('Your language')}</option>{Object.entries(LANGS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>}
                    <button type="submit" className="btn-p">{tl('Add')}</button>
                  </div>
                  <span role="status" style={{ fontSize: 12, color: 'var(--mut)' }}>{invMsg || (only ? tl('With an email they sign in through {ssoNames} and land on this profile.', { ssoNames: ssoNames(a) }) : tl('They get a profile on the sign-in screen and a one-time setup code to create their PIN.'))}</span>
                </form>
              </div>
            )}

            {view === 'garage' && <GarageTab store={store} narrow={narrow} />}
            {view === 'log' && (
              <div style={{ ...card, gap: 4 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 8 }}><span className="card-t">{tl('Activity log')}</span>
                  <span style={{ display: 'flex', gap: 12, alignItems: 'baseline' }}><span className="mono mut" style={{ fontSize: 11 }}>{log.length ? tl('{length} of {length2}', { length: shown.length, length2: log.length }) : ''}</span>{log.length > 12 && <button className="link" onClick={() => setAll(!all)}>{all ? tl('Show less') : tl('Show all')}</button>}</span></div>
                {shown.map(l => { const w = l.source && !l.by ? { name: l.source, color: '#8d9099' } : who(l.by); return (
                  <div key={l.id} className="row" style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '9px 0' }}>
                    <span title={w.name} style={{ width: 28, height: 28, flex: 'none', borderRadius: '50%', background: w.color, color: '#0b0b0b', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700 }}>{w.name[0]?.toUpperCase()}</span>
                    <div style={{ flex: 1, minWidth: 0, fontSize: 13, lineHeight: 1.4 }}><b style={{ fontWeight: 600 }}>{l.by === me.id ? tl('You') : w.name}</b> <span className="mut">{tlog(l.text)}{l.source && l.by ? tl(' in {source}', { source: l.source }) : ''}</span>
                      {(l.method || l.ip) && <div style={{ color: 'var(--mut)', marginTop: 3, fontSize: 12, overflowWrap: 'anywhere' }}>
                        <div>{tl('{x}IP {x2}', { x: l.method && `${l.method} · `, x2: l.ip || 'unavailable' })}</div>
                        {l.method && <div>{l.device || tl('Device details unavailable')}</div>}
                      </div>}
                    </div>
                    <span style={{ fontSize: 12, color: 'var(--mut)', whiteSpace: 'nowrap' }}>{carName(l.vid)}</span>
                    <span title={new Date(l.at).toLocaleString(locale())} className="mono mut" style={{ fontSize: 10, whiteSpace: 'nowrap', minWidth: 70, textAlign: 'right' }}>{ago(l.at)}</span>
                  </div>); })}
                {signInError && <span role="alert" style={{ fontSize: 13, color: 'var(--down)' }}>{signInError}</span>}
                {!log.length && <span style={{ fontSize: 13, color: 'var(--mut)' }}>{tl('Nothing yet. Changes people make show up here.')}</span>}
              </div>
            )}

            {view === 'ai' && <AiTab store={store} g={g} nav={nav} />}
            {view === 'email' && <><EmailTab store={store} g={g} me={me} nav={nav} /><PushTab store={store} g={g} nav={nav} /><MailInTab store={store} g={g} nav={nav} /></>}
            {view === 'tunnel' && <TunnelTab store={store} g={g} nav={nav} />}
            {view === 'crowdsec' && <SecurityTab store={store} g={g} nav={nav} />}
            {view === 'data' && <AdminData store={store} me={me} calc={calc} nav={nav} />}
            {view === 'env' && <EnvTab g={g} store={store} />}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Garage-wide choices only admins make: Trip's address, and how photo side tags read. Tags are stored as left or right, so changing this relabels them all. */
function GarageTab({ store, narrow }: { store: Store; narrow: boolean }) {
  const st = store.g!.settings, dp = st.sideLabels === 'dp', setS = (p: Partial<typeof st>) => store.update(g2 => ({ ...g2, settings: { ...g2.settings, ...p } }));
  const row = (label: string, hint: string, ctl: ReactNode) => <div style={{ display: 'flex', alignItems: narrow ? 'flex-start' : 'center', flexDirection: narrow ? 'column' : 'row', justifyContent: 'space-between', gap: narrow ? 10 : 12, paddingTop: 14, borderTop: '1px solid var(--line)' }}>
    <div style={{ minWidth: 0 }}><div style={{ fontSize: 14 }}>{label}</div><div style={{ fontSize: 12, color: 'var(--mut)' }}>{hint}</div></div>{ctl}</div>;
  const [trip, setTrip] = useState(st.tripUrl || ''), badTrip = !!trip.trim() && !tripJournal(trip, 'x');
  return <><div style={card}>
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <span className="card-t">{tl('Photo side tags')}</span>
      <span style={{ fontSize: 12, color: 'var(--mut)', lineHeight: 1.45 }}>{tl('How a photo’s side tag reads on task photos and in the photo viewer, for everyone in this garage. Changing it relabels tags already set.')}</span>
    </div>
    {row(tl('Label sides as'), tl('As you stand behind the car, facing forward'), <Seg value={dp ? 'dp' : 'lr'} opts={[['lr', tl('Left / Right')], ['dp', tl('Driver / Passenger')]]} onPick={v => setS({ sideLabels: v })} />)}
    {row(tl('The driver sits on the'), tl('Right in Australia, New Zealand, the UK and Japan. Used by Driver / Passenger labels; a car can set its own under Details → Mechanical.'), <Seg value={st.driverSide || 'right'} opts={[['right', tl('Right')], ['left', tl('Left')]]} onPick={v => setS({ driverSide: v })} />)}
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '12px 14px', borderRadius: 12, background: 'var(--card2)', fontSize: 13, color: 'var(--dim)' }}>
      {tl('Tags read:')}<PhotoTags side="left" sideName={s => `${sideLabel(st, s)}${dp ? ` (${sideLabel({}, s)})` : ''}`} /><PhotoTags side="right" sideName={s => `${sideLabel(st, s)}${dp ? ` (${sideLabel({}, s)})` : ''}`} />
    </div>
  </div>
  <div style={card}>
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <span className="card-t">{tl('Trip journal')}</span>
      <span style={{ fontSize: 12, color: 'var(--mut)', lineHeight: 1.45 }}>{tl('If you also run Trip, the road trip planner, each car’s Logbook gets a Trip journal tab that opens the trips made with it.')}</span>
    </div>
    <Locked g={store.g!} re={/^TRIP_URL$/} />
    <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><span className="label">{tl('Trip’s address')}</span>
      <input className="field" type="url" placeholder="https://trip.example.com" value={trip} aria-invalid={badTrip} onChange={e => setTrip(e.target.value)} onBlur={() => { if (!badTrip && trip.trim() !== (st.tripUrl || '')) setS({ tripUrl: trip.trim() }); }} /></label>
    <span role={badTrip ? 'alert' : undefined} style={{ fontSize: 12, color: badTrip ? 'var(--down)' : 'var(--mut)', lineHeight: 1.45 }}>{badTrip ? tl('Enter a web address, such as https://trip.example.com.') : tl('The address people open in their browser. Leave it empty to hide the tab.')}</span>
  </div></>;
}
