import { type ChangeEvent, type FormEvent, Fragment, useState } from 'react';
import { NROWS, type Prefs, prefsOf } from '../lib/notify.ts';
import type { Nav } from '../App.tsx';
import { buildIcs, type Calc, download, fdate, type Garage, has2fa, type Settings as S, type User, UNITS, unitsOn } from '../lib/model.ts';
import { addPasskey, pkError } from '../lib/passkey.ts';
import type { Store } from '../lib/store.ts';
import qrcode from 'qrcode-generator';
import { Icon } from '../ui/icons.tsx';

export const ACC: [string, string][] = [['Graphite', ''], ['Blue', '#5b84ff'], ['Teal', '#4fc3d9'], ['Green', '#3fcf8e'], ['Amber', '#e8b04b'], ['Orange', '#e8935b'], ['Red', '#f2685f'], ['Violet', '#b48cff']];
const msg = (m: { t: string; ok: boolean } | null) => m && <span role="status" style={{ fontSize: 12, color: m.ok ? 'var(--up)' : 'var(--down)' }}>{m.t}</span>;
const card = { background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 20, padding: 20, display: 'flex', flexDirection: 'column' as const, gap: 16 };

export const Toggle = ({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) => (
  <button type="button" role="switch" aria-checked={on} aria-label={label} title={label} className="plain" onClick={onClick} style={{ width: 44, height: 26, borderRadius: 999, flex: 'none', position: 'relative', background: on ? '#7a7a7a' : '#2e2e2e' }}>
    <span style={{ position: 'absolute', top: 3, left: on ? 21 : 3, width: 20, height: 20, borderRadius: '50%', background: '#fff', transition: 'left .15s' }} />
  </button>
);
export const Seg = <T extends string>({ value, opts, onPick, mono }: { value: T; opts: [T, string][]; onPick: (v: T) => void; mono?: boolean }) => (
  <div role="radiogroup" style={{ display: 'flex', gap: 4, padding: 4, background: 'var(--card2)', borderRadius: 12 }}>
    {opts.map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={value === k} className="plain" onClick={() => onPick(k)} style={{ padding: mono ? '6px 14px' : '6px 12px', borderRadius: 9, fontSize: 13, fontFamily: mono ? 'var(--mono)' : undefined, background: value === k ? 'var(--acc)' : 'transparent', color: value === k ? 'var(--accfg)' : 'var(--mut)' }}>{l}</button>)}
  </div>
);
export const Back = ({ nav }: { nav: Nav }) => <button className="btn" onClick={() => nav.go({ view: 'home' })} title="Back to garage" style={{ padding: '0 14px 0 10px', fontWeight: 500 }}><Icon n="chevron" s={15} style={{ transform: 'rotate(90deg)' }} />Garage</button>;

