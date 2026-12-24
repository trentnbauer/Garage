// Home's getting-started list: "Finish setting up" for admins, "Start here" for members, a note for view-only people.
// Shown to new people until they hide it or everything's done. lib/setup.ts decides what's done.
import { useState } from 'react';
import type { Nav } from '../App.tsx';
import type { Calc, User } from '../lib/model.ts';
import { type Todo, todos } from '../lib/setup.ts';
import { type Store, usePersisted } from '../lib/store.ts';
import { locale, tl } from '../lib/i18n.ts';
import { installed, installHint, promptInstall } from '../screens/Tour.tsx';
import { fuelCar, fuelRecord } from './Dialogs.tsx';
import { Icon } from './icons.tsx';
import { type Invite, InviteLink } from './Setup.tsx';

export function GettingStarted({ store, me, calc, nav }: { store: Store; me: User; calc: Calc; nav: Nav }) {
  const g = calc.g, admin = me.role === 'admin', s = g.settings;
  const [seen, setSeen] = usePersisted<{ due?: boolean; install?: boolean }>('garage-start-' + me.id, {});
  const [link, setLink] = useState<Invite | null>(null), [note, setNote] = useState('');
  if (!me.start) return null;
  const hide = () => void store.api('POST', '/api/me', { start: false });
  const hideBtn = <button type="button" className="link" onClick={hide} style={{ flex: 'none' }}>{tl('Hide this')}</button>;
  if (me.role === 'viewer') {
    const boss = g.users.find(u => u.role === 'admin' && !u.removed)?.name || tl('an admin');
    return <div className="box" style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}><Icon n="lock" s={16} style={{ flex: 'none', color: 'var(--mut)' }} /><span style={{ flex: 1, fontSize: 13, lineHeight: 1.5 }}>{tl('You have view-only access. You can see everything here. Ask {name} if you need to make changes.', { name: boss })}</span>{hideBtn}</div>;
  }
  const list = todos(g, me, { ...seen, install: seen.install || installed() }), done = list.filter(x => x.done).length;
  if (done === list.length) return null;

  const due = calc.dueFor(g.vehicles.filter(v => !v.sold), false)[0], fv = fuelCar(calc, me);
  const newLink = async (u: User) => { const r = await store.api('PATCH', '/api/admin/users/' + u.id, { setupCode: true }); if (r.ok) { setNote(''); setLink({ id: u.id, name: u.name, code: String(r.json.code) }); } else setNote(r.json.error || tl('That didn’t work.')); };
  const install = async () => { const r = await promptInstall(); if (r === 'accepted') setSeen({ ...seen, install: true }); else if (!r) setNote(installHint()); };
  const row = (t: Todo): [string, string, string, () => void] => {
    switch (t.k) {
      case 'garage': return [tl('Set up the garage'), [s.units === 'mi' ? tl('Miles') : tl('Kilometres'), s.currency, s.driverSide === 'left' ? tl('driver on the left') : tl('driver on the right')].join(', '), '', () => {}];
      case 'people': return t.who
        ? [tl('Invite {name}', { name: t.who.name }), t.who.inviteUntil! > new Date().toISOString() ? tl('Hasn’t joined yet. The link works until {date}; a new one replaces it.', { date: new Date(t.who.inviteUntil!).toLocaleDateString(locale(), { day: 'numeric', month: 'short' }) }) : tl('Hasn’t joined yet, and the link has run out.'), tl('New link'), () => void newLink(t.who!)]
        : [tl('Invite people'), tl('Send a link, they choose a PIN'), tl('Invite'), () => nav.go({ view: 'admin', adminTab: 'people' })];
      case 'service': return [t.car ? tl('Say when {car} was last serviced', { car: t.car.nickname || t.car.model }) : tl('Say when your cars were last serviced'), tl('Oil, air filter and brake fluid, so reminders start right'), tl('Add dates'), () => nav.open({ kind: 'services', vid: t.car!.id })];
      case 'protect': return [tl('Protect your account'), tl('Add an authenticator app or passkey as a second step'), tl('Set up'), () => nav.go({ view: 'settings', setTab: 'security' })];
      case 'email': return [tl('Turn on reminder emails'), tl('Needs your mail server details'), tl('Set up'), () => nav.go({ view: 'admin', adminTab: 'email' })];
      case 'backup': return [tl('Keep a backup somewhere else'), tl('Nightly backups stay on this server. Download one to another place.'), tl('Choose'), () => nav.go({ view: 'admin', adminTab: 'data' })];
      case 'fuel': return [tl('Log a fill-up'), tl('Next time you’re at the pump'), tl('Try it'), () => fv && nav.open({ kind: 'record', vid: fv, form: fuelRecord(calc, fv), pick: g.vehicles.filter(v => !v.sold).length > 1 })];
      case 'due': return [tl('See what’s due'), due ? tl('{title} on {car}', { title: due.kind === 'rem' ? due.r.title : due.c.title, car: due.v.nickname || due.v.model }) : tl('Nothing yet. Reminders are on each car.'), tl('Look'), () => { setSeen({ ...seen, due: true }); const vid = due?.v.id || fv; if (vid) nav.go({ view: 'car', activeId: vid, sec: 'reminders' }); }];
      case 'install': return [tl('Put Garage on your phone'), tl('Opens like an app'), tl('Show me'), () => void install()];
    }
  };
  return (
    <section className="card" aria-labelledby="start-h">
      <div className="card-h" style={{ marginBottom: 8 }}>
        <span style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}><h2 id="start-h" className="card-t" style={{ margin: 0 }}>{admin ? tl('Finish setting up') : tl('Start here')}</h2><span style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('{done} of {total} done', { done, total: list.length })}</span></span>
        {hideBtn}
      </div>
      <ul style={{ margin: 0, padding: 0, listStyle: 'none' }}>{list.map(t => { const [title, sub, btn, go] = row(t); return (
        <li key={t.k} className="row" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 0' }}>
          <span role="img" aria-label={t.done ? tl('Done') : tl('To do')} style={{ width: 22, height: 22, flex: 'none', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', ...(t.done ? { background: 'color-mix(in srgb, var(--up) 16%, transparent)', color: 'var(--up)' } : { border: '1px solid var(--line2)' }) }}>{t.done && <Icon n="check" s={13} w={2.6} />}</span>
          <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}><span style={{ fontSize: 14, fontWeight: 500, color: t.done ? 'var(--mut)' : undefined }}>{title}</span><span style={{ fontSize: 12, color: 'var(--mut)', lineHeight: 1.45 }}>{sub}</span></span>
          {!t.done && <button type="button" className="btn" onClick={go} style={{ flex: 'none' }}>{btn}</button>}
        </li>); })}</ul>
      {link && <InviteLink key={link.code} x={link} />}
      {note && <span role="status" style={{ fontSize: 13, color: 'var(--mut)', lineHeight: 1.5 }}>{note}</span>}
    </section>
  );
}
