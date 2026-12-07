import {database,HttpError} from './server';
import {employerBoards,type EmployerBoard} from './employer-sources';
import {countryCode,availableCountries} from './europe';
import {plainText} from './job-match';
import seedData from './world-catalog-seed.json';
import type {WorldCatalogJob,WorldCatalogCountry,WorldCatalogSummary} from './world-catalog-types';

const DAY=86400000,MAX_AGE=7*DAY,JOBS_PER_COUNTRY=6;
const stateKey='world-catalog:progress';
const registered=new Map(employerBoards.filter(b=>b.provider==='smartrecruiters').map(b=>[b.board,b]));
const safeText=(value:unknown,max:number)=>typeof value==='string'?value.slice(0,max).trim():'';
const validDate=(value:unknown)=>typeof value==='string'&&Number.isFinite(Date.parse(value))?new Date(value).toISOString():'';
const rec=(value:unknown)=>value&&typeof value==='object'?value as Record<string,unknown>:{};
export function validatedWorldJob(value:unknown,code:string):WorldCatalogJob|null{
 const v=rec(value),postingId=safeText(v.postingId,100),board=safeText(v.board,100),checkedAt=validDate(v.checkedAt);
 if(v.provider!=='smartrecruiters'||!registered.has(board)||!/^\d{1,100}$/.test(postingId)||countryCode(String(v.country||''))!==code||!checkedAt||Date.parse(checkedAt)>Date.now()+300000||Date.now()-Date.parse(checkedAt)>MAX_AGE)return null;
 let url:URL;try{url=new URL(String(v.url));}catch{return null;}
 if(url.protocol!=='https:'||url.hostname!=='jobs.smartrecruiters.com'||url.port||url.username||url.password||(url.pathname.split('/')[1]!==board||!new RegExp('^'+postingId+'(?:-|$)').test(url.pathname.split('/')[2]||'')))return null;
 const title=safeText(v.title,250),company=safeText(v.company,250);if(!title||!company)return null;
 return {id:'smartrecruiters:'+board+':'+postingId,postingId,provider:'smartrecruiters',board,title,company,country:code,city:safeText(v.city,200),url:url.href,publishedAt:validDate(v.publishedAt)||undefined,checkedAt,excerpt:safeText(v.excerpt,700),employmentType:safeText(v.employmentType,100)};
}
function countrySnapshot(value:unknown):WorldCatalogCountry|null{
 const v=rec(value),code=countryCode(String(v.code||''));if(!code||!Array.isArray(v.jobs))return null;
 const jobs=[...new Map(v.jobs.map(j=>validatedWorldJob(j,code)).filter((j):j is WorldCatalogJob=>!!j).map(j=>[j.id,j])).values()].slice(0,12);
 const checkedAt=jobs.length?jobs.map(j=>j.checkedAt).sort()[0]:validDate(v.checkedAt);return checkedAt?{code,jobs,checkedAt}:null;
}
function seedCountries(){return (seedData.countries as unknown[]).map(countrySnapshot).filter((c):c is WorldCatalogCountry=>!!c&&c.jobs.length>0);}
async function storedCountries(){const rows=await database().prepare('SELECT country,data,checked_at,last_error FROM world_catalog ORDER BY country').all<{country:string;data:string;checked_at:string;last_error:string|null}>();const values=new Map<string,{value:WorldCatalogCountry;error?:string}>();
 for(const seed of seedCountries())values.set(seed.code,{value:seed});
 for(const row of rows.results){try{const value=countrySnapshot(JSON.parse(row.data));if(value&&(!values.has(row.country)||row.checked_at>=values.get(row.country)!.value.checkedAt))values.set(row.country,{value,error:row.last_error||undefined});}catch{}}
 return values;
}
export async function worldCatalog(country=''){
 const values=await storedCountries();const countries=availableCountries.map(c=>{const entry=values.get(c.code),value=entry?.value;return {code:c.code,count:value?.jobs.length||0,checkedAt:value?.checkedAt||null,stale:!value||Date.now()-Date.parse(value.checkedAt)>2*DAY,...(entry?.error?{error:entry.error}:{})};});
 const dates=countries.flatMap(c=>c.checkedAt?[c.checkedAt]:[]).sort();const summary:WorldCatalogSummary={countries,countriesWithJobs:countries.filter(c=>c.count>0).length,totalJobs:countries.reduce((n,c)=>n+c.count,0),targetCountries:55,checkedAt:dates[0]||null};
 return {summary,country,jobs:values.get(country)?.value.jobs||[]};
}
export async function worldCatalogJobSample(countries: readonly string[], limit: number) {
 const values = await storedCountries();
 const lists = countries.map(code => values.get(code)?.value.jobs ?? []);
 const jobs = new Map<string, WorldCatalogJob>();
 const maxPerCountry = Math.max(0, ...lists.map(list => list.length));
 for (let index = 0; index < maxPerCountry && jobs.size < limit; index++) {
  for (const list of lists) {
   const job = list[index];
   if (job && !jobs.has(job.id)) jobs.set(job.id, job);
   if (jobs.size >= limit) break;
  }
 }
 return [...jobs.values()];
}
async function writeCountries(countries:WorldCatalogCountry[]){
 for(let n=0;n<countries.length;n+=10){const group=countries.slice(n,n+10),sql='INSERT INTO world_catalog (country,data,checked_at,job_count,last_error) VALUES '+group.map(()=>'(?,?,?,?,NULL)').join(',')+' ON CONFLICT(country) DO UPDATE SET data=excluded.data,checked_at=excluded.checked_at,job_count=excluded.job_count,last_error=NULL WHERE world_catalog.checked_at<=excluded.checked_at';
 await database().prepare(sql).bind(...group.flatMap(c=>[c.code,JSON.stringify(c),c.checkedAt,c.jobs.length])).run();}
}
export async function bootstrapWorldCatalog(){const countries=seedCountries();if(countries.length)await writeCountries(countries);return (await worldCatalog()).summary;}
async function sourceJson(board:EmployerBoard,postingId?:string,code?:string){
 const url=new URL('https://api.smartrecruiters.com/v1/companies/'+board.board+'/postings'+(postingId?'/'+postingId:''));if(!postingId){url.searchParams.set('country',code!.toLowerCase());url.searchParams.set('limit','20');url.searchParams.set('destination','PUBLIC');}
 const saved=await database().prepare('SELECT data FROM sync_state WHERE id=?').bind('source-cooldown:'+url.hostname).first<{data:string}>();if(saved&&JSON.parse(saved.data).until>Date.now())throw new HttpError(503,'Arbeidsgiverkilden har en midlertidig forespørselspause.');
 let response:Response;try{response=await fetch(url,{headers:{Accept:'application/json','User-Agent':'Hirlo/1.0 (+https://gethired-jobbagent.kushtrim-peci.chatgpt.site)'},redirect:'manual',signal:AbortSignal.timeout(10000)});}catch{throw new HttpError(502,'Arbeidsgiverkilden svarte ikke i tide.');}
 if(response.status===404||response.status===410)return null;
 if(response.status===429){const retry=response.headers.get('Retry-After'),delay=retry&&/^\d+$/.test(retry)?Number(retry)*1000:retry?Date.parse(retry)-Date.now():60000;await database().prepare('INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').bind('source-cooldown:'+url.hostname,JSON.stringify({until:Date.now()+Math.min(DAY,Math.max(60000,Number.isFinite(delay)?delay:60000))})).run();}
 if(!response.ok)throw new HttpError(502,'Arbeidsgiverkilden er midlertidig utilgjengelig.');
 const text=await response.text();if(text.length>2_000_000)throw new HttpError(502,'Arbeidsgiverkilden returnerte for mye data.');try{return rec(JSON.parse(text));}catch{throw new HttpError(502,'Arbeidsgiverkilden svarte i et ukjent format.');}
}
export function worldJobFromPosting(board:EmployerBoard,raw:Record<string,unknown>,code:string,previous?:WorldCatalogJob):WorldCatalogJob|null{
 const location=rec(raw.location),id=String(raw.id||''),expires=Date.parse(String(raw.unpublishOn||''));if(raw.visibility!=='PUBLIC'||location.remote===true||countryCode(String(location.country||''))!==code||Number.isFinite(expires)&&expires<=Date.now())return null;
 for(const value of Array.isArray(raw.customField)?raw.customField:[]){const field=rec(value);if(/^(working country|country of work|arbeidsland)$/i.test(String(field.fieldLabel||''))){const actual=countryCode(String(field.valueLabel||''));if(actual&&actual!==code)return null;}}
 const sections=rec(rec(raw.jobAd).sections);const excerpt=plainText(Object.values(sections).map(v=>String(rec(v).text||'')).join('\n')).replace(/\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b/gi,'').slice(0,700);
 return validatedWorldJob({provider:'smartrecruiters',postingId:id,board:board.board,title:raw.name,company:rec(raw.company).name||board.name,country:code,city:location.city,url:raw.postingUrl||(previous?.postingId===id?previous.url:undefined)||'https://jobs.smartrecruiters.com/'+board.board+'/'+id,publishedAt:raw.releasedDate,checkedAt:new Date().toISOString(),excerpt:excerpt||previous?.excerpt||'',employmentType:rec(raw.typeOfEmployment).label||previous?.employmentType||''},code);
}
export async function refreshWorldCountry(country:WorldCatalogCountry):Promise<WorldCatalogCountry>{
 const witness=(seedData.countries as {code:string;jobs:{board:string}[]}[]).find(c=>c.code===country.code);
 const boards=[...new Set([...country.jobs,...(witness?.jobs||[])].map(j=>j.board).concat(
  [...registered.values()].filter(board=>board.countries.includes(country.code)).map(board=>board.board)
 ))].map(id=>registered.get(id)).filter((board):board is EmployerBoard=>!!board).slice(0,3);
 const jobs:WorldCatalogJob[]=[];
 let successful=0,failure:unknown;
 for(const board of boards){
  try{
   const result=await sourceJson(board,undefined,country.code);
   if(!result||!Array.isArray(result.content)||result.content.some(value=>{
    const row=rec(value);
    return !/^\d{1,100}$/.test(String(row.id))||typeof row.visibility!=='string'||!countryCode(String(rec(row.location).country||''));
   }))throw new HttpError(502,'Arbeidsgiverkilden svarte i et ukjent format.');
   successful++;
   for(const value of result.content){
    const raw=rec(value);
    const previous=country.jobs.find(j=>j.board===board.board&&j.postingId===String(raw.id));
    const job=worldJobFromPosting(board,raw,country.code,previous);
    if(job&&!jobs.some(existing=>existing.id===job.id))jobs.push(job);
    if(jobs.length>=JOBS_PER_COUNTRY)break;
   }
   if(jobs.length>=JOBS_PER_COUNTRY)break;
  }catch(error){failure??=error;}
 }
 if(!successful||!jobs.length&&failure)throw failure||new HttpError(502,'Ingen verifisert arbeidsgiverkilde svarte.');
 return {code:country.code,checkedAt:new Date().toISOString(),jobs};
}

