import { type ChangeEvent, useState } from 'react';
import { download, fdate, FUELS, fuelSys, manualName, SPEC_DEF, syncRego, today, type Vehicle } from '../lib/model.ts';
import { fmtSize, upload } from '../lib/files.ts';
import { addPaperwork, track } from '../lib/actions.ts';
import { Icon } from '../ui/icons.tsx';
import { Paperwork } from '../ui/Paperwork.tsx';
import { BookImport } from '../ui/BookImport.tsx';
import { FileImport } from '../ui/FileImport.tsx';
import { ScheduleImport } from '../ui/ScheduleImport.tsx';
import { askSpecs, buildToc, type Line, mergeSpecs, readPages, skip } from '../lib/manual.ts';
import { AI0, isSmall } from '../lib/ai.ts';
import type { Tab } from './Car.tsx';

type Field = { label: string; k: keyof Vehicle; num?: boolean; mono?: boolean; wide?: boolean; type?: string; ph?: string; options?: (string | [string | number, string])[]; noBlank?: boolean; def?: string | number };
const DOCS: [NonNullable<Vehicle['docs']>[0]['kind'], string, string][] = [['rego', 'Rego certificate', 'Current registration papers'], ['rwc', 'Roadworthy certificate', 'Needed to sell or re-register'], ['insurance', 'Insurance policy', 'Certificate of currency or PDS'], ['purchase', 'Purchase receipt', 'Bill of sale, invoice or contract']];
const card = { breakInside: 'avoid' as const, marginBottom: 12, background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 20, padding: 20, display: 'flex', flexDirection: 'column' as const, gap: 14 };

