import {verifyCareerJob} from './employer-discovery';
import {database,HttpError} from './server';
import {employerFeed,employerJob,employerCountryLocations,employerUsesXml,employerBoards,employerBoardFromUrl,employerBoardKey,type EmployerBoard} from './employer-sources';
import {parseEmployerXml,publicFeedText} from './employer-xml';
import {contains} from './job-match';
import {geographyReason} from './geography';
import {roleQueries,searchRoles,searchRoleQueries} from './roles';
import {selectedCountryCodes} from './europe';
import type {Profile,Job} from './model';
async function cachedJson(key:string,url:URL,ttl=1800000,board?:EmployerBoard){
 const db=database();const saved=await db.prepare('SELECT data FROM sync_state WHERE id=?').bind('career-cache:'+key).first<{data:string}>();const old=saved?JSON.parse(saved.data):null;if(old&&Date.now()-Date.parse(old.checkedAt)<ttl)return {...old,cached:true};
 const cooldown=await db.prepare('SELECT data FROM sync_state WHERE id=?').bind('source-cooldown:'+url.hostname).first<{data:string}>();if(cooldown&&JSON.parse(cooldown.data).until>Date.now())throw new HttpError(503,'Arbeidsgiverkilden har en forespørselspause. Tidligere treff er beholdt.');
 let r:Response;try{r=await fetch(url,{headers:{Accept:board&&employerUsesXml(board)?'application/xml, application/rss+xml':'application/json','User-Agent':'Hirlo/1.0 (+https://gethired-jobbagent.kushtrim-peci.chatgpt.site)'},redirect:'manual',signal:AbortSignal.timeout(18000)});}catch{throw new HttpError(502,'Arbeidsgiverkilden svarte ikke i tide.');}
 if(r.status===429){const retry=Number(r.headers.get('Retry-After'));await db.prepare('INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').bind('source-cooldown:'+url.hostname,JSON.stringify({until:Date.now()+Math.min(86400,Math.max(60,Number.isFinite(retry)?retry:600))*1000})).run();}
 if(!r.ok)throw new HttpError(502,'Arbeidsgiverkilden svarte med HTTP '+r.status+'. Tidligere treff er beholdt.');let value;try{const raw=await publicFeedText(r);value=board&&employerUsesXml(board)?{[employerFeed(board).field]:parseEmployerXml(board,raw)}:JSON.parse(raw);if(Array.isArray(value))value={postings:value};}catch{throw new HttpError(502,'Arbeidsgiverkilden svarte i et ukjent eller for stort format. Tidligere treff er beholdt.');}
 // Cache parsed job data only; source payloads can contain recruiter contact data.
 return {value,checkedAt:new Date().toISOString(),cached:false,key:'career-cache:'+key};
}
async function saveCache(id:string,value:unknown,checkedAt:string){await database().prepare('INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').bind(id,JSON.stringify({value,checkedAt})).run();}
export async function loadEmployerJobs(board:EmployerBoard,p:Profile,ownerId:string,detailLimit=6){
 const db=database();const key='v4:'+employerBoardKey(board)+':'+(board.feedFormat||'json');const selected=selectedCountryCodes(p);const countries=board.scope==='international'?selected:selected.filter(c=>board.countries.includes(c));const targets=countries.length?countries:selected;
 // Search the public inventory by role before walking the unfiltered pages.
 // A broad setup keeps one cursor per employer, even across many target countries.
 const broad=board.provider==='smartrecruiters'&&targets.length>=5;
 const targeted=board.provider==='smartrecruiters'&&selected.length>=5;
 const queries=targeted?[...new Set(searchRoles(p).slice(0,4).map(role=>roleQueries(role,'en')[0]?.slice(0,100)).filter(Boolean)),'']:[''];
 const progress='career-progress:'+ownerId+':'+key+(broad?':global-v2':targeted?':role-v1':'');const row=await db.prepare('SELECT data FROM sync_state WHERE id=?').bind(progress).first<{data:string}>();const old=row?JSON.parse(row.data):{};
 const criteria=JSON.stringify([p.preferences.roles,p.preferences.areas,targets,p.preferences.locations,p.preferences.geography,p.preferences.workplace,p.preferences.employment]);const cursor=old.criteria===criteria?old:{};const offset=Number(cursor.offset)||0;const countryIndex=board.provider==='smartrecruiters'?(Number(cursor.countryIndex)||0)%targets.length:0;const checkedCountry=board.provider==='smartrecruiters'?targets[countryIndex]:undefined;
 const queryIndex=(Number(cursor.queryIndex)||0)%queries.length,query=queries[queryIndex];
 const feed=employerFeed(board);if(board.provider==='smartrecruiters'){if(checkedCountry&&!broad)feed.url.searchParams.set('country',checkedCountry.toLowerCase());feed.url.searchParams.set('offset',String(offset));if(query)feed.url.searchParams.set('q',query);feed.url.searchParams.set('destination','PUBLIC');}
 if(board.provider==='lever')feed.url.searchParams.set('skip',String(offset));
 if(board.provider==='teamtailor')feed.url.searchParams.set('offset',String(offset));
 const response=await cachedJson(key+':'+(broad?'global':checkedCountry||'all')+':'+offset+(query?':q:'+encodeURIComponent(query):''),feed.url,1800000,board);let rows=response.value[feed.field];if(!Array.isArray(rows))throw new HttpError(502,'Arbeidsgiverens stillingsliste har et ukjent format.');
 let pageLength:number,totalFound:number,pageIdentity:string|undefined;
 if(!response.cached){const serverPaged=board.provider==='lever'||board.provider==='teamtailor';if(serverPaged&&rows.length>50)throw new HttpError(502,'Arbeidsgiverkilden respekterte ikke sidestørrelsen. Fremdriften er beholdt.');totalFound=board.provider==='smartrecruiters'?Number(response.value.totalFound):serverPaged?offset+rows.length+(rows.length===50?1:0):rows.length;rows=board.provider==='smartrecruiters'?rows.slice(0,100):serverPaged?rows.slice(0,50):rows.slice(offset,offset+50);pageLength=rows.length;
  if(board.provider==='teamtailor'){pageIdentity=JSON.stringify(rows.map((r:Record<string,unknown>)=>r.id));if(offset>0&&pageLength&&cursor.pageIdentity===pageIdentity)throw new HttpError(502,'Arbeidsgiverkilden gjentok samme side. Fremdriften er beholdt.');}
  if(!pageLength&&totalFound>offset)throw new HttpError(502,'Arbeidsgiverkilden ga en tom side før siste resultat. Fremdriften er beholdt.');
  if(board.provider==='smartrecruiters')rows=rows.map((r:Record<string,unknown>)=>Object.fromEntries(['id','name','company','location','releasedDate','visibility','typeOfEmployment','department','function'].map(k=>[k,r[k]])));else if(board.provider==='greenhouse')rows=rows.map((r:Record<string,unknown>)=>Object.fromEntries(['id','title','location','offices','departments','absolute_url','internal_job_id','updated_at'].map(k=>[k,r[k]])));else rows=rows.map((r:Record<string,unknown>)=>employerJob(board,r)).filter(Boolean);
  await saveCache(response.key!,{[feed.field]:rows,totalFound,pageLength,pageIdentity},response.checkedAt);
 }else{pageLength=Number(response.value.pageLength)||0;totalFound=Number(response.value.totalFound)||0;pageIdentity=response.value.pageIdentity;if(board.provider==='teamtailor'&&offset>0&&pageLength&&cursor.pageIdentity===pageIdentity)throw new HttpError(502,'Arbeidsgiverkilden gjentok samme side. Fremdriften er beholdt.');}
 let jobs:Job[]=[];let moreInCountry=false;let nextOffset=0;let nextDetail=0;
 if(board.provider==='smartrecruiters'){
  const roles=searchRoleQueries(p,'en').concat(searchRoleQueries(p,'sv'));
  const candidates=rows.filter((r:Record<string,unknown>)=>{const l=r.location as {country?:string;city?:string;region?:string;remote?:boolean}|undefined;const text=[r.name,(r.department as {label?:string})?.label,(r.function as {label?:string})?.label].join(' ');return l?.country&&(broad?targets.includes(l.country.toUpperCase()):l.country.toUpperCase()===checkedCountry)&&!!geographyReason(p,{location:[l.city,l.region,l.country].filter(Boolean).join(', '),workLocations:[{country:l.country,city:l.city,county:l.region}],remote:l.remote})&&roles.some(role=>contains(text,role));});
  const start=Number(cursor.detail)||0;const batch=candidates.slice(start,start+Math.max(1,detailLimit));for(const r of batch){const id=String(r.id||'');if(!/^\d+$/.test(id))continue;const result=await cachedJson(key+':job:'+id,new URL('https://api.smartrecruiters.com/v1/companies/'+board.board+'/postings/'+id));const job=result.cached?result.value:employerJob(board,result.value);if(!result.cached)await saveCache(result.key!,job,result.checkedAt);if(job)jobs.push(job);}
  if(start+batch.length<candidates.length){nextDetail=start+batch.length;nextOffset=offset;moreInCountry=true;}else if(offset+pageLength<totalFound){nextOffset=offset+pageLength;moreInCountry=true;}
 }else if(board.provider==='greenhouse'){
  const roles=searchRoleQueries(p,'en').concat(searchRoleQueries(p,'sv'));
  const candidates=rows.filter((r:Record<string,unknown>)=>r.internal_job_id!==null&&roles.some(role=>contains(String(r.title||''),role))&&!!geographyReason(p,{location:String((r.location as {name?:string})?.name||''),workLocations:employerCountryLocations(r)}));
  const start=Number(cursor.detail)||0,batch=candidates.slice(start,start+Math.max(1,detailLimit));
  for(const row of batch){const id=String(row.id);if(!/^\d+$/.test(id))continue;const detail=await cachedJson(key+':job:'+id,new URL('https://boards-api.greenhouse.io/v1/boards/'+board.board+'/jobs/'+id));const job=detail.cached?detail.value:employerJob(board,detail.value);if(!detail.cached)await saveCache(detail.key!,job,detail.checkedAt);if(job)jobs.push(job);}
  if(start+batch.length<candidates.length){nextDetail=start+batch.length;nextOffset=offset;moreInCountry=true;}else if(offset+pageLength<totalFound){nextOffset=offset+pageLength;moreInCountry=true;}
 }else{jobs=rows;if(offset+pageLength<totalFound){nextOffset=offset+pageLength;moreInCountry=true;}}
 const lastQuery=queryIndex===queries.length-1;
 const nextCountry=checkedCountry&&!broad&&!moreInCountry&&lastQuery?(countryIndex+1)%targets.length:countryIndex;
 const nextQuery=moreInCountry?queryIndex:(queryIndex+1)%queries.length;
 const pendingQueries=(checkedCountry&&!broad?targets.length-countryIndex-1:0)*queries.length+queries.length-queryIndex-1+(moreInCountry?1:0);
 await db.prepare('INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').bind(progress,JSON.stringify({criteria,offset:nextOffset,detail:nextDetail,countryIndex:nextCountry,queryIndex:nextQuery,...(pageIdentity&&nextOffset?{pageIdentity}:{})})).run();
 return {jobs,checkedAt:response.checkedAt,cached:response.cached,partial:pendingQueries>0,checkedCountry:broad?undefined:checkedCountry,checkedCountries:broad?targets:checkedCountry?[checkedCountry]:targets,pendingQueries};
}

