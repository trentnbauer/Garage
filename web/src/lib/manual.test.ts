import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bestPages, buildToc, manualRefs, queryTerms, refsLine, searchBooks } from './manual.ts';

test('manual search: pages ranked by matching terms, common words ignored, citations grouped', () => {
  const pages = ['Introduction and safety. Read this first.', 'Cylinder head bolt torque: 76-81 Nm in sequence. Head gasket.', 'Wheel nut torque 88-118 Nm. Tyre pressure 180 kPa.', 'Wiring diagram for the headlights.'];
  const ex = bestPages([{ name: 'Haynes MX-5.pdf', pages }], 'What is the wheel nut torque for this car?');
  assert.deepEqual(ex.map(x => x.page), [3]); // page 2 matches one word only, below the bar
  assert.equal(ex[0].name, 'Haynes MX-5');
  assert.deepEqual(bestPages([{ name: 'x', pages }], 'the and with'), []);
  assert.equal(refsLine([...ex, { ...ex[0], page: 1 }]), 'From the manual: Haynes MX-5 p.1, 3');
});

test('Fill with AI: adds new rows, fills blanks only, keeps what was typed, and lists pages', async () => {
  const { mergeSpecs } = await import('./manual.ts');
  const { SPEC_DEF } = await import('./model.ts');
  const before = { torque: [{ item: 'Wheel nuts', value: '' }, { item: 'Sump plug', value: '30 Nm (mine)' }] };
  const reply = 'Here you go:\n{"torque":[{"item":"wheel nuts","value":"88-118 Nm","page":"12"},{"item":"Sump plug","value":"29-41 Nm","page":"40"},{"item":"Head bolts","value":"76-81 Nm","page":"p.55"}],"tune":[{"item":"Spark plug gap","value":"1.0-1.1 mm","page":"60"}]}';
  const r = mergeSpecs(before, reply, SPEC_DEF);
  assert.deepEqual(r.specs.torque, [{ item: 'Wheel nuts', value: '88-118 Nm', _ai: 'value', _src: 'p.12' }, { item: 'Sump plug', value: '30 Nm (mine)' }, { item: 'Head bolts', value: '76-81 Nm', _ai: 'item value', _src: 'p.55' }]); // _ai marks what AI filled, _src where from
  assert.deepEqual([r.added, r.filled, r.pages], [2, 1, [12, 40, 55, 60]]);
  assert.ok(r.specs._shown.includes('tune')); // optional groups appear once filled
  assert.deepEqual(before.torque[0].value, ''); // the original isn't changed
  assert.throws(() => mergeSpecs({}, 'no json here', SPEC_DEF), /format Garage could read/);
});

test("spec templates: Belts and extended Dimensions starter rows exist", async () => {
  const { SPEC_DEF } = await import("./model.ts");
  assert.deepEqual(SPEC_DEF.belts[5], ["Fan & alternator", "Power steering", "Air conditioning", "Timing"]);
  assert.ok(SPEC_DEF.dims[5]?.includes("Trailer (braked)") && SPEC_DEF.brakes[5]?.includes("Rear rotors"));
});

test('Manual pages can be cut shorter, around the first match, for small models', () => {
  const page = 'x'.repeat(5000) + ' alternator belt tension 8 mm ' + 'y'.repeat(5000);
  const [ex] = bestPages([{ name: 'm', pages: [page + ' alternator belt'] }], 'alternator belt tension', 1200);
  assert.ok(ex.text.length <= 1202 && ex.text.includes('alternator belt tension 8 mm'));
});