export function Settings({ store, me, calc, nav, narrow }: { store: Store; me: User; calc: Calc; nav: Nav; narrow: boolean }) {
  const g = calc.g, set = g.settings, a = g.auth;
  const [name, setName] = useState(me.name);
  const [pin, setPin] = useState(''), [pinMsg, setPinMsg] = useState<{ t: string; ok: boolean } | null>(null);
  const setS = (p: Partial<S>) => store.update(g2 => ({ ...g2, settings: { ...g2.settings, ...p } }));
  const needPin = me.role === 'admin' || a.signins;

  const saveName = () => { const n = name.trim(); if (n && n !== me.name) store.api('POST', '/api/me', { name: n }); };
  const savePin = async () => {
    if (pin.length < 4) { setPinMsg({ t: 'Use at least 4 digits.', ok: false }); return; }
    const r = await store.api('POST', '/api/pin', { pin });
    setPinMsg(r.ok ? { t: 'PIN saved.', ok: true } : { t: r.json.error || 'Couldn’t save the PIN.', ok: false }); if (r.ok) setPin('');
  };
  const clearPin = async () => { const r = await store.api('DELETE', '/api/pin'); setPinMsg(r.ok ? { t: 'PIN removed.', ok: true } : { t: r.json.error || '', ok: false }); };

  const curAcc = set.accent || '', custom = !!curAcc && !ACC.some(x => x[1] === curAcc);
  const rows = [
    { label: 'Full width', hint: 'Use the whole screen. Off caps pages at a comfortable width on large and ultrawide monitors.', on: !!set.fullWidth, flip: () => setS({ fullWidth: !set.fullWidth }) },
    { label: 'Show total spend', hint: 'Fleet, per-car and yearly totals. Individual costs stay visible.', on: set.showTotals !== false, flip: () => setS({ showTotals: set.showTotals === false }) },
  ];
  const num = (k: keyof S) => (e: ChangeEvent<HTMLInputElement>) => setS({ [k]: e.target.value === '' ? '' : +e.target.value } as Partial<S>);

  return (
    <div className="frame">
      <div style={{ maxWidth: 1000, margin: '0 auto', padding: narrow ? '20px 16px 120px' : '32px 32px 64px', display: 'flex', flexDirection: 'column', gap: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <Back nav={nav} />
          <span style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 32 }}>Settings</span>
          <span className="mono" style={{ marginLeft: 'auto', fontSize: 11, letterSpacing: '.12em', textTransform: 'uppercase', color: 'var(--mut)' }}>Saved automatically</span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,420px),1fr))', gap: 12 }}>
          <NotifyCard store={store} me={me} calc={calc} narrow={narrow} />
          <div style={card}>
            <span className="card-t">Profile</span>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><span className="label">Your name</span><input className="field" placeholder="Shown in the greeting" value={name} onChange={e => setName(e.target.value)} onBlur={saveName} /></label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><span className="label">Open a car on</span>
              <select className="field" style={{ padding: '0 10px' }} value={set.defaultSec} onChange={e => setS({ defaultSec: e.target.value })}><option value="overview">Overview</option><option value="board">Build board</option><option value="history">Service history</option><option value="reminders">Reminders</option><option value="parts">Parts</option><option value="notes">Notes</option></select></label>
            {!(a.signins && a.google) && <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><span className="label">Your PIN</span>
              <div style={{ display: 'flex', gap: 8 }}>
                <input className="field" type="password" inputMode="numeric" autoComplete="new-password" placeholder={me.hasPin ? 'Saved. Type a new one to change it' : '4–8 digits'} value={pin} onChange={e => { setPin(e.target.value.replace(/\D/g, '').slice(0, 8)); setPinMsg(null); }} style={{ flex: 1 }} />
                <button type="button" className="plain" onClick={savePin} style={{ height: 40, padding: '0 16px', borderRadius: 999, fontSize: 13, fontWeight: 600, display: 'flex', alignItems: 'center', background: pin ? 'var(--acc)' : 'var(--card2)', color: pin ? 'var(--accfg)' : 'var(--mut)' }}>Save</button>
              </div>
              {pinMsg ? msg(pinMsg) : <span style={{ fontSize: 12, color: 'var(--mut)' }}>{me.role === 'admin' ? 'Admins always need a PIN.' : a.signins ? 'Needed to sign in, unless you use an authenticator app instead.' : 'Optional while sign-ins are off. Stops others picking your profile.'}</span>}
              {me.hasPin && !needPin && <button type="button" className="plain ghost-del" onClick={clearPin} style={{ alignSelf: 'flex-start', fontSize: 12, color: 'var(--mut)' }}>Remove PIN</button>}
            </label>}
            <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
              <button className="link" style={{ fontSize: 13 }} onClick={store.logout}>Switch person</button>
              {me.role === 'admin' && <button className="link" style={{ fontSize: 13 }} onClick={() => nav.go({ view: 'admin' })}>Manage people in Admin settings</button>}
            </div>
          </div>

          <TwoFactor store={store} me={me} a={a} nav={nav} />

          <div style={card}>
            <span className="card-t">Units</span>
            {([['Distance', 'Odometer, intervals and economy', 'units', [['mi', 'mi'], ['km', 'km']]], ['Currency', 'Costs and totals', 'currency', [['$', '$'], ['€', '€'], ['£', '£']]]] as const).map(([label, hint, k, opts]) => (
              <div key={k} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                <div><div style={{ fontSize: 14 }}>{label}</div><div style={{ fontSize: 12, color: 'var(--mut)' }}>{g.envLocked?.includes(k === 'units' ? 'GARAGE_UNITS' : 'GARAGE_CURRENCY') ? `Set by ${k === 'units' ? 'GARAGE_UNITS' : 'GARAGE_CURRENCY'} in .env` : hint}</div></div>
                <Seg mono value={String(set[k])} opts={opts as unknown as [string, string][]} onPick={v => { if (!g.envLocked?.includes(k === 'units' ? 'GARAGE_UNITS' : 'GARAGE_CURRENCY')) setS({ [k]: v } as Partial<S>); }} />
              </div>
            ))}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <div><div style={{ fontSize: 14 }}>Fuel price</div><div style={{ fontSize: 12, color: 'var(--mut)' }}>Price per {set.units === 'mi' ? 'gallon' : 'litre'}, in dollars or cents</div></div>
              <Seg mono value={set.fuelCents ? 'c' : 'd'} opts={[['d', set.currency + '1.899'], ['c', '189.9¢']]} onPick={v => setS({ fuelCents: v === 'c' } as Partial<S>)} />
            </div>
          </div>

          <div style={card}>
            <span className="card-t">Reminders &amp; tasks</span>
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: 12 }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><span className="label">Due soon (days)</span><input className="field" type="number" value={set.soonDays} onChange={num('soonDays')} style={{ fontFamily: 'var(--mono)' }} /></label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><span className="label">Due soon ({calc.u})</span><input className="field" type="number" value={set.soonDist} onChange={num('soonDist')} style={{ fontFamily: 'var(--mono)' }} /></label>
            </div>
            <span style={{ fontSize: 12, color: 'var(--mut)' }}>A reminder turns amber when it's within either window, red once it's passed.</span>
            <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingTop: 14, borderTop: '1px solid var(--line)' }}>
              <div><div style={{ fontSize: 14 }}>Hide done tasks after</div><div style={{ fontSize: 12, color: 'var(--mut)' }}>Days before finished cards fold away. The 3 newest always stay visible.</div></div>
              <input type="number" min="0" value={set.hideDoneDays} onChange={num('hideDoneDays')} style={{ height: 36, width: 90, borderRadius: 10, border: '1px solid var(--line2)', background: 'var(--card2)', color: 'var(--fg)', padding: '0 12px', fontSize: 14, fontFamily: 'var(--mono)' }} />
            </label>
          </div>

          <div style={card}>
            <span className="card-t">Display</span>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
              <div><div style={{ fontSize: 14 }}>Accent colour</div><div style={{ fontSize: 12, color: 'var(--mut)' }}>Buttons, highlights and selected tabs</div></div>
              <div role="radiogroup" aria-label="Accent colour" style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                {ACC.map(([label, hex]) => <button key={label} type="button" role="radio" aria-checked={curAcc === hex} className="plain" onClick={() => setS({ accent: hex })} title={label} aria-label={label} style={{ width: 26, height: 26, borderRadius: '50%', background: hex || '#ececec', boxShadow: `0 0 0 2px var(--card), 0 0 0 ${curAcc === hex ? 4 : 0}px var(--fg)` }} />)}
                <label title="Custom colour" style={{ position: 'relative', width: 26, height: 26, borderRadius: '50%', cursor: 'pointer', background: 'conic-gradient(#f2685f,#e8b04b,#3fcf8e,#4fc3d9,#5b84ff,#b48cff,#f2685f)', boxShadow: `0 0 0 2px var(--card), 0 0 0 ${custom ? 4 : 0}px var(--fg)` }}>
                  <input type="color" aria-label="Custom colour" value={/^#[0-9a-f]{6}$/i.test(curAcc) ? curAcc : '#5b84ff'} onChange={e => setS({ accent: e.target.value })} style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer', width: '100%', height: '100%' }} />
                </label>
              </div>
            </div>
            {rows.map(t => <div key={t.label} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}><div><div style={{ fontSize: 14 }}>{t.label}</div><div style={{ fontSize: 12, color: 'var(--mut)' }}>{t.hint}</div></div><Toggle on={t.on} label={t.label} onClick={t.flip} /></div>)}
          </div>

          <PartUnitsCard store={store} me={me} calc={calc} />

          <div style={card}><span className="card-t">Calendar feed</span>            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', paddingTop: 14, borderTop: '1px solid var(--line)' }}>
              <div><div style={{ fontSize: 14 }}>Calendar feed</div><div style={{ fontSize: 12, color: 'var(--mut)' }}>Reminders and task target dates in Google, Apple or Outlook Calendar. Km-based reminders use the estimated date.</div></div>
              <button className="btn" onClick={() => download('garage-reminders.ics', buildIcs(calc), 'text/calendar')}>Download .ics</button>
            </div></div>
        </div>
      </div>
    </div>
  );
}

