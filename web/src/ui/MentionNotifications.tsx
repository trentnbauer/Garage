import { useState } from 'react';
import type { Garage, User } from '../lib/model';
import type { Nav } from '../App';
import { tasks, mentions } from '../lib/mentions';
import { cardForm } from '../lib/actions';
export function MentionNotifications({ g, me, nav }: { g:Garage; me:User; nav:Nav }) {
  const [open,setOpen]=useState(false);
  const key='garage-mentions-read-'+me.id;
  const [read,setRead]=useState<string[]>(()=>{ try { return JSON.parse(localStorage.getItem(key)||'[]'); } catch { return []; } });
  const entries=tasks(g).flatMap(t=>(t.task.activity||[]).filter(a=>a.kind==='note' && a.by!==me.id && mentions(a.text,g).some(m=>m.user===me.id)).map(a=>({t,a}))).sort((a,b)=>b.a.at.localeCompare(a.a.at));
  const unread=entries.filter(e=>!read.includes(e.a.id)).length;
  const mark=(ids:string[])=>{ const next=[...new Set([...read,...ids])]; setRead(next); localStorage.setItem(key,JSON.stringify(next)); };
  if (!entries.length) return null;
  return <div style={{position:'fixed',right:20,bottom:20,zIndex:55}}>
    {open && <div style={{background:'var(--card)',border:'1px solid var(--line2)',borderRadius:14,padding:14,width:300,maxHeight:'60vh',overflow:'auto',marginBottom:8}}>
      <b>Mentions</b><button className="plain" onClick={()=>mark(entries.map(e=>e.a.id))} style={{float:'right'}}>Mark all read</button>
      {entries.map(({t,a})=><button className="plain" key={a.id} style={{display:'block',textAlign:'left',width:'100%',padding:'10px 0',opacity:read.includes(a.id)?.65:1}} onClick={()=>{mark([a.id]);setOpen(false);nav.open({kind:'card',vid:t.vid,form:cardForm(t.task,t.col,t.i)});}}>
        <b>{g.users.find(u=>u.id===a.by)?.name||'Someone'}</b> mentioned you in {t.task.title}<div style={{fontSize:12,color:'var(--mut)'}}>{a.text}</div>
      </button>)}
    </div>}
    <button className="btn" onClick={()=>setOpen(!open)}>Mentions{unread ? ' ('+unread+')' : ''}</button>
  </div>;
}
