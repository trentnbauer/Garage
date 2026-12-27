// Admin settings → AI help and Email (SMTP). Fields save when you leave them; secrets have their own Save.
import { type CSSProperties, useState } from 'react';
import type { Nav } from '../App.tsx';
import { AI0, AI_PROV, isSmall } from '../lib/ai.ts';
import type { AiCfg, AiHelper, Garage, MailInCfg, PushDest, SmtpCfg, User } from '../lib/model.ts';
import type { Store } from '../lib/store.ts';
import { Icon } from '../ui/icons.tsx';
import { Seg, Toggle } from './Settings.tsx';
import { NROWS, prefsOf, PUSH_KEYS } from '../lib/notify.ts';
import { LANGS, tl, locale } from '../lib/i18n.ts';

export const SMTP0: SmtpCfg = { enabled: false, host: '', port: 587, security: 'starttls', user: '', fromName: 'Garage', fromAddr: '', replyTo: '', to: '', digest: 'weekly', overdue: true, blockers: true, summary: false, signin: true, hasPass: false, defaults: 'urgent' };
const SMTP_PRE: [string, string, number, SmtpCfg['security'], string][] = [
  ['Gmail', 'smtp.gmail.com', 587, 'starttls', tl('Gmail needs an App Password: Google Account → Security → 2-Step Verification → App passwords. Username is your full Gmail address.')],
  [tl('Microsoft 365'), 'smtp.office365.com', 587, 'starttls', tl('Use your full email address as the username. SMTP AUTH has to be allowed for the mailbox in the Microsoft 365 admin centre.')],
  ['iCloud', 'smtp.mail.me.com', 587, 'starttls', tl('Needs an app-specific password from appleid.apple.com. Username is your iCloud email.')],
  ['Fastmail', 'smtp.fastmail.com', 465, 'ssl', tl('Create an app password with SMTP access under Settings → Privacy & Security.')],
  ['SendGrid', 'smtp.sendgrid.net', 587, 'starttls', tl('The username is literally “apikey” and the password is your SendGrid API key. The From address must be a verified sender.')],
  ['Mailgun', 'smtp.mailgun.org', 587, 'starttls', tl('Use the SMTP login and password from your Mailgun domain settings.')],
];

/** Badge for the Admin side menu and each card's header: [text, colour]. */
export const aiStatus = (g: Garage): [string, string] => { const a = { ...AI0, ...g.ai }; return !a.enabled ? ['Off', '#8d9099'] : [a, ...(a.more || [])].some(x => AI_PROV[x.provider]?.key && !x.hasKey) ? [tl('Needs API key'), '#e8b04b'] : ['Ready', '#3fcf8e']; };
export const smtpStatus = (g: Garage): [string, string] => { const s = { ...SMTP0, ...g.smtp }; return !s.enabled ? ['Off', '#8d9099'] : s.host && s.port && s.fromAddr && (!s.user || s.hasPass) ? ['Ready', '#3fcf8e'] : [tl('Needs setup'), '#e8b04b']; };

