import { useState } from 'react';
import { track } from '../lib/actions.ts';
import { askSpecs, byAi, mergeSpecs, skip, srcLink } from '../lib/manual.ts';
import { AI0, isSmall } from '../lib/ai.ts';
import { fluidRows, SPEC_DEF, type SpecRow, type Specs as SpecsT, uid } from '../lib/model.ts';
import { Icon } from '../ui/icons.tsx';
import type { Tab } from './Car.tsx';
import { tl, tx } from '../lib/i18n.ts';

type Group = { key: string; title: string; hint: string; cols: [string, string, string, number][]; rows: SpecRow[]; addLabel: string; custom: boolean; canHide: boolean;
  add: () => void; setCell: (i: number, f: string, v: string) => void; removeRow: (i: number) => void; hide: () => void; wrong?: (i: number, f: string) => void; onTitle?: (t: string) => void; titleV?: string };

export function Specs({ calc, car, nav, store, me }: Tab) {
  const sp: SpecsT = car.specs || {}, shown: string[] = sp._shown || [];
  const setSp = (fn: (o: SpecsT) => SpecsT) => store.update(g => ({ ...g, vehicles: g.vehicles.map(x => (x.id === car.id ? { ...x, specs: fn(structuredClone(x.specs || {})) } : x)) }));
  const filled = (rows: SpecRow[]) => rows.some(r => Object.values(r || {}).some(Boolean));

  const groups: Group[] = [];
  Object.entries(SPEC_DEF).forEach(([k, [title, hint, cols, core, noun]]) => {
    // Fluids always starts with the Fuel tank row, which fill-ups use to spot missed entries.
    const at = (o: SpecsT): SpecRow[] => (k === 'fluids' ? fluidRows(o) : o[k] || []), rows = at(sp);
    if (!core && !rows.length && !shown.includes(k)) return;
    groups.push({ key: k, title, hint, cols, rows, addLabel: '+ Add ' + noun, custom: false, canHide: !core,
      add: () => setSp(o => ({ ...o, [k]: [...at(o), {}] })),
      setCell: (i, f, v) => setSp(o => { const r = [...at(o)], was = r[i] || {}; r[i] = { ...was, [f]: v, ...(was._ai ? { _ai: was._ai.split(' ').filter((x: string) => x !== f).join(' ') } : {}) }; return { ...o, [k]: r }; }), // a value you change is yours, not AI's
      removeRow: i => setSp(o => ({ ...o, [k]: at(o).filter((_: SpecRow, j: number) => j !== i) })),
      // Wrong: clears an AI value and remembers it on the row (_no), so Fill with AI doesn't put it back.
      wrong: (i, f) => setSp(o => { const r = [...at(o)], was = r[i] || {}; r[i] = { ...was, [f]: '', _ai: (was._ai || '').split(' ').filter((x: string) => x !== f).join(' '), _no: [was._no, `${f}=${was[f]}`].filter(Boolean).join('\n') }; return { ...o, [k]: r }; }),
      hide: () => { const go = () => setSp(o => ({ ...o, [k]: [], _shown: (o._shown || []).filter((x: string) => x !== k) })); if (filled(rows)) nav.ask({ title: tl('Remove {title}?', { title }), body: tl('Its rows will be deleted from this car.'), label: tl('Remove'), fn: go }); else go(); } });
  });
  (sp.custom || []).forEach((c: { id: string; title: string; rows: SpecRow[] }) => {
    const upd = (fn: (x: typeof c) => typeof c) => setSp(o => ({ ...o, custom: (o.custom || []).map((x: typeof c) => (x.id === c.id ? fn({ ...x, rows: [...(x.rows || [])] }) : x)) }));
    groups.push({ key: 'c' + c.id, title: c.title || tl('Untitled section'), hint: tl('Your own section'), cols: [['item', tl('Item'), tl('e.g. Diff ratio'), 1.3], ['value', tl('Value'), 'e.g. 4.30:1', 1.2]], rows: c.rows || [], addLabel: tl('+ Add row'), custom: true, canHide: true, titleV: c.title || '',
      onTitle: t => upd(x => ({ ...x, title: t })), add: () => upd(x => ({ ...x, rows: [...x.rows, {}] })),
      setCell: (i, f, v) => upd(x => { x.rows[i] = { ...(x.rows[i] || {}), [f]: v }; return x; }), removeRow: i => upd(x => ({ ...x, rows: x.rows.filter((_, j) => j !== i) })),
      hide: () => nav.ask({ title: tl('Delete “{x}”?', { x: c.title || 'this section' }), body: tl('The section and its rows will be removed.'), label: tl('Delete'), fn: () => setSp(o => ({ ...o, custom: (o.custom || []).filter((x: typeof c) => x.id !== c.id) })) }) });
  });
  const avail = Object.entries(SPEC_DEF).filter(([k, d]) => !d[3] && !(sp[k] || []).length && !shown.includes(k))
    .map(([k, d]) => ({ label: '+ ' + d[0], add: () => setSp(o => ({ ...o, _shown: [...(o._shown || []), k], [k]: o[k]?.length ? o[k] : (d[5] || ['']).map(t => ({ [d[2][0][0]]: t })) })) }));
  avail.push({ label: tl('+ Custom section'), add: () => setSp(o => ({ ...o, custom: [...(o.custom || []), { id: uid(), title: '', rows: [{}] }] })) });
  const anyAi = Object.values(sp).some(v => Array.isArray(v) && v.some(r => r?._ai)), hasManual = !!car.manuals?.length, aiOn = !!calc.g.ai?.enabled;
  // Read mode by default so a stray tap or keystroke can't change or delete a spec.
  const [edit, setEdit] = useState(false);
  const [ai, setAi] = useState<{ busy?: boolean; ok?: boolean; msg?: string; undo?: SpecsT | null }>({});
  const can = hasManual && aiOn && !ai.busy;
  const fill = async () => {
    if (!can) { if (!hasManual) nav.go({ sec: 'details' }); return; }
    setAi({ busy: true });
    try {
      const { reply, source } = await askSpecs(car, store.ai, undefined, isSmall({ ...AI0, ...calc.g.ai }), t => setAi({ busy: true, ok: true, msg: tl('Reading {toLowerCase}…', { toLowerCase: t.toLowerCase() }) }));
      const before = structuredClone(car.specs || {}), m = mergeSpecs(before, reply, SPEC_DEF, source), n = m.added + m.filled;
      if (n) store.update(g => track({ ...g, vehicles: g.vehicles.map(x => (x.id === car.id ? { ...x, specs: m.specs } : x)) }, me.id, car.id, tx('filled {n} specs from the manual with AI', { n })));
      setAi({ ok: true, undo: n ? before : null, msg: n ? tl('Added {added} spec{x}{x2} from the manual{x3}.{skip} Check them against the page before relying on them.', { added: m.added, x: m.added === 1 ? '' : 's', x2: m.filled ? tl(' and filled {filled} blank value{x}', { filled: m.filled, x: m.filled === 1 ? '' : 's' }) : '', x3: m.pages.length ? ' (p. ' + m.pages.slice(0, 8).join(', ') + (m.pages.length > 8 ? '…' : '') + ')' : '', skip: skip(m.skipped) }) : tl('Nothing new found — everything the manual covers is already filled in.{skip}', { skip: skip(m.skipped) }) });
    } catch (e) { setAi({ ok: false, msg: (e as Error).message || tl('The AI request failed.') }); }
  };

  return <>
    <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 20, padding: '16px 20px', display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
      <div style={{ flex: 1, minWidth: 240 }}><div className="card-t">{tl('Fill from the workshop manual')}</div>
        <div role={ai.msg ? (ai.ok ? 'status' : 'alert') : undefined} style={{ fontSize: 12, color: ai.msg && !ai.ok ? 'var(--down)' : 'var(--mut)', lineHeight: 1.5 }}>{ai.msg || (!hasManual ? tl('Upload a workshop manual in Car details and AI can pull torque settings, capacities, tune and alignment specs from it.') : !aiOn ? tl('AI help is turned off. An admin can turn it on in Admin settings → AI help.') : tl('AI reads the spec pages of your manual and adds what it finds. It only fills blanks — nothing you’ve entered is changed.'))}</div></div>
      {ai.undo && !ai.busy && <button type="button" className="btn" onClick={() => { const prev = ai.undo!; setSp(() => prev); setAi({ ok: true, msg: tl('Undone.') }); }}>{tl('Undo')}</button>}
      <button type="button" className="plain" onClick={fill} title={!hasManual ? tl('Upload a workshop manual first') : !aiOn ? tl('AI help is off in Admin settings') : tl('Find specs in the manual and add them here')}
        style={{ cursor: can ? 'pointer' : 'not-allowed', height: 36, padding: '0 16px', borderRadius: 999, background: can ? 'var(--acc)' : 'var(--card2)', color: can ? 'var(--accfg)' : 'var(--mut)', fontWeight: 600, fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}><Icon n="sparkle" s={15} />{ai.busy ? tl('Reading the manual…') : tl('Fill with AI')}</button>
    </div>
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <span style={{ fontSize: 12, color: 'var(--mut)', flex: 1 }}>{edit ? tl('Changes save as you type. A value you change is no longer marked as AI’s.') : <>{tl('AI help reads these specs, and they’re included in the paperwork pack.')}{anyAi && <> <Icon n="sparkle" s={12} style={{ color: 'var(--acc)', verticalAlign: -2 }} /> {tl('marks values AI read from the manual. Click one to open its page, or × if it\'s wrong.')}</>}</>}</span>
      <button type="button" className={edit ? 'btn-p' : 'btn'} onClick={() => setEdit(!edit)}>{edit ? tl('Done') : <><Icon n="pencil" s={14} />{tl('Edit specs')}</>}</button>
    </div>
    <div style={{ columns: '2 420px', columnGap: 12 }}>
      {groups.map(gr => (
        <div key={gr.key} style={{ breakInside: 'avoid', marginBottom: 12, background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 20, padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
            {gr.custom && edit ? <input aria-label={tl('Section name')} placeholder={tl('Section name, e.g. Gearbox')} value={gr.titleV} onChange={e => gr.onTitle!(e.target.value)} style={{ all: 'unset', flex: 1, minWidth: 0, fontWeight: 600, fontSize: 15, borderBottom: '1px dashed var(--line2)', padding: '2px 0' }} />
              : <span className="card-t">{gr.title}</span>}
            <span style={{ fontSize: 12, color: 'var(--mut)' }}>{gr.hint}</span>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ display: 'flex', gap: 6, paddingRight: 34 }}>{gr.cols.map(c => <span key={c[0]} className="label" style={{ flex: c[3], minWidth: 0 }}>{c[1]}</span>)}</div>
            {!edit && gr.rows.filter(r => Object.values(r || {}).some(Boolean)).map((row, i) => (
              <div key={i} style={{ display: 'flex', gap: 6, paddingRight: 34, fontSize: 13, padding: '6px 34px 6px 0', borderTop: i ? '1px solid var(--line)' : undefined }}>
                {gr.cols.map(([f, , , flex], ci) => <span key={f} className={ci ? 'mono' : undefined} style={{ flex, width: 0, minWidth: 0, overflowWrap: 'anywhere', color: row[f] ? 'var(--fg)' : 'var(--mut)' }}>{row[f] && byAi(row, f) ? <AiVal v={row[f]} src={row._src} manuals={car.manuals || []} onWrong={gr.wrong && (() => gr.wrong!(gr.rows.indexOf(row), f))} /> : row[f] || (gr.key === 'fluids' && ci === 0 && i === 0 ? tl('Fuel tank') : '—')}</span>)}
              </div>
            ))}
            {edit && gr.rows.map((row, i) => {
              const tank = gr.key === 'fluids' && i === 0, cell = { height: 36, minWidth: 0, borderRadius: 10, border: '1px solid var(--line2)', background: 'var(--card2)', color: 'var(--fg)', padding: '0 10px', fontSize: 13 };
              const line = (
                <div key={i} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  {gr.cols.map(([f, label, ph, flex], ci) => tank && ci === 0
                    ? <div key={f} style={{ ...cell, flex, width: 0, display: 'flex', alignItems: 'center', gap: 6 }}><Icon n="fuel" s={13} style={{ flex: 'none', color: 'var(--warn)' }} />{tl('Fuel tank')}</div>
                    : <input key={f} aria-label={`${tank ? tl('Fuel tank ') + label.toLowerCase() : label + ' ' + (i + 1)}`} placeholder={tank && f === 'type' ? tl('e.g. Diesel') : tank && f === 'capacity' ? 'e.g. 60 L' : ph} value={row[f] || ''} title={row[f] || undefined} onChange={e => gr.setCell(i, f, e.target.value)}
                      style={{ ...cell, flex, width: 0, fontFamily: ci === 0 ? 'inherit' : 'var(--mono)', ...(tank && f === 'capacity' ? { borderColor: 'var(--warn)' } : {}) }} />)}
                  {tank ? <span style={{ width: 28, flex: 'none' }} />
                    : <button type="button" className="plain ghost-del" onClick={() => (Object.values(row || {}).some(Boolean) ? nav.ask({ title: tl('Remove this row?'), body: tl('“{join}” will be deleted.', { join: gr.cols.map(([f]) => row[f]).filter(Boolean).join(' · ') }), label: tl('Remove'), fn: () => gr.removeRow(i) }) : gr.removeRow(i))} title={tl('Remove row')} aria-label={tl('Remove row')} style={{ width: 28, height: 28, flex: 'none', borderRadius: 8, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--mut)' }}><Icon n="x" s={14} /></button>}
                </div>
              );
              return tank ? (
                <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: 10, margin: '0 -10px', borderRadius: 14, background: '#e8b04b14', border: '1px solid #e8b04b33' }}>
                  {line}
                  <span style={{ fontSize: 12, color: 'var(--warn)', lineHeight: 1.45 }}>{tl('Always listed first. Fill-ups use it to spot missed entries. Sub-tanks add up, e.g. “95 L + 45 L”.')}</span>
                </div>
              ) : line;
            })}
            {!(edit ? gr.rows : gr.rows.filter(r => Object.values(r || {}).some(Boolean))).length && <span style={{ fontSize: 13, color: 'var(--mut)', padding: '6px 0' }}>{tl('Nothing recorded yet.')}</span>}
          </div>
          {edit && <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
            <button type="button" className="dashed" onClick={gr.add} style={{ alignSelf: 'flex-start', height: 32, padding: '0 14px', borderRadius: 999, fontSize: 13, display: 'flex', alignItems: 'center' }}>{gr.addLabel}</button>
            {gr.canHide && <button type="button" className="plain ghost-del" onClick={gr.hide} style={{ fontSize: 12, color: 'var(--mut)' }}>{tl('Remove section')}</button>}
          </div>}
        </div>
      ))}
    </div>
    {edit && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
      <span className="label">{tl('Add a section')}</span>
      {avail.map(a => <button key={a.label} type="button" className="btn" onClick={a.add} style={{ height: 32 }}>{a.label}</button>)}
    </div>}
  </>;
}

/** A value AI read from the manual: the sparkle, and a link to its page when the manual is a PDF that's still here. */
function AiVal({ v, src, manuals, onWrong }: { v: string; src?: string; manuals: NonNullable<Parameters<typeof srcLink>[1]>; onWrong?: () => void }) {
  const href = srcLink(src, manuals), tip = tl('Filled by AI from {x}. Check it against the page.', { x: src ? tl('the manual, {src}', { src }) : tl('the workshop manual') });
  const mark = <span aria-hidden="true" style={{ color: 'var(--acc)', marginLeft: 5, verticalAlign: -2 }}><Icon n="sparkle" s={12} /></span>;
  const no = onWrong && <button type="button" className="plain ghost-del" onClick={onWrong} title={tl('Wrong: remove this AI value, and don\'t fill it again')} aria-label={tl('{v} is wrong: remove it', { v })} style={{ marginLeft: 4, padding: 1, verticalAlign: -2, color: 'var(--mut)' }}><Icon n="x" s={11} /></button>;
  return href
    ? <><a href={href} target="_blank" rel="noopener noreferrer" title={tip} aria-label={tl('{v}, filled by AI from {src}. Opens the manual page.', { v, src })} style={{ color: 'inherit', textDecoration: 'underline dotted', textUnderlineOffset: 3 }}>{v}{mark}</a>{no}</>
    : <><span title={tip} aria-label={tl('{v}, filled by AI', { v })}>{v}{mark}</span>{no}</>;
}
