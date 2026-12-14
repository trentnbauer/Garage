import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyMap, askMap, guessMap, importRows, isDup, parseCsv, toDate, toNum, typeValues, unitClash } from './fileimport.ts';
import type { Garage } from './model.ts';

const T = '2026-12-13';

test('CSV parsing finds the delimiter and keeps quoted fields whole', () => {
  assert.deepEqual(parseCsv('﻿Date,Notes,Cost\r\n2024-01-02,"Oil, filter ""synthetic""\nand plugs",$89.50\r\n\r\n'), [['Date', 'Notes', 'Cost'], ['2024-01-02', 'Oil, filter "synthetic"\nand plugs', '$89.50']]);
  assert.deepEqual(parseCsv('Datum;Km;Betrag\n14.03.2024;62.310;45,20'), [['Datum', 'Km', 'Betrag'], ['14.03.2024', '62.310', '45,20']]);
  assert.deepEqual(parseCsv('a\tb\n1\t2'), [['a', 'b'], ['1', '2']]);
});

test('Numbers and dates are read the way people write them', () => {
  assert.equal(toNum('$1,234.50'), 1234.5); assert.equal(toNum('1.234,50 €'), 1234.5); assert.equal(toNum('62,310 km'), 62310);
  assert.equal(toNum('12,5'), 12.5); assert.equal(toNum('62.310', true), 62310); assert.equal(toNum('3.899'), 3.899); assert.equal(toNum('45.20'), 45.2); assert.ok(isNaN(toNum('n/a')));
  assert.equal(toDate('14/03/2024', 'dmy'), '2024-03-14'); assert.equal(toDate('03/14/2024 10:30', 'mdy'), '2024-03-14');
  assert.equal(toDate('2024-03-14', 'dmy'), '2024-03-14'); assert.equal(toDate('1.2.99', 'dmy'), '1999-02-01');
  assert.equal(toDate('30/02/2024', 'dmy'), ''); assert.equal(toDate('soon', 'dmy'), '');
});

test('Columns are matched by name, and day order by the dates', () => {
  const head = ['Date', 'Odometer (miles)', 'Gallons', 'Total Cost', 'Is Fill To Full', 'Notes'];
  const m = guessMap(head, [['03/14/2024', '1', '2', '3', 'true', '']]);
  assert.deepEqual(m, { cols: { date: 0, odo: 1, volume: 2, cost: 3, full: 4, notes: 5 }, kind: 'fuel', dates: 'mdy', odoUnit: 'mi', volUnit: 'gal' });
  // Fuelly: no total, only the price per gallon, and a car_name column that isn't a description
  const fy = guessMap(['car_name', 'odometer', 'gallons', 'price', 'fuelup_date', 'partial_fuelup', 'city_percentage'], [['E30', '120500', '11.6', '3.899', '2024-03-14', '1', '50']]);
  assert.deepEqual(fy.cols, { date: 4, odo: 1, volume: 2, ppu: 3, partial: 5 });
  assert.deepEqual(applyMap([['E30', '120500', '11.6', '3.899', '2024-03-14', '1', '50']], { ...fy, odoUnit: 'km', volUnit: 'L' }, T)[0], { type: 'Fuel', date: '2024-03-14', odo: 120500, title: 'Fill-up', cost: 45.23, volume: 11.6, partial: true, notes: '' });
});

