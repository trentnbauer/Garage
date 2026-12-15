import { type CSSProperties, useEffect, useId, useRef, useState } from 'react';
import { filterLookup, type LookupItem } from '../lib/lookup.ts';
import { tl } from '../lib/i18n.ts';

/** A type-to-search picker that looks and works like the @ mention list in notes. value '' with no item for it shows the placeholder. */
export function Lookup({ items, value = '', onChange, label, placeholder, empty = tl('Nothing matches'), autoFocus, style }: {
  items: LookupItem[]; value?: string; onChange: (v: string) => void; label: string; placeholder: string; empty?: string; autoFocus?: boolean; style?: CSSProperties;
}) {
  const listId = useId(), [open, setOpen] = useState(false), [q, setQ] = useState(''), [active, setActive] = useState(0);
  const cur = items.find(i => i.value === value), matches = open ? filterLookup(items, q) : [];
  const selected = Math.min(active, Math.max(0, matches.length - 1));
  const pick = (i: LookupItem) => { onChange(i.value); setOpen(false); setQ(''); };
  // Fixed, placed from the input, so a scrolling dialog doesn't clip the list; it flips above when there's no room below.
  const ref = useRef<HTMLInputElement>(null), [pos, setPos] = useState<CSSProperties>({});
  useEffect(() => {
    if (!open) return;
    const place = () => { const r = ref.current?.getBoundingClientRect(); if (!r) return; const up = innerHeight - r.bottom < 270 && r.top > innerHeight - r.bottom;
      setPos({ left: r.left, width: r.width, ...(up ? { bottom: innerHeight - r.top + 4 } : { top: r.bottom + 4 }), maxHeight: Math.max(120, Math.min(260, (up ? r.top : innerHeight - r.bottom) - 12)) }); };
    place(); addEventListener('scroll', place, true); addEventListener('resize', place);
    return () => { removeEventListener('scroll', place, true); removeEventListener('resize', place); };
  }, [open]);
  return <div style={{ position: 'relative', minWidth: 0, ...style }}>
    <input ref={ref} className="field" role="combobox" aria-label={label} aria-expanded={open} aria-autocomplete="list" aria-controls={open ? listId : undefined}
      aria-activedescendant={matches.length ? `${listId}-${selected}` : undefined} autoFocus={autoFocus}
      placeholder={cur?.label || placeholder} value={open ? q : cur?.label || ''}
      onFocus={() => { setOpen(true); setQ(''); setActive(0); }} onBlur={() => setOpen(false)}
      onChange={e => { setOpen(true); setQ(e.target.value); setActive(0); }}
      onKeyDown={e => {
        if (e.key === 'Escape' && open) { e.preventDefault(); e.stopPropagation(); setOpen(false); }
        else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (!open) setOpen(true); else if (matches.length) setActive((selected + (e.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length); }
        else if (e.key === 'Enter' && open && matches.length && !e.nativeEvent.isComposing) { e.preventDefault(); pick(matches[selected]); }
      }}
      style={{ width: '100%', padding: '0 10px' }} />
    {open && <div id={listId} role="listbox" aria-label={label}
      style={{ position: 'fixed', zIndex: 60, ...pos, overflowY: 'auto', background: 'var(--card)', border: '1px solid var(--line2)', borderRadius: 10, boxShadow: '0 8px 24px rgba(0,0,0,.3)' }}>
      {matches.length ? matches.map((m, i) => <button key={m.value} id={`${listId}-${i}`} type="button" role="option" aria-selected={selected === i} className="plain"
        onMouseDown={e => e.preventDefault()} onMouseMove={() => selected !== i && setActive(i)} onClick={() => pick(m)}
        style={{ display: 'block', width: '100%', textAlign: 'left', padding: '8px 10px', background: selected === i ? 'var(--card2)' : undefined }}>
        <b style={{ display: 'block', overflowWrap: 'anywhere' }}>{m.label}</b>{m.detail && <span className="mut" style={{ fontSize: 11 }}>{m.detail}</span>}
      </button>) : <div className="mut" style={{ padding: '8px 10px', fontSize: 12 }}>{empty}</div>}
    </div>}
  </div>;
}
