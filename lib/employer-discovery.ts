import {database,HttpError} from './server';
import {employerDiscoveryPlan,type EmployerDiscoveryPlan} from './employer-discovery-plan';
import {refreshEmployerDirectory,type DirectoryEmployer} from './employer-directory';
import {parseCareerHtml,parseCareerRss} from './career-parser';
import {fetchCareerPage,CareerReadError,careerUrl} from './career-fetch';
import {employerBoardKey,type EmployerBoard} from './employer-sources';
import {canonicalJobKey} from './job-identity';
import type {Profile,Job} from './model';
import seeds from './employer-discovery-seeds.json';
import {env} from 'cloudflare:workers';
export const employerDiscoveryEnabled=()=>env.EMPLOYER_DISCOVERY_ENABLED==='true';
const DAY=86400000;
export type CareerSnapshot={name:string;website:string;careerUrls:string[];jobs:Job[];boards:EmployerBoard[];queue:string[];visited:string[];cycleStartedAt:string;checkedAt?:string;status:'pending'|'reading'|'ready'|'needs_integration'|'blocked'|'unavailable'|'limited';reason?:string};
export type DiscoverySummary={employers:number;checkedToday:number;pending:number;connected:number;jobs:number;directoryPending:boolean;lastCheckedAt:string|null;sectors:string[];countries:string[];limited:boolean};
async function state<T>(id:string){const r=await database().prepare('SELECT data FROM sync_state WHERE id=?').bind(id).first<{data:string}>();return r?JSON.parse(r.data) as T:null;}
async function save(id:string,data:unknown){await database().prepare('INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').bind(id,JSON.stringify(data)).run();}
function placeholders(items:unknown[]){return items.map(()=>'?').join(',');}
async function registerSeeds(){const done=await state<{version:number}>('discovery-seeds');if(done?.version===3)return;const db=database();
 const statements=(seeds as DirectoryEmployer[]).filter(lead=>careerUrl(lead.website)).map(lead=>
  db.prepare('INSERT OR IGNORE INTO employer_directory (id,country,sector,website,data,updated_at) VALUES (?,?,?,?,?,?)').bind(lead.id,lead.country,lead.sector,lead.website,JSON.stringify(lead),lead.discoveredAt));
 if(statements.length)await db.batch(statements);await save('discovery-seeds',{version:3});}