export const card: CSSProperties = { background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 20, padding: 20, display: 'flex', flexDirection: 'column', gap: 14 };
export const lab: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 6 };
export const mono: CSSProperties = { fontFamily: 'var(--mono)', fontSize: 13 };
const pill = (on: boolean): CSSProperties => ({ boxSizing: 'content-box', border: `1px solid ${on ? 'var(--acc)' : 'var(--line2)'}`, background: on ? 'var(--accs)' : 'transparent', color: on ? 'var(--fg)' : 'var(--mut)' });
const solid = (on: boolean): CSSProperties => ({ height: 40, padding: '0 16px', flex: 'none', borderRadius: 999, fontSize: 13, fontWeight: 600, display: 'flex', alignItems: 'center', background: on ? 'var(--acc)' : 'var(--card2)', color: on ? 'var(--accfg)' : 'var(--mut)' });
const outline: CSSProperties = { boxSizing: 'content-box', height: 40, padding: '0 16px', borderRadius: 999, border: '1px solid var(--line2)', fontSize: 13, display: 'flex', alignItems: 'center' };
export const Head = ({ title, hint, st, max }: { title: string; hint: string; st: [string, string]; max?: number }) => (
  <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
    <div><div className="card-t">{title}</div><div style={{ fontSize: 12, color: 'var(--mut)', lineHeight: 1.45, maxWidth: max }}>{hint}</div></div>
    <span style={{ fontSize: 11, padding: '3px 10px', borderRadius: 999, whiteSpace: 'nowrap', background: st[1] + '22', color: st[1], display: 'inline-flex', alignItems: 'center', gap: 6 }}><span aria-hidden style={{ width: 7, height: 7, borderRadius: '50%', background: st[1] }} />{st[0]}</span>
  </div>
);
/** Says which of a card's settings come from the server's .env, which wins again on the next restart. */
export const Locked = ({ g, re }: { g: Garage; re: RegExp }) => {
  const vars = (g.envLocked || []).filter(v => re.test(v));
  return vars.length ? <div role="note" style={{ display: 'flex', gap: 8, alignItems: 'flex-start', padding: '10px 14px', borderRadius: 12, fontSize: 12, lineHeight: 1.45, background: 'rgba(232,176,75,.12)', color: 'var(--warn)' }}><Icon n="lock" s={14} style={{ flex: 'none', marginTop: 1 }} /><span>{tl('Set in .env:')} <span className="mono">{vars.join(', ')}</span>{tl('. You can change these here, but restarting Garage puts the .env values back.')}</span></div> : null;
};
export const Line = ({ label, hint, on, flip }: { label: string; hint: string; on: boolean; flip: () => void }) => (
  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingTop: 14, borderTop: '1px solid var(--line)' }}>
    <div style={{ minWidth: 0 }}><div style={{ fontSize: 14 }}>{label}</div><div style={{ fontSize: 12, color: 'var(--mut)' }}>{hint}</div></div><Toggle on={on} label={label} onClick={flip} />
  </div>
);
/** A text field that saves when you leave it. Re-keyed on the saved value so a reload shows the server's copy. */
export const Field = ({ value, onSave, style, ...p }: { value: string; onSave: (v: string) => void; style?: CSSProperties; placeholder?: string; type?: string; disabled?: boolean; 'aria-label'?: string }) => (
  <input key={value} className="field" autoComplete="off" defaultValue={value} style={style} {...p} onBlur={e => { if (!p.disabled && e.target.value !== value) onSave(e.target.value); }} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
);
/** A write-only secret: type, Save, and it's never shown again. */
export function Secret({ label, saved, ph, keep, onSave, onRemove }: { label: string; saved: boolean; ph: string; keep: string; onSave: (v: string) => Promise<boolean>; onRemove: () => void }) {
  const [d, setD] = useState('');
  const save = async () => { if (d.trim() && (await onSave(d))) setD(''); };
  return (
    <div style={lab}>
      <span className="label">{label}</span>
      <div style={{ display: 'flex', gap: 8 }}>
        <input type="password" aria-label={label} className="field" autoComplete="off" placeholder={saved ? tl('Saved. Type to replace') : ph} value={d} onChange={e => setD(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') save(); }} style={{ ...mono, flex: 1 }} />
        <button type="button" className="plain" onClick={save} style={solid(!!d.trim())}>{tl('Save')}</button>
      </div>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}><span style={{ fontSize: 12, color: 'var(--mut)', flex: 1 }}>{keep}</span>{saved && <button type="button" className="plain ghost-del" style={{ fontSize: 12, color: 'var(--mut)' }} onClick={onRemove}>{label === 'API key' ? tl('Remove key') : tl('Remove')}</button>}</div>
    </div>
  );
}
type Res = { ok: boolean; text: string } | null;
const Msg = ({ r }: { r: Res }) => (r ? <span role={r.ok ? 'status' : 'alert'} style={{ fontSize: 12, color: r.ok ? 'var(--up)' : 'var(--down)' }}>{r.text}</span> : null);

export function AiTab({ store, g, nav }: { store: Store; g: Garage; nav: Nav }) {
  const a = { ...AI0, ...g.ai }, more = a.more || [], [res, setRes] = useState<Res>(null);
  const put = async (p: Partial<AiCfg>) => { setRes(null); const r = await store.api('PUT', '/api/admin/ai', p); if (!r.ok) setRes({ ok: false, text: r.json.error || tl('Couldn’t save.') }); return r.ok; };
  const add = async () => { setRes(null); const r = await store.api('POST', '/api/admin/ai/more'); if (!r.ok) setRes({ ok: false, text: r.json.error || tl('Couldn’t add it.') }); };
  const share: [keyof AiCfg, string, boolean?][] = [['shareManual', g.vehicles.some(v => (v.manuals || []).length) ? tl('Workshop manual') : tl('Workshop manual · none uploaded'), !g.vehicles.some(v => (v.manuals || []).length)], ['shareSpecs', tl('Car specs')], ['shareHistory', tl('Service history')], ['shareNotes', tl('Owner notes')]];
  return (
    <div style={card}>
      <Head title={tl('AI help')} hint={tl('Powers Ask AI on tasks and the Manual tab, Fill with AI on Specs, the schedule on Reminders, Suggest parts, receipts and the paperwork summary.')} st={aiStatus(g)} />
      <Locked g={g} re={/^AI_/} />
      <Line label={tl('Turn on AI help')} hint={tl('Shows an AI button on every task card, for everyone in the garage')} on={a.enabled} flip={() => put({ enabled: !a.enabled })} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,340px),1fr))', gap: '16px 24px', alignItems: 'start' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <AiRow a={a} n={1} store={store} nav={nav} />
          {more.map((h, i) => <AiRow key={h.id} a={h} id={h.id} n={i + 2} store={store} nav={nav} />)}
          <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
            {more.length < 4 && <button type="button" className="plain hov" onClick={add} style={{ ...outline, height: 34, gap: 6 }}><Icon n="plus" s={14} />{tl('Add another AI')}</button>}
            <span style={{ fontSize: 12, color: 'var(--mut)', lineHeight: 1.45, flex: '1 1 200px' }}>{tl('Garage asks AI 1 first. If it fails or doesn’t reply, Garage asks the next one down.')}</span>
          </div>
          <Msg r={res} />
          <div style={lab}><span className="label">{tl('Small-model mode')}</span>
            <Seg value={a.small} opts={[['auto', tl('Auto')], ['on', tl('On')], ['off', tl('Off')]]} onPick={v => put({ small: v })} />
            <span style={{ fontSize: 12, color: 'var(--mut)', lineHeight: 1.45 }}>{tl('For models under about 30B: shorter manual pages, Garage adds the specs or history a question needs instead of waiting to be asked, and specs are read from the manual one group at a time. Auto turns it on for Ollama{x}.', { x: isSmall(a) ? tl(' — on now') : '' })}</span></div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span className="label">{tl('What the AI sees')}</span>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {share.map(([k, l, dis]) => { const on = !!a[k] && !dis; return <button key={k} type="button" className="plain" aria-pressed={on} disabled={dis} onClick={() => put({ [k]: !a[k] })} style={{ display: 'flex', alignItems: 'center', gap: 6, height: 32, padding: '0 12px', borderRadius: 999, fontSize: 13, ...pill(on), cursor: dis ? 'default' : 'pointer' }}>{on && <Icon n="check" s={14} w={2.4} />}{l}</button>; })}
            </div>
            <span style={{ fontSize: 12, color: 'var(--mut)', lineHeight: 1.45 }}>{tl('The task, its updates, linked parts and the car\'s make, model and odometer are always sent. Nothing else leaves Garage.')}</span>
          </div>
          <Usage u={g.aiUsage || {}} />
        </div>
      </div>
    </div>
  );
}

