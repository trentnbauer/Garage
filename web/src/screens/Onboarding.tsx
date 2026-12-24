// First-run setup, shown while the garage has no people: how to start, then five steps. The account is made at the end of step 3,
// so steps 4 and 5 (AfterSetup) run signed in.
import { type CSSProperties, type ReactNode, useEffect, useState } from 'react';
import type { Nav, Ui } from '../App.tsx';
import { addVehicle, newVehForm, type VehForm } from '../lib/actions.ts';
import { fmtSize } from '../lib/files.ts';
import { locale, tl } from '../lib/i18n.ts';
import { type Calc, UCOLORS, UNITS, type User } from '../lib/model.ts';
import { type Basics, type Region, regionOf, REGIONS, reloadWhen, roleHint, roleName } from '../lib/setup.ts';
import type { Store } from '../lib/store.ts';
import { VinField } from '../ui/Dialogs.tsx';
import { Icon } from '../ui/icons.tsx';
import { Migrate } from '../ui/Migrate.tsx';
import { Colours, Err, Go, type Invite, InviteLink, lab, PinFields, pinsOk, SetupPage, two, Who } from '../ui/Setup.tsx';
import { Chips, Choice } from '../ui/Stepped.tsx';
import { Seg } from './Settings.tsx';

// Part units for the chosen system, plus the count units (each, pair, set, kit).
export const partUnits = (sys: string) => UNITS.filter(x => x.u && (x.sys === 'count' || sys === 'both' || x.sys === sys)).map(x => x.u);

export type Bring = 'lube' | 'file' | 'book';
/** Where the records are now. Used in setup, and by Import on an empty Home. */
export function ImportChoice({ value, onPick }: { value: Bring; onPick: (b: Bring) => void }) {
  return <div role="radiogroup" aria-label={tl('What are you bringing across?')} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
    {([['lube', 'LubeLogger', tl('Cars, service records, fuel, reminders and files. Connect to it, or read its data folder.')],
      ['file', tl('A file from another app'), tl('A CSV from Fuelly, Drivvo, aCar, Fuelio or a spreadsheet. One car at a time.')],
      ['book', tl('A paper service book'), tl('Take photos of the pages and check what Garage reads. Needs AI help turned on.')]] as const).map(([k, t, d]) =>
      <Choice key={k} radio on={value === k} onClick={() => onPick(k)} title={t} sub={d} color="var(--acc)" tintBg="var(--accs)" />)}
  </div>;
}

type Info = { dataDir: string; backups: { name: string; size: number; createdAt: string }[] | null; canRestore: boolean };
type Screen = 'start' | 'import' | 'restore' | 'garage' | 'access' | 'you';

