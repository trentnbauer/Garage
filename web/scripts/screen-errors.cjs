// Opens every screen and dialog of a demo build in a browser (clock, random numbers and locale fixed) and fails if any page throws.
// Usage: node scripts/screen-errors.cjs <dist-demo> [summary.md]
const { chromium } = require('playwright');
const http = require('node:http'), fs = require('node:fs'), path = require('node:path');

// Where the crawl starts: each path is a row of buttons to press from Home ("~" matches part of a name).
const PATHS = [[], ['~Mariner'], ['~Mariner', 'Jobs'], ['~Mariner', 'Logbook'], ['~Mariner', 'Workshop'], ['~Mariner', 'Car'], ['~Mariner', 'Account', 'Settings'], ['~Mariner', 'Account', 'Admin settings'], ['~Mariner', 'Account', 'Mechanics'], ['~Shopping list'], ['~E30'], ['~E30', 'Jobs']];
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.woff2': 'font/woff2', '.pdf': 'application/pdf' };
const serve = d => new Promise(ok => {
  const dir = path.resolve(d);
  const s = http.createServer((req, res) => {
    const f = path.join(dir, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (!f.startsWith(dir + path.sep) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
  }).listen(0, () => ok(s));
});

async function crawl(browser, port, paths) {
  const ctx = await browser.newContext({ viewport: { width: 1300, height: 900 }, locale: 'en-AU', timezoneId: 'Australia/Sydney' });
  await ctx.addInitScript(() => { const D = Date, fixed = new D('2026-12-15T10:00:00').getTime(); globalThis.Date = class extends D { constructor(...a) { super(...(a.length ? a : [fixed])); } static now() { return fixed; } }; Math.random = () => 0.42; localStorage.clear(); sessionStorage.clear(); });
  await ctx.route(/^https?:\/\/(?!localhost)/, r => r.abort()); // no outside calls: both builds see the same nothing
  const p = await ctx.newPage(), out = {}, errors = [];
  p.on('pageerror', e => errors.push(e.message));
  const base = `http://localhost:${port}/demo.html`;
  const text = async () => (await p.evaluate(() => document.body.innerText + '\n' + [...document.querySelectorAll('[title],[aria-label],[placeholder]')].map(e => '[' + [e.getAttribute('title'), e.getAttribute('aria-label'), e.getAttribute('placeholder')].filter(Boolean).join(' | ') + ']').join('\n'))).replace(/localhost:\d+/g, 'localhost'); // ports differ per run
  const start = async steps => {
    await p.goto('about:blank'); await p.goto(base); await p.waitForTimeout(700); // a bare goto from a #route only changes the hash
    for (const nm of steps) {
      const b = p.getByRole('button', nm[0] === '~' ? { name: new RegExp(nm.slice(1)) } : { name: nm, exact: true }).first();
      if (!(await b.count())) return false;
      await p.keyboard.press('Escape'); await b.click({ timeout: 2000 }).catch(() => {}); await p.waitForTimeout(350);
    }
    return true;
  };
  for (const steps of paths) {
    const at = steps.join(' › ') || 'Home';
    if (!(await start(steps))) { out[at] = '(not found)'; continue; }
    out[at] = await text();
    const names = [...new Set(await p.getByRole('button').evaluateAll(bs => bs.filter(x => x.offsetParent && !x.disabled).map(x => (x.getAttribute('aria-label') || x.innerText || '').replace(/\s+/g, ' ').trim()).filter(Boolean)))].slice(0, 45);
    for (const nm of names) {
      if (/sign out|delete|remove|reset|clear/i.test(nm)) continue;
      await start(steps);
      // match on the same text we listed: accessible names of multi-part buttons differ from it
      const hit = await p.getByRole('button').evaluateAll((bs, nm) => { const b = bs.find(x => x.offsetParent && !x.disabled && (x.getAttribute('aria-label') || x.innerText || '').replace(/\s+/g, ' ').trim() === nm); if (b) b.click(); return !!b; }, nm);
      if (!hit) { out[at + ' › ' + nm] = '(not found)'; continue; }
      await p.waitForTimeout(300);
      out[at + ' › ' + nm] = await text();
    }
  }
  await ctx.close();
  return { out, errors: [...new Set(errors)] };
}

(async () => {
  const [dir, summary] = process.argv.slice(2);
  if (!dir) { console.error('Usage: node scripts/screen-errors.cjs <dist-demo> [summary.md]'); process.exit(2); }
  const server = await serve(dir), browser = await chromium.launch();
  // the paths split over a few pages, all at once: one page at a time took 15 minutes in CI
  const N = 3, rs = await Promise.all([...Array(N)].map((_, i) => crawl(browser, server.address().port, PATHS.filter((_, j) => j % N === i))));
  await browser.close(); server.close();
  const screens = rs.reduce((n, r) => n + Object.keys(r.out).length, 0), // the sandboxed email preview can't use localStorage; main has always logged this one, so it isn't a crash
  errors = [...new Set(rs.flatMap(r => r.errors))].filter(e => !/Failed to read the 'localStorage' property/.test(e));
  const report = `### Screen crash check\n\n${screens} screens and dialogs opened in the demo: ${errors.length ? `**${errors.length} errors in the browser console**` : 'no errors.'}\n${errors.map(e => '- `' + e.slice(0, 300) + '`').join('\n')}`;
  if (summary) fs.appendFileSync(summary, report + '\n'); else console.log(report);
  console.log(`screens ${screens} · console errors ${errors.length}`);
  process.exitCode = errors.length ? 1 : 0; // a page error is a bug
})();
