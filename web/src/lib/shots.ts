/** One photo or video in the viewer, with what its caption shows. sideName: how the side tag reads for the photo's car. */
export type Shot = { src: string; video?: boolean; phase?: 'before' | 'after'; side?: 'left' | 'right'; sideName?: string; title?: string; meta?: string };

/** The Before shown beside the After at the same place in its list (or the other way round), for Compare. */
export function comparePair(set: Shot[], i: number): [Shot, Shot] | null {
  const cur = set[i], other = cur?.phase === 'before' ? 'after' : 'before';
  if (!cur?.phase || cur.video) return null;
  const mine = set.filter(x => x.phase === cur.phase && !x.video), theirs = set.filter(x => x.phase === other && !x.video);
  if (!theirs.length) return null;
  // Same side first (a left Before with a left After), then by place in the list.
  const same = theirs.filter(x => x.side === cur.side), pool = same.length ? same : theirs, k = mine.filter(x => !same.length || x.side === cur.side).indexOf(cur);
  const o = pool[Math.min(k, pool.length - 1)];
  return cur.phase === 'before' ? [cur, o] : [o, cur];
}
