// What's new and the admins' update notice: Garage's GitHub releases. The server asks GitHub, so a browser behind a firewall
// still works and GitHub's rate limit is shared; the last good answer is kept to fall back on.
const URL = 'https://api.github.com/repos/trentnbauer/Garage/releases?per_page=10';

/** One line of GitHub's markdown as plain text: no "by @user in <link>", bare addresses, link syntax, backticks or bold marks. */
const plain = l => l
  .replace(/\s+by\s+@[\w-]+(\[bot\])?(\s+in\s+\S+)?/gi, '')
  .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
  .replace(/https?:\/\/\S+/g, '')
  .replace(/[`*_]{1,3}/g, '')
  .replace(/\s+/g, ' ').trim();

/** Release notes as short bullets: the lines that start with - or *, else the first few lines. */
export function releaseItems(body) {
  const lines = String(body || '').split(/\r?\n/).map(l => l.trim()).filter(l => l && !/^\**full changelog/i.test(l));
  const bullets = lines.filter(l => /^[-*]\s+/.test(l)).map(l => l.replace(/^[-*]\s+/, ''));
  return (bullets.length ? bullets : lines.filter(l => !l.startsWith('#'))).map(plain).filter(Boolean).slice(0, 8).map(l => l.slice(0, 200));
}

/** → (current version) → { current, releases: newer than current, all, source } */
export function createReleases({ read, write }, get = fetch) {
  let cache = null;
  return async current => {
    if (!cache || Date.now() - cache.at > 3_600_000) {
      try {
        const r = await get(URL, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'Garage' }, signal: AbortSignal.timeout(8000) });
        if (!r.ok) throw new Error(String(r.status));
        const list = (await r.json()).filter(d => !d.draft && !d.prerelease && /^https:\/\//.test(String(d.html_url)))
          .map(d => ({ name: String(d.name || d.tag_name).slice(0, 100), tag: String(d.tag_name), date: String(d.published_at || '').slice(0, 10), url: String(d.html_url), items: releaseItems(d.body) }));
        cache = { at: Date.now(), list };
        write({ releasesCache: list });
      } catch {
        cache = { at: Date.now() - 3_000_000, list: cache?.list || read('releasesCache', []) || [] }; // try again in ~10 minutes
      }
    }
    const strip = ({ tag, ...r }) => r; // eslint-disable-line no-unused-vars
    const cur = String(current).replace(/^v/, ''), idx = cache.list.findIndex(r => r.tag.replace(/^v/, '') === cur);
    const newer = current === 'dev' ? [] : idx >= 0 ? cache.list.slice(0, idx) : cache.list.slice(0, 3); // a version GitHub doesn't list: the latest few
    return { current, releases: newer.map(strip), all: cache.list.map(strip), source: cache.list.length ? 'github' : 'none' };
  };
}
