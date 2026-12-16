// Translations: the catalogue (locales/en.json) matches the text in the code, and every language file has every key.
// After changing text, run `npm run i18n` in web/ to rewrite en.json.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dicts, inLang, langOf, LANGS, lang, localeFor, locale, resolveLang, tl, tlog, tx } from './i18n.ts';
import { AREAS, COSTNAME, FUELS, PRIO, PSTAT, RTYPES } from './model.ts';

const here = dirname(fileURLToPath(import.meta.url)), src = join(here, '..'), server = join(here, '../../../server');
const files = (dir: string, re: RegExp): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(d => (d.isDirectory() ? (d.name === 'node_modules' ? [] : files(join(dir, d.name), re)) : re.test(d.name) && !/\.test\./.test(d.name) ? [join(dir, d.name)] : []));
const unquote = (q: string, body: string) => new Function(`return ${q}${body}${q}`)() as string; // our own source's string literals

/** Every text the code passes to tl() or tx() as a literal, the server's { error: '…' } answers, plus stored values it translates where they're shown. */
function keys(): string[] {
  const out = new Set<string>([...RTYPES, ...RTYPES.map(x => x.toLowerCase()), ...PSTAT, ...PSTAT.map(x => x.toLowerCase()), ...Object.keys(PRIO), ...AREAS, ...FUELS, ...Object.keys(COSTNAME)]);
  for (const f of [...files(src, /\.(ts|tsx)$/), ...files(server, /\.js$/)]) {
    for (const m of readFileSync(f, 'utf8').matchAll(/\bt[lx]\(\s*(?:'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)")/g)) out.add(m[1] != null ? unquote("'", m[1]) : unquote('"', m[2]));
  }
  // the server's send() translates every { error: '…' } it answers with
  for (const f of files(server, /\.js$/)) for (const m of readFileSync(f, 'utf8').matchAll(/\berror: *'((?:[^'\\\n]|\\.)*)'/g)) out.add(unquote("'", m[1]));
  return [...out].sort();
}
const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort().join(',');

test('the catalogue lists every text in the code', () => {
  const want = Object.fromEntries(keys().map(k => [k, k]));
  const path = join(src, 'locales/en.json');
  if (process.env.WRITE_I18N) writeFileSync(path, JSON.stringify(want, null, 1) + '\n');
  const have = JSON.parse(readFileSync(path, 'utf8'));
  assert.deepEqual(Object.keys(have).filter(k => !(k in want)), [], 'in en.json but no longer in the code: run npm run i18n');
  assert.deepEqual(Object.keys(want).filter(k => !(k in have)), [], 'in the code but not in en.json: run npm run i18n');
});

test('every language file has every key, with the same placeholders, and is listed', () => {
  const en = JSON.parse(readFileSync(join(src, 'locales/en.json'), 'utf8'));
  for (const f of readdirSync(join(src, 'locales')).filter(x => x.endsWith('.json') && x !== 'en.json')) {
    const code = f.slice(0, -5), d = JSON.parse(readFileSync(join(src, 'locales', f), 'utf8'));
    assert.ok(LANGS[code] && dicts()[code], `${f}: add it to LANGS and DICTS in lib/i18n.ts`);
    assert.deepEqual(Object.keys(en).filter(k => !(k in d)), [], `${f} is missing keys`);
    assert.deepEqual(Object.keys(d).filter(k => !(k in en)), [], `${f} has keys that aren't in en.json`);
    for (const k of Object.keys(en)) if (d[k]) assert.equal(placeholders(d[k]), placeholders(k), `${f}: "${k}" must keep its {placeholders}`);
  }
});

test('tl fills placeholders, and English is the text itself', () => {
  assert.equal(tl('Save'), 'Save');
  assert.equal(tl('Add {n} tools', { n: 3 }), 'Add 3 tools');
  assert.equal(tl('{a}{b}', { a: 'x', b: false }), 'x'); // false and null show nothing, as in JSX
  assert.equal(tl('Keep {this}'), 'Keep {this}');
});

test('a language comes from the choice, else the browser, else English', () => {
  assert.equal(resolveLang('en', ['de-DE']), 'en');
  assert.equal(resolveLang('', ['xx-YY', 'en-AU']), 'en');
  assert.equal(resolveLang('zz', []), 'en');
  assert.equal(localeFor('en', ['de-DE', 'en-AU']), 'en-AU'); // English with Australian dates
  assert.equal(localeFor('en', ['de-DE']), 'en');
  assert.deepEqual(langOf({ locale: 'en-GB' }), ['en', 'en-GB']);
  assert.deepEqual(langOf(null), ['en', 'en']);
  const was = [lang(), locale()];
  assert.deepEqual(inLang('en', 'en-NZ', () => [lang(), locale()]), ['en', 'en-NZ']);
  assert.deepEqual([lang(), locale()], was);
});

test('screens put their text through tl(), so it can be translated', async () => {
  const ts = (await import('typescript')).default;
  const bare: string[] = [];
  for (const f of files(src, /\.tsx$/)) {
    const sf = ts.createSourceFile(f, readFileSync(f, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const where = (n: import('typescript').Node) => `${f.slice(src.length + 1)}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1}`;
    const visit = (n: import('typescript').Node, code: boolean): void => {
      const tag = ts.isJsxElement(n) ? n.openingElement.tagName.getText() : '';
      const inCode = code || ['code', 'kbd', 'pre'].includes(tag);
      if (ts.isJsxText(n) && !inCode && /[A-Za-z]{2}/.test(n.text)) bare.push(`${where(n)} ${n.text.trim()}`);
      if (ts.isJsxAttribute(n) && n.initializer && ts.isStringLiteral(n.initializer) && /^(title|aria-label|placeholder|alt|label|hint)$/.test(n.name.getText()) && /[a-z]{2}/i.test(n.initializer.text) && !/:\/\/|@|^\/|\.\w+$|^[A-Z]+$|^garage$/.test(n.initializer.text)) bare.push(`${where(n)} ${n.name.getText()}="${n.initializer.text}"`);
      ts.forEachChild(n, c => visit(c, inCode));
    };
    visit(sf, false);
  }
  assert.deepEqual(bare, [], 'wrap these in tl()');
});

test('saved English log text shows translated, values and all', () => {
  const d = dicts();
  d.zz = { 'took “{name}” from the shelf': 'nahm „{name}“ vom Regal', 'marked “{name}” as {status}': '„{name}“ als {status} markiert', 'ordered': 'bestellt', 'undid the sale': 'Verkauf rückgängig' };
  try {
    assert.equal(tlog('took “Brake pads” from the shelf', 'zz'), 'nahm „Brake pads“ vom Regal');
    assert.equal(tlog('marked “Oil filter” as ordered', 'zz'), '„Oil filter“ als bestellt markiert'); // a known value is translated too
    assert.equal(tlog('undid the sale', 'zz'), 'Verkauf rückgängig');
    assert.equal(tlog('something nobody translated', 'zz'), 'something nobody translated');
    assert.equal(tlog('took “x” from the shelf', 'en'), 'took “x” from the shelf');
    assert.equal(tx('took “{name}” from the shelf', { name: 'x' }), 'took “x” from the shelf');
  } finally { delete d.zz; }
});
