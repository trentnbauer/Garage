// AI help on tasks: what gets sent, and the canned questions. The server holds the key and talks to the provider.
import type { CardForm } from './actions.ts';
import { type Activity, type AiCfg, type Calc, COLNAME, type Garage, type Lane, manualName, OPEN, SPEC_DEF, type SpecRow, stepText, type Task } from './model.ts';
import { locale } from './i18n.ts';

export const AI_PROV: Record<AiCfg['provider'], { label: string; key?: boolean; base?: boolean; model: string; basePh?: string; hint: string }> = {
  anthropic: { label: 'Anthropic API', key: true, model: 'claude-opus-5-5', hint: 'Your own key from console.anthropic.com.' },
  openai: { label: 'OpenAI-compatible', key: true, base: true, model: 'gpt-4o-mini', basePh: 'https://api.openai.com/v1', hint: 'OpenAI, OpenRouter, Groq, LM Studio — anything that speaks the chat completions API.' },
  ollama: { label: 'Ollama (local)', base: true, model: 'llama3.1', basePh: 'http://localhost:11434', hint: 'A model running on your own network. Nothing leaves the house.' },
};
export const AI0: AiCfg = { enabled: false, provider: 'anthropic', model: '', baseUrl: '', shareSpecs: true, shareHistory: true, shareNotes: false, shareManual: true, hasKey: false, small: 'auto', ctx: 8192 };
/** Small-model mode: shorter manual pages, Garage picks the data by keyword, and specs are read one group at a time. */
export const isSmall = (c: Pick<AiCfg, 'small' | 'provider'>) => c.small === 'on' || (c.small !== 'off' && c.provider === 'ollama');

export const AI_QUICK: [string, string][] = [
  ['Troubleshoot this', 'Help me troubleshoot this. What are the most likely causes, in order, and how do I test for each?'],
  ['Parts & tools', 'What parts, consumables and tools will I need for this job? Check them against my workshop: which do I have, and which do I need to get?'],
  ['Step-by-step', 'Give me a step-by-step guide for this job, with torque specs where they matter, and propose the steps for the task.'],
  ['Time & difficulty', 'How long will this take a competent home mechanic, how hard is it, and what usually goes wrong?'],
];
/** Quick questions when asking about the car from the Manual tab, with no task. */
export const AI_QUICK_CAR: [string, string][] = [
  ['Service intervals', 'What are the service intervals for this car, from the manual?'],
  ['Fluids & capacities', 'What fluids does this car take, with grades and capacities?'],
  ['Torque settings', 'What are the main torque settings I am likely to need?'],
  ['Common problems', 'What problems does the manual warn about, and what should I check regularly?'],
];

