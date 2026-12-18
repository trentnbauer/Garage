// Admin settings → CrowdSec (#49): the bouncer that blocks banned IPs, and the sign-in failure log CrowdSec reads.
import { useEffect, useState } from 'react';
import type { Nav } from '../App.tsx';
import type { CsCfg, Garage } from '../lib/model.ts';
import { DEMO, type Store } from '../lib/store.ts';
import { card, Field, Head, lab, Line, Locked, mono, Secret } from './AdminMail.tsx';
import { Seg } from './Settings.tsx';
import { locale, tl } from '../lib/i18n.ts';

export const CS0: CsCfg = { enabled: true, lapiUrl: '', proxies: '', failure: 'pass', logAuth: false, banAfter: 10, rateLimit: 600, banScanners: true, turnstileSite: '', hasTurnstileSecret: false, hasKey: false, machineId: '', hasMachinePass: false };
/** Status lights: green active, yellow active with issues, red broken, grey not enabled. */
export const LIGHT = { on: '#3fcf8e', warn: '#e8b04b', down: '#f2685f', off: '#8d9099' };
export type Light = [string, string];
export const csStatus = (g: Garage): Light => {
  const c = { ...CS0, ...g.crowdsec };
  if (c.fail2ban || !c.enabled || (!c.lapiUrl && !c.hasKey)) return [tl('Off'), LIGHT.off];
  if (!c.lapiUrl || !c.hasKey) return [tl('Active with issues'), LIGHT.warn];
  return c.machineId && c.hasMachinePass ? [tl('Active'), LIGHT.on] : [tl('Active with issues'), LIGHT.warn];
};
export const turnstileStatus = (c: CsCfg): Light => c.turnstileSite && c.hasTurnstileSecret ? [tl('Active'), LIGHT.on] : c.turnstileSite || c.hasTurnstileSecret ? [tl('Active with issues'), LIGHT.warn] : [tl('Off'), LIGHT.off];

type SecurityProps = { store: Store; g: Garage; nav: Nav };
type SaveSecurity = (patch: Partial<CsCfg> & { key?: string | null; machinePass?: string | null; turnstileSecret?: string | null }) => Promise<boolean>;

export function SecurityTab(props: SecurityProps) {
  const active = props.g.crowdsec?.fail2ban ? 'fail2ban' : 'crowdsec';
  const [provider, setProvider] = useState<'crowdsec' | 'fail2ban'>(active);
  return <>
    <TurnstileTab {...props} />
    <div style={card}>
      <div className="card-t">{tl('Block bad actors with')}</div>
      <Seg value={provider} opts={[['crowdsec', tl('CrowdSec')], ['fail2ban', tl('Fail2Ban')]]} onPick={setProvider} />
    </div>
    {provider === 'fail2ban' ? <Fail2BanTab {...props} /> : <CrowdSecTab {...props} />}
  </>;
}

function TrustedProxies({ c, put }: { c: CsCfg; put: SaveSecurity }) {
  return (
      <label style={lab}><span className="label">{tl('Trusted proxies')}</span><Field value={c.proxies} placeholder={tl('Only if Garage sits behind a reverse proxy, e.g. 172.18.0.2')} style={mono} onSave={v => put({ proxies: v })} />
        <span style={{ fontSize: 12, color: 'var(--mut)', lineHeight: 1.45 }}>{tl('Exact proxy IPs, comma separated. Garage reads X-Forwarded-For only from these, so never list an address anyone else can connect from. Garage’s built-in Cloudflare tunnel needs nothing here.')}</span></label>
  );
}

