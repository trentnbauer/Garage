import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Garage } from './model.ts';
import { fileToWorkshop, findCode, guessAs, mergeSpecs, parseSpecText, parseReceiptTidy, receiptTidyPrompt, listLine, lowStock, ownedAs, parseTool, parseToolList, groupSets, toolFor, toolListLines } from './workshop.ts';

test('low stock is at or below the low mark, never when none is set', () => {
  const c = (qty: number, low: number | null) => ({ id: String(qty) + low, name: 'x', qty, unit: '', low, loc: '', at: '' });
  assert.deepEqual(lowStock({ consumables: [c(1, 1), c(2, 1), c(0, null), c(0, 0)] }).map(x => x.id), ['11', '00']);
});

test('a barcode finds its item in consumables, spares or tools', () => {
  const g = { consumables: [{ id: 'a', name: 'WD-40', qty: 1, unit: '', low: null, loc: '', at: '', code: '5032227' }], shelf: [{ id: 'b', name: 'Filter', partNo: '', qty: 1, fits: '', at: '', code: '999' }],
    tools: [{ id: 'c', type: '', name: '', model: '', specs: [], loc: '', lent: '', notes: '', at: '', code: '42' }] };
  assert.equal(findCode(g, ' 5032227 ')?.kind, 'consumable');
  assert.equal(findCode(g, '999')?.item.id, 'b');
  assert.equal(findCode(g, '42')?.kind, 'tool');
  assert.equal(findCode(g, '7'), null);
  assert.equal(findCode(g, ''), null);
});

test('tool specs from the AI are marked unchecked; empty rows and junk are dropped', () => {
  const r = parseTool('Sure: {"name":"Ryobi 18V impact wrench","specs":[{"k":"Max torque","v":"270 Nm"},{"k":"Drive","v":""},{"k":"Weight","v":1.6}]}');
  assert.equal(r.name, 'Ryobi 18V impact wrench');
  assert.deepEqual(r.specs, [{ k: 'Max torque', v: '270 Nm', ai: true }, { k: 'Weight', v: '1.6', ai: true }]);
  assert.deepEqual(parseTool('no idea'), { name: '', specs: [] });
});

test('a suggested tool matches an owned one by type or name; wishlist entries are kept apart', () => {
  const t = (id: string, type: string, name: string, want?: boolean) => ({ id, type, name, model: '', specs: [], loc: '', lent: '', notes: '', at: '', want });
  const tools = [t('a', 'Torque wrench', 'Kincrome click wrench'), t('b', '', 'Ball joint separator', true)];
  assert.equal(toolFor(tools, '1/2" torque wrench, 40–210 Nm')?.id, 'a');
  assert.equal(toolFor(tools, 'Ball joint separator'), undefined);
  assert.equal(toolFor(tools, 'ball joint separator', true)?.id, 'b');
  assert.equal(toolFor(tools, 'Spring compressor'), undefined);
});

test('a pasted tool list gives one tool a line, with optional type and specs', () => {
  assert.deepEqual(parseToolList('# HRD kit\nRatchet: HRD 1/2" drive ratchet | Drive: 1/2" | Teeth: 72\n\nUtility knife\nPliers: 200mm long nose | no colon here'), [
    { type: 'Ratchet', name: 'HRD 1/2" drive ratchet', model: '', specs: [{ k: 'Drive', v: '1/2"' }, { k: 'Teeth', v: '72' }] },
    { type: '', name: 'Utility knife', model: '', specs: [] },
    { type: 'Pliers', name: '200mm long nose', model: '', specs: [] },
  ]);
});

test('a Model spec fills the model and survives grouping', () => {
  const l = 'Ratchet: Ryobi 18V ONE+ 3/8" ratchet wrench | Model: R18RW3-0 | Serial: 017127';
  assert.deepEqual(parseToolList(l)[0], { type: 'Ratchet', name: 'Ryobi 18V ONE+ 3/8" ratchet wrench', model: 'R18RW3-0', specs: [{ k: 'Serial', v: '017127' }] });
  assert.equal(groupSets(l), l);
});

