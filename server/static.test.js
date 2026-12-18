import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

test('a built file that is missing is a 404, while an app route is the page', async t => {
  const web = mkdtempSync(join(tmpdir(), 'garage-web-')), data = mkdtempSync(join(tmpdir(), 'garage-data-'));
  mkdirSync(join(web, 'assets')); writeFileSync(join(web, 'index.html'), '<!doctype html><title>Garage</title>'); writeFileSync(join(web, 'assets', 'real.mjs'), 'export default 1');
  process.env.STATIC_DIR = web; // read when index.js loads
  const { createApp } = await import('./index.js'), { openDb } = await import('./db.js');
  const db = openDb(data), app = createApp(db, data, { env: {}, mail: false });
  await new Promise(resolve => app.listen(0, '127.0.0.1', resolve));
  t.after(() => { app.close(); db.close(); rmSync(web, { recursive: true, force: true }); rmSync(data, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${app.address().port}`;
  const real = await fetch(base + '/assets/real.mjs');
  assert.equal(real.status, 200);
  assert.match(real.headers.get('content-type'), /javascript/);
  const gone = await fetch(base + '/assets/pdf.worker.min-gone.mjs');
  assert.equal(gone.status, 404);
  assert.doesNotMatch(gone.headers.get('content-type'), /html/);
  const route = await fetch(base + '/some/route');
  assert.equal(route.status, 200);
  assert.match(await route.text(), /<title>Garage/);
});