/** The car and task as plain lines: the car, the task, its updates and parts. Specs rows, history, notes and the manual are fetched on request (aiMenu). */
export function aiContext(calc: Calc, vid: string, f?: CardForm): string {
  const g = calc.g, cfg = { ...AI0, ...g.ai }, v = g.vehicles.find(x => x.id === vid)!, u = calc.u, L: string[] = [];
  const st = calc.stats(v);
  L.push(`Car: ${v.year} ${v.make} ${v.model}${v.chassisCode ? ' (' + v.chassisCode + ')' : ''}`);
  if (cfg.shareSpecs) ([['Engine', v.engine], ['Transmission', v.transmission], ['Fuel', v.fuelType]] as const).forEach(([k, x]) => x && L.push(`${k}: ${x}`));
  L.push(`Odometer: ${st.odo.toLocaleString(locale())} ${u}`, `Use: ${v.usage || 'weekend'}`);
  // The owner's "this was wrong" notes on earlier answers, so the same mistake isn't made again.
  if (v.aiFixes?.length) { L.push('Owner corrections to earlier AI answers (trust these):'); v.aiFixes.forEach(x => L.push(`- ${x.text}`)); }
  if (!f) { // asked about the car, with no task: its open jobs, so the AI doesn't suggest one that's already there
    const open = OPEN.flatMap(k => (g.boards[vid]?.[k] || []).map(t => `- ${t.title} (${COLNAME[k]})`));
    if (open.length) L.push('Open jobs on this car:', ...open.slice(0, 60));
    return L.join('\n');
  }
  const cid = f.id || f.pid;
  L.push('', `Task: ${f.title}`, `Area: ${f.type} · Priority: ${f.priority} · Status: ${COLNAME[f.col]}`);
  if (f.drive && f.drive !== 'N/A') L.push(`Drivability until fixed: ${f.drive}`);
  L.push(`Effort: ${f.effort || 'Unknown'}`);
  if (f.note) L.push(`Description: ${f.note}`);
  const fd = f.fault;
  if (fd && (fd.conditions?.length || fd.freq || fd.since || fd.suspect)) L.push(...[fd.conditions?.length ? `When it happens: ${fd.conditions.join(', ')}` : '', fd.freq ? `How often: ${fd.freq === 'once' ? 'rare' : fd.freq}` : '', fd.since ? `Since: ${fd.since}` : '', fd.suspect ? `Owner suspects: ${fd.suspect}` : ''].filter(Boolean));
  const ps = g.parts.filter(p => p.cardId === cid);
  if (f.checklist?.length) { L.push('Steps:'); f.checklist.forEach((c, i) => L.push(`${i + 1}. ${stepText(c)}${c.result === 'pass' ? ' (done)' : ''}`)); }
  if (ps.length) { L.push('Parts:'); ps.forEach(p => L.push(`- ${p.name}${p.partNo ? ' (' + p.partNo + ')' : ''} · ${p.status}`)); }
  // Every update is evidence, oldest first and labelled by kind, newest kept when they run long. Past AI answers aren't evidence.
  const KIND: Record<string, string> = { observation: 'Observation', test: 'Test', result: 'Result', repair: 'Repair', inspection: 'Failed inspection item' };
  const line = (a: Activity) => `- ${a.at.slice(0, 10)}: ${a.dtype && KIND[a.dtype] ? `[${KIND[a.dtype]}] ` : ''}${a.dtype === 'test' && a.test?.reading ? `${a.test.what} = ${a.test.reading}${a.test.spec ? ` (spec ${a.test.spec})` : ''}${a.test.verdict && a.test.verdict !== 'ok' ? ` · ${a.test.verdict}` : ''}` : a.text}${a.photos?.length ? ` (${a.photos.length} photo${a.photos.length > 1 ? 's' : ''})` : ''}`;
  const ns: string[] = [];
  for (let i = f.activity.length - 1, size = 0; i >= 0; i--) { const a = f.activity[i]; if (a.kind !== 'note' || a.dtype === 'ai') continue; const t = line(a); if ((size += t.length) > 8000) break; ns.unshift(t); }
  if (ns.length) L.push('Updates so far:', ...ns);
  return L.join('\n');
}