test('the AI\'s tool list is cleaned of fences, bullets and numbering', () => {
  assert.equal(toolListLines('```\n- Ratchet: 1/2" ratchet | Drive: 1/2"\n2. Hammer: 16oz hammer\n```'), 'Ratchet: 1/2" ratchet | Drive: 1/2"\nHammer: 16oz hammer');
});

test('single sockets and spanners the AI lists one by one are merged into sets', () => {
  const r = groupSets('Socket: 10mm socket | Drive: 3/8"\nSocket: 12mm socket | Drive: 3/8"\nSocket: 21mm socket | Drive: 1/2"\nHammer: 16oz hammer\nSpanner: 13mm spanner\nSpanner: 17mm spanner');
  assert.equal(r, 'Socket set: 3/8" drive sockets (2) | Drive: 3/8" | Sizes: 10mm, 12mm\nSocket set: 1/2" drive sockets (1) | Drive: 1/2" | Sizes: 21mm\nHammer: 16oz hammer\nSpanner set: spanners (2) | Sizes: 13mm, 17mm');
  assert.equal(groupSets('Socket set: 3/8" sockets | Sizes: 10–19mm'), 'Socket set: 3/8" sockets | Sizes: 10–19mm');
  assert.equal(groupSets('Spanner: Kincrome 13mm spanner\nSpanner: Kincrome 17mm spanner'), 'Spanner set: Kincrome spanners (2) | Sizes: 13mm, 17mm');
});

test('receipt lines get a sensible default home in the workshop', () => {
  assert.equal(guessAs('Brake cleaner spray 400g'), 'consumable');
  assert.equal(guessAs('WD-40 300g'), 'consumable');
  assert.equal(guessAs('Kincrome 1/2" torque wrench'), 'tool');
  assert.equal(guessAs('Ryobi 18V charger'), 'tool');
  assert.equal(guessAs('Oil filter Z386'), 'spare');
  assert.equal(guessAs('Penrite 10W-40 engine oil 5L'), 'spare');
  assert.equal(guessAs('Bendix brake fluid DOT 4'), 'spare');
  assert.equal(guessAs('Meguiars car wax'), 'consumable');
  assert.equal(guessAs('Ryco air filter A1785'), 'spare');
  assert.equal(guessAs('CRC Brakleen 400g', { consumables: [{ name: 'crc brakleen 400g' }], shelf: [] } as never), 'consumable');
});

test('a receipt filed to the workshop adds its items and leaves the inbox', () => {
  const f = { id: 'f1', name: 'receipt.pdf', type: 'application/pdf', size: 1, src: '/api/files/f1', at: '' };
  const g = { tools: [], shelf: [], consumables: [{ id: 'c1', name: 'WD-40', qty: 1, unit: 'can', low: 1, loc: '', at: '' }], inbox: [{ id: 'm1', at: '2026-12-01T09:00:00Z', by: 'u1', subject: 'Order 123', files: [f] }] } as unknown as Garage;
  let n = 0;
  const out = fileToWorkshop(g, 'm1', [
    { name: 'wd-40', qty: 2, cost: 9, as: 'consumable' },
    { name: 'Torque wrench', qty: 1, cost: 129.5, as: 'tool' },
    { name: 'Air filter', qty: 1, cost: 20, as: 'spare' },
    { name: 'Shipping', qty: 1, cost: 10, as: 'skip' },
  ], () => 'n' + ++n, 'now');
  assert.equal(out.consumables[0].qty, 3);
  assert.deepEqual(out.tools.map(t => [t.name, t.specs, t.files?.[0].id]), [['Torque wrench', [{ k: 'Price', v: '129.50' }, { k: 'Bought', v: '2026-12-01' }], 'f1']]);
  assert.deepEqual(out.shelf.map(x => [x.name, x.qty]), [['Air filter', 1]]);
  assert.deepEqual(out.inbox, []);
  assert.equal(fileToWorkshop(g, 'nope', [], () => '', ''), g);
});

