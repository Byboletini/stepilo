import {database,HttpError} from './server';
import {employerBoardFromUrl,employerBoardKey,employerBoards,employerFeed,employerJob,employerCountryLocations,employerUsesXml,type EmployerBoard} from './employer-sources';
import {parseEmployerXml} from './employer-xml';
import {countryCode} from './europe';

export type EmployerProposal={id:string;url:string;name:string;status:'connected'|'pending'|'unavailable'|'paused';board?:EmployerBoard;createdAt:string;checkedAt?:string;verifiedAt?:string;publicJobCount?:number;reason?:'unsupported'|'timeout'|'rate_limited'|'not_found'|'invalid_feed'|'upstream'};
const MAX_SOURCES=100;
export function proposalUrl(value:string){
 let url:URL;try{url=new URL(value.trim());}catch{throw new HttpError(400,'Lim inn en gyldig HTTPS-lenke til karrieresiden.');}
 if(url.protocol!=='https:'||url.username||url.password||url.port||url.hostname.length>253||!url.hostname.includes('.')||/^[\d.]+$/.test(url.hostname)||/[:\[\]]/.test(url.hostname)||/(^|\.)(localhost|local|internal|test|invalid)$/.test(url.hostname))throw new HttpError(400,'Lim inn en offentlig HTTPS-lenke uten innloggingsinformasjon.');
 url.search='';url.hash='';return url.href;
}
async function identifier(value:string){const raw=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));return Array.from(new Uint8Array(raw)).map(n=>n.toString(16).padStart(2,'0')).join('');}
export async function employerProposals(ownerId:string):Promise<EmployerProposal[]>{const rows=await database().prepare('SELECT data FROM employer_sources WHERE owner_id=? ORDER BY created_at DESC LIMIT 100').bind(ownerId).all<{data:string}>();return rows.results.map(row=>JSON.parse(row.data));}
export async function savedEmployerBoards(ownerId:string){return (await employerProposals(ownerId)).filter(p=>p.status==='connected'&&p.board).map(p=>p.board!);}
export async function pausedEmployerKeys(ownerId:string){return (await employerProposals(ownerId)).filter(p=>p.status==='paused'&&p.board).map(p=>employerBoardKey(p.board!));}