/** One AI in the order they're asked. AI 1 has no id: it's the garage's main AI settings. */
function AiRow({ a, id, n, store, nav }: { a: AiHelper; id?: string; n: number; store: Store; nav: Nav }) {
  const pv = AI_PROV[a.provider], path = '/api/admin/ai' + (id ? '/more/' + id : ''), name = tl('AI {n}', { n });
  const [res, setRes] = useState<Res>(null), [busy, setBusy] = useState(false);
  const send = async (method: string, p?: Partial<AiHelper> & { apiKey?: string | null; up?: true }) => { setRes(null); const r = await store.api(method, path, p); if (!r.ok) setRes({ ok: false, text: r.json.error || tl('Couldn’t save.') }); return r.ok; };
  const put = (p: Parameters<typeof send>[1]) => send('PUT', p);
  const test = async () => {
    if (busy) return; setBusy(true); setRes(null);
    const r = await store.api('POST', path + '/test');
    setBusy(false); setRes(r.ok ? { ok: true, text: tl('Connected · replied “{slice}”', { slice: String(r.json.text || '').trim().slice(0, 40) }) } : { ok: false, text: r.json.error || tl('Couldn’t reach the AI provider.') });
  };
  return (
    <div role="group" aria-label={name} style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: 16, borderRadius: 14, background: 'var(--card2)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: 20 }}>
        <span style={{ flex: 1, fontSize: 14, fontWeight: 600 }}>{name}</span>
        {id && <button type="button" className="plain to-fg" aria-label={tl('Move AI {n} up', { n })} onClick={() => put({ up: true })} style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('Move up')}</button>}
        {id && <button type="button" className="plain ghost-del" aria-label={tl('Remove AI {n}', { n })} onClick={() => nav.ask({ title: tl('Remove AI {n}?', { n }), body: tl('Garage stops asking it, and its saved key is deleted.'), label: tl('Remove'), fn: () => { send('DELETE'); } })} style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('Remove')}</button>}
      </div>
      <label style={lab}><span className="label">{tl('Provider')}</span>
        <select className="field" style={{ padding: '0 10px' }} value={a.provider} onChange={e => put({ provider: e.target.value as AiCfg['provider'], model: '', baseUrl: '' })}>{Object.entries(AI_PROV).map(([k, x]) => <option key={k} value={k}>{x.label}</option>)}</select>
        <span style={{ fontSize: 12, color: 'var(--mut)' }}>{pv.hint}</span></label>
      {(pv.key || a.provider === 'ollama') && <Secret label={tl('API key')} saved={a.hasKey} ph={a.provider === 'ollama' ? tl('Optional API key') : tl('Paste the API key')} keep={tl('Kept on this server only, never shown again, and left out of backups.')} onSave={v => put({ apiKey: v.trim() })}
        onRemove={() => nav.ask({ title: tl('Remove the API key?'), body: tl('Requests will no longer use the saved key.'), label: tl('Remove key'), fn: () => { put({ apiKey: null }); } })} />}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 12 }}>
        <label style={lab}><span className="label">{tl('Model')}</span><Field value={a.model} placeholder={tl('Default: {model}', { model: pv.model })} style={mono} onSave={v => put({ model: v.trim() })} /></label>
        {pv.base && <label style={lab}><span className="label">{tl('Base URL')}</span><Field value={a.baseUrl} placeholder={pv.basePh} style={mono} onSave={v => put({ baseUrl: v.trim() })} /></label>}
      </div>
      {a.provider === 'ollama' && <label style={lab}><span className="label">{tl('Context size (tokens)')}</span><Field value={String(a.ctx)} type="number" style={mono} onSave={v => put({ ctx: Math.round(+v) || AI0.ctx })} />
        <span style={{ fontSize: 12, color: 'var(--mut)', lineHeight: 1.45 }}>{tl('How much Ollama reads per request. Ollama\'s own default is 2,048–4,096, which cuts off the start of a request: the car and the task. Lower it only if the model runs out of memory.')}</span></label>}
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}><button type="button" className="plain hov" onClick={test} style={{ ...outline, height: 34 }}>{busy ? tl('Testing…') : tl('Test connection')}</button>
        {res ? <Msg r={res} /> : a.error && <span style={{ fontSize: 12, color: 'var(--down)' }}>{tl('Last request failed: {error}', { error: a.error })}</span>}</div>
    </div>
  );
}