function CaptchaSettings({ g, c, nav, put, fail2ban = false }: SecurityPropsForFields) {
  return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 14, borderTop: '1px solid var(--line)' }}>
        <div><div style={{ fontSize: 14 }}>{tl('Captcha before a ban (Cloudflare Turnstile)')}</div><div style={{ fontSize: 12, color: 'var(--mut)', lineHeight: 1.45 }}>{c.turnstileSite && c.hasTurnstileSecret ? fail2ban ? tl('On for Fail2Ban. After a captcha, the client can retry sign-in. Another failed sign-in restores the block.') : tl('On. The first time an IP would be blocked in a day, it gets a Turnstile check instead; passing clears its count. A second time, or no answer, is the block. CrowdSec captcha decisions use it too.') : tl('Optional. Add a widget in Cloudflare → Turnstile for your Garage address and paste its keys here, so a person who mistypes their PIN gets a captcha instead of a block.')}</div></div>
        <Locked g={g} re={/^TURNSTILE_(SITE|SECRET)_KEY$/} />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,280px),1fr))', gap: 12, alignItems: 'start' }}>
          <label style={lab}><span className="label">{tl('Site key')}</span><Field value={c.turnstileSite} placeholder={tl('0x4AAAAAAA…')} style={mono} onSave={v => put({ turnstileSite: v.trim() })} /></label>
          <div><Secret label={tl('Secret key')} saved={c.hasTurnstileSecret} ph={tl('0x4AAAAAAA…')} keep={tl('Kept on this server only, never shown again.')} onSave={v => put({ turnstileSecret: v.trim() })}
            onRemove={() => nav.ask({ title: tl('Remove the Turnstile secret key?'), body: tl('IPs go straight to a block again, without a captcha first.'), label: tl('Remove key'), fn: () => { put({ turnstileSecret: null }); } })} /></div>
        </div>
      </div>
  );
}

type SecurityPropsForFields = { g: Garage; c: CsCfg; nav: Nav; put: SaveSecurity; fail2ban?: boolean };

/** The captcha both CrowdSec and Fail2Ban send an IP to before a ban, set up once here. */
function TurnstileTab({ store, g, nav }: SecurityProps) {
  const c = { ...CS0, ...g.crowdsec };
  const [error, setError] = useState('');
  const put: SaveSecurity = async patch => {
    const result = await store.api('PUT', '/api/admin/crowdsec', patch);
    setError(result.ok ? '' : result.json.error || tl('Couldn’t save.'));
    return result.ok;
  };
  return (
    <div style={card}>
      <Head title={tl('Turnstile')} st={turnstileStatus(c)} hint={tl('A Cloudflare captcha shown before an IP is blocked. It works with CrowdSec and with Fail2Ban.')} />
      <CaptchaSettings g={g} c={c} nav={nav} put={put} fail2ban={!!c.fail2ban} />
      {error && <span role="alert" style={{ fontSize: 12, color: 'var(--down)' }}>{error}</span>}
    </div>
  );
}

function Fail2BanTab({ store, g, nav }: SecurityProps) {
  const c = { ...CS0, ...g.crowdsec };
  const [error, setError] = useState('');
  const put: SaveSecurity = async patch => {
    const result = await store.api('PUT', '/api/admin/crowdsec', patch);
    setError(result.ok ? '' : result.json.error || tl('Couldn’t save.'));
    return result.ok;
  };
  return (
    <div style={card}>
      <Head title={tl('Fail2Ban')} st={c.fail2ban ? [tl('Active'), LIGHT.on] : [tl('Off'), LIGHT.off]}
        hint={c.fail2ban ? tl('The Fail2Ban stack is selected for this deployment.') : tl('Deploy Garage with compose-fail2ban.yaml to activate Fail2Ban.')} />
      <div style={{ fontSize: 13 }}>{tl('Bundled jail defaults to 10 failed sign-ins within 15 minutes and a 24-hour ban. The sidecar’s jail configuration controls these values.')}</div>
      <Locked g={g} re={/^CROWDSEC_(TRUSTED_PROXIES|RATE_LIMIT)$/} />
      <TrustedProxies c={c} put={put} />
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <div><div style={{ fontSize: 14 }}>{tl('Requests per IP, each minute')}</div><div style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('Garage applies this limit independently of Fail2Ban.')}</div></div>
        <Seg value={String(c.rateLimit)} opts={[['0', tl('Off')], ['300', '300'], ['600', '600'], ['1200', '1200']]} onPick={v => put({ rateLimit: +v })} />
      </div>
      {error && <span role="alert" style={{ fontSize: 12, color: 'var(--down)' }}>{error}</span>}
    </div>
  );
}

