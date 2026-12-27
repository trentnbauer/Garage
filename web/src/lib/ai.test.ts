import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jobFromAi, newCardForm } from './actions.ts';
import { aiContext, aiData, aiGuess, aiMenu, aiMessages, aiSummaryPrompt, idleChats, isSmall, parseActions, parseFetch, parseJobs, putSummary, withJobs } from './ai.ts';
import { Calc } from './model.ts';
import { seed } from './seed.ts';

test('AI context sends only the car and task; specs, history, notes and the manual are on request, per the admin switches', () => {
  const g = seed('u1', '2026-11-27');
  const f = { ...newCardForm('backlog'), title: 'Squeaky brakes', note: 'Front left squeals' };
  const cfg = { enabled: true, provider: 'anthropic' as const, model: '', baseUrl: '', shareSpecs: true, shareHistory: true, shareNotes: true, shareManual: true, hasKey: true, small: 'auto' as const, ctx: 8192 };
  g.notes.v1 = 'Pads are cheap ones';
  g.vehicles[0].manuals = [{ id: 'm', name: 'haynes.pdf', pages: 300, size: 1, at: '', src: '', text: '' }];
  const calc = new Calc({ ...g, ai: cfg }, '2026-11-27'), ctx = aiContext(calc, 'v1', f);
  assert.match(ctx, /^Car: \d{4} /);
  assert.match(ctx, /Task: Squeaky brakes\nArea: .* · Status: Backlog/);
  assert.match(ctx, /Description: Front left squeals/);
  assert.doesNotMatch(ctx, /Torque specs|service history|Pads are cheap/i);
  assert.deepEqual(aiMenu(calc, 'v1').map(([k]) => k), ['specs', 'history', 'notes', 'workshop', 'manual']);
  assert.match(aiMenu(calc, 'v1')[4][1], /^FETCH: manual <search words> .*haynes, 300 pages/);
  assert.match(aiData(calc, 'v1', 'specs'), /^Torque specs · Wheel nuts, Torque 65–80 ft-lb$/m);
  assert.match(aiData(calc, 'v1', 'history'), /^- \d{4}-\d\d-\d\d · /);
  assert.equal(aiData(calc, 'v1', 'notes'), 'Pads are cheap ones');
  const off = new Calc({ ...g, ai: { ...cfg, shareSpecs: false, shareHistory: false, shareNotes: false, shareManual: false } }, '2026-11-27');
  assert.deepEqual(aiMenu(off, 'v1').map(([k]) => k), ['workshop']); // the workshop isn't the car's data, so it has no switch
  assert.deepEqual(aiMenu(new Calc({ ...g, tools: [], consumables: [], shelf: [], ai: off.g.ai }, '2026-11-27'), 'v1'), []);
  const m = aiMessages('Task: x', [{ role: 'user', text: 'a' }, { role: 'ai', text: 'b' }], 'c', [], { menu: ['FETCH: specs — s'], data: [['history', '- h']] });
  assert.deepEqual(m.slice(0, 2), [{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }]); // earlier turns as turns
  assert.match(m[2].content, /^--- CAR AND TASK ---\nTask: x[\s\S]*--- MORE FROM GARAGE ---[\s\S]*FETCH: specs — s[\s\S]*--- HISTORY ---\n- h\n--- END ---\n\nRULES\n1\. [\s\S]*Answer only about "x"\.\n\nQuestion: c$/);
  assert.doesNotMatch(aiMessages('Task: x', [], 'c')[0].content, /MORE FROM GARAGE/);
});

test('FETCH lines ask for data, even with a line of chat around them; a real answer is an answer', () => {
  assert.deepEqual(parseFetch('FETCH: specs\n`FETCH: manual timing belt tension`'), [{ k: 'specs', q: '' }, { k: 'manual', q: 'timing belt tension' }]);
  assert.deepEqual(parseFetch('Sure, let me check.\nFETCH: specs'), [{ k: 'specs', q: '' }]);
  assert.deepEqual(parseFetch('Check the pads first. ' + 'They wear on the inside edge before the outside, so pull the caliper and look at both. '.repeat(3) + '\nFETCH: specs'), []);
  assert.deepEqual(parseFetch('FETCH: wiring'), []);
});

