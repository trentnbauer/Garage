// Two tabs (or two people) editing at once: lay what this copy changed since `base` over the server's newer copy.
const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);
const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const byId = (x: unknown): x is { id: string }[] => Array.isArray(x) && x.every(i => isObj(i) && typeof i.id === 'string');

/** Three-way merge. Objects merge key by key and lists of `{ id }` item by item; where both changed the same value, `mine` wins. */
export function merge<T>(base: T, mine: T, theirs: T): T {
  if (same(mine, base)) return theirs;
  if (same(theirs, base)) return mine;
  if (isObj(base) && isObj(mine) && isObj(theirs)) {
    const out: Record<string, unknown> = { ...theirs };
    for (const k of new Set([...Object.keys(base), ...Object.keys(mine)])) {
      if (k in mine) out[k] = merge(base[k], mine[k], theirs[k]);
      else if (same(theirs[k], base[k])) delete out[k]; // removed here, untouched there
    }
    return out as T;
  }
  if (byId(base) && byId(mine) && byId(theirs)) {
    const b = new Map(base.map(x => [x.id, x])), t = new Map(theirs.map(x => [x.id, x]));
    // This copy's order; items they removed stay gone unless this copy changed them.
    const out = mine.flatMap(m => (t.has(m.id) ? [merge(b.get(m.id), m, t.get(m.id)!)] : b.has(m.id) && same(m, b.get(m.id)) ? [] : [m]));
    // Their new items, about where they put them.
    theirs.forEach((x, i) => { if (!b.has(x.id) && !mine.some(m => m.id === x.id)) out.splice(i, 0, x); });
    return out as T;
  }
  return mine;
}