export async function refreshWorldCatalog(budgetMs=25000,maxCountries=Infinity){
 const db=database(),token=crypto.randomUUID(),lock='world-catalog:lock';const acquired=await db.prepare('INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data WHERE CAST(json_extract(sync_state.data,\'$.until\') AS INTEGER)<? RETURNING id').bind(lock,JSON.stringify({token,until:Date.now()+120000}),Date.now()).first();if(!acquired)throw new HttpError(409,'Verdensutvalget oppdateres allerede.');
 try{const saved=await storedCountries();const countries=(seedData.countries as {code:string}[]).map(c=>saved.get(c.code)?.value||{code:c.code,checkedAt:'1970-01-01T00:00:00.000Z',jobs:[]});const state=await db.prepare('SELECT data FROM sync_state WHERE id=?').bind(stateKey).first<{data:string}>();let offset=state?Number(JSON.parse(state.data).offset)||0:0;if(offset>=countries.length)offset=0;const start=Date.now();let checked=0,failed=0;
  while(checked+failed<Math.min(countries.length,maxCountries)&&Date.now()-start<budgetMs){const index=offset%countries.length,group=countries.slice(index,Math.min(index+2,countries.length,index+maxCountries-checked-failed));if(!group.length)break;
   const results=await Promise.allSettled(group.map(refreshWorldCountry));for(let i=0;i<results.length;i++){const r=results[i];if(r.status==='fulfilled'){await writeCountries([r.value]);checked++;}else{failed++;await db.prepare('UPDATE world_catalog SET last_error=? WHERE country=?').bind('Kilden kunne ikke kontrolleres nå. Sist kontrollerte annonser er beholdt.',group[i].code).run();}}
   offset+=group.length;await db.prepare('INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').bind(stateKey,JSON.stringify({offset:offset%countries.length,lastChecked:new Date().toISOString(),checked,failed})).run();if(offset>=countries.length)break;
  }
  return {checked,failed,remaining:Math.max(0,countries.length-offset),summary:(await worldCatalog()).summary};
 }finally{await db.prepare('DELETE FROM sync_state WHERE id=? AND json_extract(data,\'$.token\')=?').bind(lock,token).run();}
}
export async function openWorldJob(code:string,id:string){
 const selected=(await storedCountries()).get(code)?.value,job=selected?.jobs.find(j=>j.id===id);if(!selected||!job)throw new HttpError(404,'Annonsen finnes ikke i verdensutvalget.');
 const board=registered.get(job.board)!;const raw=await sourceJson(board,job.postingId);if(raw&&(String(raw.id)!==job.postingId||typeof raw.name!=='string'||!raw.name.trim()||typeof raw.visibility!=='string'||!countryCode(String(rec(raw.location).country||''))))throw new HttpError(502,'Arbeidsgiverkilden svarte i et ukjent format.');const fresh=raw?worldJobFromPosting(board,raw,code):null;
 if(raw&&raw.visibility==='PUBLIC'&&rec(raw.location).remote!==true&&countryCode(String(rec(raw.location).country||''))===code&&!fresh)throw new HttpError(502,'Arbeidsgiverkilden svarte i et ukjent format.');
 if(!fresh){await writeCountries([{...selected,checkedAt:new Date().toISOString(),jobs:selected.jobs.filter(j=>j.id!==id)}]);throw new HttpError(410,'Annonsen er avsluttet eller har endret arbeidsland.');}
 return fresh.url;
}

export async function worldCatalogMaintenance(){try{return await refreshWorldCatalog(25000,4);}catch{return {error:'Verdensutvalget kunne ikke oppdateres nå. Lagrede annonser er beholdt.'};}}