/** Requests and tokens per month, newest first. Tokens show only where the provider reports them. */
function Usage({ u }: { u: NonNullable<Garage['aiUsage']> }) {
  const ms = Object.entries(u).sort((a, b) => b[0].localeCompare(a[0])).slice(0, 6);
  if (!ms.length) return null;
  const n = (x: number) => x.toLocaleString(locale()), mon = (k: string) => new Date(k + '-01T00:00:00').toLocaleDateString(locale(), { month: 'short', year: 'numeric' });
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <span className="label">{tl('Usage')}</span>
      <table style={{ fontSize: 13, borderCollapse: 'collapse' }}>
        <thead><tr style={{ color: 'var(--mut)', fontSize: 12, textAlign: 'right' }}><th style={{ textAlign: 'left', fontWeight: 400 }}>{tl('Month')}</th><th style={{ fontWeight: 400 }}>{tl('Requests')}</th><th style={{ fontWeight: 400 }}>{tl('Failed')}</th><th style={{ fontWeight: 400 }}>{tl('Tokens in')}</th><th style={{ fontWeight: 400 }}>{tl('Tokens out')}</th></tr></thead>
        <tbody className="mono">{ms.map(([k, x]) => <tr key={k} style={{ textAlign: 'right', borderTop: '1px solid var(--line)' }}><td style={{ textAlign: 'left', padding: '5px 0' }}>{mon(k)}</td><td>{n(x.req)}</td><td>{x.fail ? n(x.fail) : '—'}</td><td>{x.inTok ? n(x.inTok) : '—'}</td><td>{x.outTok ? n(x.outTok) : '—'}</td></tr>)}</tbody>
      </table>
      <span style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('Every AI request from Garage, including chat summaries. Some OpenAI-compatible servers don\'t report tokens for streamed answers.')}</span>
    </div>
  );
}