test('Small models: on for Ollama unless turned off; Garage guesses the data a question needs', () => {
  assert.deepEqual([isSmall({ small: 'auto', provider: 'ollama' }), isSmall({ small: 'auto', provider: 'openai' }), isSmall({ small: 'on', provider: 'anthropic' }), isSmall({ small: 'off', provider: 'ollama' })], [true, false, true, false]);
  assert.deepEqual(aiGuess('What torque for the wheel nuts?'), ['specs']);
  assert.deepEqual(aiGuess('When was the oil last changed?'), ['specs', 'history']);
  assert.deepEqual(aiGuess('Why does it hesitate?'), []);
});
test('AI context leaves out saved AI answers, so the AI does not treat its own guesses as evidence', () => {
  const g = seed('u1', '2026-11-27');
  const at = '2026-11-27T10:00:00Z';
  const f = { ...newCardForm('backlog'), title: 'Rough idle', activity: [
    { id: 'a', at, kind: 'note' as const, text: 'Idles at 600 rpm when warm', by: 'u1', dtype: 'observation' as const },
    { id: 'b', at, kind: 'note' as const, text: 'Asked: why?\n\nProbably a vacuum leak', by: 'u1', dtype: 'ai' as const },
  ] };
  const ctx = aiContext(new Calc({ ...g, ai: { enabled: true, provider: 'anthropic', model: '', baseUrl: '', shareSpecs: false, shareHistory: false, shareNotes: false, shareManual: false, hasKey: true, small: 'auto', ctx: 8192 } }, '2026-11-27'), 'v1', f);
  assert.match(ctx, /Idles at 600 rpm when warm/);
  assert.doesNotMatch(ctx, /vacuum leak/);
});

test('Summary prompt carries the task and the whole chat', () => {
  const p = aiSummaryPrompt('Rough idle', [{ role: 'user', text: 'Why does it idle low?' }, { role: 'ai', text: 'Check for a vacuum leak.' }]);
  assert.match(p, /"Rough idle"/);
  assert.match(p, /not a description of the conversation/); // the note holds the advice, not "the owner asked for…"
  assert.match(p, /Owner: Why does it idle low\?\n\nAssistant: Check for a vacuum leak\.\n\nSummary:$/);
});

test('Ask AI chats are summarised once idle an hour, and not if the chat moved on', () => {
  const g = structuredClone(seed());
  const [vid, b] = Object.entries(g.boards)[0], t = Object.values(b).flat()[0];
  const at = '2026-01-01T10:00:00.000Z', chat = [{ role: 'user' as const, text: 'Why the misfire?' }, { role: 'ai' as const, text: 'Check the coils.' }];
  t.activity = [...(t.activity || []), { id: 'c1', at, kind: 'note', text: 'Why the misfire?', by: null, dtype: 'ai', chat, chatAt: at, summed: false }];
  assert.equal(idleChats(g, Date.parse(at) + 59 * 60_000).length, 0);
  const [c] = idleChats(g, Date.parse(at) + 60 * 60_000);
  assert.deepEqual([c.vid, c.id, c.title, c.chat], [vid, 'c1', t.title, chat]);
  const out = putSummary(g, c, 'Misfire; check coils.'), a = Object.values(out.boards[vid]).flat().find(x => x.id === t.id)!.activity!.find(x => x.id === 'c1')!;
  assert.deepEqual([a.text, a.summed], ['Misfire; check coils.', true]);
  assert.equal(idleChats(out, Date.now()).length, 0);
  const moved = structuredClone(g);
  Object.values(moved.boards[vid]).flat().find(x => x.id === t.id)!.activity!.find(x => x.id === 'c1')!.chatAt = '2026-01-01T10:30:00.000Z';
  assert.equal(putSummary(moved, c, 'stale'), moved);
});