test('Small models read specs one group at a time, as JSON, cold; a garbled group is skipped', async () => {
  const { askSpecs } = await import('./manual.ts');
  const car = { year: 1991, make: 'Mazda', model: 'MX-5', engine: 'B6' } as never, asks: { prompt: string; json?: boolean; temperature?: number }[] = [];
  const books = [{ name: 'Haynes', pages: ['Wheel nut torque 88-118 Nm. Fastener tightening torque.', 'Tyre size 185/60R14, tyre pressure 180 kPa front.'] }];
  const ai = async (r: { prompt: string; json?: boolean; temperature?: number }) => { asks.push(r); return { text: r.prompt.includes('"torque"') ? '{"torque":[{"item":"Wheel nuts","value":"88-118 Nm","page":"1"}]}' : 'not json' }; };
  const { reply, source } = await askSpecs(car, ai, books, true), out = JSON.parse(reply);
  assert.ok(source.includes('88-118 Nm')); // what the values are checked against
  assert.deepEqual(Object.keys(out), ['torque']);
  assert.ok(asks.length > 1 && asks.every(a => a.json && a.temperature === 0));
  assert.ok(asks.every(a => (a.prompt.match(/^ {0}"\w+": \[/gm) || []).length === 1)); // one group per request
});

test('Fill with AI: the prompt shows each column\'s example and the names already recorded; values remember their page', async () => {
  const { specPrompt, mergeSpecs, srcLink } = await import('./manual.ts');
  const { SPEC_DEF } = await import('./model.ts');
  const p = specPrompt('1990 Mercedes 190E', { fluids: SPEC_DEF.fluids }, [{ name: 'm102 engine manual', page: 43, score: 9, text: 'Engine oil 5.0' }], { fluids: [{ system: 'Engine Oil (0c to 30c+)', type: '20W40', capacity: '4.5L' }] });
  assert.match(p, /"type": "Type \(e\.g\. 5W-30\)", "capacity": "Capacity \(e\.g\. 3\.8 L\)", "src": "the excerpt header it came from, e\.g\. m102 engine manual p\.43"/);
  assert.match(p, /use exactly this name:\nFluids & capacities: Engine Oil \(0c to 30c\+\)/);
  const r = mergeSpecs({}, '{"fluids":[{"system":"Coolant","type":"G05","capacity":"8.5 L","src":"m102 engine manual p.43"}]}', SPEC_DEF);
  assert.equal(r.specs.fluids[0]._src, 'm102 engine manual p.43');
  const ms = [{ id: 'a', name: 'm102 engine manual.pdf', pages: 900, size: 1, at: '', src: '/api/files/a', text: '' }, { id: 'b', name: 'notes.txt', pages: 3, size: 1, at: '', src: '/api/files/b', text: '' }];
  assert.equal(srcLink('m102 engine manual p.43', ms), '/api/files/a#page=43');
  assert.equal(srcLink('notes p.2', ms), ''); // not a PDF
  assert.equal(srcLink('p.12', [ms[0]]), '/api/files/a#page=12'); // the one manual
  assert.equal(srcLink(undefined, ms), '');
});

test('Fill with AI: junk is skipped — placeholders, bare numbers, fluid kinds as types, numbers not in the manual', async () => {
  const { mergeSpecs, junk } = await import('./manual.ts');
  const { SPEC_DEF } = await import('./model.ts');
  const source = 'Engine oil 20W-40, 4,5 litres with filter. Coolant 8.5 litres. Wheel nuts 110 Nm.';
  const have = { fluids: [{ system: 'Engine Oil (-15c to 30c+)', type: '15W50', capacity: '' }] };
  const reply = JSON.stringify({
    fluids: [
      { system: 'Engine', type: 'Oil', capacity: '5.0' }, // the screenshot: kind as type, no unit, a number the manual doesn't give
      { system: 'engine oil', type: '20W-40', capacity: '4.5 L' }, // the user's row, by its plain name: fills the blank capacity only
      { system: 'Coolant', type: 'Unknown', capacity: '8.5 L' },
      { system: 'Brake fluid', type: 'N/A', capacity: 'not specified' }, // nothing left: not added
    ],
    torque: [{ item: 'Wheel nuts', value: '120 Nm' }], // not what the manual says
  });
  const r = mergeSpecs(have, reply, SPEC_DEF, source);
  assert.deepEqual(r.specs.fluids.map((x: Record<string, string>) => [x.system, x.type, x.capacity]), [['Engine Oil (-15c to 30c+)', '15W50', '4.5 L'], ['Coolant', '', '8.5 L']]);
  assert.ok(!r.specs.torque?.length && !r.specs._shown?.includes('torque')); // an optional group with nothing kept stays hidden
  assert.deepEqual([r.added, r.filled, r.skipped], [1, 1, 3]); // Oil, 5.0 and 120 Nm; placeholders are just blanks
  const cap = SPEC_DEF.fluids[2][2];
  assert.equal(junk('-1.0', SPEC_DEF.alignment[2][1]), 'no unit');
  assert.equal(junk('4.5L', cap), '');
  assert.equal(junk('Wix 51358', SPEC_DEF.parts[2][1]), ''); // not an amount
  assert.equal(junk('x'.repeat(61), cap), 'too long');
});

test('Schedule from the manual: intervals as written, checked against the pages, converted to days and km', async () => {
  const { parseSchedule } = await import('./manual.ts');
  const source = 'Engine oil and filter: every 10,000 km or 12 months. Brake fluid: every 2 years. Timing belt: 60,000 miles. Spark plugs 30 000 km.';
  const reply = JSON.stringify({ jobs: [
    { job: 'engine oil and filter change', time: '12 months', distance: '10,000 km', src: 'm102 p.7' },
    { job: 'Brake fluid', time: '2 years', distance: '' },
    { job: 'Timing belt', distance: '60,000 miles' },
    { job: 'Coolant', time: '3 years' }, // not in the pages
    { job: 'Engine oil and filter change', time: '6 months' }, // a repeat
    { job: 'Unknown', time: '12 months' },
    { job: 'Wipers' }, // no interval
  ] });
  const r = parseSchedule(reply, source);
  assert.deepEqual(r.jobs.map(j => [j.title, j.days, j.dist, j.src]), [['Engine oil and filter change', 365, 10000, 'm102 p.7'], ['Brake fluid', 730, 0, '']]);
  assert.equal(r.skipped, 3); // Timing belt (miles only, in a km garage: never converted), Coolant, Wipers
  // In a miles garage the miles figure is taken as written, and a km-only one is left out
  const mi = parseSchedule(reply, source, 'mi');
  assert.deepEqual(mi.jobs.map(j => [j.title, j.dist]), [['Engine oil and filter change', 0], ['Brake fluid', 0], ['Timing belt', 60000]]);
  const both = parseSchedule(JSON.stringify({ jobs: [{ job: 'Oil', distance: '10,000 km / 6,000 miles' }] }), '10,000 km / 6,000 miles', 'mi');
  assert.equal(both.jobs[0].dist, 6000);
  assert.throws(() => parseSchedule('nope', source), /format Garage could read/);
});

test('Suggest parts: part numbers only when they are in the manual or specs; junk and repeats dropped', async () => {
  const { parseParts } = await import('./manual.ts');
  const out = parseParts({ parts: [
    { name: 'Oil filter', partNo: 'Wix 51358', qty: 1, unit: '', src: 'p.4' },
    { name: 'Sump plug washer', partNo: 'MB-12345', qty: 1 }, // number not in what was sent
    { name: 'Engine oil', partNo: '', qty: 4.5, unit: 'L' },
    { name: 'oil filter', partNo: '' },
    { name: 'N/A' },
    { name: 'Gasket', qty: -2, unit: 'boxes' },
  ] }, 'Filters & bulbs · Oil filter, Part number WIX-51358');
  assert.deepEqual(out.map(p => [p.name, p.partNo, p.qty, p.unit, p.src]), [['Oil filter', 'Wix 51358', 1, '', 'p.4'], ['Sump plug washer', '', 1, '', ''], ['Engine oil', '', 4.5, 'L', ''], ['Gasket', '', 1, '', '']]);
});

test('Fill with AI: a value marked wrong on a row is not put back', async () => {
  const { mergeSpecs } = await import('./manual.ts');
  const { SPEC_DEF } = await import('./model.ts');
  const have = { fluids: [{ system: 'Engine oil', type: '', capacity: '', _no: 'capacity=5.0 L' }] };
  const r = mergeSpecs(have, '{"fluids":[{"system":"Engine oil","type":"15W-40","capacity":"5.0 L"}]}', SPEC_DEF, '15W-40 5.0 L');
  assert.deepEqual([r.specs.fluids[0].type, r.specs.fluids[0].capacity, r.filled, r.skipped], ['15W-40', '', 1, 1]);
});

test('manual references in notes: named, bare with one manual, page in range, PDFs link to the page', async () => {
  const { manualRefs } = await import('./manual.ts');
  const haynes = { id: 'm1', name: 'haynes.pdf', title: 'Haynes MX-5', pages: 300, size: 1, at: '', src: '/files/h.pdf', text: '' };
  const fsm = { id: 'm2', name: 'fsm.txt', pages: 50, size: 1, at: '', src: '/files/f.txt', text: '' };
  const one = manualRefs('Torque on p.142, see page 12. Not step.3 or p.999 or cap.12', [haynes]);
  assert.deepEqual(one.map(r => [r.label, r.page, r.href]), [['p.142', 142, '/files/h.pdf#page=142'], ['page 12', 12, '/files/h.pdf#page=12']]);
  const two = manualRefs('haynes mx-5 p.40 and fsm page 7, but p.9 is ambiguous', [haynes, fsm]);
  assert.deepEqual(two.map(r => [r.label, r.manual.id, r.href]), [['haynes mx-5 p.40', 'm1', '/files/h.pdf#page=40'], ['fsm page 7', 'm2', '']]);
  assert.deepEqual(manualRefs('p.4', []), []);
});

test('finding a page to refer to: all words must be on the page, most hits first; a number is that page', async () => {
  const { findPages } = await import('./manual.ts');
  const m = { id: 'm1', name: 'h.pdf', title: 'Haynes', pages: 3, size: 1, at: '', src: '', text: '' };
  const books = [{ m, pages: ['Thermostat removal.', 'Thermostat housing bolts 10 Nm. Thermostat gasket.', 'Water pump bolts.'] }];
  assert.deepEqual(findPages(books, 'thermostat').map(r => r.page), [2, 1]);
  assert.deepEqual(findPages(books, 'housing bolts').map(r => r.page), [2]);
  assert.deepEqual(findPages(books, 'p.3').map(r => [r.page, r.snip]), [[3, 'Water pump bolts.']]);
  assert.deepEqual(findPages(books, '9'), []);
  assert.deepEqual(findPages(books, ''), []);
});

test('suggested schedule without a manual: the AI reply is parsed as-is, with no manual source', async () => {
  const { askTypicalSchedule } = await import('./manual.ts');
  let prompt = '';
  const ai = async (req: { prompt: string }) => { prompt = req.prompt; return { text: '{"jobs":[{"job":"Engine oil and filter change","time":"12 months","distance":"15,000 km","src":"memory"},{"job":"Spark plugs","distance":"60,000 miles"},{"job":"unknown","time":"1 year"},{"job":"Wiper check"}]}' }; };
  const r = await askTypicalSchedule({ id: 'v', year: 1991, make: 'Mazda', model: 'MX-5', engine: '1.6 B6' } as never, ai);
  assert.match(prompt, /1991 Mazda MX-5 1\.6 B6/);
  assert.deepEqual(r.jobs, [{ title: 'Engine oil and filter change', days: 365, dist: 15000, src: '' }]);
  assert.match(prompt, /distances in kilometres/);
  assert.equal(r.skipped, 2); // the spark plugs gave miles in a km garage (never converted), and the wiper check has no interval
  await assert.rejects(askTypicalSchedule({ id: 'v' } as never, async () => ({ error: 'No AI key.' })), /No AI key/);
});

test('an AI reminder note naming the manual and page becomes a page link', () => {
  const man = { id: 'm1', name: 'm102 engine manual.pdf', type: 'application/pdf', size: 1, src: '/files/m1', at: '2026-01-01T00:00:00Z' } as never;
  const note = 'Interval from m102 engine manual p.875';
  const [r] = manualRefs(note, [man]);
  assert.equal(r.label, 'm102 engine manual p.875'); assert.equal(r.href, '/files/m1#page=875');
  assert.equal(manualRefs(note, [man, { ...(man as object), id: 'm2', name: 'other.pdf', src: '/files/m2' } as never]).length, 1); // the name picks the manual
});

test('search: quoted phrases stay whole, and every manual and bookmark is searched', () => {
  assert.deepEqual(queryTerms('"Brake  pad" torque "x" a "unclosed'), ['brake pad', 'torque', 'unclosed']);
  const books = [
    { id: 'a', pages: ['Fit the brake\n pad and torque the caliper bolts.', 'pad brake wear'], marks: [] },
    { id: 'b', pages: ['Wiring diagram', 'Torque table'], marks: [{ page: 1, label: 'Brake pad wiring' }] },
  ];
  const hits = searchBooks(books, queryTerms('"brake pad"'));
  assert.deepEqual(hits.map(h => [h.mid, h.page]), [['b', 1], ['a', 1]]); // page 2 of a has both words, not the phrase; the bookmark ranks first
  assert.equal(hits[0].mark, 'Brake pad wiring');
  assert.deepEqual(searchBooks(books, queryTerms('torque')).map(h => h.mid + h.page), ['a1', 'b2']);
  assert.deepEqual(searchBooks(books, []), []);
  // Relevance: the page where the term heads the page and comes up most ranks first, whatever its page number.
  const ranked = [{ id: 'm', pages: ['Index. See also clutch.', 'Wiring '.repeat(60) + 'clutch', 'Clutch removal. Clutch plate, clutch cover, clutch fork.'], marks: [] }];
  assert.deepEqual(searchBooks(ranked, ['clutch']).map(h => h.page), [3, 1, 2]);
});

test('contents: from the printed contents page, placed by printed page numbers or titles', () => {
  const body = (h: string) => `${h}\nSome text about the job.\nMore text.`;
  // A cover, the contents (printed pages start two PDF pages later), then chapters.
  const pages = ['Workshop manual', 'Contents\nIntroduction ...... 1\nEngine 3\n2 Cooling system ..... 5\nBraking system 9•1', body('Introduction'), body('more intro'), body('Engine'), body('engine cont'), body('Cooling system'), body('Braking system')];
  assert.deepEqual(buildToc(pages), [
    { title: 'Introduction', page: 3, depth: 0 }, { title: 'Engine', page: 5, depth: 0 },
    { title: 'Cooling system', page: 7, depth: 0 }, { title: 'Braking system', page: 8, depth: 0 }, // by its title: 9•1 is chapter-page
  ]);
  assert.deepEqual(buildToc(['Contents\nEngine 3', 'x']), []); // fewer than three entries
});

test('contents: else from headings larger than the text, leaving out running headers', () => {
  const pages = ['a', 'b', 'c', 'd', 'e'];
  const lines = [1, 2, 3, 4, 5].flatMap(p => [
    { page: p, text: 'BMW E30 Workshop Manual', size: 14 }, // on every page
    { page: p, text: 'Remove the four bolts holding the caliper bracket to the hub carrier.', size: 10 }, { page: p, text: 'Fit new pads and torque the bolts to the figure in the specifications.', size: 10 }, { page: p, text: '12', size: 16 },
  ]).concat([{ page: 2, text: 'Front suspension', size: 16 }, { page: 4, text: 'Rear axle', size: 16 }, { page: 5, text: 'Wiring diagrams', size: 18 }]);
  assert.deepEqual(buildToc(pages, lines).map(t => [t.title, t.page]), [['Front suspension', 2], ['Rear axle', 4], ['Wiring diagrams', 5]]);
  assert.deepEqual(buildToc(pages, []), []);
});
