import {database} from './server';
import {scheduleClock,type Onboarding} from './onboarding';

/** Resolve a local schedule without relying on the server's time zone. The first
 * occurrence wins in autumn; a missing spring time runs at the next valid minute. */
export function nextAgentTime(o:Onboarding,now=new Date(),includeToday=true){
 const local=scheduleClock(o.timeZone,now);
 if(includeToday&&local.time>=o.time)return now.toISOString();
 const base=Date.parse(local.day+'T00:00:00Z');
 const minute=Number(o.time.slice(0,2))*60+Number(o.time.slice(3));
 for(let day=includeToday?0:1;day<4;day++){
  const midnight=base+day*86400000,date=new Date(midnight).toISOString().slice(0,10);
  const offsets=new Set<number>();
  for(const hours of [-36,-12,0,12,36]){const utc=midnight+hours*3600000,c=scheduleClock(o.timeZone,new Date(utc));offsets.add(Date.parse(c.day+'T'+c.time+':00Z')-utc);}
  for(let gap=0;gap<=180&&minute+gap<1440;gap++){
   const desired=new Date(midnight+(minute+gap)*60000).toISOString().slice(11,16);
   const candidates=[...offsets].map(offset=>midnight+(minute+gap)*60000-offset).filter(t=>t>=now.getTime()&&scheduleClock(o.timeZone,new Date(t)).day===date&&scheduleClock(o.timeZone,new Date(t)).time===desired).sort((a,b)=>a-b);
   if(candidates.length)return new Date(candidates[0]).toISOString();
  }
 }
 throw new Error('Fant ikke neste kjøretid i den valgte tidssonen.');
}

export function nextApplicationCheck(dueAt:string|null,now=Date.now()){
 if(!dueAt)return null;
 const due=Date.parse(dueAt);
 if(!Number.isFinite(due))return null;
 const interval=30*60000;
 return new Date(Math.ceil(Math.max(due,now)/interval)*interval).toISOString();
}

export async function enqueueAgent(ownerId:string,o:Onboarding,now=new Date()){
 await database().prepare('INSERT INTO agent_queue (owner_id,due_at,updated_at) VALUES (?,?,?) ON CONFLICT(owner_id) DO UPDATE SET due_at=excluded.due_at,lease_until=0,lease_token=NULL,updated_at=excluded.updated_at').bind(ownerId,nextAgentTime(o,now),now.toISOString()).run();
}
export async function removeQueuedAgent(ownerId:string,token?:string){await database().prepare('DELETE FROM agent_queue WHERE owner_id=? AND (? IS NULL OR lease_token=?)').bind(ownerId,token||null,token||null).run();}