// #42: what reaches you, in the app and by email. Saved to your profile on the server, so the mailer follows it too.
function NotifyCard({ store, me, calc, narrow }: { store: Store; me: User; calc: Calc; narrow: boolean }) {
  const g = calc.g, ready = !!(g.smtp?.enabled && g.smtp.host);
  const [p, setP] = useState<Prefs>(() => prefsOf(me, g.smtp)), [email, setEmail] = useState(me.email || ''), [err, setErr] = useState('');
  const save = async (next: Prefs) => { setP(next); const r = await store.api('POST', '/api/me', { notify: next }); setErr(r.ok ? '' : r.json.error || 'Couldn’t save.'); };
  const saveEmail = async () => { const e = email.trim(); if (e === (me.email || '')) return; const r = await store.api('POST', '/api/me', { email: e }); setErr(r.ok ? '' : r.json.error || 'Couldn’t save the email.'); };
  const cell = { padding: '10px 0', borderTop: '1px solid var(--line)' };
  const off = { opacity: 0.45, pointerEvents: 'none' as const };
  return (
    <div style={{ ...card, gap: 14, gridColumn: '1/-1' }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
        <div><div className="card-t">Notifications</div><div style={{ fontSize: 12, color: 'var(--mut)', lineHeight: 1.45 }}>What reaches you, and where. Only for cars you can see.</div></div>
        <span className="pill" style={{ background: ready ? '#3fcf8e22' : 'var(--card2)', color: ready ? 'var(--up)' : 'var(--mut)' }}>{ready ? 'Email ready' : 'Email off'}</span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: `minmax(0,1fr) ${narrow ? 64 : 90}px ${narrow ? 64 : 90}px`, gap: '0 12px', alignItems: 'center' }}>
        <span /><span className="label" style={{ textAlign: 'center', paddingBottom: 8 }}>In app</span><span className="label" style={{ textAlign: 'center', paddingBottom: 8, ...(ready ? {} : off) }}>Email</span>
        {NROWS.filter(r => r[0] !== 'update' || me.role === 'admin').map(([k, label, hint]) => <Fragment key={k}>
          <div style={{ ...cell, minWidth: 0 }}><div style={{ fontSize: 14 }}>{label}</div><div style={{ fontSize: 12, color: 'var(--mut)' }}>{hint}</div></div>
          <div style={{ ...cell, display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100%' }}><Toggle on={p.app[k]} label={`${label} in app`} onClick={() => save({ ...p, app: { ...p.app, [k]: !p.app[k] } })} /></div>
          <div style={{ ...cell, display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100%', ...(ready ? {} : off) }}><Toggle on={p.email[k]} label={`${label} by email`} onClick={() => save({ ...p, email: { ...p.email, [k]: !p.email[k] } })} /></div>
        </Fragment>)}
      </div>
      {!ready && <span style={{ fontSize: 12, color: 'var(--mut)', textAlign: 'right' }}>Email is off for this garage</span>}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingTop: 14, borderTop: '1px solid var(--line)', flexWrap: 'wrap', ...(ready ? {} : off) }}>
        <div><div style={{ fontSize: 14 }}>Reminder digest</div><div style={{ fontSize: 12, color: 'var(--mut)' }}>Overdue and due-soon reminders across every car, by email</div></div>
        <Seg value={p.digest} opts={[['off', 'Off'], ['daily', 'Daily'], ['weekly', 'Weekly']]} onPick={v => save({ ...p, digest: v })} />
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,260px),1fr))', gap: 12, paddingTop: 14, borderTop: '1px solid var(--line)' }}>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><span className="label">Email to</span><input className="field" type="email" placeholder="you@example.com" value={email} onChange={e => setEmail(e.target.value)} onBlur={saveEmail} /><span style={{ fontSize: 12, color: 'var(--mut)' }}>From your profile. Change it here or ask an admin.</span></label>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, ...(ready ? {} : off) }}><span className="label">Quiet hours</span>
          <div style={{ display: 'flex', gap: 8 }}>{[0, 1].map(i => <input key={i} className="field mono" type="time" aria-label={i ? 'Quiet hours end' : 'Quiet hours start'} value={p.quiet[i]} onChange={e => setP({ ...p, quiet: (i ? [p.quiet[0], e.target.value] : [e.target.value, p.quiet[1]]) as [string, string] })} onBlur={() => save(p)} style={{ flex: 1 }} />)}</div>
          <span style={{ fontSize: 12, color: 'var(--mut)' }}>Emails wait until morning. In-app is unaffected.</span></div>
      </div>
      {err && <span role="alert" style={{ fontSize: 12, color: 'var(--down)' }}>{err}</span>}
    </div>
  );
}

