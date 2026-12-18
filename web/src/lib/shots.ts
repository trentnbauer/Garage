/** One photo or video in the viewer, with what its caption shows. */
export type Shot = { src: string; video?: boolean; phase?: 'before' | 'after'; title?: string; meta?: string };

/** The Before shown beside the After at the same place in its list (or the other way round), for Compare. */
export function comparePair(set: Shot[], i: number): [Shot, Shot] | null {
  const cur = set[i], other = cur?.phase === 'before' ? 'after' : 'before';
  if (!cur?.phase || cur.video) return null;
  const mine = set.filter(x => x.phase === cur.phase && !x.video), theirs = set.filter(x => x.phase === other && !x.video);
  if (!theirs.length) return null;
  const o = theirs[Math.min(mine.indexOf(cur), theirs.length - 1)];
  return cur.phase === 'before' ? [cur, o] : [o, cur];
}