export function Onboarding({ store, onDone, narrow }: { store: Store; onDone: (bring?: Bring) => void; narrow: boolean }) {
  const [at, setAt] = useState<Screen>('start'), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const [info, setInfo] = useState<Info | null>(null), [bring, setBring] = useState<Bring>('lube'), [bringing, setBringing] = useState(false);
  const [region, setRegion] = useState<Region>(() => regionOf(navigator.language || '')), [b, setB] = useState<Basics>(() => REGIONS[region]);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: '', pin: '', pin2: '', color: UCOLORS[0], email: '' });
  useEffect(() => { void fetch('/api/setup').then(r => (r.ok ? r.json() : null)).then(setInfo).catch(() => {}); }, []);
  const up = (p: Partial<typeof f>) => { setF({ ...f, ...p }); setErr(''); };
  const go = (s: Screen) => { setErr(''); setAt(s); };

  if (at === 'start') return (
    <SetupPage note={tl('About 2 minutes')} title={tl('Welcome to your garage')} sub={tl('Every car you keep, and everything you’ve done to it. How do you want to start?')} narrow={narrow} foot={tl('Your data stays on this server unless you turn on AI help or email.')}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <Go main icon="car" title={tl('Start a new garage')} sub={tl('Five short steps, then you’re on Home.')} onClick={() => { setBringing(false); go('garage'); }} />
        {info?.canRestore && <Go icon="history" title={tl('Restore a Garage backup')} sub={tl('Moving servers? Bring your accounts, cars and files back.')} onClick={() => go('restore')} />}
        <Go icon="download" title={tl('Import')} sub={tl('Bring cars and records from LubeLogger, another app or a paper service book.')} onClick={() => go('import')} />
      </div>
      {info && <section className="card" aria-label={tl('This server')} style={{ gap: 12 }}>
        <span className="card-t">{tl('This server')}</span>
        {([[true, tl('Data folder is ready'), tl('Garage saves to {dir}.', { dir: info.dataDir })],
          info.backups ? [true, tl('Backups are on'), tl('Every night to start with. Change the schedule in Admin settings.')] : [false, tl('Backups are off'), tl('Set BACKUP_DIR on the server to keep nightly copies.')],
          window.isSecureContext ? [true, tl('Passkeys and installing the app will work'), tl('This address is secure enough for them.')] : [false, tl('No HTTPS yet'), tl('Fine on your home network. Passkeys and installing the app need it.')]] as [boolean, string, string][]).map(([ok, t, d]) => (
          <div key={t} style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
            <Icon n={ok ? 'check' : 'alert'} s={16} style={{ flex: 'none', marginTop: 2, color: ok ? 'var(--up)' : 'var(--warn)' }} />
            <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}><span style={{ fontSize: 14 }}>{t}</span><span style={{ fontSize: 12, color: 'var(--mut)', lineHeight: 1.45 }}>{d}</span></span>
          </div>))}
      </section>}
    </SetupPage>
  );

  if (at === 'import') return (
    <SetupPage title={tl('What are you bringing across?')} sub={tl('Choose where your records are now.')} narrow={narrow} onBack={() => go('start')} next={tl('Continue')} onNext={() => { setBringing(true); go('garage'); }}>
      <ImportChoice value={bring} onPick={setBring} />
      <span role="status" style={{ fontSize: 13, color: 'var(--mut)', lineHeight: 1.5 }}>{bring === 'lube' ? tl('Next, a few steps to set up the garage. Then we’ll connect to LubeLogger in place of adding your first car.') : bring === 'file' ? tl('Next, a few steps to set up the garage. You’ll choose the file once your first car is added.') : tl('Next, a few steps to set up the garage. You’ll add the photos once your first car is added.')}</span>
    </SetupPage>
  );

  if (at === 'restore') return <Restore files={info?.backups || []} narrow={narrow} onBack={() => go('start')} />;

  if (at === 'garage') {
    const per = b.units === 'mi' ? tl('gallon') : tl('litre'), whole = b.currency + (b.units === 'mi' ? '3.499' : '1.899'), cents = b.units === 'mi' ? '349.9¢' : '189.9¢';
    const set = (p: Partial<Basics>) => setB({ ...b, ...p });
    const row = (t: string, h: string, ctl: ReactNode) => <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', padding: '12px 0', borderTop: '1px solid var(--line)' }}><div style={{ flex: '1 1 160px', minWidth: 0 }}><div style={{ fontSize: 14 }}>{t}</div><div style={{ fontSize: 12, color: 'var(--mut)' }}>{h}</div></div>{ctl}</div>;
    const left = b.driverSide === 'left', side = (l: boolean): CSSProperties => ({ width: 76, fontSize: 13, textAlign: l ? 'right' : 'left', color: l === left ? 'var(--fg)' : 'var(--mut)' });
    return (
      <SetupPage step={0} wide title={tl('Where are your cars?')} sub={tl('Pick a place and we’ll fill in the rest. Change anything that’s different for you.')} narrow={narrow} onBack={() => go(bringing ? 'import' : 'start')} next={tl('Continue')} onNext={() => go('access')}>
        <Chips label={tl('Where are your cars?')} value={region} opts={[['au', tl('Australia')], ['nz', tl('New Zealand')], ['uk', tl('UK')], ['us', tl('US')], ['eu', tl('Europe')]]} onPick={r => { setRegion(r); setB(REGIONS[r]); }} />
        <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', alignItems: 'flex-start' }}>
          <div style={{ flex: '1 1 420px', minWidth: 0 }}>
            {row(tl('Driver’s side'), tl('New cars start with this. Change it on any car.'), <Seg value={b.driverSide} opts={[['left', tl('Left')], ['right', tl('Right')]]} onPick={v => set({ driverSide: v })} />)}
            {row(tl('Distance'), tl('Odometer, service intervals and economy'), <Seg mono value={b.units} opts={[['km', 'km'], ['mi', 'mi']]} onPick={v => set({ units: v })} />)}
            {row(tl('Currency'), tl('Costs and totals'), <Seg mono value={b.currency} opts={[['$', '$'], ['€', '€'], ['£', '£']]} onPick={v => set({ currency: v })} />)}
            {row(tl('Fuel price'), tl('Shown per {per}', { per }), <Seg mono value={b.fuelCents ? 'c' : 'd'} opts={[['d', whole], ['c', cents]]} onPick={v => set({ fuelCents: v === 'c' })} />)}
            {row(tl('Part units'), tl('Each person can choose their own'), <Seg value={b.parts} opts={[['metric', tl('Metric')], ['imperial', tl('Imperial')], ['both', tl('Both')]]} onPick={v => set({ parts: v })} />)}
          </div>
          <section className="card" aria-label={tl('How it will look')} style={{ flex: '1 1 280px', gap: 18 }}>
            <span className="card-t">{tl('How it will look')}</span>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 14 }}>
              <span style={side(true)}>{left ? tl('Driver') : tl('Passenger')}</span>
              <svg role="img" aria-label={left ? tl('Car from above, driver on the left') : tl('Car from above, driver on the right')} width="96" height="172" viewBox="0 0 96 172" fill="none" style={{ flex: 'none', stroke: 'var(--mut)', strokeWidth: 2 }}>
                <rect x="8" y="4" width="80" height="164" rx="26" style={{ fill: 'var(--card2)' }} />
                <path d="M18 56c18-9 42-9 60 0l-6 18H24zM24 134h48l5 14c-17 6-41 6-58 0z" style={{ fill: 'var(--card)' }} />
                <rect x="24" y="84" width="21" height="28" rx="7" style={{ stroke: 'none', fill: left ? 'var(--acc)' : 'var(--line2)' }} />
                <rect x="51" y="84" width="21" height="28" rx="7" style={{ stroke: 'none', fill: left ? 'var(--line2)' : 'var(--acc)' }} />
                <path d="M3 62h6M87 62h6" strokeWidth="4" strokeLinecap="round" />
              </svg>
              <span style={side(false)}>{left ? tl('Passenger') : tl('Driver')}</span>
            </div>
            <div>{[[tl('Odometer'), b.units === 'mi' ? '52,325 mi' : '84,210 km'], [tl('Last fill-up'), `${b.fuelCents ? cents : whole} / ${b.units === 'mi' ? 'gal' : 'L'}`], [tl('Oil and filter'), b.currency + '120.00']].map(([k, v]) =>
              <div key={k} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '10px 0', borderTop: '1px solid var(--line)', fontSize: 13 }}><span className="mut">{k}</span><span className="mono">{v}</span></div>)}</div>
          </section>
        </div>
      </SetupPage>
    );
  }

  if (at === 'access') return (
    <SetupPage step={1} title={tl('Who can get in?')} sub={tl('This decides what people see when they open Garage. You can change it any time.')} narrow={narrow} onBack={() => go('garage')} next={tl('Continue')} onNext={() => go('you')}>
      <div role="radiogroup" aria-label={tl('Who can get in?')} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <Choice radio on={!open} onClick={() => setOpen(false)} title={<>{tl('Everyone signs in')} <span className="pill" style={{ marginLeft: 6, fontWeight: 500, background: 'color-mix(in srgb, var(--up) 16%, transparent)', color: 'var(--up)' }}>{tl('Recommended')}</span></>} sub={tl('Each person has their own PIN. Only an admin can add people.')} color="var(--acc)" tintBg="var(--accs)" />
        <Choice radio on={open} onClick={() => setOpen(true)} title={tl('Open on my home network')} sub={tl('Anyone who can reach this address picks a name and goes straight in, or adds their own. Admins still need a PIN.')} color="var(--acc)" tintBg="var(--accs)" />
      </div>
      {open ? <div role="alert" style={{ display: 'flex', gap: 10, padding: '12px 14px', borderRadius: 14, fontSize: 13, lineHeight: 1.5, background: 'color-mix(in srgb, var(--warn) 14%, transparent)', color: 'var(--warn)' }}><Icon n="alert" s={16} style={{ flex: 'none', marginTop: 2 }} />{tl('Don’t open this server to the internet with this setting. Anyone who finds it could see and change your cars.')}</div>
        : <span style={{ fontSize: 13, color: 'var(--mut)', lineHeight: 1.5 }}>{tl('You can add passkeys, authenticator codes or single sign-on later in Admin settings.')}</span>}
    </SetupPage>
  );

  const finish = async () => {
    if (busy) return;
    const email = f.email.trim();
    if (!f.name.trim()) return setErr(tl('Enter your name.'));
    if (!pinsOk(f)) return setErr(f.pin.length < 4 ? tl('Use 4–8 digits for the PIN.') : tl('The PINs don’t match.'));
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setErr(tl('That email doesn’t look right.'));
    setBusy(true); onDone(bringing ? bring : undefined);
    const { parts, ...settings } = b;
    const r = await store.setup({ name: f.name.trim(), pin: f.pin, color: f.color, email, signins: !open, settings: { ...settings, accent: '' }, partUnits: partUnits(parts) });
    setBusy(false); if (r) setErr(r);
  };
  return (
    <SetupPage step={2} title={tl('Make your account')} sub={tl('You’re the admin: you manage people and settings. Your PIN is the only way in for now, so pick one you’ll remember.')} narrow={narrow} onBack={() => go('access')} next={busy ? tl('Setting up…') : tl('Create account')} onNext={finish}>
      <Who name={f.name} color={f.color} sub={tl('Admin')} />
      <label style={lab}><span className="label">{tl('Name')}</span><input className="field" required maxLength={60} autoComplete="name" value={f.name} onChange={e => up({ name: e.target.value })} /></label>
      <PinFields v={f} set={up} />
      <Colours value={f.color} onPick={c => up({ color: c })} />
      <label style={lab}><span className="label">{tl('Email (optional)')}</span><input className="field" type="email" autoComplete="email" value={f.email} onChange={e => up({ email: e.target.value })} /><span style={{ fontSize: 12, color: 'var(--mut)', lineHeight: 1.45 }}>{tl('For reminder emails, and to match you if you turn on single sign-on.')}</span></label>
      <Err t={err} />
    </SetupPage>
  );
}

