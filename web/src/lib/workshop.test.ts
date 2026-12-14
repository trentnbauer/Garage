import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findCode, lowStock, parseTool, parseToolList, groupSets, toolFor, toolListLines } from './workshop.ts';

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
