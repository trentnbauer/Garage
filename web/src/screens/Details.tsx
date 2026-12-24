import { type ChangeEvent, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { download, fdate, FUELS, fuelSys, type Manual, manualName, SPEC_DEF, syncRego, today, type Vehicle } from '../lib/model.ts';
import { fmtSize, upload } from '../lib/files.ts';
import { addPaperwork, track } from '../lib/actions.ts';
import { Icon } from '../ui/icons.tsx';
import { OdometerCamera } from '../ui/OdometerCamera.tsx';
import { Paperwork } from '../ui/Paperwork.tsx';
import { BookImport } from '../ui/BookImport.tsx';
import { FileImport } from '../ui/FileImport.tsx';
import { ScheduleImport } from '../ui/ScheduleImport.tsx';
import { askSpecs, buildToc, getReads, helpRead, type Line, mergeSpecs, onReads, pdfjs, readPages, skip } from '../lib/manual.ts';
import { clearJob, jobSay, runJob } from '../lib/background.ts';
import { useJobs } from '../ui/Jobs.tsx';
import { AI0, isSmall } from '../lib/ai.ts';
import type { Tab } from './Car.tsx';
import { DEMO, type Store } from '../lib/store.ts';
import { type VinInfo, vinOk } from '../lib/vin.ts';
import { tl, locale, tx } from '../lib/i18n.ts';

type Field = { label: string; k: keyof Vehicle; num?: boolean; mono?: boolean; wide?: boolean; type?: string; ph?: string; options?: (string | [string | number, string])[]; noBlank?: boolean; def?: string | number };
const DOCS: [NonNullable<Vehicle['docs']>[0]['kind'], string, string][] = [['rego', tl('Rego certificate'), tl('Current registration papers')], ['rwc', tl('Roadworthy certificate'), tl('Needed to sell or re-register')], ['insurance', tl('Insurance policy'), tl('Certificate of currency or PDS')], ['purchase', tl('Purchase receipt'), tl('Bill of sale, invoice or contract')]];
const card = { breakInside: 'avoid' as const, marginBottom: 12, background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 20, padding: 20, display: 'flex', flexDirection: 'column' as const, gap: 14 };

/** With AI on, read a new manual's spec pages. Like Fill with AI on Specs, it only fills blanks. */
async function fillSpecs(store: Store, by: string, car: Vehicle, m: Manual, pages: string[], say: (m: { ok: boolean; t: string }) => void) {
  const g = store.g, vid = car.id, name = m.name;
  if (!g?.ai?.enabled) return;
  say({ ok: true, t: tl('Added {name} · {length} pages. Reading its specs with AI…', { name, length: pages.length }) });
  try {
    const { reply, source } = await askSpecs(car, store.ai, [{ name: manualName(m), pages }], isSmall({ ...AI0, ...g.ai }), t => say({ ok: true, t: tl('Added {name}. AI is reading its {toLowerCase}…', { name, toLowerCase: t.toLowerCase() }) }));
    const r0 = mergeSpecs(car.specs || {}, reply, SPEC_DEF, source), n = r0.added + r0.filled; // the count for the message; the merge itself goes onto the latest specs
    if (n) store.update(g2 => { const v = g2.vehicles.find(x => x.id === vid); if (!v) return g2; const r = mergeSpecs(v.specs || {}, reply, SPEC_DEF, source); return r.added + r.filled ? track({ ...g2, vehicles: g2.vehicles.map(x => (x.id === vid ? { ...x, specs: r.specs } : x)) }, by, vid, tx('filled {n} specs from the manual with AI', { n })) : g2; });
    say({ ok: true, t: n ? tl('Added {name}, and AI filled {n} spec{x} from it. Check them on the Specs tab.{skip}', { name, n, x: n === 1 ? '' : 's', skip: skip(r0.skipped) }) : tl('Added {name} · {length} pages. AI found no new specs in it.{skip}', { name, length: pages.length, skip: skip(r0.skipped) }) });
  } catch (e) { say({ ok: true, t: tl('Added {name} · {length} pages. Couldn’t read specs from it: {message}', { name, length: pages.length, message: (e as Error).message }) }); }
}

/**
 * Every signed-in browser helps read the PDF manuals still waiting for their text, a page at a time, while Garage is open.
 * The device that reads the last page then fills specs from it with AI, as an upload used to.
 */
export function useManualReading(store: Store) {
  const cur = useRef(store); cur.current = store;
  const me = store.g?.users.find(u => u.id === store.me), waiting = (store.g?.vehicles || []).flatMap(v => (v.manuals || []).filter(m => !m.text).map(m => ({ v, m })));
  const ids = waiting.map(w => w.m.id).join(' ');
  useEffect(() => {
    if (DEMO || !me || !ids) return;
    let stop = false, t = 0;
    const run = async () => {
      for (const { v, m } of waiting) {
        if (stop) return;
        const r = await helpRead(m, () => stop).catch(() => false);
        if (r === false) continue;
        await cur.current.reload();
        if (typeof r === 'string' && me.role !== 'viewer' && cur.current.g?.ai?.enabled) {
          const key = 'manual:' + v.id, pages = await fetch(r, { credentials: 'same-origin' }).then(x => (x.ok ? x.json() : [])).catch(() => []);
          void runJob(key, { sec: 'details', vid: v.id }, tl('Reading specs from {name}…', { name: m.name }), () => fillSpecs(cur.current, me.id, cur.current.g?.vehicles.find(x => x.id === v.id) || v, m, pages, x => jobSay(key, x.ok, x.t)));
        }
      }
      if (!stop) t = window.setTimeout(run, 10_000); // to see when others finish, and pages out with a device that went away come back after 3 minutes
    };
    t = window.setTimeout(run, 3000); // a manual added here is saved first, or the server wouldn't know it yet
    return () => { stop = true; window.clearTimeout(t); };
  }, [ids, me?.id]); // eslint-disable-line react-hooks/exhaustive-deps -- restarts only when the manuals waiting change
  // A manual uploaded on another device: this one finds out within a minute, and joins in.
  useEffect(() => {
    if (DEMO || !me) return;
    const t = window.setInterval(async () => {
      const r = await fetch('/api/manuals/waiting', { credentials: 'same-origin' }).then(x => (x.ok ? x.json() : null)).catch(() => null);
      if (r && (r.ids as string[]).join(' ') !== ids) void cur.current.reload();
    }, 60_000);
    return () => window.clearInterval(t);
  }, [ids, me?.id]); // eslint-disable-line react-hooks/exhaustive-deps
}

export function Details({ calc, car, nav, store, me }: Tab) {
  const g = calc.g, u = calc.u, vid = car.id;
  const [photoMsg, setPhotoMsg] = useState(''), [docMsg, setDocMsg] = useState(''), [pw, setPw] = useState(false);
  // Kept outside the page, so a manual keeps reading and uploading while you're elsewhere.
  const key = 'manual:' + vid, manMsg = useJobs().get(key), setManMsg = (m: { ok: boolean; t: string }) => jobSay(key, m.ok, m.t);
  const job = (t: string, fn: () => Promise<unknown>) => void runJob(key, { sec: 'details', vid }, t, fn);
  const [book, setBook] = useState(false), [sched, setSched] = useState(false), [csv, setCsv] = useState(false);
  const [frame, setFrame] = useState<{ x: number; y: number; zoom: number } | null>(null);
  const shownFrame = frame || car.photoFrame || { x: 50, y: 50, zoom: 1 };
  const mans = car.manuals || [], reads = useSyncExternalStore(onReads, getReads);
  // One at a time: each is read in the browser, and a big manual is heavy. Returns why it failed, if it did.
  const addManuals = async (fs: File[]) => {
    const bad: string[] = [];
    for (const fl of fs) { const e = await addManual(fl); if (e) bad.push(`${fl.name}: ${e}`); }
    if (fs.length > 1) setManMsg(bad.length ? { ok: false, t: bad.join(' · ') } : { ok: true, t: tl('Added {n} manuals.', { n: fs.length }) });
  };
  const addManual = async (fl: File): Promise<string | void> => {
    try {
      // A PDF goes up unread, and every device with Garage open reads its pages (useManualReading); other files are read here first.
      if (/pdf/i.test(fl.type) || /\.pdf$/i.test(fl.name)) {
        setManMsg({ ok: true, t: `Uploading ${fl.name}…` });
        const doc = await (await pdfjs()).getDocument({ data: await fl.arrayBuffer() }).promise, n = doc.numPages; await doc.destroy();
        const file = await upload(fl);
        store.update(g2 => track({ ...g2, vehicles: g2.vehicles.map(x => (x.id === vid ? { ...x, manuals: [...(x.manuals || []), { id: file.id, name: fl.name, pages: n, size: file.size, at: file.at, src: file.src, text: '' }] } : x)) }, me.id, vid, tx('uploaded workshop manual "{name}"', { name: fl.name })));
        setManMsg({ ok: true, t: tl('Uploaded {name}. Its {n} pages are being read by every device with Garage open; AI uses it once they’re done.', { name: fl.name, n }) });
        return;
      }
      setManMsg({ ok: true, t: `Reading ${fl.name}…` });
      const lines: Line[] = [], pages = await readPages(fl, t => setManMsg({ ok: true, t }), true, lines), toc = buildToc(pages, lines);
      setManMsg({ ok: true, t: `Uploading ${fl.name}…` });
      const file = await upload(fl), text = await upload(new File([JSON.stringify(pages)], fl.name + '.pages.json', { type: 'application/json' }));
      const m = { id: file.id, name: fl.name, pages: pages.length, size: file.size, at: file.at, src: file.src, text: text.src, ...(toc.length ? { toc } : {}) }; // toc: used only if the PDF has no contents of its own
      store.update(g2 => track({ ...g2, vehicles: g2.vehicles.map(x => (x.id === vid ? { ...x, manuals: [...(x.manuals || []), m] } : x)) }, me.id, vid, tx('uploaded workshop manual "{name}"', { name: fl.name })));
      setManMsg({ ok: true, t: tl('Added {name} · {length} pages. AI will check it first.', { name: fl.name, length: pages.length }) });
      await fillSpecs(store, me.id, car, m, pages, setManMsg);
    } catch (err) { const t = (err as Error).message || tl('Couldn’t read that file.'); setManMsg({ ok: false, t }); return t; }
  };
  // A manual from a download or public share link: the server fetches the PDF, then it's read and uploaded like a picked file.
  const [link, setLink] = useState('');
  const fromLink = async () => {
    setManMsg({ ok: true, t: tl('Downloading…') });
    try {
      const r = await fetch('/api/manuals/fetch', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url: link.trim() }), credentials: 'same-origin' });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || tl('Couldn’t fetch that file.'));
      const name = decodeURIComponent(r.headers.get('x-file-name') || 'manual.pdf');
      setLink(''); await addManual(new File([await r.blob()], name, { type: 'application/pdf' }));
    } catch (e) { setManMsg({ ok: false, t: (e as Error).message || tl('Couldn’t fetch that file.') }); }
  };
  const [vinMsg, setVinMsg] = useState<{ ok: boolean; t: string } | null>(null), [vinBusy, setVinBusy] = useState(false);
  // Only empty fields are filled: what someone typed is never replaced.
  const fillFromVin = async () => {
    setVinBusy(true); setVinMsg(null);
    const r = await store.api('GET', '/api/vin/' + encodeURIComponent((car.vin || '').trim()));
    setVinBusy(false);
    if (!r.ok) return setVinMsg({ ok: false, t: r.json.error || tl('Couldn’t look that up.') });
    const x = r.json as VinInfo, p = Object.fromEntries((Object.keys(x) as (keyof VinInfo)[]).filter(k => x[k] && !car[k]).map(k => [k, x[k]])) as Partial<Vehicle>;
    if (Object.keys(p).length) setCar(p);
    setVinMsg({ ok: true, t: Object.keys(p).length ? (Object.keys(p).length === 1 ? tl('Filled 1 blank field. Check it, as the lookup knows some markets better than others.') : tl('Filled {n} blank fields. Check them, as the lookup knows some markets better than others.', { n: Object.keys(p).length })) : tl('Nothing to fill: the VIN lookup found nothing that isn’t here already.') });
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
    { title: tl('Identity'), note: tl('Daily drivers rank higher in the Due list when reminders fall on the same day.'), fields: [
      { label: tl('Name'), k: 'nickname', wide: true, ph: tl('Shown large — falls back to model') }, { label: tl('Use'), k: 'usage', def: 'weekend', noBlank: true, options: [['daily', tl('Daily')], ['weekend', tl('Weekend')], ['track', tl('Track')], ['storage', tl('In storage')]] },
      { label: tl('Year'), k: 'year', num: true }, { label: tl('Make'), k: 'make' }, { label: tl('Model'), k: 'model' }, { label: tl('Chassis code'), k: 'chassisCode', mono: true, ph: 'e.g. W123, E30' }, { label: tl('Colour'), k: 'colour' }, { label: tl('VIN / chassis no.'), k: 'vin', mono: true, wide: true }] },
    { title: tl('Registration'), note: car.regoExpiry ? tl('A “Rego renewal” reminder follows this expiry. Marking it done rolls the expiry forward {x} months.', { x: +(car.regoTerm || 12) }) : tl('Set an expiry date and a renewal reminder is created automatically.'), fields: [
      { label: tl('Rego number'), k: 'plate', mono: true, ph: tl('ABC-123') }, { label: tl('Rego period'), k: 'regoTerm', num: true, def: 12, noBlank: true, options: [[3, '3 months'], [6, '6 months'], [12, '12 months']] }, { label: tl('Rego expiry'), k: 'regoExpiry', type: 'date' }, { label: tl('Insurance renewal'), k: 'insuranceRenewal', type: 'date' }] },
    showIns
      ? { title: tl('Insurance'), note: car.insuranceRenewal ? tl('An “Insurance renewal” reminder follows the renewal date and rolls forward a year when you mark it done.') : tl('Add the renewal date and Garage reminds you before it lapses.'), fields: [
          { label: tl('Insurer'), k: 'insurer' }, { label: tl('Policy number'), k: 'policyNo', mono: true }, { label: tl('Cover type'), k: 'coverType', ph: tl('Agreed value, comprehensive') }, { label: tl('Agreed value'), k: 'agreedValue', num: true },
          { label: tl('Annual premium'), k: 'premium', num: true }, { label: tl('Claims phone'), k: 'claimsPhone', mono: true, ph: '13 00 00' }] }
      : { title: tl('Insurance'), note: tl('Just the basics for now. More fields (policy number, cover, premium) appear once you add the insurer.'), fields: [{ label: tl('Insurer'), k: 'insurer', ph: tl('e.g. Shannons'), wide: true }] },
    { title: tl('Mechanical'), note: tl('Oil, tyres, torque settings and part numbers live in Specs.'), fields: [
      { label: tl('Engine'), k: 'engine' }, { label: tl('Transmission'), k: 'transmission' }, { label: tl('Fuel system'), k: 'fuelSystem', options: ['Carburettor', 'Fuel injection', 'Diesel', 'Electric'], ph: looks ? tl('Looks like {toLowerCase}', { toLowerCase: looks.toLowerCase() }) : '' },
      { label: tl('Fuel type'), k: 'fuelType', options: [...FUELS, 'Electric', 'Hybrid'] },
      { label: tl('Driver sits on the'), k: 'driverSide', noBlank: true, options: [['', g.settings.driverSide === 'left' ? tl('Left (garage default)') : tl('Right (garage default)')], ['right', tl('Right')], ['left', tl('Left')]] }] },
    { title: tl('Ownership'), note: tl('Odometer reads {toLocaleString} {u}, the highest of your logs ({toLocaleString2}) and odometer updates. Enter a reading only if the car shows more.', { toLocaleString: calc.stats(car).odo.toLocaleString(locale()), u, toLocaleString2: logOdo.toLocaleString(locale()) }), fields: [
      { label: tl('Purchase date'), k: 'purchaseDate', type: 'date' }, { label: tl('Purchase price'), k: 'purchasePrice', num: true }, { label: tl('Odometer at purchase'), k: 'purchaseOdo', num: true, ph: tl('For cost per {u}', { u }) },
      { label: tl('Estimated value today'), k: 'estValue', num: true, ph: tl('Optional') }, { label: tl('Bought from'), k: 'boughtFrom', wide: true }, { label: tl('Odometer reading ({u})', { u }), k: 'odometer', num: true, ph: tl('Full reading, if higher') }] },
  ];

  // A rego or insurance reminder that doesn't follow the date on the car (one added by hand, or imported) gets called out.
  const odo = calc.stats(car).odo;
  const clash = ([['rego', 'rego', 'regoExpiry', 'expiry'], ['ins', 'insurance', 'insuranceRenewal', tl('renewal date')]] as const).flatMap(([auto, word, k, what]) => {
    const r = g.reminders.find(x => x.vid === vid && !x.done && x.dueDate && (x.auto === auto || (!x.auto && new RegExp(word === 'rego' ? '\\brego\\b|registration' : 'insurance', 'i').test(x.title))) && x.dueDate !== car[k]);
    return r ? [tl('The {word} reminder says “{short}”. Set the {what} so they match.', { word, short: calc.remInfo(r, odo).short, what })] : [];
  });
  const docs = car.docs || [];
  const [editing, setEditing] = useState<Record<string, boolean>>({});
  const uploadDoc = (kind: (typeof DOCS)[0][0], label: string) => pick(async f => {
    setDocMsg('');
    if (!/^image\//.test(f.type) && f.size > 25 * 1048576) { setDocMsg(tl('That file is over 25 MB. Save a smaller PDF or a photo of it.')); return; }
    try { const ref = await upload(f); store.update(g2 => addPaperwork(g2, vid, kind, [ref], me.id, calc.TODAY, label)); } // also a history entry, so each renewal's papers are kept
    catch (e) { setDocMsg((e as Error).message); }
  });
  const removeCar = () => nav.ask({ title: tl('Remove {x}?', { x: car.nickname || car.model }), body: tl('“{year} {make} {model}” and all its history, reminders, parts, tasks and notes will be deleted. Export a backup first if you might want it back.', { year: car.year, make: car.make, model: car.model }), label: tl('Delete vehicle'),
    fn: () => { store.update(g2 => { const boards = { ...g2.boards }, notes = { ...g2.notes }; delete boards[vid]; delete notes[vid];
      return { ...g2, vehicles: g2.vehicles.filter(x => x.id !== vid), records: g2.records.filter(x => x.vid !== vid), reminders: g2.reminders.filter(x => x.vid !== vid), parts: g2.parts.filter(x => x.vid !== vid), boards, notes }; }); nav.go({ view: 'home' }); } });
  const unsell = () => store.update(g2 => { const vehicles = g2.vehicles.map(x => (x.id === vid ? { ...x, sold: null } : x)); return track({ ...g2, vehicles, reminders: syncRego(vehicles, g2.reminders) }, me.id, vid, tx('undid the sale')); });
  const backup = () => { const { vehicles, records, reminders, parts, boards, notes, settings, shelf, consumables, tools } = g; download(`garage-backup-${today()}.json`, JSON.stringify({ app: 'garage', version: 3, vehicles, records, reminders, parts, boards, notes, settings, shelf, consumables, tools }, null, 2), 'application/json'); };

  const group = (gr: (typeof groups)[0]) => { const on = !!editing[gr.title]; return (
        <div key={gr.title} style={card}>
          <div className="card-h"><span className="card-t">{gr.title}</span><button className="link" onClick={() => setEditing({ ...editing, [gr.title]: !on })}>{on ? tl('Done') : tl('Edit')}</button></div>
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: 12 }}>
            {gr.fields.map(f => { const v = (car[f.k] as string | number | undefined) ?? f.def ?? ''; if (!on) {
              // Read mode: plain text, so nothing changes by accident and long values wrap.
              const opt = f.options?.map(o => (Array.isArray(o) ? o : [o, o])).find(o => String(o[0]) === String(v));
              const shown = opt ? opt[1] : v === '' ? '' : f.type === 'date' ? fdate(String(v)) : f.num && f.k !== 'year' ? Number(v).toLocaleString(locale()) : String(v);
              return <div key={String(f.k)} style={{ display: 'flex', flexDirection: 'column', gap: 4, gridColumn: f.wide ? '1 / -1' : 'auto', minWidth: 0 }}><span className="label">{f.label}</span><span className={f.mono || f.num ? 'mono' : undefined} style={{ fontSize: 14, color: shown ? 'var(--fg)' : 'var(--mut)', overflowWrap: 'anywhere' }}>{shown || '—'}</span></div>;
            } return (
              <label key={String(f.k)} style={{ display: 'flex', flexDirection: 'column', gap: 6, gridColumn: f.wide ? '1 / -1' : 'auto' }}>
                <span className="label">{f.label}</span>
                {f.options
                  ? <select className="field" style={{ padding: '0 10px' }} value={String(v)} onChange={onField(f)}>{!f.noBlank && <option value="">{tl('Not set')}</option>}{f.options.map(o => { const [ov, ol] = Array.isArray(o) ? o : [o, tl(o)]; return <option key={ov} value={ov}>{ol}</option>; })}</select>
                  : <><input className="field" type={f.type || (f.num ? 'number' : 'text')} placeholder={f.ph} value={String(v)} onChange={onField(f)} style={{ fontFamily: f.mono || f.num ? 'var(--mono)' : "'Geist',system-ui,sans-serif" }} />
                    {(f.k === 'odometer' || f.k === 'purchaseOdo') && <OdometerCamera ai={store.ai} aiEnabled={!!g.ai?.enabled} onReading={reading => setCar({ [f.k]: +reading } as Partial<Vehicle>)} />}
                  </>}
              </label>); })}
          </div>
          {gr.title === tl('Registration') && clash.map(t => <span key={t} role="status" style={{ fontSize: 13, color: 'var(--warn)', lineHeight: 1.45 }}>{t}</span>)}
          {gr.note && <span style={{ fontSize: 12, color: 'var(--mut)', lineHeight: 1.45 }}>{gr.note}</span>}
          {gr.title === tl('Identity') && vinOk(car.vin) && <span style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <button type="button" className="btn" disabled={vinBusy} onClick={fillFromVin} style={{ height: 32, fontSize: 13 }}>{vinBusy ? tl('Looking up…') : tl('Fill blanks from the VIN')}</button>
            {vinMsg && <span role={vinMsg.ok ? 'status' : 'alert'} style={{ fontSize: 12, lineHeight: 1.45, color: vinMsg.ok ? 'var(--mut)' : 'var(--down)' }}>{vinMsg.t}</span>}
          </span>}
          {(gr.title === tl('Registration') ? ['rego', 'rwc'] : gr.title === tl('Insurance') ? ['insurance'] : []).map(k => docs.find(d => d.kind === k)).filter(<T,>(d: T | undefined): d is T => !!d).map(d => <button key={d.id} type="button" className="plain" onClick={() => nav.preview(d)} title={tl('Open {name}', { name: d.name })} style={{ alignSelf: 'flex-start', maxWidth: '100%', fontSize: 12, color: 'var(--acc)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{DOCS.find(x => x[0] === d.kind)![1]}: {d.name}</button>)}
          {(gr.title === tl('Registration') || gr.title === tl('Insurance')) && !docs.some(d => (gr.title === tl('Insurance') ? ['insurance'] : ['rego', 'rwc']).includes(d.kind)) && <span style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('No paperwork yet. Upload it under Documents below, or email it in with {x} in the subject.', { x: gr.title === tl('Insurance') ? '#insurance' : '#rego' })}</span>}
        </div>
  ); };

  return <>
    <div style={{ columns: '3 340px', columnGap: 12 }}>
      {groups.slice(0, 2).map(group)}
      <div style={card}>
        <span className="card-t">{tl('Photo')}</span>
        <div style={{ height: 200, borderRadius: 14, overflow: 'hidden', background: 'var(--card2)' }}>
          {car.photo ? <div role="img" aria-label={tl('Car photo')} style={{ width: '100%', height: '100%', backgroundImage: `url("${car.photo}")`, backgroundSize: 'cover', backgroundPosition: `${shownFrame.x}% ${shownFrame.y}%`, transform: `scale(${shownFrame.zoom})`, transformOrigin: `${shownFrame.x}% ${shownFrame.y}%` }} />
            : <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, color: 'var(--mut)' }}>{tl('No photo yet')}</div>}
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <label className="btn-p" style={{ cursor: 'pointer' }}><Icon n="upload" s={15} />{car.photo ? tl('Replace photo') : tl('Upload photo')}
            <input type="file" accept="image/*" style={{ display: 'none' }} onChange={pick(async f => { setPhotoMsg(tl('Processing…')); try { const ref = await upload(f, 1200); setCar({ photo: ref.src, photoFrame: undefined }); setFrame(null); setPhotoMsg(''); } catch (e) { setPhotoMsg((e as Error).message); } })} /></label>
          {car.photo && !frame && <button className="btn" onClick={() => setFrame({ ...shownFrame })}>{tl('Reposition / crop')}</button>}
          {car.photo && <button className="btn" onClick={() => nav.ask({ title: tl('Remove the car photo?'), body: tl('The photo will be removed from this car.'), label: tl('Remove photo'), fn: () => { setCar({ photo: '', photoFrame: undefined }); setFrame(null); } })}>{tl('Remove')}</button>}
          <span role="status" style={{ fontSize: 12, color: 'var(--mut)' }}>{photoMsg}</span>
        </div>
        {frame && <div style={{ display: 'grid', gap: 10 }}>
          {(['x', 'y', 'zoom'] as const).map(k => <label key={k} style={{ display: 'grid', gap: 4, fontSize: 12 }}>{k === 'x' ? tl('Horizontal position') : k === 'y' ? tl('Vertical position') : tl('Zoom')}
            <input type="range" min={k === 'zoom' ? 1 : 0} max={k === 'zoom' ? 3 : 100} step={k === 'zoom' ? 0.05 : 1} value={frame[k]} onChange={e => setFrame({ ...frame, [k]: Number(e.target.value) })} />
          </label>)}
          <div style={{ display: 'flex', gap: 8 }}><button className="btn-p" onClick={() => { setCar({ photoFrame: frame }); setFrame(null); }}>{tl('Save crop')}</button><button className="btn" onClick={() => setFrame(null)}>{tl('Cancel')}</button><button className="btn" onClick={() => setFrame({ x: 50, y: 50, zoom: 1 })}>{tl('Reset')}</button></div>
        </div>}
      </div>

      <div style={card}>
        <div className="card-h" style={{ gap: 12 }}><span className="card-t">{tl('Workshop manual')}</span><span className="mono mut" style={{ fontSize: 11 }}>{mans.length ? tl('{length} file{x}', { length: mans.length, x: mans.length > 1 ? 's' : '' }) : ''}</span></div>
        <span style={{ fontSize: 12, color: 'var(--mut)', lineHeight: 1.45 }}>{tl('Upload the factory or Haynes manual as a PDF. When you ask AI about a task, it looks up the relevant pages here first and cites them.')}</span>
        {mans.map(m => (
          <div key={m.id} style={{ display: 'flex', gap: 12, alignItems: 'center', padding: '10px 12px', borderRadius: 12, background: 'var(--card2)' }}>
            <span className="mono" style={{ flex: 'none', fontSize: 10, fontWeight: 700, padding: '3px 6px', borderRadius: 4, background: 'var(--accs)', color: 'var(--acc)' }}>{(m.name.split('.').pop() || 'PDF').toUpperCase().slice(0, 4)}</span>
            <div style={{ flex: 1, minWidth: 0 }}><input aria-label={tl('Name for {name}', { name: m.name })} title={tl('{manualName} — click to rename', { manualName: manualName(m) })} placeholder={manualName(m)} defaultValue={m.title || ''} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
              onBlur={e => { const t = e.target.value.trim(); if (t !== (m.title || '')) store.update(g2 => ({ ...g2, vehicles: g2.vehicles.map(x => (x.id === vid ? { ...x, manuals: (x.manuals || []).map(y => (y.id === m.id ? { ...y, title: t || undefined } : y)) } : x)) })); }}
              style={{ width: '100%', fontSize: 14, fontWeight: 500, background: 'transparent', border: 0, padding: 0, color: 'var(--fg)', textOverflow: 'ellipsis' }} /><div className="mono mut" style={{ fontSize: 11 }}>{[m.title ? m.name : '', m.text ? `${m.pages} pages` : tl('Reading: {read} of {total} pages', { read: reads.get(m.id)?.read ?? 0, total: m.pages }), fmtSize(m.size), 'added ' + fdate(m.at.slice(0, 10))].filter(Boolean).join(' · ')}</div></div>
            <a className="btn" href={m.src} target="_blank" rel="noreferrer" style={{ height: 30, padding: '0 12px', fontSize: 12, textDecoration: 'none', color: 'var(--fg)' }}>{tl('Open')}</a>
            <button className="plain icon-btn ghost-del" title={tl('Remove manual')} aria-label={tl('Remove {manualName}', { manualName: manualName(m) })} onClick={() => nav.ask({ title: tl('Remove this manual?'), body: tl('“{manualName}” will be removed. AI help stops using it.', { manualName: manualName(m) }), label: tl('Remove manual'), fn: () => { clearJob(key); store.update(g2 => ({ ...g2, vehicles: g2.vehicles.map(x => (x.id === vid ? { ...x, manuals: (x.manuals || []).filter(y => y.id !== m.id) } : x)) })); } })} style={{ width: 30, height: 30, borderRadius: 9 }}><Icon n="trash" s={15} /></button>
          </div>
        ))}
        <label className="dashed" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); const fs = [...e.dataTransfer.files]; if (fs.length) job(tl('Waiting to read…'), () => addManuals(fs)); }} style={{ cursor: 'pointer', boxSizing: 'border-box', height: 44, borderRadius: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, fontSize: 13 }}><Icon n="upload" />{mans.length ? tl('Add more manuals') : tl('Upload workshop manuals (PDF)')}<input type="file" multiple accept="application/pdf,.pdf,.txt,.md" onChange={e => { const fs = [...(e.target.files || [])]; e.target.value = ''; if (fs.length) job(tl('Waiting to read…'), () => addManuals(fs)); }} style={{ display: 'none' }} /></label>
        <form onSubmit={e => { e.preventDefault(); job(tl('Downloading…'), fromLink); }} style={{ display: 'flex', gap: 8 }}>
          <input className="field" type="url" aria-label={tl('Link to a manual')} title={tl('A download link to a PDF, or a public share link from Google Drive, Dropbox, OneDrive or Nextcloud')} placeholder={tl('Or paste a link to the PDF (Drive, Dropbox, OneDrive…)')} value={link} onChange={e => setLink(e.target.value)} style={{ flex: 1, minWidth: 0, fontSize: 13 }} />
          <button className="btn" type="submit" disabled={!link.trim()} style={{ flex: 'none' }}>{tl('Import')}</button>
        </form>
        {manMsg && <span role={manMsg.ok ? 'status' : 'alert'} style={{ fontSize: 12, color: manMsg.ok ? 'var(--mut)' : 'var(--down)' }}>{manMsg.t}</span>}
      </div>
      <div style={card}>
        <div className="card-h" style={{ gap: 12 }}><span className="card-t">{tl('Documents')}</span><span className="mono mut" style={{ fontSize: 11 }}>{docs.length ? tl('{length} of 4', { length: docs.length }) : ''}</span></div>
        {DOCS.map(([k, label, hint]) => { const d = docs.find(x => x.kind === k); return (
          <div key={k} className="row" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0' }}>
            <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 14 }}>{label}</div>
              {d ? <button type="button" className="plain" onClick={() => nav.preview(d)} title={tl('Open {name}', { name: d.name })} style={{ display: 'block', maxWidth: '100%', textAlign: 'left', fontSize: 12, color: 'var(--acc)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{d.name} · {[fmtSize(d.size), fdate(d.at.slice(0, 10))].filter(Boolean).join(' · ')}</button>
                : <div style={{ fontSize: 12, color: 'var(--mut)' }}>{hint}</div>}</div>
            <label className="btn" style={{ height: 30, padding: '0 12px', fontSize: 12, flex: 'none', cursor: 'pointer' }}>{d ? tl('Replace') : tl('Upload')}<input type="file" accept="image/*,.pdf" style={{ display: 'none' }} onChange={uploadDoc(k, label)} aria-label={tl('Upload {toLowerCase}', { toLowerCase: label.toLowerCase() })} /></label>
            {d && <button type="button" className="plain ghost-del" onClick={() => nav.ask({ title: tl('Remove the {toLowerCase}?', { toLowerCase: label.toLowerCase() }), body: tl('The file will be removed from this car.'), label: tl('Remove'), fn: () => setCar({ docs: docs.filter(x => x.kind !== k) }) })} style={{ fontSize: 12, color: 'var(--mut)', flex: 'none' }}>{tl('Remove')}</button>}
          </div>); })}
        {docMsg && <span role="alert" style={{ fontSize: 12, color: 'var(--down)' }}>{docMsg}</span>}
      </div>

      {groups.slice(2).map(group)}
    </div>
    <span style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('Changes save as you type.')}</span>
    <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 20, padding: 20, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
      <div><div className="card-t">{tl('Service book and schedule')}</div><div style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('Photograph the service book\'s stamped pages to add them to the history, bring in a CSV exported from another app, or import the maker\'s service schedule as reminders. You check everything before it\'s added.')}</div></div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button className="btn" onClick={() => setBook(true)}><Icon n="camera" s={15} />{tl('Import from service book')}</button>
        <button className="btn" onClick={() => setCsv(true)}><Icon n="file" s={15} />{tl('Import from a file')}</button>
        <button className="btn" onClick={() => setSched(true)}><Icon n="file" s={15} />{tl('Import service schedule')}</button>
      </div>
    </div>
    <div style={{ background: 'var(--card)', border: '1px solid rgba(242,104,95,.25)', borderRadius: 20, padding: 20, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
      <div><div className="card-t">{tl('Sold it, or remove it')}</div><div style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('Mark as sold to archive the car and keep its history. Delete removes everything — export a backup first.')}</div></div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button className="btn" onClick={() => setPw(true)}>{tl('Export paperwork')}</button>
        <button className="btn" onClick={backup}>{tl('Export backup')}</button>
        <button className="btn" onClick={car.sold ? unsell : () => nav.open({ kind: 'sell', vid, form: { date: today(), price: '', to: '' } })} style={{ borderColor: 'var(--acc)' }}>{car.sold ? tl('Undo sale') : tl('Mark as sold')}</button>
        <button className="plain" onClick={removeCar} style={{ height: 36, padding: '0 14px', borderRadius: 999, background: 'rgba(242,104,95,.14)', color: 'var(--down)', fontSize: 13, fontWeight: 600, display: 'flex', alignItems: 'center' }}>{tl('Remove car')}</button>
      </div>
    </div>
    {book && <BookImport calc={calc} car={car} store={store} me={me} nav={nav} onClose={() => setBook(false)} />}
    {csv && <FileImport calc={calc} car={car} store={store} me={me} nav={nav} onClose={() => setCsv(false)} />}
    {sched && <ScheduleImport calc={calc} car={car} store={store} me={me} nav={nav} onClose={() => setSched(false)} />}
    {pw && <Paperwork calc={calc} car={car} store={store} me={me.id} seller0={me.name !== 'You' ? me.name : ''} onClose={() => setPw(false)} />}
  </>;
}