async function publicVerification(url:URL){
 let response:Response;try{response=await fetch(url,{headers:{Accept:'application/json'},redirect:'manual',signal:AbortSignal.timeout(18000)});}catch{throw new HttpError(502,'Stillingen kunne ikke kontrolleres nå. Tidligere treff er beholdt.');}
 if(response.status===404||response.status===410)return {removed:true as const};
 if(!response.ok)throw new HttpError(502,'Arbeidsgiverkilden er utilgjengelig. Tidligere treff er beholdt.');
 const text=await response.text();if(text.length>8_000_000)throw new HttpError(502,'Stillingslisten er for stor til å kontrollere nå. Tidligere treff er beholdt.');
 try{return {removed:false as const,data:JSON.parse(text) as unknown};}catch{throw new HttpError(502,'Arbeidsgiverkilden svarte i et ukjent format. Tidligere treff er beholdt.');}
}
export async function verifyEmployerJob(ownerId:string,id:string){
 const db=database(),row=await db.prepare('SELECT data FROM jobs WHERE owner_id=? AND id=?').bind(ownerId,id).first<{data:string}>();
 if(!row)throw new HttpError(404,'Stillingen finnes ikke.');
 const job=JSON.parse(row.data) as Job;if(job.source!=='employer')return job;
 if(job.sourceId?.startsWith('career:')){try{const verified=await verifyCareerJob(ownerId,job);if(!verified)throw new HttpError(410,'Arbeidsgiveren har fjernet denne stillingen.');return verified;}catch(error){if(error instanceof HttpError)throw error;throw new HttpError(502,'Karrieresiden kunne ikke kontrolleres nå. Tidligere treff er beholdt.');}}
 const known=employerBoards.find(b=>job.sourceId?.startsWith(b.provider+':'+b.board+':'))||employerBoardFromUrl(job.applicationUrl||job.url);
 if(known&&employerUsesXml(known))return verifyXmlJob(ownerId,job,known);
 const identity=String(job.sourceId||'').match(/^(smartrecruiters|lever|greenhouse|ashby|recruitee):([a-zA-Z0-9_-]{1,100}):(.+)$/);
 if(!identity)throw new HttpError(502,'Tilgjengeligheten til denne arbeidsgiverkilden kan ikke bekreftes nå.');
 const [,provider,boardName,postingId]=identity;
 const region=[job.url,job.applicationUrl,job.sourceUrl].some(value=>{try{return new URL(value||'').hostname==='jobs.eu.lever.co';}catch{return false;}})?'eu' as const:undefined;
 const board:EmployerBoard={provider:provider as EmployerBoard['provider'],board:boardName,name:job.company,countries:[],careerUrl:job.sourceUrl||job.url,region};
 let url:URL;
 if(provider==='smartrecruiters'||provider==='greenhouse'){
  if(!/^\d{1,100}$/.test(postingId))throw new HttpError(502,'Stillingsidentiteten kunne ikke kontrolleres.');
  url=new URL(provider==='smartrecruiters'?'https://api.smartrecruiters.com/v1/companies/'+boardName+'/postings/'+postingId:'https://boards-api.greenhouse.io/v1/boards/'+boardName+'/jobs/'+postingId);
 }else if(provider==='lever'){
  if(!/^[a-zA-Z0-9_-]{1,100}$/.test(postingId))throw new HttpError(502,'Stillingsidentiteten kunne ikke kontrolleres.');
  url=new URL('https://'+(region==='eu'?'api.eu.lever.co':'api.lever.co')+'/v0/postings/'+boardName+'/'+postingId+'?mode=json');
 }else url=employerFeed(board).url;
 const result=await publicVerification(url);
 let raw:Record<string,unknown>|null=null;
 if(!result.removed){
  const payload=result.data;
  if(!payload||typeof payload!=='object'||Array.isArray(payload))throw new HttpError(502,'Arbeidsgiverkilden svarte i et ukjent format. Tidligere treff er beholdt.');
  const value=payload as Record<string,unknown>;
  if(provider==='ashby'||provider==='recruitee'){
   const rows=value[provider==='ashby'?'jobs':'offers'];
   if(!Array.isArray(rows))throw new HttpError(502,'Arbeidsgiverkilden svarte i et ukjent listeformat. Tidligere treff er beholdt.');
   if(rows.some(entry=>!entry||typeof entry!=='object'||(provider==='ashby'?typeof entry.jobUrl!=='string':!['string','number'].includes(typeof entry.id))))throw new HttpError(502,'Arbeidsgiverkilden svarte med ukjente stillingsidentiteter. Tidligere treff er beholdt.');
   raw=rows.find((entry:Record<string,unknown>)=>provider==='ashby'?entry.jobUrl===postingId:String(entry.id)===postingId)||null;
  }else{if(String(value.id)!==postingId)throw new HttpError(502,'Arbeidsgiveren returnerte en annen stillingsidentitet. Tidligere treff er beholdt.');raw=value;}
 }
 const expiry=raw?Date.parse(String(raw.application_deadline||raw.expiresAt||'')):NaN;
 const closed=!raw||Number.isFinite(expiry)&&expiry<Date.now()||provider==='ashby'&&raw.isListed===false||provider==='recruitee'&&!!raw.status&&raw.status!=='published'||provider==='greenhouse'&&raw.internal_job_id===null||provider==='smartrecruiters'&&!!raw.visibility&&raw.visibility!=='PUBLIC';
 if(closed){
  await db.prepare('UPDATE jobs SET data=? WHERE id=? AND owner_id=?').bind(JSON.stringify({...job,expires:new Date(Date.now()-1000).toISOString()}),id,ownerId).run();
  throw new HttpError(410,'Arbeidsgiveren har fjernet denne stillingen.');
 }
 const next=employerJob(board,raw!);
 if(!next||next.sourceId!==job.sourceId)throw new HttpError(502,'Stillingsopplysningene kunne ikke bekreftes fullstendig. Tidligere treff er beholdt.');
 const verified={...next,id:job.id,reasons:job.reasons,match:job.match};
 await db.prepare('UPDATE jobs SET data=? WHERE id=? AND owner_id=?').bind(JSON.stringify(verified),id,ownerId).run();return verified;
}

