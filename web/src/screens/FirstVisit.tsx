// Someone's first visit: the page an invite link opens (Join), then what Garage asks each new person once (Questions).
import { useEffect, useState } from 'react';
import type { Calc, User } from '../lib/model.ts';
import { roleHint, roleName } from '../lib/setup.ts';
import type { Store } from '../lib/store.ts';
import { tl } from '../lib/i18n.ts';
import { Colours, Err, PinFields, pinsOk, SetupPage, Who } from '../ui/Setup.tsx';
import { Chips, Choice } from '../ui/Stepped.tsx';
import { partUnits } from './Onboarding.tsx';

type SignIn = Awaited<ReturnType<Store['login']>>;
/** u: who the link is for, or undefined when it's nobody here any more. signedIn gets a second step still to do, if there is one. */
export function Join({ store, u, code, narrow, onSignIn, signedIn }: { store: Store; u?: User; code: string; narrow: boolean; onSignIn: () => void; signedIn: (r: SignIn, name: string) => void }) {
  const [by, setBy] = useState<{ by: string; returning: boolean } | null>(null), [dead, setDead] = useState(!u || !!u.hasPin), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const [f, setF] = useState({ pin: '', pin2: '' }), [color, setColor] = useState(u?.color || '');
  useEffect(() => {
    if (dead || !u) return;
    void fetch('/api/invite', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ userId: u.id, setupCode: code }) }).then(async r => {
      if (r.ok) setBy(await r.json()); else if ([401, 404, 410].includes(r.status)) setDead(true); else setErr((await r.json()).error || tl('That didn’t work.'));
    }).catch(() => setErr(tl('Can’t reach the Garage server.')));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once, for the link that opened the page

  if (dead || !u) return <SetupPage title={tl('This invite no longer works')} sub={tl('Invite links work once, for 7 days. If you’ve already chosen a PIN, sign in with it. If not, ask an admin for a new link.')} narrow={narrow} next={tl('Go to sign in')} onNext={onSignIn} />;
  const join = async () => {
    if (!pinsOk(f)) return setErr(f.pin.length < 4 ? tl('Use 4–8 digits for the PIN.') : tl('The PINs don’t match.'));
    setBusy(true); const r = await store.login(u.id, { newPin: f.pin, setupCode: code }); setBusy(false);
    if (r.error) return setErr(r.error);
    if (r.ticket) return signedIn(r, u.name);
    if (color !== u.color) void store.api('POST', '/api/me', { color });
  };
  return (
    <SetupPage title={!by ? tl('Welcome to Garage') : by.returning ? tl('Choose a new PIN') : by.by ? tl('{name} added you to the garage', { name: by.by }) : tl('You’ve been added to the garage')} sub={by?.returning ? tl('An admin reset your sign-in. You’ll use this PIN from now on.') : tl('Choose a PIN and you’re in. You’ll use it each time you sign in.')} narrow={narrow}
      next={busy ? tl('Joining…') : by?.returning ? tl('Save and sign in') : tl('Join the garage')} nextOff={!by || busy} onNext={join}>
      <Who name={u.name} color={color} sub={`${roleName(u.role)} · ${roleHint(u.role)}`} />
      <PinFields v={f} set={p => { setF({ ...f, ...p }); setErr(''); }} />
      <Colours value={color} onPick={setColor} />
      <Err t={err} />
    </SetupPage>
  );
}

/** Asked once per person who can change things. Both live in Settings afterwards. */
export function Questions({ store, me, calc, narrow }: { store: Store; me: User; calc: Calc; narrow: boolean }) {
  const live = calc.g.vehicles.filter(v => !v.sold), many = live.length > 1;
  const [car, setCar] = useState(() => (live.find(v => v.usage === 'daily') || live[0])?.id || '');
  const [units, setUnits] = useState<'metric' | 'imperial' | 'both'>(() => me.partUnits ? (me.partUnits.includes('qt') ? (me.partUnits.includes('L') ? 'both' : 'imperial') : 'metric') : calc.u === 'mi' ? 'imperial' : 'metric');
  const [err, setErr] = useState('');
  const save = async () => { const r = await store.api('POST', '/api/me', { seenTour: true, partUnits: partUnits(units), ...(many ? { mainCar: car } : {}) }); if (!r.ok) setErr(r.json.error || tl('Couldn’t save.')); };
  return (
    <SetupPage title={many ? tl('Two quick questions') : tl('One quick question')} sub={tl('Change this later in Settings.')} narrow={narrow} next={tl('Go to Home')} onNext={save}>
      {many && <div role="radiogroup" aria-label={tl('Which car do you drive most?')} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <span className="card-t">{tl('Which car do you drive most?')}</span>
        {live.map(v => <Choice key={v.id} radio on={car === v.id} onClick={() => setCar(v.id)} title={v.nickname || v.model} sub={`${v.year} ${v.make} ${v.model}`} color="var(--acc)" tintBg="var(--accs)" />)}
        <Choice radio on={!car} onClick={() => setCar('')} title={tl('No main car')} sub={tl('Start on whichever was filled up last')} color="var(--acc)" tintBg="var(--accs)" />
      </div>}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <span className="card-t">{tl('Sizes on parts')}</span>
        <Chips label={tl('Sizes on parts')} value={units} opts={[['metric', tl('Metric')], ['imperial', tl('Imperial')], ['both', tl('Both')]]} onPick={setUnits} />
      </div>
      <Err t={err} />
    </SetupPage>
  );
}
