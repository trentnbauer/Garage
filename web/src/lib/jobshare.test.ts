import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardForm } from './actions.ts';
import { jobHTML, jobSources, JS0 } from './jobshare.ts';
import { Calc, type Garage, type Task } from './model.ts';
import { seed } from './seed.ts';

const T = '2026-11-27', src = (c: string) => '/api/files/' + c.repeat(24);
const setup = (over: Partial<Task> = {}) => {
  const g0 = seed('u1', T), v = g0.vehicles[0];
  const task = { id: 'job1', num: 47, title: 'Indicators cancel late', type: 'Electrical', priority: 'High', est: 0, labour: 80, note: 'Cam sits at 9 o’clock',
    activity: [
      { id: 'n2', at: '2026-11-20T09:00:00Z', kind: 'note', dtype: 'test', text: 'Checked the stalk', by: 'u1', test: { what: 'Resistance', reading: '4 ohm', spec: '1', verdict: 'high' }, photos: [{ id: 'p1', src: src('a') }, { id: 'p2', src: src('e'), video: true }] },
      { id: 'n1', at: '2026-11-10T09:00:00Z', kind: 'note', text: 'First noticed', by: 'u1' },
      { id: 'e1', at: '2026-11-10T09:00:00Z', kind: 'event', text: 'Moved to Doing', by: 'u1' },
    ],
    photos: [{ id: 'p1', src: src('a') }, { id: 'p3', src: src('b'), phase: 'before' }], files: [{ id: 'f1', name: 'invoice.pdf', type: 'application/pdf', size: 1, src: src('c'), at: T }],
    checklist: [{ id: 'c1', label: 'Pull the wheel', result: 'pass' }, { id: 'c2', label: 'Refit the wheel', spec: '80 Nm', result: null }],
    summary: { cause: 'Wrong shaft', evidence: [{ text: 'Notch at 12' }], ruledOut: [], next: 'Check the box', at: T }, ...over } as Task;
  const g = { ...g0, vehicles: g0.vehicles.map(x => (x.id === v.id ? { ...x, vin: 'WDB123', plate: 'ABC123' } : x)), boards: { ...g0.boards, [v.id]: { ...g0.boards[v.id], progress: [task] } },
    parts: [{ id: 'x1', vid: v.id, cardId: 'job1', name: 'Steering shaft', partNo: 'A123', vendor: 'Merc', qty: 1, cost: 345, status: 'Ordered', url: '' }, { id: 'x2', vid: v.id, cardId: 'job1', name: 'Labour', kind: 'labour', partNo: '', vendor: '', qty: 1, cost: 111, status: 'Needed', url: '' }] } as Garage;
  return { calc: new Calc(g, T), car: g.vehicles[0], f: cardForm(task, 'progress', 0) };
};
const all = Object.fromEntries('abce'.split('').map(c => [src(c), 'data:x/y;base64,' + c.toUpperCase()]));

test('shared job: holds the job, oldest note first, and leaves out the change log', () => {
  const { calc, car, f } = setup(), html = jobHTML(calc, car, f, JS0, { from: 'Trent', note: 'Can you advise?' }, all);
  for (const x of [/#47 Indicators cancel late/, /Message from Trent/, /Can you advise\?/, /Cam sits at 9/, /Wrong shaft/, /Resistance: <b>4 ohm<\/b> \(spec 1\) · High/, /Refit the wheel · 80 Nm/, /Steering shaft/, /A123/, /WDB123/, /ABC123/]) assert.match(html, x);
  assert.ok(html.indexOf('First noticed') < html.indexOf('Checked the stalk'));
  assert.doesNotMatch(html, /Moved to Doing/);
  assert.equal(html.match(/base64,A"/g)?.length, 1, 'a photo on a note isn’t repeated under Photos');
  assert.match(html, /<video controls src="data:/);
  assert.match(html, /download="invoice\.pdf"/);
  assert.doesNotMatch(html, /\/api\/files\//, 'nothing points back into Garage');
  assert.deepEqual(jobSources(f), [src('a'), src('b'), src('c'), src('e')], 'video last, so pictures get the room first');
});

test('shared job: costs, VIN, rego and files follow their switches', () => {
  const { calc, car, f } = setup(), p = { from: '', note: '' };
  assert.doesNotMatch(jobHTML(calc, car, f, JS0, p, all), /345|111|Cost so far/);
  const costs = jobHTML(calc, car, f, { ...JS0, costs: true }, p, all);
  assert.match(costs, /345/); assert.match(costs, /536/); // 345 + 111 + 80 labour
  const bare = jobHTML(calc, car, f, { ids: false, media: false, costs: false }, p, {});
  assert.doesNotMatch(bare, /WDB123|ABC123|invoice\.pdf|<img|<video/);
  assert.match(jobHTML(calc, car, f, JS0, p, {}), /invoice\.pdf: not included/); // a file that couldn't be read is named
});

test('shared job: nothing from the garage can run as script', () => {
  const x = '"><script>alert(1)</script>', { calc, car, f } = setup({ title: x, note: x + ' https://a.b/"onclick="x', files: [{ id: 'f', name: x, type: 'image/png', size: 1, src: src('c'), at: T }], checklist: [{ id: 'c', label: x, result: 'fail', note: x }], fault: { symptoms: x, conditions: [x], since: x } });
  const html = jobHTML(calc, { ...car, vin: x, engine: x }, f, { ...JS0, costs: true }, { from: x, note: x }, { [src('c')]: x });
  assert.doesNotMatch(html, /<script|"onclick=/);
  assert.match(html, /<a href="https:\/\/a\.b\/" target/);
});
