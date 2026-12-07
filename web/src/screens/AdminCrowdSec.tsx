// Admin settings → CrowdSec (#49): the bouncer that blocks banned IPs, and the sign-in failure log CrowdSec reads.
import { useEffect, useState } from 'react';
import type { Nav } from '../App.tsx';
import type { CsCfg, Garage } from '../lib/model.ts';
import type { Store } from '../lib/store.ts';
import { card, Field, Head, lab, Line, Locked, mono, Secret } from './AdminMail.tsx';
import { Seg } from './Settings.tsx';

export const CS0: CsCfg = { enabled: true, lapiUrl: '', proxies: '', failure: 'pass', logAuth: false, banAfter: 10, rateLimit: 600, banScanners: true, turnstileSite: '', hasTurnstileSecret: false, hasKey: false, machineId: '', hasMachinePass: false };
export const csStatus = (g: Garage): [string, string] => { const c = { ...CS0, ...g.crowdsec }; return c.fail2ban || !c.enabled || (!c.lapiUrl && !c.hasKey) ? ['Off', '#8d9099'] : c.lapiUrl && c.hasKey ? ['On', '#3fcf8e'] : ['Needs setup', '#e8b04b']; };

type SecurityProps = { store: Store; g: Garage; nav: Nav };
type SaveSecurity = (patch: Partial<CsCfg> & { key?: string | null; machinePass?: string | null; turnstileSecret?: string | null }) => Promise<boolean>;

export function SecurityTab(props: SecurityProps) {
  const active = props.g.crowdsec?.fail2ban ? 'fail2ban' : 'crowdsec';
  const [provider, setProvider] = useState<'crowdsec' | 'fail2ban'>(active);
  return <>
    <div style={card}>
      <div className="card-t">Security</div>
      <Seg value={provider} opts={[['crowdsec', 'CrowdSec'], ['fail2ban', 'Fail2Ban']]} onPick={setProvider} />
    </div>
    {provider === 'fail2ban' ? <Fail2BanTab {...props} /> : <CrowdSecTab {...props} />}
  </>;
}

function TrustedProxies({ g, c, put }: { g: Garage; c: CsCfg; put: SaveSecurity }) {
  const locked = g.envLocked?.includes('CROWDSEC_TRUSTED_PROXIES');
  return (
      <label style={{ ...lab, opacity: locked ? 0.55 : 1 }}><span className="label">Trusted proxies</span><Field disabled={locked} value={c.proxies} placeholder="Only if Garage sits behind a reverse proxy, e.g. 172.18.0.2" style={mono} onSave={v => put({ proxies: v })} />
        <span style={{ fontSize: 12, color: 'var(--mut)', lineHeight: 1.45 }}>Exact proxy IPs, comma separated. Garage reads X-Forwarded-For only from these, so never list an address anyone else can connect from.</span></label>
  );
}

function CaptchaSettings({ g, c, nav, put, fail2ban = false }: SecurityPropsForFields) {
  const siteLocked = g.envLocked?.includes('TURNSTILE_SITE_KEY');
  const secretLocked = g.envLocked?.includes('TURNSTILE_SECRET_KEY');
  return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, paddingTop: 14, borderTop: '1px solid var(--line)' }}>
        <div><div style={{ fontSize: 14 }}>Captcha before a ban (Cloudflare Turnstile)</div><div style={{ fontSize: 12, color: 'var(--mut)', lineHeight: 1.45 }}>{c.turnstileSite && c.hasTurnstileSecret ? fail2ban ? 'On for Fail2Ban. After a captcha, the client can retry sign-in. Another failed sign-in restores the block.' : 'On. The first time an IP would be blocked in a day, it gets a Turnstile check instead; passing clears its count. A second time, or no answer, is the block. CrowdSec captcha decisions use it too.' : 'Optional. Add a widget in Cloudflare → Turnstile for your Garage address and paste its keys here, so a person who mistypes their PIN gets a captcha instead of a block.'}</div></div>
        <Locked g={g} re={/^TURNSTILE_(SITE|SECRET)_KEY$/} />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,280px),1fr))', gap: 12, alignItems: 'start' }}>
          <label style={{ ...lab, opacity: siteLocked ? 0.55 : 1 }}><span className="label">Site key</span><Field disabled={siteLocked} value={c.turnstileSite} placeholder="0x4AAAAAAA…" style={mono} onSave={v => put({ turnstileSite: v.trim() })} /></label>
          <div style={{ opacity: secretLocked ? 0.55 : 1 }}><Secret disabled={secretLocked} label="Secret key" saved={c.hasTurnstileSecret} ph="0x4AAAAAAA…" keep="Kept on this server only, never shown again." onSave={v => put({ turnstileSecret: v.trim() })}
            onRemove={() => nav.ask({ title: 'Remove the Turnstile secret key?', body: 'IPs go straight to a block again, without a captcha first.', label: 'Remove key', fn: () => { put({ turnstileSecret: null }); } })} /></div>
        </div>
      </div>
  );
}