type Feed = { log: { enabled: boolean; exists: boolean; lastEvent: string | null } | null; engine: string; machine: boolean; lastBan: { at: string; ip: string } | null; banError: string };
/** What Garage can see of the loop that bans: its own log, the engine answering, and the last ban the engine raised from that log. */
function LogFeed({ c, onLight }: { c: CsCfg; onLight: (l: Light | null) => void }) {
  const [f, setF] = useState<Feed | null>(null), [err, setErr] = useState('');
  useEffect(() => {
    if (DEMO) return; // no server in the demo
    let on = true;
    fetch('/api/admin/crowdsec/status', { credentials: 'same-origin' }).then(r => r.json().then(j => ({ ok: r.ok, j })))
      .then(({ ok, j }) => { if (on) { setErr(ok ? '' : j.error || tl('Couldn’t check.')); if (ok) setF(j); } }).catch(() => { if (on) setErr(tl('Couldn’t check.')); });
    return () => { on = false; };
  }, [c.lapiUrl, c.hasKey, c.machineId, c.hasMachinePass, c.logAuth]);
  // Broken if the engine doesn't answer; active with issues if logging is off, there's no machine login or it fails; otherwise active.
  useEffect(() => {
    if (err) return onLight([tl('Broken'), LIGHT.down]);
    if (!f) return onLight(null);
    onLight(f.engine ? [tl('Broken'), LIGHT.down] : !f.log || !f.log.enabled || !f.machine || f.banError ? [tl('Active with issues'), LIGHT.warn] : [tl('Active'), LIGHT.on]);
  }, [f, err]); // eslint-disable-line react-hooks/exhaustive-deps
  const when = (x: string) => new Date(x).toLocaleString(locale(), { dateStyle: 'medium', timeStyle: 'short' });
  const row = (ok: boolean, text: string) => <div style={{ display: 'flex', gap: 8, alignItems: 'baseline', fontSize: 12, lineHeight: 1.45, color: ok ? 'var(--mut)' : 'var(--warn)' }}><span aria-hidden style={{ flex: 'none', width: 6, height: 6, borderRadius: '50%', background: ok ? 'var(--up)' : 'var(--warn)', transform: 'translateY(-1px)' }} /><span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{text}</span></div>;
  if (err) return <span role="alert" style={{ fontSize: 12, color: 'var(--down)' }}>{err}</span>;
  if (!f) return null;
  return (
    <div role="status" aria-label={tl('Is CrowdSec getting data?')} style={{ display: 'flex', flexDirection: 'column', gap: 6, paddingTop: 14, borderTop: '1px solid var(--line)' }}>
      <div style={{ fontSize: 14 }}>{tl('Is CrowdSec getting data?')}</div>
      {!f.log ? row(false, tl('Garage isn’t writing a log file for CrowdSec, so the engine has nothing to read. The bundled CrowdSec stack sets this up (GARAGE_CROWDSEC_LOG_DIR); with your own engine, read Garage’s output as described in the wiki.'))
        : !f.log.enabled ? row(false, tl('Logging is off. Turn on “Log failed sign-ins” so CrowdSec can see them.'))
        : f.log.lastEvent ? row(true, tl('Garage last logged a failed sign-in for CrowdSec on {x}.', { x: when(f.log.lastEvent) }))
        : row(true, tl('No failed sign-in has been logged yet. CrowdSec’s “no data” warning is normal until one happens.'))}
      {row(!f.engine, f.engine || tl('The engine answers Garage’s bouncer.'))}
      {!f.machine ? row(false, tl('No machine login: Garage can’t ban IPs or see the alerts the engine raises. With the bundled stack, set the crowdsec service’s entrypoint to ["/bin/bash", "/var/log/garage/config/start.sh"], mount crowdsec-logs without :ro, and redeploy. That is the last change it needs.'))
        : f.lastBan ? row(true, tl('The engine last banned {ip} from Garage’s log on {x}.', { ip: f.lastBan.ip, x: when(f.lastBan.at) }))
        : f.banError ? row(false, f.banError)
        : row(true, tl('The engine hasn’t banned anyone from Garage’s log yet.'))}
    </div>
  );
}

