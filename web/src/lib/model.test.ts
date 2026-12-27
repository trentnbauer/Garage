// Checks the logic against the figures shown in the design screenshots (taken on 27 Nov 2026).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { accentTheme, addMonths, Calc, econSeries, fdate, fillCheck, parseTest, fluidRows, nextDue, ownedFor, realDay, sdate, tankSize, type Garage, type Rec, fmtQty, toQty, unitsOn } from './model.ts';
import { locale } from './i18n.ts';
import { seed } from './seed.ts';

const T = '2026-11-27';
const g = seed('u1', T), c = new Calc(g, T), mx5 = g.vehicles[0];

test('garage home totals', () => {
  const open = g.vehicles.reduce((a, v) => a + c.stats(v).open, 0);
  assert.equal(open, 11);
  assert.equal(g.parts.filter(p => p.status === 'Needed').length, 10);
  const over = g.vehicles.flatMap(v => c.activeRems(v)).filter(x => x.i.rank === 0).length;
  assert.equal(over, 1);
});

test('MX-5 overview figures', () => {
  const st = c.stats(mx5);
  assert.equal(st.odo, 128450);
  assert.equal(st.total, 2984.9);
  assert.equal(st.recs.filter(r => r.date.startsWith('2026')).reduce((a, r) => a + +(r.cost || 0), 0), 2912.9);
  const next = c.activeRems(mx5)[0];
  assert.equal(next.r.title, 'Coolant flush');
  assert.equal(next.i.short, '12 days overdue');
  assert.equal(st.doneN, 2);
  assert.equal(st.open + st.doneN, 8);
});

test('rego and insurance reminders follow the car', () => {
  const e30 = c.activeRems(g.vehicles[1])[0];
  assert.equal(e30.r.title, 'Rego renewal');
  assert.equal(e30.i.rank, 1);
  assert.equal(c.activeRems(mx5).find(x => x.r.auto === 'ins')!.i.short, 'in 108 days');
});

test('economy skips partial fills and rolls them into the next full tank', () => {
  const r = (odo: number, gallons: number, partial = false) => ({ id: String(odo), vid: 'v', type: 'Fuel' as const, date: '', odo, title: '', cost: 0, notes: '', gallons, partial });
  const es = econSeries([r(0, 40), r(200, 10, true), r(500, 30)]);
  assert.equal(es.rows[1].e, null);
  assert.equal(es.avg, 500 / 40);
});

test('town and highway economy count only stretches driven one way', () => {
  const r = (odo: number, gallons: number, driving?: Rec['driving'], extra: Partial<Rec> = {}): Rec => ({ id: String(odo), vid: 'v', type: 'Fuel', date: '', odo, title: '', cost: 0, notes: '', gallons, driving, ...extra });
  const es = econSeries([r(0, 40, 'highway'), r(400, 40, 'town'), r(600, 10, 'highway', { partial: true }), r(1000, 30, 'highway'), // the first fill only sets the baseline
    r(1200, 10, 'town', { partial: true }), r(1500, 40, 'highway'), // mixed: combined
    r(1600, 50), r(1700, 5, 'town', { missed: true }), r(2300, 60, 'town')]); // unset and missed: not counted
  assert.deepEqual(es.by, { town: 1000 / 100, highway: 600 / 40, combined: 500 / 50 });
  assert.equal(econSeries([r(0, 40), r(500, 40)]).by.combined, null);
});

test('yearly repeats use calendar years', () => {
  assert.equal(nextDue('2024-02-29', 365), '2025-02-28');
  assert.equal(nextDue('2026-06-01', 730), '2028-06-01');
});

test('months on from a month’s last day stay in the month they land in', () => {
  assert.equal(addMonths('2026-08-31', 6), '2027-02-28');
  assert.equal(addMonths('2026-12-31', 12), '2027-12-31');
  assert.equal(addMonths('2026-11-15', 3), '2027-02-15');
  assert.deepEqual(['2026-02-28', '2026-02-31', '2025-13-45', '2026-2-3', null].map(realDay), [true, false, false, false, false]);
});

test('moving a task to Done logs it and installs its parts; moving it back undoes the entry', async () => {
  const { moveCard } = await import('./model.ts');
  const g0 = seed('u1', T), coolant = g0.boards.v1.progress.find(c => c.title === 'Coolant flush')!;
  const g1 = moveCard(g0, 'v1', coolant.id, 'done', 0, 'u1', T);
  const card = g1.boards.v1.done[0];
  assert.equal(card.id, coolant.id);
  const rec = g1.records.find(r => r.id === card.autoRec)!;
  assert.deepEqual([rec.type, rec.date, rec.odo, rec.cost], ['Service', T, 128450, 36]);
  assert.ok(g1.parts.filter(p => p.cardId === coolant.id).every(p => p.status === 'Installed'));
  const g2 = moveCard(g1, 'v1', coolant.id, 'backlog', 0, 'u1', T);
  assert.equal(g2.records.length, g0.records.length);
  assert.equal(g2.boards.v1.backlog[0].logged, false);
  // Reordering inside a column keeps the count and lands where asked.
  const first = g0.boards.v1.backlog[0];
  const g3 = moveCard(g0, 'v1', first.id, 'backlog', 3, 'u1', T);
  assert.equal(g3.boards.v1.backlog[2].id, first.id);
});