// Which units show in the unit pickers for parts. Saved to your own profile.
function PartUnitsCard({ store, me, calc }: { store: Store; me: User; calc: Calc }) {
  const [on, setOn] = useState(() => unitsOn(me, calc.u)), [err, setErr] = useState('');
  const flip = async (u: string) => { const next = on.includes(u) ? on.filter(x => x !== u) : [...on, u]; setOn(next); const r = await store.api('POST', '/api/me', { partUnits: next }); setErr(r.ok ? '' : r.json.error || 'Couldn’t save.'); };
  const groups = [['count', 'Counted'], [calc.u === 'km' ? 'metric' : 'imperial', calc.u === 'km' ? 'Metric' : 'US'], [calc.u === 'km' ? 'imperial' : 'metric', calc.u === 'km' ? 'US' : 'Metric']] as const;
  return <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 20, padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
    <span className="card-t">Part units</span>
    <span style={{ fontSize: 12, color: 'var(--mut)', marginTop: -8 }}>The units you can pick for a part, e.g. 4.5 L of oil. “Each” is always there. Just for you.</span>
    {groups.map(([sys, label]) => <div key={sys} style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
      <span className="label" style={{ width: 70 }}>{label}</span>
      {UNITS.filter(x => x.sys === sys && x.u).map(x => { const o = on.includes(x.u); return <button key={x.u} type="button" className="plain" aria-pressed={o} onClick={() => flip(x.u)} style={{ display: 'flex', alignItems: 'center', gap: 6, height: 32, padding: '0 12px', borderRadius: 999, border: `1px solid ${o ? 'var(--acc)' : 'var(--line2)'}`, background: o ? 'var(--accs)' : 'transparent', color: o ? 'var(--fg)' : 'var(--mut)', fontSize: 13 }}>{o && <Icon n="check" s={13} w={2.4} />}{x.label}</button>; })}
    </div>)}
    {err && <span role="alert" style={{ fontSize: 12, color: 'var(--down)' }}>{err}</span>}
  </div>;
}

