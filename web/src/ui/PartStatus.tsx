import { type Part, PCOL, PSTAT, tint } from '../lib/model.ts';
import { tl } from '../lib/i18n.ts';

/** A part's status pill: tap it and pick. Sold needs a price, so it isn't offered here. */
export function PartStatus({ value, onPick, opts = PSTAT.filter(x => x !== 'Sold') }: { value: Part['status']; onPick: (s: Part['status']) => void; opts?: Part['status'][] }) {
  return (
    <label style={{ position: 'relative', height: 28, minWidth: 84, padding: '0 12px', flex: 'none', boxSizing: 'border-box', borderRadius: 999, fontSize: 12, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', whiteSpace: 'nowrap', background: tint(PCOL[value], '22'), color: PCOL[value] }}>
      {tl(value)}
      <select aria-label={tl('Part status')} title={tl('Change status')} value={value} onChange={e => onPick(e.target.value as Part['status'])} style={{ position: 'absolute', inset: 0, width: '100%', opacity: 0, cursor: 'pointer' }}>
        {opts.map(x => <option key={x} value={x}>{tl(x)}</option>)}
      </select>
    </label>
  );
}
