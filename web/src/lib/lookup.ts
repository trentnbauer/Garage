export type LookupItem = { value: string; label: string; detail?: string };

/** Items whose label or detail holds every word typed, in any order and case. */
export const filterLookup = (items: LookupItem[], q: string) => {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  return items.filter(i => { const s = (i.label + ' ' + (i.detail || '')).toLowerCase(); return words.every(w => s.includes(w)); });
};