test('a listed tool goes back to the same line, and one you own is found by model or name', () => {
  const l = 'Ratchet: Ryobi 3/8" ratchet | Model: R18RW3-0 | Drive: 3/8"';
  assert.equal(listLine(parseToolList(l)[0]), l);
  const mine = [{ id: 't', type: '', name: 'Ryobi ratchet', model: 'r18rw3-0', specs: [], loc: '', lent: '', notes: '', at: '' }];
  assert.equal(ownedAs(mine, { name: 'Other name', model: 'R18RW3-0' })?.id, 't');
  assert.equal(ownedAs(mine, { name: 'ryobi ratchet', model: '' })?.id, 't');
  assert.equal(ownedAs(mine, { name: 'Hammer', model: '' }), undefined);
  assert.equal(ownedAs([{ ...mine[0], want: true }], { name: 'Ryobi ratchet', model: '' }), undefined);
});

test('AI tidies shop-invoice lines; a garbled or skipped line is left as it was', () => {
  assert.match(receiptTidyPrompt(['554174 SPANNER SET 5PC FLARE MET TP* EA 26.17 1 0.6 KG']), /\n0: 554174 SPANNER SET 5PC FLARE MET TP\* EA 26\.17 1 0\.6 KG$/);
  const r = parseReceiptTidy('```json\n{"items":[{"i":0,"name":"Flare nut spanner set, metric, 5 piece","as":"tool","type":"Spanner set","code":"554174","qty":1,"specs":[{"k":"Pieces","v":5},{"k":"","v":"x"}]},{"i":9,"name":"Out of range"},{"i":1,"name":"Brake cleaner","as":"nonsense","qty":-3}]}\n```', 3);
  assert.deepEqual(r[0], { name: 'Flare nut spanner set, metric, 5 piece', as: 'tool', type: 'Spanner set', code: '554174', qty: 1, unit: '', specs: [{ k: 'Pieces', v: '5', ai: true }] });
  assert.equal(r[1]?.as, 'spare'); assert.equal(r[1]?.qty, 1);
  assert.equal(r[2], null);
  assert.deepEqual(parseReceiptTidy('sorry', 2), [null, null]);
});

test('a tidied tool keeps its type, specs and shop code; a spare keeps the code as its part number', () => {
  const g = { tools: [], shelf: [], consumables: [], inbox: [{ id: 'm1', at: '2026-12-14T09:00:00Z', by: 'u1', subject: 'Invoice', files: [] }] } as unknown as Garage;
  const out = fileToWorkshop(g, 'm1', [
    { name: 'Flare nut spanner set', qty: 1, cost: 26.17, as: 'tool', type: 'Spanner set', code: '554174', specs: [{ k: 'Pieces', v: '5' }] },
    { name: 'Line clamp, small', qty: 1, cost: 18.81, as: 'spare', code: '12579' },
  ], () => 'n', 'now');
  assert.deepEqual([out.tools[0].type, out.tools[0].specs.map(x => x.k)], ['Spanner set', ['Pieces', 'Shop code', 'Price', 'Bought']]);
  assert.equal(out.shelf[0].partNo, '12579');
});

test('specs pasted from a page: tab, colon or wide-gap separated; same names replaced', () => {
  const t = 'Piece Count\t5 Piece\nSpanner Sizes\t9×11mm, 10×12mm, 13×14mm, 15×17mm, 16×18mm\nBlade Material: Chrome Vanadium\nFinish    Mirror Polished\n\nJust a sentence here';
  assert.deepEqual(parseSpecText(t), [{ k: 'Piece Count', v: '5 Piece' }, { k: 'Spanner Sizes', v: '9×11mm, 10×12mm, 13×14mm, 15×17mm, 16×18mm' }, { k: 'Blade Material', v: 'Chrome Vanadium' }, { k: 'Finish', v: 'Mirror Polished' }]);
  assert.deepEqual(mergeSpecs([{ k: 'Finish', v: 'old' }, { k: 'Price', v: '26.17' }], [{ k: 'finish', v: 'Mirror Polished' }]), [{ k: 'Price', v: '26.17' }, { k: 'finish', v: 'Mirror Polished' }]);
});