export async function crawlEmployer(lead:DirectoryEmployer,pageBudget=3){
 const db=database(),now=Date.now(),token=crypto.randomUUID(),row=await db.prepare('SELECT data,next_at FROM employer_crawls WHERE website=?').bind(lead.website).first<{data:string;next_at:string}>();const old=row&&Array.isArray(JSON.parse(row.data).queue)?JSON.parse(row.data) as CareerSnapshot:null;
 if(row&&Date.parse(row.next_at)>now)return {snapshot:old!,read:0};
 const acquired=await db.prepare("INSERT INTO employer_crawls (website,data,next_at,lease_until,lease_token) VALUES (?,?,?,?,?) ON CONFLICT(website) DO UPDATE SET lease_until=excluded.lease_until,lease_token=excluded.lease_token WHERE employer_crawls.lease_until<=? AND employer_crawls.next_at<=? RETURNING website").bind(lead.website,JSON.stringify({}),new Date(now).toISOString(),now+60000,token,now,new Date(now).toISOString()).first();if(!acquired)return {snapshot:old,read:0};
 const ongoing=old&&old.queue.length&&old.status!=='limited'&&now-Date.parse(old.cycleStartedAt)<7*DAY;const current:CareerSnapshot=ongoing?structuredClone(old):{name:lead.name,website:lead.website,careerUrls:old?.careerUrls||[],jobs:[],boards:[],queue:[lead.website,...(old?.careerUrls||[])].filter((u,i,a)=>a.indexOf(u)===i),visited:[],cycleStartedAt:new Date(now).toISOString(),status:'pending'};
 let read=0,nextAt=now;
 try{
  while(current.queue.length&&read<Math.max(1,Math.min(4,pageBudget))){const url=current.queue[0];if(current.visited.includes(url)){current.queue.shift();continue;}
   if(current.visited.length>=100||current.jobs.length>=1000){current.status='limited';nextAt=now+DAY;break;}
   try{
    const page=await fetchCareerPage(url);read++;current.queue.shift();current.visited.push(url);if(page.status!==200)continue;
    if(new URL(page.url).pathname==='/jobs.rss'){
     const rss=parseCareerRss(page.text,page.url,lead.name);for(const j of rss.jobs)current.jobs.push(j);if(rss.next&&!current.visited.includes(rss.next))current.queue.unshift(rss.next);else if(!rss.next)current.queue=current.queue.filter(u=>new URL(u).pathname==='/jobs.rss');
    }else{
     const parsed=parseCareerHtml(page.text,page.url,lead.name);current.jobs.push(...parsed.jobs);current.boards.push(...parsed.boards.map(b=>({...b,scope:'regional' as const,countries:[lead.country]})));
     const careerLinks=parsed.careerLinks.filter(v=>!current.visited.includes(v));current.careerUrls=[...new Set([...current.careerUrls,...careerLinks])].slice(0,20);
     const next=[...(parsed.rss?[parsed.rss]:[]),...parsed.jobLinks,...careerLinks];for(const target of next.reverse())if(!current.visited.includes(target)&&!current.queue.includes(target)&&current.queue.length<100)current.queue.unshift(target);
    }
    current.jobs=[...new Map(current.jobs.map(j=>[canonicalJobKey(j),j])).values()].slice(0,1000);current.boards=[...new Map(current.boards.map(b=>[employerBoardKey(b),b])).values()];current.checkedAt=new Date().toISOString();current.status='reading';current.reason=undefined;
   }catch(error){const reason=error instanceof CareerReadError?error.reason:'format';current.reason=reason;
    if(reason==='blocked'||reason==='unsafe'){current.queue.shift();current.visited.push(url);current.status='blocked';continue;}
    current.status='unavailable';nextAt=error instanceof CareerReadError&&error.retryAt?Date.parse(error.retryAt):now+3600000;break;
   }
  }
  if(!current.queue.length){current.status=current.jobs.length?'ready':current.reason==='blocked'||current.reason==='unsafe'?'blocked':'needs_integration';nextAt=now+DAY;}
  if(current.queue.length&&current.status==='reading')nextAt=Date.now();
  // A failed/partial refresh must not erase prior live public records or boards.
  if(old&&current.status!=='ready'){const stillFresh=Date.now()-Date.parse(old.checkedAt||'')<2*DAY;if(stillFresh){current.checkedAt=current.checkedAt||old.checkedAt;current.jobs=[...new Map([...old.jobs,...current.jobs].filter(j=>(!j.expires||Date.parse(j.expires)>Date.now())&&Date.now()-Date.parse(j.sourceCheckedAt||old.checkedAt||'')<2*DAY).map(j=>[canonicalJobKey(j),j])).values()].slice(0,1000);current.boards=[...new Map([...old.boards,...current.boards].map(b=>[employerBoardKey(b),b])).values()];}}
  const encoder=new TextEncoder(),baseBytes=encoder.encode(JSON.stringify({...current,jobs:[]})).length;let bytes=baseBytes;const kept:Job[]=[];for(const job of current.jobs){const size=encoder.encode(JSON.stringify(job)).length+1;if(bytes+size>1_200_000){current.status='limited';nextAt=now+DAY;break;}kept.push(job);bytes+=size;}current.jobs=kept;
  await db.prepare('UPDATE employer_crawls SET data=?,next_at=?,checked_at=?,lease_until=0,lease_token=NULL WHERE website=? AND lease_token=?').bind(JSON.stringify(current),new Date(nextAt).toISOString(),current.checkedAt||old?.checkedAt||null,lead.website,token).run();return {snapshot:current,read};
 }finally{await db.prepare('UPDATE employer_crawls SET lease_until=0,lease_token=NULL WHERE website=? AND lease_token=?').bind(lead.website,token).run();}
}
async function selectedRows(plan:EmployerDiscoveryPlan,after='',limit=20){if(!plan.countries.length||!plan.sectors.length)return [];return (await database().prepare(`SELECT d.id,d.data,c.data AS crawl,c.next_at FROM employer_directory d LEFT JOIN employer_crawls c ON c.website=d.website WHERE d.country IN (SELECT value FROM json_each(?)) AND d.sector IN (SELECT value FROM json_each(?)) AND d.id>? ORDER BY d.id LIMIT ?`).bind(JSON.stringify(plan.countries),JSON.stringify(plan.sectors),after,limit).all<{id:string;data:string;crawl:string|null;next_at:string|null}>()).results;}
export async function employerDiscoveryStatus(p:Profile):Promise<DiscoverySummary>{
 const plan=employerDiscoveryPlan(p);if(!plan.countries.length||!plan.sectors.length)return {employers:0,checkedToday:0,pending:0,connected:0,jobs:0,lastCheckedAt:null,sectors:plan.sectors,countries:plan.countries,directoryPending:false,limited:false};
 const rows=(await database().prepare(`SELECT d.website,MAX(c.checked_at) AS checked_at,MAX(c.next_at) AS next_at,json_extract(c.data,'$.status') AS status,json_array_length(c.data,'$.queue') AS queue_count,json_array_length(c.data,'$.jobs') AS job_count FROM employer_directory d LEFT JOIN employer_crawls c ON c.website=d.website WHERE d.country IN (SELECT value FROM json_each(?)) AND d.sector IN (SELECT value FROM json_each(?)) GROUP BY d.website LIMIT 10000`).bind(JSON.stringify(plan.countries),JSON.stringify(plan.sectors)).all<{website:string;checked_at:string|null;next_at:string|null;status:string|null;queue_count:number|null;job_count:number|null}>()).results;
 let checkedToday=0,connected=0,jobs=0,lastCheckedAt:string|null=null,pending=0,limited=rows.length===10000;
 for(const c of rows){if(c.checked_at&&Date.now()-Date.parse(c.checked_at)<DAY){checkedToday++;if(!lastCheckedAt||c.checked_at>lastCheckedAt)lastCheckedAt=c.checked_at;}if(c.status==='ready')connected++;if(c.status==='limited')limited=true;if(!c.status||c.queue_count||!c.next_at||Date.parse(c.next_at)<=Date.now())pending++;if(c.checked_at&&Date.now()-Date.parse(c.checked_at)<2*DAY)jobs+=c.job_count||0;}
 const keys=plan.countries.flatMap(country=>plan.sectors.map(sector=>'employer-directory:'+country+':'+sector));let directoryPending=false;
 for(let i=0;i<keys.length;i+=50){const group=keys.slice(i,i+50),states=(await database().prepare(`SELECT data FROM sync_state WHERE id IN (${placeholders(group)})`).bind(...group).all<{data:string}>()).results;if(states.length<group.length||states.some(row=>{const d=JSON.parse(row.data);return !d.checkedAt||!!d.after||!!d.page;}))directoryPending=true;}
 return {employers:rows.length,checkedToday,pending,connected,jobs,lastCheckedAt,sectors:plan.sectors,countries:plan.countries,directoryPending,limited};
}
async function advance(ownerId:string,p:Profile,limitedWorker:boolean){
 await registerSeeds();
 const plan=employerDiscoveryPlan(p),signature=JSON.stringify([plan.countries,plan.sectors]),id='employer-discovery:'+ownerId;
 const old=await state<{signature:string;query:number;after:string;groups?:Record<string,string>;resume?:Record<string,string>}>(id);
 const cursor=old?.signature===signature?{...old,groups:old.groups||{}}:{signature,query:0,after:'',groups:{} as Record<string,string>};
 const resume=cursor.resume??={};
 let directoryError=false;
 const queries=plan.sectors.flatMap(sector=>plan.countries.map(country=>({country,sector})));
 const selected=queries[cursor.query%queries.length];
 let group:string|undefined;
 let rows:Awaited<ReturnType<typeof selectedRows>>=[];
 if(selected){
  const {country,sector}=selected;
  try{await refreshEmployerDirectory(country,sector);}catch{directoryError=true;}
  cursor.query=(cursor.query+1)%queries.length;
  group=country+':'+sector;
  const groupPlan={...plan,countries:[country],sectors:[sector]};
  rows=await selectedRows(groupPlan,cursor.groups[group]||'',12);
  if(!rows.length&&cursor.groups[group]){
   delete cursor.groups[group];
   rows=await selectedRows(groupPlan,'',12);
  }
 }
 if(!rows.length){
  group=undefined;
  rows=await selectedRows(plan,cursor.after,12);
  if(!rows.length&&cursor.after){cursor.after='';rows=await selectedRows(plan,'',12);}
 }
 const jobs:Job[]=[],boards:EmployerBoard[]=[];let crawled=0,read=0;const seen=new Set<string>(),started=Date.now();
 for(const row of rows){const lead=JSON.parse(row.data) as DirectoryEmployer;let c=row.crawl?JSON.parse(row.crawl) as CareerSnapshot:null;const needs=!row.next_at||Date.parse(row.next_at)<=Date.now();if(needs&&crawled>=(limitedWorker?1:2)||Date.now()-started>18000)break;
  const previous=group?cursor.groups[group]:cursor.after;
  if(group)cursor.groups[group]=row.id;else cursor.after=row.id;
  if(seen.has(lead.website))continue;seen.add(lead.website);
  if(needs){const result=await crawlEmployer(lead,limitedWorker?2:3);c=result.snapshot;read+=result.read;crawled++;}if(c&&Date.now()-Date.parse(c.checkedAt||'')<2*DAY){jobs.push(...c.jobs.filter(j=>(!j.expires||Date.parse(j.expires)>Date.now())&&Date.now()-Date.parse(j.sourceCheckedAt||c.checkedAt||'')<2*DAY));boards.push(...c.boards);}
  if(group&&needs&&c?.status==='reading'&&c.queue.length&&resume[group]!==row.id){
   // Give discovered detail pages one follow-up turn before moving to the next employer.
   resume[group]=row.id;
   cursor.groups[group]=previous||'';
   break;
  }
  if(group&&resume[group]===row.id)delete resume[group];
 }
 await save(id,cursor);const summary=await employerDiscoveryStatus(p);return {jobs:[...new Map(jobs.map(j=>[canonicalJobKey(j),j])).values()],boards:[...new Map(boards.map(b=>[employerBoardKey(b),b])).values()],summary:{...summary,directoryError},partial:summary.pending>0||summary.directoryPending,read};
}
export async function verifyCareerJob(ownerId:string,job:Job){
 // Ownership is checked by the caller. Only an existing public crawl inventory
 // authorises verification; a user-supplied arbitrary URL is never fetched.
 const allowed=await database().prepare("SELECT website FROM employer_crawls c WHERE c.checked_at>? AND EXISTS (SELECT 1 FROM json_each(c.data,'$.jobs') j WHERE json_extract(j.value,'$.sourceId')=?) LIMIT 1").bind(new Date(Date.now()-2*DAY).toISOString(),job.sourceId).first();if(!allowed)throw new CareerReadError('unsafe');
 const page=await fetchCareerPage(job.url);if(page.status===404||page.status===410){await database().prepare('UPDATE jobs SET data=? WHERE owner_id=? AND id=?').bind(JSON.stringify({...job,expires:new Date(Date.now()-1000).toISOString()}),ownerId,job.id).run();return null;}
 const parsed=parseCareerHtml(page.text,page.url,job.company),next=parsed.jobs.find(j=>j.sourceId===job.sourceId||canonicalJobKey(j)===canonicalJobKey(job));if(!next)throw new CareerReadError('format');const verified={...next,id:job.id,reasons:job.reasons,match:job.match};await database().prepare('UPDATE jobs SET data=? WHERE owner_id=? AND id=?').bind(JSON.stringify(verified),ownerId,job.id).run();return verified;
}

export async function advanceEmployerDiscovery(ownerId:string,p:Profile,limitedWorker=false){
 const db=database(),key='employer-discovery-lock:'+ownerId,token=crypto.randomUUID();const row=await db.prepare("INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data WHERE CAST(json_extract(sync_state.data,'$.until') AS INTEGER)<=? RETURNING id").bind(key,JSON.stringify({token,until:Date.now()+120000}),Date.now()).first();if(!row)throw new HttpError(409,'Arbeidsgiversøket er allerede i gang.');
 try{return await advance(ownerId,p,limitedWorker);}finally{await db.prepare("DELETE FROM sync_state WHERE id=? AND json_extract(data,'$.token')=?").bind(key,token).run();}
}