export function EmailTab({ store, g, me, nav }: { store: Store; g: Garage; me: User; nav: Nav }) {
  const s = { ...SMTP0, ...g.smtp }, pre = SMTP_PRE.find(p => p[1] === s.host);
  const [res, setRes] = useState<Res>(null), [busy, setBusy] = useState(false), [to, setTo] = useState(me.email || '');
  const put = async (p: Partial<SmtpCfg> & { pass?: string | null }) => { setRes(null); const r = await store.api('PUT', '/api/admin/smtp', p); if (!r.ok) setRes({ ok: false, text: r.json.error || tl('Couldn’t save.') }); return r.ok; };
  const isAddr = (x: string) => /^\S+@\S+\.\S+$/.test(x);
  const test = async () => {
    if (busy) return;
    const fail = (text: string) => setRes({ ok: false, text }), t = to.trim();
    if (!s.host) return fail(tl('Add the SMTP host first.'));
    if (!s.port) return fail(tl('Add the port — usually 587 for STARTTLS or 465 for SSL/TLS.'));
    if (!isAddr(s.fromAddr)) return fail(tl('Add a From address.'));
    if (s.user && !s.hasPass) return fail(tl('Save the password for {user} first.', { user: s.user }));
    if (!isAddr(t)) return fail(tl('Enter an address to send the test to.'));
    setBusy(true); setRes(null);
    const r = await store.api('POST', '/api/admin/smtp/test', { to: t });
    setBusy(false);
    setRes(r.ok ? { ok: true, text: tl('Connected to {host}:{port} ({x}) and sent a test email to {t}.', { host: s.host, port: s.port, x: { starttls: 'STARTTLS', ssl: 'SSL/TLS', none: 'no encryption' }[s.security], t }) } : { ok: false, text: r.json.error || tl('Couldn’t send the test email.') });
  };
  const sub = (t: string) => <span className="label" style={{ marginTop: 4 }}>{t}</span>;
  const people = g.users.filter(u => !u.removed), mailN = people.filter(u => { const p = prefsOf(u, s); return u.email && (p.digest !== 'off' || Object.values(p.email).some(Boolean)); }).length;
  return (
    <div style={{ ...card, gap: 16 }}>
      <Head title={tl('Email (SMTP)')} hint={tl('How Garage sends notifications, digests and paperwork packs.')} st={smtpStatus(g)} />
      <Locked g={g} re={/^(SMTP|EMAIL)_/} />
      <Line label={tl('Send email')} hint={tl('Nothing is sent while this is off')} on={s.enabled} flip={() => put({ enabled: !s.enabled })} />
      {sub(tl('Server'))}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{SMTP_PRE.map(p => <button key={p[0]} type="button" className="plain" aria-pressed={pre === p} onClick={() => put({ host: p[1], port: p[2], security: p[3] })} style={{ height: 30, padding: '0 12px', borderRadius: 999, fontSize: 12, display: 'flex', alignItems: 'center', ...pill(pre === p) }}>{p[0]}</button>)}</div>
        <span style={{ fontSize: 12, color: 'var(--mut)', lineHeight: 1.45 }}>{pre ? pre[4] : tl('Pick a provider to fill in the server, or enter any SMTP server — your ISP, a relay on your network, or a transactional email service.')}</span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,2fr) minmax(0,.8fr) minmax(0,1.2fr)', gap: 12 }}>
        <label style={lab}><span className="label">{tl('Host')}</span><Field value={s.host} placeholder="smtp.example.com" style={mono} onSave={v => put({ host: v.trim() })} /></label>
        <label style={lab}><span className="label">{tl('Port')}</span><Field type="number" value={String(s.port || '')} placeholder="587" style={mono} onSave={v => put({ port: +v || 0 })} /></label>
        <label style={lab}><span className="label">{tl('Security')}</span><select className="field" style={{ padding: '0 10px' }} value={s.security} onChange={e => { const x = e.target.value as SmtpCfg['security']; put({ security: x, port: x === 'ssl' ? 465 : x === 'starttls' && s.port === 465 ? 587 : s.port }); }}><option value="starttls">{tl('STARTTLS')}</option><option value="ssl">{tl('SSL / TLS')}</option><option value="none">{tl('None')}</option></select></label>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,240px),1fr))', gap: 12 }}>
        <label style={lab}><span className="label">{tl('Username')}</span><Field value={s.user} placeholder={tl('Often your full email address')} style={mono} onSave={v => put({ user: v.trim() })} /></label>
        <Secret label={tl('Password')} saved={s.hasPass} ph={tl('App password or SMTP password')} keep={tl('Kept on this server only, never shown again.')} onSave={v => put({ pass: v })}
          onRemove={() => nav.ask({ title: tl('Remove the SMTP password?'), body: tl('Garage can’t send email until you add it again.'), label: tl('Remove password'), fn: () => { put({ pass: null }); } })} />
      </div>
      {sub(tl('Sender'))}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,200px),1fr))', gap: 12 }}>
        <label style={lab}><span className="label">{tl('From name')}</span><Field value={s.fromName} placeholder={tl('Garage')} onSave={v => put({ fromName: v })} /></label>
        <label style={lab}><span className="label">{tl('From address')}</span><Field type="email" value={s.fromAddr} placeholder="garage@example.com" onSave={v => put({ fromAddr: v.trim() })} /></label>
        <label style={lab}><span className="label">{tl('Reply-to')}</span><Field type="email" value={s.replyTo} placeholder={tl('Optional')} onSave={v => put({ replyTo: v.trim() })} /></label>
      </div>
      {sub(tl('Garage-wide'))}
      <div style={{ display: 'flex', flexDirection: 'column', opacity: s.enabled ? 1 : 0.45, pointerEvents: s.enabled ? 'auto' : 'none' }} aria-disabled={!s.enabled}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '10px 0', borderTop: '1px solid var(--line)' }}>
          <div style={{ minWidth: 0 }}><div style={{ fontSize: 14 }}>{tl('Monthly report')}</div><div style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('Last month’s spend and work done, to admins')}</div></div><Toggle on={s.summary && s.enabled} label={tl('Monthly report')} onClick={() => put({ summary: !s.summary })} />
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '10px 0', borderTop: '1px solid var(--line)', flexWrap: 'wrap' }}>
          <div style={{ minWidth: 0 }}><div style={{ fontSize: 14 }}>{tl('Defaults for new people')}</div><div style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('What a new profile starts with. They can change it in Settings.')}</div></div>
          <Seg value={s.defaults || 'urgent'} opts={[['app', tl('In app only')], ['urgent', tl('In app + urgent email')]]} onPick={v => put({ defaults: v })} />
        </div>
      </div>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '10px 14px', borderRadius: 12, background: 'var(--card2)', fontSize: 12, color: 'var(--mut)', lineHeight: 1.45 }}>
        <Icon n="users" s={15} style={{ flex: 'none' }} /><span style={{ flex: 1 }}>{tl('Reminder digests, overdue, blocker and sign-in alerts are now set by each person in')} <b style={{ color: 'var(--fg)', fontWeight: 500 }}>{tl('Settings › Notifications')}</b>{tl('. {mailN} of {length} people get email.', { mailN, length: people.length })}</span>
      </div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', paddingTop: 14, borderTop: '1px solid var(--line)' }}>
        <input type="email" aria-label={tl('Send a test to')} className="field" placeholder={tl('Send a test to…')} value={to} onChange={e => setTo(e.target.value)} style={{ flex: 1, minWidth: 200, width: 'auto' }} />
        <button type="button" className="plain hov" onClick={test} style={outline}>{busy ? tl('Sending…') : tl('Send test email')}</button>
      </div>
      <Msg r={res} />
    </div>
  );
}

