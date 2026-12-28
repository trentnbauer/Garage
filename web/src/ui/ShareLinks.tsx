// Share links: a snapshot page anyone with the link (or its QR code) can open, until it's turned off. Used by Export paperwork and Share with a mechanic.
import { useEffect, useState } from 'react';
import { track } from '../lib/actions.ts';
import { type Calc, fdate, type Vehicle } from '../lib/model.ts';
import { tasks } from '../lib/mentions.ts';
import { DEMO, type Store } from '../lib/store.ts';
import { tl } from '../lib/i18n.ts';
import qrcode from 'qrcode-generator';

const qrUrl = (text: string) => { const q = qrcode(0, 'M'); q.addData(text); q.make(); return q.createDataURL(6, 4); };
type Share = { token: string; vid: string; at: string; by: string; size: number; task?: string };
export const fileSlug = (s: string) => s.replace(/[^\w-]+/g, '-');

/** Open the page in a new tab, or download it. Returns what happened, to show. */
export function handOver(html: string, fname: string, mode: 'open' | 'download'): string {
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
  if (mode === 'open') { const w = window.open(url, '_blank'); if (w) { setTimeout(() => URL.revokeObjectURL(url), 60000); return tl('Opened in a new tab — use Print / Save as PDF there.'); } }
  const a = document.createElement('a'); a.href = url; a.download = fname; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
  return mode === 'open' ? tl('Pop-ups are blocked here, so it downloaded instead: {fname}. Open it and print to PDF.', { fname }) : tl('Downloaded {fname}', { fname });
}

/** task: only that job's links, and new ones belong to it. Without it, every link for the car. */
export function useShareLinks({ calc, car, store, me, task, setMsg }: { calc: Calc; car: Vehicle; store: Store; me: string; task?: string; setMsg: (m: string) => void }) {
  const g = calc.g, canShare = !DEMO && g.users.find(u => u.id === me)?.role !== 'viewer';
  const [shares, setShares] = useState<Share[]>([]), [qr, setQr] = useState(''), [copied, setCopied] = useState('');
  const base = (g.tunnel?.appUrl || location.origin).replace(/\/+$/, ''), link = (t: string) => `${base}/p/${t}`;
  const load = () => fetch('/api/shares', { credentials: 'same-origin' }).then(r => (r.ok ? r.json() : { shares: [] })).then(d => setShares((d.shares as Share[]).filter(x => x.vid === car.id && (!task || x.task === task)))).catch(() => {});
  useEffect(() => { if (!DEMO) load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  /** Store the page and show its link. False when it failed, with the reason shown. */
  const make = async (html: string, logText: string) => {
    const r = await fetch(`/api/shares?vid=${encodeURIComponent(car.id)}${task ? '&task=' + encodeURIComponent(task) : ''}`, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'text/html' }, body: html }).catch(() => null);
    const d = r ? await r.json().catch(() => ({})) : {};
    if (!r?.ok || !d.token) { setMsg(d.error || tl('The link couldn’t be made. Check your connection and try again.')); return false; }
    store.update(g2 => track(g2, me, car.id, logText));
    setQr(d.token); load();
    return true;
  };
  return { canShare, make, shares, qr, setQr, copied, setCopied, link, load };
}

export function ShareLinks({ s, calc, car, store, me, setMsg, offText, qrHint, qrName }: { s: ReturnType<typeof useShareLinks>; calc: Calc; car: Vehicle; store: Store; me: string; setMsg: (m: string) => void; offText: (jobTitle?: string) => string; qrHint: string; qrName: string }) {
  const { canShare, shares, qr, setQr, copied, setCopied, link, load } = s, g = calc.g;
  if (!shares.length) return null;
  const jobTitle = (x: Share) => (x.task ? tasks(g).find(t => t.task.id === x.task)?.task.title || tl('a deleted job') : undefined);
  const unshare = async (x: Share) => {
    const r = await fetch(`/api/shares/${x.token}`, { method: 'DELETE', credentials: 'same-origin' }).catch(() => null);
    if (!r?.ok) { setMsg(tl('That link couldn’t be turned off. Try again.')); return; }
    store.update(g2 => track(g2, me, car.id, offText(jobTitle(x))));
    if (qr === x.token) setQr('');
    setMsg(tl('Link turned off. Anyone who opens it now sees that it’s gone.')); load();
  };
  const noCopy = () => setMsg(tl('Copy didn’t work here. Select the link and copy it.'));
  const copy = (t: string) => (navigator.clipboard ? navigator.clipboard.writeText(link(t)).then(() => { setCopied(t); setTimeout(() => setCopied(''), 2000); }, noCopy) : noCopy());
  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 'none' }}>
      <span className="label" style={{ marginBottom: 4 }}>{tl('Shared links')}</span>
      {shares.map(x => <div key={x.token} style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '10px 0', borderTop: '1px solid var(--line)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ flex: '1 1 220px', minWidth: 0, display: 'flex', flexDirection: 'column' }}>
            <a href={link(x.token)} target="_blank" rel="noreferrer" className="mono" style={{ fontSize: 12, color: 'var(--acc)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{link(x.token)}</a>
            <span style={{ fontSize: 12, color: 'var(--mut)' }}>{x.task ? tl('Job: {title} · ', { title: jobTitle(x)! }) : ''}{tl('Made {fdate}', { fdate: fdate(x.at.slice(0, 10)) })}{x.by !== me ? ` by ${g.users.find(u => u.id === x.by)?.name || 'someone'}` : ''} {tl('· a snapshot: share again after changes')}</span>
          </span>
          {'share' in navigator && <button type="button" className="btn-p" onClick={() => { navigator.share({ url: link(x.token) }).catch(() => {}); }} style={{ height: 36, padding: '0 14px', fontSize: 13 }}>{tl('Send')}</button>}
          <button type="button" className="btn" onClick={() => copy(x.token)} style={{ height: 36, padding: '0 14px', fontSize: 13 }}>{copied === x.token ? tl('Copied') : tl('Copy')}</button>
          <button type="button" className="btn" aria-expanded={qr === x.token} onClick={() => setQr(qr === x.token ? '' : x.token)} style={{ height: 36, padding: '0 14px', fontSize: 13 }}>{tl('QR code')}</button>
          {canShare && <button type="button" className="plain" onClick={() => unshare(x)} style={{ height: 36, padding: '0 14px', borderRadius: 999, background: 'color-mix(in srgb, var(--down) 14%, transparent)', color: 'var(--down)', fontSize: 13, fontWeight: 600 }}>{tl('Turn off')}</button>}
        </div>
        {qr === x.token && <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
          <img src={qrUrl(link(x.token))} alt={tl('QR code that opens the shared page')} width={168} height={168} style={{ borderRadius: 10, imageRendering: 'pixelated', background: '#fff' }} />
          <span style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12, color: 'var(--mut)', maxWidth: 260 }}>
            {qrHint}
            <a className="btn" href={qrUrl(link(x.token))} download={`${qrName}-qr.gif`} style={{ alignSelf: 'flex-start', height: 36, padding: '0 14px', fontSize: 13, display: 'flex', alignItems: 'center' }}>{tl('Download QR')}</a>
          </span>
        </div>}
      </div>)}
    </div>
  );
}