test('Asked from the Manual tab: the car alone with car rules; owner corrections go with every question', async () => {
  const g = seed('u1', '2026-11-27');
  g.vehicles[0].aiFixes = [{ id: 'x', text: 'Oil capacity is 4.5 L, not 5 L', at: '' }];
  const calc = new Calc(g, '2026-11-27'), ctx = aiContext(calc, 'v1');
  assert.doesNotMatch(ctx, /Task:/);
  assert.match(ctx, /Owner corrections to earlier AI answers \(trust these\):\n- Oil capacity is 4.5 L, not 5 L/);
  const last = aiMessages(ctx, [], 'Oil capacity?').at(-1)!.content;
  assert.match(last, /^--- CAR ---/);
  assert.match(last, /Answer about this car\.\n\nQuestion: Oil capacity\?$/);
  assert.match(aiContext(calc, 'v1', { ...newCardForm('backlog'), title: 'Oil change' }), /trust these[\s\S]*Task: Oil change/);
});

test('Ask AI flags figures with units that are not in anything it was sent', async () => {
  const { unchecked } = await import('./ai.ts');
  const src = 'Wheel nuts 88-118 Nm. Sump plug 30 Nm. Oil 4,5 litres.';
  assert.deepEqual(unchecked('Torque the wheel nuts to 88–118 Nm, the sump plug to 35 Nm and the drain bolt to 25 ft-lb. Fill with 4.5 L. Step 2: wait 5 minutes.', src), ['35 Nm', '25 ft-lb']);
  assert.deepEqual(unchecked('Camber -1.5° front, 32 psi.', 'camber -1.5'), ['32 psi']);
});

test('parseActions takes proposed changes out of an answer', () => {
  const r = parseActions('Check the hoses first.\n\nADD note: Pressure-test the cooling system\n- ADD step: Drain coolant\n**ADD part:** 2 x Hose clamp\nADD part: Thermostat');
  assert.equal(r.text, 'Check the hoses first.');
  assert.deepEqual(r.acts, [{ k: 'note', text: 'Pressure-test the cooling system' }, { k: 'step', text: 'Drain coolant' }, { k: 'part', text: 'Hose clamp', qty: 2 }, { k: 'part', text: 'Thermostat' }]);
  assert.deepEqual(parseActions('No changes here.').acts, []);
  assert.deepEqual(parseActions('ADD tool: 1/2" torque wrench, 40–210 Nm').acts, [{ k: 'tool', text: '1/2" torque wrench, 40–210 Nm' }]);
});

test('parseActions reads a step\'s figure and SET steps that replace the list', () => {
  const r = parseActions('Do it.\nADD step: Torque caliper bolts | 110 Nm\nSET step: Jack up the car\nSET step: Torque wheel nuts | 88 Nm\nSET note: ignored');
  assert.equal(r.text, 'Do it.');
  assert.deepEqual(r.acts, [{ k: 'step', text: 'Torque caliper bolts', spec: '110 Nm' }, { k: 'set', text: 'Jack up the car' }, { k: 'set', text: 'Torque wheel nuts', spec: '88 Nm' }]);
});

test('the AI is told who it is talking to, by name', () => {
  const last = aiMessages('Task: x', [], 'c', [], { who: 'Trent' }).at(-1)!.content;
  assert.match(last, /You are talking to Trent\. Call them Trent or "you", never "the owner"\./);
  assert.match(last, /Trent approves each/);
  assert.match(aiSummaryPrompt('Rough idle', [{ role: 'user', text: 'Hi' }], 'Trent'), /Trent: Hi/);
});