function Restore({ files, narrow, onBack }: { files: NonNullable<Info['backups']>; narrow: boolean; onBack: () => void }) {
  const [pick, setPick] = useState(files[0]?.name || ''), [file, setFile] = useState<File | null>(null), [msg, setMsg] = useState(''), [err, setErr] = useState('');
  const run = async () => {
    setErr(''); setMsg(tl('Checking the backup…'));
    const r = await fetch('/api/setup/restore', { method: 'POST', headers: { 'content-type': file ? 'application/gzip' : 'application/json' }, body: file || JSON.stringify({ name: pick }) }).catch(() => null);
    if (!r?.ok) { setMsg(''); setErr((await r?.json().catch(() => null))?.error || tl('Couldn’t restore the backup.')); return; }
    setMsg(tl('Garage is restarting with your backup…'));
    if (!await reloadWhen(s => !!s.garage.users?.length)) setMsg(tl('Restore accepted. Reload Garage once it is back online.'));
  };
  return (
    <SetupPage title={tl('Restore a backup')} sub={tl('Everything comes back: accounts, settings, cars, history and files.')} narrow={narrow} onBack={msg ? undefined : onBack} next={tl('Restore backup')} onNext={run} nextOff={!!msg || (!file && !pick)}>
      {files.length > 0 && <div role="radiogroup" aria-label={tl('Backups on this server')} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <span className="label">{tl('Backups on this server')}</span>
        {files.map(x => <Choice key={x.name} radio on={!file && pick === x.name} onClick={() => { setPick(x.name); setFile(null); }} title={new Date(x.createdAt).toLocaleString(locale(), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })} right={<span className="mono mut" style={{ fontSize: 12 }}>{fmtSize(x.size)}</span>} color="var(--acc)" tintBg="var(--accs)" />)}
      </div>}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <label className="btn" style={{ position: 'relative' }}><Icon n="upload" s={15} />{files.length ? tl('Choose a file instead') : tl('Choose a file')}<input type="file" accept=".gz,application/gzip" disabled={!!msg} onChange={e => { setFile(e.target.files?.[0] || null); setErr(''); }} style={{ position: 'absolute', inset: 0, width: '100%', opacity: 0, cursor: 'pointer' }} /></label>
        <span style={{ fontSize: 13, color: file ? 'var(--fg)' : 'var(--mut)' }}>{file ? `${file.name} · ${fmtSize(file.size)}` : tl('A backup you downloaded from Garage')}</span>
      </div>
      <span role="status" style={{ fontSize: 13, color: 'var(--mut)', lineHeight: 1.5 }}>{msg || tl('Garage restarts, then everyone signs in with the PIN they had before.')}</span>
      <Err t={err} />
    </SetupPage>
  );
}