test('templates follow the fuel system and the last matching entry', async () => {
  const { TEMPLATES, tplApplies, templateRem } = await import('./model.ts');
  const tp = (n: string) => TEMPLATES.find(t => t[0] === n)!;
  assert.equal(tplApplies(tp('Carburettor tune'), mx5), false);
  assert.equal(tplApplies(tp('Carburettor tune'), g.vehicles[2]), true); // 1972 240Z
  const oil = templateRem(tp('Oil change'), 'v1', 128450, 'km', g.records, T);
  assert.deepEqual([oil.lastDone, oil.dueDate, oil.dueOdo], ['2026-10-18', '2027-10-18', 138210]);
  // Wheel alignment: every 10,000 km or a year, on any car.
  assert.deepEqual(tp('Wheel alignment').slice(2, 4), [365, { km: 10000, mi: 6000 }]);
  assert.equal(templateRem(tp('Wheel alignment'), 'v1', 1000, 'mi', [], T).repeatDist, 6000); // a mile figure of its own, not 10,000 km converted
  assert.equal(tplApplies(tp('Wheel alignment'), { fuelSystem: 'Electric' }), true);
});

test('CSV quotes commas, quotes and newlines', async () => {
  const { csv } = await import('./model.ts');
  assert.equal(csv([['a', 'b,c', 'say "hi"', 'x\ny', null]]), 'a,"b,c","say ""hi""","x\ny",');
});

test('calendar feed has dated and estimated reminders, escaped', async () => {
  const { buildIcs } = await import('./model.ts');
  const ics = buildIcs(c);
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /SUMMARY:Coolant flush · Mariner\r\nDESCRIPTION:Garage reminder/);
  assert.match(ics, /DTSTART;VALUE=DATE:20261115/);
  assert.match(ics, /SUMMARY:Oil change · E30\r\nDESCRIPTION:Estimated from average distance\. Due at 189\\,000 km\. Garage reminder/);
});

test('fill-up check: normal, partial and missed', () => {
  const fuel = (odo: number, gallons: number, partial = false): Rec => ({ id: 'f' + odo, vid: 'x', type: 'Fuel', date: T, odo, title: 'Diesel', cost: 1, notes: '', gallons, partial });
  const v = { id: 'x', year: 2000, make: 'T', model: 'L', odometer: 2000, specs: { fluids: [{ system: 'Oil' }, { system: 'Fuel tank', capacity: '40 L + 10 L' }] } };
  const gg = { ...g, vehicles: [v], records: [fuel(0 + 1, 40), fuel(501, 40), fuel(1001, 40), fuel(1501, 40), fuel(1901, 10, true)] } as unknown as Garage;
  assert.deepEqual(fluidRows(v.specs).map(r => r.system), ['Fuel tank', 'Oil']);
  assert.equal(tankSize(v as never, 'km'), 50);
  assert.equal(fluidRows({}).length, 1); // a blank tank row is always first
  assert.equal(fillCheck(gg, 'x', 2001, 40, 'km').verdict, 'normal'); // 500 km on 10 + 40 L after a partial fill
  assert.equal(fillCheck(gg, 'x', 2001, 10, 'km').verdict, 'partial'); // 20 L for 500 km is 50% of the usual 40 L
  assert.equal(fillCheck(gg, 'x', 2700, 40, 'km').verdict, 'missed'); // 799 km since the last fill > 50 L × 12.5 km/L
});

test('diagnosis test lines: reading, spec and verdict', () => {
  assert.deepEqual(parseTest('Rail pressure, warm idle = 34 psi (38–44)'), { what: 'Rail pressure, warm idle', reading: '34 psi', spec: '38–44', verdict: 'low' });
  assert.equal(parseTest('IACV coil resistance: 21.4 Ω (19-22)').verdict, 'ok');
  assert.equal(parseTest('Vacuum = 25 inHg (17–21)').verdict, 'high');
  assert.deepEqual(parseTest('Stored codes = None'), { what: 'Stored codes', reading: 'None', verdict: 'ok' });
  assert.deepEqual(parseTest('Checked the plugs'), { what: 'Checked the plugs', reading: '' });
});