// [label, URL field label, placeholder, where to get it, token label or '']
const PUSH: Record<PushDest['type'], [string, string, string, string, string]> = {
  discord: ['Discord', tl('Webhook URL'), 'https://discord.com/api/webhooks/…', tl('In Discord: channel settings → Integrations → Webhooks → New Webhook → Copy Webhook URL.'), ''],
  ntfy: ['ntfy', tl('Topic URL'), 'https://ntfy.sh/my-garage', tl('Your ntfy server and topic. On ntfy.sh anyone who knows the topic can read it, so pick one that’s hard to guess, or use an access token.'), tl('Access token (optional)')],
  homeassistant: [tl('Home Assistant'), tl('Webhook URL'), 'http://homeassistant.local:8123/api/webhook/garage', 'Add an automation with a Webhook trigger and copy its URL. The events are in {{ trigger.json.events }}: each has key, car, text, detail and url.', ''],
  webhook: ['Webhook', 'URL', 'https://example.com/hooks/garage', 'Garage POSTs JSON: { source, title, message, events: [{ key, car, vid, text, detail, url }] }.', tl('Bearer token (optional)')],
};
const pushStatus = (list: PushDest[]): [string, string] => { const on = list.filter(d => d.enabled); return !on.length ? ['Off', '#8d9099'] : on.some(d => !d.host) ? [tl('Needs setup'), '#e8b04b'] : on.some(d => d.error) ? ['Problem', '#f2685f'] : ['On', '#3fcf8e']; };

