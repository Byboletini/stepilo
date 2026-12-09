import {hasSearchPreferences} from './roles';
import {canAutoSearch,assertPlanPreferences,requireFeatureAccess} from './billing';
import {nextSearchTime,searchInterval} from './search-frequency';
import {database,HttpError} from './server';
import {profileSchema,type Profile} from './model';
import {selectedCountryCodes} from './europe';
import {syncOne as syncNavOne,searchStatus as navStatus,type SearchStatus} from './nav';
import {syncEurope,readSearchProfile,type SourceCheck} from './europe-search';
import {sourceIssues} from './source-health';

type Timing={lastAttemptAt?:string;nextBatchAt?:string;cycleStartedAt?:string;criteria?:string;failures?:number};
type LastSearch={lastRunAt?:string;cycleStartedAt?:string;partial?:boolean;navComplete?:boolean;euComplete?:boolean;sources?:SourceCheck[]};
async function stored<T>(id:string):Promise<T|null>{const row=await database().prepare('SELECT data FROM sync_state WHERE id=?').bind(id).first<{data:string}>();return row?JSON.parse(row.data):null;}
async function storedTiming(ownerId:string){return await stored<Timing>('search-timing:'+ownerId)||{};}
async function criteriaFor(p:Profile){const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(['hirlo-source-v4',p.preferences.roles,p.preferences.areas,p.preferences.locations,p.preferences.geography,p.preferences.workplace,p.preferences.employment,p.preferences.minMatchScore,p.skills,p.languages,p.experience,p.education,p.headline,p.summary])));return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');}
function pendingCycle(timing:Timing){const start=Date.parse(timing.cycleStartedAt||'');return !!timing.nextBatchAt&&Number.isFinite(start)&&start<=Date.now()&&Date.now()-start<72*3600000;}
function canContinue(timing:Timing){return pendingCycle(timing)&&Date.parse(timing.nextBatchAt!)<=Date.now();}
const retryDelay=(failures=0)=>Math.min(60,5*2**Math.max(0,Math.min(5,failures)-1))*60000;
function recoveryTiming(timing:Timing,last:LastSearch|null):Timing{
 // Recover partial cycles stranded by older deployments without changing preferences.
 if(!timing.nextBatchAt&&last?.partial&&timing.cycleStartedAt){const anchor=Date.parse(timing.lastAttemptAt||last.lastRunAt||'');if(Number.isFinite(anchor))return {...timing,nextBatchAt:new Date(anchor+retryDelay(timing.failures)).toISOString()};}
 return timing;
}
function nextRegularSearch(p:Profile,timing:Timing,last:LastSearch|null){
 // Pending retries must not push a daily refresh forward indefinitely.
 return timing.nextBatchAt&&timing.cycleStartedAt?nextSearchTime(p.preferences.searchIntervalDays,timing.cycleStartedAt):nextSearchTime(p.preferences.searchIntervalDays,last?.lastRunAt,timing.lastAttemptAt);
}
async function due(ownerId:string,p:Profile){
 if(!await canAutoSearch(ownerId))return false;
 const [rawTiming,last]=await Promise.all([storedTiming(ownerId),stored<LastSearch>('search:'+ownerId)]),timing=recoveryTiming(rawTiming,last);
 const next=nextRegularSearch(p,timing,last);
 const criteriaChanged=!!timing.criteria&&timing.criteria!==await criteriaFor(p);
 return criteriaChanged||canContinue(timing)||!next||Date.parse(next)<=Date.now();
}
async function executeSearch(ownerId:string,scheduled=false,preferDiscovery=false){
 const lock='search-lock:'+ownerId,token=crypto.randomUUID();
 const acquired=await database().prepare("INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data WHERE CAST(json_extract(sync_state.data,'$.until') AS INTEGER)<? RETURNING id").bind(lock,JSON.stringify({token,until:Date.now()+180000}),Date.now()).first();
 if(!acquired)throw new HttpError(409,'Et søk pågår allerede for profilen din. Vent litt.');
 try{
  const p=await readSearchProfile(ownerId);await requireFeatureAccess(ownerId);await assertPlanPreferences(ownerId,p);
  if(scheduled&&(!p.preferences.monitoring||!await due(ownerId,p)))return null;
  const [rawTiming,previous]=await Promise.all([storedTiming(ownerId),stored<LastSearch>('search:'+ownerId)]),timing=recoveryTiming(rawTiming,previous);
  const nextRegular=nextRegularSearch(p,timing,previous);
  const criteria=await criteriaFor(p),continuing=pendingCycle(timing)&&timing.criteria===criteria&&!!nextRegular&&Date.parse(nextRegular)>Date.now();
  const now=new Date().toISOString(),cycleStartedAt=continuing?timing.cycleStartedAt!:now;
  const prior=continuing&&previous?.partial&&(!previous.cycleStartedAt||previous.cycleStartedAt===cycleStartedAt)?previous:null;
  // Persist recovery before external reads so an interrupted batch cannot stall
  // a daily/monthly cycle. Source cursors and completed drafts remain idempotent.
  const failures=Math.min(6,(continuing?timing.failures||0:0)+1);
  const attempt:Timing={lastAttemptAt:now,cycleStartedAt,criteria,failures,nextBatchAt:new Date(Date.now()+retryDelay(failures)).toISOString()};
  await database().prepare('INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').bind('search-timing:'+ownerId,JSON.stringify(attempt)).run();
  let nav:SearchStatus|undefined;const sources:SourceCheck[]=[];
  let navComplete=!selectedCountryCodes(p).includes('NO')||prior?.navComplete===true;
  if(!navComplete){try{nav=await syncNavOne(ownerId);navComplete=nav.upToDate!==false;sources.push({id:'nav',key:'nav',name:'NAV · Norge',status:'ok',matched:nav.matched,checkedAt:nav.lastRunAt||now});}catch(e){sources.push({id:'nav',key:'nav',name:'NAV · Norge',status:'error',matched:0,checkedAt:now,error:e instanceof HttpError?e.message:'NAV kunne ikke oppdateres.'});}}
  const eu=prior?.euComplete&&!preferDiscovery?{lastRunAt:now,matched:0,scanned:0,autoDrafts:0,newMatches:0,sources:[] as SourceCheck[],partial:false,remainingQueries:0,draftError:undefined as string|undefined,pushFailed:false}:await syncEurope(ownerId,p,p.preferences.monitoring&&!nav?.draftError,Math.max(0,2-(nav?.autoDrafts||0)),!continuing,preferDiscovery);
  const current=[...sources,...eu.sources];
  const retained=(prior?.sources||[]).filter(old=>old.key||!current.some(s=>s.name===old.name||s.name.startsWith(old.name+' · ')));
  const all=[...new Map([...retained,...current].map(s=>[s.key||s.name,s])).values()].slice(-200);
  const hasErrors=all.some(s=>s.status==='error'),partial=eu.partial||!navComplete,euComplete=!eu.partial;
  const nextFailures=current.length&&current.every(s=>s.status==='error')?failures:0;
  const nextBatchAt=partial&&Date.now()-Date.parse(cycleStartedAt)<72*3600000?new Date(Date.now()+retryDelay(nextFailures)).toISOString():undefined;
  const status={...eu,partial,navComplete,euComplete,cycleStartedAt,nextBatchAt,matched:eu.matched+(nav?.matched||0),scanned:eu.scanned+(nav?.scanned||0),autoDrafts:eu.autoDrafts+(nav?.autoDrafts||0),newMatches:eu.newMatches+(nav?.newMatches||0),draftError:eu.draftError||nav?.draftError,pushFailed:eu.pushFailed||nav?.pushFailed,sources:all,sourceMode:'europe',upToDate:!partial&&all.length>0&&!hasErrors,warning:hasErrors&&all.some(s=>s.status==='ok')?'Noen kilder kunne ikke oppdateres. Treff fra de andre kildene er lagret. Se kildestatus nedenfor.':undefined,error:all.length>0&&all.every(s=>s.status==='error')?'Stillingskildene kunne ikke oppdateres nå. Tidligere treff er beholdt.':undefined};
  await database().prepare('INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').bind('search:'+ownerId,JSON.stringify(status)).run();
  await database().prepare('INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').bind('search-timing:'+ownerId,JSON.stringify({...attempt,failures:nextFailures,nextBatchAt})).run();
  return status;
 }finally{await database().prepare("DELETE FROM sync_state WHERE id=? AND json_extract(data,'$.token')=?").bind(lock,token).run();}
}
export async function syncOne(ownerId:string,preferDiscovery=false){const result=await executeSearch(ownerId,false,preferDiscovery);if(!result)throw new HttpError(500,'Søket kunne ikke fullføres.');return result;}
export async function syncScheduled({maxProfiles=10,scanLimit=100}={}){
 // Rotate through bounded, stable pages. Paused profiles and large accounts
 // cannot permanently hide users beyond the first page.
 const position=await stored<{after:string}>('scheduler:profiles');
 let after=typeof position?.after==='string'?position.after:'';
 const page=()=>database().prepare("SELECT owner_id,data FROM profiles p WHERE owner_id>? AND NOT EXISTS (SELECT 1 FROM sync_state WHERE id='account:delete:' || p.owner_id) ORDER BY owner_id LIMIT ?").bind(after,scanLimit).all<{owner_id:string;data:string}>();
 let rows=await page();
 if(!rows.results.length&&after){after='';rows=await page();}
 const monitored=rows.results.flatMap(row=>{try{const p=profileSchema.safeParse(JSON.parse(row.data));return p.success&&p.data.preferences.monitoring&&hasSearchPreferences(p.data)?[{id:row.owner_id,profile:p.data}]:[];}catch{return [];}});
 const eligible=[];for(const user of monitored)if(await due(user.id,user.profile))eligible.push(user);
 let matched=0,drafts=0,failed=0,degraded=0,updated=0,skipped=monitored.length-eligible.length;const sources=new Set<string>();
 for(const user of eligible.slice(0,maxProfiles)){try{const result=await executeSearch(user.id,true);if(!result){skipped++;continue;}updated++;matched+=result.matched;drafts+=result.autoDrafts;if(result.error)failed++;else if(result.warning)degraded++;result.sources.filter(s=>s.status==='ok').forEach(s=>sources.add(s.id));}catch(error){if(error instanceof HttpError&&error.status===409){skipped++;continue;}updated++;failed++;}}
 const next=eligible.length>maxProfiles?eligible[maxProfiles-1].id:rows.results.length===scanLimit?rows.results[rows.results.length-1].owner_id:'';
 await database().prepare('INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').bind('scheduler:profiles',JSON.stringify({after:next})).run();
 const report={updated,skipped,pending:Math.max(0,eligible.length-maxProfiles),scanPending:!!next,failed,degraded,matched,drafts,sourceMode:'europe',sources:[...sources],lastChecked:new Date().toISOString()};
 await database().prepare('INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').bind('europe:service-status',JSON.stringify(report)).run();return report;
}
export async function searchStatus(ownerId:string){
 const base=await navStatus(ownerId);if(ownerId==='service-status')return base;
 const row=await database().prepare('SELECT data FROM profiles WHERE owner_id=?').bind(ownerId).first<{data:string}>();
 const parsed=row?profileSchema.safeParse(JSON.parse(row.data)):null,p=parsed?.success?parsed.data:null,timing=recoveryTiming(await storedTiming(ownerId),base.lastSearch);
 return {...base,schedule:{intervalDays:searchInterval(p?.preferences.searchIntervalDays),lastAttemptAt:timing.lastAttemptAt||null,nextBatchAt:pendingCycle(timing)?timing.nextBatchAt||null:null,nextRunAt:p?.preferences.monitoring?nextRegularSearch(p,timing,base.lastSearch):null}};
}
export async function serviceSearchStatus(){
 const report=await stored<{lastChecked:string;updated:number;failed:number;degraded?:number;skipped?:number;pending?:number;sources:string[]}>('europe:service-status');
 if(!report)return null;
 // Read source checks only, never profiles, job text or credentials. Older reports
 // can be diagnosed without rerunning a potentially draft-generating write.
 const rows=await database().prepare("SELECT json_extract(data,'$.sources') AS sources FROM sync_state WHERE id LIKE 'search:%' AND json_extract(data,'$.lastRunAt')>=? ORDER BY json_extract(data,'$.lastRunAt') DESC LIMIT 100").bind(new Date(Date.now()-72*3600000).toISOString()).all<{sources:string|null}>();
 const checks=rows.results.flatMap(row=>{try{return row.sources?JSON.parse(row.sources):[];}catch{return [];}});
 return {...report,sourceIssues:sourceIssues(checks)};
}