test('Due: overdue jobs before driving blockers, most frequent first', () => {
  const g2 = structuredClone(g), v = g2.vehicles[0];
  const rem = (id: string, title: string, repeatDays: number) => ({ id, vid: v.id, title, dueDate: '2026-10-01', dueOdo: '' as const, repeatDays, lastDone: '' });
  g2.reminders = [rem('a', 'Rego', 365), rem('b', 'Oil', 90), rem('c', 'Coolant', 730)] as never;
  const b = g2.boards[v.id]; b.backlog = [{ ...b.backlog[0], id: 'blk', drive: 'Around the block', due: '' }];
  const due = new Calc(g2, T).dueFor([v], true).map(x => (x.kind === 'rem' ? x.r.title : 'task'));
  assert.deepEqual(due.slice(0, 4), ['Oil', 'Rego', 'Coolant', 'task']);
});

test('time owned in years and months', () => {
  assert.equal(ownedFor('2023-03-12', '2026-11-30'), '3 years, 8 months');
  assert.equal(ownedFor('2026-11-01', '2026-11-30'), '0 months');
  assert.equal(ownedFor('2024-12-01', '2026-11-30'), '1 year, 11 months');
  assert.equal(ownedFor('2025-11-30', '2026-11-30'), '1 year');
  assert.equal(ownedFor('2027-01-01', '2026-11-30'), '');
});

test('part quantities: units, decimals and the default unit set', () => {
  assert.equal(fmtQty({ qty: 4.5, unit: 'L' }), '4.5 L');
  assert.equal(fmtQty({ qty: 2 }), '×2');
  assert.equal(fmtQty({ qty: 1 }), '');
  assert.equal(fmtQty({ qty: 1, unit: 'set' }), '1 set');
  assert.deepEqual([toQty('4.5'), toQty(''), toQty(-2), toQty('0.3333')], [4.5, 1, 1, 0.333]);
  assert.ok(unitsOn(undefined, 'km').includes('L') && !unitsOn(undefined, 'km').includes('qt'));
  assert.ok(unitsOn(undefined, 'mi').includes('qt') && !unitsOn(undefined, 'mi').includes('L'));
  assert.deepEqual(unitsOn({ partUnits: ['gal'] }, 'km'), ['gal']);
});

test('fuel price in dollars or cents', () => {
  const c = (fuelCents: boolean) => new Calc({ settings: { currency: '$', fuelCents } } as unknown as Garage);
  assert.equal(c(false).ppu(1.899), '$1.899');
  assert.equal(c(true).ppu(1.899), '189.9¢');
});

test('A newer Garage release notifies admins only, and opens the update notice', async () => {
  const { notifications, NROWS } = await import('./notify.ts');
  const { seed } = await import('./seed.ts');
  const g = { ...seed('u1', '2026-12-07'), update: { name: 'v2.0.0', date: '2026-12-05', url: 'https://x', items: ['Faster AI'] } };
  g.users = [...g.users, { id: 'u2', name: 'Sam', color: '#3fcf8e', role: 'member' }];
  const n = notifications(g, 'u1', '2026-12-07').find(x => x.key === 'update')!;
  assert.deepEqual([n.title.map(x => x[0]).join(''), n.excerpt, n.open, n.at], ['Garage v2.0.0 is available', 'Faster AI', { kind: 'update' }, '2026-12-05T00:00:00']);
  assert.equal(notifications(g, 'u2', '2026-12-07').some(x => x.key === 'update'), false);
  assert.equal(notifications({ ...g, update: undefined }, 'u1', '2026-12-07').some(x => x.key === 'update'), false);
  assert.ok(NROWS.some(r => r[0] === 'update'));
});

test('a distance repeat with no due reading counts from the entry it was last done in, or says it is untracked', () => {
  const g = seed('u1', '2026-12-07');
  const v = g.vehicles[0];
  g.records = [{ id: 'x', vid: v.id, type: 'Service', date: '2026-06-01', odo: 100000, title: 'Gearbox oil', cost: 0, notes: '' }];
  const rem = { id: 'r', vid: v.id, title: 'Gearbox oil', dueDate: '', dueOdo: '' as const, repeatDist: 50000, lastDone: '2026-06-01', done: false };
  const c = new Calc(g, '2026-12-07');
  assert.equal(c.odoFromHistory(rem), 150000);
  assert.equal(c.remInfo(rem, 150001).status, 'Overdue');
  const unknown = { ...rem, lastDone: '2020-01-01' };
  assert.equal(c.odoFromHistory(unknown), '');
  assert.match(c.remInfo(unknown, 150001).due, /No date or distance set · distance not tracked/);
});