test('the AI can read the workshop, and a tools question always gets it', () => {
  const g = seed('u1', '2026-11-27'), calc = new Calc(g, '2026-11-27'), w = aiData(calc, 'v1', 'workshop');
  assert.match(w, /^Tools:\n- Impact wrench: Ryobi 18V ONE\+ HP brushless impact wrench \(R18IW7-0\) · Drive 1\/2", Max torque 1,016 Nm, Battery 18V ONE\+ · kept: Shelf above the bench$/m);
  assert.match(w, /lent to Sam/);
  assert.doesNotMatch(w, /Ball joint separator/); // the wishlist isn't owned
  assert.match(w, /^- Brake cleaner: 1 cans \(running low\)$/m);
  assert.match(w, /^Spare parts on the shelf:\n- Oil filter: 2 · fits Mariner \(MX-5\)$/m);
  assert.ok(aiGuess('What parts, consumables and tools will I need for this job?').includes('workshop'));
  assert.ok(!aiGuess('Why does it idle rough?').includes('workshop'));
  assert.deepEqual(parseFetch('FETCH: workshop'), [{ k: 'workshop', q: '' }]);
  const rules = (d: [string, string][]) => aiMessages('Task: Brakes', [], 'q', [], { data: d }).at(-1)!.content;
  assert.match(rules([['workshop', w]]), /8\. WORKSHOP is what the owner already has.*Propose ADD tool only for tools they don't have/);
  assert.doesNotMatch(rules([]), /WORKSHOP is what/);
});

test('parseActions reads SET lines for the task\'s priority, effort and driving limit', () => {
  const r = parseActions('Worse than it looks.\nSET priority: high\n- SET effort: **Medium**\nSET drive: Not road-safe\nSET drive: Around the block\nSET effort: impossible');
  assert.equal(r.text, 'Worse than it looks.');
  assert.deepEqual(r.acts, [{ k: 'field', field: 'priority', text: 'High' }, { k: 'field', field: 'effort', text: 'Medium' }, { k: 'field', field: 'drive', text: 'Moving in garage' }, { k: 'field', field: 'drive', text: 'Around the block' }]);
});

test('asked about the car, the AI can recommend a job, and sees the open ones so it does not repeat them', () => {
  const g = seed('u1', '2026-11-27'), calc = new Calc(g, '2026-11-27'), ctx = aiContext(calc, 'v1');
  assert.ok(ctx.includes(`- ${g.boards.v1.backlog[0].title} (Backlog)`));
  assert.ok(!g.boards.v1.done.some(t => ctx.includes(`- ${t.title} (`)));
  assert.match(aiMessages(ctx, [], 'q').at(-1)!.content, /ADD job: <title/);
  assert.doesNotMatch(aiMessages('Task: x', [], 'q').at(-1)!.content, /ADD job/);

  const r = parseJobs('The rubber is cracked through.\n\n**ADD job:** Replace front control arm bushings | Repairs | High | Cracked in the photo. Check for play, then press in new ones.');
  assert.equal(r.text, 'The rubber is cracked through.');
  assert.deepEqual(r.jobs, [{ title: 'Replace front control arm bushings', lane: 'repairs', priority: 'High', note: 'Cracked in the photo. Check for play, then press in new ones.' }]);
  assert.deepEqual(parseJobs('ADD job: Look underneath').jobs, [{ title: 'Look underneath', lane: 'repairs', priority: 'Medium', note: '' }]);
  assert.deepEqual(parseJobs('It looks fine. No job needed.\nADD job:'), { text: 'It looks fine. No job needed.', jobs: [] });
  assert.match(withJobs([{ role: 'ai', text: 'Worn.', jobs: [{ ...r.jobs[0], id: 't1' }] }])[0].text, /already suggested and created: Replace front control arm bushings/);
});

test('a job created from Ask AI goes to Backlog with its photos and chat, never to a hidden lane', () => {
  const g = seed('u1', '2026-11-27'), chat = [{ role: 'user' as const, text: 'Is this bushing gone?' }, { role: 'ai' as const, text: 'Yes.' }];
  const j = { title: 'Replace front control arm bushings', lane: 'repairs' as const, priority: 'High' as const, note: 'Cracked' }, photos = [{ id: 'p', src: '/api/files/x' }];
  const t = jobFromAi(g, 'v1', 'new1', j, photos, chat, 'u1', '2026-11-27').boards.v1.backlog.find(x => x.id === 'new1')!;
  assert.deepEqual([t.title, t.lane, t.type, t.priority, t.note, t.photos], [j.title, 'repairs', 'Suspension & steering', 'High', 'Cracked', photos]);
  assert.deepEqual(t.activity!.find(a => a.dtype === 'ai')!.chat, chat);
  g.vehicles[0].lanes = { repairs: { hidden: true } };
  assert.equal(jobFromAi(g, 'v1', 'new2', j, [], chat, 'u1', '2026-11-27').boards.v1.backlog.find(x => x.id === 'new2')!.lane, 'maintenance');
});