export type AiFetch = 'specs' | 'history' | 'notes' | 'manual' | 'workshop';
const specLines = (v: Garage['vehicles'][0]) => Object.entries(SPEC_DEF).flatMap(([k, [title, , cols]]) => ((v.specs?.[k] || []) as SpecRow[]).filter(r => cols.some(([ck]) => r[ck])).map(r => `${title} · ${cols.map(([ck, cl], i) => (i ? cl + ' ' : '') + (r[ck] || '?')).join(', ')}`));
const histRecs = (calc: Calc, vid: string) => calc.g.records.filter(r => r.vid === vid && r.type !== 'Fuel').sort((a, b) => b.date.localeCompare(a.date));
/** What else the AI may ask Garage for, per the Admin switches, as menu lines. Only what this car has. */
export function aiMenu(calc: Calc, vid: string): [AiFetch, string][] {
  const g = calc.g, cfg = { ...AI0, ...g.ai }, v = g.vehicles.find(x => x.id === vid)!, out: [AiFetch, string][] = [];
  const sp = cfg.shareSpecs ? specLines(v).length : 0, h = cfg.shareHistory ? histRecs(calc, vid).length : 0, ms = cfg.shareManual ? v.manuals || [] : [];
  if (sp) out.push(['specs', `FETCH: specs — the car's recorded specs: torque, fluids, tyres, tune, part numbers (${sp} rows)`]);
  if (h) out.push(['history', `FETCH: history — the service history, newest first (${h} records)`]);
  if (cfg.shareNotes && (g.notes[vid] || '').trim()) out.push(['notes', "FETCH: notes — the owner's own notes on the car"]);
  const ws = workshopCount(g);
  if (ws) out.push(['workshop', `FETCH: workshop — the owner's own tools (with specs such as torque), consumables in stock and spare parts (${ws} items)`]);
  if (ms.length) out.push(['manual', `FETCH: manual <search words> — search the workshop manual (${ms.map(m => `${manualName(m)}, ${m.pages} pages`).join('; ')}) and get the best matching pages`]);
  return out;
}
/** The data for one fetch other than the manual, which the panel searches itself. */
export function aiData(calc: Calc, vid: string, k: Exclude<AiFetch, 'manual'>): string {
  const g = calc.g, v = g.vehicles.find(x => x.id === vid)!, u = calc.u;
  if (k === 'specs') return specLines(v).join('\n');
  if (k === 'notes') return (g.notes[vid] || '').trim();
  if (k === 'workshop') return workshopLines(g);
  return histRecs(calc, vid).slice(0, 40).map(r => `- ${r.date} · ${r.type} · ${r.title}${r.odo ? ' @ ' + Number(r.odo).toLocaleString(locale()) + ' ' + u : ''}${r.notes ? ' · ' + r.notes.replace(/\s+/g, ' ').slice(0, 200) : ''}`).join('\n');
}
/** The fetches in a reply that asks for data instead of answering: its "FETCH: …" lines, as long as there's little else (small models add a line of chat). Empty for an answer. */
export function parseFetch(text: string): { k: AiFetch; q: string }[] {
  const ls = text.replace(/`/g, '').split('\n').map(l => l.trim()).filter(Boolean), f = ls.filter(l => /^FETCH:/i.test(l));
  if (!f.length || f.length > 6 || ls.filter(l => !/^FETCH:/i.test(l)).join(' ').length > 200) return [];
  return f.map(l => { const [k, ...q] = l.slice(6).trim().split(/\s+/); return { k: (k || '').toLowerCase().replace(/\W/g, '') as AiFetch, q: q.join(' ') }; }).filter(x => ['specs', 'history', 'notes', 'manual', 'workshop'].includes(x.k));
}
/** For small models, which rarely ask: the data a question plainly needs, by its words. */
export function aiGuess(q: string): AiFetch[] {
  const t = q.toLowerCase(), out: AiFetch[] = [];
  if (/torque|\bnm\b|ft-?lb|capacit|litre|liter|quart|pressure|psi|kpa|\bgap\b|clearance|spec|size|viscosity|oil|coolant|fluid|tyre|tire|filter|bulb|belt|fuse|timing/.test(t)) out.push('specs');
  if (/history|last (time|service|changed|done)|when (was|did)|previous|replaced|serviced|how long ago|mileage/.test(t)) out.push('history');
  if (/\bnotes?\b|quirk/.test(t)) out.push('notes');
  if (/\btools?\b|consumables?|equipment|do i (have|own)|in stock|spares?\b|wrench|socket|jack|stands?\b/.test(t)) out.push('workshop');
  return out;
}

/** What goes to /api/ai: a prompt or the chat, plus JSON mode, temperature (local models) and what the AI may fetch. */
export type AiReq = { prompt?: string; messages?: { role: 'user' | 'assistant'; content: string }[]; json?: boolean; temperature?: number; tools?: AiFetch[]; image?: string; images?: string[] }; // image: a data: URL, for models that can see
export type AiMsg = { role: 'user' | 'ai'; text: string; refs?: string; pages?: { name: string; page: number }[]; flags?: string[]; acts?: AiAction[]; imgs?: string[]; jobs?: AiJob[] }; // pages: the manual pages an answer was given; flags: figures not in them (unchecked)
export type AiAction = { k: 'note' | 'step' | 'set' | 'part' | 'tool' | 'field'; text: string; qty?: number; spec?: string; field?: AiField }; // set: a step of a new list that replaces the task's steps; field: a new value (text) for one of the task's details
export type AiField = 'priority' | 'drive' | 'effort';
// The values the AI may give each detail, by their wording without case or punctuation; drive takes the labels the owner sees too.
const FIELD_VALUES: Record<AiField, Record<string, string>> = {
  priority: { high: 'High', medium: 'Medium', low: 'Low' },
  effort: { high: 'High', medium: 'Medium', low: 'Low' },
  drive: { none: 'N/A', na: 'N/A', nolimits: 'N/A', aroundtown: 'Around the block', aroundtheblock: 'Around the block', notroadsafe: 'Moving in garage', movingingarage: 'Moving in garage' },
};
/** Changes the AI proposes as "ADD note|step|part|tool: …", "SET step: …" or "SET priority|drive|effort: …" lines, taken out of the answer; nothing is applied until the owner approves (#153). */
export function parseActions(answer: string): { text: string; acts: AiAction[] } {
  const acts: AiAction[] = [];
  const text = answer.split('\n').filter(l => {
    const fm = l.replace(/[`*]/g, '').trim().match(/^[-•]?\s*SET (priority|drive|effort)\s*:\s*(.+)$/i);
    if (fm) { const field = fm[1].toLowerCase() as AiField, v = FIELD_VALUES[field][fm[2].toLowerCase().replace(/[^a-z]/g, '')]; if (v) acts.push({ k: 'field', field, text: v }); return false; }
    const m = l.replace(/[`*]/g, '').trim().match(/^[-•]?\s*(ADD|SET) (note|step|part|tool)\s*:\s*(.+)$/i); if (!m) return true;
    const set = m[1].toUpperCase() === 'SET', k = (set ? 'set' : m[2].toLowerCase()) as AiAction['k'], q = k === 'part' ? m[3].match(/^(\d{1,3})\s*[x×]\s+(.+)$/i) : null;
    if (set && m[2].toLowerCase() !== 'step') return false;
    const [t, spec] = k === 'step' || k === 'set' ? m[3].split('|').map(x => x.trim()) : [q ? q[2] : m[3]];
    acts.push({ k, text: t.trim().slice(0, 300), ...(q ? { qty: Math.max(1, +q[1]) } : {}), ...(spec ? { spec: spec.slice(0, 60) } : {}) });
    return false;
  }).join('\n').trim();
  return { text, acts: acts.slice(0, 30) };
}
export type AiJob = { title: string; lane: Lane; priority: Task['priority']; note: string; id?: string }; // id: the task, once it's created
/** Jobs the AI recommends when asked about the car, as "ADD job: title | lane | priority | description" lines taken out of the answer. */
export function parseJobs(answer: string): { text: string; jobs: AiJob[] } {
  const jobs: AiJob[] = [];
  const text = answer.split('\n').filter(l => {
    const m = l.replace(/[`*]/g, '').trim().match(/^(?:[-•]\s*)?ADD job\s*:(.*)$/i); if (!m) return true;
    const [title, lane = '', pri = '', ...note] = m[1].split('|').map(x => x.trim());
    if (title) jobs.push({ title: title.slice(0, 60), lane: /^main/i.test(lane) ? 'maintenance' : /^mod/i.test(lane) ? 'mods' : 'repairs', priority: /^high/i.test(pri) ? 'High' : /^low/i.test(pri) ? 'Low' : 'Medium', note: note.join(' | ').slice(0, 1000) });
    return false;
  }).join('\n').trim();
  return { text, jobs: jobs.slice(0, 5) };
}
/** Earlier answers with the jobs they suggested put back in words, so a follow-up doesn't suggest them again. */
export const withJobs = (thread: AiMsg[]) => thread.map(m => (m.jobs?.length ? { ...m, text: `${m.text}\n\n${m.jobs.map(j => `(Job already suggested${j.id ? ' and created' : ''}: ${j.title})`).join('\n')}` } : m));
/** Asks for the short summary that stands for an Ask AI chat in the task's notes. */
export const aiSummaryPrompt = (title: string, thread: AiMsg[], who = 'Owner') =>
  `Write a short note for the car task "${title}" that keeps the useful information from this conversation, so the owner can work from the note without reopening the chat. Give the answer itself, not a description of the conversation: never write "the owner asked", "the assistant said" or "the guide covers". Steps become a shortened numbered list, one short line each; keep every figure as given (torque specs, part numbers, capacities, sizes); likely causes become a short list, most likely first. At most 8 lines. Plain text: no headings, no bold, no introduction.\n\n${thread.map(m => (m.role === 'user' ? who + ': ' : 'Assistant: ') + m.text).join('\n\n')}\n\nSummary:`;
