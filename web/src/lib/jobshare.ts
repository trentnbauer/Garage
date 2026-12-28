// One job as a read-only page for a mechanic: self-contained HTML, like the paperwork pack (lib/pack.ts), sized for a phone.
import type { CardForm } from './actions.ts';
import { type Activity, type Calc, COLNAME, COSTNAME, costKind, driveText, fdate, fmtQty, isCost, PRIO, type Part, tnum, type Vehicle } from './model.ts';
import { mentionText } from './mentions.ts';
import { sideLabel } from './photos.ts';
import { locale, tl } from './i18n.ts';

export type JobShareOpts = { ids: boolean; media: boolean; costs: boolean };
export const JS0: JobShareOpts = { ids: true, media: true, costs: false };
const KIND = (a: Activity) => ({ observation: tl('Observation'), test: tl('Test'), result: tl('Result'), repair: tl('Repair'), inspection: tl('Inspection'), ai: tl('AI') })[a.dtype as string] || tl('Note');
const notesOf = (f: CardForm) => f.activity.filter(a => a.kind === 'note').sort((a, b) => (a.at || '').localeCompare(b.at || ''));
const isImg = (type?: string) => /^image\//.test(type || '');

/** Every photo and file the page shows, in the order it matters: pictures first, then files, then sound and video. */
export function jobSources(f: CardForm): string[] {
  const inNotes = notesOf(f).flatMap(a => a.photos || []), av = (p: { video?: boolean; audio?: boolean }) => !!(p.video || p.audio);
  return [...new Set([...inNotes.filter(p => !av(p)), ...(f.photos || []), ...(f.files || []), ...inNotes.filter(av)].map(p => p.src).filter(Boolean))];
}

