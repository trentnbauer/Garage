import type { Garage, Col } from './model';
export function tasks(g: Garage) { return Object.entries(g.boards).flatMap(([vid,b]) => (Object.keys(b) as Col[]).flatMap(col => b[col].map((task,i) => ({ vid,col,task,i })))); }
export function mentions(text: string, g: Garage) {
  const candidates = [...g.users.filter(u => !u.removed).map(u => ({ token: '@'+u.name, user: u.id, task: undefined as ReturnType<typeof tasks>[number] | undefined })), ...tasks(g).map(t => ({ token: '@'+t.task.id, user: undefined as string | undefined, task: t }))].sort((a,b)=>b.token.length-a.token.length);
  const found: { start:number; end:number; token:string; user?:string; task?:ReturnType<typeof tasks>[number] }[] = [];
  for (let i=0;i<text.length;i++) {
    if (text[i] !== '@' || (i && /[\\w@]/.test(text[i-1]))) continue;
    const c = candidates.find(c => text.slice(i,i+c.token.length).toLowerCase() === c.token.toLowerCase() && !/[\\w-]/.test(text[i+c.token.length] || ''));
    if (c) { found.push({ ...c,start:i,end:i+c.token.length }); i+=c.token.length-1; }
  }
  return found;
}