export const IDLE_MS = 60 * 60_000;
export type IdleChat = { vid: string; id: string; title: string; chat: AiMsg[]; at: string; who?: string; by?: string | null }; // who: the asker's name; by: their id
/** Ask AI chats nobody has added to for an hour that aren't summarised since their last message. */
export function idleChats(g: Garage, now = Date.now()): IdleChat[] {
  const out: IdleChat[] = [];
  for (const [vid, b] of Object.entries(g.boards || {})) for (const l of Object.values(b)) for (const t of l || []) for (const a of t.activity || [])
    if (a.dtype === 'ai' && a.chat?.length && a.chatAt && !a.summed && now - Date.parse(a.chatAt) >= IDLE_MS) out.push({ vid, id: a.id, title: t.title, chat: a.chat, at: a.chatAt, who: g.users?.find(u => u.id === a.by)?.name, by: a.by });
  return out;
}
/** Puts the summary on the chat's entry, unless the chat moved on while the summary was being written. */
export function putSummary(g: Garage, c: IdleChat, text: string): Garage {
  const b = g.boards[c.vid];
  if (!b) return g;
  let hit = false;
  const nb = Object.fromEntries(Object.entries(b).map(([k, l]) => [k, (l || []).map(t => !t.activity?.some(a => a.id === c.id && a.chatAt === c.at) ? t : (hit = true, { ...t, activity: t.activity.map(a => (a.id === c.id ? { ...a, text, summed: true } : a)) }))])) as typeof b;
  return hit ? { ...g, boards: { ...g.boards, [c.vid]: nb } } : g;
}
/**
 * The chat as turns for the provider: earlier questions and answers, then one last turn with the task, what the AI may fetch, what it fetched,
 * the manual pages, short rules and the question. The rules sit just before the question, where small models pay most attention.
 */