export function Details({ calc, car, nav, store, me }: Tab) {
  const g = calc.g, u = calc.u, vid = car.id;
  const [photoMsg, setPhotoMsg] = useState(''), [docMsg, setDocMsg] = useState(''), [pw, setPw] = useState(false), [manMsg, setManMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [book, setBook] = useState(false), [sched, setSched] = useState(false), [csv, setCsv] = useState(false);
  const [frame, setFrame] = useState<{ x: number; y: number; zoom: number } | null>(null);
  const shownFrame = frame || car.photoFrame || { x: 50, y: 50, zoom: 1 };
  const mans = car.manuals || [];
  const addManual = async (fl?: File) => {
    if (!fl) return;
    setManMsg({ ok: true, t: `Reading ${fl.name}…` });
    try {
      const lines: Line[] = [], pages = await readPages(fl, t => setManMsg({ ok: true, t }), true, lines), toc = buildToc(pages, lines);
      setManMsg({ ok: true, t: `Uploading ${fl.name}…` });
      const file = await upload(fl), text = await upload(new File([JSON.stringify(pages)], fl.name + '.pages.json', { type: 'application/json' }));
      const m = { id: file.id, name: fl.name, pages: pages.length, size: file.size, at: file.at, src: file.src, text: text.src, ...(toc.length ? { toc } : {}) }; // toc: used only if the PDF has no contents of its own
      store.update(g2 => track({ ...g2, vehicles: g2.vehicles.map(x => (x.id === vid ? { ...x, manuals: [...(x.manuals || []), m] } : x)) }, me.id, vid, `uploaded workshop manual "${fl.name}"`));
      setManMsg({ ok: true, t: `Added ${fl.name} · ${pages.length} pages. AI will check it first.` });
      // With AI on, read the new manual's spec pages straight away. Like Fill with AI on Specs, it only fills blanks.
      if (!g.ai?.enabled) return;
      setManMsg({ ok: true, t: `Added ${fl.name} · ${pages.length} pages. Reading its specs with AI…` });
      try {
        const { reply, source } = await askSpecs(car, store.ai, [{ name: manualName(m), pages }], isSmall({ ...AI0, ...g.ai }), t => setManMsg({ ok: true, t: `Added ${fl.name}. AI is reading its ${t.toLowerCase()}…` }));
        const r0 = mergeSpecs(car.specs || {}, reply, SPEC_DEF, source), n = r0.added + r0.filled; // the count for the message; the merge itself goes onto the latest specs
        if (n) store.update(g2 => { const v = g2.vehicles.find(x => x.id === vid); if (!v) return g2; const r = mergeSpecs(v.specs || {}, reply, SPEC_DEF, source); return r.added + r.filled ? track({ ...g2, vehicles: g2.vehicles.map(x => (x.id === vid ? { ...x, specs: r.specs } : x)) }, me.id, vid, `filled ${n} specs from the manual with AI`) : g2; });
        setManMsg({ ok: true, t: n ? `Added ${fl.name}, and AI filled ${n} spec${n === 1 ? '' : 's'} from it. Check them on the Specs tab.${skip(r0.skipped)}` : `Added ${fl.name} · ${pages.length} pages. AI found no new specs in it.${skip(r0.skipped)}` });
      } catch (e) { setManMsg({ ok: true, t: `Added ${fl.name} · ${pages.length} pages. Couldn’t read specs from it: ${(e as Error).message}` }); }
    } catch (err) { setManMsg({ ok: false, t: (err as Error).message || 'Couldn’t read that file.' }); }
  };
  // A manual from a download or public share link: the server fetches the PDF, then it's read and uploaded like a picked file.
  const [link, setLink] = useState('');
  const fromLink = async () => {
    setManMsg({ ok: true, t: 'Downloading…' });
    try {
      const r = await fetch('/api/manuals/fetch', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url: link.trim() }), credentials: 'same-origin' });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Couldn’t fetch that file.');
      const name = decodeURIComponent(r.headers.get('x-file-name') || 'manual.pdf');
      setLink(''); await addManual(new File([await r.blob()], name, { type: 'application/pdf' }));
    } catch (e) { setManMsg({ ok: false, t: (e as Error).message || 'Couldn’t fetch that file.' }); }
  };
  const setCar = (p: Partial<Vehicle>, rego = false) => store.update(g2 => { const vehicles = g2.vehicles.map(x => (x.id === vid ? { ...x, ...p } : x)); return rego ? { ...g2, vehicles, reminders: syncRego(vehicles, g2.reminders) } : { ...g2, vehicles }; });
  const onField = (f: Field) => (e: ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const raw = e.target.value, val = f.num ? (raw === '' ? '' : +raw) : raw;
    setCar({ [f.k]: val } as Partial<Vehicle>, /^rego|^insuranceRenewal$/.test(String(f.k)));
  };
  const pick = (fn: (f: File) => Promise<void>) => (e: ChangeEvent<HTMLInputElement>) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) fn(f); };

  const looks = fuelSys({ ...car, fuelSystem: '' });
  const logOdo = Math.max(0, ...g.records.filter(r => r.vid === vid).map(r => +r.odo || 0));
  const showIns = !!(car.insurer || car.policyNo); // the full insurance group appears once there's an insurer
  const groups: { title: string; note?: string; fields: Field[] }[] = [
    { title: 'Identity', note: 'Daily drivers rank higher in the Due list when reminders fall on the same day.', fields: [
      { label: 'Name', k: 'nickname', wide: true, ph: 'Shown large — falls back to model' }, { label: 'Use', k: 'usage', def: 'weekend', noBlank: true, options: [['daily', 'Daily'], ['weekend', 'Weekend'], ['track', 'Track'], ['storage', 'In storage']] },
      { label: 'Year', k: 'year', num: true }, { label: 'Make', k: 'make' }, { label: 'Model', k: 'model' }, { label: 'Chassis code', k: 'chassisCode', mono: true, ph: 'e.g. W123, E30' }, { label: 'Colour', k: 'colour' }, { label: 'VIN / chassis no.', k: 'vin', mono: true, wide: true }] },
    { title: 'Registration', note: car.regoExpiry ? `A “Rego renewal” reminder follows this expiry. Marking it done rolls the expiry forward ${+(car.regoTerm || 12)} months.` : 'Set an expiry date and a renewal reminder is created automatically.', fields: [
      { label: 'Rego number', k: 'plate', mono: true, ph: 'ABC-123' }, { label: 'Rego period', k: 'regoTerm', num: true, def: 12, noBlank: true, options: [[3, '3 months'], [6, '6 months'], [12, '12 months']] }, { label: 'Rego expiry', k: 'regoExpiry', type: 'date' }, { label: 'Insurance renewal', k: 'insuranceRenewal', type: 'date' }] },
    showIns
      ? { title: 'Insurance', note: car.insuranceRenewal ? 'An “Insurance renewal” reminder follows the renewal date and rolls forward a year when you mark it done.' : 'Add the renewal date and Garage reminds you before it lapses.', fields: [
          { label: 'Insurer', k: 'insurer' }, { label: 'Policy number', k: 'policyNo', mono: true }, { label: 'Cover type', k: 'coverType', ph: 'Agreed value, comprehensive' }, { label: 'Agreed value', k: 'agreedValue', num: true },
          { label: 'Annual premium', k: 'premium', num: true }, { label: 'Claims phone', k: 'claimsPhone', mono: true, ph: '13 00 00' }] }
      : { title: 'Insurance', note: 'Just the basics for now. More fields (policy number, cover, premium) appear once you add the insurer.', fields: [{ label: 'Insurer', k: 'insurer', ph: 'e.g. Shannons', wide: true }] },
    { title: 'Mechanical', note: 'Oil, tyres, torque settings and part numbers live in Specs.', fields: [
      { label: 'Engine', k: 'engine' }, { label: 'Transmission', k: 'transmission' }, { label: 'Fuel system', k: 'fuelSystem', options: ['Carburettor', 'Fuel injection', 'Diesel', 'Electric'], ph: looks ? 'Looks like ' + looks.toLowerCase() : '' },
      { label: 'Fuel type', k: 'fuelType', options: [...FUELS, 'Electric', 'Hybrid'] }] },
    { title: 'Ownership', note: `Odometer reads ${calc.stats(car).odo.toLocaleString()} ${u}, the highest of your logs (${logOdo.toLocaleString()}) and odometer updates. Enter a reading only if the car shows more.`, fields: [
      { label: 'Purchase date', k: 'purchaseDate', type: 'date' }, { label: 'Purchase price', k: 'purchasePrice', num: true }, { label: 'Odometer at purchase', k: 'purchaseOdo', num: true, ph: 'For cost per ' + u },
      { label: 'Estimated value today', k: 'estValue', num: true, ph: 'Optional' }, { label: 'Bought from', k: 'boughtFrom', wide: true }, { label: `Odometer reading (${u})`, k: 'odometer', num: true, ph: 'Full reading, if higher' }] },
  ];

  // A rego or insurance reminder that doesn't follow the date on the car (one added by hand, or imported) gets called out.
  const odo = calc.stats(car).odo;
  const clash = ([['rego', 'rego', 'regoExpiry', 'expiry'], ['ins', 'insurance', 'insuranceRenewal', 'renewal date']] as const).flatMap(([auto, word, k, what]) => {
    const r = g.reminders.find(x => x.vid === vid && !x.done && x.dueDate && (x.auto === auto || (!x.auto && new RegExp(word === 'rego' ? '\\brego\\b|registration' : 'insurance', 'i').test(x.title))) && x.dueDate !== car[k]);
    return r ? [`The ${word} reminder says “${calc.remInfo(r, odo).short}”. Set the ${what} so they match.`] : [];
  });
  const docs = car.docs || [];
  const [editing, setEditing] = useState<Record<string, boolean>>({});
  const uploadDoc = (kind: (typeof DOCS)[0][0], label: string) => pick(async f => {
    setDocMsg('');
    if (!/^image\//.test(f.type) && f.size > 25 * 1048576) { setDocMsg('That file is over 25 MB. Save a smaller PDF or a photo of it.'); return; }
    try { const ref = await upload(f); store.update(g2 => addPaperwork(g2, vid, kind, [ref], me.id, calc.TODAY, label)); } // also a history entry, so each renewal's papers are kept
    catch (e) { setDocMsg((e as Error).message); }
  });
  const removeCar = () => nav.ask({ title: `Remove ${car.nickname || car.model}?`, body: `“${car.year} ${car.make} ${car.model}” and all its history, reminders, parts, tasks and notes will be deleted. Export a backup first if you might want it back.`, label: 'Delete vehicle',
    fn: () => { store.update(g2 => { const boards = { ...g2.boards }, notes = { ...g2.notes }; delete boards[vid]; delete notes[vid];
      return { ...g2, vehicles: g2.vehicles.filter(x => x.id !== vid), records: g2.records.filter(x => x.vid !== vid), reminders: g2.reminders.filter(x => x.vid !== vid), parts: g2.parts.filter(x => x.vid !== vid), boards, notes }; }); nav.go({ view: 'home' }); } });
  const unsell = () => store.update(g2 => { const vehicles = g2.vehicles.map(x => (x.id === vid ? { ...x, sold: null } : x)); return track({ ...g2, vehicles, reminders: syncRego(vehicles, g2.reminders) }, me.id, vid, 'undid the sale'); });
  const backup = () => { const { vehicles, records, reminders, parts, boards, notes, settings, shelf, consumables, tools } = g; download(`garage-backup-${today()}.json`, JSON.stringify({ app: 'garage', version: 3, vehicles, records, reminders, parts, boards, notes, settings, shelf, consumables, tools }, null, 2), 'application/json'); };

  const group = (gr: (typeof groups)[0]) => { const on = !!editing[gr.title]; return (
        <div key={gr.title} style={card}>
          <div className="card-h"><span className="card-t">{gr.title}</span><button className="link" onClick={() => setEditing({ ...editing, [gr.title]: !on })}>{on ? 'Done' : 'Edit'}</button></div>
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: 12 }}>
            {gr.fields.map(f => { const v = (car[f.k] as string | number | undefined) ?? f.def ?? ''; if (!on) {
              // Read mode: plain text, so nothing changes by accident and long values wrap.
              const opt = f.options?.map(o => (Array.isArray(o) ? o : [o, o])).find(o => String(o[0]) === String(v));
              const shown = v === '' ? '' : opt ? opt[1] : f.type === 'date' ? fdate(String(v)) : f.num && f.k !== 'year' ? Number(v).toLocaleString() : String(v);
              return <div key={String(f.k)} style={{ display: 'flex', flexDirection: 'column', gap: 4, gridColumn: f.wide ? '1 / -1' : 'auto', minWidth: 0 }}><span className="label">{f.label}</span><span className={f.mono || f.num ? 'mono' : undefined} style={{ fontSize: 14, color: shown ? 'var(--fg)' : 'var(--mut)', overflowWrap: 'anywhere' }}>{shown || '—'}</span></div>;
            } return (
              <label key={String(f.k)} style={{ display: 'flex', flexDirection: 'column', gap: 6, gridColumn: f.wide ? '1 / -1' : 'auto' }}>
                <span className="label">{f.label}</span>
                {f.options
                  ? <select className="field" style={{ padding: '0 10px' }} value={String(v)} onChange={onField(f)}>{!f.noBlank && <option value="">Not set</option>}{f.options.map(o => { const [ov, ol] = Array.isArray(o) ? o : [o, o]; return <option key={ov} value={ov}>{ol}</option>; })}</select>
                  : <input className="field" type={f.type || (f.num ? 'number' : 'text')} placeholder={f.ph} value={String(v)} onChange={onField(f)} style={{ fontFamily: f.mono || f.num ? 'var(--mono)' : "'Geist',system-ui,sans-serif" }} />}
              </label>); })}
          </div>
          {gr.title === 'Registration' && clash.map(t => <span key={t} role="status" style={{ fontSize: 13, color: 'var(--warn)', lineHeight: 1.45 }}>{t}</span>)}
          {gr.note && <span style={{ fontSize: 12, color: 'var(--mut)', lineHeight: 1.45 }}>{gr.note}</span>}
          {(gr.title === 'Registration' ? ['rego', 'rwc'] : gr.title === 'Insurance' ? ['insurance'] : []).map(k => docs.find(d => d.kind === k)).filter(<T,>(d: T | undefined): d is T => !!d).map(d => <button key={d.id} type="button" className="plain" onClick={() => nav.preview(d)} title={`Open ${d.name}`} style={{ alignSelf: 'flex-start', maxWidth: '100%', fontSize: 12, color: 'var(--acc)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{DOCS.find(x => x[0] === d.kind)![1]}: {d.name}</button>)}
          {(gr.title === 'Registration' || gr.title === 'Insurance') && !docs.some(d => (gr.title === 'Insurance' ? ['insurance'] : ['rego', 'rwc']).includes(d.kind)) && <span style={{ fontSize: 12, color: 'var(--mut)' }}>No paperwork yet. Upload it under Documents below, or email it in with {gr.title === 'Insurance' ? '#insurance' : '#rego'} in the subject.</span>}
        </div>
  ); };

  return <>
    <div style={{ columns: '3 340px', columnGap: 12 }}>
      {groups.slice(0, 2).map(group)}
      <div style={card}>
        <span className="card-t">Photo</span>
        <div style={{ height: 200, borderRadius: 14, overflow: 'hidden', background: 'var(--card2)' }}>
          {car.photo ? <div role="img" aria-label="Car photo" style={{ width: '100%', height: '100%', backgroundImage: `url("${car.photo}")`, backgroundSize: 'cover', backgroundPosition: `${shownFrame.x}% ${shownFrame.y}%`, transform: `scale(${shownFrame.zoom})`, transformOrigin: `${shownFrame.x}% ${shownFrame.y}%` }} />
            : <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, color: 'var(--mut)' }}>No photo yet</div>}
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <label className="btn-p" style={{ cursor: 'pointer' }}><Icon n="upload" s={15} />{car.photo ? 'Replace photo' : 'Upload photo'}
            <input type="file" accept="image/*" style={{ display: 'none' }} onChange={pick(async f => { setPhotoMsg('Processing…'); try { const ref = await upload(f, 1200); setCar({ photo: ref.src, photoFrame: undefined }); setFrame(null); setPhotoMsg(''); } catch (e) { setPhotoMsg((e as Error).message); } })} /></label>
          {car.photo && !frame && <button className="btn" onClick={() => setFrame({ ...shownFrame })}>Reposition / crop</button>}
          {car.photo && <button className="btn" onClick={() => nav.ask({ title: 'Remove the car photo?', body: 'The photo will be removed from this car.', label: 'Remove photo', fn: () => { setCar({ photo: '', photoFrame: undefined }); setFrame(null); } })}>Remove</button>}
          <span role="status" style={{ fontSize: 12, color: 'var(--mut)' }}>{photoMsg}</span>
        </div>
        {frame && <div style={{ display: 'grid', gap: 10 }}>
          {(['x', 'y', 'zoom'] as const).map(k => <label key={k} style={{ display: 'grid', gap: 4, fontSize: 12 }}>{k === 'x' ? 'Horizontal position' : k === 'y' ? 'Vertical position' : 'Zoom'}
            <input type="range" min={k === 'zoom' ? 1 : 0} max={k === 'zoom' ? 3 : 100} step={k === 'zoom' ? 0.05 : 1} value={frame[k]} onChange={e => setFrame({ ...frame, [k]: Number(e.target.value) })} />
          </label>)}
          <div style={{ display: 'flex', gap: 8 }}><button className="btn-p" onClick={() => { setCar({ photoFrame: frame }); setFrame(null); }}>Save crop</button><button className="btn" onClick={() => setFrame(null)}>Cancel</button><button className="btn" onClick={() => setFrame({ x: 50, y: 50, zoom: 1 })}>Reset</button></div>
        </div>}
      </div>

      <div style={card}>
        <div className="card-h" style={{ gap: 12 }}><span className="card-t">Workshop manual</span><span className="mono mut" style={{ fontSize: 11 }}>{mans.length ? `${mans.length} file${mans.length > 1 ? 's' : ''}` : ''}</span></div>
        <span style={{ fontSize: 12, color: 'var(--mut)', lineHeight: 1.45 }}>Upload the factory or Haynes manual as a PDF. When you ask AI about a task, it looks up the relevant pages here first and cites them.</span>
        {mans.map(m => (
          <div key={m.id} style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '10px 12px', borderRadius: 12, background: 'var(--card2)' }}>
            <span className="mono" style={{ flex: 'none', fontSize: 10, fontWeight: 700, padding: '3px 6px', borderRadius: 4, background: 'var(--accs)', color: 'var(--acc)' }}>{(m.name.split('.').pop() || 'PDF').toUpperCase().slice(0, 4)}</span>
            <div style={{ flex: 1, minWidth: 0 }}><input aria-label={`Name for ${m.name}`} title={`${manualName(m)} — click to rename`} placeholder={manualName(m)} defaultValue={m.title || ''} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
              onBlur={e => { const t = e.target.value.trim(); if (t !== (m.title || '')) store.update(g2 => ({ ...g2, vehicles: g2.vehicles.map(x => (x.id === vid ? { ...x, manuals: (x.manuals || []).map(y => (y.id === m.id ? { ...y, title: t || undefined } : y)) } : x)) })); }}
              style={{ width: '100%', fontSize: 14, fontWeight: 500, background: 'transparent', border: 0, padding: 0, color: 'var(--fg)', textOverflow: 'ellipsis' }} /><div className="mono mut" style={{ fontSize: 11 }}>{[m.title ? m.name : '', `${m.pages} pages`, fmtSize(m.size), 'added ' + fdate(m.at.slice(0, 10))].filter(Boolean).join(' · ')}</div></div>
            <a className="btn" href={m.src} target="_blank" rel="noreferrer" style={{ height: 30, padding: '0 12px', fontSize: 12, textDecoration: 'none', color: 'var(--fg)' }}>Open</a>
            <button className="plain icon-btn ghost-del" title="Remove manual" aria-label={`Remove ${manualName(m)}`} onClick={() => nav.ask({ title: 'Remove this manual?', body: `“${manualName(m)}” will be removed. AI help stops using it.`, label: 'Remove manual', fn: () => { setManMsg(null); store.update(g2 => ({ ...g2, vehicles: g2.vehicles.map(x => (x.id === vid ? { ...x, manuals: (x.manuals || []).filter(y => y.id !== m.id) } : x)) })); } })} style={{ width: 30, height: 30, borderRadius: 9 }}><Icon n="trash" s={15} /></button>
          </div>
        ))}
        <label className="dashed" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); void addManual(e.dataTransfer.files[0]); }} style={{ cursor: 'pointer', boxSizing: 'border-box', height: 44, borderRadius: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, fontSize: 13 }}><Icon n="upload" />{mans.length ? 'Add another manual' : 'Upload workshop manual (PDF)'}<input type="file" accept="application/pdf,.pdf,.txt,.md" onChange={e => { const fl = e.target.files?.[0]; e.target.value = ''; void addManual(fl); }} style={{ display: 'none' }} /></label>
        <form onSubmit={e => { e.preventDefault(); void fromLink(); }} style={{ display: 'flex', gap: 8 }}>
          <input className="field" type="url" aria-label="Link to a manual" title="A download link to a PDF, or a public share link from Google Drive, Dropbox, OneDrive or Nextcloud" placeholder="Or paste a link to the PDF (Drive, Dropbox, OneDrive…)" value={link} onChange={e => setLink(e.target.value)} style={{ flex: 1, minWidth: 0, fontSize: 13 }} />
          <button className="btn" type="submit" disabled={!link.trim()} style={{ flex: 'none' }}>Import</button>
        </form>
        {manMsg && <span role={manMsg.ok ? 'status' : 'alert'} style={{ fontSize: 12, color: manMsg.ok ? 'var(--mut)' : 'var(--down)' }}>{manMsg.t}</span>}
      </div>
      <div style={card}>
        <div className="card-h" style={{ gap: 12 }}><span className="card-t">Documents</span><span className="mono mut" style={{ fontSize: 11 }}>{docs.length ? docs.length + ' of 4' : ''}</span></div>
        {DOCS.map(([k, label, hint]) => { const d = docs.find(x => x.kind === k); return (
          <div key={k} className="row" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0' }}>
            <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 14 }}>{label}</div>
              {d ? <button type="button" className="plain" onClick={() => nav.preview(d)} title={`Open ${d.name}`} style={{ display: 'block', maxWidth: '100%', textAlign: 'left', fontSize: 12, color: 'var(--acc)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{d.name} · {[fmtSize(d.size), fdate(d.at.slice(0, 10))].filter(Boolean).join(' · ')}</button>
                : <div style={{ fontSize: 12, color: 'var(--mut)' }}>{hint}</div>}</div>
            <label className="btn" style={{ height: 30, padding: '0 12px', fontSize: 12, flex: 'none', cursor: 'pointer' }}>{d ? 'Replace' : 'Upload'}<input type="file" accept="image/*,.pdf" style={{ display: 'none' }} onChange={uploadDoc(k, label)} aria-label={`Upload ${label.toLowerCase()}`} /></label>
            {d && <button type="button" className="plain ghost-del" onClick={() => nav.ask({ title: `Remove the ${label.toLowerCase()}?`, body: 'The file will be removed from this car.', label: 'Remove', fn: () => setCar({ docs: docs.filter(x => x.kind !== k) }) })} style={{ fontSize: 12, color: 'var(--mut)', flex: 'none' }}>Remove</button>}
          </div>); })}
        {docMsg && <span role="alert" style={{ fontSize: 12, color: 'var(--down)' }}>{docMsg}</span>}
      </div>

      {groups.slice(2).map(group)}
    </div>
    <span style={{ fontSize: 12, color: 'var(--mut)' }}>Changes save as you type.</span>
    <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 20, padding: 20, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
      <div><div className="card-t">Service book and schedule</div><div style={{ fontSize: 12, color: 'var(--mut)' }}>Photograph the service book's stamped pages to add them to the history, bring in a CSV exported from another app, or import the maker's service schedule as reminders. You check everything before it's added.</div></div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button className="btn" onClick={() => setBook(true)}><Icon n="camera" s={15} />Import from service book</button>
        <button className="btn" onClick={() => setCsv(true)}><Icon n="file" s={15} />Import from a file</button>
        <button className="btn" onClick={() => setSched(true)}><Icon n="file" s={15} />Import service schedule</button>
      </div>
    </div>
    <div style={{ background: 'var(--card)', border: '1px solid rgba(242,104,95,.25)', borderRadius: 20, padding: 20, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
      <div><div className="card-t">Sold it, or remove it</div><div style={{ fontSize: 12, color: 'var(--mut)' }}>Mark as sold to archive the car and keep its history. Delete removes everything — export a backup first.</div></div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button className="btn" onClick={() => setPw(true)}>Export paperwork</button>
        <button className="btn" onClick={backup}>Export backup</button>
        <button className="btn" onClick={car.sold ? unsell : () => nav.open({ kind: 'sell', vid, form: { date: today(), price: '', to: '' } })} style={{ borderColor: 'var(--acc)' }}>{car.sold ? 'Undo sale' : 'Mark as sold'}</button>
        <button className="plain" onClick={removeCar} style={{ height: 36, padding: '0 14px', borderRadius: 999, background: 'rgba(242,104,95,.14)', color: 'var(--down)', fontSize: 13, fontWeight: 600, display: 'flex', alignItems: 'center' }}>Remove car</button>
      </div>
    </div>
    {book && <BookImport calc={calc} car={car} store={store} me={me} nav={nav} onClose={() => setBook(false)} />}
    {csv && <FileImport calc={calc} car={car} store={store} me={me} nav={nav} onClose={() => setCsv(false)} />}
    {sched && <ScheduleImport calc={calc} car={car} store={store} me={me} nav={nav} onClose={() => setSched(false)} />}
    {pw && <Paperwork calc={calc} car={car} store={store} me={me.id} seller0={me.name !== 'You' ? me.name : ''} onClose={() => setPw(false)} />}
  </>;
}