type SecurityPropsForFields = { g: Garage; c: CsCfg; nav: Nav; put: SaveSecurity; fail2ban?: boolean };

function Fail2BanTab({ store, g, nav }: SecurityProps) {
  const c = { ...CS0, ...g.crowdsec };
  const [error, setError] = useState('');
  const put: SaveSecurity = async patch => {
    const result = await store.api('PUT', '/api/admin/crowdsec', patch);
    setError(result.ok ? '' : result.json.error || 'Couldn’t save.');
    return result.ok;
  };
  const rateLocked = g.envLocked?.includes('CROWDSEC_RATE_LIMIT');
  return (
    <div style={card}>
      <Head title="Fail2Ban" st={c.fail2ban ? ['Configured', '#3fcf8e'] : ['Off', '#8d9099']}
        hint={c.fail2ban ? 'The Fail2Ban stack is selected for this deployment.' : 'Deploy Garage with compose-fail2ban.yaml to activate Fail2Ban.'} />
      <div style={{ fontSize: 13 }}>Bundled jail defaults to 10 failed sign-ins within 15 minutes and a 24-hour ban. The sidecar’s jail configuration controls these values.</div>
      <Locked g={g} re={/^CROWDSEC_(TRUSTED_PROXIES|RATE_LIMIT)$/} />
      <TrustedProxies g={g} c={c} put={put} />
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', opacity: rateLocked ? 0.55 : 1 }}>
        <div><div style={{ fontSize: 14 }}>Requests per IP, each minute</div><div style={{ fontSize: 12, color: 'var(--mut)' }}>Garage applies this limit independently of Fail2Ban.</div></div>
        {rateLocked ? <span>{c.rateLimit || 'Off'}</span> : <Seg value={String(c.rateLimit)} opts={[['0', 'Off'], ['300', '300'], ['600', '600'], ['1200', '1200']]} onPick={v => put({ rateLimit: +v })} />}
      </div>
      <CaptchaSettings g={g} c={c} nav={nav} put={put} fail2ban />
      {error && <span role="alert" style={{ fontSize: 12, color: 'var(--down)' }}>{error}</span>}
    </div>
  );
}

