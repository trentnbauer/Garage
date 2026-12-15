// Garage's words in other languages. The English text is the key: tl('Save') shows "Save" in English, and a
// language file (web/src/locales/xx.json) maps each English text to its translation. Text missing from a file
// stays in English. Placeholders in braces are filled from vars: tl('Add {n} tools', { n: 3 }).
// Shared with the server, which renders emails and notifications in each recipient's language with inLang().
// To add a language, see the wiki's Translating page: copy en.json to xx.json, translate it, and list it here.

/** Language code → the language's own name, for the picker. */
export const LANGS: Record<string, string> = { en: 'English' };
const DICTS: Record<string, Record<string, string>> = {}; // code → its file, e.g. de: (import de from '../locales/de.json' with { type: 'json' })

const browser = (): readonly string[] => (typeof navigator !== 'undefined' && navigator.languages?.length ? navigator.languages : typeof navigator !== 'undefined' && navigator.language ? [navigator.language] : []);
const stored = (): string => { try { return typeof localStorage !== 'undefined' ? localStorage.getItem('garage-lang') || '' : ''; } catch { return ''; } };

/** The language to use: the person's choice if Garage has it, else the first of their browser's (or given) languages it has, else English. */
export function resolveLang(pref?: string, langs: readonly string[] = browser()): string {
  if (pref && LANGS[pref]) return pref;
  for (const l of langs) { const b = l.toLowerCase().split('-')[0]; if (LANGS[b]) return b; }
  return 'en';
}
/** A locale for dates and numbers in language l: the browser's (or given) own when it's that language, so en-AU keeps day/month, else l itself. */
export function localeFor(l: string, langs: readonly string[] = browser()): string {
  return langs.find(x => x.toLowerCase().split('-')[0] === l) || l;
}

let cur = resolveLang(stored()), loc = localeFor(cur);
// The server serves many people at once, so it keeps each request's language in its own context (AsyncLocalStorage) and plugs it in here.
type Ctx = { get: () => readonly [string, string] | undefined; run: <T>(pair: readonly [string, string], fn: () => T) => T };
let ctx: Ctx | null = null;
export const langContext = (c: Ctx) => { ctx = c; };
const now = () => ctx?.get() || [cur, loc] as const;
/** The language in use, e.g. 'en'. */
export const lang = () => now()[0];
/** The locale in use for dates, numbers and money, e.g. 'en-AU'. */
export const locale = () => now()[1];
/** Switches language in this page; the app saves it and reloads so text set up at load follows. */
export function setLang(l: string, l2 = localeFor(l)) { cur = LANGS[l] ? l : 'en'; loc = l2; try { localStorage.setItem('garage-lang', cur); } catch { /* private mode */ } }

/** Text in the current language. */
export function tl(s: string, vars?: Record<string, unknown>, l = lang()): string {
  const out = DICTS[l]?.[s] || s;
  return vars ? out.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? (vars[k] == null || vars[k] === false ? '' : String(vars[k])) : m)) : out; // false and null show nothing, as in JSX
}

/** English text with its placeholders filled, for text that's saved, such as activity-log entries: they stay in English and tlog() translates them where they're shown. */
export const tx = (s: string, vars?: Record<string, unknown>) => tl(s, vars, 'en');

const pats: Record<string, [RegExp, string, string[]][]> = {};
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Saved English text (written with tx()) in the current language: an exact key, or a key with placeholders whose shape it fits. */
export function tlog(text: string, l = lang()): string {
  const d = DICTS[l];
  if (!d || !text) return text;
  if (d[text]) return d[text];
  const ps = pats[l] ||= Object.keys(d).filter(k => /\{\w+\}/.test(k) && k.replace(/\{\w+\}/g, '').trim().length > 3)
    .sort((a, b) => b.replace(/\{\w+\}/g, '').length - a.replace(/\{\w+\}/g, '').length) // the most specific shape wins
    .map(k => [new RegExp('^' + k.split(/\{\w+\}/).map(esc).join('([^]+?)') + '$'), k, [...k.matchAll(/\{(\w+)\}/g)].map(m => m[1])]);
  for (const [re, k, names] of ps) {
    const m = text.match(re);
    if (m) return tl(k, Object.fromEntries(names.map((n, i) => [n, d[m[i + 1]] || m[i + 1]])), l); // a value that's itself a known word, like a part status, is translated too
  }
  return text;
}

/** Runs fn with another language and locale in force, for server text sent to one person. */
export function inLang<T>(l: string | undefined, l2: string | undefined, fn: () => T): T {
  const a = l && LANGS[l] ? l : 'en', pair = [a, l2 && l2.toLowerCase().split('-')[0] === a ? l2 : a] as const;
  if (ctx) return ctx.run(pair, fn); // on the server: holds across awaits
  const was = [cur, loc] as const;
  [cur, loc] = pair;
  try { return fn(); } finally { [cur, loc] = was; }
}

/** The language and locale for someone: their choice, else the browser languages Garage last saw from them. */
export const langOf = (u?: { lang?: string; locale?: string } | null) => { const l = resolveLang(u?.lang, u?.locale ? [u.locale] : []); return [l, localeFor(l, u?.locale ? [u.locale] : [])] as const; };

/** Every language file, for the key check in i18n.test.ts. */
export const dicts = () => DICTS;
