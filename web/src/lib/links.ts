// Web addresses in diagnosis entries: found in the text and shown as a short label.

export type Piece = string | { url: string };

/** Splits text into plain runs and http(s) links. Trailing punctuation stays with the text, not the link. */
export function splitLinks(text: string): Piece[] {
  const out: Piece[] = []; let pos = 0;
  for (const m of text.matchAll(/https?:\/\/[^\s<>"]+/gi)) {
    let url = m[0];
    while (/[.,;:!?'’)\]]$/.test(url) && !(url.endsWith(')') && url.includes('('))) url = url.slice(0, -1);
    if (m.index! > pos) out.push(text.slice(pos, m.index));
    out.push({ url }); pos = m.index! + url.length;
  }
  if (pos < text.length) out.push(text.slice(pos));
  return out;
}

/** A readable stand-in for a page title: the site and the most word-like part of the path, e.g. "amazon.com.au › lowering 29536 1 compatible Mercedes". */
export function linkLabel(url: string): string {
  let u: URL; try { u = new URL(url); } catch { return url; }
  const host = u.hostname.replace(/^www\./, '');
  const words = (s: string) => { try { s = decodeURIComponent(s); } catch { /* keep as is */ } return s.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[-_+]+/g, ' ').trim(); };
  // The longest segment with real words in it; IDs like B002NV0CKW or ref=sr_1_1 lose to a product slug.
  const best = u.pathname.split('/').map(words).filter(s => /[a-z]{3,}/i.test(s) && !/^(dp|ref|gp|product|item|p|s)$/i.test(s) && !/=/.test(s))
    .sort((a, b) => b.replace(/[^a-z ]/gi, '').length - a.replace(/[^a-z ]/gi, '').length)[0];
  const label = best ? `${host} › ${best}` : host;
  return label.length > 70 ? label.slice(0, 69).trimEnd() + '…' : label;
}