test('a reminder just done shows 0% of its interval used, and small percentages are not rounded up', () => {
  const T = '2026-12-26', c = new Calc(seed('u1', T), T);
  const rem = { id: 'r', vid: 'v1', title: 'Engine Oil Change', dueDate: '2027-12-26', dueOdo: 107500, repeatDays: 365, repeatDist: 7500, lastDone: T, done: false };
  assert.equal(c.remInfo(rem, 100000).pct, '0%');
  assert.equal(c.remInfo(rem, 100150).pct, '2%');
});

test('history search finds an entry by the parts used on it, its own or its task’s', async () => {
  const { recMatch } = await import('./model.ts');
  const r = { id: 'r1', vid: 'v', type: 'Repair', date: '2025-12-31', odo: 0, title: 'Running on 1 cylinder', cost: 155.97, notes: '', cardId: 't1', files: [{ name: 'oil.pdf' }], checks: [{ text: 'Check rotor', done: true }] };
  const g = {
    boards: { v: { done: [{ id: 't1', title: 'Running on 1 cylinder' }] } },
    parts: [
      { id: 'p1', vid: 'v', cardId: 't1', name: 'Bosch HT Ignition Lead Kit - B333', partNo: 'B333 - Ignition Leads', vendor: 'Autobarn' },
      { id: 'p2', vid: 'v', cardId: null, recId: 'r1', name: 'Spark Plugs', partNo: 'NGK BP6EFS', vendor: '' },
      { id: 'p3', vid: 'v', cardId: 'other', name: 'Lead weights', partNo: '', vendor: '' },
    ],
  } as unknown as Parameters<typeof recMatch>[0];
  const ids = (q: string) => recMatch(g, r as never, q)?.map(p => p.id) ?? null;
  assert.deepEqual(ids('leads'), ['p1']); // from the task's parts, not another task's
  assert.deepEqual(ids('ngk'), ['p2']); // the entry's own part, by part number
  assert.deepEqual(ids('ignition b333'), ['p1']); // every word, anywhere
  assert.deepEqual(ids('cylinder'), []); // a title match lists no parts
  assert.deepEqual(ids('oil.pdf'), []); // attachment names
  assert.deepEqual(ids('rotor'), []); // checklist
  assert.equal(ids('ignition coil'), null);
  assert.deepEqual(ids(''), []);
});

test('accentTheme keeps a custom accent dark enough to read on the light theme', () => {
  const lum = (hex: string) => { const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255); return 0.2126 * c[0] ** 2.2 + 0.7152 * c[1] ** 2.2 + 0.0722 * c[2] ** 2.2; };
  const pale = accentTheme('#ffe08a', true), dark = accentTheme('#ffe08a');
  assert.ok(lum(pale.acc) < lum(dark.acc));
  assert.ok((1.05 / (lum(pale.acc) + 0.05)) >= 4.5, 'accent reads as text on a white card');
  assert.equal(accentTheme(undefined, true).acc, '#1b1b1b');
});

test('a sold part adds its loss to the car costs, or takes the sale off when its cost is already in history', () => {
  const base = { vid: mx5.id, cardId: null, name: 'Seats', partNo: '', vendor: '', url: '', status: 'Sold' as const };
  const g2: Garage = { ...g, parts: [...g.parts,
    { ...base, id: 's1', qty: 2, cost: 150, sold: { price: 200, date: '2026-11-01' } }, // never logged: 100 loss
    { ...base, id: 's2', qty: 1, cost: 50, recId: 'r1', sold: { price: 80, date: '2026-11-02' } }, // logged: sale comes off
    { ...base, id: 's3', qty: 1, cost: 10 }] }; // no price: ignored
  const st = new Calc(g2, T).stats(mx5);
  assert.deepEqual(st.sold.map(x => [x.p.id, x.paid, x.got, x.net, x.spend]), [['s1', 300, 200, -100, 100], ['s2', 50, 80, 30, -80]]);
  assert.equal(st.total, Math.round((2984.9 + 100 - 80) * 100) / 100);
});

test('dates read as the calendar day in any time zone, and a bad one does not throw', () => {
  const tz = process.env.TZ;
  try {
    for (const z of ['Pacific/Kiritimati', 'Pacific/Pago_Pago', 'Australia/Sydney']) {
      process.env.TZ = z;
      const x = new Date('2026-10-04T00:00');
      assert.equal(fdate('2026-10-04'), x.toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' }));
      assert.equal(sdate('2026-10-04'), x.toLocaleDateString(locale(), { day: 'numeric', month: 'short' }));
    }
  } finally { if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz; }
  assert.equal(fdate(''), '—');
  assert.equal(fdate('nope'), 'Invalid Date');
});