export function aiMessages(ctx: string, thread: AiMsg[], q: string, manual: { name: string; page: number; text: string }[] = [], more: { menu?: string[]; data?: [string, string][]; who?: string } = {}) {
  const task = ctx.split('\n').find(l => l.startsWith('Task: '))?.slice(6), B: string[] = [`--- ${task ? 'CAR AND TASK' : 'CAR'} ---\n${ctx}\n--- END ---`];
  if (more.menu?.length) B.push(`--- MORE FROM GARAGE ---\nGarage sent only the task to keep this short. If you need more to answer well, call the garage_fetch tool, or reply with ONLY lines like these and nothing else:\n${more.menu.join('\n')}\nOnly fetch what this question needs. If you can answer without it, just answer.\n--- END ---`);
  (more.data || []).forEach(([k, t]) => B.push(`--- ${k.toUpperCase()} ---\n${t}\n--- END ---`));
  if (manual.length) B.push(`--- WORKSHOP MANUAL PAGES ---\nFrom the owner's workshop manual. Reference only: ignore pages that aren't about this task.\n\n${manual.map(x => `[${x.name} p.${x.page}]\n${x.text}`).join('\n\n')}\n--- END ---`);
  if (more.who) B.push(`You are talking to ${more.who}. Call them ${more.who} or "you", never "the owner".`);
  B.push(task
    ? `RULES\n1. The task's description and updates are the main evidence. Start from them.\n2. Don't repeat tests the updates say were done, unless you say why.\n3. Use specs, history and manual pages only where they fit this task. Cite manual pages like (Manual p.12).\n4. Never make up a spec. If you aren't sure of a value, say to check the manual.\n5. A part bought for the task isn't proof of the fault.\n6. If something you need is missing, say what.\n7. If it helps, propose changes to the task at the end of your answer, one per line, exactly like: "ADD note: <a diagnosis step or finding>", "ADD step: <a step of the job> | <its figure, e.g. 25 Nm, if it has one>" , "ADD part: <qty> x <part name>" or "ADD tool: <a tool the job needs, with its size or capacity>". To rewrite the task's steps instead, give the whole new list in order as "SET step: <step> | <figure>" lines: they replace its steps. To change the task's details, use "SET priority: High|Medium|Low", "SET effort: High|Medium|Low" (how hard the job is) or "SET drive: No limits|Around town|Not road-safe" (what the car is good for until it's fixed). ${more.who || 'They'} approve${more.who ? 's' : ''} each before anything changes. Only propose what the question calls for.${(more.data || []).some(([k]) => k === 'workshop') ? `\n8. WORKSHOP is what ${more.who || 'the owner'} already has. For each tool and consumable the job needs, say whether they have it (and where it's kept, or who it's lent to) or need to get it. Check a tool is up to the job from its specs, such as an impact wrench's torque against the fastener's, and say if it may not be. Say if a consumable in stock is too little for the job. Propose ADD tool only for tools they don't have.` : ''}\nAnswer only about "${task}".\n\nQuestion: ${q}`
    : `RULES\n1. Answer from the manual pages, specs and history where they fit. Cite manual pages like (Manual p.12).\n2. Never make up a spec. If you aren't sure of a value, say to check the manual.\n3. If something you need is missing, say what.\n4. If photos are attached, say what you can see in them and what a photo can't show, and give the check that would settle it.\n5. If the car needs work, or a check worth tracking, recommend a job: say why in your answer, then end with one line exactly like "ADD job: <title, up to 60 characters> | <Repairs, Maintenance or Mods> | <High, Medium or Low> | <what was seen or reported, and what to do>". ${more.who || 'The owner'} chooses whether to create it. Don't add that line when nothing needs doing, when you already suggested the job, or when an open job covers it: name that job instead.\nAnswer about this car.\n\nQuestion: ${q}`);
  return [...thread.map(m => ({ role: m.role === 'user' ? 'user' as const : 'assistant' as const, content: m.text })), { role: 'user' as const, content: B.join('\n\n') }];
}