test('Rows become entries: types, fuel in the garage units, partial fills, and nonsense skipped', () => {
  const rows = [['14/03/2024', 'Fuel', '', '62,310', '45.20', '40', 'No'], ['02/01/2023', 'Repair', 'Brake pads', '60000', '$320', '', ''],
    ['30/02/2024', 'Service', 'No such day', '1', '', '', ''], ['01/01/2030', 'Service', 'Future', '1', '', '', ''], ['01/05/2024', 'Service', '', '', '', '', '']];
  const m = { cols: { date: 0, type: 1, title: 2, odo: 3, cost: 4, volume: 5, full: 6 }, kind: 'service' as const, dates: 'dmy' as const, odoUnit: 'km' as const, volUnit: 'L' as const };
  assert.deepEqual(applyMap(rows, m, T), [
    { type: 'Repair', date: '2023-01-02', odo: 60000, title: 'Brake pads', cost: 320, volume: null, partial: false, notes: '' },
    { type: 'Fuel', date: '2024-03-14', odo: 62310, title: 'Fill-up', cost: 45.2, volume: 40, partial: true, notes: '' },
    { type: 'Service', date: '2024-05-01', odo: '', title: 'Service', cost: null, volume: null, partial: false, notes: '' },
  ]);
  // Nothing is converted: a file in miles and gallons is imported as written, and refused for a km garage
  const [mi] = applyMap([rows[0]], { ...m, odoUnit: 'mi', volUnit: 'gal' }, T);
  assert.equal(mi.odo, 62310); assert.equal(mi.volume, 40);
  assert.match(unitClash({ ...m, odoUnit: 'mi', volUnit: 'gal' }, 'km', true), /miles and gallons, but this garage counts in kilometres and litres/);
  assert.equal(unitClash({ ...m, odoUnit: 'mi', volUnit: 'gal' }, 'mi', true), '');
  assert.equal(unitClash({ ...m, odoUnit: 'km', volUnit: 'gal' }, 'km', false), '', 'fuel units only matter when there is fuel');
});

test('AI’s column match is checked against the real columns', async () => {
  const head = ['When', 'Reading', 'What', 'Paid'];
  const ai = async () => ({ text: '{"date": "When", "odo": "Reading", "title": "What", "cost": "Paid", "notes": "Made up", "kind": "nonsense", "dates": "mdy", "odoUnit": "mi"}' });
  assert.deepEqual(await askMap(ai, head, [], 'km'), { cols: { date: 0, odo: 1, title: 2, cost: 3 }, kind: 'service', dates: 'mdy', odoUnit: 'mi', volUnit: 'L' });
  let asked = '';
  const typed = await askMap(async ({ prompt }) => { asked = prompt; return { text: '{"date": "When", "type": "Tipo", "types": {"Abastecimento": "Fuel", "Serviço": "Service", "Lavagem": "Carwash"}}' }; },
    ['When', 'Tipo'], [['1/1/24', 'Abastecimento'], ['2/1/24', 'Abastecimento'], ['3/1/24', 'Serviço'], ['4/1/24', 'Abastecimento'], ['5/1/24', 'Lavagem'], ['6/1/24', 'Abastecimento'], ['7/1/24', 'Abastecimento']], 'km');
  assert.match(asked, /Every value in "Tipo": "Abastecimento", "Serviço", "Lavagem"/);
  assert.deepEqual(typed.types, { Abastecimento: 'Fuel', Serviço: 'Service' }); // a kind Garage doesn't have is dropped
  assert.deepEqual(applyMap([['14/03/2024', 'Abastecimento']], typed, T)[0].type, 'Fuel');
  assert.deepEqual(typeValues([['', 'Lavagem'], ['', 'Abastecimento']], typed), [['Lavagem', 'Other'], ['Abastecimento', 'Fuel']]);
  const fallback = await askMap(async () => ({ text: 'sorry' }), head, [], 'km');
  assert.equal(fallback.cols.date, 0); // matched by name instead
  await assert.rejects(askMap(async () => ({ error: 'AI is off' }), head, [], 'km'), /AI is off/);
});

test('Importing adds the entries once, moves the odometer up and logs it', () => {
  const g = { vehicles: [{ id: 'v1', odometer: 1000 }], records: [], log: [] } as unknown as Garage;
  const rows = applyMap([['2024-03-14', '2000', '40', '60']], { cols: { date: 0, odo: 1, volume: 2, cost: 3 }, kind: 'fuel', dates: 'ymd', odoUnit: 'km', volUnit: 'L' }, T);
  const out = importRows(g, 'v1', rows, 'fuelly.csv', 'u1');
  assert.equal(out.records.length, 1);
  assert.deepEqual({ ...out.records[0], id: '' }, { id: '', vid: 'v1', by: 'u1', type: 'Fuel', date: '2024-03-14', odo: 2000, title: 'Fill-up', cost: 60, notes: 'Imported from fuelly.csv', gallons: 40, partial: false });
  assert.equal(out.vehicles[0].odometer, 2000);
  assert.match(out.log[0].text, /imported 1 entry from fuelly\.csv/);
  assert.ok(isDup(out, 'v1', rows[0]));
  assert.equal(importRows(g, 'v1', [], 'x.csv', null), g);
});