// Only generated, supported public posting endpoints are fetched. The submitted
// URL is never requested, followed, or used for authentication/application forms.
async function checkBoard(board:EmployerBoard):Promise<{count:number;countries:string[];name:string}|{reason:NonNullable<EmployerProposal['reason']>}>{
 const feed=employerFeed(board);let response:Response;
 const cooldown=await database().prepare('SELECT data FROM sync_state WHERE id=?').bind('source-cooldown:'+feed.url.hostname).first<{data:string}>();if(cooldown&&JSON.parse(cooldown.data).until>Date.now())return {reason:'rate_limited'};
 try{response=await fetch(feed.url,{method:'GET',headers:{Accept:'application/json','User-Agent':'Stepilo/1.0 (+https://gethired-jobbagent.kushtrim-peci.chatgpt.site)'},redirect:'manual',signal:AbortSignal.timeout(12000)});}catch{return {reason:'timeout'};}
 if(response.status===429){const retry=response.headers.get('Retry-After');const seconds=retry&&/^\d+$/.test(retry)?Number(retry):retry?(Date.parse(retry)-Date.now())/1000:600;const until=Date.now()+Math.min(86400,Math.max(60,Number.isFinite(seconds)?seconds:600))*1000;await database().prepare('INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').bind('source-cooldown:'+feed.url.hostname,JSON.stringify({until})).run();}
 if(!response.ok)return {reason:response.status===429?'rate_limited':response.status===404||response.status===410?'not_found':'upstream'};
 const reader=response.body?.getReader();if(!reader)return {reason:'invalid_feed'};
 const chunks:Uint8Array[]=[];let size=0;
 try{while(true){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>8000000){await reader.cancel();return {reason:'invalid_feed'};}chunks.push(value);}}catch{return {reason:'upstream'};}
 const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
 if(employerUsesXml(board)){
  try{const rows=parseEmployerXml(board,new TextDecoder('utf-8',{fatal:true}).decode(bytes));const jobs=rows.map(r=>employerJob(board,r)).filter(Boolean);return {count:rows.filter(r=>!r.openApplication).length,countries:[...new Set(jobs.flatMap(j=>j?.workLocations?.map(l=>l.country||'')||[]).filter(Boolean))],name:board.name};}catch{return {reason:'invalid_feed'};}
 }
 let raw:Record<string,unknown>;try{raw=JSON.parse(new TextDecoder().decode(bytes));}catch{return {reason:'invalid_feed'};}
 const rows:unknown=board.provider==='lever'?raw:raw?.[feed.field];if(!Array.isArray(rows))return {reason:'invalid_feed'};
 const records=rows.filter((r):r is Record<string,unknown>=>!!r&&typeof r==='object'&&!Array.isArray(r));
 const published=records.filter(r=>board.provider==='ashby'?r.isListed===true:board.provider==='greenhouse'?r.internal_job_id!==null:board.provider==='smartrecruiters'?!r.visibility||r.visibility==='PUBLIC':board.provider==='recruitee'?!r.status||r.status==='published':true);
 if(records.length!==rows.length||published.some(r=>typeof (r[board.provider==='smartrecruiters'?'name':board.provider==='lever'?'text':'title'])!=='string'))return {reason:'invalid_feed'};
 const countries=[...new Set(published.slice(0,100).flatMap(r=>board.provider==='greenhouse'?employerCountryLocations(r).map(l=>l.country):board.provider==='smartrecruiters'?[countryCode(String((r.location as {country?:string})?.country||''))]:employerJob(board,r)?.workLocations?.map(l=>l.country||'')||[]).filter(Boolean))];
 const company=published.find(r=>r.company&&typeof r.company==='object')?.company as {name?:unknown}|undefined;
 return {count:published.length,countries,name:typeof company?.name==='string'?company.name.slice(0,150):board.name};
}
export async function proposeEmployer(ownerId:string,value:string){
 const url=proposalUrl(value);const board=employerBoardFromUrl(url);const builtin=board&&employerBoards.find(b=>employerBoardKey(b)===employerBoardKey(board));
 if(builtin)return {alreadyConnected:true,name:builtin.name};
 const id=await identifier(board?employerBoardKey(board):url);const db=database();const row=await db.prepare('SELECT data FROM employer_sources WHERE owner_id=? AND id=?').bind(ownerId,id).first<{data:string}>();const old:EmployerProposal|undefined=row?JSON.parse(row.data):undefined;
 if(!old){const count=await db.prepare('SELECT COUNT(*) AS n FROM employer_sources WHERE owner_id=?').bind(ownerId).first<{n:number}>();if((count?.n||0)>=MAX_SOURCES)throw new HttpError(400,'Du har nådd grensen på 100 arbeidsgiverforslag. Fjern et forslag før du legger til flere.');}
 // Persisted short reservation bounds repeated clicks and upstream requests.
 const now=new Date().toISOString();const lock=await db.prepare("INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data WHERE json_extract(sync_state.data,'$.until')<?").bind('employer-check:'+ownerId,JSON.stringify({until:Date.now()+15000}),Date.now()).run();
 if(!lock.meta.changes)throw new HttpError(429,'Vent litt før du kontrollerer en ny arbeidsgiver.');
 let proposal:EmployerProposal={id,url:board?.careerUrl||url,name:board?.name||new URL(url).hostname,status:'pending',createdAt:old?.createdAt||now,reason:'unsupported'};
 if(board){const result=await checkBoard(board);if('reason'in result){proposal={...proposal,...(old?.board?old:{}),checkedAt:now,reason:result.reason,status:old?.status==='connected'?'connected':old?.status==='paused'?'paused':'unavailable'};}else{const verifiedBoard={...board,name:result.name,countries:result.countries,verifiedAt:now};proposal={...proposal,status:'connected',board:verifiedBoard,name:result.name,reason:undefined,checkedAt:now,verifiedAt:now,publicJobCount:result.count};}}
 await db.prepare('INSERT INTO employer_sources (id,owner_id,data,created_at) VALUES (?,?,?,?) ON CONFLICT(owner_id,id) DO UPDATE SET data=excluded.data').bind(id,ownerId,JSON.stringify(proposal),proposal.createdAt).run();
 return {alreadyConnected:false,proposal};
}
export async function removeEmployerProposal(ownerId:string,id:string){const db=database();const row=await db.prepare('SELECT data FROM employer_sources WHERE owner_id=? AND id=?').bind(ownerId,id).first<{data:string}>();const old:EmployerProposal|undefined=row?JSON.parse(row.data):undefined;if(old?.board){await db.prepare('UPDATE employer_sources SET data=? WHERE owner_id=? AND id=?').bind(JSON.stringify({...old,status:'paused'}),ownerId,id).run();return {paused:true};}await db.prepare('DELETE FROM employer_sources WHERE owner_id=? AND id=?').bind(ownerId,id).run();return {removed:true};}
