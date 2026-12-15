import { Fragment, useEffect, useRef, useState } from 'react';
import type { FileRef } from '../lib/model.ts';
import { pdfjs } from '../lib/manual.ts';
import { Icon } from './icons.tsx';
import { tl, locale } from '../lib/i18n.ts';

type Mail = { subject: string; from: string; to: string; date: string; text: string; html: string; attachments: { name: string; type: string; size: number }[] };
export const kindOf = (f: Pick<FileRef, 'name' | 'type'>) =>
  /^image\//.test(f.type) ? 'image' : /^video\//.test(f.type) ? 'video' : /^audio\//.test(f.type) ? 'audio'
    : f.type === 'application/pdf' || /\.pdf$/i.test(f.name) ? 'pdf' : f.type === 'message/rfc822' || /\.eml$/i.test(f.name) ? 'email'
    : /^text\/|json|xml|csv/.test(f.type) || /\.(txt|csv|log|json|md)$/i.test(f.name) ? 'text' : 'other';
// Remote images, scripts and forms stay off in an emailed HTML body: no tracking pixels, nothing runs (the iframe is sandboxed too).
const CSP = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">`;
const size = (n: number) => n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB';

/** A file inside Garage instead of a download: PDFs page by page, emails with their headers, text, photos, video and audio. */
export function FilePreview({ file, onClose }: { file: FileRef; onClose: () => void }) {
  const kind = kindOf(file), [err, setErr] = useState(''), [mail, setMail] = useState<Mail | null>(null), [text, setText] = useState<string | null>(null);
  const pages = useRef<HTMLDivElement>(null);
  useEffect(() => { const h = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); onClose(); } }; window.addEventListener('keydown', h, true); return () => window.removeEventListener('keydown', h, true); }, [onClose]);
  useEffect(() => {
    let live = true;
    const fail = (e: unknown) => live && setErr(e instanceof Error && e.message ? e.message : tl('Couldn’t show this file.'));
    if (kind === 'email') fetch(`/api/files/${file.id}/email`, { credentials: 'same-origin' }).then(async r => { const j = await r.json(); if (!r.ok) throw Error(j.error); if (live) setMail(j); }).catch(fail);
    if (kind === 'text') fetch(file.src, { credentials: 'same-origin' }).then(r => r.ok ? r.text() : Promise.reject(Error(tl('Couldn’t load this file.')))).then(t => live && setText(t.slice(0, 500_000))).catch(fail);
    if (kind === 'pdf') (async () => {
      const lib = await pdfjs(), doc = await lib.getDocument({ url: file.src, withCredentials: true }).promise;
      // shortcut: the first 50 pages are drawn, all at once; render on scroll if long PDFs turn up here.
      for (let i = 1; i <= Math.min(doc.numPages, 50) && live; i++) {
        const box = pages.current; if (!box) return;
        const pg = await doc.getPage(i), base = pg.getViewport({ scale: 1 }), w = Math.min(box.clientWidth - 16, 900), vp = pg.getViewport({ scale: w / base.width }), dpr = window.devicePixelRatio || 1;
        const c = document.createElement('canvas'); c.width = Math.floor(vp.width * dpr); c.height = Math.floor(vp.height * dpr);
        Object.assign(c.style, { width: Math.floor(vp.width) + 'px', height: Math.floor(vp.height) + 'px', background: '#fff', boxShadow: '0 4px 20px rgba(0,0,0,.4)', flex: 'none' });
        c.setAttribute('aria-label', tl('Page {i} of {numPages}', { i, numPages: doc.numPages })); box.appendChild(c);
        await pg.render({ canvasContext: c.getContext('2d')!, viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined }).promise;
      }
      if (live && doc.numPages > 50) { const p = document.createElement('p'); p.textContent = tl('Showing 50 of {numPages} pages. Download it for the rest.', { numPages: doc.numPages }); p.style.color = 'var(--mut)'; pages.current?.appendChild(p); }
    })().catch(fail);
    return () => { live = false; };
  }, [file.id, file.src, kind]);

  const body = err ? <div style={{ margin: 'auto', textAlign: 'center', color: 'var(--mut)', fontSize: 14 }}>{err}</div>
    : kind === 'image' ? <img src={file.src} alt={file.name} style={{ margin: 'auto', maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} />
    : kind === 'video' ? <video src={file.src} controls autoPlay playsInline style={{ margin: 'auto', maxWidth: '100%', maxHeight: '100%' }} />
    : kind === 'audio' ? <audio src={file.src} controls autoPlay style={{ margin: 'auto', width: 'min(480px, 100%)' }} />
    : kind === 'pdf' ? <div ref={pages} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, width: '100%' }} />
    : kind === 'text' ? text === null ? null : <pre style={{ margin: 0, width: '100%', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontSize: 13, lineHeight: 1.5, color: 'var(--fg)' }}>{text}</pre>
    : kind === 'email' ? !mail ? null : <div style={{ width: '100%', maxWidth: 900, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ padding: 14, borderRadius: 12, background: 'var(--card2)', display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '4px 12px', fontSize: 13 }}>
          {([['From', mail.from], ['To', mail.to], ['Date', mail.date && new Date(mail.date).toString() !== 'Invalid Date' ? new Date(mail.date).toLocaleString(locale()) : mail.date], ['Subject', mail.subject]] as const).filter(r => r[1]).map(([k, v]) => <Fragment key={k}><span className="mut">{tl(k)}</span><span style={{ overflowWrap: 'anywhere' }}>{v}</span></Fragment>)}
          {!!mail.attachments.length && <><span className="mut">{tl('Attached')}</span><span style={{ overflowWrap: 'anywhere' }}>{mail.attachments.map(a => `${a.name} (${size(a.size)})`).join(', ')}</span></>}
        </div>
        {mail.html ? <iframe title={tl('Email')} sandbox="" srcDoc={CSP + mail.html} style={{ width: '100%', minHeight: '60vh', flex: 1, border: 0, borderRadius: 12, background: '#fff' }} />
          : <pre style={{ margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontSize: 14, lineHeight: 1.55, fontFamily: 'inherit' }}>{mail.text || '(no text)'}</pre>}
      </div>
    : <div style={{ margin: 'auto', textAlign: 'center', color: 'var(--mut)', fontSize: 14, display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'center' }}><Icon n="file" s={28} />{tl('Garage can’t show this kind of file. Download it to open it.')}</div>;

  return <div role="dialog" aria-modal="true" aria-label={file.name} style={{ position: 'fixed', inset: 0, zIndex: 80, background: 'rgba(0,0,0,.9)', display: 'flex', flexDirection: 'column' }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', borderBottom: '1px solid var(--line)', background: 'var(--card)' }}>
      <Icon n="file" s={16} style={{ flex: 'none', color: 'var(--mut)' }} />
      <span title={file.name} style={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{file.name}</span>
      <a className="btn" href={file.src} download={file.name} style={{ height: 32, padding: '0 12px', fontSize: 12, textDecoration: 'none', color: 'var(--fg)' }}>{tl('Download')}</a>
      <button type="button" className="plain icon-btn" aria-label={tl('Close preview')} title={tl('Close (Esc)')} onClick={onClose}><Icon n="x" s={18} /></button>
    </div>
    <div style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: 16, display: 'flex' }}>{body}</div>
  </div>;
}
