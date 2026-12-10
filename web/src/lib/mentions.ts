import type { Garage, Col } from './model';
export function tasks(g: Garage) { return Object.entries(g.boards).flatMap(([vid,b]) => (Object.keys(b) as Col[]).flatMap(col => b[col].map((task,i) => ({ vid,col,task,i })))); }
export function mentions(text: string, g: Garage) {
  const users = g.users.filter(u => !u.removed).flatMap(u => [
    { token: '@user:' + u.id, user: u.id, label: '@' + u.name },
    { token: '@' + u.name, user: u.id, label: '@' + u.name },
  ]);
  const cards = tasks(g).flatMap(task => [{ token: '@' + task.task.id, task, label: '@' + task.task.title }, ...(task.task.num ? [{ token: '#' + task.task.num, task, label: '#' + task.task.num }] : [])]);
  const candidates: { token: string; label: string; user?: string; task?: ReturnType<typeof tasks>[number] }[] = [...users, ...cards];
  candidates.sort((a, b) => b.token.length - a.token.length);
  const found: ((typeof candidates)[number] & { start: number; end: number })[] = [];
  for (let i=0;i<text.length;i++) {
    if ((text[i] !== '@' && text[i] !== '#') || (i && /[\w@#&]/.test(text[i-1]))) continue; // #12 is task 12; not inside a word or an &#39; entity
    const c = candidates.find(c => text.slice(i,i+c.token.length).toLowerCase() === c.token.toLowerCase() && !/[\w-]/.test(text[i+c.token.length] || ''));
    if (c) { found.push({ ...c,start:i,end:i+c.token.length }); i+=c.token.length-1; }
  }
  return found;
}

/** Replace stored IDs with readable names for a plain-text notification preview. */
export function mentionText(text: string, g: Garage) {
  let result = '', pos = 0;
  for (const match of mentions(text, g)) {
    result += text.slice(pos, match.start) + match.label;
    pos = match.end;
  }
  return result + text.slice(pos);
}
