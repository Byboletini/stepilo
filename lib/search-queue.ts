export type QueueProgress={criteria:string;offset:number;completed?:string[]};
export function balanceSources<T extends {source:string}>(tasks:T[]){
 const groups=new Map<string,T[]>();for(const task of tasks){const group=groups.get(task.source)||[];group.push(task);groups.set(task.source,group);}
 const result:T[]=[];for(let i=0;result.length<tasks.length;i++)for(const group of groups.values())if(group[i])result.push(group[i]);
 return result;
}
// A source is done only after its final page. Failed tasks keep their cursor and
// remain pending; successful sources are not restarted while other sources page.
export function sourceQueue<T>(tasks:T[],key:(task:T)=>string,old:QueueProgress|null,criteria:string,reset=false,limit=12,prefer?:(task:T)=>boolean){
 const completed=new Set(!reset&&old?.criteria===criteria?old.completed||[]:[]);
 if(tasks.length&&tasks.every(t=>completed.has(key(t))))completed.clear();
 const offset=old?.criteria===criteria?(old.offset||0)%Math.max(1,tasks.length):0;
 const ordered=[...tasks.slice(offset),...tasks.slice(0,offset)];
 const pending=ordered.filter(t=>!completed.has(key(t)));
 const queue=pending.slice(0,limit);
 const preferred=prefer&&limit>1&&!queue.some(prefer)?pending.find(prefer):undefined;
 if(preferred)queue.splice(queue.length-1,1,preferred);
 // The extra source doesn't advance the main rotation past unvisited sources.
 const lastInRotation=preferred?queue.at(-2):queue.at(-1);
 const nextOffset=lastInRotation===undefined?offset:(tasks.indexOf(lastInRotation)+1)%tasks.length;
 return {completed,queue,offset,nextOffset};
}
