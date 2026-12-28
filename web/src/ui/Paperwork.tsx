// Export paperwork: choose what goes in the handover pack, then open it (print to PDF), download it, or share it by link and QR code.
import { useEffect, useState } from 'react';
import { track } from '../lib/actions.ts';
import { type Calc, fdate, type Vehicle } from '../lib/model.ts';
import { aiData } from '../lib/ai.ts';
import { packHTML, packSources, PW0, type PackOpts } from '../lib/pack.ts';
import type { Store } from '../lib/store.ts';
import { fileSlug, handOver, ShareLinks, useShareLinks } from './ShareLinks.tsx';
import { Icon } from './icons.tsx';
import { inLang, lang, LANGS, localeFor, tl, tx } from '../lib/i18n.ts';

const dataUrl = (b: Blob) => new Promise<string>(ok => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => ok(''); r.readAsDataURL(b); });
const Switch = ({ on }: { on: boolean }) => <span style={{ width: 44, height: 26, borderRadius: 999, flex: 'none', position: 'relative', background: on ? 'var(--acc)' : 'var(--line2)' }}><span style={{ position: 'absolute', top: 3, left: on ? 21 : 3, width: 20, height: 20, borderRadius: '50%', background: on ? 'var(--accfg)' : '#fff', boxShadow: '0 1px 2px rgba(0,0,0,.3)', transition: 'left .15s' }} /></span>;

