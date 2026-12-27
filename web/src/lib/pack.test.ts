import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Calc } from './model.ts';
import { PW0, packHTML, packSources } from './pack.ts';
import { seed } from './seed.ts';

const T = '2026-11-27';
test('paperwork pack: sections follow the switches, private details stay out, files are inlined', () => {
  const g0 = seed('u1', T), v = g0.vehicles[0];
  const rec = g0.records.find(r => r.vid === v.id && r.type === 'Service')!;
  const file = '/api/files/' + 'a'.repeat(24), photo = '/api/files/' + 'b'.repeat(24);
  const g = { ...g0, vehicles: g0.vehicles.map(x => (x.id === v.id ? { ...x, insurer: 'Shannons', purchasePrice: 9000, photo } : x)), records: g0.records.map(r => (r.id === rec.id ? { ...r, title: 'Oil <b>change</b>', files: [{ id: 'f1', name: 'invoice.pdf', type: 'application/pdf', size: 2048, src: file, at: T }] } : r)) };
  const calc = new Calc(g, T), car = g.vehicles[0];
  const html = packHTML(calc, car, PW0, { seller: 'Sam', note: 'Look after it' }, { [file]: 'data:application/pdf;base64,QQ==' });
  assert.match(html, /^<!doctype html>/);
  assert.match(html, /Vehicle handover pack/);
  assert.match(html, /Prepared<\/dt><dd>[^<]+ by Sam/);
  assert.match(html, /Look after it/);
  assert.match(html, /Oil &lt;b&gt;change&lt;\/b&gt;/); // escaped
  assert.match(html, /href="data:application\/pdf;base64,QQ=="/); // receipt inlined
  assert.ok(html.includes(`src="${photo}"`), 'a file not fetched keeps its address');
  assert.doesNotMatch(html, /Shannons/); // purchase & insurance left out by default
  assert.match(packHTML(calc, car, { ...PW0, private: true }, { seller: '', note: '' }, {}), /Shannons/);
  const noCost = packHTML(calc, car, { ...PW0, costs: false, history: true }, { seller: '', note: '' }, {});
  assert.doesNotMatch(noCost, /<th class="num">Cost<\/th>/);
  assert.doesNotMatch(packHTML(calc, car, { ...PW0, issues: false }, { seller: '', note: '' }, {}), /Known open issues<\/h2>/);
  assert.deepEqual(packSources(calc, car, PW0).sort(), [file, photo].sort());
});

test('paperwork pack: history lists picture IDs, pictures sit under their entry, printed landscape', () => {
  const g0 = seed('u1', T), v = g0.vehicles[0];
  const rec = g0.records.find(r => r.vid === v.id && r.type === 'Service')!, src = (c: string) => '/api/files/' + c.repeat(24);
  const pic = (c: string) => ({ id: c, name: c + '.jpg', type: 'image/jpeg', size: 1, src: src(c), at: T });
  const g = { ...g0, records: g0.records.map(r => (r.id === rec.id ? { ...r, title: 'Brake pads', files: [pic('c'), pic('d')] } : r)) };
  const calc = new Calc(g, T), html = packHTML(calc, g.vehicles[0], { ...PW0, history: true, files: true }, { seller: '', note: '' }, {});
  const hist = html.slice(html.indexOf('id="history"'), html.indexOf('</section>', html.indexOf('id="history"')));
  assert.doesNotMatch(hist, /<img/, 'no pictures in the history table');
  assert.match(hist, /<td class="nw">A\d+, A\d+<\/td>/);
  assert.equal(html.match(/<h3>Brake pads /g)?.length, 1, 'one heading over the entry’s pictures');
  assert.match(html, /<div class="att"><h3>Brake pads [^]*?<figcaption><b>A\d+<\/b><\/figcaption><img src="\/api\/files\/c+"[^]*?<figcaption><b>A\d+<\/b><\/figcaption><img src="\/api\/files\/d+"/);
  assert.match(html, /@page\{size:landscape/);
});

test('paperwork pack: nothing from the garage can run as script', () => {
  const g0 = seed('u1', T), x = '"><script>alert(1)</script>';
  const g = { ...g0, settings: { ...g0.settings, currency: x, units: x as any }, vehicles: g0.vehicles.map(v => ({ ...v, photo: x })), records: g0.records.map(r => ({ ...r, gallons: x as any, files: [{ id: 'f1', name: 'a.png', type: 'image/png', size: 1, src: x, at: T }] })) };
  assert.doesNotMatch(packHTML(new Calc(g, T), g.vehicles[0], { ...PW0, history: true, files: true, costs: true }, { seller: x, note: x }, {}), /<script>alert/);
});
