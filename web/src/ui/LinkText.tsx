import { useEffect, useState } from 'react';
import { linkLabel, splitLinks } from '../lib/links.ts';

const titles = new Map<string, Promise<string>>(); // one lookup per link per page load

function title(url: string) {
  if (!titles.has(url)) titles.set(url, fetch('/api/link-title?url=' + encodeURIComponent(url), { credentials: 'same-origin' }).then(r => (r.ok ? r.json() : {})).then((j: { title?: string }) => j.title || '').catch(() => ''));
  return titles.get(url)!;
}

/** A link in a note: the page's title when the server can fetch it, else a short form of the address. */
function NoteLink({ url }: { url: string }) {
  const [t, setT] = useState('');
  useEffect(() => { let live = true; void title(url).then(x => { if (live) setT(x); }); return () => { live = false; }; }, [url]);
  const label = t ? (t.length > 120 ? t.slice(0, 119).trimEnd() + '…' : t) : linkLabel(url);
  return <a href={url} target="_blank" rel="noopener noreferrer" title={url} onClick={e => e.stopPropagation()} style={{ color: 'var(--acc)', textDecoration: 'underline', textUnderlineOffset: 2, overflowWrap: 'anywhere' }}>{label}</a>;
}

/** Text with any web addresses in it made clickable. */
export function LinkText({ text }: { text: string }) {
  return <>{splitLinks(text).map((p, i) => (typeof p === 'string' ? p : <NoteLink key={i} url={p.url} />))}</>;
}