/** Push notifications: garage-wide events sent to Discord, ntfy, Home Assistant or a webhook. */
export function PushTab({ store, g, nav }: { store: Store; g: Garage; nav: Nav }) {
  const list = g.push || [], [res, setRes] = useState<Res>(null);
  const add = async (type: PushDest['type']) => { setRes(null); const r = await store.api('POST', '/api/admin/push', { type }); if (!r.ok) setRes({ ok: false, text: r.json.error || tl('Couldn’t add it.') }); };
  return (
    <div style={{ ...card, gap: 16 }}>
      <Head title={tl('Push notifications')} hint={tl('Send garage-wide events to Discord, ntfy, Home Assistant or any webhook. Garage checks every 5 minutes and sends each event once.')} st={pushStatus(list)} max={560} />
      {list.map(d => <PushRow key={d.id} d={d} store={store} nav={nav} />)}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        {(Object.keys(PUSH) as PushDest['type'][]).map(t => <button key={t} type="button" className="plain hov" onClick={() => add(t)} style={{ ...outline, height: 34, gap: 6 }}><Icon n="plus" s={14} />{PUSH[t][0]}</button>)}
      </div>
      <Msg r={res} />
    </div>
  );
}
function PushRow({ d, store, nav }: { d: PushDest; store: Store; nav: Nav }) {
  const [res, setRes] = useState<Res>(null), [busy, setBusy] = useState(false), t = PUSH[d.type];
  const put = async (p: { name?: string; enabled?: boolean; events?: string[]; lang?: string; url?: string; token?: string | null }) => { setRes(null); const r = await store.api('PUT', '/api/admin/push/' + d.id, p); if (!r.ok) setRes({ ok: false, text: r.json.error || tl('Couldn’t save.') }); return r.ok; };
  const test = async () => {
    if (busy) return; setBusy(true); setRes(null);
    const r = await store.api('POST', `/api/admin/push/${d.id}/test`);
    setBusy(false); setRes(r.ok ? { ok: true, text: tl('Sent a test to {host}.', { host: d.host }) } : { ok: false, text: r.json.error || tl('Couldn’t send the test.') });
  };
  const flip = (k: string) => put({ events: d.events.includes(k) ? d.events.filter(x => x !== k) : [...d.events, k] });
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: 16, borderRadius: 14, background: 'var(--card2)' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <span className="label" style={{ flex: 'none' }}>{t[0]}</span>
        <Field aria-label={tl('Name')} value={d.name} onSave={v => put({ name: v })} style={{ flex: 1, minWidth: 0 }} />
        <Toggle on={d.enabled} label={tl('Send to {name}', { name: d.name })} onClick={() => put({ enabled: !d.enabled })} />
      </div>
      <Secret label={t[1]} saved={!!d.host} ph={t[2]} keep={d.host ? tl('Saved for {host}. Kept on this server only, never shown again.', { host: d.host }) : t[3]} onSave={v => put({ url: v })}
        onRemove={() => nav.ask({ title: tl('Remove {name}?', { name: d.name }), body: tl('Garage stops sending notifications here.'), label: tl('Remove'), fn: async () => { setRes(null); const r = await store.api('DELETE', '/api/admin/push/' + d.id); if (!r.ok) setRes({ ok: false, text: r.json.error || tl('Couldn’t remove it.') }); } })} />
      {d.host && <span style={{ fontSize: 12, color: 'var(--mut)', lineHeight: 1.45, marginTop: -6 }}>{t[3]}</span>}
      {t[4] && <Secret label={t[4]} saved={d.hasToken} ph={tl('Token')} keep={tl('Sent as Authorization: Bearer. Kept on this server only.')} onSave={v => put({ token: v })} onRemove={() => { put({ token: null }); }} />}
      <div style={lab}>
        <span className="label">{tl('Send')}</span>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{PUSH_KEYS.map(k => { const on = d.events.includes(k), row = NROWS.find(r => r[0] === k)!; return <button key={k} type="button" className="plain" aria-pressed={on} title={row[2]} onClick={() => flip(k)} style={{ height: 30, padding: '0 12px', borderRadius: 999, fontSize: 12, display: 'flex', alignItems: 'center', ...pill(on) }}>{row[1]}</button>; })}</div>
      </div>
      {Object.keys(LANGS).length > 1 && <label style={lab}><span className="label">{tl('Language')}</span>
        <select className="field" value={d.lang || ''} onChange={e => put({ lang: e.target.value })} style={{ width: 'auto', padding: '0 8px' }}><option value="">{tl('The first admin’s')}</option>{Object.entries(LANGS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>}
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <button type="button" className="plain hov" onClick={test} style={{ ...outline, height: 34 }}>{busy ? tl('Sending…') : tl('Send test')}</button>
        {!d.host && <button type="button" className="plain ghost-del" style={{ fontSize: 12, color: 'var(--mut)' }} onClick={() => store.api('DELETE', '/api/admin/push/' + d.id)}>{tl('Remove')}</button>}
        {res ? <Msg r={res} /> : d.last && <span style={{ fontSize: 12, color: d.error ? 'var(--down)' : 'var(--mut)' }}>{d.error ? tl('Last send failed: {error}', { error: d.error }) : tl('Last sent {toLocaleString}', { toLocaleString: new Date(d.last).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' }) })}</span>}
      </div>
    </div>
  );
}

const IN0: MailInCfg = { enabled: false, host: '', port: 993, user: '', folder: 'INBOX', address: '' };
const mailInStatus = (s: MailInCfg, g: Garage): [string, string] => (!s.enabled ? ['Off', '#8d9099'] : !s.host || !(s.useSmtp ? g.smtp?.user && g.smtp.hasPass : s.user && s.hasPass) ? [tl('Needs setup'), '#e8b04b'] : s.error ? [tl('Can’t connect'), '#f2685f'] : ['Ready', '#3fcf8e']);
/** Email-in: the mailbox Garage reads for forwarded receipts and paperwork. */
export function MailInTab({ store, g, nav }: { store: Store; g: Garage; nav: Nav }) {
  const s = { ...IN0, ...g.mailIn };
  const [res, setRes] = useState<Res>(null), [busy, setBusy] = useState(false);
  const put = async (p: Partial<MailInCfg> & { pass?: string | null }) => { setRes(null); const r = await store.api('PUT', '/api/admin/mailin', p); if (!r.ok) setRes({ ok: false, text: r.json.error || tl('Couldn’t save.') }); return r.ok; };
  const check = async () => {
    if (busy) return; setBusy(true); setRes(null);
    const r = await store.api('POST', '/api/admin/mailin/check');
    setBusy(false); setRes(r.ok ? { ok: true, text: tl('Connected. {x}', { x: r.json.n ? tl('Read {n} new email{x}.', { n: r.json.n, x: r.json.n === 1 ? '' : 's' }) : tl('No new email.') }) } : { ok: false, text: r.json.error || tl('Couldn’t reach the mailbox.') });
  };
  return (
    <div style={{ ...card, gap: 16 }}>
      <Head title={tl('Email-in')} hint={tl('Forward receipts and paperwork to a mailbox Garage reads. #12 in the subject files them to task 12; the rest wait in the paperwork inbox on Home.')} st={mailInStatus(s, g)} max={560} />
      <Locked g={g} re={/^MAILIN_/} />
      <Line label={tl('Read the mailbox')} hint={tl('Checked every 5 minutes. Mail is marked read, never deleted.')} on={s.enabled} flip={() => put({ enabled: !s.enabled })} />
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
        <label style={{ ...lab, flex: '2 1 220px' }}><span className="label">{tl('IMAP host')}</span><Field value={s.host} placeholder={/^smtp\./.test(g.smtp?.host || '') ? g.smtp!.host.replace(/^smtp\./, 'imap.') : 'imap.gmail.com'} style={mono} onSave={v => put({ host: v.trim() })} /></label>
        <label style={{ ...lab, flex: '0 1 90px' }}><span className="label">{tl('Port')}</span><Field type="number" value={String(s.port || '')} placeholder="993" style={mono} onSave={v => put({ port: +v || 993 })} /></label>
        <label style={{ ...lab, flex: '1 1 120px' }}><span className="label">{tl('Folder')}</span><Field value={s.folder} placeholder="INBOX" style={mono} onSave={v => put({ folder: v.trim() || 'INBOX' })} /></label>
      </div>
      <Line label={tl('Use the SMTP username and password')} hint={g.smtp?.user ? tl('Signs in as {user}, with the password saved for sending', { user: g.smtp.user }) : tl('Set the username and password in Email (SMTP) above')} on={!!s.useSmtp} flip={() => put({ useSmtp: !s.useSmtp })} />
      {!s.useSmtp && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,240px),1fr))', gap: 12 }}>
        <label style={lab}><span className="label">{tl('Username')}</span><Field value={s.user} placeholder={tl('Often the full email address')} style={mono} onSave={v => put({ user: v.trim() })} /></label>
        <Secret label={tl('Password')} saved={!!s.hasPass} ph={tl('App password')} keep={tl('Kept on this server only, never shown again.')} onSave={v => put({ pass: v })}
          onRemove={() => nav.ask({ title: tl('Remove the mailbox password?'), body: tl('Garage stops reading email until you add it again.'), label: tl('Remove password'), fn: () => { put({ pass: null }); } })} />
      </div>}
      <label style={lab}><span className="label">{tl('Address people forward to')}</span><Field type="email" value={s.address} placeholder={(s.useSmtp ? g.smtp?.user || '' : s.user).includes('@') ? (s.useSmtp ? g.smtp!.user : s.user) : 'garage@example.com'} onSave={v => put({ address: v.trim() })} />
        <span style={{ fontSize: 12, color: 'var(--mut)', lineHeight: 1.45 }}>{tl('Shown in the paperwork inbox. Blank uses the username. Only mail from someone’s email in People & roles (or a linked sign-in account) is read, and only when the mail server passed it (SPF, DKIM or DMARC); the rest is skipped.')}</span></label>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', paddingTop: 14, borderTop: '1px solid var(--line)' }}>
        <button type="button" className="plain hov" onClick={check} style={outline}>{busy ? tl('Checking…') : tl('Check now')}</button>
        {res ? <Msg r={res} /> : s.last && <span style={{ fontSize: 12, color: s.error ? 'var(--down)' : 'var(--mut)' }}>{s.error ? tl('Last check failed: {error}', { error: s.error }) : tl('Last checked {toLocaleString}', { toLocaleString: new Date(s.last).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' }) })}</span>}
      </div>
    </div>
  );
}
