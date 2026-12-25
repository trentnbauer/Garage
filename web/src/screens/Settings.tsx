import { type ChangeEvent, type FormEvent, Fragment, type ReactNode, useEffect, useState } from 'react';
import { type NKey, NROWS, type Prefs, prefsOf } from '../lib/notify.ts';
import type { Nav, Theme } from '../App.tsx';
import { buildIcs, type Calc, download, fdate, type Garage, has2fa, oauthOnly, type Settings as S, type User, UNITS, unitsOn } from '../lib/model.ts';
import { addPasskey, pkError } from '../lib/passkey.ts';
import { DEMO, type Store } from '../lib/store.ts';
import qrcode from 'qrcode-generator';
import { Icon } from '../ui/icons.tsx';
import { LANGS, resolveLang, tl } from '../lib/i18n.ts';

export const ACC: [string, string][] = [['Graphite', ''], ['Blue', '#5b84ff'], ['Teal', '#4fc3d9'], ['Green', '#3fcf8e'], ['Amber', '#e8b04b'], ['Orange', '#e8935b'], ['Red', '#f2685f'], ['Violet', '#b48cff']];
const msg = (m: { t: string; ok: boolean } | null) => m && <span role="status" style={{ fontSize: 12, color: m.ok ? 'var(--up)' : 'var(--down)' }}>{m.t}</span>;
const card = { background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 20, padding: 20, display: 'flex', flexDirection: 'column' as const, gap: 16 };

