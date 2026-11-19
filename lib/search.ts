import {hasSearchPreferences} from './roles';
import {canAutoSearch,assertPlanPreferences,requireFeatureAccess} from './billing';
import {nextSearchTime,searchInterval,searchIsDue} from './search-frequency';
import {database,HttpError} from './server';
import {profileSchema,type Profile} from './model';
import {selectedCountryCodes} from './europe';
import {syncOne as syncNavOne,searchStatus as navStatus,type SearchStatus} from './nav';
import {syncEurope,readSearchProfile,type SourceCheck} from './europe-search';

type Timing={lastAttemptAt?:string;nextBatchAt?:string;cycleStartedAt?:string;criteria?:string};
type LastSearch={lastRunAt?:string;navComplete?:boolean;euComplete?:boolean;sources?:SourceCheck[]};
async function stored<T>(id:string):Promise<T|null>{const row=await database().prepare('SELECT data FROM sync_state WHERE id=?').bind(id).first<{data:string}>();return row?JSON.parse(row.data):null;}
async function storedTiming(ownerId:string){return await stored<Timing>('search-timing:'+ownerId)||{};}
async function criteriaFor(p:Profile){const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([p.preferences.roles,p.preferences.areas,p.preferences.locations,p.preferences.geography,p.preferences.workplace,p.preferences.employment,p.preferences.minMatchScore,p.skills,p.languages,p.experience,p.education,p.headline,p.summary])));return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');}
function canContinue(timing:Timing){const start=Date.parse(timing.cycleStartedAt||'');return !!timing.nextBatchAt&&Number.isFinite(start)&&start<=Date.now()&&Date.now()-start<72*3600000&&Date.parse(timing.nextBatchAt)<=Date.now();}
async function due(ownerId:string,p:Profile){
 if(!await canAutoSearch(ownerId))return false;
 const [timing,last]=await Promise.all([storedTiming(ownerId),stored<LastSearch>('search:'+ownerId)]);
 return canContinue(timing)&&timing.criteria===await criteriaFor(p)||searchIsDue(p.preferences.searchIntervalDays,last?.lastRunAt,timing.lastAttemptAt);
}
async function executeSearch(ownerId:string,scheduled=false){
 const lock='search-lock:'+ownerId,token=crypto.randomUUID();
 const acquired=await database().prepare("INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data WHERE CAST(json_extract(sync_state.data,'$.until') AS INTEGER)<? RETURNING id").bind(lock,JSON.stringify({token,until:Date.now()+180000}),Date.now()).first();
 if(!acquired)throw new HttpError(409,'Et søk pågår allerede for profilen din. Vent litt.');
 try{
  const p=await readSearchProfile(ownerId);await requireFeatureAccess(ownerId);await assertPlanPreferences(ownerId,p);
  if(scheduled&&(!p.preferences.monitoring||!await due(ownerId,p)))return null;
  const [timing,previous]=await Promise.all([storedTiming(ownerId),stored<LastSearch>('search:'+ownerId)]);
  const criteria=await criteriaFor(p),continuing=scheduled&&canContinue(timing)&&timing.criteria===criteria;
  const now=new Date().toISOString(),cycleStartedAt=continuing?timing.cycleStartedAt!:now;
  // Clear the continuation before any writes or external requests. An uncertain
  // interrupted batch must wait for the regular interval instead of being retried.
  const attempt:Timing={lastAttemptAt:now,cycleStartedAt,criteria};
  await database().prepare('INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').bind('search-timing:'+ownerId,JSON.stringify(attempt)).run();
  let nav:SearchStatus|undefined;const sources:SourceCheck[]=[];
  let navComplete=!selectedCountryCodes(p).includes('NO')||continuing&&previous?.navComplete===true;
  if(!navComplete){try{nav=await syncNavOne(ownerId);navComplete=nav.upToDate!==false;sources.push({id:'nav',name:'NAV · Norge',status:'ok',matched:nav.matched,checkedAt:nav.lastRunAt||now});}catch(e){sources.push({id:'nav',name:'NAV · Norge',status:'error',matched:0,checkedAt:now,error:e instanceof HttpError?e.message:'NAV kunne ikke oppdateres.'});}}
  const eu=continuing&&previous?.euComplete?{lastRunAt:now,matched:0,scanned:0,autoDrafts:0,newMatches:0,sources:[] as SourceCheck[],partial:false,remainingQueries:0,draftError:undefined as string|undefined,pushFailed:false}:await syncEurope(ownerId,p,p.preferences.monitoring,Math.max(0,2-(nav?.autoDrafts||0)),!continuing);
  const current=[...sources,...eu.sources];
  const all=[...new Map([...(continuing?previous?.sources||[]:[]),...current].map(s=>[s.name,s])).values()].slice(-200);
  const hasErrors=all.some(s=>s.status==='error'),partial=eu.partial||!navComplete,euComplete=!eu.partial;
  const nextBatchAt=partial&&!hasErrors&&Date.now()-Date.parse(cycleStartedAt)<72*3600000?new Date(Date.now()+5*60000).toISOString():undefined;
  const status={...eu,partial,navComplete,euComplete,cycleStartedAt,nextBatchAt,matched:eu.matched+(nav?.matched||0),scanned:eu.scanned+(nav?.scanned||0),autoDrafts:eu.autoDrafts+(nav?.autoDrafts||0),newMatches:eu.newMatches+(nav?.newMatches||0),draftError:eu.draftError||nav?.draftError,pushFailed:eu.pushFailed||nav?.pushFailed,sources:all,sourceMode:'europe',upToDate:!partial&&all.length>0&&!hasErrors,warning:hasErrors&&all.some(s=>s.status==='ok')?'Noen kilder kunne ikke oppdateres. Treff fra de andre kildene er lagret. Se kildestatus nedenfor.':undefined,error:all.length>0&&all.every(s=>s.status==='error')?'Stillingskildene kunne ikke oppdateres nå. Tidligere treff er beholdt.':undefined};
  await database().prepare('INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').bind('search:'+ownerId,JSON.stringify(status)).run();
  await database().prepare('INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').bind('search-timing:'+ownerId,JSON.stringify({...attempt,nextBatchAt})).run();
  return status;
 }finally{await database().prepare("DELETE FROM sync_state WHERE id=? AND json_extract(data,'$.token')=?").bind(lock,token).run();}
}
export async function syncOne(ownerId:string){const result=await executeSearch(ownerId);if(!result)throw new HttpError(500,'Søket kunne ikke fullføres.');return result;}
export async function syncScheduled(){
 // Rotate through bounded, stable pages. Paused profiles and large accounts
 // cannot permanently hide users beyond the first page.
 const position=await stored<{after:string}>('scheduler:profiles');
 let after=typeof position?.after==='string'?position.after:'';
 const page=()=>database().prepare('SELECT owner_id,data FROM profiles WHERE owner_id>? ORDER BY owner_id LIMIT 100').bind(after).all<{owner_id:string;data:string}>();
 let rows=await page();
 if(!rows.results.length&&after){after='';rows=await page();}
 const monitored=rows.results.flatMap(row=>{try{const p=profileSchema.safeParse(JSON.parse(row.data));return p.success&&p.data.preferences.monitoring&&hasSearchPreferences(p.data)?[{id:row.owner_id,profile:p.data}]:[];}catch{return [];}});
 const eligible=[];for(const user of monitored)if(await due(user.id,user.profile))eligible.push(user);
 let matched=0,drafts=0,failed=0,degraded=0,updated=0,skipped=monitored.length-eligible.length;const sources=new Set<string>();
 for(const user of eligible.slice(0,10)){try{const result=await executeSearch(user.id,true);if(!result){skipped++;continue;}updated++;matched+=result.matched;drafts+=result.autoDrafts;if(result.error)failed++;else if(result.warning)degraded++;result.sources.filter(s=>s.status==='ok').forEach(s=>sources.add(s.id));}catch(error){if(error instanceof HttpError&&error.status===409){skipped++;continue;}updated++;failed++;}}
 const next=eligible.length>10?eligible[9].id:rows.results.length===100?rows.results[rows.results.length-1].owner_id:'';
 await database().prepare('INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').bind('scheduler:profiles',JSON.stringify({after:next})).run();
 const report={updated,skipped,pending:Math.max(0,eligible.length-10),scanPending:!!next,failed,degraded,matched,drafts,sourceMode:'europe',sources:[...sources],lastChecked:new Date().toISOString()};
 await database().prepare('INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').bind('europe:service-status',JSON.stringify(report)).run();return report;
}
export async function searchStatus(ownerId:string){
 const base=await navStatus(ownerId);if(ownerId==='service-status')return base;
 const row=await database().prepare('SELECT data FROM profiles WHERE owner_id=?').bind(ownerId).first<{data:string}>();
 const parsed=row?profileSchema.safeParse(JSON.parse(row.data)):null,p=parsed?.success?parsed.data:null,timing=await storedTiming(ownerId);
 return {...base,schedule:{intervalDays:searchInterval(p?.preferences.searchIntervalDays),lastAttemptAt:timing.lastAttemptAt||null,nextBatchAt:timing.nextBatchAt||null,nextRunAt:p?.preferences.monitoring?nextSearchTime(p.preferences.searchIntervalDays,base.lastSearch?.lastRunAt,timing.lastAttemptAt):null}};
}
export async function serviceSearchStatus(){return await stored<{lastChecked:string;updated:number;failed:number;degraded?:number;skipped?:number;pending?:number;sources:string[]}>('europe:service-status');}