export function Paperwork({ calc, car, store, seller0, me, onClose }: { calc: Calc; car: Vehicle; store: Store; seller0: string; me: string; onClose: () => void }) {
  const g = calc.g;
  const [pl, setPl] = useState(lang()); // the pack's language: a buyer may not read the seller's
  const [o, setO] = useState<PackOpts>(PW0), [seller, setSeller] = useState(seller0), [note, setNote] = useState(''), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); }; window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, [onClose]);
  const recs = g.records.filter(r => r.vid === car.id), n = (ts: string[]) => recs.filter(r => ts.includes(r.type)).length;
  const b = g.boards[car.id], openN = b ? b.backlog.length + b.parts.length + b.progress.length : 0, remN = g.reminders.filter(r => r.vid === car.id && !r.manual && !r.done).length;
  const photoN = b ? Object.values(b).flat().reduce((a, c) => a + (c.photos || []).length, 0) : 0, fileN = recs.reduce((a, r) => a + (r.files || []).length, 0) + photoN;
  const sections: [keyof PackOpts, string, string][] = [
    ['details', tl('Vehicle details'), tl('VIN, rego, engine')], ['specs', tl('Specs'), tl('Torque settings, fluids, tyres, part numbers')], ['docs', tl('Car documents'), `${(car.docs || []).length} uploaded — rego, roadworthy, purchase`],
    ['history', tl('Service & repair history'), `${n(['Service', 'Repair', 'Other'])} entries`], ['inspections', tl('Inspections & MOT'), tl('{n} results, with their checklists', { n: n(['Inspection']) })], ['mods', tl('Modifications'), `${n(['Upgrade'])} updates / modifications`],
    ['schedule', tl('Maintenance schedule'), tl('{remN} upcoming reminders, so the next owner knows what\'s due', { remN })], ['rego', tl('Registration'), car.regoExpiry ? `Expires ${fdate(car.regoExpiry)}` : `${n(['Registration'])} entries`],
    ['files', tl('Receipts & attachments'), fileN ? tl('{fileN} file{x}, embedded in the pack', { fileN, x: fileN === 1 ? "" : "s" }) : tl('None yet — open an entry in Service history to attach receipts')],
    ['issues', tl('Known open issues'), openN ? tl('{openN} open tasks on To-do. Disclosing them protects you as the seller.', { openN }) : tl('Nothing open on the board')], ['fuel', tl('Fuel log'), tl('{n} fill-ups and average economy', { n: n(['Fuel']) })], ['notes', tl('Owner\'s notes'), tl('Your free-form notes for this car')],
  ];
  const privacy: [keyof PackOpts, string, string][] = [['costs', tl('Show costs'), tl('The price of each entry and the total spent')], ['who', tl('Show who did the work'), tl('Owner (DIY) or workshop on each entry')], ['private', tl('Purchase & insurance details'), tl('Purchase price, insurer and policy number. Usually left out.')]];
  const row = ([k, label, hint]: [keyof PackOpts, string, string]) => (
    <button key={k} type="button" role="switch" aria-checked={o[k]} className="plain" onClick={() => { setO({ ...o, [k]: !o[k] }); setMsg(''); }} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '10px 0', borderTop: '1px solid var(--line)' }}>
      <span style={{ minWidth: 0 }}><span style={{ display: 'block', fontSize: 14 }}>{label}</span><span style={{ display: 'block', fontSize: 12, color: 'var(--mut)' }}>{hint}</span></span><Switch on={o[k]} />
    </button>
  );

  // Write with AI: a short history summary for the buyer, put in the note to edit before exporting.
  const [aiBusy, setAiBusy] = useState(false);
  const summarise = async () => {
    if (aiBusy) return; setAiBusy(true); setMsg('');
    const hist = aiData(calc, car.id, 'history'), open = b ? [...b.backlog, ...b.parts, ...b.progress].map(t => '- ' + t.title).join('\n') : '';
    const r = await store.ai({ temperature: 0.3, prompt: `Write a short summary of this car's maintenance history for the next owner: what has been done, when the major jobs were last done, and how it has been looked after. Four or five plain sentences, no lists or headings, no sales talk. Use only the records below; never add work or figures that aren't in them.\n\nCar: ${car.year} ${car.make} ${car.model}${car.engine ? ', ' + car.engine : ''}\n\n--- SERVICE HISTORY (newest first) ---\n${hist || 'None recorded'}\n--- END ---` + (o.issues && open ? `\n\n--- KNOWN OPEN ISSUES ---\n${open}\n--- END ---\nMention the open issues plainly in one sentence.` : '') });
    setAiBusy(false);
    if (r.error || !r.text?.trim()) { setMsg(r.error || tl('The AI didn’t write anything. Try again.')); return; }
    setNote(n => r.text!.trim() + (n.trim() ? '\n\n' + n.trim() : ''));
  };
  // Fetch every stored file the pack shows and inline it, so the pack works offline (and on a shared link, which reaches nothing else).
  const build = async () => {
    const inline: Record<string, string> = {};
    for (const src of packSources(calc, car, o)) { const r = await fetch(src, { credentials: 'same-origin' }).catch(() => null); if (r?.ok) inline[src] = await dataUrl(await r.blob()); }
    return inLang(pl, localeFor(pl), () => packHTML(calc, car, o, { seller, note }, inline));
  };
  // Share by link: a snapshot of the pack anyone with the link (or the QR code) can open, until it's turned off.
  const links = useShareLinks({ calc, car, store, me, setMsg }), { canShare } = links, slug = fileSlug(car.nickname || car.model || 'car');
  const share = async () => {
    if (busy) return; setBusy(true); setMsg(tl('Gathering receipts and photos…'));
    const html = await build();
    setMsg(tl('Uploading the pack…'));
    if (await links.make(html, tx('shared the paperwork pack by link'))) setMsg(tl('Link made. Anyone with it, or the QR code, can open this pack until you turn it off.'));
    setBusy(false);
  };
  const out = async (mode: 'open' | 'download') => {
    if (busy) return; setBusy(true); setMsg(tl('Gathering receipts and photos…'));
    const html = await build();
    store.update(g2 => track(g2, me, car.id, mode === 'open' ? tx('opened the paperwork pack') : tx('exported the paperwork pack')));
    setBusy(false);
    setMsg(handOver(html, `${slug}-paperwork-${calc.TODAY}.html`, mode));
  };

  return (
    <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 55, background: 'rgba(0,0,0,.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div role="dialog" aria-modal="true" aria-label={tl('Export paperwork')} onClick={e => e.stopPropagation()} style={{ width: 'min(620px,100%)', maxHeight: '90vh', overflow: 'auto', background: 'var(--card)', border: '1px solid var(--line2)', borderRadius: 22, padding: 22, display: 'flex', flexDirection: 'column', gap: 16, boxShadow: 'var(--shadow)' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}><span style={{ fontFamily: 'var(--serif)', fontWeight: 600, fontSize: 24 }}>{tl('Export paperwork')}</span><span style={{ fontSize: 13, color: 'var(--mut)', lineHeight: 1.45 }}>{tl('A handover pack for the {year} {make} {model}: everything the next owner needs, in one file you can print or save as PDF.', { year: car.year, make: car.make, model: car.model })}</span></div>
          <button type="button" className="plain icon-btn" onClick={onClose} title={tl('Close')} aria-label={tl('Close')}><Icon n="x" /></button>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', flex: 'none' }}><span className="label" style={{ marginBottom: 4 }}>{tl('Include')}</span>{sections.map(row)}</div>
        <div style={{ display: 'flex', flexDirection: 'column', flex: 'none' }}><span className="label" style={{ marginBottom: 4 }}>{tl('Privacy')}</span>{privacy.map(row)}</div>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><span className="label">{tl('Prepared by')}</span><input className="field" placeholder={tl('Your name')} value={seller} onChange={e => setSeller(e.target.value)} /></label>
        {Object.keys(LANGS).length > 1 && <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><span className="label">{tl('Pack language')}</span>
          <select className="field" style={{ padding: '0 10px' }} value={pl} onChange={e => setPl(e.target.value)}>{Object.entries(LANGS).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>}
        <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><span style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}><span className="label">{tl('Note to the new owner')}</span>{g.ai?.enabled && g.ai.shareHistory !== false && <button type="button" className="plain to-fg" onClick={e => { e.preventDefault(); summarise(); }} disabled={aiBusy} title={tl('AI writes a summary of the service history; check and edit it before exporting')} style={{ fontSize: 12, color: 'var(--mut)', display: 'flex', alignItems: 'center', gap: 5 }}><Icon n="sparkle" s={13} />{aiBusy ? tl('Writing…') : tl('Write history summary')}</button>}</span><textarea className="field" placeholder={tl('Quirks, where the spare keys are, which shop knows the car…')} value={note} onChange={e => setNote(e.target.value)} style={{ height: 'auto', minHeight: 80, padding: '10px 12px', resize: 'vertical' }} /></label>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <button type="button" className="btn-p" onClick={() => out('open')} style={{ height: 40, padding: '0 20px' }}>{tl('Open pack')}</button>
          <button type="button" className="btn" onClick={() => out('download')} style={{ height: 40, padding: '0 18px', fontSize: 14 }}>{tl('Download .html')}</button>
          {canShare && <button type="button" className="btn" onClick={share} disabled={busy} style={{ height: 40, padding: '0 18px', fontSize: 14 }}><Icon n="link" s={15} />{tl('Share link + QR')}</button>}
          <button type="button" className="plain to-fg" onClick={onClose} style={{ height: 40, padding: '0 14px', fontSize: 14, color: 'var(--mut)' }}>{tl('Cancel')}</button>
        </div>
        <ShareLinks s={links} calc={calc} car={car} store={store} me={me} setMsg={setMsg} offText={job => (job ? tx('turned off a shared link to the job {title}', { title: job }) : tx('turned off a shared paperwork link'))} qrHint={tl('Print it for the windscreen or the sale listing: scanning it opens the pack.')} qrName={`${slug}-paperwork`} />
        {msg && <span role="status" style={{ fontSize: 12, color: busy ? 'var(--mut)' : 'var(--up)' }}>{msg}</span>}
        <span style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('One self-contained file: receipts are embedded, so it works offline and can be emailed or put on a USB stick with the keys.{x}', { x: canShare ? tl(' Share link + QR puts the same pack at a private link instead, for a buyer or the sale listing.') : '' })}</span>
      </div>
    </div>
  );
}
