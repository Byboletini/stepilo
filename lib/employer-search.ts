import {database,HttpError} from './server';
import {employerFeed,employerJob,employerCountryLocations,type EmployerBoard} from './employer-sources';
import {contains} from './job-match';
import {geographyReason} from './geography';
import {searchRoleQueries} from './roles';
import {selectedCountryCodes} from './europe';
import type {Profile,Job} from './model';
async function cachedJson(key:string,url:URL,ttl=1800000){
 const db=database();const saved=await db.prepare('SELECT data FROM sync_state WHERE id=?').bind('career-cache:'+key).first<{data:string}>();const old=saved?JSON.parse(saved.data):null;if(old&&Date.now()-Date.parse(old.checkedAt)<ttl)return {...old,cached:true};
 const cooldown=await db.prepare('SELECT data FROM sync_state WHERE id=?').bind('source-cooldown:'+url.hostname).first<{data:string}>();if(cooldown&&JSON.parse(cooldown.data).until>Date.now())throw new HttpError(503,'Arbeidsgiverkilden har en forespørselspause. Tidligere treff er beholdt.');
 let r:Response;try{r=await fetch(url,{headers:{Accept:'application/json','User-Agent':'Stepilo/1.0 (+https://gethired-jobbagent.kushtrim-peci.chatgpt.site)'},redirect:'manual',signal:AbortSignal.timeout(18000)});}catch{throw new HttpError(502,'Arbeidsgiverkilden svarte ikke i tide.');}
 if(r.status===429){const retry=Number(r.headers.get('Retry-After'));await db.prepare('INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').bind('source-cooldown:'+url.hostname,JSON.stringify({until:Date.now()+Math.min(86400,Math.max(60,Number.isFinite(retry)?retry:600))*1000})).run();}
 if(!r.ok)throw new HttpError(502,'Arbeidsgiverkilden svarte med HTTP '+r.status+'. Tidligere treff er beholdt.');const raw=await r.text();if(raw.length>8000000)throw new HttpError(502,'Stillingslisten er for stor for denne kjøringen.');let value;try{value=JSON.parse(raw);if(Array.isArray(value))value={postings:value};}catch{throw new HttpError(502,'Arbeidsgiverkilden svarte i et ukjent format.');}
 // Cache parsed job data only; source payloads can contain recruiter contact data.
 return {value,checkedAt:new Date().toISOString(),cached:false,key:'career-cache:'+key};
}
async function saveCache(id:string,value:unknown,checkedAt:string){await database().prepare('INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').bind(id,JSON.stringify({value,checkedAt})).run();}
export async function loadEmployerJobs(board:EmployerBoard,p:Profile,ownerId:string,detailLimit=6){
 const db=database();const key='v3:'+board.provider+':'+(board.region==='eu'?'eu:':'')+board.board;const selected=selectedCountryCodes(p);const countries=board.scope==='international'?selected:selected.filter(c=>board.countries.includes(c));const targets=countries.length?countries:selected;
 // Broad searches scan a single paginated public inventory across all selected
 // countries. Fifty independent country cursors made empty markets delay real jobs.
 const broad=board.provider==='smartrecruiters'&&targets.length>=5;
 const progress='career-progress:'+ownerId+':'+key+(broad?':global-v1':'');const row=await db.prepare('SELECT data FROM sync_state WHERE id=?').bind(progress).first<{data:string}>();const old=row?JSON.parse(row.data):{};
 const criteria=JSON.stringify([p.preferences.roles,p.preferences.areas,targets,p.preferences.locations,p.preferences.geography,p.preferences.workplace,p.preferences.employment]);const cursor=old.criteria===criteria?old:{};const offset=Number(cursor.offset)||0;const countryIndex=board.provider==='smartrecruiters'?(Number(cursor.countryIndex)||0)%targets.length:0;const checkedCountry=board.provider==='smartrecruiters'?targets[countryIndex]:undefined;
 const feed=employerFeed(board);if(board.provider==='smartrecruiters'){if(checkedCountry&&!broad)feed.url.searchParams.set('country',checkedCountry.toLowerCase());feed.url.searchParams.set('offset',String(offset));}
 if(board.provider==='lever')feed.url.searchParams.set('skip',String(offset));
 const response=await cachedJson(key+':'+(broad?'global':checkedCountry||'all')+':'+offset,feed.url);let rows=response.value[feed.field];if(!Array.isArray(rows))throw new HttpError(502,'Arbeidsgiverens stillingsliste har et ukjent format.');
 let pageLength:number,totalFound:number;
 if(!response.cached){totalFound=board.provider==='smartrecruiters'?Number(response.value.totalFound):board.provider==='lever'?offset+rows.length+(rows.length===50?1:0):rows.length;rows=board.provider==='smartrecruiters'?rows.slice(0,100):board.provider==='lever'?rows.slice(0,50):rows.slice(offset,offset+50);pageLength=rows.length;
  if(!pageLength&&totalFound>offset)throw new HttpError(502,'Arbeidsgiverkilden ga en tom side før siste resultat. Fremdriften er beholdt.');
  if(board.provider==='smartrecruiters')rows=rows.map((r:Record<string,unknown>)=>Object.fromEntries(['id','name','company','location','releasedDate','visibility','typeOfEmployment','department','function'].map(k=>[k,r[k]])));else if(board.provider==='greenhouse')rows=rows.map((r:Record<string,unknown>)=>Object.fromEntries(['id','title','location','offices','departments','absolute_url','internal_job_id','updated_at'].map(k=>[k,r[k]])));else rows=rows.map((r:Record<string,unknown>)=>employerJob(board,r)).filter(Boolean);
  await saveCache(response.key!,{[feed.field]:rows,totalFound,pageLength},response.checkedAt);
 }else{pageLength=Number(response.value.pageLength)||0;totalFound=Number(response.value.totalFound)||0;}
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
 const nextCountry=checkedCountry&&!broad&&!moreInCountry?(countryIndex+1)%targets.length:countryIndex;const pendingCountries=checkedCountry&&!broad?targets.length-countryIndex-1:0;const partial=moreInCountry||pendingCountries>0;
 await db.prepare('INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').bind(progress,JSON.stringify({criteria,offset:nextOffset,detail:nextDetail,countryIndex:nextCountry})).run();
 return {jobs,checkedAt:response.checkedAt,cached:response.cached,partial,checkedCountry:broad?undefined:checkedCountry,checkedCountries:broad?targets:checkedCountry?[checkedCountry]:targets,pendingQueries:pendingCountries+(moreInCountry?1:0)};
}

