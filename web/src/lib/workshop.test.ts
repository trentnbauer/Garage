import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findCode, lowStock, parseTool, parseToolList, toolFor } from './workshop.ts';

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
    { type: 'Ratchet', name: 'HRD 1/2" drive ratchet', specs: [{ k: 'Drive', v: '1/2"' }, { k: 'Teeth', v: '72' }] },
    { type: '', name: 'Utility knife', specs: [] },
    { type: 'Pliers', name: '200mm long nose', specs: [] },
  ]);
});
