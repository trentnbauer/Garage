import { type FormEvent, type ReactNode, useEffect, useState } from 'react';
import type { Nav } from '../App.tsx';
import { type Calc, type Garage, has2fa, type Mechanic, uid, type User } from '../lib/model.ts';
import { DEMO, type Store } from '../lib/store.ts';
import { EnvTab } from './AdminEnv.tsx';
import { AiTab, aiStatus, EmailTab, Locked, smtpStatus } from './AdminMail.tsx';
import { TunnelTab, tunStatus } from './AdminTunnel.tsx';
import { CS0, SecurityTab, csStatus } from './AdminCrowdSec.tsx';
import { OAuthCard, oauthProblem } from './AdminOAuth.tsx';
import { Field } from './AdminMail.tsx';
import { Back, Seg, Toggle } from './Settings.tsx';

import { AdminData } from './AdminData.tsx';
type ActivityEntry = { id: string; at: string; by: string | null; vid: string | null; text: string; source?: string; method?: string; ip?: string | null; device?: string | null };
type TabKey = 'access' | 'people' | 'ai' | 'email' | 'tunnel' | 'crowdsec' | 'log' | 'env' | 'data';
const card = { background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 20, padding: 20, display: 'flex', flexDirection: 'column' as const, gap: 14 };
const Row = ({ label, hint, children }: { label: string; hint: string; children: ReactNode }) => (
  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', paddingTop: 14, borderTop: '1px solid var(--line)' }}>
    <div style={{ minWidth: 0, flex: '1 1 260px' }}><div style={{ fontSize: 14 }}>{label}</div><div style={{ fontSize: 12, color: 'var(--mut)' }}>{hint}</div></div>{children}
  </div>
);
const ago = (iso: string) => { const m = Math.round((Date.now() - +new Date(iso)) / 60000); if (m < 1) return 'just now'; if (m < 60) return m + 'm ago'; const h = Math.round(m / 60); if (h < 24) return h + 'h ago'; const d = Math.round(h / 24); return d < 30 ? d + 'd ago' : new Date(iso).toLocaleDateString('en-AU', { month: 'short', day: 'numeric' }); };

