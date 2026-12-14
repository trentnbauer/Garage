import { useState } from 'react';
import type { Nav } from '../App.tsx';
import type { Calc, User, Vehicle } from '../lib/model.ts';
import type { Store } from '../lib/store.ts';
import { type AppFile, detectApp } from '../lib/appimport.ts';
import { applyMap, askMap, FIELDS, guessMap, type ImportMap, importRows, isDup, parseCsv, REC_TYPES, typeValues, unitClash } from '../lib/fileimport.ts';
import type { RecType } from '../lib/model.ts';
import { Modal } from './Dialog.tsx';
import { Icon } from './icons.tsx';

const SHOW = 200; // rows listed for checking; the rest are added as matched

/** Another app's export (CSV and the like) → AI, or the owner, matches its columns → the owner checks the rows → they join the history. */
export function FileImport({ calc, car, store, me, nav, onClose }: { calc: Calc; car: Vehicle; store: Store; me: User; nav: Nav; onClose: () => void }) {
  const g = calc.g, aiOn = !!g.ai?.enabled, u = calc.u;
  const [file, setFile] = useState<{ name: string; head: string[]; rows: string[][] } | null>(null);
  const [map, setMap] = useState<ImportMap | null>(null), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [ai, setAi] = useState(false);
  const [off, setOff] = useState<Set<number>>(new Set());
  const [known, setKnown] = useState<AppFile[] | null>(null); // a file from an app Garage knows the format of

  const open = async (f: File) => {
    setErr(''); setMap(null); setFile(null); setKnown(null); setAi(false);
    if (f.size > 20 * 1024 * 1024) return setErr('That file is over 20 MB. Export a smaller date range.');
    const text = await f.text(), app = detectApp(text);
    if (app) { setKnown(app); return useApp(app[0], f.name); }
    if (/\.json$/i.test(f.name)) return setErr('That JSON file isn’t one Garage knows. May and OdoDash backups (data.json) work; for anything else, export a CSV.');
    const all = parseCsv(text);
    if (all.length < 2 || all[0].length < 2) return setErr('No columns could be read. Choose a CSV or other delimited text file with a header row.');
    const [head, ...rows] = all, fl = { name: f.name, head, rows };
    setFile(fl);
    let m = guessMap(head, rows);
    if (aiOn) {
      setBusy(true);
      try { m = await askMap(store.ai, head, rows, u); setAi(true); } catch (e) { setErr(`AI couldn’t match the columns (${(e as Error).message}). Garage matched them by name instead: check them below.`); }
      setBusy(false);
    }
    pick(m, fl.rows);
  };
  const useApp = (a: AppFile, name: string) => { const fl = { name, head: a.head, rows: a.rows }; setFile(fl); if (!a.rows.length) setErr(`${a.label} has no entries to import.`); pick(a.map, fl.rows); };
  const pick = (m: ImportMap, rows = file!.rows) => {
    setMap(m);
    setOff(new Set(applyMap(rows, m, calc.TODAY).flatMap((e, i) => (isDup(g, car.id, e) ? [i] : [])))); // already in the history: left unticked
  };
  const got = file && map ? applyMap(file.rows, map, calc.TODAY) : [], clash = map ? unitClash(map, u, got.some(e => e.volume)) : '';
  const chosen = got.filter((_, i) => !off.has(i)), dups = got.filter(e => isDup(g, car.id, e)).length;
  const col = (f: keyof ImportMap['cols'], v: string) => { const cols = { ...map!.cols }; if (v === '') delete cols[f]; else cols[f] = +v; pick({ ...map!, cols }); };
  const add = () => {
    store.update(g2 => importRows(g2, car.id, chosen, file!.name, me.id));
    nav.say(`Added ${chosen.length} entr${chosen.length === 1 ? 'y' : 'ies'} to the history`);
    onClose();
  };
  const sel = { height: 36, padding: '0 10px', minWidth: 0 };

  return <Modal title="Import from a file" sub={map ? `Check how the columns were matched${ai ? ' by AI' : ''}, and the entries they make. Untick anything you don’t want.` : 'Export your log from another app as a CSV (or any file with a header row and one entry per line), then choose it here.'} onClose={onClose} width={720}>
    <label className="btn" style={{ alignSelf: 'flex-start', cursor: busy ? 'default' : 'pointer', padding: '0 16px', height: 44 }}>
      <Icon n="file" s={16} />{file ? 'Choose another file' : 'Choose a file'}
      <input type="file" accept=".csv,.tsv,.txt,.json,application/json,text/csv,text/plain,text/tab-separated-values" disabled={busy} aria-label="File to import" style={{ display: 'none' }}
        onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) open(f); }} />
    </label>
    {!file && <span style={{ fontSize: 12, color: 'var(--mut)' }}>{aiOn ? '✦ AI matches the columns. It sees only the column names, the first 5 rows and the words used in columns like Type.' : 'Garage matches the columns by their names, and you can change any of them. With AI help on, AI matches them.'}</span>}
    {known && <span role="status" style={{ fontSize: 13, color: 'var(--mut)' }}>Recognised as a {known[0].app} export, so the columns are already matched.{known.length > 1 && <> This file has {known.length} vehicles. Entries go onto this car; pick the one to import: <select className="field" aria-label="Vehicle in the file" style={{ height: 30, padding: '0 8px', marginLeft: 4 }} defaultValue={0} onChange={e => useApp(known[+e.target.value], file!.name)}>{known.map((k, i) => <option key={i} value={i}>{k.label}</option>)}</select></>}</span>}
    {busy && <span role="status" style={{ fontSize: 13, color: 'var(--mut)' }}>✦ Matching the columns…</span>}
    {err && <span role="alert" style={{ fontSize: 13, color: 'var(--warn)' }}>{err}</span>}
    {file && map && !busy && <>
      <div role="group" aria-label="Column for each field" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 8 }}>
        {FIELDS.map(([f, label]) => <label key={f} style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: 'var(--mut)' }}>{label}
          <select className="field" style={sel} value={map.cols[f] ?? ''} onChange={e => col(f, e.target.value)}>
            <option value="">— none —</option>
            {file.head.map((h, i) => <option key={i} value={i}>{h || `Column ${i + 1}`}</option>)}
          </select>
        </label>)}
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: 'var(--mut)' }}>Rows without a type are
          <select className="field" style={sel} value={map.kind} onChange={e => pick({ ...map, kind: e.target.value as ImportMap['kind'] })}><option value="service">Service history</option><option value="fuel">Fill-ups</option></select>
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: 'var(--mut)' }}>Dates are written
          <select className="field" style={sel} value={map.dates} onChange={e => pick({ ...map, dates: e.target.value as ImportMap['dates'] })}><option value="dmy">Day/month/year</option><option value="mdy">Month/day/year</option><option value="ymd">Year-month-day</option></select>
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: 'var(--mut)' }}>Odometer in
          <select className="field" style={sel} value={map.odoUnit} onChange={e => pick({ ...map, odoUnit: e.target.value as ImportMap['odoUnit'] })}><option value="km">Kilometres</option><option value="mi">Miles</option></select>
        </label>
        <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: 'var(--mut)' }}>Fuel in
          <select className="field" style={sel} value={map.volUnit} onChange={e => pick({ ...map, volUnit: e.target.value as ImportMap['volUnit'] })}><option value="L">Litres</option><option value="gal">Gallons</option></select>
        </label>
      </div>
      {typeValues(file.rows, map).length > 0 && <div role="group" aria-label="What each type in the file is" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <span className="label">Types in the file</span>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 8 }}>
          {typeValues(file.rows, map).map(([v, t]) => <label key={v} style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: 'var(--mut)' }}>{v}
            <select className="field" style={sel} value={t} onChange={e => pick({ ...map, types: { ...map.types, [v]: e.target.value as RecType } })}>{REC_TYPES.map(x => <option key={x}>{x}</option>)}</select>
          </label>)}
        </div>
      </div>}
      <span style={{ fontSize: 12, color: 'var(--mut)' }}>
        {got.length} of {file.rows.length} rows make an entry{file.rows.length > got.length ? ' (rows with no real date, a future date or no description are skipped)' : ''}.
        {dups > 0 && ` ${dups} already in the history ${dups === 1 ? 'is' : 'are'} unticked.`}
      </span>
      {clash && <span role="alert" style={{ fontSize: 12, color: 'var(--down)' }}>{clash}</span>}
      {got.length > 0 && <div style={{ display: 'flex', flexDirection: 'column', border: '1px solid var(--line)', borderRadius: 14, maxHeight: 360, overflowY: 'auto' }}>
        {got.slice(0, SHOW).map((e, i) => <label key={i} style={{ display: 'flex', gap: 10, alignItems: 'center', padding: '8px 14px', borderTop: i ? '1px solid var(--line)' : undefined, opacity: off.has(i) ? 0.5 : 1, fontSize: 13, cursor: 'pointer' }}>
          <input type="checkbox" checked={!off.has(i)} onChange={() => setOff(s => { const n = new Set(s); if (n.has(i)) n.delete(i); else n.add(i); return n; })} style={{ width: 18, height: 18, flex: 'none' }} />
          <span className="mono" style={{ flex: 'none', color: 'var(--mut)' }}>{e.date}</span>
          <span style={{ flex: 'none', fontSize: 12, color: 'var(--mut)', width: 72 }}>{e.type}</span>
          <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{e.title}{e.volume ? ` · ${e.volume} ${u === 'km' ? 'L' : 'gal'}${e.partial ? ' (partial)' : ''}` : ''}</span>
          <span className="mono" style={{ flex: 'none', color: 'var(--mut)' }}>{e.odo !== '' ? calc.dist(e.odo) : ''}</span>
          <span className="mono" style={{ flex: 'none', width: 80, textAlign: 'right' }}>{e.cost != null ? calc.money(e.cost, true) : ''}</span>
        </label>)}
        {got.length > SHOW && <span style={{ padding: '8px 14px', fontSize: 12, color: 'var(--mut)', borderTop: '1px solid var(--line)' }}>…and {got.length - SHOW} more, added as matched.</span>}
      </div>}
    </>}
    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
      <button type="button" className="btn" onClick={onClose} style={{ height: 40, padding: '0 16px', boxSizing: 'border-box' }}>Cancel</button>
      <button type="button" className="btn-p" disabled={busy || !chosen.length || map?.cols.date === undefined || !!clash} onClick={add} style={{ height: 40, padding: '0 16px' }}>Add {chosen.length || ''} entr{chosen.length === 1 ? 'y' : 'ies'}</button>
    </div>
  </Modal>;
}
