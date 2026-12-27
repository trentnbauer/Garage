import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb } from './db.js';
import { createApp } from './index.js';
import { directLink, fileName } from './remote.js';

test('share links become the file’s own address', () => {
  assert.equal(directLink('https://drive.google.com/file/d/1AbCdEfGhIjK_lm/view?usp=sharing'), 'https://drive.usercontent.google.com/download?id=1AbCdEfGhIjK_lm&export=download&confirm=t');
  assert.equal(directLink('https://drive.google.com/open?id=1AbCdEfGhIjK_lm'), 'https://drive.usercontent.google.com/download?id=1AbCdEfGhIjK_lm&export=download&confirm=t');
  assert.equal(directLink('https://www.dropbox.com/scl/fi/x/m.pdf?rlkey=k&dl=0'), 'https://www.dropbox.com/scl/fi/x/m.pdf?rlkey=k&dl=1');
  assert.equal(directLink('https://evildropbox.com/m.pdf?dl=0'), 'https://evildropbox.com/m.pdf?dl=0'); // only Dropbox's own hosts are rewritten
  assert.match(directLink('https://1drv.ms/b/s!Abc'), /^https:\/\/api\.onedrive\.com\/v1\.0\/shares\/u!aHR0cHM6Ly8xZHJ2Lm1zL2IvcyFBYmM\/root\/content$/);
  assert.equal(directLink('https://cloud.example.com/s/AbC123xyz'), 'https://cloud.example.com/s/AbC123xyz/download');
  assert.equal(directLink('https://example.com/haynes.pdf'), 'https://example.com/haynes.pdf');
  for (const bad of ['ftp://x/y.pdf', 'file:///etc/passwd', 'not a link', 'https://u:p@example.com/a.pdf']) assert.equal(directLink(bad), null, bad);
  assert.equal(fileName({ headers: { 'content-disposition': "attachment; filename*=UTF-8''E30%20Bentley.pdf" } }, 'https://x/d'), 'E30 Bentley.pdf');
  assert.equal(fileName({ headers: {} }, 'https://x/files/manual'), 'manual.pdf');
});

test('importing a manual from a link: sign-in, PDFs only, and no private addresses', async t => {
  const pdf = Buffer.concat([Buffer.from('%PDF-1.4\n%test\n'), Buffer.alloc(8 * 1024 * 1024, 7)]); // big enough to pause and resume
  const files = createServer((req, res) => {
    if (req.url === '/m.pdf') { res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-disposition': 'attachment; filename="Workshop manual.pdf"' }); return res.end(pdf); }
    if (req.url === '/moved') { res.writeHead(302, { location: '/m.pdf' }); return res.end(); }
    if (req.url === '/bad') { res.writeHead(302, { location: 'http://[' }); return res.end(); }
    if (req.url === '/page') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end('<html>Sign in to Drive</html>'); }
    res.writeHead(404); res.end();
  });
  await new Promise(r => files.listen(0, '127.0.0.1', r));
  const at = `http://127.0.0.1:${files.address().port}`;
  const open = async anywhere => {
    const dir = mkdtempSync(join(tmpdir(), 'garage-remote-')), db = openDb(dir), app = createApp(db, dir, { env: {}, mail: false, linkTitlesAnywhere: anywhere });
    await new Promise(r => app.listen(0, '127.0.0.1', r));
    t.after(() => { app.close(); db.close(); rmSync(dir, { recursive: true, force: true }); });
    const base = `http://127.0.0.1:${app.address().port}`;
    await fetch(base + '/api/state', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ garage: { users: [{ id: 'u1', name: 'Admin', color: '#5b84ff', role: 'admin' }], settings: {} } }) });
    const login = await fetch(base + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ userId: 'u1', newPin: '4321' }) });
    const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
    return (url, c = cookie) => fetch(base + '/api/manuals/fetch', { method: 'POST', headers: { 'content-type': 'application/json', ...(c ? { cookie: c } : {}) }, body: JSON.stringify({ url }) });
  };
  t.after(() => files.close());
  const safe = await open(false);
  assert.equal((await safe(at + '/m.pdf', '')).status, 401);
  assert.equal((await safe('file:///etc/passwd')).status, 400);
  const priv = await safe(at + '/m.pdf');
  assert.equal(priv.status, 400); assert.match((await priv.json()).error, /public addresses/);
  const any = await open(true); // as if the file server were public
  const ok = await any(at + '/moved');
  assert.equal(ok.status, 200);
  assert.equal(decodeURIComponent(ok.headers.get('x-file-name')), 'Workshop manual.pdf');
  assert.deepEqual(Buffer.from(await ok.arrayBuffer()), pdf);
  const html = await any(at + '/page');
  assert.equal(html.status, 400); assert.match((await html.json()).error, /didn’t give a PDF/);
  assert.match((await (await any(at + '/bad')).json()).error, /redirects somewhere else/);
  assert.match((await (await any(at + '/gone')).json()).error, /Nothing is at that link/);
});