export function Admin({ store, me, calc, nav, narrow }: { store: Store; me: User; calc: Calc; nav: Nav; narrow: boolean }) {
  const g = calc.g, a = g.auth, users = g.users.filter(u => !u.removed), admins = users.filter(u => u.role === 'admin');
  const tab = (nav.ui.adminTab as TabKey) || 'access', setTab = (k: TabKey) => nav.go({ adminTab: k });
  const [msg, setMsg] = useState(''), [pMsg, setPMsg] = useState('');
  const [inv, setInv] = useState({ name: '', email: '', role: 'member' }), [invMsg, setInvMsg] = useState('');
  const [all, setAll] = useState(false);
  const setAuth = async (p: Record<string, unknown>) => { const r = await store.api('PUT', '/api/admin/auth', p); setMsg(r.ok ? '' : r.json.error || ''); };
  const [setup, setSetup] = useState<{ id: string; name: string; code: string } | null>(null), [copied, setCopied] = useState(false); // a one-time code, shown once
  // The invite link opens the sign-in screen on their profile with the code filled in.
  const inviteLink = (x: { id: string; code: string }) => `${location.origin}/?user=${encodeURIComponent(x.id)}&setup=${encodeURIComponent(x.code)}`;
  const copyLink = async () => { if (!setup) return; try { await navigator.clipboard.writeText(inviteLink(setup)); setCopied(true); } catch { setPMsg('Couldn’t copy. Select the link and copy it instead.'); } };
  const patch = async (id: string, p: Record<string, unknown>) => { const r = await store.api('PATCH', `/api/admin/users/${id}`, p); setPMsg(r.ok ? '' : r.json.error || ''); if (typeof r.json.code === 'string') { setSetup({ id, name: users.find(u => u.id === id)?.name || '', code: r.json.code }); setCopied(false); } };
  const invite = async (e: FormEvent) => { e.preventDefault(); if (!inv.name.trim()) return; const r = await store.api('POST', '/api/admin/users', inv); if (r.ok) { setInv({ name: '', email: '', role: 'member' }); setInvMsg(`${inv.name.trim()} can now pick their profile on the sign-in screen.`); if (typeof r.json.code === 'string' && typeof r.json.id === 'string') { setSetup({ id: r.json.id, name: inv.name.trim(), code: r.json.code }); setCopied(false); } } else setInvMsg(r.json.error || ''); };
  const cs = { ...CS0, ...g.crowdsec }, csOk = !!(!cs.fail2ban && cs.enabled && cs.lapiUrl && cs.hasKey && cs.banAfter);
  const totpOn = a.tfaTotp !== false, pkOn = a.tfaPasskey !== false, req = a.tfaRequire || 'off';
  const badge = (t: string, c: string) => ({ t, bg: c + '22', fg: c });
  const tabs: [TabKey, string, { t: string; bg: string; fg: string } | null][] = [
    ['access', 'Sign-in', null], ['people', 'People & roles', badge(String(users.length), '#8d9099')], ['ai', 'AI help', badge(...aiStatus(g))], ['email', 'Email (SMTP)', badge(...smtpStatus(g))],
    ['tunnel', 'Cloudflare tunnel', badge(...tunStatus(g))], ['crowdsec', 'Security', cs.fail2ban ? badge('Fail2Ban', '#3fcf8e') : badge(...csStatus(g))], ['log', 'Activity log', null], ['data', 'Data', null], ['env', 'Export .env', null]];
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
      else setSignInError('Couldn’t load security activity.');
    }).catch(() => { if (active) setSignInError('Couldn’t load security activity.'); });
    return () => { active = false; };
  }, [api, tab]);
  const log: ActivityEntry[] = [...signIns, ...(g.log || []).filter(l => !/^(signed in|signed out)$/.test(l.text))]
    .sort((a, b) => b.at.localeCompare(a.at));
  const shown = all ? log : log.slice(0, 12);
  const who = (id: string | null) => g.users.find(u => u.id === id) || { name: id === 'crowdsec' ? 'CrowdSec' : 'Someone', color: '#8d9099' };
  const carName = (id: string | null) => { const v = g.vehicles.find(x => x.id === id); return v ? v.nickname || v.model : ''; };

  return (
    <div className="frame">
      <div style={{ maxWidth: 1120, margin: '0 auto', padding: narrow ? '20px 16px 120px' : '32px 32px 64px', display: 'flex', flexDirection: 'column', gap: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
          <Back nav={nav} />
          <span style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 32 }}>Admin settings</span>
          <span className="mono" style={{ marginLeft: 'auto', fontSize: 11, letterSpacing: '.12em', textTransform: 'uppercase', color: 'var(--mut)' }}>Admins only · changes save as you go, secrets have their own Save</span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: narrow ? 'minmax(0,1fr)' : '200px minmax(0,1fr)', gap: 20, alignItems: 'start' }}>
          <nav aria-label="Admin sections" className="noscroll" style={{ position: 'sticky', top: 16, zIndex: 5, display: 'flex', flexDirection: narrow ? 'row' : 'column', gap: 2, overflowX: 'auto', background: 'var(--bg)' }}>
            {tabs.map(([k, label, b]) => (
              <button key={k} className="plain hov" aria-current={tab === k ? 'page' : undefined} onClick={() => setTab(k)} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '9px 12px', borderRadius: 10, fontSize: 14, background: tab === k ? 'var(--accs)' : 'transparent', color: tab === k ? 'var(--fg)' : 'var(--mut)', whiteSpace: 'nowrap' }}>
                <span style={{ flex: 1, minWidth: 0 }}>{label}</span>{b && (label === 'People & roles' ? <span style={{ fontSize: 10, padding: '2px 7px', borderRadius: 999, background: b.bg, color: b.fg }}>{b.t}</span> : <span role="img" aria-label={b.t} title={b.t} style={{ width: 8, height: 8, flexShrink: 0, borderRadius: '50%', background: b.fg }} />)}
              </button>
            ))}
          </nav>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
            {tab === 'access' && <>
              <div style={card}>
                <div><div className="card-t">Sign-in methods</div><div style={{ fontSize: 12, color: 'var(--mut)' }}>How people get into the garage.</div></div>
                <Locked g={g} re={/^AUTH_/} />
                <Row label="Sign-ins enabled" hint={a.signins ? 'Everyone must sign in with a PIN, authenticator code, passkey or OAuth2.' : 'Off: anyone at the sign-in screen can pick or make a profile. Admins still need a PIN. Home network only.'}><Toggle on={a.signins} label="Sign-ins enabled" onClick={() => setAuth({ signins: !a.signins })} /></Row>
                {a.signins && <Row label="Profiles & PINs" hint={a.google ? `Off while OAuth2 is on — everyone signs in through ${a.oName || 'your provider'}.` : 'Pick a profile, then enter its PIN or an authenticator code. Profiles without a PIN create one at first sign-in.'}><Toggle on={!a.google} label="Profiles & PINs" onClick={() => { if (!a.google) return; setAuth({ google: false }); }} /></Row>}
                {a.signins && <Row label="OAuth2 / OpenID Connect" hint={`Sign in through ${a.oName || 'your provider'}. Turns profiles & PINs off.`}><Toggle on={!!a.google} label="OAuth2 / OpenID Connect" onClick={() => { const pb = oauthProblem(g, me.email); if (!a.google && pb) { setMsg(pb + ', then switch OAuth2 on.'); return; } setAuth({ google: !a.google }); }} /></Row>}
                {!a.signins && !a.google && <Row label="Sign in without Enter" hint={csOk ? 'The PIN box signs in as soon as the last digit is in. The sign-in screen learns each PIN’s length (after its next use, for PINs set before this), so CrowdSec’s blocks for failed sign-ins are what stop guessing.' : 'Needs CrowdSec on, with blocks after failed sign-ins (Admin settings → Security → CrowdSec): the sign-in screen would learn each PIN’s length.'}><Toggle on={!!a.pinAuto && csOk} label="Sign in without Enter" onClick={() => csOk && setAuth({ pinAuto: !a.pinAuto })} /></Row>}
                {msg && <span role="alert" style={{ fontSize: 12, color: 'var(--down)' }}>{msg}</span>}
              </div>
              <div style={card}>
                <div><div className="card-t">Two-factor</div><div style={{ fontSize: 12, color: 'var(--mut)' }}>A second step after a PIN or OAuth2, for profiles and OAuth2 accounts alike. People set it up in Settings → Two-factor sign-in.</div></div>
                <Row label="Authenticator apps (TOTP)" hint="6-digit codes from Google Authenticator, 1Password, Authy and others."><Toggle on={totpOn} label="Authenticator apps (TOTP)" onClick={() => setAuth({ tfaTotp: !totpOn })} /></Row>
                <Row label="Passkeys" hint="Face ID, Touch ID, Windows Hello or a security key. Also lets people sign in without a password."><Toggle on={pkOn} label="Passkeys" onClick={() => setAuth({ tfaPasskey: !pkOn })} /></Row>
                <Row label="Require two-factor" hint={req === 'off' ? 'People can turn it on for themselves.' : 'Anyone covered who hasn’t set it up is sent to Settings to do it straight after signing in.'}>
                  <Seg value={req} opts={[['off', 'Optional'], ['admins', 'Admins'], ['all', 'Everyone']]} onPick={v => setAuth({ tfaRequire: v })} />
                </Row>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {users.map(u => { const need = req === 'all' || (req === 'admins' && u.role === 'admin'), on = has2fa(u, a); return (
                    <div key={u.id} className="row" style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 13, padding: '6px 0' }}><span>{u.name}{u.role === 'admin' ? ' · Admin' : ''}</span><span style={{ fontSize: 12, color: on ? 'var(--up)' : need ? '#e8b04b' : 'var(--mut)' }}>{on ? 'App' : need ? 'Not set up — required' : 'Not set up'}</span></div>); })}
                </div>
              </div>
              <OAuthCard store={store} g={g} nav={nav} myEmail={me.email} setMsg={setMsg} />
            </>}

            {tab === 'people' && (
              <div style={{ ...card, gap: 6 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, marginBottom: 8, flexWrap: 'wrap' }}><span className="card-t">People &amp; roles</span><span style={{ fontSize: 12, color: 'var(--mut)' }}>Admins can change sign-in methods and roles</span></div>
                {users.map(u => { const lastAdmin = u.role === 'admin' && admins.length <= 1; return (
                  <div key={u.id} className="row" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0', flexWrap: 'wrap' }}>
                    <span style={{ width: 30, height: 30, flex: 'none', borderRadius: '50%', background: u.color, color: '#0d0e10', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700 }}>{u.name[0]?.toUpperCase()}</span>
                    <div style={{ flex: 1, minWidth: 140 }}><div style={{ fontWeight: 500 }}>{u.name} {u.id === me.id && <span style={{ fontSize: 11, color: 'var(--acc)' }}>You</span>}</div><div className="mono mut" style={{ fontSize: 11 }}>{[a.google ? '' : u.hasPin ? 'PIN' : 'No PIN yet', u.hasTotp ? 'authenticator app' : '', u.passkeys?.length ? `${u.passkeys.length} passkey${u.passkeys.length > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · ')}</div></div>
                    <Field value={u.email || ''} type="email" aria-label={`Email for ${u.name}`} placeholder={`Email, for ${a.oName || 'OAuth2'} sign-in`} onSave={v => patch(u.id, { email: v })} style={{ flex: '1 1 200px', width: 'auto', height: 36, fontSize: 13 }} />
                    <select aria-label={`Role for ${u.name}`} value={u.role} disabled={lastAdmin} title={lastAdmin ? 'Garage needs at least one admin' : 'Role'} onChange={e => patch(u.id, { role: e.target.value })} style={{ height: 36, opacity: lastAdmin ? 0.5 : 1, borderRadius: 10, border: '1px solid var(--line2)', background: 'var(--card2)', color: 'var(--fg)', padding: '0 8px', fontSize: 13 }}><option value="admin">Admin</option><option value="member">Member</option></select>
                    {u.id !== me.id && ((!a.google && u.hasPin) || u.hasTotp || !!u.passkeys?.length) && <button className="plain to-fg" style={{ fontSize: 12, color: 'var(--mut)' }} onClick={() => nav.ask({ title: `Reset ${u.name}’s sign-in?`, body: a.google ? 'Their authenticator app and passkeys are cleared, and they’re signed out everywhere.' : 'Their PIN, authenticator app and passkeys are cleared, and they’re signed out everywhere. You get a one-time setup code to give them for their new PIN.', label: 'Reset sign-in', fn: () => patch(u.id, { resetPin: true }) })}>Reset sign-in</button>}
                    {u.id !== me.id && !a.google && !u.hasPin && <button className="plain to-fg" style={{ fontSize: 12, color: 'var(--mut)' }} onClick={() => patch(u.id, { setupCode: true })}>Setup code</button>}
                    {u.id !== me.id && !lastAdmin && <button className="plain ghost-del" style={{ fontSize: 12, color: 'var(--mut)' }} onClick={() => nav.ask({ title: `Remove ${u.name}?`, body: 'They can no longer sign in. Their history entries keep their name.', label: 'Remove', fn: () => patch(u.id, { removed: true }) })}>Remove</button>}
                  </div>); })}
                {pMsg && <span role="alert" style={{ fontSize: 12, color: 'var(--down)' }}>{pMsg}</span>}
                {!a.google && setup && <div role="status" style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: '10px 12px', borderRadius: 10, border: '1px solid var(--acc)', fontSize: 13 }}>
                  <span>Setup code for <b>{setup.name}</b>:</span><b className="mono" style={{ fontSize: 16, letterSpacing: '.1em' }}>{setup.code}</b>
                  <span className="mut" style={{ fontSize: 12, flex: '1 1 200px' }}>Give it to them in person or by message, or send the invite link, which fills it in. It works once, for 7 days, to create their PIN. It isn’t shown again.</span>
                  <input className="field mono" readOnly aria-label={`Invite link for ${setup.name}`} value={inviteLink(setup)} onFocus={e => e.currentTarget.select()} style={{ flex: '1 1 100%', height: 34, fontSize: 12 }} />
                  <button className="btn" style={{ height: 34, padding: '0 14px', fontSize: 13 }} onClick={copyLink}>{copied ? 'Copied' : 'Copy invite link'}</button>
                  <button className="plain to-fg" style={{ fontSize: 12, color: 'var(--mut)' }} onClick={() => setSetup(null)}>Done</button></div>}
                <form onSubmit={invite} style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingTop: 14, marginTop: 6, borderTop: '1px solid var(--line)' }}>
                  <span className="label">Add someone</span>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <input aria-label="Name" className="field" placeholder="Name" value={inv.name} onChange={e => setInv({ ...inv, name: e.target.value })} style={{ flex: '1 1 140px', width: 'auto' }} />
                    <input aria-label="Email" type="email" className="field" placeholder={`Email, for ${a.oName || 'OAuth2'} sign-in (optional)`} value={inv.email} onChange={e => setInv({ ...inv, email: e.target.value })} style={{ flex: '1 1 200px', width: 'auto' }} />
                    <select aria-label="Role" className="field" value={inv.role} onChange={e => setInv({ ...inv, role: e.target.value })} style={{ width: 'auto', flex: 'none', padding: '0 8px' }}><option value="member">Member</option><option value="admin">Admin</option></select>
                    <button type="submit" className="btn-p">Add</button>
                  </div>
                  <span role="status" style={{ fontSize: 12, color: 'var(--mut)' }}>{invMsg || (a.google ? `With an email they sign in through ${a.oName || 'OAuth2'} and land on this profile.` : 'They get a profile on the sign-in screen and a one-time setup code to create their PIN.')}</span>
                </form>
              </div>
            )}
            {tab === 'people' && <Mechanics store={store} g={g} nav={nav} />}

            {tab === 'log' && (
              <div style={{ ...card, gap: 4 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 8 }}><span className="card-t">Activity log</span>
                  <span style={{ display: 'flex', gap: 12, alignItems: 'baseline' }}><span className="mono mut" style={{ fontSize: 11 }}>{log.length ? `${shown.length} of ${log.length}` : ''}</span>{log.length > 12 && <button className="link" onClick={() => setAll(!all)}>{all ? 'Show less' : 'Show all'}</button>}</span></div>
                {shown.map(l => { const w = l.source && !l.by ? { name: l.source, color: '#8d9099' } : who(l.by); return (
                  <div key={l.id} className="row" style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '9px 0' }}>
                    <span title={w.name} style={{ width: 28, height: 28, flex: 'none', borderRadius: '50%', background: w.color, color: '#0d0e10', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700 }}>{w.name[0]?.toUpperCase()}</span>
                    <div style={{ flex: 1, minWidth: 0, fontSize: 13, lineHeight: 1.4 }}><b style={{ fontWeight: 600 }}>{l.by === me.id ? 'You' : w.name}</b> <span className="mut">{l.text}{l.source && l.by ? ` in ${l.source}` : ''}</span>
                      {(l.method || l.ip) && <div style={{ color: 'var(--mut)', marginTop: 3, fontSize: 12, overflowWrap: 'anywhere' }}>
                        <div>{l.method && `${l.method} · `}IP {l.ip || 'unavailable'}</div>
                        {l.method && <div>{l.device || 'Device details unavailable'}</div>}
                      </div>}
                    </div>
                    <span style={{ fontSize: 12, color: 'var(--mut)', whiteSpace: 'nowrap' }}>{carName(l.vid)}</span>
                    <span title={new Date(l.at).toLocaleString()} className="mono mut" style={{ fontSize: 10, whiteSpace: 'nowrap', minWidth: 70, textAlign: 'right' }}>{ago(l.at)}</span>
                  </div>); })}
                {signInError && <span role="alert" style={{ fontSize: 13, color: 'var(--down)' }}>{signInError}</span>}
                {!log.length && <span style={{ fontSize: 13, color: 'var(--mut)' }}>Nothing yet. Changes people make show up here.</span>}
              </div>
            )}

            {tab === 'ai' && <AiTab store={store} g={g} nav={nav} />}
            {tab === 'email' && <EmailTab store={store} g={g} me={me} nav={nav} />}
            {tab === 'tunnel' && <TunnelTab store={store} g={g} nav={nav} />}
            {tab === 'crowdsec' && <SecurityTab store={store} g={g} nav={nav} />}
            {tab === 'data' && <AdminData store={store} me={me} calc={calc} nav={nav} />}
            {tab === 'env' && <EnvTab g={g} />}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Mechanics: names to assign tasks and history to. They don't sign in; tasks assigned to one are logged as theirs when completed. */
function Mechanics({ store, g, nav }: { store: Store; g: Garage; nav: Nav }) {
  const [name, setName] = useState('');
  const all = g.settings.mechanics || [], list = all.filter(m => !m.removed);
  const put = (ms: Mechanic[]) => store.update(g2 => ({ ...g2, settings: { ...g2.settings, mechanics: ms } }));
  const add = (e: FormEvent) => { e.preventDefault(); const n = name.trim(); if (!n) return; put([...all, { id: 'm-' + uid(), name: n.slice(0, 60) }]); setName(''); };
  return (
    <div style={{ ...card, gap: 6 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, marginBottom: 8, flexWrap: 'wrap' }}><span className="card-t">Mechanics</span><span style={{ fontSize: 12, color: 'var(--mut)' }}>Not users: they can’t sign in. Assign tasks to them, and their completed tasks and services are logged as theirs.</span></div>
      {list.map(m => (
        <div key={m.id} className="row" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 0' }}>
          <span style={{ width: 30, height: 30, flex: 'none', borderRadius: '50%', background: '#8d9099', color: '#0d0e10', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700 }}>{m.name[0]?.toUpperCase()}</span>
          <Field value={m.name} aria-label={`Name of ${m.name}`} onSave={v => { const n = v.trim(); if (n) put(all.map(x => (x.id === m.id ? { ...x, name: n.slice(0, 60) } : x))); }} style={{ flex: 1, minWidth: 0, width: 'auto', height: 36 }} />
          <button className="plain ghost-del" style={{ fontSize: 12, color: 'var(--mut)' }} onClick={() => nav.ask({ title: `Remove ${m.name}?`, body: 'They come off the assign lists. Tasks and history done by them keep their name.', label: 'Remove', fn: () => put(all.map(x => (x.id === m.id ? { ...x, removed: true } : x))) })}>Remove</button>
        </div>))}
      <form onSubmit={add} style={{ display: 'flex', gap: 8, paddingTop: 14, marginTop: 6, borderTop: '1px solid var(--line)' }}>
        <input aria-label="Mechanic name" className="field" placeholder="Name, e.g. Dave at Westside Motors" value={name} onChange={e => setName(e.target.value)} style={{ flex: 1, minWidth: 0, width: 'auto' }} />
        <button type="submit" className="btn-p">Add mechanic</button>
      </form>
    </div>
  );
}
