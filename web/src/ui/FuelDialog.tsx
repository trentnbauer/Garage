import { useState } from 'react';
import { saveRecord, type RecForm } from '../lib/actions.ts';
import { type Calc, sdate, fillCheck, FUELS, lastGrade, type User, odoCheck, fuelOver } from '../lib/model.ts';
import type { Store } from '../lib/store.ts';
import { dataUrl, shrink } from '../lib/files.ts';
import type { Nav } from '../App.tsx';
import { CarList, Chips, DateField, DrivingChips, Stepped, USE } from './Stepped.tsx';
import { Icon } from './icons.tsx';
import { OdometerCamera } from './OdometerCamera.tsx';
import { tl, locale } from '../lib/i18n.ts';

export type FuelDlg = { kind: 'record'; vid: string; form: RecForm; pick?: boolean };
/** The warning under an odometer or fuel field: red stops the save, amber is a heads-up, hint is a quiet note. */
export function FieldNote({ c, id }: { c: { kind: '' | 'red' | 'amber' | 'hint'; text: string }; id?: string }) {
  if (!c.kind || !c.text) return null;
  if (c.kind === 'hint') return <span id={id} style={{ gridColumn: '1/-1', fontSize: 12, color: 'var(--mut)', lineHeight: 1.45 }}>{c.text}</span>;
  const col = c.kind === 'red' ? 'var(--down)' : 'var(--warn)';
  return <div id={id} role={c.kind === 'red' ? 'alert' : 'status'} style={{ gridColumn: '1/-1', display: 'flex', gap: 8, padding: '10px 12px', borderRadius: 12, background: `color-mix(in srgb, ${col} 12%, transparent)`, color: col, fontSize: 13, lineHeight: 1.45 }}>
    <Icon n="alert" s={16} w={2.2} style={{ flex: 'none', marginTop: 1 }} /><span>{c.text}</span></div>;
}
export const noteLine = (k: string) => (k === 'red' ? 'var(--down)' : k === 'amber' ? 'var(--warn)' : undefined);

const short = (x: string) => x.replace(/^Petrol — /, '').replace(' / ', ' ');