export function CrowdSecTab({ store, g, nav }: SecurityProps) {
  const c = { ...CS0, ...g.crowdsec };
  const outageHint = {
    pass: tl('Requests are let through until CrowdSec answers again.'),
    ban: tl('Everyone is blocked, you included, until CrowdSec answers again.'),
    captcha: tl('Clients must pass Turnstile once per day during an outage. Without both keys, access is blocked.'),
  };
  const [res, setRes] = useState<{ ok: boolean; text: string } | null>(null), [busy, setBusy] = useState(false), [live, setLive] = useState<Light | null>(null);
  const put: SaveSecurity = async p => { setRes(null); const r = await store.api('PUT', '/api/admin/crowdsec', p); if (!r.ok) setRes({ ok: false, text: r.json.error || tl('Couldn’t save.') }); return r.ok; };
  const test = async () => {
    if (busy) return; setBusy(true); setRes(null);
    const r = await store.api('POST', '/api/admin/crowdsec/test');
    setBusy(false); setRes(r.ok ? { ok: true, text: tl('Connected · CrowdSec accepted the bouncer key.') } : { ok: false, text: r.json.error || tl('Couldn’t reach CrowdSec.') });
  };
  return (
    <div style={card}>
      <Head title={tl('CrowdSec')} hint={c.fail2ban ? tl('This deployment uses the Fail2Ban stack. CrowdSec settings apply when Garage runs with CrowdSec.') : tl('Blocks IP addresses your CrowdSec Security Engine has banned and logs failed sign-ins for it to act on.')} st={c.enabled && !c.fail2ban && live ? live : csStatus(g)} />
      <Locked g={g} re={/^(CROWDSEC_|BOUNCER_KEY_)/} />
      <Line label={tl('Block banned IPs')} hint={tl('Every request is checked against CrowdSec\'s live decisions (cached for a second)')} on={c.enabled} flip={() => put({ enabled: !c.enabled })} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,280px),1fr))', gap: 12, alignItems: 'start' }}>
        <label style={lab}><span className="label">{tl('LAPI URL')}</span><Field value={c.lapiUrl} placeholder="http://crowdsec:8080" style={mono} onSave={v => put({ lapiUrl: v.trim() })} /><span style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('Use TLS or a trusted private network.')}</span></label>
        <Secret label={tl('Bouncer key')} saved={c.hasKey} ph={tl('cscli bouncers add garage')} keep={tl('Kept on this server only, never shown again.')} onSave={v => put({ key: v.trim() })}
          onRemove={() => nav.ask({ title: tl('Remove the bouncer key?'), body: tl('Garage stops checking CrowdSec until you add it again.'), label: tl('Remove key'), fn: () => { put({ key: null }); } })} />
      </div>
      <TrustedProxies c={c} put={put} />
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingTop: 14, borderTop: '1px solid var(--line)', flexWrap: 'wrap' }}>
        <div style={{ minWidth: 0, flex: '1 1 260px' }}><div style={{ fontSize: 14 }}>{tl('If CrowdSec can\'t be reached')}</div><div style={{ fontSize: 12, color: c.failure === 'pass' ? 'var(--mut)' : 'var(--warn)' }}>{outageHint[c.failure]}</div></div>
        <Seg value={c.failure} opts={[['pass', tl('Let through')], ['captcha', tl('Captcha all')], ['ban', tl('Block')]]} onPick={v => put({ failure: v })} />
      </div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingTop: 14, borderTop: '1px solid var(--line)', flexWrap: 'wrap' }}>
        <div style={{ minWidth: 0, flex: '1 1 260px' }}><div style={{ fontSize: 14 }}>{tl('Block an IP after failed sign-ins')}</div><div style={{ fontSize: 12, color: c.banAfter && !(c.machineId && c.hasMachinePass) ? 'var(--warn)' : 'var(--mut)' }}>{!c.banAfter ? tl('Off. Wrong PINs only lock the profile for a while.') : c.machineId && c.hasMachinePass ? tl('Wrong PINs, codes or passkeys from one IP, {banAfter} with no 15-minute break: CrowdSec blocks it for a day. Trusted proxies and this machine are never blocked.', { banAfter: c.banAfter }) : tl('Needs the machine ID and password below.')}</div></div>
        <Seg value={String(c.banAfter)} opts={[['0', tl('Off')], ['5', '5'], ['10', '10'], ['20', '20']]} onPick={v => put({ banAfter: +v })} />
      </div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingTop: 14, borderTop: '1px solid var(--line)', flexWrap: 'wrap' }}>
        <div style={{ minWidth: 0, flex: '1 1 260px' }}><div style={{ fontSize: 14 }}>{tl('Requests per IP, each minute')}</div><div style={{ fontSize: 12, color: 'var(--mut)' }}>{!c.rateLimit ? tl('Off. Any IP can send as many requests as it likes.') : tl('Past {rateLimit} an IP waits a minute (works without CrowdSec). Past {x}, CrowdSec blocks it for 4 hours{x2}.', { rateLimit: c.rateLimit, x: c.rateLimit * 3, x2: c.machineId && c.hasMachinePass ? '' : tl(' once the machine login is set') })}</div></div>
        <Seg value={String(c.rateLimit)} opts={[['0', tl('Off')], ['300', '300'], ['600', '600'], ['1200', '1200']]} onPick={v => put({ rateLimit: +v })} />
      </div>
      <Line label={tl('Block scanners')} hint={tl('Bots probing for .env, .git, wp-admin or .php files: 3 in an hour and CrowdSec blocks the IP for a day{x}', { x: c.machineId && c.hasMachinePass ? '' : tl(' (needs the machine login)') })} on={c.banScanners} flip={() => put({ banScanners: !c.banScanners })} />
      <Line label={tl('Log failed sign-ins')} hint={tl('JSON lines for CrowdSec\'s garage parser, in a file the engine reads and on stdout: only the IP, the event and the time')} on={c.logAuth} flip={() => put({ logAuth: !c.logAuth })} />
      <LogFeed c={c} onLight={setLive} />
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', paddingTop: 14, borderTop: '1px solid var(--line)' }}>
        <button type="button" className="plain hov" onClick={test} style={{ boxSizing: 'content-box', height: 36, padding: '0 16px', borderRadius: 999, border: '1px solid var(--line2)', fontSize: 13, display: 'flex', alignItems: 'center' }}>{busy ? tl('Testing…') : tl('Test connection')}</button>
        {res && <span role={res.ok ? 'status' : 'alert'} style={{ fontSize: 12, color: res.ok ? 'var(--up)' : 'var(--down)' }}>{res.text}</span>}
      </div>
      <Blocklist store={store} c={c} nav={nav} put={put} />
    </div>
  );
}

