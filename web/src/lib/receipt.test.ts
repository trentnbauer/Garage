import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aiReceipt } from './receipt.ts';

test('Receipts AI reads: an item is kept only if its price is printed; totals and tax dropped; unit price from the line total', async () => {
  const text = 'REPCO\nCastrol GTX 15W40 5L ....... 1,049.00\nOIL FLTR Z386 2 @ 12.95  25.90\nGST 9.54\nTOTAL 1,074.90';
  const ai = async () => ({ text: JSON.stringify({ items: [{ name: 'Castrol GTX 15W40 5L', qty: 1, price: '1,049.00' }, { name: 'Oil filter Z386', qty: 2, price: '25.90' }, { name: 'Air filter', qty: 1, price: '31.00' }, { name: 'Total', price: '1074.90' }] }) });
  assert.deepEqual(await aiReceipt(text, ai), [{ name: 'Castrol GTX 15W40 5L', qty: 1, cost: 1049, selected: true }, { name: 'Oil filter Z386', qty: 2, cost: 12.95, selected: true }]);
  assert.deepEqual(await aiReceipt(text, async () => ({ text: 'sorry' })), []);
  await assert.rejects(aiReceipt(text, async () => ({ error: 'AI help is off' })), /AI help is off/);
});

test('total and GST lines are dropped wherever the receipt puts the words', async () => {
  const text = 'LINE CLAMP SMALL 2PC 18.81\nItem total - ex GST 18.81\nInvoice amount ( inc GST ) 20.69';
  const ai = async () => ({ text: JSON.stringify({ items: [{ name: 'Line clamp small 2pc', qty: 1, price: '18.81' }, { name: 'Item total - ex GST', qty: 1, price: '18.81' }, { name: 'Invoice amount ( inc GST )', qty: 1, price: '20.69' }] }) });
  assert.deepEqual((await aiReceipt(text, ai)).map(x => x.name), ['Line clamp small 2pc']);
});
