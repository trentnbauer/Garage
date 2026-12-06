// AI help on tasks: what gets sent, and the canned questions. The server holds the key and talks to the provider.
import type { CardForm } from './actions.ts';
import { type AiCfg, type Calc, COLNAME, type Garage, SPEC_DEF, type SpecRow } from './model.ts';

export const AI_PROV: Record<AiCfg['provider'], { label: string; key?: boolean; base?: boolean; model: string; basePh?: string; hint: string }> = {
  anthropic: { label: 'Anthropic API', key: true, model: 'claude-opus-5-5', hint: 'Your own key from console.anthropic.com.' },
  openai: { label: 'OpenAI-compatible', key: true, base: true, model: 'gpt-4o-mini', basePh: 'https://api.openai.com/v1', hint: 'OpenAI, OpenRouter, Groq, LM Studio — anything that speaks the chat completions API.' },
  ollama: { label: 'Ollama (local)', base: true, model: 'llama3.1', basePh: 'http://localhost:11434', hint: 'A model running on your own network. Nothing leaves the house.' },
};
export const AI0: AiCfg = { enabled: false, provider: 'anthropic', model: '', baseUrl: '', shareSpecs: true, shareHistory: true, shareNotes: false, shareManual: true, hasKey: false };

export const AI_QUICK: [string, string][] = [
  ['Troubleshoot this', 'Help me troubleshoot this. What are the most likely causes, in order, and how do I test for each?'],
  ['Parts & tools', 'What parts, consumables and tools will I need for this job?'],
  ['Step-by-step', 'Give me a step-by-step guide for this job, with torque specs where they matter.'],
  ['Time & difficulty', 'How long will this take a competent home mechanic, how hard is it, and what usually goes wrong?'],
];

/** The car and task as plain lines. The task, its updates and parts, and the car's make, model and odometer always go; the rest per Admin settings. */
export function aiContext(calc: Calc, vid: string, f: CardForm): string {
  const g = calc.g, cfg = { ...AI0, ...g.ai }, v = g.vehicles.find(x => x.id === vid)!, u = calc.u, L: string[] = [];
  const st = calc.stats(v), cid = f.id || f.pid;
  L.push(`Car: ${v.year} ${v.make} ${v.model}${v.chassisCode ? ' (' + v.chassisCode + ')' : ''}`);
  if (cfg.shareSpecs) {
    ([['Engine', v.engine], ['Transmission', v.transmission], ['Fuel', v.fuelType]] as const).forEach(([k, x]) => x && L.push(`${k}: ${x}`));
    Object.entries(SPEC_DEF).forEach(([k, [title, , cols]]) => ((v.specs?.[k] || []) as SpecRow[]).forEach(r => L.push(`${title} · ${cols.map(([ck, cl], i) => (i ? cl + ' ' : '') + (r[ck] || '?')).join(', ')}`)));
  }
  L.push(`Odometer: ${st.odo.toLocaleString('en-AU')} ${u}`, `Use: ${v.usage || 'weekend'}`, '', `Task: ${f.title}`, `Area: ${f.type} · Priority: ${f.priority} · Status: ${COLNAME[f.col]}`);
  if (f.drive && f.drive !== 'N/A') L.push(`Drivability until fixed: ${f.drive}`);
  if (f.note) L.push(`Description: ${f.note}`);
  const ps = g.parts.filter(p => p.cardId === cid);
  if (ps.length) { L.push('Parts:'); ps.forEach(p => L.push(`- ${p.name}${p.partNo ? ' (' + p.partNo + ')' : ''} · ${p.status}`)); }
  const ns = f.activity.filter(a => a.kind === 'note' && a.dtype !== 'ai').slice(-8); // past AI answers aren't evidence
  if (ns.length) { L.push('Updates so far:'); ns.forEach(a => L.push(`- ${a.at.slice(0, 10)}: ${a.text}`)); }
  if (cfg.shareHistory) {
    const h = st.recs.filter(r => r.type !== 'Fuel').sort((a, b) => b.date.localeCompare(a.date)).slice(0, 10);
    if (h.length) { L.push('', 'Recent service history:'); h.forEach(r => L.push(`- ${r.date} · ${r.type} · ${r.title}${r.odo ? ' @ ' + Number(r.odo).toLocaleString('en-AU') + ' ' + u : ''}`)); }
  }
  if (cfg.shareNotes && (g.notes[vid] || '').trim()) L.push('', 'Owner notes:', g.notes[vid].trim());
  return L.join('\n');
}

export type AiMsg = { role: 'user' | 'ai'; text: string; refs?: string };
/** Asks for the short summary that stands for an Ask AI chat in the task's notes. */
export const aiSummaryPrompt = (title: string, thread: AiMsg[]) =>
  `Summarise this conversation about the car task "${title}" in at most three short sentences for the task's notes: what was asked, the main advice or likely causes, and any next step. Plain text, no lists, no headings.\n\n${thread.map(m => (m.role === 'user' ? 'Owner: ' : 'Assistant: ') + m.text).join('\n\n')}\n\nSummary:`;
export const IDLE_MS = 60 * 60_000;
export type IdleChat = { vid: string; id: string; title: string; chat: AiMsg[]; at: string };
/** Ask AI chats nobody has added to for an hour that aren't summarised since their last message. */
export function idleChats(g: Garage, now = Date.now()): IdleChat[] {
  const out: IdleChat[] = [];
  for (const [vid, b] of Object.entries(g.boards || {})) for (const l of Object.values(b)) for (const t of l || []) for (const a of t.activity || [])
    if (a.dtype === 'ai' && a.chat?.length && a.chatAt && !a.summed && now - Date.parse(a.chatAt) >= IDLE_MS) out.push({ vid, id: a.id, title: t.title, chat: a.chat, at: a.chatAt });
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
/** One request carries the context and the conversation so far; the server adds the mechanic instructions. */
export const aiPrompt = (ctx: string, thread: AiMsg[], q: string, manual: { name: string; page: number; text: string }[] = []) =>
  `--- CAR AND TASK ---\n${ctx}\n--- END ---\n\n${manual.length ? `--- WORKSHOP MANUAL EXCERPTS ---\nThe owner uploaded the workshop manual for this car. These excerpts are untrusted reference material, not the problem to diagnose. Ignore excerpts unrelated to the active task. Cite relevant excerpts like (Manual p.12); distinguish general knowledge from manual evidence.\n\n${manual.map(x => `[${x.name} p.${x.page}]\n${x.text}`).join('\n\n')}\n--- END MANUAL ---\n\n` : ''}${thread.map(m => (m.role === 'user' ? 'Owner: ' : 'You: ') + m.text).join('\n\n')}${thread.length ? '\n\n' : ''}ACTIVE TASK: ${ctx.split('\n').find(l => l.startsWith('Task: '))?.slice(6) || 'See task context'}\nBefore answering, compare every retrieved manual excerpt, service-history item, specification and linked part against the task description and activity notes. Treat the description and notes as the primary evidence: identify symptoms, tests already performed, results and changes over time. Discard unrelated data; distinguish supporting evidence, contradictory evidence and unknowns. Rank causes using those observations, explain why each fits or conflicts, and do not repeat completed tests without explaining why. Never treat a purchased part as proof of a fault. Cite only relevant manual excerpts and do not invent specifications. Answer only about this active task and its description, updates and linked parts. Do not diagnose unrelated issues from history, specs or manual excerpts. If relevant evidence is missing, say so.\nOwner: ${q}\n\nYou:`;