/** inline maps a file's address to a data: URL. A file that isn't in it is named as left out, since the page can't reach Garage. */
export function jobHTML(calc: Calc, v: Vehicle, f: CardForm, o: JobShareOpts, p: { from: string; note: string }, inline: Record<string, string>): string {
  // Everything from the garage is escaped: opened in the browser, the page runs as part of Garage.
  const E = (t: unknown) => String(t ?? '').replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!);
  const T = (t: string) => E(mentionText(t, calc.g)).replace(/\bhttps?:\/\/(?:(?!&quot;|&lt;|&gt;)[^\s<])+/g, u => `<a href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>`);
  const g = calc.g, task = Object.values(g.boards[v.id] || {}).flat().find(t => t.id === f.id), M = (n: number) => E(calc.money(n, true));
  const name = [v.year, v.make, v.model].filter(Boolean).join(' '), odo = calc.stats(v).odo;
  const kv = (rows: [string, unknown][]) => { const r = rows.filter(x => x[1]); return r.length ? `<dl>${r.map(([k, x]) => `<dt>${E(k)}</dt><dd>${E(x)}</dd>`).join('')}</dl>` : ''; };
  const sec = (title: string, body: string) => (body ? `<section><h2>${E(title)}</h2>${body}</section>` : '');
  const gone = (what: string) => `<p class="muted">${E(tl('{what}: not included', { what }))}</p>`;
  const fig = (src: string, cap: string) => (inline[src] ? `<figure><img src="${E(inline[src])}" alt="${E(cap || tl('Photo'))}">${cap ? `<figcaption>${E(cap)}</figcaption>` : ''}</figure>` : gone(cap || tl('Photo')));
  const figs = (xs: string[]) => (xs.length ? `<div class="figs">${xs.join('')}</div>` : '');
  const media = (a: Activity) => (o.media ? figs((a.photos || []).map(x => x.video || x.audio
    ? inline[x.src] ? `<${x.video ? 'video' : 'audio'} controls src="${E(inline[x.src])}"></${x.video ? 'video' : 'audio'}>` : gone(x.video ? tl('Video') : tl('Voice note'))
    : fig(x.src, ''))) : '');

  const s = f.summary, list = (xs: { text: string }[]) => (xs.length ? `<ul>${xs.map(x => `<li>${T(x.text)}</li>`).join('')}</ul>` : ''), para = (t: string) => (t ? `<p>${T(t)}</p>` : '');
  const sum = s ? [[tl('Likely cause'), para(s.cause)], [tl('Evidence'), list(s.evidence)], [tl('Ruled out'), list(s.ruledOut)], [tl('Next step'), para(s.next)]].filter(x => x[1]).map(([k, x]) => `<h3>${E(k)}</h3>${x}`).join('') : '';
  const fl = f.fault, FREQ = { always: tl('Always'), often: tl('Often'), rare: tl('Rare'), once: tl('Rare') };
  const wrong = para(f.note || fl?.symptoms || '') + (fl ? kv([[tl('When it happens'), fl.conditions.join(', ')], [tl('How often'), fl.freq && FREQ[fl.freq]], [tl('Since'), fl.since], [tl('Suspect'), fl.suspect]]) : '');
  const VERD = { low: tl('Low'), high: tl('High'), ok: tl('OK') };
  const reading = (a: Activity) => (a.dtype === 'test' && a.test?.reading ? `<p class="mono">${E(a.test.what)}: <b>${E(a.test.reading)}</b>${a.test.spec ? ` (${E(tl('spec {spec}', { spec: a.test.spec }))})` : ''}${a.test.verdict ? ` · ${E(VERD[a.test.verdict])}` : ''}</p>` : '');
  const when = (iso: string) => { const d = new Date(iso); return isNaN(+d) ? '' : d.toLocaleString(locale(), { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }); };
  const notes = notesOf(f).map(a => `<div class="note"><div class="kicker">${E(KIND(a))} <span>${E(when(a.at))}</span></div>${para(a.text)}${reading(a)}${media(a)}</div>`).join('');
  const steps = (f.checklist || []).map(c => `<li class="${c.result || 'todo'}"><span>${E(c.result === 'pass' ? tl('Done') : c.result === 'fail' ? tl('Failed') : tl('To do'))}</span><div>${E([c.label, c.spec, c.page].filter(Boolean).join(' · '))}${c.note ? `<div class="muted">${T(c.note)}</div>` : ''}</div></li>`).join('');
  const ps = g.parts.filter(x => x.cardId === f.id), cost = (x: Part) => (+x.cost || 0) * (+x.qty || 1);
  const rows = ps.filter(x => o.costs || !isCost(x)).map(x => `<tr><td><b>${E(x.name)}</b> ${E(fmtQty(x))}<div class="muted">${E([x.partNo, x.vendor].filter(Boolean).join(' · '))}</div></td><td>${E(isCost(x) ? COSTNAME[costKind(x)!] : tl(x.status))}</td>${o.costs ? `<td class="num">${M(cost(x))}</td>` : ''}</tr>`).join('');
  const total = o.costs ? ps.reduce((a, x) => a + cost(x), 0) + (+f.labour || 0) : 0;
  const parts = (rows ? `<table>${rows}</table>` : '') + (o.costs && total ? `<p>${E(tl('Cost so far'))}: <b>${M(total)}</b>${+f.labour ? ` (${E(tl('labour'))} ${M(+f.labour)})` : ''}</p>` : '');
  // Pictures already under a note aren't repeated.
  const shown = new Set(notesOf(f).flatMap(a => (a.photos || []).map(x => x.src))), files = f.files || [];
  const pics = o.media ? figs([...(f.photos || []).filter(x => x.src && !shown.has(x.src)).map(x => fig(x.src, [x.phase && (x.phase === 'before' ? tl('Before') : tl('After')), x.side && sideLabel(g.settings, x.side, v)].filter(Boolean).join(' · '))), ...files.filter(x => isImg(x.type)).map(x => fig(x.src, x.name))]) : '';
  const docs = o.media ? files.filter(x => !isImg(x.type)).map(x => (inline[x.src] ? `<p><a href="${E(inline[x.src])}" download="${E(x.name)}">${E(x.name)}</a></p>` : gone(x.name))).join('') : '';

  const css = `*{box-sizing:border-box}body{margin:0;background:#efeee9;color:#16171a;font:16px/1.55 -apple-system,'Helvetica Neue',Helvetica,Arial,sans-serif;overflow-wrap:anywhere}main{max-width:820px;margin:0 auto;padding:28px 20px 60px;background:#fff}.bar{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:10px 16px;background:#16171a;color:#c9cbd1;font-size:13px}.bar button{flex:none;font:600 13px/1 inherit;padding:12px 18px;border-radius:999px;border:0;background:#fff;color:#16171a;cursor:pointer}.kicker{font:600 12px/1.5 Menlo,monospace;letter-spacing:.08em;text-transform:uppercase;color:#55585f}.kicker span{font-weight:400;letter-spacing:0;text-transform:none}h1{font:600 32px/1.15 Georgia,serif;margin:8px 0 16px}h2{font:600 21px/1.2 Georgia,serif;margin:0 0 10px;padding-top:12px;border-top:2px solid #16171a}h3{font-size:14px;margin:14px 0 2px}section{margin-top:32px}p{margin:4px 0;white-space:pre-wrap}ul{margin:4px 0;padding-left:20px}a{color:#2450c8}dl{display:grid;grid-template-columns:minmax(90px,150px) 1fr;gap:4px 14px;margin:12px 0}dt{color:#5d6067}dd{margin:0;font-weight:500}.letter{margin:20px 0 0;padding:14px 18px;background:#f4f3ef;border-radius:8px}.note{padding:12px 0;border-bottom:1px solid #e3e2dd}.mono{font-family:Menlo,monospace;font-size:14px}.muted{color:#5d6067;font-size:13px}.steps{list-style:none;padding:0}.steps li{display:flex;gap:12px;padding:8px 0;border-bottom:1px solid #e3e2dd}.steps span{flex:none;width:60px;font-size:13px;font-weight:600;color:#5d6067}.steps .pass span{color:#137543}.steps .fail span{color:#b03427}table{width:100%;border-collapse:collapse;font-size:14px}td{border-bottom:1px solid #e3e2dd;padding:8px 8px 8px 0;vertical-align:top}.num{text-align:right;white-space:nowrap}.figs{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(260px,100%),1fr));gap:12px;margin-top:10px}figure{margin:0;break-inside:avoid}img,video{display:block;max-width:100%;max-height:85vh;border:1px solid #e3e2dd}audio{width:100%}figcaption{font-size:13px;color:#5d6067;margin-top:4px}footer{margin-top:40px;font-size:12px;color:#5d6067}@media print{body{background:#fff;font-size:12px}.bar{display:none}main{padding:0;max-width:none}h2,h3{break-after:avoid}img{max-height:110mm}.figs{grid-template-columns:1fr 1fr}}@page{margin:14mm}`;
  const title = [task ? tnum(task) : '', f.title].filter(Boolean).join(' ');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${E(f.title)} · ${E(name)}</title><style>${css}</style></head><body><div class="bar"><span>${E(tl('Read only'))}</span><button onclick="print()">${E(tl('Print / Save as PDF'))}</button></div><main><header><div class="kicker">${E(name)}</div><h1>${E(title)}</h1>${kv([[tl('Status'), COLNAME[f.col]], [tl('Priority'), PRIO[f.priority] ? tl(f.priority) : ''], [tl('Driving limit'), f.drive !== 'N/A' && driveText(f.drive)], [tl('Odometer'), odo ? odo.toLocaleString(locale()) + ' ' + calc.u : ''], [tl('Engine'), v.engine], [tl('Transmission'), v.transmission], [tl('Chassis code'), v.chassisCode], ...(o.ids ? [[tl('VIN'), v.vin], [tl('Rego'), v.plate]] as [string, unknown][] : [])])}${p.note.trim() ? `<div class="letter"><div class="kicker">${E(p.from.trim() ? tl('Message from {name}', { name: p.from.trim() }) : tl('Message'))}</div><p>${T(p.note.trim())}</p></div>` : ''}</header>${sec(tl('What’s wrong'), wrong)}${sec(tl('Where it’s up to'), sum)}${sec(tl('Notes, oldest first'), notes)}${sec(tl('Steps'), steps && `<ul class="steps">${steps}</ul>`)}${sec(tl('Parts'), parts)}${sec(tl('Photos'), pics)}${sec(tl('Files'), docs)}<footer>${E(tl('Shared from Garage on {date}. This is a copy of the job as it was then, as recorded by the owner.', { date: fdate(calc.TODAY) }))}</footer></main></body></html>`;
}