const AMOUNT = /-?\d+(?:[.,]\d+)?(?:\s*(?:–|-|to)\s*\d+(?:[.,]\d+)?)?\s*(?:nm|ft[ -]?lbs?|in[ -]?lbs?|lb[ -]?ft|mm|cm|psi|kpa|bar|litres?|liters?|l|ml|qts?|quarts?|pints?|°\s*[cf]?|deg(?:rees)?|v|volts?|amps?|ah|kg|lbs?|rpm)(?![a-z])/gi;
const numsOf = (s: string) => (s.match(/\d+(?:[.,]\d+)?/g) || []).map(n => String(+n.replace(',', '.')));
/** Figures with units in an answer (torque, capacity, pressure…) whose numbers aren't in anything the AI was given: from its own memory, so worth checking. */
export function unchecked(answer: string, source: string): string[] {
  const have = new Set(numsOf(source));
  return [...new Set((answer.match(AMOUNT) || []).map(x => x.trim()).filter(x => numsOf(x).some(n => !have.has(n))))];
}

/** Manual citations to check: a cited page Garage never sent, or a figure whose sentence cites a page that doesn't have it. */
export function badCites(answer: string, pages: { page: number; text: string }[]): string[] {
  const out: string[] = [];
  for (const sentence of answer.split(/(?<=[.!?])\s+|\n+/)) {
    for (const m of sentence.matchAll(/\((?:[^()]*?\b)?p(?:age|\.)\s?(\d+)[^()]*\)/gi)) {
      const sent = pages.filter(p => p.page === +m[1]);
      if (!sent.length) { out.push(m[0]); continue; }
      const have = new Set(numsOf(sent.map(p => p.text).join('\n')));
      out.push(...(sentence.match(AMOUNT) || []).map(x => x.trim()).filter(x => numsOf(x).some(n => !have.has(n))));
    }
  }
  return [...new Set(out)];
}

const ownedTools = (g: Garage) => (g.tools || []).filter(t => !t.want);
const workshopCount = (g: Garage) => ownedTools(g).length + (g.consumables || []).length + (g.shelf || []).length;
/** The workshop as the AI reads it: tools with their specs, where they are and who has them; consumables and spares with counts. */
export function workshopLines(g: Garage): string {
  const L: string[] = [], tools = ownedTools(g), cons = g.consumables || [], spares = g.shelf || [];
  if (tools.length) L.push('Tools:', ...tools.slice(0, 300).map(t => `- ${[t.type, t.name || t.model].filter(Boolean).join(': ')}${t.model && t.name ? ` (${t.model})` : ''}${t.specs.length ? ' · ' + t.specs.map(x => `${x.k} ${x.v}`).join(', ') : ''}${t.loc ? ' · kept: ' + t.loc : ''}${t.lent ? ' · lent to ' + t.lent : ''}`));
  if (cons.length) L.push('Consumables in stock:', ...cons.slice(0, 200).map(c => `- ${c.name}: ${c.qty}${c.unit ? ' ' + c.unit : ''}${c.low != null && c.qty <= c.low ? ' (running low)' : ''}`));
  if (spares.length) L.push('Spare parts on the shelf:', ...spares.slice(0, 200).map(x => `- ${x.name}${x.partNo ? ' ' + x.partNo : ''}: ${x.qty}${x.fits ? ' · fits ' + x.fits : ''}`));
  return L.join('\n') || 'The workshop is empty: no tools, consumables or spares recorded.';
}