/** Two-factor sign-in: authenticator app and passkeys. gate: shown in the sign-in prompt when an admin requires it, without the card's frame. */
const btnW = { width: 104, justifyContent: 'center', flexShrink: 0 } as const;
const qrUrl = (text: string) => { const q = qrcode(0, 'M'); q.addData(text); q.make(); return q.createDataURL(5, 4); };

export function TwoFactor({ store, me, a, nav, gate }: { store: Store; me: User; a: Garage['auth']; nav: Nav; gate?: boolean }) {
  const [setup, setSetup] = useState<{ secret: string; uri: string } | null>(null), [code, setCode] = useState(''), [tfaMsg, setTfaMsg] = useState<{ t: string; ok: boolean } | null>(null), [copied, setCopied] = useState(false);
  const required = a.tfaRequire === 'all' || (a.tfaRequire === 'admins' && me.role === 'admin');
  const pkAdd = async () => { setTfaMsg(null); try { await addPasskey(); await store.api('GET', '/api/state'); setTfaMsg({ t: 'Passkey added.', ok: true }); } catch (e) { setTfaMsg({ t: pkError(e), ok: false }); } };
  const pkRemove = (k: { id: string; name: string }) => nav.ask({ title: 'Remove this passkey?', body: `“${k.name}” won’t sign you in any more.`, label: 'Remove', fn: async () => { const r = await store.api('DELETE', '/api/passkeys/' + encodeURIComponent(k.id)); setTfaMsg(r.ok ? null : { t: r.json.error || '', ok: false }); } });
  const totpStart = async () => { setTfaMsg(null); const r = await store.api('POST', '/api/totp/start'); if (r.ok) { setSetup(r.json as { secret: string; uri: string }); setCode(''); setCopied(false); } else setTfaMsg({ t: r.json.error || '', ok: false }); };
  const totpVerify = async (e: FormEvent) => { e.preventDefault(); const r = await store.api('POST', '/api/totp/verify', { code }); if (r.ok) { setSetup(null); setTfaMsg({ t: 'Authenticator app is on.', ok: true }); } else { setTfaMsg({ t: r.json.error || '', ok: false }); setCode(''); } };
  const totpOff = () => nav.ask({ title: 'Turn off the authenticator app?', body: 'You won’t be asked for a code when you sign in.', label: 'Turn off', fn: async () => { const r = await store.api('DELETE', '/api/totp'); setTfaMsg(r.ok ? null : { t: r.json.error || '', ok: false }); } });
  const has2 = has2fa(me, a), pks = me.passkeys || [];
  if (a.tfaTotp === false && a.tfaPasskey === false) return null;
  return (
    <div style={{ ...card, gap: 14, borderColor: gate ? 'transparent' : 'var(--line)', ...(gate ? { padding: 0 } : {}) }}>
      {!gate && <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12 }}><span className="card-t">Two-factor sign-in</span>
        {(() => { const [t, c] = has2 ? ['On', '#3fcf8e'] : required ? ['Required', '#e8b04b'] : ['Off', '#8d9099']; return <span style={{ fontSize: 11, padding: '3px 10px', borderRadius: 999, background: c + '22', color: c }}>{t}</span>; })()}</div>}
      {required && !has2 && !gate && <div style={{ fontSize: 13, lineHeight: 1.5, padding: '10px 12px', borderRadius: 12, background: 'rgba(232,176,75,.12)', color: '#e8b04b' }}>An admin requires two-factor for your account. Set up an authenticator app or a passkey below to carry on.</div>}
      {a.tfaTotp !== false && <div style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 12, borderTop: '1px solid var(--line)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <div style={{ minWidth: 0 }}><div style={{ fontSize: 14 }}>Authenticator app</div><div style={{ fontSize: 12, color: 'var(--mut)' }}>{me.hasTotp ? 'On — you’ll be asked for a 6-digit code after signing in.' : 'A 6-digit code from an app on your phone.'}</div></div>
          {me.hasTotp && !setup && <button type="button" className="btn" style={btnW} onClick={totpOff}>Turn off</button>}
          {!me.hasTotp && !setup && <button type="button" className="btn-p" style={btnW} onClick={totpStart}>Set up</button>}
        </div>
        {setup && (
          <form onSubmit={totpVerify} style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 14, borderRadius: 14, background: 'var(--card2)' }}>
            <span style={{ fontSize: 13, lineHeight: 1.5 }}>1. In Google Authenticator, 1Password, Authy or similar, scan this code — or enter the key, or open the link on your phone.</span>
            <img src={qrUrl(setup.uri)} alt="QR code for your authenticator app" width={180} height={180} style={{ borderRadius: 10, imageRendering: 'pixelated' }} />
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <span className="mono" style={{ fontSize: 15, letterSpacing: '.08em', padding: '8px 12px', borderRadius: 10, background: 'var(--card)', userSelect: 'all' }}>{setup.secret.replace(/(.{4})/g, '$1 ').trim()}</span>
              <button type="button" className="btn" onClick={() => navigator.clipboard?.writeText(setup.secret).then(() => setCopied(true), () => {})}>{copied ? 'Copied' : 'Copy key'}</button>
              <a href={setup.uri} style={{ fontSize: 13 }}>Open in authenticator</a>
            </div>
            <span style={{ fontSize: 13 }}>2. Enter the 6-digit code it shows.</span>
            <div style={{ display: 'flex', gap: 8 }}>
              <input className="field" inputMode="numeric" autoComplete="one-time-code" placeholder="123456" aria-label="6-digit code" value={code} onChange={e => { const v = e.target.value.replace(/\D/g, '').slice(0, 6); setCode(v); if (v.length === 6) { const f = e.target.form; setTimeout(() => f?.requestSubmit()); } }} style={{ width: 150, background: 'var(--card2)', fontFamily: 'var(--mono)', letterSpacing: '.2em' }} />
              <button type="submit" className="btn-p" style={{ height: 40 }}>Verify &amp; turn on</button>
              <button type="button" className="btn" style={{ height: 40, boxSizing: 'border-box' }} onClick={() => setSetup(null)}>Cancel</button>
            </div>
          </form>
        )}
      </div>}
      {a.tfaPasskey !== false && <div style={{ display: 'flex', flexDirection: 'column', paddingTop: 12, borderTop: '1px solid var(--line)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingBottom: pks.length ? 8 : 0 }}>
          <div style={{ minWidth: 0 }}><div style={{ fontSize: 14 }}>Passkeys</div><div style={{ fontSize: 12, color: 'var(--mut)' }}>Face ID, Touch ID, Windows Hello or a security key. Signs you in without a password.</div></div>
          <button type="button" className="btn-p" style={btnW} onClick={pkAdd}>{pks.length ? 'Add' : 'Set up'}</button>
        </div>
        {pks.map(k => <div key={k.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', borderTop: '1px solid var(--line)', fontSize: 13 }}><span className="mut"><Icon n="lock" s={15} /></span><span style={{ flex: 1, minWidth: 0 }}>{k.name} <span className="mut" style={{ fontSize: 12 }}>· added {fdate(k.at.slice(0, 10))}</span></span><button type="button" className="plain ghost-del" style={{ fontSize: 12, color: 'var(--mut)' }} onClick={() => pkRemove(k)}>Remove</button></div>)}
      </div>}
      {has2 && !required && !gate && <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingTop: 12, borderTop: '1px solid var(--line)', cursor: 'pointer' }}>
        <span style={{ minWidth: 0 }}><span style={{ display: 'block', fontSize: 14 }}>Always use two steps</span><span style={{ display: 'block', fontSize: 12, color: 'var(--mut)' }}>{me.mfa ? 'On: after your PIN you’re asked for your authenticator code or passkey.' : me.hasTotp ? 'Off: a passkey or your authenticator code also signs you in on its own.' : 'Off: your PIN or your passkey each signs you in on its own.'}</span></span>
        <input type="checkbox" role="switch" checked={!!me.mfa} onChange={e => store.api('POST', '/api/me', { mfa: e.target.checked })} style={{ width: 18, height: 18, accentColor: 'var(--acc)', margin: 0 }} />
      </label>}
      {msg(tfaMsg)}
    </div>
  );
}

/** When an admin requires two-factor and this account has none: a prompt over the app until it's set up. */
export function TwoFactorGate({ store, me, a, nav }: { store: Store; me: User; a: Garage['auth']; nav: Nav }) {
  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 70, background: 'rgba(0,0,0,.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div role="dialog" aria-modal="true" aria-labelledby="tfa-gate" style={{ width: 'min(560px,100%)', maxHeight: '90vh', overflow: 'auto', background: 'var(--card)', border: '1px solid var(--line2)', borderRadius: 22, padding: 22, display: 'flex', flexDirection: 'column', gap: 14, boxShadow: '0 24px 60px rgba(0,0,0,.5)' }}>
        <span style={{ width: 40, height: 40, borderRadius: 12, background: 'var(--accs)', color: 'var(--acc)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Icon n="lock" s={20} /></span>
        <span id="tfa-gate" style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 24 }}>Set up two-factor sign-in</span>
        <span style={{ fontSize: 14, color: 'var(--mut)', lineHeight: 1.5 }}>An admin requires it for your account. Add an authenticator app or a passkey to carry on. It takes about a minute, and you can change it later in Settings.</span>
        <TwoFactor store={store} me={me} a={a} nav={nav} gate />
        <button type="button" className="link" onClick={store.logout} style={{ alignSelf: 'flex-start', fontSize: 13 }}>Not you? Switch person</button>
      </div>
    </div>
  );
}