/** Add fill-up: which car (only when picking from more than one), then everything on one screen, full tank by default. */
export function FuelDialog({ d, set, calc, store, me, narrow, close }: { d: FuelDlg; set: (d: FuelDlg) => void; calc: Calc; store: Store; me: User; nav: Nav; narrow: boolean; close: () => void }) {
  const g = calc.g, u = calc.u, f = d.form, vid = d.vid, vol = u === 'km' ? 'L' : 'gal', pu = g.settings.fuelCents ? '¢' : calc.cur;
  const [pick] = useState(!!d.pick), steps = pick ? 2 : 1;
  const [step, setStep] = useState(1), at = pick ? step : 2; // at: 1 car, 2 the fill-up
  const v = g.vehicles.find(x => x.id === vid)!, odo = calc.stats(v).odo, name = v.nickname || v.model;
  const up = (p: Partial<RecForm>) => set({ ...d, form: { ...f, ...p } });
  const live = g.vehicles.filter(x => !x.sold);
  const lastFill = (id: string) => g.records.filter(r => r.vid === id && r.type === 'Fuel').sort((a, b) => b.date.localeCompare(a.date))[0];
  const c = +f.cost || 0, gal = +(f.gallons || 0), ppu = +(f.ppu || 0) / (g.settings.fuelCents ? 100 : 1), byPpu = f.fuelBy === 'ppu';
  const litres = byPpu ? (ppu ? c / ppu : 0) : gal;
  const chk = fillCheck(g, vid, +f.odo || 0, litres, u);
  const fillAs = f.fillAs || (chk?.verdict === 'missed' ? 'missed' : 'full');
  const odoErr = (f as { odoErr?: string }).odoErr;
  const oc = odoErr ? { kind: 'red' as const, text: odoErr } : odoCheck(g, vid, f.odo, f.date, { u, perDay: calc.kmPerDay(vid), strict: true }), over = fuelOver(v, litres, u);

  const [scan, setScan] = useState<{ busy?: boolean; ok?: boolean; msg: string } | null>(null);
  const scanPhoto = async (file: File) => {
    setScan({ busy: true, msg: tl('Reading the photo…') });
    const { ocrImage } = await import('../lib/receipt.ts'), { parseFuel, askFuel, toForm } = await import('../lib/fuelscan.ts');
    const text = await ocrImage(file).catch(() => '');
    let s = parseFuel(text), aiErr = '';
    if (!(s.total && s.volume) && g.ai?.enabled) {
      setScan({ busy: true, msg: tl('Couldn’t read it all. Asking AI…') });
      try { const a = await askFuel(store.ai, text, await shrink(file, 1280, 0.8).then(dataUrl)); s = { ...a, ...Object.fromEntries(Object.entries(s).filter(([, x]) => x)) }; }
      catch (e) { aiErr = (e as Error).message; }
    }
    s = toForm(s, u);
    const p: Partial<RecForm> = {};
    if (s.total) p.cost = String(s.total);
    if (s.volume) Object.assign(p, { gallons: String(s.volume), fuelBy: 'vol' });
    else if (s.ppu) Object.assign(p, { ppu: String(g.settings.fuelCents ? Math.round(s.ppu * 1000) / 10 : s.ppu), fuelBy: 'ppu' });
    if (s.grade) p.title = s.grade;
    const got = [s.total ? calc.money(s.total, true) : '', s.volume ? `${s.volume} ${vol}` : s.ppu ? `${calc.ppu(s.ppu)}/${vol}` : '', s.grade || ''].filter(Boolean);
    if (Object.keys(p).length) up(p);
    setScan(got.length ? { ok: true, msg: tl('Filled from the photo{x}: {join}. Check them before saving.{x2}', { x: s.ai ? tl(' by AI') : '', join: got.join(' · '), x2: s.other ? tl(' The receipt is in {x} but this garage counts in {x2}, so enter the volume yourself: Garage doesn’t convert.', { x: s.other === 'L' ? 'litres' : 'gallons', x2: vol === 'L' ? 'litres' : 'gallons' }) : '' }) }
      : { msg: aiErr ? tl('Couldn’t read the amounts, and AI couldn’t either: {aiErr}', { aiErr }) : tl('Couldn’t read the amounts from that photo.{x} Try a sharper, straight-on photo, or enter them.', { x: g.ai?.enabled ? '' : tl(' With AI help on, AI can try.') }) });
  };

  const save = () => {
    const r = saveRecord(g, vid, { ...f, ppu: String(ppu), partial: fillAs === 'partial', missed: fillAs === 'missed' }, me.id, calc.TODAY);
    if ('odoErr' in r) { up({ odoErr: r.odoErr } as Partial<RecForm>); return; }
    store.update(() => r.g); close();
  };
  const next = () => (at === 2 ? save() : setStep(step + 1));
  const lf = lastFill(vid), gradeFrom = lf?.title && lf.title === f.title ? tl('Last used on the {name}.', { name }) : v.fuelType && v.fuelType === f.title ? tl('This car’s fuel type, from Details.') : '';
  const grades = [...new Set([f.title, lastGrade(g, vid), ...FUELS].filter(Boolean))];
  

  return (
    <Stepped kicker={tl('Add fill-up')} step={step} steps={steps} title={at === 1 ? tl('Which car?') : tl('Add fill-up')} sub={at === 2 ? name : undefined} narrow={narrow} fuel tall onClose={close} onBack={step > 1 ? () => setStep(step - 1) : undefined}
      next={at === 2 ? tl('Save fill-up') : tl('Next')} final={at === 2} onNext={next} nextOff={at === 2 && (!(c || gal || ppu) || oc.kind === 'red')}>
      {at === 1 && <CarList cars={live} vid={vid} onPick={id => set({ ...d, vid: id, form: { ...f, title: lastGrade(g, id), fillAs: undefined } })}
        sub={x => { const l = lastFill(x.id); return [USE[x.usage || 'weekend'], l ? tl('last fill {date}', { date: sdate(l.date) }) : tl('no fill-ups yet')].join(' · '); }} />}

      {at === 2 && <>
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: 12, alignItems: 'start' }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><span className="label">{tl('Date')}</span><DateField label={tl('Date')} value={f.date} onChange={x => up({ date: x })} /></label>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><span className="label">{tl('Odometer ({u})', { u })}</span>
            <OdometerCamera ai={store.ai} aiEnabled={!!g.ai?.enabled} onReading={reading => up({ odo: reading, odoErr: '' } as Partial<RecForm>)}>
              <input className="field mono" type="number" inputMode="numeric" aria-label={tl('Odometer ({u})', { u })} placeholder={odo.toLocaleString(locale())} aria-invalid={oc.kind === 'red'} aria-describedby="fill-odo" value={f.odo} style={{ borderColor: noteLine(oc.kind), paddingRight: 44 }} onChange={e => up({ odo: e.target.value, odoErr: '' } as Partial<RecForm>)} />
            </OdometerCamera></div>
          <FieldNote id="fill-odo" c={oc} />
          <div style={{ gridColumn: '1/-1', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <label className="plain" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 44, borderRadius: 999, border: '1px solid var(--fuel)', background: 'color-mix(in srgb, var(--fuel) 16%, transparent)', fontSize: 14, fontWeight: 600, color: 'var(--fg)', cursor: scan?.busy ? 'progress' : 'pointer' }}>
              <Icon n="camera" s={18} />{scan?.busy ? tl('Reading…') : tl('Scan pump or receipt')}
              <input type="file" accept="image/*" capture="environment" disabled={scan?.busy} onChange={e => { const fl = e.target.files?.[0]; e.target.value = ''; if (fl) void scanPhoto(fl); }} style={{ display: 'none' }} />
            </label>
            {scan && <span role="status" style={{ fontSize: 12, lineHeight: 1.45, color: scan.busy ? 'var(--mut)' : scan.ok ? 'var(--up)' : 'var(--down)' }}>{scan.msg}</span>}
          </div>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><span className="label" style={{ height: 24, display: 'flex', alignItems: 'center' }}>{tl('Cost')}</span>
            <input className="field mono" type="number" inputMode="decimal" step="0.01" aria-label={tl('Cost')} placeholder={calc.cur + ' 0.00'} value={f.cost} onChange={e => up({ cost: e.target.value })} /></label>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ height: 24, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
              <span className="label" style={{ minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{byPpu ? tl('Price ({pu}/{vol})', { pu, vol }) : tl('Fuel ({vol})', { vol })}</span>
              <div role="tablist" aria-label={tl('Enter fuel as')} style={{ flex: 'none', whiteSpace: 'nowrap', display: 'flex', gap: 2, padding: 2, background: 'var(--card2)', borderRadius: 8 }}>
                {([['vol', vol], ['ppu', pu + '/' + vol]] as const).map(([k, l]) => { const on = (f.fuelBy || 'vol') === k; return <button key={k} type="button" role="tab" aria-selected={on} className="plain mono" onClick={() => up({ fuelBy: k })} style={{ padding: '2px 8px', borderRadius: 6, fontSize: 11, background: on ? 'var(--acc)' : 'transparent', color: on ? 'var(--accfg)' : 'var(--mut)' }}>{l}</button>; })}
              </div>
            </div>
            {byPpu ? <input className="field mono" aria-label={tl('Price per {vol}', { vol })} type="number" inputMode="decimal" step={g.settings.fuelCents ? '0.1' : '0.001'} value={f.ppu || ''} style={{ borderColor: noteLine(over ? 'amber' : '') }} onChange={e => up({ ppu: e.target.value })} />
              : <input className="field mono" aria-label={tl('Fuel added ({vol})', { vol })} type="number" inputMode="decimal" step="0.01" value={f.gallons || ''} style={{ borderColor: noteLine(over ? 'amber' : '') }} onChange={e => up({ gallons: e.target.value })} />}
          </div>
          <FieldNote c={{ kind: over ? 'amber' : '', text: over }} />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span className="label">{tl('Fuel grade')}</span>
          <Chips label={tl('Fuel grade')} value={f.title} onPick={x => up({ title: x })} opts={grades.map(x => [x, short(x)] as [string, string])} />
          {gradeFrom && <span style={{ fontSize: 12, color: 'var(--mut)' }}>{gradeFrom}</span>}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div role="radiogroup" aria-label={tl('Tank')} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, padding: 4, borderRadius: 14, background: 'var(--card2)' }}>
            {([['full', tl('Full tank')], ['partial', tl('Partial')]] as const).map(([k, l]) => { const on = k === 'partial' ? fillAs === 'partial' : fillAs !== 'partial'; return (
              <button key={k} type="button" role="radio" aria-checked={on} className="plain" onClick={() => up({ fillAs: k })}
                style={{ height: 36, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 10, fontSize: 14, fontWeight: on ? 600 : 400, background: on ? 'var(--fuel)' : 'transparent', color: on ? 'var(--fuelfg)' : 'var(--mut)' }}>{l}</button>); })}
          </div>
          <span className="mono" style={{ fontSize: 12, color: 'var(--mut)', lineHeight: 1.45 }}>{fillAs === 'partial' ? tl('Topped up, not to the top. Rolls into the next full tank.')
            : [chk?.dist ? tl('{dist} since the last full tank', { dist: calc.dist(chk.dist) }) : '', chk?.econ && fillAs === 'full' ? `${(u === 'km' ? 100 / chk.econ : chk.econ).toFixed(1)} ${u === 'km' ? 'L/100km' : 'mpg'}` : '', litres && c ? calc.ppu(c / litres) + '/' + vol : ''].filter(Boolean).join(' · ') || tl('Filled to the top. Economy is worked out between full tanks.')}</span>
        </div>
        {chk?.verdict === 'missed' && <div role="status" style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '12px 14px', borderRadius: 12, background: 'rgba(232,176,75,.12)', color: 'var(--warn)', fontSize: 13, lineHeight: 1.45 }}>
          <span style={{ display: 'flex', gap: 8 }}><Icon n="alert" s={16} w={2.2} style={{ flex: 'none', marginTop: 1 }} />{tl('{dist} since the last fill-up is more than one tank usually gets. Was one not logged?', { dist: calc.dist(chk.gap) })}</span>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, paddingLeft: 24, cursor: 'pointer' }}><input type="checkbox" checked={fillAs === 'missed'} onChange={e => up({ fillAs: e.target.checked ? 'missed' : 'full' })} style={{ accentColor: 'var(--warn)' }} />{tl('I missed logging a fill-up')}</label>
        </div>}
        <DrivingChips value={f.driving} onPick={driving => up({ driving })} />
        <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><span className="label">{tl('Notes')}</span>
          <input className="field" placeholder={tl('Optional')} value={f.notes} onChange={e => up({ notes: e.target.value })} /></label>
      </>}
    </Stepped>
  );
}