export async function verifyEmployerJob(ownerId:string,id:string){
 const row=await database().prepare('SELECT data FROM jobs WHERE owner_id=? AND id=?').bind(ownerId,id).first<{data:string}>();if(!row)throw new HttpError(404,'Stillingen finnes ikke.');const job=JSON.parse(row.data);if(job.source!=='employer')return job;const match=String(job.sourceId||'').match(/^smartrecruiters:([a-zA-Z0-9_-]{1,100}):(\d+)$/);if(!match)return job;
 let response:Response;try{response=await fetch('https://api.smartrecruiters.com/v1/companies/'+match[1]+'/postings/'+match[2],{headers:{Accept:'application/json'},redirect:'manual',signal:AbortSignal.timeout(18000)});}catch{throw new HttpError(502,'Stillingen kunne ikke kontrolleres nå. Tidligere treff er beholdt.');}
 if(response.status===404||response.status===410){job.expires=new Date(Date.now()-1000).toISOString();await database().prepare('UPDATE jobs SET data=? WHERE id=? AND owner_id=?').bind(JSON.stringify(job),id,ownerId).run();throw new HttpError(410,'Arbeidsgiveren har fjernet denne stillingen.');}if(!response.ok)throw new HttpError(502,'Arbeidsgiverkilden er utilgjengelig. Tidligere treff er beholdt.');const next=employerJob({provider:'smartrecruiters',board:match[1],name:job.company,countries:[],careerUrl:job.sourceUrl},await response.json() as Record<string,unknown>);if(!next)throw new HttpError(410,'Stillingen er ikke lenger tilgjengelig som offentlig annonse.');const result={...next,id:job.id,reasons:job.reasons,match:job.match};await database().prepare('UPDATE jobs SET data=? WHERE id=? AND owner_id=?').bind(JSON.stringify(result),id,ownerId).run();return result;
}
