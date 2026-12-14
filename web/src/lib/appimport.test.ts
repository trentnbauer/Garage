import assert from 'node:assert/strict';
import { test } from 'node:test';
import { detectApp } from './appimport.ts';
import { applyMap } from './fileimport.ts';

const TORQ = ['record_type,date,odometer_km,record_title,category_or_part,brand,specification,quantity,unit,oem_part_number,aftermarket_part_number,cost,cost_type,status,notes',
  'vehicle,,,,,,,,,,,,,,',
  'service,2024-03-01,81000,,Engine oil,Castrol,5W-30,,,,,60.5,,,',
  'service,2024-03-01,81000,,Oil filter,,,,,,,15,,,',
  'service_extra,2024-03-01,81000,Workshop fee,,,,,,,,20,,,',
  'repair,2024-05-02,82500,Replace rear caliper,,,,,,,,,,completed,Seized',
  'repair_part,2024-05-02,82500,Replace rear caliper,Caliper,,,,,,,120,,,',
  'tyre_swap,2024-10-01,85000,Winter tyres on,,,,,,,,,,,'].join('\n');

test('Torq: a service\'s items become one entry; part and vehicle rows are left out', () => {
  const [f] = detectApp(TORQ)!;
  const got = applyMap(f.rows, f.map, 'km', '2026-12-14');
  assert.deepEqual(got.map(e => [e.date, e.type, e.title, e.cost, e.odo]), [
    ['2024-03-01', 'Service', 'Engine oil Castrol 5W-30, Oil filter, Workshop fee', 95.5, 81000],
    ['2024-05-02', 'Repair', 'Replace rear caliper', null, 82500],
    ['2024-10-01', 'Service', 'Winter tyres on', null, 85000]]);
});

test('May / OdoDash JSON: fill-ups, expenses and events per vehicle, in the car\'s own units', () => {
  const j = JSON.stringify({ export_info: {}, user_preferences: { volume_unit: 'gallons' }, vehicles: [{ name: 'Civic', odometer_unit: 'miles',
    fuel_logs: [{ date: '2024-01-05', odometer: 1000, volume: 10, price_per_unit: 3, total_cost: 30, is_full_tank: false, station: 'Shell' }, { date: '2024-01-06', is_missed: true }],
    expenses: [{ date: '2024-02-01', category: 'insurance', description: 'Annual', cost: 500 }],
    maintenance_events: [{ performed_date: '2024-03-01', odometer: 1200, name: 'Oil change', maintenance_type: 'Service' }] }] });
  const [f] = detectApp(j)!;
  assert.equal(f.label, 'Civic');
  const got = applyMap(f.rows, f.map, 'mi', '2026-12-14');
  assert.deepEqual(got.map(e => [e.type, e.title, e.cost, e.volume, e.partial]), [['Fuel', 'Fill-up · Shell', 30, 10, true], ['Insurance', 'Annual', 500, null, false], ['Service', 'Oil change', null, null, false]]);
});

test('anything else is left to the usual column matching', () => {
  assert.equal(detectApp('Date,Odometer,Cost\n2024-01-01,1,2'), null);
  assert.equal(detectApp('{"hello":1}'), null);
});
