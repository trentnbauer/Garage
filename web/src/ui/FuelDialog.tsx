import { useState } from 'react';
import { saveRecord, type RecForm } from '../lib/actions.ts';
import { type Calc, fdate, fillCheck, FUELS, lastGrade, type User } from '../lib/model.ts';
import type { Store } from '../lib/store.ts';
import { dataUrl, shrink } from '../lib/files.ts';
import type { Nav } from '../App.tsx';
import { CarList, Chips, Choice, DateField, Stepped, USE } from './Stepped.tsx';
import { Icon } from './icons.tsx';

export type FuelDlg = { kind: 'record'; vid: string; form: RecForm; pick?: boolean };
const short = (x: string) => x.replace(/^Petrol — /, '').replace(' / ', ' ');

/** Add fill-up in three steps: which car (whenever there's more than one; it starts on the car you're in), how much fuel, full tank or partial. */
export function FuelDialog({ d, set, calc, store, me, narrow, close }: { d: FuelDlg; set: (d: FuelDlg) => void; calc: Calc; store: Store; me: User; nav: Nav; narrow: boolean; close: () => void }) {
  const g = calc.g, u = calc.u, f = d.form, vid = d.vid, vol = u === 'km' ? 'L' : 'gal', pu = g.settings.fuelCents ? '¢' : calc.cur;
  const [pick] = useState(!!d.pick), steps = pick ? 3 : 2;
  const [step, setStep] = useState(1), at = pick ? step : step + 1; // at: 1 car, 2 fuel, 3 full or partial
  const v = g.vehicles.find(x => x.id === vid)!, odo = calc.stats(v).odo, name = v.nickname || v.model;
  const up = (p: Partial<RecForm>) => set({ ...d, form: { ...f, ...p } });
  const live = g.vehicles.filter(x => !x.sold);
  const lastFill = (id: string) => g.records.filter(r => r.vid === id && r.type === 'Fuel').sort((a, b) => b.date.localeCompare(a.date))[0];
  const c = +f.cost || 0, gal = +(f.gallons || 0), ppu = +(f.ppu || 0) / (g.settings.fuelCents ? 100 : 1), byPpu = f.fuelBy === 'ppu';
  const litres = byPpu ? (ppu ? c / ppu : 0) : gal;
  const chk = fillCheck(g, vid, +f.odo || 0, litres, u);
  const fillAs = f.fillAs || (chk?.verdict === 'missed' ? 'missed' : 'partial');
  const odoErr = (f as { odoErr?: string }).odoErr;

  const [scan, setScan] = useState<{ busy?: boolean; ok?: boolean; msg: string } | null>(null);
  const scanPhoto = async (file: File) => {
    setScan({ busy: true, msg: 'Reading the photo…' });
    const { ocrImage } = await import('../lib/receipt.ts'), { parseFuel, askFuel, toForm } = await import('../lib/fuelscan.ts');
    const text = await ocrImage(file).catch(() => '');
    let s = parseFuel(text), aiErr = '';
    if (!(s.total && s.volume) && g.ai?.enabled) {
      setScan({ busy: true, msg: 'Couldn’t read it all. Asking AI…' });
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
    setScan(got.length ? { ok: true, msg: `Filled from the photo${s.ai ? ' by AI' : ''}: ${got.join(' · ')}. Check them before saving.${s.other ? ` The receipt is in ${s.other === 'L' ? 'litres' : 'gallons'} but this garage counts in ${vol === 'L' ? 'litres' : 'gallons'}, so enter the volume yourself: Garage doesn’t convert.` : ''}` }
      : { msg: aiErr ? `Couldn’t read the amounts, and AI couldn’t either: ${aiErr}` : `Couldn’t read the amounts from that photo.${g.ai?.enabled ? '' : ' With AI help on, AI can try.'} Try a sharper, straight-on photo, or enter them.` });
  };

  const save = () => {
    const r = saveRecord(g, vid, { ...f, ppu: String(ppu), partial: fillAs === 'partial', missed: fillAs === 'missed' }, me.id, calc.TODAY);
    if ('odoErr' in r) { up({ odoErr: r.odoErr } as Partial<RecForm>); setStep(pick ? 2 : 1); return; }
    store.update(() => r.g); close();
  };
  const next = () => (at === 3 ? save() : setStep(step + 1));
  const lf = lastFill(vid), gradeFrom = lf?.title && lf.title === f.title ? `Last used on the ${name}.` : v.fuelType && v.fuelType === f.title ? `This car’s fuel type, from Details.` : '';
  const grades = [...new Set([f.title, lastGrade(g, vid), ...FUELS].filter(Boolean))];
  const titles = ['Which car?', 'How much fuel?', 'Full tank or partial?'];

  return (
    <Stepped kicker="Add fill-up" step={step} steps={steps} title={titles[at - 1]} narrow={narrow} fuel onClose={close} onBack={step > 1 ? () => setStep(step - 1) : undefined}
      next={at === 3 ? 'Save fill-up' : 'Next'} final={at === 3} onNext={next} nextOff={at === 2 && !(c || gal || ppu)}>
      {at === 1 && <CarList cars={live} vid={vid} onPick={id => set({ ...d, vid: id, form: { ...f, title: lastGrade(g, id), fillAs: undefined } })}
        sub={x => { const l = lastFill(x.id); return [USE[x.usage || 'weekend'], l ? 'last fill ' + fdate(l.date).replace(/ \d{4}$/, '') : 'no fill-ups yet'].join(' · '); }} />}

      {at === 2 && <>
        <label className="plain" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 44, borderRadius: 999, border: '1px dashed var(--line2)', fontSize: 14, color: 'var(--mut)', cursor: scan?.busy ? 'progress' : 'pointer' }}>
          <Icon n="camera" s={16} />{scan?.busy ? 'Reading…' : 'Scan pump or receipt'}
          <input type="file" accept="image/*" capture="environment" disabled={scan?.busy} onChange={e => { const fl = e.target.files?.[0]; e.target.value = ''; if (fl) void scanPhoto(fl); }} style={{ display: 'none' }} />
        </label>
        {scan && <span role="status" style={{ fontSize: 12, lineHeight: 1.45, color: scan.busy ? 'var(--mut)' : scan.ok ? 'var(--up)' : 'var(--down)' }}>{scan.msg}</span>}
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(0,1fr)', gap: 12, alignItems: 'end' }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><span className="label">Date</span><DateField label="Date" value={f.date} onChange={x => up({ date: x })} /></label>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><span className="label">Odometer ({u})</span>
            <input className="field mono" type="number" inputMode="numeric" aria-label={`Odometer (${u})`} placeholder={odo.toLocaleString()} value={f.odo} onChange={e => up({ odo: e.target.value, odoErr: '' } as Partial<RecForm>)} /></label>
          {odoErr && <span role="alert" style={{ gridColumn: '1/-1', fontSize: 12, color: 'var(--down)' }}>{odoErr}</span>}
          <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><span className="label">Cost</span>
            <input className="field mono" type="number" inputMode="decimal" step="0.01" aria-label="Cost" placeholder={calc.cur + ' 0.00'} value={f.cost} onChange={e => up({ cost: e.target.value })} /></label>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
              <span className="label" style={{ minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{byPpu ? `Price (${pu}/${vol})` : `Fuel (${vol})`}</span>
              <div role="tablist" aria-label="Enter fuel as" style={{ display: 'flex', gap: 2, padding: 2, background: 'var(--card2)', borderRadius: 8 }}>
                {([['vol', vol], ['ppu', pu + '/' + vol]] as const).map(([k, l]) => { const on = (f.fuelBy || 'vol') === k; return <button key={k} type="button" role="tab" aria-selected={on} className="plain mono" onClick={() => up({ fuelBy: k })} style={{ padding: '2px 8px', borderRadius: 6, fontSize: 11, background: on ? 'var(--acc)' : 'transparent', color: on ? 'var(--accfg)' : 'var(--mut)' }}>{l}</button>; })}
              </div>
            </div>
            {byPpu ? <input className="field mono" aria-label={`Price per ${vol}`} type="number" inputMode="decimal" step={g.settings.fuelCents ? '0.1' : '0.001'} value={f.ppu || ''} onChange={e => up({ ppu: e.target.value })} />
              : <input className="field mono" aria-label={`Fuel added (${vol})`} type="number" inputMode="decimal" step="0.01" value={f.gallons || ''} onChange={e => up({ gallons: e.target.value })} />}
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <span className="label">Fuel grade</span>
          <Chips label="Fuel grade" value={f.title} onPick={x => up({ title: x })} opts={grades.map(x => [x, short(x)] as [string, string])} />
          {gradeFrom && <span style={{ fontSize: 12, color: 'var(--mut)' }}>{gradeFrom}</span>}
        </div>
      </>}

      {at === 3 && <>
        <div className="mono" style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '12px 14px', borderRadius: 12, background: 'var(--card2)', fontSize: 13 }}>
          <span style={{ fontFamily: 'inherit' }}>{name} · {+litres.toFixed(2)} {vol}</span>
          <span>{[c ? calc.money(c, true) : '', litres && c ? calc.ppu(c / litres) + '/' + vol : ''].filter(Boolean).join(' · ')}</span>
        </div>
        <Choice radio on={fillAs !== 'full'} onClick={() => up({ fillAs: 'partial' })} color="var(--warn)" tintBg="rgba(232,176,75,.12)" title="Partial fill" sub="Topped up, not to the top. Rolls into the next full tank." />
        <Choice radio on={fillAs === 'full'} onClick={() => up({ fillAs: 'full' })} color="var(--warn)" tintBg="rgba(232,176,75,.12)" title="Full tank" sub="Filled to the top. Economy is worked out between full tanks." />
        {chk?.verdict === 'missed' && <div role="status" style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '12px 14px', borderRadius: 12, background: 'rgba(232,176,75,.12)', color: 'var(--warn)', fontSize: 13, lineHeight: 1.45 }}>
          <span style={{ display: 'flex', gap: 8 }}><Icon n="alert" s={16} w={2.2} style={{ flex: 'none', marginTop: 1 }} />{calc.dist(chk.gap)} since the last fill-up is more than one tank usually gets. Was one not logged?</span>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, paddingLeft: 24, cursor: 'pointer' }}><input type="checkbox" checked={fillAs === 'missed'} onChange={e => up({ fillAs: e.target.checked ? 'missed' : 'partial' })} style={{ accentColor: 'var(--warn)' }} />I missed logging a fill-up</label>
        </div>}
        <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><span className="label">Notes</span>
          <input className="field" placeholder="Optional" value={f.notes} onChange={e => up({ notes: e.target.value })} /></label>
      </>}
    </Stepped>
  );
}
