import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gunzipSync, brotliDecompressSync } from 'node:zlib';
import { ocr } from './ocr.js';
import { squeeze } from './index.js';

test('ocr: a server without tesseract answers 501, so the app reads the image itself', async () => {
  await assert.rejects(ocr(Buffer.from('x'), { bin: 'no-such-tesseract-here' }), e => e.code === 501);
});

test('squeeze: brotli or gzip by what the browser accepts; small bodies stay as they are', () => {
  const big = Buffer.from('{"a":"' + 'garage '.repeat(500) + '"}'), req = e => ({ headers: { 'accept-encoding': e } });
  const [br, h1] = squeeze(req('gzip, deflate, br'), big);
  assert.equal(h1['content-encoding'], 'br'); assert.deepEqual(brotliDecompressSync(br), big);
  const [gz, h2] = squeeze(req('gzip'), big);
  assert.equal(h2['content-encoding'], 'gzip'); assert.deepEqual(gunzipSync(gz), big);
  assert.deepEqual(squeeze(req('br'), Buffer.from('{}')), [Buffer.from('{}'), {}]);
  assert.equal(squeeze(req(''), big)[0], big);
});