type Decision = { id: number; value: string; scope: string; type: string; origin: string; reason: string; duration: string };
const FOR: [string, string][] = [['4h', '4 hours'], ['24h', '1 day'], ['168h', '1 week'], ['720h', '30 days'], ['8760h', '1 year']];

/** The IPs CrowdSec is blocking right now. Reading needs the bouncer key; changes need a machine login. */
function Blocklist({ store, c, nav, put }: { store: Store; c: CsCfg; nav: Nav; put: (p: { machineId?: string; machinePass?: string | null }) => Promise<boolean> }) {
  const [list, setList] = useState<Decision[] | null>(null), [err, setErr] = useState(''), [f, setF] = useState({ ip: '', duration: '24h', reason: '' }), [busy, setBusy] = useState(false);
  const load = async () => { const r = await store.api('GET', '/api/admin/crowdsec/decisions'); if (r.ok) { setList(r.json as unknown as Decision[]); setErr(''); } else setErr(r.json.error || tl('Couldn’t load the blocklist.')); };
  const ready = !!(c.lapiUrl && c.hasKey), canEdit = !!(c.machineId && c.hasMachinePass);
  useEffect(() => { if (ready) load(); }, [ready]);
  const add = async (e: React.FormEvent) => {
    e.preventDefault(); if (busy || !f.ip.trim()) return; setBusy(true);
    const r = await store.api('POST', '/api/admin/crowdsec/decisions', { ...f, ip: f.ip.trim() });
    setBusy(false); if (r.ok) { setF({ ...f, ip: '', reason: '' }); load(); } else setErr(r.json.error || tl('Couldn’t block it.'));
  };
  const remove = (d: Decision) => nav.ask({ title: tl('Unblock {value}?', { value: d.value }), body: tl('CrowdSec deletes this decision, so the address can reach Garage and your other bouncers again.'), label: tl('Unblock'), fn: async () => {
    const r = await store.api('DELETE', `/api/admin/crowdsec/decisions/${d.id}`, { ip: d.value }); if (r.ok) load(); else setErr(r.json.error || tl('Couldn’t unblock it.'));
  } });
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, paddingTop: 14, borderTop: '1px solid var(--line)' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div><div style={{ fontSize: 14 }}>{tl('Blocklist')}</div><div style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('Active local decisions. Community and imported lists aren\'t shown.')}</div></div>
        {ready && <button type="button" className="plain hov" onClick={load} style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('Refresh')}</button>}
      </div>
      {!ready ? <span style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('Add the LAPI URL and bouncer key to see it.')}</span>
        : list === null ? !err && <span style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('Loading…')}</span>
        : !list.length ? <span style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('Nothing is blocked right now.')}</span>
        : <div style={{ display: 'flex', flexDirection: 'column' }}>{list.map(d => (
          <div key={d.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 0', borderBottom: '1px solid var(--line)' }}>
            <div style={{ minWidth: 0, flex: 1 }}><div style={{ ...mono, overflowWrap: 'anywhere' }}>{d.value}</div><div style={{ fontSize: 12, color: 'var(--mut)', overflowWrap: 'anywhere' }}>{[d.type !== 'ban' && d.type, d.reason, d.origin, d.duration && `${d.duration} left`].filter(Boolean).join(' · ')}</div></div>
            {canEdit && <button type="button" className="plain ghost-del" style={{ fontSize: 12, color: 'var(--mut)' }} onClick={() => remove(d)}>{tl('Unblock')}</button>}
          </div>))}</div>}
      {err && <span role="alert" style={{ fontSize: 12, color: 'var(--down)' }}>{err}</span>}
      {canEdit && (
        <form onSubmit={add} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input aria-label={tl('IP address to block')} className="field" placeholder={tl('IP address')} value={f.ip} onChange={e => setF({ ...f, ip: e.target.value })} style={{ ...mono, flex: '1 1 160px', width: 'auto' }} />
          <input aria-label={tl('Reason')} className="field" placeholder={tl('Reason (optional)')} value={f.reason} onChange={e => setF({ ...f, reason: e.target.value })} style={{ flex: '1 1 160px', width: 'auto' }} />
          <select aria-label={tl('Block for')} className="field" value={f.duration} onChange={e => setF({ ...f, duration: e.target.value })} style={{ width: 'auto', flex: 'none', padding: '0 8px' }}>{FOR.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          <button type="submit" className="btn-p">{busy ? tl('Blocking…') : tl('Block')}</button>
        </form>)}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,280px),1fr))', gap: 12, alignItems: 'start' }}>
        <label style={lab}><span className="label">{tl('Machine ID')}</span><Field value={c.machineId} placeholder="garage" style={mono} onSave={v => put({ machineId: v.trim() })} /><span style={{ fontSize: 12, color: 'var(--mut)' }}>{c.machineAuto ? tl('Made by the Garage stack and kept in its shared volume. Fill these in only to use your own.') : tl('Needed to block and unblock. The bouncer key can only read.')}</span></label>
        <Secret label={tl('Machine password')} saved={c.hasMachinePass} ph={tl('cscli machines add garage --password …')} keep={tl('Kept on this server only, never shown again.')} onSave={v => put({ machinePass: v.trim() })}
          onRemove={() => nav.ask({ title: tl('Remove the machine password?'), body: tl('You can still see the blocklist, but not change it.'), label: tl('Remove'), fn: () => { put({ machinePass: null }); } })} />
      </div>
    </div>
  );
}