async function verifyXmlJob(ownerId:string,job:Job,board:EmployerBoard){
 const prefix=board.provider+':'+board.board+':';if(!job.sourceId?.startsWith(prefix))throw new HttpError(502,'Stillingsidentiteten kunne ikke kontrolleres.');
 const postingId=job.sourceId.slice(prefix.length);let raw:Record<string,unknown>|undefined,complete=false;
 // RSS is paginated. Missing from the first page never means the job is closed.
 for(let page=0;page<(board.provider==='teamtailor'?4:1);page++){
  const url=employerFeed(board).url;if(board.provider==='teamtailor')url.searchParams.set('offset',String(page*50));
  let response:Response;try{response=await fetch(url,{headers:{Accept:'application/xml, application/rss+xml'},redirect:'manual',signal:AbortSignal.timeout(18000)});}catch{throw new HttpError(502,'Stillingen kunne ikke kontrolleres nå. Tidligere treff er beholdt.');}
  // A missing company feed may mean it was disabled, not that every job closed.
  if(!response.ok)throw new HttpError(502,'Arbeidsgiverens stillingsliste er utilgjengelig. Tidligere treff er beholdt.');
  let rows:Record<string,unknown>[];try{rows=parseEmployerXml(board,await publicFeedText(response));}catch{throw new HttpError(502,'Stillingslisten kunne ikke kontrolleres fullstendig. Tidligere treff er beholdt.');}
  if(board.provider==='teamtailor'&&rows.length>50)throw new HttpError(502,'Stillingslisten kunne ikke kontrolleres fullstendig. Tidligere treff er beholdt.');
  raw=rows.find(r=>String(r.id)===postingId);complete=board.provider!=='teamtailor'||rows.length<50;if(raw||complete)break;
 }
 if(!raw&&!complete)throw new HttpError(502,'Flere sider gjenstår før tilgjengeligheten kan bekreftes. Tidligere treff er beholdt.');
 const expiry=Date.parse(String(raw?.close_at||''));if(!raw||Number.isFinite(expiry)&&expiry<Date.now()){
  await database().prepare('UPDATE jobs SET data=? WHERE id=? AND owner_id=?').bind(JSON.stringify({...job,expires:new Date(Date.now()-1000).toISOString()}),job.id,ownerId).run();throw new HttpError(410,'Arbeidsgiveren har fjernet denne stillingen.');
 }
 const next=employerJob(board,raw);if(!next||next.sourceId!==job.sourceId)throw new HttpError(502,'Stillingsopplysningene kunne ikke bekreftes fullstendig. Tidligere treff er beholdt.');
 const verified={...next,id:job.id,reasons:job.reasons,match:job.match};await database().prepare('UPDATE jobs SET data=? WHERE id=? AND owner_id=?').bind(JSON.stringify(verified),job.id,ownerId).run();return verified;
}
