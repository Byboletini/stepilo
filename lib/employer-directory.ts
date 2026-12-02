import {database} from './server';
import {careerUrl,readLimited,DISCOVERY_AGENT,CareerReadError} from './career-fetch';
import {employerSectors,type EmployerSector} from './employer-discovery-plan';
export type DirectoryEmployer={id:string;name:string;country:string;sector:EmployerSector;website:string;sourceUrl:string;discoveredAt:string};
const endpoint='https://query-next.wikidata.org/sparql';
export function employerDirectoryQuery(country:string,sector:EmployerSector,after=''){
 if(!/^[A-Z]{2}$/.test(country)||!(sector in employerSectors)||after&&!/^http:\/\/www\.wikidata\.org\/entity\/Q\d+$/.test(after))throw new Error('Invalid directory criteria');
 const spec=employerSectors[sector],kinds=spec.classes.map(q=>'wd:'+q).join(' '),category='industries'in spec?`{VALUES ?kind {${kinds}} ?employer wdt:P31/wdt:P279* ?kind} UNION {?employer wdt:P452 wd:${spec.industries[0]}}`:`VALUES ?kind {${kinds}} ?employer wdt:P31/wdt:P279* ?kind.`;
 return `PREFIX wd: <http://www.wikidata.org/entity/>\nPREFIX wdt: <http://www.wikidata.org/prop/direct/>\nPREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>\nSELECT ?employer ?website ?label WHERE { {SELECT DISTINCT ?employer WHERE { ?country wdt:P297 "${country}". {{?employer wdt:P17 ?country} UNION {?employer wdt:P159/wdt:P17 ?country} UNION {?employer wdt:P159 ?country}} {${category}} ?employer wdt:P856 ?knownWebsite. FILTER NOT EXISTS {?employer wdt:P576 ?dissolved} ${after?`FILTER(STR(?employer)>"${after}")`:''} } ORDER BY STR(?employer) LIMIT 20} ?employer wdt:P856 ?website. OPTIONAL {?employer rdfs:label ?label. FILTER(LANG(?label)="en")} } ORDER BY STR(?employer) STR(?website)`;
}
export async function refreshEmployerDirectory(country:string,sector:EmployerSector){
 const db=database(),id='employer-directory:'+country+':'+sector,row=await db.prepare('SELECT data FROM sync_state WHERE id=?').bind(id).first<{data:string}>(),old=row?JSON.parse(row.data):{};
 if(old.nextAt>Date.now())return {pending:!!old.after,checkedAt:old.checkedAt||null,added:0};
 const token=crypto.randomUUID(),lock='employer-directory:lock';const acquired=await db.prepare("INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data WHERE CAST(json_extract(sync_state.data,'$.until') AS INTEGER)<=? RETURNING id").bind(lock,JSON.stringify({until:Date.now()+60000,token}),Date.now()).first();if(!acquired)return {pending:true,checkedAt:old.checkedAt||null,added:0};
 try{
  const url=new URL(endpoint);url.searchParams.set('query',employerDirectoryQuery(country,sector,old.after||''));url.searchParams.set('format','json');let r:Response;try{r=await fetch(url,{headers:{Accept:'application/sparql-results+json','User-Agent':DISCOVERY_AGENT},redirect:'manual',signal:AbortSignal.timeout(12000)});}catch{throw new CareerReadError('unavailable');}
  if(!r.ok)throw new CareerReadError(r.status===429?'limit':'unavailable');let payload;try{payload=JSON.parse(await readLimited(r,1_000_000));}catch{throw new CareerReadError('format');}
  const rows=payload?.results?.bindings;if(!Array.isArray(rows)||rows.length>200||rows.some(v=>!/^http:\/\/www\.wikidata\.org\/entity\/Q\d+$/.test(v?.employer?.value||'')||typeof v?.website?.value!=='string'))throw new CareerReadError('format');
  const groups=new Map<string,typeof rows>();for(const r of rows){const key=r.employer.value;if(old.after&&key<=old.after)throw new CareerReadError('format');groups.set(key,[...(groups.get(key)||[]),r]);}if(groups.size>20)throw new CareerReadError('format');
  const statements:D1PreparedStatement[]=[];const checkedAt=new Date().toISOString();for(const [entity,values] of groups){const sites=[...new Set<string>(values.map(v=>careerUrl(v.website.value)).filter((v):v is string=>!!v))].sort((a,b)=>Number(new URL(b).hostname.endsWith('.'+country.toLowerCase()))-Number(new URL(a).hostname.endsWith('.'+country.toLowerCase())));if(!sites.length)continue;const lead:DirectoryEmployer={id:country+':'+sector+':'+entity.split('/').at(-1),name:String(values.find(v=>v.label?.value)?.label?.value||new URL(sites[0]).hostname).slice(0,200),country,sector,website:sites[0],sourceUrl:entity.replace('http:','https:'),discoveredAt:checkedAt};
   statements.push(db.prepare('INSERT INTO employer_directory (id,country,sector,website,data,updated_at) VALUES (?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET website=excluded.website,data=excluded.data,updated_at=excluded.updated_at').bind(lead.id,country,sector,lead.website,JSON.stringify(lead),checkedAt));
  }
  const after=groups.size===20?[...groups.keys()].sort().at(-1):undefined;
  await db.batch([...statements,db.prepare('INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').bind(id,JSON.stringify({after,checkedAt,nextAt:Date.now()+(after?0:86400000)}))]);
  return {added:statements.length,pending:!!after,checkedAt};
 }catch(error){await db.prepare('INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').bind(id,JSON.stringify({...old,nextAt:Date.now()+3600000,error:error instanceof CareerReadError?error.reason:'unavailable'})).run();throw error;}
 finally{await db.prepare("DELETE FROM sync_state WHERE id=? AND json_extract(data,'$.token')=?").bind(lock,token).run();}
}