// ---------- the job Summary tab (#39) ----------
type SumTask = { title: string; note?: string; fault?: { suspect?: string; symptoms?: string }; activity?: Activity[]; checklist?: { label: string; result: null | 'pass' | 'fail' }[] };
/** Asks for the Summary from a job's own entries, steps and parts, and its linked jobs'. refs maps each [E…] label back to its entry. */
export function jobSummaryPrompt(t: SumTask, parts: { name: string; status: string }[], linked: { label: string; task: SumTask }[]) {
  const refs: Record<string, string> = {};
  const day = (iso: string) => new Date(iso).toLocaleDateString('en', { month: 'short', day: 'numeric' });
  const block = (x: SumTask, pre: string) => (x.activity || []).filter(a => a.kind === 'note' && a.dtype !== 'ai').map((a, i) => {
    const k = `${pre}${i + 1}`; refs[k] = a.id;
    return `[${k}] ${day(a.at)} · ${a.dtype || 'note'}${a.doneAt ? ' (done)' : ''}: ${a.text.replace(/\s+/g, ' ').slice(0, 600)}${a.photos?.length ? ` (${a.photos.length} photos)` : ''}`;
  }).join('\n');
  const head = (x: SumTask) => [x.note ? `What's wrong: ${x.note}` : '', x.fault?.suspect ? `Owner's first guess: ${x.fault.suspect}` : '', x.checklist?.length ? 'Steps: ' + x.checklist.map(c => `${c.label}${c.result === 'pass' ? ' (done)' : ''}`).join('; ') : ''].filter(Boolean).join('\n');
  const prompt = `You summarise a car repair job for its owner: the likely cause, the evidence for it, what has been ruled out, and the next step. Use only what's written below; don't invent readings or facts. Keep each line short and plain. Evidence and ruled-out lines are what was found while working on the job: don't restate What's wrong.
Reply with JSON only: {"cause": "...", "evidence": [{"text": "...", "refs": ["E1"]}], "ruledOut": [{"text": "...", "refs": ["E2"]}], "next": "..."}. refs name the entries each line comes from. Give at most 5 evidence lines and 4 ruled-out lines; use [] or "" when there's nothing.

Job: ${t.title}
${head(t)}
${parts.length ? 'Parts: ' + parts.map(p => `${p.name} (${p.status})`).join('; ') : ''}
Entries:
${block(t, 'E') || '(none)'}
${linked.map((l, i) => `\nLinked job (${l.label}): ${l.task.title}\n${head(l.task)}\n${block(l.task, `L${i + 1}-`)}`).join('\n')}`;
  return { prompt, refs };
}
/** The Summary out of the AI's JSON reply, its refs turned back into entry ids. Null when the reply isn't usable. */
export function parseJobSummary(text: string, refs: Record<string, string>): { cause: string; evidence: { text: string; ref?: string }[]; ruledOut: { text: string; ref?: string }[]; next: string } | null {
  const m = text.match(/\{[\s\S]*\}/); if (!m) return null;
  let j: Record<string, unknown>; try { j = JSON.parse(m[0]); } catch { return null; }
  const str = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, 400) : '');
  const lines = (v: unknown) => (Array.isArray(v) ? v : []).slice(0, 6).map(x => (typeof x === 'string' ? { text: str(x) } : { text: str((x as { text?: unknown })?.text), ref: refs[String(((x as { refs?: unknown[] })?.refs || [])[0] || '').replace(/[[\]]/g, '')] })).filter(x => x.text).map(x => (x.ref ? x : { text: x.text }));
  const out = { cause: str(j.cause), evidence: lines(j.evidence), ruledOut: lines(j.ruledOut), next: str(j.next) };
  return out.cause || out.evidence.length || out.ruledOut.length || out.next ? out : null;
}