export function CrowdSecTab({ store, g, nav }: SecurityProps) {
  const c = { ...CS0, ...g.crowdsec };
  const outageHint = {
    pass: 'Requests are let through until CrowdSec answers again.',
    ban: 'Everyone is blocked, you included, until CrowdSec answers again.',
    captcha: 'Clients must pass Turnstile once per day during an outage. Without both keys, access is blocked.',
  };
  const [res, setRes] = useState<{ ok: boolean; text: string } | null>(null), [busy, setBusy] = useState(false);
  const put: SaveSecurity = async p => { setRes(null); const r = await store.api('PUT', '/api/admin/crowdsec', p); if (!r.ok) setRes({ ok: false, text: r.json.error || 'Couldn’t save.' }); return r.ok; };
  const test = async () => {
    if (busy) return; setBusy(true); setRes(null);
    const r = await store.api('POST', '/api/admin/crowdsec/test');
    setBusy(false); setRes(r.ok ? { ok: true, text: 'Connected · CrowdSec accepted the bouncer key.' } : { ok: false, text: r.json.error || 'Couldn’t reach CrowdSec.' });
  };
  return (
    <div style={card}>
      <Head title="CrowdSec" hint={c.fail2ban ? "This deployment uses the Fail2Ban stack. CrowdSec settings apply when Garage runs with CrowdSec." : "Blocks IP addresses your CrowdSec Security Engine has banned and logs failed sign-ins for it to act on."} st={csStatus(g)} />
      <Locked g={g} re={/^CROWDSEC_/} />
      <Line label="Block banned IPs" hint="Every request is checked against CrowdSec's live decisions (cached for a second)" on={c.enabled} flip={() => put({ enabled: !c.enabled })} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,280px),1fr))', gap: 12, alignItems: 'start' }}>
        <label style={lab}><span className="label">LAPI URL</span><Field value={c.lapiUrl} placeholder="http://crowdsec:8080" style={mono} onSave={v => put({ lapiUrl: v.trim() })} /><span style={{ fontSize: 12, color: 'var(--mut)' }}>Use TLS or a trusted private network.</span></label>
        <Secret label="Bouncer key" saved={c.hasKey} ph="cscli bouncers add garage" keep="Kept on this server only, never shown again." onSave={v => put({ key: v.trim() })}
          onRemove={() => nav.ask({ title: 'Remove the bouncer key?', body: 'Garage stops checking CrowdSec until you add it again.', label: 'Remove key', fn: () => { put({ key: null }); } })} />
      </div>
      <TrustedProxies g={g} c={c} put={put} />
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingTop: 14, borderTop: '1px solid var(--line)', flexWrap: 'wrap' }}>
        <div style={{ minWidth: 0, flex: '1 1 260px' }}><div style={{ fontSize: 14 }}>If CrowdSec can't be reached</div><div style={{ fontSize: 12, color: c.failure === 'pass' ? 'var(--mut)' : 'var(--warn)' }}>{outageHint[c.failure]}</div></div>
        <Seg value={c.failure} opts={[['pass', 'Let through'], ['captcha', 'Captcha all'], ['ban', 'Block']]} onPick={v => put({ failure: v })} />
      </div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingTop: 14, borderTop: '1px solid var(--line)', flexWrap: 'wrap' }}>
        <div style={{ minWidth: 0, flex: '1 1 260px' }}><div style={{ fontSize: 14 }}>Block an IP after failed sign-ins</div><div style={{ fontSize: 12, color: c.banAfter && !(c.machineId && c.hasMachinePass) ? 'var(--warn)' : 'var(--mut)' }}>{!c.banAfter ? 'Off. Wrong PINs only lock the profile for a while.' : c.machineId && c.hasMachinePass ? `Wrong PINs, codes or passkeys from one IP, ${c.banAfter} with no 15-minute break: CrowdSec blocks it for a day. Trusted proxies and this machine are never blocked.` : 'Needs the machine ID and password below.'}</div></div>
        <Seg value={String(c.banAfter)} opts={[['0', 'Off'], ['5', '5'], ['10', '10'], ['20', '20']]} onPick={v => put({ banAfter: +v })} />
      </div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingTop: 14, borderTop: '1px solid var(--line)', flexWrap: 'wrap' }}>
        <div style={{ minWidth: 0, flex: '1 1 260px' }}><div style={{ fontSize: 14 }}>Requests per IP, each minute</div><div style={{ fontSize: 12, color: 'var(--mut)' }}>{!c.rateLimit ? 'Off. Any IP can send as many requests as it likes.' : `Past ${c.rateLimit} an IP waits a minute (works without CrowdSec). Past ${c.rateLimit * 3}, CrowdSec blocks it for 4 hours${c.machineId && c.hasMachinePass ? '' : ' once the machine login is set'}.`}</div></div>
        <Seg value={String(c.rateLimit)} opts={[['0', 'Off'], ['300', '300'], ['600', '600'], ['1200', '1200']]} onPick={v => put({ rateLimit: +v })} />
      </div>
      <Line label="Block scanners" hint={`Bots probing for .env, .git, wp-admin or .php files: 3 in an hour and CrowdSec blocks the IP for a day${c.machineId && c.hasMachinePass ? '' : ' (needs the machine login)'}`} on={c.banScanners} flip={() => put({ banScanners: !c.banScanners })} />
      <CaptchaSettings g={g} c={c} nav={nav} put={put} />
      <Line label="Log failed sign-ins" hint="JSON lines on stdout for CrowdSec's garage parser: only the IP, the event and the time" on={c.logAuth} flip={() => put({ logAuth: !c.logAuth })} />
      <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', paddingTop: 14, borderTop: '1px solid var(--line)' }}>
        <button type="button" className="plain hov" onClick={test} style={{ boxSizing: 'content-box', height: 36, padding: '0 16px', borderRadius: 999, border: '1px solid var(--line2)', fontSize: 13, display: 'flex', alignItems: 'center' }}>{busy ? 'Testing…' : 'Test connection'}</button>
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
  const load = async () => { const r = await store.api('GET', '/api/admin/crowdsec/decisions'); if (r.ok) { setList(r.json as unknown as Decision[]); setErr(''); } else setErr(r.json.error || 'Couldn’t load the blocklist.'); };
  const ready = !!(c.lapiUrl && c.hasKey), canEdit = !!(c.machineId && c.hasMachinePass);
  useEffect(() => { if (ready) load(); }, [ready]);
  const add = async (e: React.FormEvent) => {
    e.preventDefault(); if (busy || !f.ip.trim()) return; setBusy(true);
    const r = await store.api('POST', '/api/admin/crowdsec/decisions', { ...f, ip: f.ip.trim() });
    setBusy(false); if (r.ok) { setF({ ...f, ip: '', reason: '' }); load(); } else setErr(r.json.error || 'Couldn’t block it.');
  };
  const remove = (d: Decision) => nav.ask({ title: `Unblock ${d.value}?`, body: 'CrowdSec deletes this decision, so the address can reach Garage and your other bouncers again.', label: 'Unblock', fn: async () => {
    const r = await store.api('DELETE', `/api/admin/crowdsec/decisions/${d.id}`, { ip: d.value }); if (r.ok) load(); else setErr(r.json.error || 'Couldn’t unblock it.');
  } });
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, paddingTop: 14, borderTop: '1px solid var(--line)' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div><div style={{ fontSize: 14 }}>Blocklist</div><div style={{ fontSize: 12, color: 'var(--mut)' }}>Active local decisions. Community and imported lists aren't shown.</div></div>
        {ready && <button type="button" className="plain hov" onClick={load} style={{ fontSize: 12, color: 'var(--mut)' }}>Refresh</button>}
      </div>
      {!ready ? <span style={{ fontSize: 12, color: 'var(--mut)' }}>Add the LAPI URL and bouncer key to see it.</span>
        : list === null ? !err && <span style={{ fontSize: 12, color: 'var(--mut)' }}>Loading…</span>
        : !list.length ? <span style={{ fontSize: 12, color: 'var(--mut)' }}>Nothing is blocked right now.</span>
        : <div style={{ display: 'flex', flexDirection: 'column' }}>{list.map(d => (
          <div key={d.id} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 0', borderBottom: '1px solid var(--line)' }}>
            <div style={{ minWidth: 0, flex: 1 }}><div style={{ ...mono, overflowWrap: 'anywhere' }}>{d.value}</div><div style={{ fontSize: 12, color: 'var(--mut)', overflowWrap: 'anywhere' }}>{[d.type !== 'ban' && d.type, d.reason, d.origin, d.duration && `${d.duration} left`].filter(Boolean).join(' · ')}</div></div>
            {canEdit && <button type="button" className="plain ghost-del" style={{ fontSize: 12, color: 'var(--mut)' }} onClick={() => remove(d)}>Unblock</button>}
          </div>))}</div>}
      {err && <span role="alert" style={{ fontSize: 12, color: 'var(--down)' }}>{err}</span>}
      {canEdit && (
        <form onSubmit={add} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <input aria-label="IP address to block" className="field" placeholder="IP address" value={f.ip} onChange={e => setF({ ...f, ip: e.target.value })} style={{ ...mono, flex: '1 1 160px', width: 'auto' }} />
          <input aria-label="Reason" className="field" placeholder="Reason (optional)" value={f.reason} onChange={e => setF({ ...f, reason: e.target.value })} style={{ flex: '1 1 160px', width: 'auto' }} />
          <select aria-label="Block for" className="field" value={f.duration} onChange={e => setF({ ...f, duration: e.target.value })} style={{ width: 'auto', flex: 'none', padding: '0 8px' }}>{FOR.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          <button type="submit" className="btn-p">{busy ? 'Blocking…' : 'Block'}</button>
        </form>)}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,280px),1fr))', gap: 12, alignItems: 'start' }}>
        <label style={lab}><span className="label">Machine ID</span><Field value={c.machineId} placeholder="garage" style={mono} onSave={v => put({ machineId: v.trim() })} /><span style={{ fontSize: 12, color: 'var(--mut)' }}>Needed to block and unblock. The bouncer key can only read.</span></label>
        <Secret label="Machine password" saved={c.hasMachinePass} ph="cscli machines add garage --password …" keep="Kept on this server only, never shown again." onSave={v => put({ machinePass: v.trim() })}
          onRemove={() => nav.ask({ title: 'Remove the machine password?', body: 'You can still see the blocklist, but not change it.', label: 'Remove', fn: () => { put({ machinePass: null }); } })} />
      </div>
    </div>
  );
}
