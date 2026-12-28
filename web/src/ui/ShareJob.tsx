// Share with a mechanic: a read-only copy of one job, at a link or as a file.
import { useEffect, useState } from 'react';
import { type CardForm, track } from '../lib/actions.ts';
import type { Calc, Vehicle } from '../lib/model.ts';
import { dataUrl } from '../lib/files.ts';
import { jobHTML, type JobShareOpts, jobSources, JS0 } from '../lib/jobshare.ts';
import type { Store } from '../lib/store.ts';
import { tl, tx } from '../lib/i18n.ts';
import { Toggle } from '../screens/Settings.tsx';
import { Modal } from './Dialog.tsx';
import { Icon } from './icons.tsx';
import { fileSlug, handOver, ShareLinks, useShareLinks } from './ShareLinks.tsx';

const MAX_MEDIA = 70 * 1024 * 1024; // the server takes a 100 MB page, and files grow by a third when put inside one

export function ShareJob({ calc, car, store, form: f, me, from, onClose }: { calc: Calc; car: Vehicle; store: Store; form: CardForm; me: string; from: string; onClose: () => void }) {
  const [o, setO] = useState<JobShareOpts>(JS0), [note, setNote] = useState(''), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  // Escape closes only this, not the job under it.
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); onClose(); } }; window.addEventListener('keydown', h, true); return () => window.removeEventListener('keydown', h, true); }, [onClose]);
  const links = useShareLinks({ calc, car, store, me, task: f.id, setMsg }), n = jobSources(f).length;
  const build = async () => {
    const inline: Record<string, string> = {}; let size = 0, left = 0;
    for (const src of o.media ? jobSources(f) : []) {
      const r = await fetch(src, { credentials: 'same-origin' }).catch(() => null);
      if (!r?.ok || size + +(r.headers.get('content-length') || 0) > MAX_MEDIA) { left++; r?.body?.cancel().catch(() => {}); continue; }
      const b = await r.blob().catch(() => null);
      if (!b || size + b.size > MAX_MEDIA) { left++; continue; }
      size += b.size; inline[src] = await dataUrl(b);
    }
    return { html: jobHTML(calc, car, f, o, { from, note }, inline), left: left ? ' ' + tl('Left out because they were too big or couldn’t be read: {n}.', { n: left }) : '' };
  };
  const go = async (mode: 'link' | 'open' | 'download') => {
    if (busy) return; setBusy(true); setMsg(tl('Gathering photos and files…'));
    try {
      const { html, left } = await build();
      if (mode === 'link') { if (await links.make(html, tx('shared the job {title} by link', { title: f.title }))) setMsg(tl('Link made. Anyone with it can read this job until you turn it off. They can’t change anything.') + left); }
      else { setMsg(handOver(html, `${fileSlug(f.title)}.html`, mode) + left); store.update(g2 => track(g2, me, car.id, tx('exported the job {title}', { title: f.title }))); }
    } catch { setMsg(tl('That didn’t work. Try again.')); }
    setBusy(false);
  };
  const row = (k: keyof JobShareOpts, label: string, hint: string) => (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '10px 0', borderTop: '1px solid var(--line)' }}>
      <span style={{ minWidth: 0 }}><span style={{ display: 'block', fontSize: 14 }}>{label}</span><span style={{ display: 'block', fontSize: 12, color: 'var(--mut)' }}>{hint}</span></span>
      <Toggle on={o[k]} label={label} onClick={() => setO({ ...o, [k]: !o[k] })} />
    </div>
  );
  return (
    <Modal title={tl('Share with a mechanic')} sub={tl('A read-only copy of this job: what’s wrong, the summary, notes, steps and parts. They don’t need an account.')} width={560} onClose={onClose}>
      <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><span className="label">{tl('Message to the mechanic')}</span><textarea className="field" placeholder={tl('What you’d like them to do, or the advice you’re after')} value={note} onChange={e => setNote(e.target.value)} style={{ height: 'auto', minHeight: 80, padding: '10px 12px', resize: 'vertical' }} /></label>
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        {row('ids', tl('VIN and rego'), tl('Helps them order the right parts'))}
        {n > 0 && row('media', tl('Photos and files'), tl('{n} on this job. Receipts can show prices and your address.', { n }))}
        {row('costs', tl('Costs'), tl('What you’ve paid for parts and labour'))}
      </div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        {links.canShare && <button type="button" className="btn-p" disabled={busy} onClick={() => go('link')}><Icon n="link" s={15} />{tl('Make a link')}</button>}
        <button type="button" className="btn" disabled={busy} onClick={() => go('open')}>{tl('Open to print')}</button>
        <button type="button" className="btn" disabled={busy} onClick={() => go('download')}>{tl('Download .html')}</button>
      </div>
      {msg && <span role="status" style={{ fontSize: 13, color: 'var(--mut)' }}>{msg}</span>}
      <ShareLinks s={links} calc={calc} car={car} store={store} me={me} setMsg={setMsg} offText={() => tx('turned off a shared link to the job {title}', { title: f.title })} qrHint={tl('Let the mechanic scan it to open the job on their phone.')} qrName={fileSlug(f.title)} />
    </Modal>
  );
}
