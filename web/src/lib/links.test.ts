import assert from 'node:assert/strict';
import { test } from 'node:test';
import { linkLabel, splitLinks } from './links.ts';

test('links are found in note text, without trailing punctuation', () => {
  assert.deepEqual(splitLinks('See https://example.com/a-b. And (http://x.io/y), done'), ['See ', { url: 'https://example.com/a-b' }, '. And (', { url: 'http://x.io/y' }, '), done']);
  assert.deepEqual(splitLinks('no links here'), ['no links here']);
  assert.deepEqual(splitLinks('https://en.wikipedia.org/wiki/Foo_(bar)'), [{ url: 'https://en.wikipedia.org/wiki/Foo_(bar)' }]);
  assert.deepEqual(splitLinks('line one\nhttps://a.com\nline three'), ['line one\n', { url: 'https://a.com' }, '\nline three']);
});

test('a link without a title reads as its site and the wordiest part of the path', () => {
  assert.equal(linkLabel('https://www.amazon.com.au/lowering-29536-1-compatible-Mercedes-STUFENHECK/dp/B002NV0CKW/ref=sr_1_1?crid=2OMI'), 'amazon.com.au › lowering 29536 1 compatible Mercedes STUFENHECK');
  assert.equal(linkLabel('https://example.com/'), 'example.com');
  assert.equal(linkLabel('https://shop.example.com/products/brake-pads.html'), 'shop.example.com › brake pads');
  assert.equal(linkLabel('not a url'), 'not a url');
  assert.ok(linkLabel('https://a.com/' + 'word-'.repeat(40)).length <= 70);
});
