import {env} from 'cloudflare:workers';
import {database,HttpError} from './server';
import {publicFeedText} from './employer-xml';
import {countryCode} from './europe';
import {plainText} from './job-match';
import type {Job} from './model';

// Each country needs its own key AND a verified regional API endpoint/use grant.
// No signup, paid quota increase or activation is performed by this adapter.
export const joobleHosts:Record<string,string>={CH:'ch.jooble.org',DE:'de.jooble.org',GB:'uk.jooble.org',US:'jooble.org',FR:'fr.jooble.org',AE:'ae.jooble.org',SG:'sg.jooble.org'};
export type JoobleAccess={country:string;host:string;key:string};
export function joobleAccess():JoobleAccess[]{
 if(env.JOOBLE_USAGE_APPROVED!=='true')return [];
 try{const rows:unknown=JSON.parse(env.JOOBLE_COUNTRY_ACCESS||'[]');if(!Array.isArray(rows))return [];const seen=new Set<string>();return rows.flatMap(row=>{if(!row||typeof row!=='object'||row.verified!==true||joobleHosts[row.country]!==row.host||typeof row.key!=='string'||!/^[a-zA-Z0-9_-]{8,256}$/.test(row.key)||seen.has(row.country))return [];seen.add(row.country);return [{country:row.country,host:row.host,key:row.key}];});}catch{return [];}
}
async function digest(value:string){const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));return Array.from(new Uint8Array(bytes)).map(b=>b.toString(16).padStart(2,'0')).join('');}
export function joobleJob(raw:Record<string,unknown>,access:JoobleAccess):Job|null{
 const id=typeof raw.id==='number'||typeof raw.id==='string'?String(raw.id):'',title=typeof raw.title==='string'?raw.title.slice(0,250):'',location=typeof raw.location==='string'?raw.location.slice(0,250):'';
 let url:URL;try{url=new URL(String(raw.link));if(url.protocol!=='https:'||url.hostname!==access.host||url.port||url.username||url.password)return null;}catch{return null;}
 const content=plainText(typeof raw.snippet==='string'?raw.snippet.slice(0,24000):'')+'\n\n'+(typeof raw.type==='string'?raw.type.slice(0,150):'');if(!id||id.length>100||!title||content.trim().length<30)return null;
 const explicit=location.split(/[,;]+/).map(v=>countryCode(v.trim())).filter(Boolean);if(explicit.some(c=>c!==access.country))return null;
 const created=Date.parse(String(raw.updated||''));return {id,source:'jooble',sourceId:access.country+':'+id,title,company:typeof raw.company==='string'?raw.company.slice(0,250):'Ikke oppgitt',url:url.href,sourceUrl:url.href,content,location,createdAt:Number.isFinite(created)?new Date(created).toISOString():new Date().toISOString(),workLocations:[{country:access.country,city:location}]};
}
export async function loadJoobleJobs(access:JoobleAccess,role:string,page:number){
 if(!joobleAccess().some(a=>a.country===access.country&&a.host===access.host&&a.key===access.key))throw new HttpError(503,'Jooble er ikke aktivert for dette landet.');
 if(!Number.isInteger(page)||page<1||page>10_000)throw new HttpError(502,'Jooble-siden kunne ikke kontrolleres.');
 const now=Date.now(),db=database(),fingerprint=(await digest(access.key)).slice(0,24),day=new Date(now).toISOString().slice(0,10),tomorrow=new Date(day+'T00:00:00Z').getTime()+86400000;
 const cacheId='jooble-cache:'+fingerprint+':'+await digest(JSON.stringify([access.country,role,page]));const stored=await db.prepare('SELECT data FROM sync_state WHERE id=?').bind(cacheId).first<{data:string}>();const cache=stored?JSON.parse(stored.data):null;
 if(cache&&now-Date.parse(cache.checkedAt)<1800000)return {...cache,cached:true};
 const quota='jooble-quota:'+fingerprint;
 const nextUntil=new Date(tomorrow).toISOString();const deferred=()=>({jobs:[] as Job[],checkedAt:cache?.checkedAt||new Date(now).toISOString(),cached:false,deferredUntil:nextUntil});
 // An atomic reservation counts failed attempts too, shared across every profile.
 const reserved=await db.prepare("INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=json_object('day',?,'used',CASE WHEN json_extract(sync_state.data,'$.day')=? THEN CAST(json_extract(sync_state.data,'$.used') AS INTEGER)+1 ELSE 1 END,'until',0) WHERE (json_extract(sync_state.data,'$.day')<>? OR CAST(json_extract(sync_state.data,'$.used') AS INTEGER)<100) AND COALESCE(json_extract(sync_state.data,'$.until'),0)<=? RETURNING id").bind(quota,JSON.stringify({day,used:1,until:0}),day,day,day,now).first();
 if(!reserved)return deferred();
 let response:Response;
 try{response=await fetch('https://'+access.host+'/api/'+encodeURIComponent(access.key),{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify({keywords:role,location:({CH:'Switzerland',DE:'Germany',GB:'United Kingdom',US:'United States',FR:'France',AE:'United Arab Emirates',SG:'Singapore'} as Record<string,string>)[access.country],page,ResultOnPage:50,companysearch:false}),redirect:'manual',signal:AbortSignal.timeout(18000)});}catch{throw new HttpError(502,'Jooble svarte ikke i tide. Tidligere treff er beholdt.');}
 // Never propagate the request URL or raw provider errors: the key is in its path.
 if(response.status===429){await db.prepare("UPDATE sync_state SET data=json_set(data,'$.until',?) WHERE id=?").bind(tomorrow,quota).run();return deferred();}
 if(!response.ok)throw new HttpError(502,'Jooble svarte med HTTP '+response.status+'. Tidligere treff er beholdt.');
 let payload;try{payload=JSON.parse(await publicFeedText(response));}catch{throw new HttpError(502,'Jooble svarte i et ukjent format. Tidligere treff er beholdt.');}
 if(!payload||!Array.isArray(payload.jobs)||payload.jobs.length>50||!Number.isInteger(payload.totalCount)||payload.totalCount<0||payload.jobs.some((r:unknown)=>!r||typeof r!=='object'))throw new HttpError(502,'Jooble svarte i et ukjent format. Fremdriften er beholdt.');
 if(!payload.jobs.length&&payload.totalCount>(page-1)*50)throw new HttpError(502,'Jooble ga en tom side før siste resultat. Fremdriften er beholdt.');
 const jobs=payload.jobs.map((r:Record<string,unknown>)=>joobleJob(r,access)).filter(Boolean);
 const next={jobs,checkedAt:new Date().toISOString(),...(payload.jobs.length===50&&page*50<payload.totalCount?{nextPage:page+1}:{})};
 await db.prepare('INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').bind(cacheId,JSON.stringify(next)).run();return {...next,cached:false};
}
