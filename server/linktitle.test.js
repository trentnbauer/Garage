import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { gzipSync } from 'node:zlib';
import { fetchTitle, privateAddress, titleOf } from './linktitle.js';

test('titles come from og:title, else <title>, with entities decoded', () => {
  assert.equal(titleOf('<head><meta property="og:title" content="H&amp;R Springs"><title>Shop</title>'), 'H&R Springs');
  assert.equal(titleOf('<title>\n  Brake  pads &#8211; Shop </title>'), 'Brake pads – Shop');
  assert.equal(titleOf('<p>no title</p>'), '');
  assert.equal(titleOf('<title>A&#x110000;&#99999999999;B</title>'), 'A B'); // past the last character
});

test('private and local addresses are refused', async () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.0.5', '172.20.0.1', '169.254.169.254', '::1', 'fd00::1', '::ffff:127.0.0.1', '0.0.0.0', '64:ff9b::7f00:1', '64:ff9b::10.1.2.3', '::7f00:1', '2002:7f00:1::', 'fec0::1']) assert.equal(privateAddress(ip), true, ip);
  for (const ip of ['1.1.1.1', '93.184.216.34', '2606:4700::1111', '64:ff9b::101:101']) assert.equal(privateAddress(ip), false, ip);
  const srv = createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<title>Secret admin</title>'); });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${srv.address().port}/`;
  try {
    assert.equal(await fetchTitle(url), '');
    assert.equal(await fetchTitle(`http://localhost:${srv.address().port}/`), ''); // a name that resolves to a private address
    assert.equal(await fetchTitle('http://[::1]/'), '');
    assert.equal(await fetchTitle('file:///etc/passwd'), '');
    assert.equal(await fetchTitle(url, { allowPrivate: true }), 'Secret admin');
    assert.equal(await fetchTitle(`http://localhost:${srv.address().port}/`, { allowPrivate: true }), 'Secret admin'); // the lookup hook passes names through
  } finally { srv.close(); }
});

test('redirects are followed a few times, and each hop is checked', async () => {
  let n = 0;
  const srv = createServer((req, res) => {
    if (req.url === '/gz') { res.writeHead(200, { 'content-type': 'text/html', 'content-encoding': 'gzip' }); return res.end(gzipSync('<title>Packed</title>')); }
    if (req.url === '/end') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end('<title>The end</title>'); }
    if (req.url === '/bad') { res.writeHead(302, { location: 'http://[' }); return res.end(); }
    n++; res.writeHead(302, { location: req.url === '/loop' ? '/loop' : '/end' }); res.end();
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  try {
    assert.equal(await fetchTitle(base + '/start', { allowPrivate: true }), 'The end');
    assert.equal(await fetchTitle(base + '/gz', { allowPrivate: true }), 'Packed'); // compressed pages are unpacked
    assert.equal(await fetchTitle(base + '/bad', { allowPrivate: true }), ''); // not an address
    n = 0; assert.equal(await fetchTitle(base + '/loop', { allowPrivate: true }), ''); assert.equal(n, 4);
  } finally { srv.close(); }
});
