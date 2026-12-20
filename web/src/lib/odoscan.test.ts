import assert from 'node:assert/strict';
import test from 'node:test';
import { parseOdometerText } from './odometer-parse.ts';

test('odometer OCR accepts one unambiguous reading', () => {
  assert.equal(parseOdometerText('ODO\n123456 km'), 123456);
  assert.equal(parseOdometerText('123,456'), 123456);
  assert.equal(parseOdometerText('123 456'), 123456);
});

test('odometer OCR rejects ambiguous, short and out-of-range text', () => {
  assert.equal(parseOdometerText('ODO 123456\nTRIP 123.4'), null);
  assert.equal(parseOdometerText('1234\n5678'), null);
  assert.equal(parseOdometerText('123'), null);
  assert.equal(parseOdometerText('123456789'), null);
});