export const Toggle = ({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) => (
  <button type="button" role="switch" aria-checked={on} aria-label={label} title={label} className="plain" onClick={onClick} style={{ width: 44, height: 26, borderRadius: 999, flex: 'none', position: 'relative', background: on ? 'var(--acc)' : 'var(--line2)' }}>
    <span style={{ position: 'absolute', top: 3, left: on ? 21 : 3, width: 20, height: 20, borderRadius: '50%', background: on ? 'var(--accfg)' : '#fff', boxShadow: '0 1px 2px rgba(0,0,0,.3)', transition: 'left .15s' }} />
  </button>
);
export const Seg = <T extends string>({ value, opts, onPick, mono }: { value: T; opts: [T, string][]; onPick: (v: T) => void; mono?: boolean }) => (
  <div role="radiogroup" style={{ display: 'flex', gap: 4, padding: 4, background: 'var(--card2)', borderRadius: 12 }}>
    {opts.map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={value === k} className="plain" onClick={() => onPick(k)} style={{ padding: mono ? '6px 14px' : '6px 12px', borderRadius: 9, whiteSpace: 'nowrap', overflowWrap: 'normal', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', fontSize: 13, fontFamily: mono ? 'var(--mono)' : undefined, background: value === k ? 'var(--acc)' : 'transparent', color: value === k ? 'var(--accfg)' : 'var(--mut)' }}>{l}</button>)}
  </div>
);
export const Back = ({ nav }: { nav: Nav }) => <button className="btn" onClick={() => nav.go({ view: 'home' })} title={tl('Back to garage')} style={{ padding: '0 14px 0 10px', fontWeight: 500 }}><Icon n="chevron" s={15} style={{ transform: 'rotate(90deg)' }} />{tl('Garage')}</button>;

export function Settings({ store, me, calc, nav, narrow }: { store: Store; me: User; calc: Calc; nav: Nav; narrow: boolean }) {
  const g = calc.g, set = g.settings, a = g.auth;
  const [name, setName] = useState(me.name);
  const [pin, setPin] = useState(''), [pinMsg, setPinMsg] = useState<{ t: string; ok: boolean } | null>(null);
  const setS = (p: Partial<S>) => store.update(g2 => ({ ...g2, settings: { ...g2.settings, ...p } }));
  const needPin = me.role === 'admin' || a.signins;

  const saveName = () => { const n = name.trim(); if (n && n !== me.name) store.api('POST', '/api/me', { name: n }); };
  const savePin = async () => {
    if (pin.length < 4) { setPinMsg({ t: tl('Use at least 4 digits.'), ok: false }); return; }
    const r = await store.api('POST', '/api/pin', { pin });
    setPinMsg(r.ok ? { t: tl('PIN saved.'), ok: true } : { t: r.json.error || tl('Couldn’t save the PIN.'), ok: false }); if (r.ok) setPin('');
  };
  const clearPin = async () => { const r = await store.api('DELETE', '/api/pin'); setPinMsg(r.ok ? { t: tl('PIN removed.'), ok: true } : { t: r.json.error || '', ok: false }); };

  const curAcc = set.accent || '', custom = !!curAcc && !ACC.some(x => x[1] === curAcc);
  const rows = [
    { label: tl('Full width'), hint: tl('Use the whole screen. Off caps pages at a comfortable width on large monitors.'), on: !!set.fullWidth, flip: () => setS({ fullWidth: !set.fullWidth }) },
    { label: tl('Show total spend'), hint: tl('Fleet, per-car and yearly totals. Individual costs stay visible.'), on: set.showTotals !== false, flip: () => setS({ showTotals: set.showTotals === false }) },
  ];
  const num = (k: keyof S) => (e: ChangeEvent<HTMLInputElement>) => setS({ [k]: e.target.value === '' ? '' : +e.target.value } as Partial<S>);

  const showSec = a.tfaTotp !== false || a.tfaPasskey !== false || me.role !== 'viewer' || !!a.google;
  // Back from linking an account (Settings → Security): open that tab and say how it went.
  const [linkMsg] = useState(() => { const m = new URLSearchParams(location.search).get('oauthLink'); if (m !== null) history.replaceState(history.state, '', location.pathname); return m; });
  const [tab, setTab] = useState<'app' | 'profile' | 'security' | 'notify'>(linkMsg !== null ? 'security' : nav.ui.setTab || 'app');
  useEffect(() => { if (nav.ui.setTab) nav.go({ setTab: undefined }); }, []); // eslint-disable-line react-hooks/exhaustive-deps -- a link that opened one tab, used once
  const tabs = ([['app', tl('App settings'), tl('App'), 'gear'], ['profile', tl('Profile'), 'Profile', 'users'], ['security', tl('Security'), 'Security', 'shield'], ['notify', tl('Notifications'), tl('Alerts'), 'bell']] as const).filter(t => t[0] !== 'security' || showSec);
  const saved = <span className="mono" style={{ fontSize: 11, letterSpacing: '.12em', textTransform: 'uppercase', color: 'var(--mut)', ...(narrow ? { textAlign: 'center' } : { marginLeft: 'auto' }) }}>{tl('Saved automatically')}</span>;
  const lock = (k: 'units' | 'currency') => (g.envLocked?.includes(k === 'units' ? 'GARAGE_UNITS' : 'GARAGE_CURRENCY') ? `Set by ${k === 'units' ? 'GARAGE_UNITS' : 'GARAGE_CURRENCY'} in .env: a restart puts that value back` : '');
  const accStyle = (on: boolean) => ({ width: 30, height: 30, borderRadius: '50%', boxShadow: `0 0 0 2px var(--card), 0 0 0 ${on ? 4 : 0}px var(--fg)` });

  const app = <div style={{ display: 'grid', gridTemplateColumns: narrow ? 'minmax(0,1fr)' : 'minmax(0,1fr) minmax(0,1fr)', gap: 14, alignItems: 'start' }}>
    <div style={card}>
      {head(tl('Units'))}
      {(['units', 'currency'] as const).map((k, i) => <Row key={k} first={!i} narrow={narrow && k === 'currency'} label={k === 'units' ? tl('Distance') : tl('Currency')} hint={lock(k) || (k === 'units' ? tl('Odometer, intervals and economy') : tl('Costs and totals'))}>
        <Seg mono value={String(set[k])} opts={(k === 'units' ? [['mi', 'mi'], ['km', 'km']] : [['$', '$'], ['€', '€'], ['£', '£']]) as [string, string][]} onPick={v => setS({ [k]: v } as Partial<S>)} />
      </Row>)}
      <Row narrow={narrow} label={tl('Fuel price')} hint={tl('Per {x}, in dollars or cents', { x: set.units === 'mi' ? 'gallon' : 'litre' })}><Seg mono value={set.fuelCents ? 'c' : 'd'} opts={[['d', set.currency + '1.899'], ['c', '189.9¢']]} onPick={v => setS({ fuelCents: v === 'c' } as Partial<S>)} /></Row>
    </div>
    <PartUnitsCard store={store} me={me} calc={calc} />
    <div style={card}>
      {head(tl('Due soon'), tl('A reminder turns amber when it’s within either window, red once it’s passed. The Reminders list also shows Due soon from 85% of the interval.'))}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: 12 }}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><span className="label">{tl('Within (days)')}</span><input className="field" type="number" value={set.soonDays} onChange={num('soonDays')} style={{ fontFamily: 'var(--mono)' }} /></label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><span className="label">{tl('Within ({u})', { u: calc.u })}</span><input className="field" type="number" value={set.soonDist} onChange={num('soonDist')} style={{ fontFamily: 'var(--mono)' }} /></label>
      </div>
      <Row label={tl('Hide done tasks after')} hint={tl('Days before finished cards fold away. The 3 newest always stay.')}>
        <input type="number" min="0" aria-label={tl('Hide done tasks after (days)')} value={set.hideDoneDays} onChange={num('hideDoneDays')} style={{ height: 36, width: 80, borderRadius: 10, border: '1px solid var(--line2)', background: 'var(--card2)', color: 'var(--fg)', padding: '0 12px', fontSize: 14, fontFamily: 'var(--mono)' }} />
      </Row>
    </div>
    {me.role !== 'viewer' && g.vehicles.filter(v => !v.sold).length > 1 && <div style={card}>
      <Row first narrow={narrow} label={tl('Your main car')} hint={tl('Add fill-up and the + on Home start on it. Just for you.')}>
        <select className="field" aria-label={tl('Your main car')} style={{ padding: '0 10px', width: 'auto' }} value={me.mainCar ?? 'daily'} onChange={e => store.api('POST', '/api/me', { mainCar: e.target.value })}>
          {me.mainCar == null && <option value="daily" disabled>{tl('The garage’s daily driver')}</option>}
          <option value="">{tl('No main car')}</option>
          {g.vehicles.filter(v => !v.sold).map(v => <option key={v.id} value={v.id}>{v.nickname || v.model}</option>)}
        </select>
      </Row>
    </div>}
    <CalendarFeed calc={calc} />
    <div style={card}>
      <Row first narrow={narrow} label={tl('Theme')} hint={tl('On this device only. System follows your device’s light or dark setting.')}><Seg value={nav.theme} opts={[['dark', tl('Dark')], ['light', tl('Light')], ['system', tl('System')]]} onPick={v => nav.setTheme(v as Theme)} /></Row>
      <Row narrow={narrow} label={tl('Language')} hint={tl('For you on every device, and in your emails and notifications. Automatic follows your browser.')}>
        <select className="field" aria-label={tl('Language')} style={{ padding: '0 10px', width: 'auto' }} value={me.lang || ''} onChange={e => store.api('POST', '/api/me', { lang: e.target.value })}>
          <option value="">{tl('Automatic ({x})', { x: LANGS[resolveLang('')] })}</option>
          {Object.entries(LANGS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
        </select>
      </Row>
    </div>
    <div style={card}>
      {head(tl('Accent colour'), tl('Buttons, highlights and selected tabs'))}
      <div role="radiogroup" aria-label={tl('Accent colour')} style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        {ACC.map(([label, hex]) => <button key={label} type="button" role="radio" aria-checked={curAcc === hex} className="plain" onClick={() => setS({ accent: hex })} title={label} aria-label={label} style={{ ...accStyle(curAcc === hex), background: hex || '#ececec' }} />)}
        <label title={tl('Custom colour')} style={{ ...accStyle(custom), position: 'relative', cursor: 'pointer', background: 'conic-gradient(#f2685f,#e8b04b,#3fcf8e,#4fc3d9,#5b84ff,#b48cff,#f2685f)' }}>
          <input type="color" aria-label={tl('Custom colour')} value={/^#[0-9a-f]{6}$/i.test(curAcc) ? curAcc : '#5b84ff'} onChange={e => setS({ accent: e.target.value })} style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer', width: '100%', height: '100%' }} />
        </label>
      </div>
    </div>
    <div style={card}>
      {head(tl('Layout'))}
      {rows.map((t, i) => <Row key={t.label} first={!i} label={t.label} hint={t.hint}><Toggle on={t.on} label={t.label} onClick={t.flip} /></Row>)}
    </div>
    <div style={{ ...card, flexDirection: 'row', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
      <div style={{ flex: '1 1 220px' }}>{head(tl('Help'), tl('Six short slides: logging, due items, parts, fuel economy, diagnosis and installing the app.'))}</div>
      <button className="btn" onClick={() => nav.go({ tour: true })}>{tl('Replay the quick tour')}</button>
    </div>
  </div>;

  const profile = <div style={{ ...card, maxWidth: 720 }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
      <span style={{ width: 44, height: 44, borderRadius: '50%', flex: 'none', background: me.color, color: '#0b0b0b', fontWeight: 700, fontSize: 18, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{(me.name[0] || '?').toUpperCase()}</span>
      <div><div style={{ fontSize: 15, fontWeight: 600 }}>{me.name}</div><div style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('{x} · this device', { x: me.role === 'admin' ? tl('Admin') : me.role === 'viewer' ? tl('View only') : tl('Member') })}</div></div>
    </div>
    <div style={{ display: 'grid', gridTemplateColumns: narrow ? 'minmax(0,1fr)' : 'minmax(0,1fr) minmax(0,1fr)', gap: 12, paddingTop: 16, borderTop: '1px solid var(--line)' }}>
      <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><span className="label">{tl('Your name')}</span><input className="field" placeholder={tl('Shown in the greeting')} value={name} onChange={e => setName(e.target.value)} onBlur={saveName} /></label>
      <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><span className="label">{tl('Open a car on')}</span>
        <select className="field" style={{ padding: '0 10px' }} value={set.defaultSec} onChange={e => setS({ defaultSec: e.target.value })}><option value="overview">{tl('Overview')}</option><option value="board">{tl('Build board')}</option><option value="history">{tl('Service history')}</option><option value="reminders">{tl('Reminders')}</option><option value="parts">{tl('Parts')}</option><option value="notes">{tl('Notes')}</option></select></label>
    </div>
    {!oauthOnly(a) && <label style={{ display: 'flex', flexDirection: 'column', gap: 6, paddingTop: 16, borderTop: '1px solid var(--line)' }}><span className="label">{tl('Your PIN')}</span>
      <div style={{ display: 'flex', gap: 8 }}>
        <input className="field" type="password" inputMode="numeric" autoComplete="new-password" placeholder={me.hasPin ? tl('Saved. Type a new one to change it') : tl('4–8 digits')} value={pin} onChange={e => { setPin(e.target.value.replace(/\D/g, '').slice(0, 8)); setPinMsg(null); }} style={{ flex: 1 }} />
        <button type="button" className="btn-p" onClick={savePin} style={{ alignSelf: 'center', ...(pin ? {} : { background: 'var(--card2)', color: 'var(--mut)', cursor: 'default' }) }}>{tl('Save')}</button>
      </div>
      {pinMsg ? msg(pinMsg) : <span style={{ fontSize: 12, color: 'var(--mut)' }}>{me.role === 'admin' ? tl('Admins always need a PIN.') : a.signins ? tl('Needed to sign in, unless you use an authenticator app instead.') : tl('Optional while sign-ins are off. Stops others picking your profile.')}</span>}
      {me.hasPin && !needPin && <button type="button" className="plain ghost-del" onClick={clearPin} style={{ alignSelf: 'flex-start', fontSize: 12, color: 'var(--mut)' }}>{tl('Remove PIN')}</button>}
    </label>}
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', paddingTop: 16, borderTop: '1px solid var(--line)' }}>
      <button className="btn" onClick={store.logout}>{tl('Switch person')}</button>
      {me.role === 'admin' && <button className="btn" onClick={() => nav.go({ view: 'admin' })}>{tl('Manage people in Admin settings')}</button>}
    </div>
  </div>;

  return (
    <div className="frame">
      <div style={{ maxWidth: 1000, margin: '0 auto', padding: narrow ? '20px 16px 120px' : '32px 32px 64px', display: 'flex', flexDirection: 'column', gap: narrow ? 16 : 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <Back nav={nav} />
          <span style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: narrow ? 28 : 38, lineHeight: 1.1 }}>{tl('Settings')}</span>
          {!narrow && saved}
        </div>
        <div role="tablist" aria-label={tl('Settings sections')} style={narrow ? { display: 'grid', gridTemplateColumns: `repeat(${tabs.length},minmax(0,1fr))`, gap: 4, padding: 4, borderRadius: 16, background: 'var(--card)', border: '1px solid var(--line)' } : { display: 'flex', gap: 4, borderBottom: '1px solid var(--line)' }}>
          {tabs.map(([k, l, short, ic]) => { const on = tab === k; return <button key={k} type="button" role="tab" aria-selected={on} className="plain" onClick={() => setTab(k)} style={narrow
            ? { height: 56, borderRadius: 12, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 4, fontSize: 12, fontWeight: on ? 600 : 400, color: on ? 'var(--fg)' : 'var(--mut)', border: `1px solid ${on ? 'var(--acc)' : 'transparent'}`, background: on ? 'var(--accs)' : 'transparent' }
            : { height: 44, padding: '0 14px', display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, fontWeight: on ? 600 : 400, color: on ? 'var(--fg)' : 'var(--mut)', boxShadow: on ? 'inset 0 -2px 0 var(--acc)' : undefined }}><Icon n={ic} s={16} />{narrow ? short : l}</button>; })}
        </div>
        {tab === 'app' && app}
        {tab === 'profile' && profile}
        {tab === 'security' && <div style={{ maxWidth: 720, width: '100%', display: 'flex', flexDirection: 'column', gap: 14 }}><TwoFactor store={store} me={me} a={a} nav={nav} />{a.google && !!a.sso?.length && <Linked store={store} me={me} a={a} nav={nav} back={linkMsg} />}{me.role !== 'viewer' && <ApiKeys store={store} me={me} nav={nav} />}</div>}
        {tab === 'notify' && <NotifyCard store={store} me={me} calc={calc} narrow={narrow} />}
        {narrow && saved}
      </div>
    </div>
  );
}

const head = (t: string, hint?: string) => <div><div className="card-t">{t}</div>{hint && <div style={{ fontSize: 12, color: 'var(--mut)', lineHeight: 1.45, marginTop: 2 }}>{hint}</div>}</div>;
/** A setting: label and hint on the left, its control on the right (below, when narrow). */
function Row({ label, hint, first, narrow, children }: { label: string; hint?: string; first?: boolean; narrow?: boolean; children: ReactNode }) {
  return <div style={{ display: 'flex', alignItems: narrow ? 'flex-start' : 'center', flexDirection: narrow ? 'column' : 'row', justifyContent: 'space-between', gap: narrow ? 10 : 12, ...(first ? {} : { paddingTop: 14, borderTop: '1px solid var(--line)' }) }}>
    <div style={{ minWidth: 0 }}><div style={{ fontSize: 14 }}>{label}</div>{hint && <div style={{ fontSize: 12, color: 'var(--mut)' }}>{hint}</div>}</div>{children}
  </div>;
}
/** An on/off chip, "✓ App". */
const Chip = ({ on, label, title, off, onClick }: { on: boolean; label: string; title: string; off?: boolean; onClick: () => void }) => (
  <button type="button" className="plain" aria-pressed={on} aria-label={title} title={title} disabled={off} onClick={onClick} style={{ height: 30, padding: '0 11px', borderRadius: 999, fontSize: 12, display: 'inline-flex', alignItems: 'center', gap: 4, border: `1px solid ${on ? 'var(--acc)' : 'var(--line2)'}`, background: on ? 'var(--accs)' : 'transparent', color: on ? 'var(--fg)' : 'var(--mut)', opacity: off ? 0.45 : 1, cursor: off ? 'default' : 'pointer' }}>{on && '✓ '}{label}</button>
);

// #42: what reaches you, in the app and by email. Saved to your profile on the server, so the mailer follows it too.
const NGROUPS: [string, NKey[]][] = [['Tasks', ['mention', 'assigned', 'blocker', 'parts', 'done']], ['Reminders', ['overdue', 'soon']], ['Account', ['signin', 'update']]];
function NotifyCard({ store, me, calc, narrow }: { store: Store; me: User; calc: Calc; narrow: boolean }) {
  const g = calc.g, ready = !!(g.smtp?.enabled && g.smtp.host);
  const [p, setP] = useState<Prefs>(() => prefsOf(me, g.smtp)), [email, setEmail] = useState(me.email || ''), [err, setErr] = useState('');
  const save = async (next: Prefs) => { setP(next); const r = await store.api('POST', '/api/me', { notify: next }); setErr(r.ok ? '' : r.json.error || tl('Couldn’t save.')); };
  const saveEmail = async () => { const e = email.trim(); if (e === (me.email || '')) return; const r = await store.api('POST', '/api/me', { email: e }); setErr(r.ok ? '' : r.json.error || tl('Couldn’t save the email.')); };
  const off = { opacity: 0.45, pointerEvents: 'none' as const };
  const rows = NROWS.filter(r => r[0] !== 'update' || me.role === 'admin'), keys = rows.map(r => r[0]);
  // All / None set every switch at once (email only while email is set up); anything else is Custom.
  const every = (v: boolean) => keys.every(k => p.app[k] === v && (!ready || p.email[k] === v));
  const mode = every(true) ? 'all' : every(false) ? 'none' : 'custom';
  const setAll = (v: boolean) => save({ ...p, app: { ...p.app, ...Object.fromEntries(keys.map(k => [k, v])) }, email: ready ? { ...p.email, ...Object.fromEntries(keys.map(k => [k, v])) } : p.email });
  const group = ([title, ks]: [string, NKey[]]) => { const rs = rows.filter(r => ks.includes(r[0])); return rs.length > 0 && <div key={title} style={{ display: 'flex', flexDirection: 'column' }}>
    <span className="label" style={{ padding: '10px 0 8px' }}>{title}</span>
    {rs.map(([k, label, hint]) => <div key={k} title={hint} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 0', borderTop: '1px solid var(--line)' }}>
      <span style={{ flex: 1, minWidth: 0, fontSize: 14 }}>{label}</span>
      <Chip on={p.app[k]} label={tl('App')} title={tl('{label} in app', { label })} onClick={() => save({ ...p, app: { ...p.app, [k]: !p.app[k] } })} />
      <Chip on={ready && p.email[k]} off={!ready} label={tl('Email')} title={tl('{label} by email', { label })} onClick={() => save({ ...p, email: { ...p.email, [k]: !p.email[k] } })} />
    </div>)}
  </div>; };
  return <div style={{ display: 'flex', flexDirection: 'column', gap: 14, maxWidth: 720, width: '100%' }}>
    <div style={{ ...card, gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
        {head(tl('What reaches you'), tl('Only for cars you can see.'))}
        <Seg value={mode} opts={[['all', tl('All')], ['custom', tl('Custom')], ['none', tl('None')]]} onPick={v => { if (v !== 'custom') setAll(v === 'all'); }} />
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: narrow ? 'minmax(0,1fr)' : 'minmax(0,1fr) minmax(0,1fr)', gap: '0 28px', alignItems: 'start' }}>
        {group(NGROUPS[0])}
        <div>{group(NGROUPS[1])}{group(NGROUPS[2])}</div>
      </div>
      {err && <span role="alert" style={{ fontSize: 12, color: 'var(--down)' }}>{err}</span>}
    </div>
    <div style={{ ...card, gap: 14 }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
        {head(tl('Email delivery'), tl('Where and when emails arrive.'))}
        <span className="pill" style={{ background: ready ? '#3fcf8e22' : 'var(--card2)', color: ready ? 'var(--up)' : 'var(--mut)' }}>{ready ? tl('Email ready') : tl('Email off')}</span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: narrow ? 'minmax(0,1fr)' : 'minmax(0,1.1fr) auto minmax(0,1.1fr)', gap: 12, paddingTop: 14, borderTop: '1px solid var(--line)', alignItems: 'end' }}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><span className="label">{tl('Email to')}</span><input className="field" type="email" placeholder="you@example.com" value={email} onChange={e => setEmail(e.target.value)} onBlur={saveEmail} /></label>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, ...(ready ? {} : off) }}><span className="label">{tl('Reminder digest')}</span><Seg value={p.digest} opts={[['off', tl('Off')], ['daily', tl('Daily')], ['weekly', tl('Weekly')]]} onPick={v => save({ ...p, digest: v })} /></div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, ...(ready ? {} : off) }}><span className="label">{tl('Quiet hours')}</span>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>{[0, 1].map(i => <Fragment key={i}>{i === 1 && <span className="mut">–</span>}<input className="field mono" type="time" aria-label={i ? tl('Quiet hours end') : tl('Quiet hours start')} value={p.quiet[i]} onChange={e => setP({ ...p, quiet: (i ? [p.quiet[0], e.target.value] : [e.target.value, p.quiet[1]]) as [string, string] })} onBlur={() => save(p)} style={{ flex: 1, minWidth: 0 }} /></Fragment>)}</div></div>
      </div>
      <span style={{ fontSize: 12, color: 'var(--mut)', lineHeight: 1.45 }}>{ready ? tl('The digest gathers overdue and due-soon reminders across every car. During quiet hours emails wait until morning; in-app is unaffected.') : tl('Email is off for this garage. An admin can set it up in Admin settings.')}</span>
    </div>
  </div>;
}

// Which units show in the unit pickers for parts. Saved to your own profile.
function PartUnitsCard({ store, me, calc }: { store: Store; me: User; calc: Calc }) {
  const [on, setOn] = useState(() => unitsOn(me, calc.u)), [err, setErr] = useState('');
  const flip = async (u: string) => { const next = on.includes(u) ? on.filter(x => x !== u) : [...on, u]; setOn(next); const r = await store.api('POST', '/api/me', { partUnits: next }); setErr(r.ok ? '' : r.json.error || tl('Couldn’t save.')); };
  const groups = [['count', tl('Counted')], [calc.u === 'km' ? 'metric' : 'imperial', calc.u === 'km' ? tl('Metric') : 'US'], [calc.u === 'km' ? 'imperial' : 'metric', calc.u === 'km' ? 'US' : 'Metric']] as const;
  return <div style={card}>
    {head(tl('Part units'), tl('The units you can pick for a part, e.g. 4.5 L of oil. “Each” is always there. Just for you.'))}
    {groups.map(([sys, label]) => <div key={sys} style={{ display: 'flex', alignItems: 'flex-start', gap: 10, paddingTop: 14, borderTop: '1px solid var(--line)' }}>
      <span className="label" style={{ width: 70, flex: 'none', lineHeight: '32px' }}>{label}</span>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{UNITS.filter(x => x.sys === sys && x.u).map(x => { const o = on.includes(x.u); return <button key={x.u} type="button" className="plain" aria-pressed={o} onClick={() => flip(x.u)} style={{ height: 32, padding: '0 12px', borderRadius: 999, border: `1px solid ${o ? 'var(--fg)' : 'var(--line2)'}`, color: o ? 'var(--fg)' : 'var(--mut)', fontSize: 13 }}>{o && '✓ '}{x.label}</button>; })}</div>
    </div>)}
    {err && <span role="alert" style={{ fontSize: 12, color: 'var(--down)' }}>{err}</span>}
  </div>;
}

/** Two-factor sign-in: authenticator app and passkeys. gate: shown in the sign-in prompt when an admin requires it, without the card's frame. */
const btnW = { width: 104, justifyContent: 'center', flexShrink: 0 } as const;
const qrUrl = (text: string) => { const q = qrcode(0, 'M'); q.addData(text); q.make(); return q.createDataURL(5, 4); };

export function TwoFactor({ store, me, a, nav, gate }: { store: Store; me: User; a: Garage['auth']; nav: Nav; gate?: boolean }) {
  const [setup, setSetup] = useState<{ secret: string; uri: string } | null>(null), [code, setCode] = useState(''), [tfaMsg, setTfaMsg] = useState<{ t: string; ok: boolean } | null>(null), [copied, setCopied] = useState(false);
  const required = a.tfaRequire === 'all' || ((a.tfaRequire === 'admins' || a.tfaRequire === 'settings') && me.role === 'admin');
  const pkAdd = async () => { setTfaMsg(null); try { await addPasskey(); await store.api('GET', '/api/state'); setTfaMsg({ t: tl('Passkey added.'), ok: true }); } catch (e) { setTfaMsg({ t: pkError(e), ok: false }); } };
  const pkRemove = (k: { id: string; name: string }) => nav.ask({ title: tl('Remove this passkey?'), body: tl('“{name}” won’t sign you in any more.', { name: k.name }), label: tl('Remove'), fn: async () => { const r = await store.api('DELETE', '/api/passkeys/' + encodeURIComponent(k.id)); setTfaMsg(r.ok ? null : { t: r.json.error || '', ok: false }); } });
  const totpStart = async () => { setTfaMsg(null); const r = await store.api('POST', '/api/totp/start'); if (r.ok) { setSetup(r.json as { secret: string; uri: string }); setCode(''); setCopied(false); } else setTfaMsg({ t: r.json.error || '', ok: false }); };
  const totpVerify = async (e: FormEvent) => { e.preventDefault(); const r = await store.api('POST', '/api/totp/verify', { code }); if (r.ok) { setSetup(null); setTfaMsg({ t: tl('Authenticator app is on.'), ok: true }); } else { setTfaMsg({ t: r.json.error || '', ok: false }); setCode(''); } };
  const totpOff = () => nav.ask({ title: tl('Turn off the authenticator app?'), body: tl('You won’t be asked for a code when you sign in.'), label: tl('Turn off'), fn: async () => { const r = await store.api('DELETE', '/api/totp'); setTfaMsg(r.ok ? null : { t: r.json.error || '', ok: false }); } });
  const has2 = has2fa(me, a), pks = me.passkeys || [];
  if (a.tfaTotp === false && a.tfaPasskey === false) return null;
  return (
    <div style={{ ...card, gap: 14, borderColor: gate ? 'transparent' : 'var(--line)', ...(gate ? { padding: 0 } : {}) }}>
      {!gate && <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 }}><span className="card-t">{tl('Two-factor sign-in')}</span>
        {(() => { const [t, c] = has2 ? ['On', '#3fcf8e'] : required ? ['Required', '#e8b04b'] : ['Off', '#8d9099']; return <span style={{ fontSize: 11, padding: '3px 10px', borderRadius: 999, background: c + '22', color: c }}>{t}</span>; })()}</div>}
      {required && !has2 && !gate && <div style={{ fontSize: 13, lineHeight: 1.5, padding: '10px 12px', borderRadius: 12, background: 'rgba(232,176,75,.12)', color: '#e8b04b' }}>{tl('An admin requires two-factor for your account. Set up an authenticator app or a passkey below to carry on.')}</div>}
      {a.tfaTotp !== false && <div style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 12, borderTop: '1px solid var(--line)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <div style={{ minWidth: 0 }}><div style={{ fontSize: 14 }}>{tl('Authenticator app')}</div><div style={{ fontSize: 12, color: 'var(--mut)' }}>{me.hasTotp ? tl('On — you’ll be asked for a 6-digit code after signing in.') : tl('A 6-digit code from an app on your phone.')}</div></div>
          {me.hasTotp && !setup && <button type="button" className="btn" style={btnW} onClick={totpOff}>{tl('Turn off')}</button>}
          {!me.hasTotp && !setup && <button type="button" className="btn-p" style={btnW} onClick={totpStart}>{tl('Set up')}</button>}
        </div>
        {setup && (
          <form onSubmit={totpVerify} style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 14, borderRadius: 14, background: 'var(--card2)' }}>
            <span style={{ fontSize: 13, lineHeight: 1.5 }}>{tl('1. In Google Authenticator, 1Password, Authy or similar, scan this code — or enter the key, or open the link on your phone.')}</span>
            <img src={qrUrl(setup.uri)} alt={tl('QR code for your authenticator app')} width={180} height={180} style={{ borderRadius: 10, imageRendering: 'pixelated' }} />
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <span className="mono" style={{ fontSize: 15, letterSpacing: '.08em', padding: '8px 12px', borderRadius: 10, background: 'var(--card)', userSelect: 'all' }}>{setup.secret.replace(/(.{4})/g, '$1 ').trim()}</span>
              <button type="button" className="btn" onClick={() => navigator.clipboard?.writeText(setup.secret).then(() => setCopied(true), () => {})}>{copied ? tl('Copied') : tl('Copy key')}</button>
              <a href={setup.uri} style={{ fontSize: 13 }}>{tl('Open in authenticator')}</a>
            </div>
            <span style={{ fontSize: 13 }}>{tl('2. Enter the 6-digit code it shows.')}</span>
            <div style={{ display: 'flex', gap: 8 }}>
              <input className="field" inputMode="numeric" autoComplete="one-time-code" placeholder="123456" aria-label={tl('6-digit code')} value={code} onChange={e => { const v = e.target.value.replace(/\D/g, '').slice(0, 6); setCode(v); if (v.length === 6) { const f = e.target.form; setTimeout(() => f?.requestSubmit()); } }} style={{ width: 150, background: 'var(--card2)', fontFamily: 'var(--mono)', letterSpacing: '.2em' }} />
              <button type="submit" className="btn-p" style={{ height: 40 }}>{tl('Verify & turn on')}</button>
              <button type="button" className="btn" style={{ height: 40, boxSizing: 'border-box' }} onClick={() => setSetup(null)}>{tl('Cancel')}</button>
            </div>
          </form>
        )}
      </div>}
      {a.tfaPasskey !== false && <div style={{ display: 'flex', flexDirection: 'column', paddingTop: 12, borderTop: '1px solid var(--line)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingBottom: pks.length ? 8 : 0 }}>
          <div style={{ minWidth: 0 }}><div style={{ fontSize: 14 }}>{tl('Passkeys')}</div><div style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('Face ID, Touch ID, Windows Hello or a security key. Signs you in without a password.')}</div></div>
          <button type="button" className="btn-p" style={btnW} onClick={pkAdd}>{pks.length ? tl('Add') : tl('Set up')}</button>
        </div>
        {pks.map(k => <div key={k.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', borderTop: '1px solid var(--line)', fontSize: 13 }}><span className="mut"><Icon n="lock" s={15} /></span><span style={{ flex: 1, minWidth: 0 }}>{k.name} <span className="mut" style={{ fontSize: 12 }}>{tl('· added {fdate}', { fdate: fdate(k.at.slice(0, 10)) })}</span></span><button type="button" className="plain ghost-del" style={{ fontSize: 12, color: 'var(--mut)' }} onClick={() => pkRemove(k)}>{tl('Remove')}</button></div>)}
      </div>}
      {has2 && !required && !gate && <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingTop: 12, borderTop: '1px solid var(--line)', cursor: 'pointer' }}>
        <span style={{ minWidth: 0 }}><span style={{ display: 'block', fontSize: 14 }}>{tl('Always use two steps')}</span><span style={{ display: 'block', fontSize: 12, color: 'var(--mut)' }}>{me.mfa ? tl('On: after your PIN you’re asked for your authenticator code or passkey.') : me.hasTotp ? tl('Off: a passkey or your authenticator code also signs you in on its own.') : tl('Off: your PIN or your passkey each signs you in on its own.')}</span></span>
        <input type="checkbox" role="switch" checked={!!me.mfa} onChange={e => store.api('POST', '/api/me', { mfa: e.target.checked })} style={{ width: 18, height: 18, accentColor: 'var(--acc)', margin: 0 }} />
      </label>}
      {msg(tfaMsg)}
    </div>
  );
}

/** Accounts with a sign-in provider (Google, Cloudflare…) linked to this profile, so that provider signs you in even when its email
 *  isn't the one on your profile. Linking goes through the provider and comes back here with ?oauthLink=. */
function Linked({ store, me, a, nav, back }: { store: Store; me: User; a: Garage['auth']; nav: Nav; back: string | null }) {
  const [err, setErr] = useState('');
  const links = me.oauthLinks || {};
  const unlink = (p: { key: string; name: string }) => nav.ask({ title: tl('Unlink {name}?', { name: p.name }), body: tl('{x} won’t sign you in to this profile any more{x2}.', { x: links[p.key], x2: me.email && links[p.key] !== me.email ? '' : tl(' unless it’s your profile’s email') }), label: tl('Unlink'), fn: async () => { const r = await store.api('DELETE', '/api/oauth/link/' + p.key); setErr(r.ok ? '' : r.json.error || ''); } });
  const note = err ? { t: err, ok: false } : back === 'linked' ? { t: tl('Account linked.'), ok: true } : back ? { t: back, ok: false } : null;
  return (
    <div style={{ ...card, gap: 14 }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <span className="card-t">{tl('Linked accounts')}</span>
        <span style={{ fontSize: 12, color: 'var(--mut)', lineHeight: 1.5 }}>{tl('Link an account to sign in to this profile with it, even if its email isn’t')} {me.email ? <span style={{ overflowWrap: 'anywhere' }}>{me.email}</span> : tl('on your profile')}.</span>
      </div>
      {(a.sso || []).map(p => <div key={p.key} style={{ display: 'flex', alignItems: 'center', gap: 10, paddingTop: 10, borderTop: '1px solid var(--line)', fontSize: 14 }}>
        <span className="mut"><Icon n="lock" s={15} /></span>
        <span style={{ flex: 1, minWidth: 0 }}>{p.name}{links[p.key] && <span className="mut" style={{ display: 'block', fontSize: 12, overflowWrap: 'anywhere' }}>{links[p.key]}</span>}</span>
        {links[p.key] ? <button type="button" className="btn" style={btnW} onClick={() => unlink(p)}>{tl('Unlink')}</button> : <a className="btn-p" href={`/api/oauth/start?p=${p.key}&link=1`} style={{ ...btnW, textDecoration: 'none' }}>{tl('Link')}</a>}
      </div>)}
      {msg(note)}
    </div>
  );
}

/** Your API keys for the API (reads, odometer readings, fill-ups, tasks and reminders done). A new key is shown once, here, until you dismiss it. */
function ApiKeys({ store, me, nav }: { store: Store; me: User; nav: Nav }) {
  const [name, setName] = useState(''), [access, setAccess] = useState<'full' | 'readings' | 'read'>('full'), [fresh, setFresh] = useState(''), [copied, setCopied] = useState(false), [m, setM] = useState<{ t: string; ok: boolean } | null>(null);
  const ks = me.apiKeys || [], origin = location.origin;
  const can = { full: tl('Everything'), readings: tl('Add readings'), read: tl('Read only') };
  const hint = { full: tl('Reads everything, and adds, edits and deletes entries, tasks, reminders and parts.'), readings: tl('Reads everything, and adds only odometer readings and fill-ups. Enough for Trip.'), read: tl('Reads everything and changes nothing.') };
  const make = async (e: FormEvent) => {
    e.preventDefault(); setM(null);
    const r = await store.api('POST', '/api/apikeys', { name: name.trim(), access });
    if (r.ok) { setFresh((r.json as { key: string }).key); setCopied(false); setName(''); } else setM({ t: r.json.error || tl('Couldn’t make the key.'), ok: false });
  };
  const remove = (k: { id: string; name: string }) => nav.ask({ title: tl('Remove this API key?'), body: tl('Anything using “{name}” stops working.', { name: k.name }), label: tl('Remove'), fn: async () => { const r = await store.api('DELETE', '/api/apikeys/' + k.id); setM(r.ok ? null : { t: r.json.error || '', ok: false }); } });
  return (
    <div style={{ ...card, gap: 14 }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <span className="card-t">{tl('API keys')}</span>
        <span style={{ fontSize: 12, color: 'var(--mut)', lineHeight: 1.5 }}>{tl('Read every car\'s details, service history, reminders, parts, notes and tasks, and add odometer readings, fill-ups and tasks, or mark reminders done (for example from Home Assistant). Send the key as')} <span className="mono">{tl('Authorization: Bearer <key>')}</span> {tl('to')} <span className="mono" style={{ overflowWrap: 'anywhere' }}>{tl('{origin}/api/v1/cars', { origin })}</span>.</span>
      </div>
      {fresh && <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: 14, borderRadius: 14, background: 'var(--card2)' }}>
        <span style={{ fontSize: 13 }}>{tl('Copy your key now. Garage won’t show it again.')}</span>
        <span className="mono" style={{ fontSize: 13, padding: '8px 12px', borderRadius: 10, background: 'var(--card)', userSelect: 'all', overflowWrap: 'anywhere' }}>{fresh}</span>
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="btn-p" onClick={() => navigator.clipboard?.writeText(fresh).then(() => setCopied(true), () => {})}>{copied ? tl('Copied') : tl('Copy key')}</button>
          <button type="button" className="btn" onClick={() => setFresh('')}>{tl('Done')}</button>
        </div>
      </div>}
      <form onSubmit={make} style={{ display: 'flex', gap: 8 }}>
        <input className="field" placeholder={tl('Name, e.g. Home Assistant')} aria-label={tl('API key name')} maxLength={60} value={name} onChange={e => setName(e.target.value)} style={{ flex: 1, minWidth: 0, background: 'var(--card2)' }} />
        <button type="submit" className="btn-p" style={btnW}>{tl('Make key')}</button>
      </form>
      <div role="group" aria-label={tl('What the new key can do')} style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'flex-start' }}>
        <Seg value={access} opts={[['full', can.full], ['readings', can.readings], ['read', can.read]]} onPick={setAccess} />
        <span style={{ fontSize: 12, color: 'var(--mut)', lineHeight: 1.5 }}>{hint[access]}</span>
      </div>
      {ks.map(k => <div key={k.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', borderTop: '1px solid var(--line)', fontSize: 13 }}><span className="mut"><Icon n="lock" s={15} /></span><span style={{ flex: 1, minWidth: 0 }}>{k.name} <span className="mut" style={{ fontSize: 12 }}>· {can[k.access || 'full']} {tl('· made {fdate}{x}', { fdate: fdate(k.at.slice(0, 10)), x: k.used ? tl(' · last used {fdate}', { fdate: fdate(k.used) }) : tl(' · not used yet') })}</span></span><button type="button" className="plain ghost-del" style={{ fontSize: 12, color: 'var(--mut)' }} onClick={() => remove(k)}>{tl('Remove')}</button></div>)}
      {msg(m)}
    </div>
  );
}

/** When an admin requires two-factor and this account has none: a prompt over the app until it's set up. */
export function TwoFactorGate({ store, me, a, nav }: { store: Store; me: User; a: Garage['auth']; nav: Nav }) {
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 70, background: 'rgba(0,0,0,.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div role="dialog" aria-modal="true" aria-labelledby="tfa-gate" style={{ width: 'min(560px,100%)', maxHeight: '90vh', overflow: 'auto', background: 'var(--card)', border: '1px solid var(--line2)', borderRadius: 22, padding: 22, display: 'flex', flexDirection: 'column', gap: 14, boxShadow: 'var(--shadow)' }}>
        <span style={{ width: 40, height: 40, borderRadius: 12, background: 'var(--accs)', color: 'var(--acc)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon n="lock" s={20} /></span>
        <span id="tfa-gate" style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 24 }}>{tl('Set up two-factor sign-in')}</span>
        <span style={{ fontSize: 14, color: 'var(--mut)', lineHeight: 1.5 }}>{tl('An admin requires it for your account. Add an authenticator app or a passkey to carry on. It takes about a minute, and you can change it later in Settings.')}</span>
        <TwoFactor store={store} me={me} a={a} nav={nav} gate />
        <button type="button" className="link" onClick={store.logout} style={{ alignSelf: 'flex-start', fontSize: 13 }}>{tl('Not you? Switch person')}</button>
      </div>
    </div>
  );
}

/** A private link a calendar app subscribes to, so reminders stay current; the one-off file stays for apps that can't subscribe. */
function CalendarFeed({ calc }: { calc: Calc }) {
  const [token, setToken] = useState<string | null>(null), [msg, setMsg] = useState('');
  const call = (method: string) => fetch('/api/calendar-feed', { method, credentials: 'same-origin' }).then(r => r.json().catch(() => ({})).then(j => ({ ok: r.ok, j })), () => ({ ok: false, j: {} as { token?: string | null } }));
  useEffect(() => { if (!DEMO) void call('GET').then(({ ok, j }) => ok && setToken(j.token ?? null)); }, []);
  const url = token ? `${location.origin}/p/cal/${token}.ics` : '';
  const make = async () => { const r = await call('POST'); if (r.ok) { setToken(r.j.token ?? null); setMsg(''); } else setMsg(tl('Couldn’t make the link.')); };
  const off = async () => { const r = await call('DELETE'); if (r.ok) { setToken(null); setMsg(''); } else setMsg(tl('Couldn’t turn it off.')); };
  const copy = () => navigator.clipboard?.writeText(url).then(() => setMsg(tl('Copied.')), () => setMsg(tl('Copy didn’t work. Select the link and copy it.')));
  return (
    <div style={{ ...card, gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
        <div style={{ flex: '1 1 220px' }}>{head(tl('Calendar feed'), tl('Reminders and task target dates in Google, Apple or Outlook Calendar. Km-based reminders use the estimated date.'))}</div>
        <button className="btn" onClick={() => download('garage-reminders.ics', buildIcs(calc), 'text/calendar')}><Icon n="download" s={15} />{tl('Download .ics')}</button>
        {!DEMO && !token && <button className="btn" onClick={make}>{tl('Make a calendar link')}</button>}
      </div>
      {token && <>
        <input className="field" readOnly aria-label={tl('Calendar link')} value={url} onFocus={e => e.currentTarget.select()} style={{ fontFamily: 'var(--mono)', fontSize: 12, width: '100%', boxSizing: 'border-box' }} />
        <div className="mut" style={{ fontSize: 12, lineHeight: 1.45 }}>{tl('Add this link as a calendar subscription (in Google Calendar: Other calendars › From URL). Anyone who has it can read your reminders, so keep it private. Calendar apps refresh it every few hours.')}</div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="btn" onClick={copy}>{tl('Copy link')}</button>
          <button className="btn" onClick={make}>{tl('Make a new link')}</button>
          <button className="btn" onClick={off}>{tl('Turn off')}</button>
        </div>
      </>}
      {msg && <span role="status" className="mut" style={{ fontSize: 12 }}>{msg}</span>}
    </div>
  );
}