/** Steps 4 and 5, signed in: the first car (or an import), then other people. */
export function AfterSetup({ store, me, calc, nav, narrow }: { store: Store; me: User; calc: Calc; nav: Nav; narrow: boolean }) {
  const at = nav.ui.welcome, bring = nav.ui.bring, g = calc.g, u = calc.u;
  const [f, setF] = useState<VehForm>(() => ({ ...newVehForm(), usage: 'daily', driverSide: g.settings.driverSide || 'right' })), [src, setSrc] = useState<Bring>('lube');
  const [who, setWho] = useState({ name: '', role: 'member' as User['role'] }), [made, setMade] = useState<(Invite & { role: User['role'] })[]>([]), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const up = (p: Partial<VehForm>) => setF({ ...f, ...p });
  const to = (p: Partial<Ui>) => { setErr(''); nav.go(p); };
  const live = g.vehicles.filter(v => !v.sold);

  if (at === 'import') return (
    <SetupPage step={3} title={tl('What are you bringing across?')} sub={tl('Choose where your records are now.')} narrow={narrow} onBack={() => to({ welcome: 'car', bring: undefined })} next={tl('Continue')} onNext={() => to({ welcome: 'car', bring: src })}>
      <ImportChoice value={src} onPick={setSrc} />
      {src !== 'lube' && <span role="status" style={{ fontSize: 13, color: 'var(--mut)' }}>{tl('Add the car first. The import opens when you finish setup.')}</span>}
    </SetupPage>
  );

  if (at === 'people') {
    const finish = () => {
      const v = live[live.length - 1], then = v && bring !== 'lube' ? bring : undefined;
      to({ welcome: undefined, bring: undefined, ...(then ? { view: 'car', activeId: v.id, sec: 'history', importOpen: then } : { view: 'home' }) });
    };
    const make = async () => {
      const name = who.name.trim(); if (!name || busy) return;
      setBusy(true); const r = await store.api('POST', '/api/admin/users', { name, role: who.role }); setBusy(false);
      if (!r.ok) return setErr(r.json.error || tl('Couldn’t add that person'));
      setErr(''); setWho({ name: '', role: 'member' });
      setMade([{ id: String(r.json.id), name, code: String(r.json.code || ''), role: who.role }, ...made]);
    };
    return (
      <SetupPage step={4} title={tl('Who else uses this garage?')} sub={tl('They get a link, choose a PIN and they’re in. You can do this later too.')} narrow={narrow} onBack={live.length ? undefined : () => to({ welcome: 'car' })} onSkip={made.length ? undefined : finish} next={tl('Finish')} onNext={() => (who.name.trim() ? void make() : finish())}>
        <label style={lab}><span className="label">{tl('Name')}</span><input className="field" maxLength={60} autoComplete="off" placeholder={tl('e.g. Alex')} value={who.name} onChange={e => setWho({ ...who, name: e.target.value })} /></label>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span className="label">{tl('What they can do')}</span>
          <Chips label={tl('What they can do')} value={who.role} opts={(['member', 'viewer', 'admin'] as const).map(r => [r, roleName(r)])} onPick={role => setWho({ ...who, role })} />
          <span style={{ fontSize: 13, color: 'var(--mut)' }}>{roleHint(who.role)}</span>
        </div>
        <button type="button" className="btn" disabled={!who.name.trim() || busy} onClick={make} style={{ alignSelf: 'flex-start', opacity: who.name.trim() ? 1 : 0.45 }}><Icon n="link" s={15} />{tl('Make an invite link')}</button>
        <Err t={err} />
        {made.map(x => (x.code ? <InviteLink key={x.id} x={x} sub={tl('{role}, waiting to join', { role: roleName(x.role) })} /> : <span key={x.id} role="status" style={{ fontSize: 13 }}>{tl('{name} was added. They sign in with single sign-on.', { name: x.name })}</span>))}
      </SetupPage>
    );
  }

  const valid = !!(f.year && f.make.trim() && f.model.trim());
  const fld = (label: string, k: 'make' | 'model' | 'year' | 'odometer' | 'nickname' | 'plate', ph: string, num?: boolean) =>
    <label style={lab}><span className="label">{label}</span><input className="field" required={['make', 'model', 'year'].includes(k)} type={num ? 'number' : 'text'} inputMode={num ? 'numeric' : undefined} min={num ? 0 : undefined} placeholder={ph} value={f[k]} onChange={e => up({ [k]: e.target.value })} style={num || k === 'plate' ? { fontFamily: 'var(--mono)' } : undefined} /></label>;
  const add = () => {
    // The garage's own side stays blank on the car, so it keeps following the default.
    const car = { ...f, driverSide: f.driverSide === (g.settings.driverSide || 'right') ? '' as const : f.driverSide };
    const r = addVehicle(g, car, me.id, calc.TODAY);
    store.update(() => r.g); to({ welcome: 'people' });
  };
  return <>
    <SetupPage step={3} title={tl('Park your first car')} sub={tl('Just the basics. Rego dates and past services can wait until you’re in.')} narrow={narrow} onSkip={() => to({ welcome: 'people', bring: undefined })} next={tl('Add car')} onNext={add} nextOff={!valid}>
      <VinField f={f} up={up} store={store} />
      <div style={two}>{fld(tl('Make'), 'make', tl('Mazda'))}{fld(tl('Model'), 'model', tl('MX-5'))}{fld(tl('Year'), 'year', '1991', true)}{fld(tl('Odometer ({u})', { u }), 'odometer', '', true)}{fld(tl('Nickname (optional)'), 'nickname', '')}{fld(tl('Plate (optional)'), 'plate', tl('ABC-123'))}</div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}><div style={{ flex: '1 1 200px' }}><div style={{ fontSize: 14 }}>{tl('Driver’s side')}</div><div style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('From your garage default. Switch it for an import.')}</div></div>
        <Seg value={f.driverSide || 'right'} opts={[['left', tl('Left')], ['right', tl('Right')]]} onPick={v => up({ driverSide: v })} /></div>
      {bring === 'file' || bring === 'book' ? <span role="status" style={{ fontSize: 13, color: 'var(--mut)' }}>{tl('Add the car first. The import opens when you finish setup.')}</span>
        : <button type="button" className="btn" onClick={() => to({ welcome: 'import' })} style={{ alignSelf: 'flex-start' }}><Icon n="download" s={15} />{tl('Import instead')}</button>}
    </SetupPage>
    {bring === 'lube' && <Migrate calc={calc} store={store} me={me} onClose={() => to({ bring: undefined, ...(live.length ? { welcome: 'people' } : {}) })} />}
  </>;
}
