import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fromVpic, vinOk } from './vin.ts';

test('a VIN is 17 letters and digits without I, O or Q', () => {
  assert.ok(vinOk('JM1NA3510M0201234'));
  assert.ok(vinOk(' jm1na3510m0201234 '));
  assert.ok(!vinOk('JM1NA3510M020123')); // 16
  assert.ok(!vinOk('JM1NA3510M020123O')); // O
  assert.ok(!vinOk('E30-1234567'));
  assert.ok(!vinOk(undefined));
});

test('vPIC’s answer becomes Garage’s fields', () => {
  // Trimmed from vPIC's real answer for a 1991 Mazda MX-5.
  const mx5 = { Make: 'MAZDA', Model: 'MX-5', ModelYear: '1991', DisplacementL: '1.605932272', EngineCylinders: '4', EngineModel: 'B6D', FuelTypePrimary: 'Gasoline', Trim: '', TransmissionStyle: '' };
  assert.deepEqual(fromVpic(mx5), { year: 1991, make: 'Mazda', model: 'MX-5', engine: '1.6 L 4-cyl B6D' });
  assert.equal(fromVpic({ Make: 'BMW', Model: '325i' }).make, 'BMW');
  assert.equal(fromVpic({ Make: 'FORD', Model: 'Transit', Trim: 'XL', FuelTypePrimary: 'Diesel', TransmissionStyle: 'Automatic', TransmissionSpeeds: '6' }).model, 'Transit XL');
  assert.deepEqual(fromVpic({ Make: 'FORD', Model: 'Transit', FuelTypePrimary: 'Diesel', TransmissionStyle: 'Automatic', TransmissionSpeeds: '6' }), { make: 'Ford', model: 'Transit', transmission: '6-speed Automatic', fuelSystem: 'Diesel' });
  assert.deepEqual(fromVpic({ ModelYear: '', Make: '', Model: '' }), {});
});
