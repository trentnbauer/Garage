import { test } from 'node:test';
import assert from 'node:assert/strict';
import { askFuel, gradeOf, parseFuel, toForm } from './fuelscan.ts';

test('Fill-up scan: pump displays and receipts give total, volume and price; two give the third; ones that disagree give nothing', () => {
  assert.deepEqual(parseFuel('SALE $ 85.40\nLITRES 45.21\n188.9 c/L\nUNLEADED 91'), { total: 85.4, volume: 45.21, ppu: 1.889, unit: 'L', grade: 'Petrol — 91 / Regular' });
  assert.deepEqual(parseFuel('Pump 4 Diesel\n52.10 L @ $2.059/L\nTOTAL 107.27'), { total: 107.27, volume: 52.1, ppu: 2.059, unit: 'L', grade: 'Diesel' });
  assert.deepEqual(parseFuel('PULP 98  Volume 30,00 L\nAmount 66,00'), { total: 66, volume: 30, unit: 'L', grade: 'Petrol — 98 / Premium' });
  assert.deepEqual(parseFuel('E10 2.199 /L\nTotal $44.00'), { total: 44, volume: 20.01, ppu: 2.199, grade: 'E10' }); // volume worked out
  assert.deepEqual(parseFuel('Total 85.40\n45.21 L\n$2.50/L'), { grade: undefined }); // 45.21 × 2.50 isn't 85.40: a misread
  assert.deepEqual(parseFuel('blurry nothing'), { grade: undefined });
  assert.equal(gradeOf('Total $41.95'), undefined); // a price isn't a grade
});

test('Fill-up scan: AI reads the photo; out-of-range or disagreeing figures are dropped', async () => {
  let sent: { image?: string; prompt: string } | undefined;
  const ai = (o: object) => async (r: { image?: string; prompt: string }) => { sent = r; return { text: JSON.stringify(o) }; };
  assert.deepEqual(await askFuel(ai({ total: 85.4, volume: 45.21, unit: 'L', price: 188.9, grade: 'Unleaded 91' }), 'S4LE 8S.4O', 'data:image/jpeg;base64,AAAA'), { total: 85.4, volume: 45.21, ppu: 1.889, unit: 'L', grade: 'Petrol — 91 / Regular', ai: true });
  assert.equal(sent!.image, 'data:image/jpeg;base64,AAAA');
  assert.match(sent!.prompt, /TEXT FOUND IN THE PHOTO[\s\S]*S4LE/);
  assert.deepEqual(await askFuel(ai({ total: 85.4, volume: 45.21, price: 3.5 }), ''), { total: 85.4, volume: 45.21, unit: 'L', grade: undefined, ai: true }); // price disagrees: dropped
  assert.deepEqual(await askFuel(ai({ total: 9999, volume: null, price: 1.9 }), ''), { ppu: 1.9, unit: 'L', grade: undefined, ai: true });
  await assert.rejects(askFuel(async () => ({ error: 'This model can’t see images' }), ''), /can’t see/);
});

test('Fill-up scan: converted to the garage’s units', () => {
  // A receipt in the other unit isn't converted: the volume and price per unit are dropped, the total kept.
  assert.deepEqual(toForm({ total: 50, volume: 10, ppu: 5, unit: 'gal' }, 'km'), { total: 50, unit: 'L', other: 'gal' });
  assert.deepEqual(toForm({ total: 50, volume: 37.85, unit: 'L' }, 'mi'), { total: 50, unit: 'gal', other: 'L' });
  assert.deepEqual(toForm({ total: 50, volume: 37.85, unit: 'L' }, 'km'), { total: 50, volume: 37.85, unit: 'L' });
});
