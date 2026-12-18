// Workshop manual: search every page of the car's manuals and your bookmarks, read the PDF page by page with matches highlighted.
import { useEffect, useMemo, useRef, useState } from 'react';
import { buildToc, type Line, pagesOf, pdfOf, queryTerms, readPages, searchBooks } from '../lib/manual.ts';
import { jobSay, runJob } from '../lib/background.ts';
import { useJobs } from '../ui/Jobs.tsx';
import { manualName } from '../lib/model.ts';
import { Icon } from '../ui/icons.tsx';
import { AskAI } from '../ui/AskAI.tsx';
import type { Tab } from './Car.tsx';
import { tl } from '../lib/i18n.ts';

const seg = (txt: string, terms: string[]) => {
  if (!terms.length) return [txt];
  const re = new RegExp('(' + terms.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'gi');
  return txt.split(re).filter(Boolean).map((p, i) => (terms.includes(p.toLowerCase()) ? <mark key={i} style={{ background: 'rgba(255,210,0,.85)', color: '#1a1408', borderRadius: 3 }}>{p}</mark> : <span key={i}>{p}</span>));
};
const iconBtn = { width: 32, height: 32, borderRadius: 9 };

export function Manual({ car, nav, calc, store, me }: Tab) {
  const ms = car.manuals || [], ai = !!calc.g.ai?.enabled, fixes = car.aiFixes || [];
  const [asking, setAsking] = useState(false), [showFix, setShowFix] = useState(false);
  const [id, setId] = useState(ms[0]?.id || ''), m = ms.find(x => x.id === id) || ms[0];
  const [drawn, setDrawn] = useState(''); // the manual whose page is on the canvas: until it's this one, the old manual isn't shown
  const [q, setQ] = useState(''), [page, setPage] = useState(1), [zoom, setZoom] = useState(1), [err, setErr] = useState('');
  const [texts, setTexts] = useState<Record<string, string[]>>({}), pages = m ? texts[m.id] || null : null, jump = useRef(0);
  const cv = useRef<HTMLCanvasElement>(null), box = useRef<HTMLDivElement>(null);
  // Redraw when the viewer gets its real size (the first draw can run before layout) or is resized.
  const [boxW, setBoxW] = useState(0);
  useEffect(() => { const el = box.current; if (!el) return; const ro = new ResizeObserver(() => setBoxW(el.clientWidth)); ro.observe(el); return () => ro.disconnect(); }, [m?.id]);
  // The PDF's own bookmarks, shown until you search.
  const [toc, setToc] = useState<{ title: string; page: number; depth: number }[] | null>(null);
  useEffect(() => { setPage(jump.current || 1); jump.current = 0; setErr(''); }, [m?.id]);
  useEffect(() => { box.current?.scrollTo(0, 0); }, [page, m?.id]); // each new page starts at its top
  // Every manual's text, so a search covers them all.
  const ids = ms.map(x => x.id).join();
  useEffect(() => { let live = true; ms.forEach(x => pagesOf(x).then(p => { if (live) setTexts(t => ({ ...t, [x.id]: p })); })); return () => { live = false; }; }, [ids]); // eslint-disable-line react-hooks/exhaustive-deps
  const terms = useMemo(() => queryTerms(q), [q]), words = useMemo(() => [...new Set(terms.flatMap(t => t.split(' ')))], [terms]);
  const loaded = ms.every(x => texts[x.id]);
  const results = useMemo(() => searchBooks(ms.map(x => ({ id: x.id, pages: texts[x.id] || [], marks: x.marks })), terms), [ms, texts, terms]);
  const isPdf = !!m && /\.pdf$/i.test(m.name);
  useEffect(() => {
    setToc(null); if (!m || !isPdf) return;
    let live = true;
    pdfOf(m).then(async doc => {
      const out: { title: string; page: number; depth: number }[] = [];
      const walk = async (items: { title: string; dest: unknown; items?: unknown[] }[] | null, depth: number) => {
        for (const it of items || []) {
          if (out.length >= 300) return;
          try {
            const dest = typeof it.dest === 'string' ? await doc.getDestination(it.dest) : it.dest;
            const ref = Array.isArray(dest) ? dest[0] : null;
            if (ref) out.push({ title: it.title, page: typeof ref === 'number' ? ref + 1 : (await doc.getPageIndex(ref)) + 1, depth });
          } catch { /* skip a bookmark that doesn't point at a page */ }
          if (depth < 2) await walk(it.items as typeof items, depth + 1);
        }
      };
      await walk(await doc.getOutline(), 0);
      if (live) setToc(out.length ? out : m.toc || []); // else the contents Garage built
    }).catch(() => { if (live) setToc([]); });
    return () => { live = false; };
  }, [m, isPdf]);
  const jobs = useJobs();
  // Draw the page to fit the viewer (zoom 1 = fit), then highlight the search terms on it.
  useEffect(() => {
    if (!m || !isPdf || !cv.current || !box.current) return;
    let live = true, task: { cancel: () => void } | null = null;
    pdfOf(m).then(async doc => {
      const pg = await doc.getPage(Math.min(page, doc.numPages)); if (!live || !cv.current || !box.current) return;
      if (box.current.clientWidth < 100) return; // not laid out yet; the resize observer triggers the draw
      const w = box.current.clientWidth - 32, base = pg.getViewport({ scale: 1 });
      const scale = (w / base.width) * zoom, vp = pg.getViewport({ scale }), dpr = window.devicePixelRatio || 1, c = cv.current;
      c.width = Math.floor(vp.width * dpr); c.height = Math.floor(vp.height * dpr); c.style.width = Math.floor(vp.width) + 'px'; c.style.height = Math.floor(vp.height) + 'px';
      const ctx = c.getContext('2d')!, t = pg.render({ canvasContext: ctx, viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined }); task = t;
      await t.promise; if (live) setDrawn(m.id); if (!live || !words.length) return;
      const tc = await pg.getTextContent(); ctx.save(); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = 'rgba(255,210,0,.6)';
      for (const it of tc.items) {
        if (!('str' in it) || !it.str) continue;
        const str = it.str.toLowerCase(), tx = [vp.transform[0] * it.transform[0] + vp.transform[2] * it.transform[1], vp.transform[1] * it.transform[0] + vp.transform[3] * it.transform[1], vp.transform[0] * it.transform[2] + vp.transform[2] * it.transform[3], vp.transform[1] * it.transform[2] + vp.transform[3] * it.transform[3], vp.transform[0] * it.transform[4] + vp.transform[2] * it.transform[5] + vp.transform[4], vp.transform[1] * it.transform[4] + vp.transform[3] * it.transform[5] + vp.transform[5]];
        const fh = Math.hypot(tx[2], tx[3]), wd = (it.width || 0) * scale;
        for (const term of words) { let at = str.indexOf(term); while (at > -1) { ctx.fillRect(tx[4] + (wd * at) / str.length - 1, tx[5] - fh * 0.95, (wd * term.length) / str.length + 2, fh * 1.25); at = str.indexOf(term, at + term.length); } }
      }
      ctx.restore(); setErr('');
    }).catch(e => { if (live && !/cancel/i.test(String(e?.name))) setErr(e?.message || tl('Couldn’t show this page.')); });
    return () => { live = false; try { task?.cancel(); } catch { /* already done */ } };
  }, [m, isPdf, page, zoom, words, boxW]);

  if (!m) return (
    <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 20, padding: 32, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 10 }}>
      <span className="card-t">{tl('No workshop manual for this car')}</span><span style={{ fontSize: 13, color: 'var(--mut)' }}>{tl('Upload one in Car details to read and search it here.')}</span>
      <button className="btn-p" onClick={() => nav.go({ sec: 'details' })}>{tl('Go to Car details')}</button>
    </div>
  );
  const go = (n: number) => setPage(Math.min(Math.max(1, n), m.pages));
  // A manual uploaded before contents were built: read it again, with its lines, and keep what's found (an empty list means none).
  const buildContents = async () => {
    const mid = m.id, key = 'toc:' + mid;
    void runJob(key, { sec: 'manual', vid: car.id }, tl('Downloading the manual…'), async () => { try {
      const blob = await (await fetch(m.src, { credentials: 'same-origin' })).blob(), lines: Line[] = [];
      const found = buildToc(await readPages(new File([blob], m.name, { type: 'application/pdf' }), t => jobSay(key, true, t), true, lines), lines);
      store.update(g => ({ ...g, vehicles: g.vehicles.map(v => (v.id === car.id ? { ...v, manuals: (v.manuals || []).map(x => (x.id === mid ? { ...x, toc: found } : x)) } : v)) }));
      jobSay(key, true, found.length ? tl('Contents built for {name}.', { name: manualName(m) }) : tl('No contents page or headings found in {name}.', { name: manualName(m) }));
    } catch (e) { throw new Error(tl('Couldn’t build contents: {message}', { message: (e as Error).message })); } });
  };
  const job = jobs.get('toc:' + m.id);
  const open = (mid: string, n: number) => { if (mid === m.id) return go(n); jump.current = n; setId(mid); };
  // Your own bookmarks: one per page, kept with the manual.
  const marks = [...(m.marks || [])].sort((a, b) => a.page - b.page), marked = marks.some(k => k.page === page);
  const setMarks = (next: NonNullable<typeof m.marks>) => store.update(g => ({ ...g, vehicles: g.vehicles.map(v => (v.id === car.id ? { ...v, manuals: (v.manuals || []).map(x => (x.id === m.id ? { ...x, marks: next } : x)) } : v)) }));
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(240px,320px) minmax(0,1fr)', gap: 12, alignItems: 'start', height: 'calc(100vh - 110px)' }}>
      <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 20, padding: 14, display: 'flex', flexDirection: 'column', gap: 10, height: '100%' }}>
        {ai && <button type="button" className="plain" onClick={() => setAsking(true)} style={{ height: 38, borderRadius: 10, background: 'var(--accs)', color: 'var(--acc)', fontWeight: 600, fontSize: 14, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}><Icon n="sparkle" s={15} />{tl('Ask AI about this car')}</button>}
        {ai && fixes.length > 0 && <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <button type="button" className="plain to-fg" aria-expanded={showFix} onClick={() => setShowFix(x => !x)} style={{ alignSelf: 'flex-start', fontSize: 12, color: 'var(--mut)' }}>{tl('{x} corrections AI is told ({length})', { x: showFix ? tl('Hide') : tl('Show'), length: fixes.length })}</button>
          {showFix && fixes.map(x => <div key={x.id} style={{ display: 'flex', gap: 6, alignItems: 'flex-start', fontSize: 12, color: 'var(--mut)', lineHeight: 1.45 }}>
            <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>{x.text}</span>
            <button type="button" className="plain ghost-del" title={tl('Remove this correction')} aria-label={tl('Remove this correction')} onClick={() => store.update(g => ({ ...g, vehicles: g.vehicles.map(v => (v.id === car.id ? { ...v, aiFixes: (v.aiFixes || []).filter(f => f.id !== x.id) } : v)) }))} style={{ flex: 'none', display: 'flex', padding: 2 }}><Icon n="x" s={12} /></button>
          </div>)}
        </div>}
        {asking && <AskAI calc={calc} store={store} vid={car.id} me={me.id} onClose={() => setAsking(false)} />}
        {ms.length > 1 && <select className="field" aria-label={tl('Manual')} value={m.id} onChange={e => setId(e.target.value)} style={{ padding: '0 10px', fontSize: 13 }}>{ms.map(x => <option key={x.id} value={x.id}>{manualName(x)}</option>)}</select>}
        <div style={{ position: 'relative' }}>
          <input className="field" type="search" aria-label={ms.length > 1 ? tl('Search the manuals') : tl('Search the manual')} title={tl('Every word must be on the page. Put a phrase in quotes to find it as written.')} placeholder={ms.length > 1 ? tl('Search all manuals') : tl('Search the manual')} value={q} onChange={e => setQ(e.target.value)} style={{ paddingRight: 34 }} />
          {q && <button type="button" className="plain to-fg" aria-label={tl('Clear search')} title={tl('Clear search')} onClick={() => setQ('')} style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', display: 'flex', padding: 2, color: 'var(--mut)' }}><Icon n="x" s={14} /></button>}
        </div>
        <span className="mono mut" style={{ fontSize: 11 }}>{!terms.length ? tl('{pages} pages{x} · type to search', { pages: m.pages, x: toc?.length ? tl(' · contents') : '' }) : !loaded ? tl('Loading text…') : results.length ? `${results.length} page${results.length > 1 ? 's' : ''} match${ms.length > 1 ? ` in ${new Set(results.map(r => r.mid)).size} of ${ms.length} manuals` : ''}` : tl('No matches')}</span>
        <div style={{ overflow: 'auto', display: 'flex', flexDirection: 'column', gap: 2, margin: '0 -6px', minHeight: 0 }}>
          {!terms.length && marks.length > 0 && <>
            <span className="label" style={{ padding: '4px 8px 2px' }}>{tl('Your bookmarks')}</span>
            {marks.map(k => (
              <div key={k.page} className="hov" style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '2px 4px 2px 8px', borderRadius: 8, background: k.page === page ? 'var(--accs)' : undefined }}>
                <Icon n="pin" s={12} style={{ flex: 'none', color: 'var(--acc)' }} />
                <input aria-label={tl('Bookmark on page {page}', { page: k.page })} title={tl('Click to rename')} defaultValue={k.label} key={k.label} onFocus={() => go(k.page)} onBlur={e => { const t = e.target.value.trim().slice(0, 200); if (t && t !== k.label) setMarks(marks.map(x => (x.page === k.page ? { ...x, label: t } : x))); else e.target.value = k.label; }}
                  onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} style={{ flex: 1, minWidth: 0, background: 'none', border: 0, color: 'var(--fg)', fontSize: 13, padding: '4px 0' }} />
                <button type="button" className="plain mono mut to-fg" onClick={() => go(k.page)} title={tl('Go to page {page}', { page: k.page })} style={{ fontSize: 10, flex: 'none' }}>{k.page}</button>
                <button type="button" className="plain ghost-del" title={tl('Remove bookmark')} aria-label={tl('Remove the bookmark on page {page}', { page: k.page })} onClick={() => setMarks(marks.filter(x => x.page !== k.page))} style={{ flex: 'none', display: 'flex', padding: 2 }}><Icon n="x" s={12} /></button>
              </div>
            ))}
            {!!toc?.length && <span className="label" style={{ padding: '8px 8px 2px' }}>{tl('Contents')}</span>}
          </>}
          {!terms.length && toc?.map((t, i) => (
            <button key={i} type="button" className="plain hov" onClick={() => go(t.page)} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, padding: '6px 8px', paddingLeft: 8 + t.depth * 14, borderRadius: 8, fontSize: t.depth ? 12 : 13, fontWeight: t.depth ? 400 : 500, color: t.depth ? 'var(--mut)' : 'var(--fg)', background: t.page === page ? 'var(--accs)' : undefined }}>
              <span style={{ minWidth: 0, overflowWrap: 'anywhere', textAlign: 'left' }}>{t.title}</span><span className="mono mut" style={{ fontSize: 10, flex: 'none' }}>{t.page}</span>
            </button>
          ))}
          {!terms.length && isPdf && toc && !toc.length && <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 8, padding: '6px 8px' }}>
            <span style={{ fontSize: 12, color: 'var(--mut)', lineHeight: 1.5 }}>{(job && (job.busy || !job.ok) && job.t) || (m.toc ? tl('Garage couldn’t find a contents page or headings in this manual. Search above to find pages, or bookmark them.') : tl('This PDF has no table of contents. Garage can build one from its printed contents page or its headings.'))}</span>
            {!m.toc && !job?.busy && <button type="button" className="btn" onClick={() => void buildContents()} style={{ height: 32, padding: '0 12px', fontSize: 12 }}>{tl('Build contents')}</button>}
          </div>}
          {results.slice(0, 200).map(r => (
            <button key={r.mid + r.page} type="button" className="plain hov" onClick={() => open(r.mid, r.page)} style={{ display: 'flex', flexDirection: 'column', gap: 3, padding: 8, borderRadius: 10, background: r.mid === m.id && r.page === page ? 'var(--accs)' : undefined }}>
              <span style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}><span className="mono" style={{ fontSize: 11, fontWeight: 600, minWidth: 0, overflowWrap: 'anywhere', textAlign: 'left' }}>{ms.length > 1 ? `${manualName(ms.find(x => x.id === r.mid)!)} · ` : ''}{tl('Page {page}', { page: r.page })}</span><span className="mono mut" style={{ fontSize: 10 }}>{tl('{hits} hit{x}', { hits: r.hits, x: r.hits > 1 ? 's' : '' })}</span></span>
              {r.mark && <span style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, color: 'var(--fg)', textAlign: 'left' }}><Icon n="pin" s={11} style={{ flex: 'none', color: 'var(--acc)' }} />{seg(r.mark, terms)}</span>}
              <span style={{ fontSize: 12, color: 'var(--mut)', lineHeight: 1.45, overflowWrap: 'anywhere', textAlign: 'left' }}>{seg(r.snip, terms)}</span>
            </button>
          ))}
        </div>
      </div>
      <div style={{ background: 'var(--card)', border: '1px solid var(--line)', borderRadius: 20, overflow: 'hidden', display: 'flex', flexDirection: 'column', minWidth: 0, height: '100%' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 14px', borderBottom: '1px solid var(--line)', flexWrap: 'wrap' }}>
          <button type="button" className="plain icon-btn" title={tl('Previous page')} aria-label={tl('Previous page')} onClick={() => go(page - 1)} style={iconBtn}><Icon n="chevron" style={{ transform: 'rotate(90deg)' }} /></button>
          <input type="number" min={1} max={m.pages} aria-label={tl('Page')} value={page} onChange={e => { const n = parseInt(e.target.value, 10); if (n) go(n); }} className="mono" style={{ height: 32, width: 64, borderRadius: 8, border: '1px solid var(--line2)', background: 'var(--card2)', color: 'var(--fg)', padding: '0 8px', fontSize: 13, textAlign: 'center' }} />
          <span className="mono mut" style={{ fontSize: 12 }}>{tl('of {pages}', { pages: m.pages })}</span>
          <button type="button" className="plain icon-btn" title={tl('Next page')} aria-label={tl('Next page')} onClick={() => go(page + 1)} style={iconBtn}><Icon n="chevron" style={{ transform: 'rotate(-90deg)' }} /></button>
          <span style={{ flex: 1, minWidth: 0, fontSize: 13, color: 'var(--mut)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', textAlign: 'center' }}>{manualName(m)}</span>
          {isPdf && <>
            <button type="button" className="plain icon-btn" title={tl('Zoom out')} aria-label={tl('Zoom out')} onClick={() => setZoom(Math.max(0.5, zoom - 0.25))} style={iconBtn}><svg className="i" viewBox="0 0 24 24" width={16} height={16} aria-hidden="true"><path d="M5 12h14" /></svg></button>
            <span className="mono mut" style={{ fontSize: 12, minWidth: 40, textAlign: 'center' }}>{zoom === 1 ? tl('Fit width') : Math.round(zoom * 100) + '%'}</span>
            <button type="button" className="plain icon-btn" title={tl('Zoom in')} aria-label={tl('Zoom in')} onClick={() => setZoom(Math.min(3, zoom + 0.25))} style={iconBtn}><Icon n="plus" /></button>
          </>}
          <button type="button" className="plain icon-btn" title={marked ? tl('Remove this page’s bookmark') : tl('Bookmark this page')} aria-label={marked ? tl('Remove this page’s bookmark') : tl('Bookmark this page')} aria-pressed={marked}
            onClick={() => { setMarks(marked ? marks.filter(k => k.page !== page) : [...marks, { page, label: toc?.filter(t => t.page <= page).at(-1)?.title || tl('Page {page}', { page }) }]); }} style={{ ...iconBtn, color: marked ? 'var(--acc)' : undefined }}><Icon n="pin" /></button>
          <a className="btn" href={m.src} target="_blank" rel="noreferrer" style={{ height: 32, padding: '0 12px', fontSize: 12, textDecoration: 'none', color: 'var(--fg)' }}>{tl('Open file')}</a>
        </div>
        {err && <div role="alert" style={{ padding: '10px 14px', fontSize: 13, color: 'var(--down)' }}>{err}</div>}
        <div ref={box} style={{ padding: 16, overflow: 'auto', background: 'var(--card2)', flex: 1, minHeight: 0, display: 'flex', justifyContent: 'safe center', alignItems: 'flex-start' }}>
          {isPdf && drawn !== m.id && !err && <div role="status" aria-label={tl('Loading the manual…')} style={{ alignSelf: 'center', margin: 'auto' }}><div className="spin" /></div>}
          {isPdf ? <canvas ref={cv} aria-label={tl('Page {page} of {manualName}', { page, manualName: manualName(m) })} style={{ display: drawn !== m.id && !err ? 'none' : 'block', flex: 'none', background: '#fff', boxShadow: '0 4px 20px rgba(0,0,0,.4)' }} />
            : <div className="mono" style={{ maxWidth: 760, width: '100%', background: 'var(--card)', padding: 24, borderRadius: 12, fontSize: 13, lineHeight: 1.7, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{pages ? seg(pages[page - 1] || '', terms) : tl('Loading…')}</div>}
        </div>
      </div>
    </div>
  );
}
