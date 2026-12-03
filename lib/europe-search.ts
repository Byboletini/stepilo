import {advanceEmployerDiscovery,employerDiscoveryEnabled,type DiscoverySummary} from './employer-discovery';
import {joobleAccess,loadJoobleJobs,type JoobleAccess} from './jooble';
import {env} from 'cloudflare:workers';
import {usesSitesIdentity} from './hosting';
import {jobicyJob} from './jobicy';
import {himalayasAccess,reserveSourceRequest,retryUntil} from './source-throttle';
import {jobtechJob,jobtechPage} from './jobtech';
import {sourceQueue,balanceSources,type QueueProgress} from './search-queue';
import {scoreJob,compareMatches} from './match-score';
import {selectedBoards,employerBoardKey,type EmployerBoard} from './employer-sources';import {loadEmployerJobs} from './employer-search';import {canonicalJobKey} from './job-identity';
import {savedEmployerBoards,pausedEmployerKeys} from './employer-proposals';
import {remotliJob} from './remotli';export {remotliJob} from './remotli';
import {database,HttpError} from './server';import {profileSchema,type Profile,type Job} from './model';import {countryCode,countryLabel,europeanCountries,availableCountries,selectedCountryCodes} from './europe';import {roleQueries,searchRoles,searchRoleQueries,hasSearchPreferences} from './roles';import {matchReasons,plainText,contains} from './job-match';import {notifyMatches,notifyPush} from './notifications';import {automaticDraft} from './generator';
export type SourceCheck={id:string;key?:string;name:string;status:'ok'|'error';matched:number;checkedAt:string;cached?:boolean;deferredUntil?:string;error?:string};
export type EuropeStatus={lastRunAt:string;matched:number;scanned:number;autoDrafts:number;newMatches:number;sources:SourceCheck[];partial?:boolean;remainingQueries?:number;draftError?:string;pushFailed?:boolean;discovery?:DiscoverySummary};
type Cached={checkedAt:string;jobs:Job[];nextPage?:number;nextOffset?:number;warning?:string;limitReached?:boolean;deferredUntil?:string};const safeUrl=(v:unknown)=>{try{const u=new URL(String(v));return u.protocol==='https:'&&!u.username&&!u.password?u.href:'';}catch{return '';}};
const date=(v:unknown)=>{const n=typeof v==='number'?v*1000:Date.parse(String(v));return Number.isFinite(n)?new Date(n).toISOString():undefined;};const text=(v:unknown,n=250)=>typeof v==='string'?v.slice(0,n):'';const record=(v:unknown)=>v&&typeof v==='object'?v as Record<string,unknown>:{};
export {jobtechJob} from './jobtech';
export function arbeitnowJob(raw:Record<string,unknown>):Job|null{const id=text(raw.slug,200),url=safeUrl(raw.url),remote=raw.remote===true;const content=[plainText(text(raw.description,24000)),Array.isArray(raw.job_types)?raw.job_types.join(', '):'',remote?'Arbeidssted: Hjemmekontor / remote':'Arbeidssted: På arbeidsplassen'].filter(Boolean).join('\n\n').slice(0,20000);if(!id||!url||content.length<30)return null;return {id,sourceId:id,source:'arbeitnow',title:text(raw.title),company:text(raw.company_name)||'Ikke oppgitt',location:text(raw.location)||'Tyskland',content,url,sourceUrl:url,remote,createdAt:date(raw.created_at)||new Date().toISOString(),workLocations:[{country:'Germany',city:text(raw.location)}]};}
export function himalayasJob(raw:Record<string,unknown>):Job|null{const url=safeUrl(raw.applicationLink),sourceUrl=safeUrl(raw.guid);const restrictions=Array.isArray(raw.locationRestrictions)?raw.locationRestrictions:[];const codes=[...new Set(restrictions.flatMap(v=>{const r=typeof v==='string'?v:record(v).alpha2||record(v).name;const code=countryCode(String(r));if(code)return [code];if(String(r).toLowerCase()==='europe')return europeanCountries.map(c=>c.code);return [];}))];const worldwide=restrictions.length===0;const eligible=worldwide?availableCountries.map(c=>c.code):codes;const timezones=Array.isArray(raw.timezoneRestrictions)?raw.timezoneRestrictions.filter((v):v is number=>typeof v==='number'&&v>=-12&&v<=14):[];const content=[plainText(text(raw.description,18000)||text(raw.excerpt,18000)),'Arbeidssted: Hjemmekontor / remote',text(raw.employmentType),worldwide?'Arbeidsgiver oppgir ingen landbegrensning.':'Tillatte land: '+codes.map(countryLabel).join(', '),timezones.length?'Arbeidsgivers tidssoner (UTC): '+timezones.join(', '):'','Kontroller språk, bosted og rett til å arbeide før du søker.'].filter(Boolean).join('\n\n').slice(0,20000);if(!url||!sourceUrl||content.length<30||!eligible.length)return null;return {id:sourceUrl,sourceId:sourceUrl,source:'himalayas',title:text(raw.title),company:text(raw.companyName)||'Ikke oppgitt',location:worldwide?'Fjernarbeid · flere land':eligible.map(countryLabel).join(', ').slice(0,250),content,url,sourceUrl,remote:true,eligibleCountries:eligible,timezoneRestrictions:timezones,createdAt:date(raw.pubDate)||new Date().toISOString(),expires:date(raw.expiryDate),workLocations:eligible.map(code=>({country:code}))};}
async function hash(value:string){const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));return Array.from(new Uint8Array(digest)).slice(0,16).map(b=>b.toString(16).padStart(2,'0')).join('');}
async function cachedJobs(key:string,url:URL,ttl:number,parse:(raw:Record<string,unknown>)=>Job|null,field:string,pageOffset=0):Promise<Cached&{cached:boolean;warning?:string}>{const cacheId='eu-cache:'+key;const row=await database().prepare('SELECT data FROM sync_state WHERE id=?').bind(cacheId).first<{data:string}>();const cache:Cached|null=row?JSON.parse(row.data):null;if(cache&&Date.now()-Date.parse(cache.checkedAt)<ttl)return {...cache,cached:true};const providerId=url.hostname;const cooldown=await database().prepare('SELECT data FROM sync_state WHERE id=?').bind('source-cooldown:'+providerId).first<{data:string}>();if(cooldown){const retry=JSON.parse(cooldown.data) as {until:number};if(retry.until>Date.now()){const warning='Kilden har nådd en forespørselsgrense. Nytt forsøk etter '+new Date(retry.until).toISOString()+'.';if(cache)return {...cache,cached:true,warning};throw new HttpError(503,warning);}}const access=providerId==='himalayas.app'?himalayasAccess():null;const jobicy=providerId==='jobicy.com';if(access||jobicy){const deferredUntil=await reserveSourceRequest(jobicy?'jobicy':'himalayas',access?.intervalMs||3600000);if(deferredUntil)return {...(cache||{checkedAt:new Date().toISOString(),jobs:[]}),cached:!!cache,deferredUntil};}let response:Response;try{response=await fetch(url,{headers:{...access?.headers,Accept:'application/json','User-Agent':'Hirlo/1.0 (+https://gethired-jobbagent.kushtrim-peci.chatgpt.site)'},redirect:'manual',signal:AbortSignal.timeout(18000)});}catch{throw new HttpError(502,'Kilden svarte ikke i tide. Tidligere treff er beholdt.');}if(response.status===429){const until=retryUntil(response,access?.retryMs||(jobicy?3600000:60000));await database().prepare('INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').bind('source-cooldown:'+providerId,JSON.stringify({until})).run();const warning='Kilden har nådd en forespørselsgrense. Tidligere treff er beholdt. Prøv senere.';if(cache)return {...cache,cached:true,warning};throw new HttpError(503,warning);}if(!response.ok)throw new HttpError(502,'Kilden er utilgjengelig akkurat nå (HTTP '+response.status+'). Tidligere treff er beholdt.');const raw=record(await response.json());if(!Array.isArray(raw[field]))throw new HttpError(502,'Kilden svarte i et ukjent format.');if(url.hostname==='jobsearch.api.jobtechdev.se'){
 const next:Cached={checkedAt:new Date().toISOString(),...jobtechPage(raw,Number(url.searchParams.get('offset')||0))};
 await database().prepare('INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').bind(cacheId,JSON.stringify(next)).run();
 return {...next,cached:false};
}if(url.hostname==='himalayas.app'){
 const items=raw[field] as Record<string,unknown>[],page=Number(url.searchParams.get('page')||1);
 if(items.length>1000)throw new HttpError(502,'Kilden svarte i et ukjent format.');
 const jobs=items.map(parse).filter((j):j is Job=>!!j).filter(j=>!j.expires||Date.parse(j.expires)>Date.now());
 // Search pages contain 20 jobs. Follow full pages; totalCount is only an estimate.
 const next:Cached={checkedAt:new Date().toISOString(),jobs,...(items.length>=20?{nextPage:page+1}:{})};
 await database().prepare('INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').bind(cacheId,JSON.stringify(next)).run();
 return {...next,cached:false};
}if(url.hostname==='www.arbeitnow.com'){
 const page=Number(url.searchParams.get('page')||1),items=raw[field] as Record<string,unknown>[];
 if(items.length>1000)throw new HttpError(502,'Arbeitnow returnerte en uventet stor side. Fremdriften er beholdt.');
 let nextPage:number|undefined;
 try{const link=new URL(String(record(raw.links).next||''));const n=Number(link.searchParams.get('page'));if(link.origin===url.origin&&link.pathname===url.pathname&&Number.isInteger(n)&&n===page+1)nextPage=n;}catch{}
 const checkedAt=new Date().toISOString();let requested:Cached|undefined;
 for(let start=0;start<Math.max(1,items.length);start+=50){
  const jobs=items.slice(start,start+50).map(parse).filter((j):j is Job=>!!j).filter(j=>!j.expires||Date.parse(j.expires)>Date.now());
  const chunk:Cached={checkedAt,jobs,...(start+50<items.length?{nextPage:page,nextOffset:start+50}:nextPage?{nextPage,nextOffset:0}:{})};
  await database().prepare('INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').bind('eu-cache:arbeitnow:de:'+page+':'+start,JSON.stringify(chunk)).run();
  if(start===pageOffset)requested=chunk;
 }
 if(!requested)throw new HttpError(502,'Arbeitnow-siden er endret. Fremdriften er beholdt.');
 return {...requested,cached:false};
}const jobs=(raw[field] as Record<string,unknown>[]).slice(0,100).map(parse).filter((j):j is Job=>!!j).filter(j=>!j.expires||Date.parse(j.expires)>Date.now());const page=Number(url.searchParams.get('page')||1);const totalPages=Number(record(raw.pagination).totalPages);const next:Cached={checkedAt:new Date().toISOString(),jobs,...(url.hostname==='remotli.ch'&&Number.isInteger(totalPages)&&page<totalPages?{nextPage:page+1}:{})};await database().prepare('INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').bind(cacheId,JSON.stringify(next)).run();return {...next,cached:false};}
// Indexed ranges load the current owner's source cursors once, before choosing a batch.
async function sourceCursors(ownerId:string){
 const prefixes=['jobtech-page:','himalayas-page:','jooble-page:','remotli-page:'].map(key=>key+ownerId+':');
 const ranges=prefixes.map(()=>'(id>=? AND id<?)').join(' OR ');
 const rows=await database().prepare('SELECT id,data FROM sync_state WHERE id=? OR '+ranges).bind(
  'arbeitnow-page:'+ownerId,...prefixes.flatMap(prefix=>[prefix,prefix.slice(0,-1)+';'])
 ).all<{id:string;data:string}>();
 return new Map(rows.results.map(row=>[row.id,row]));
}
export async function syncEurope(ownerId:string,p:Profile,allowAuto:boolean,budget=2,resetCycle=false,preferDiscovery=false):Promise<EuropeStatus>{const countries=selectedCountryCodes(p);const roles=searchRoles(p);const found=new Map<string,Job>();const sources:SourceCheck[]=[];let partial=false,remainingQueries=0;const criteria=await hash(JSON.stringify(['discovery-v4',roles,countries,p.preferences.locations,p.preferences.geography,p.preferences.workplace,p.preferences.employment,p.preferences.minMatchScore,p.skills,p.languages,p.experience,p.education]));const stateKey='eu-progress:'+ownerId;const state=await database().prepare('SELECT data FROM sync_state WHERE id=?').bind(stateKey).first<{data:string}>();const old=state?JSON.parse(state.data) as QueueProgress&{crawlNext?:boolean;discoveryPending?:boolean;discoveredBoards?:EmployerBoard[]}:null;
 const separateDiscovery=!usesSitesIdentity&&employerDiscoveryEnabled();
 const continuing=!resetCycle&&old?.criteria===criteria;
 const crawlTurn=separateDiscovery&&(preferDiscovery||continuing&&old?.crawlNext===true);
 let discoveryPending=separateDiscovery&&(!continuing||old?.discoveryPending!==false);
 const cursors=await sourceCursors(ownerId);
 const tasks:{source:string;name:string;key:string;url:URL;ttl:number;parse:(r:Record<string,unknown>)=>Job|null;field:string;progressKey?:string;pageOffset?:number;employer?:EmployerBoard;jooble?:{access:JoobleAccess;role:string;page:number}}[]=[];
 if(countries.includes('SE'))for(const role of roles){
  const q=roleQueries(role,'sv')[0],query=await hash(q),progressKey='jobtech-page:'+ownerId+':'+query;
  const saved=old?.criteria===criteria&&!resetCycle?cursors.get(progressKey):null;
  const cursor=saved?JSON.parse(saved.data):{},offset=Number.isInteger(cursor.offset)&&cursor.offset>=0&&cursor.offset<=2000?cursor.offset:0;
  const url=new URL('https://jobsearch.api.jobtechdev.se/search');url.searchParams.set('q',q);url.searchParams.set('limit','100');url.searchParams.set('offset',String(offset));
  tasks.push({source:'jobtech',name:'Platsbanken · Sverige',key:'jobtech:v2:'+query+':'+offset,url,ttl:900000,parse:jobtechJob,field:'hits',progressKey});
 }
 if(countries.includes('DE')){
 const progressKey='arbeitnow-page:'+ownerId;const saved=cursors.get(progressKey);const cursor=saved?JSON.parse(saved.data):{};
 const page=Number.isInteger(cursor.page)&&cursor.page>0?cursor.page:1,pageOffset=Number.isInteger(cursor.offset)&&cursor.offset>=0?cursor.offset:0;
 const url=new URL('https://www.arbeitnow.com/api/job-board-api');url.searchParams.set('page',String(page));
 tasks.push({source:'arbeitnow',name:'Arbeitnow · Tyskland',key:'arbeitnow:de:'+page+':'+pageOffset,url,ttl:1800000,parse:arbeitnowJob,field:'data',progressKey,pageOffset});
}
 if(countries.includes('CH'))for(const role of roles){const q=roleQueries(role,'en')[0];const progressKey='remotli-page:'+ownerId+':'+await hash(q);const saved=cursors.get(progressKey);const previous=saved?JSON.parse(saved.data) as {page?:number}:null;const savedPage=previous?.page;const page=typeof savedPage==='number'&&Number.isInteger(savedPage)&&savedPage>0?savedPage:1;const url=new URL('https://remotli.ch/api/jobs');url.searchParams.set('q',q);url.searchParams.set('remote','all');url.searchParams.set('sort','recent');url.searchParams.set('limit','50');url.searchParams.set('page',String(page));tasks.push({source:'remotli',name:'Remotli · Sveits · '+role,key:'remotli:'+await hash(q)+':'+page,url,ttl:1800000,parse:remotliJob,field:'jobs',progressKey});}
 const existingRows=await database().prepare('SELECT data FROM jobs WHERE owner_id=? ORDER BY created_at DESC LIMIT 500').bind(ownerId).all<{data:string}>();const existing=existingRows.results.map(r=>JSON.parse(r.data) as Job);
 const remoteWanted=p.preferences.workplace!=='På arbeidsplassen';
 if(remoteWanted&&env.JOBICY_ENABLED==='true'){
  tasks.push({source:'jobicy',name:'Jobicy',key:'jobicy:public-v1',url:new URL('https://jobicy.com/api/jobs?count=100'),ttl:3600000,parse:jobicyJob,field:'jobs'});
 }
 const targets=countries.length>=5?['WORLD']:countries;
 if(remoteWanted)for(const role of roles)for(const country of targets){
  const q=roleQueries(role,'en')[0],query=await hash(q+':'+country),progressKey='himalayas-page:'+ownerId+':'+query;
  const saved=old?.criteria===criteria&&!resetCycle?cursors.get(progressKey):null;
  const cursor=saved?JSON.parse(saved.data):{},page=Number.isInteger(cursor.page)&&cursor.page>0?cursor.page:1;
  const url=new URL('https://himalayas.app/jobs/api/search');url.searchParams.set('q',q);url.searchParams.set('sort','recent');url.searchParams.set('page',String(page));if(country!=='WORLD')url.searchParams.set('country',country);
  tasks.push({source:'himalayas',name:'Himalayas · fjernarbeid'+(country==='WORLD'?' i flere land':' · '+countryLabel(country)),key:'himalayas:v2:'+query+':'+page,url,ttl:86400000,parse:himalayasJob,field:'jobs',progressKey});
 }
 let discovery:Awaited<ReturnType<typeof advanceEmployerDiscovery>>|undefined;
 if(employerDiscoveryEnabled()&&(!separateDiscovery||crawlTurn)){
  try{discovery=await advanceEmployerDiscovery(ownerId,p,separateDiscovery);discoveryPending=discovery.partial;for(const job of discovery.jobs){const match=scoreJob(p,job);if(match.selected)found.set(canonicalJobKey(job),{...job,match,reasons:matchReasons(p,job)});}if(discovery.partial){partial=true;remainingQueries+=discovery.summary.pending+(discovery.summary.directoryPending?1:0);}sources.push({id:'discovery',key:'discovery',name:'Bedriftenes karrieresider · arbeidsgiveroppdagelse',status:discovery.summary.directoryError||discovery.summary.limited?'error':'ok',error:discovery.summary.directoryError?'Arbeidsgiverkatalogen kunne ikke fornyes. Tidligere treff er beholdt.':discovery.summary.limited?'En stor karriereside trenger en egen integrasjon for full dekning.':undefined,matched:found.size,checkedAt:discovery.summary.lastCheckedAt||new Date().toISOString()});}
  catch{discoveryPending=true;sources.push({id:'discovery',key:'discovery',name:'Bedriftenes karrieresider · arbeidsgiveroppdagelse',status:'error',matched:0,checkedAt:new Date().toISOString(),error:'Arbeidsgiveroppdagelsen kunne ikke oppdateres. Tidligere treff er beholdt.'});}
 }
 const paused=new Set(await pausedEmployerKeys(ownerId));
 for(const access of joobleAccess().filter(a=>countries.includes(a.country)))for(const role of roles){
  const query=await hash(role),progressKey='jooble-page:'+ownerId+':'+access.country+':'+query;
  const saved=old?.criteria===criteria&&!resetCycle?cursors.get(progressKey):null;
  const cursor=saved?JSON.parse(saved.data):{},page=Number.isInteger(cursor.page)&&cursor.page>0?cursor.page:1;
  tasks.push({source:'jooble',name:'Jooble · '+countryLabel(access.country),key:'jooble:'+access.country+':'+query+':'+page,url:new URL('https://'+access.host),ttl:1800000,parse:()=>null,field:'',progressKey,jooble:{access,role,page}});
 }
 const discoveredBoards=[...new Map([...(continuing?old?.discoveredBoards||[]:[]),...(discovery?.boards||[])].map(board=>[employerBoardKey(board),board])).values()].slice(-160);
 for(const employer of selectedBoards(p,existing,[...await savedEmployerBoards(ownerId),...discoveredBoards]).filter(board=>!paused.has(employerBoardKey(board))))tasks.push({source:'employer',name:employer.name+' · egen karriereside',key:'employer:'+employer.provider+':'+(employer.region==='eu'?'eu:':'')+employer.board,url:new URL(employer.careerUrl),ttl:1800000,parse:()=>null,field:'',employer});
 const taskId=(t:typeof tasks[number])=>t.progressKey||t.key;const unique=[...new Map(tasks.map(t=>[taskId(t),t])).values()];tasks.splice(0,tasks.length,...balanceSources(unique));const progressWrites:D1PreparedStatement[]=[];const canApplyThroughFeed=(task:typeof tasks[number])=>!!task.employer&&['recruitee','lever','ashby','greenhouse','personio','teamtailor'].includes(task.employer.provider);
 const directFeed=(task:typeof tasks[number])=>task.employer?.provider==='recruitee'&&/^[-a-z0-9]+\.recruitee\.com$/i.test(task.url.hostname);
 const completedTasks=new Set(continuing?old?.completed||[]:[]);
 const preferredFeed=tasks.some(task=>directFeed(task)&&!completedTasks.has(taskId(task)))?directFeed:canApplyThroughFeed;
 const {queue,completed,nextOffset}=crawlTurn?{queue:[],completed:completedTasks,nextOffset:continuing?old?.offset||0:0}:sourceQueue(tasks,taskId,old,criteria,resetCycle,usesSitesIdentity?12:3,p.onboarding?.mode==='automatic'?preferredFeed:undefined);for(let i=0;i<queue.length;i+=3){const group=queue.slice(i,i+3);const results=await Promise.allSettled(group.map(async t=>({t,result:t.jooble?await loadJoobleJobs(t.jooble.access,t.jooble.role,t.jooble.page):t.employer?await loadEmployerJobs(t.employer,p,ownerId,usesSitesIdentity?Math.min(6,Math.max(1,Math.floor(18/queue.filter(t=>t.employer).length))):2):await cachedJobs(t.key,t.url,t.ttl,t.parse,t.field,t.pageOffset)})));for(let n=0;n<results.length;n++){const r=results[n],t=group[n];if(r.status==='fulfilled'){const result=r.value.result;const pending=('deferredUntil'in result&&!!result.deferredUntil)||('partial'in result&&result.partial)||('nextPage'in result&&!!result.nextPage)||('nextOffset'in result&&typeof result.nextOffset==='number'&&result.nextOffset>0)||('warning'in result&&!!result.warning&&!('limitReached'in result&&result.limitReached));if(!pending)completed.add(taskId(t));if('partial'in r.value.result&&r.value.result.partial){partial=true;remainingQueries+=('pendingQueries'in r.value.result?Number(r.value.result.pendingQueries):1)||1;}if(t.progressKey&&!('deferredUntil'in result&&result.deferredUntil)&&(!('warning'in r.value.result&&r.value.result.warning)||('limitReached'in r.value.result&&r.value.result.limitReached))){progressWrites.push(database().prepare('INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').bind(t.progressKey,JSON.stringify({page:('nextPage'in r.value.result?r.value.result.nextPage:undefined)||1,offset:('nextOffset'in r.value.result?r.value.result.nextOffset:undefined)||0})));if(('nextPage'in r.value.result?r.value.result.nextPage:undefined)){partial=true;remainingQueries++;}}let matched=0;for(const job of r.value.result.jobs){
 // Correct country evidence on retained Jobtech matches when their source page is refreshed.
 if(job.source==='jobtech'){
  const retained=existing.find(j=>j.source==='jobtech'&&j.sourceId===job.sourceId);
  if(retained&&JSON.stringify(retained.workLocations)!==JSON.stringify(job.workLocations))await database().prepare('UPDATE jobs SET data=? WHERE id=? AND owner_id=?').bind(JSON.stringify({...retained,workLocations:job.workLocations,location:job.location}),retained.id,ownerId).run();
 }
 if(t.source==='remotli'&&!searchRoleQueries(p,'en').some(role=>contains(job.title,role)))continue;const reasons=matchReasons(p,job);const match=scoreJob(p,job);if(!match.selected)continue;matched++;const key=canonicalJobKey(job);const candidate={...job,reasons,match};const current=found.get(key);if(!current||candidate.source==='employer'&&current.source!=='employer'||candidate.source===current.source&&compareMatches(candidate,current)<0)found.set(key,candidate);}sources.push({id:t.source,key:await hash(taskId(t)),name:t.name+('checkedCountry'in r.value.result&&r.value.result.checkedCountry?' · '+countryLabel(r.value.result.checkedCountry):''),status:('warning'in r.value.result&&r.value.result.warning)?'error':'ok',matched,checkedAt:r.value.result.checkedAt,cached:r.value.result.cached,deferredUntil:'deferredUntil'in result?result.deferredUntil:undefined,error:'warning'in r.value.result?r.value.result.warning:undefined});}else sources.push({id:t.source,key:await hash(taskId(t)),name:t.name,status:'error',matched:0,checkedAt:new Date().toISOString(),error:r.reason instanceof HttpError?r.reason.message:'Kilden kunne ikke oppdateres.'});}}
 remainingQueries=tasks.filter(t=>!completed.has(taskId(t))).length+(discoveryPending?Math.max(1,(discovery?.summary.pending||0)+(discovery?.summary.directoryPending?1:0)):0);
 partial=remainingQueries>0;
 const db=database(),savedAt=new Date().toISOString();
 const jobs=await Promise.all([...found.values()].sort(compareMatches).map(async detail=>{
  const previous=existing.find(j=>canonicalJobKey(j)===canonicalJobKey(detail));
  const id=previous?.id||ownerId+':'+detail.source+':'+await hash(detail.sourceId||detail.url);
  return previous?.source==='employer'&&detail.source!=='employer'?{...previous,reasons:detail.reasons,match:detail.match}:{...detail,id};
 }));
 const statements=jobs.map(job=>db.prepare('INSERT INTO jobs (id,owner_id,data,created_at) VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').bind(job.id,ownerId,JSON.stringify(job),savedAt));
 statements.push(db.prepare('INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').bind(stateKey,JSON.stringify({criteria,offset:nextOffset,completed:[...completed],crawlNext:separateDiscovery&&!crawlTurn&&discoveryPending,discoveryPending,discoveredBoards})));
 await db.batch([...statements,...progressWrites]);
 const newMatches=p.preferences.monitoring&&p.preferences.notifyMatches?await notifyMatches(ownerId,jobs):0;
 let autoDrafts=0,draftError:string|undefined;
 if(allowAuto&&p.preferences.autoDraft&&budget>0){
  for(const job of jobs){
   try{if(await automaticDraft(ownerId,p,job))autoDrafts++;if(autoDrafts>=budget)break;}
   catch(e){draftError=e instanceof HttpError?e.message:'Utkastet kunne ikke lages.';break;}
  }
 }
 await database().prepare("DELETE FROM jobs WHERE owner_id=? AND json_extract(data,'$.source') IN ('jobtech','arbeitnow','himalayas','jobicy','remotli','employer','jooble') AND json_extract(data,'$.expires') IS NOT NULL AND json_extract(data,'$.expires')<?").bind(ownerId,new Date().toISOString()).run();const push=await notifyPush(ownerId,newMatches);return {lastRunAt:new Date().toISOString(),matched:found.size,scanned:queue.length,autoDrafts,newMatches,sources,partial,remainingQueries,draftError,pushFailed:push.failed>0,discovery:discovery?.summary};}
export async function readSearchProfile(ownerId:string){const row=await database().prepare('SELECT data FROM profiles WHERE owner_id=?').bind(ownerId).first<{data:string}>();if(!row)throw new HttpError(400,'Lagre profilen og jobbønskene dine først.');const p=profileSchema.parse(JSON.parse(row.data));if(!hasSearchPreferences(p))throw new HttpError(400,'Velg minst ett fagområde eller en valgfri yrkestittel i Min profil.');return p;}
