import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bestPages, refsLine } from './manual.ts';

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
  assert.deepEqual(r.specs.torque, [{ item: 'Wheel nuts', value: '88-118 Nm', _ai: 'value' }, { item: 'Sump plug', value: '30 Nm (mine)' }, { item: 'Head bolts', value: '76-81 Nm', _ai: 'item value' }]); // _ai marks what AI filled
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
  const out = JSON.parse(await askSpecs(car, ai, books, true));
  assert.deepEqual(Object.keys(out), ['torque']);
  assert.ok(asks.length > 1 && asks.every(a => a.json && a.temperature === 0));
  assert.ok(asks.every(a => (a.prompt.match(/^ {0}"\w+": \[/gm) || []).length === 1)); // one group per request
});
