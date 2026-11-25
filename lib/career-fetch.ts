import ipaddr from 'ipaddr.js';
import {database} from './server';
export const DISCOVERY_AGENT='StepiloBot/1.0 (+https://gethired-jobbagent.kushtrim-peci.chatgpt.site)';
export class CareerReadError extends Error {constructor(public reason:'blocked'|'unavailable'|'format'|'limit'|'unsafe',public retryAt?:string){super(reason);}}
export function careerUrl(value:string,base?:string){
 try{if(value.length>2000)return null;const u=new URL(value,base);if(u.protocol==='http:')u.protocol='https:';if(u.protocol!=='https:'||u.port||u.username||u.password||u.hostname.length>253||/(^|\.)(linkedin\.com|indeed\.com|finn\.no|stepstone\.de|jobindex\.dk|seek\.com|seek\.com\.au|jobs\.ch|jobup\.ch)$/.test(u.hostname)||!u.hostname.includes('.')||ipaddr.isValid(u.hostname.replace(/^\[|\]$/g,''))||/(^|\.)(localhost|local|internal|test|invalid|onion|home|lan)$/.test(u.hostname)||/\b(log(in|out)|sign(in|up)|oauth|password|register|bewerben|apply)\b/i.test(u.pathname))return null;u.hash='';for(const k of [...u.searchParams.keys()]){if(/^(utm_|ref$|source$|oga$)/i.test(k))u.searchParams.delete(k);else if(/token|key|code|session|email|password|secret|auth/i.test(k))return null;}return u.href.length<=2000?u.href:null;}catch{return null;}
}
export async function readLimited(response:Response,limit=1_500_000){const reader=response.body?.getReader();if(!reader)throw new CareerReadError('format');const decoder=new TextDecoder('utf-8',{fatal:true});let result='',size=0;try{while(true){const r=await reader.read();if(r.done)break;size+=r.value.length;if(size>limit)throw new CareerReadError('limit');result+=decoder.decode(r.value,{stream:true});}return result+decoder.decode();}catch(e){await reader.cancel().catch(()=>{});throw e;}}
async function state<T>(id:string){const r=await database().prepare('SELECT data FROM sync_state WHERE id=?').bind(id).first<{data:string}>();return r?JSON.parse(r.data) as T:null;}
async function save(id:string,data:unknown){await database().prepare('INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').bind(id,JSON.stringify(data)).run();}
export function publicIp(value:string){try{return ipaddr.process(value).range()==='unicast';}catch{return false;}}
async function publicDns(host:string){
 const id='career-dns:'+host,cached=await state<{until:number}>(id);if(cached&&cached.until>Date.now())return;
 const replies=await Promise.all(['A','AAAA'].map(async type=>{const u=new URL('https://cloudflare-dns.com/dns-query');u.searchParams.set('name',host);u.searchParams.set('type',type);let r:Response;try{r=await fetch(u,{headers:{Accept:'application/dns-json','User-Agent':DISCOVERY_AGENT},redirect:'manual',signal:AbortSignal.timeout(6000)});}catch{throw new CareerReadError('unavailable');}if(!r.ok)throw new CareerReadError('unavailable');try{return JSON.parse(await readLimited(r,64000));}catch{throw new CareerReadError('format');}}));
 if(replies.some(r=>r.Status!==0||r.TC===true))throw new CareerReadError('unsafe');const answers=replies.flatMap(r=>Array.isArray(r.Answer)?r.Answer:[]),ips=answers.filter(a=>[1,28].includes(a.type));if(!ips.length||ips.some(a=>typeof a.data!=='string'||!publicIp(a.data)))throw new CareerReadError('unsafe');
 if(answers.some(a=>a.type===5&&(!careerUrl('https://'+String(a.data).replace(/\.$/,'')))))throw new CareerReadError('unsafe');
 // Respect DNS TTLs; never forward credentials or follow redirects implicitly.
 const ttl=Math.max(1,Math.min(300,...ips.map(a=>Math.max(1,Number(a.TTL)||1))));await save(id,{until:Date.now()+ttl*1000});
}
async function reserveRequest(host:string,delayMs=1000){
 const now=Date.now(),id='career-host:'+host,old=await state<{until:number;lastAt?:number}>(id);if(old?.lastAt)old.until=Math.max(old.until,old.lastAt+delayMs);if(old&&old.until>now){if(old.until-now>1200)throw new CareerReadError('limit',new Date(old.until).toISOString());while(Date.now()<old.until)await new Promise(resolve=>setTimeout(resolve,Math.max(1,old.until-Date.now())));}
 const acquired=await database().prepare("INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data WHERE CAST(json_extract(sync_state.data,'$.until') AS INTEGER)<=? RETURNING id").bind(id,JSON.stringify({lastAt:Date.now(),until:Date.now()+Math.max(1000,delayMs)}),Date.now()).first();if(!acquired)throw new CareerReadError('limit',new Date(Date.now()+delayMs).toISOString());
 const day=new Date().toISOString().slice(0,10);const budget=await database().prepare("INSERT INTO sync_state (id,data) VALUES ('career-budget',?) ON CONFLICT(id) DO UPDATE SET data=json_object('day',?,'used',CASE WHEN json_extract(sync_state.data,'$.day')=? THEN CAST(json_extract(sync_state.data,'$.used') AS INTEGER)+1 ELSE 1 END) WHERE json_extract(sync_state.data,'$.day')<>? OR CAST(json_extract(sync_state.data,'$.used') AS INTEGER)<10000 RETURNING id").bind(JSON.stringify({day,used:1}),day,day,day).first();if(!budget)throw new CareerReadError('limit',new Date(Date.parse(day)+86400000).toISOString());
}
const robotsNormalize=(s:string)=>s.replace(/%[0-9a-f]{2}/gi,x=>{const ch=String.fromCharCode(parseInt(x.slice(1),16));return /[A-Za-z0-9._~-]/.test(ch)?ch:x.toUpperCase();});
export function robotsPermission(text:string,url:URL){
 const groups:{agents:string[];rules:{allow:boolean;path:string}[];delay:number}[]=[];let group:typeof groups[number]|undefined,hasDirectives=false;
 for(const line of text.split(/\r?\n/)){const clean=line.replace(/#.*/,'').trim(),colon=clean.indexOf(':');if(colon<0)continue;const key=clean.slice(0,colon).trim().toLowerCase(),v=clean.slice(colon+1).trim();if(key==='user-agent'){if(!group||hasDirectives){group={agents:[],rules:[],delay:1000};groups.push(group);hasDirectives=false;}group.agents.push(v.toLowerCase());}else if(group&&['allow','disallow','crawl-delay'].includes(key)){hasDirectives=true;if(key==='crawl-delay'&&/^\d+(\.\d+)?$/.test(v))group.delay=Math.max(1000,Number(v)*1000);else if(v&&key!=='crawl-delay')group.rules.push({allow:key==='allow',path:v});}}
 const matchLength=(g:typeof groups[number])=>Math.max(0,...g.agents.filter(a=>a!=='*'&&'stepilobot'.includes(a)).map(a=>a.length)),longest=Math.max(0,...groups.map(matchLength)),selected=longest?groups.filter(g=>matchLength(g)===longest):groups.filter(g=>g.agents.includes('*'));let winner={length:-1,allow:true};const path=robotsNormalize(url.pathname+url.search);
 for(const g of selected)for(const rule of g.rules){const normalized=robotsNormalize(rule.path),end=normalized.endsWith('$'),literal=end?normalized.slice(0,-1):normalized,pattern='^'+literal.split('*').map(s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('.*')+(end?'$':'');if(new RegExp(pattern).test(path)){const length=new TextEncoder().encode(literal.replace(/\*/g,'')).length;if(length>winner.length||length===winner.length&&rule.allow)winner={length,allow:rule.allow};}}
 return {allowed:winner.allow,delayMs:Math.max(1000,...selected.map(g=>g.delay))};
}
async function rawGet(url:URL,limit:number,delayMs=1000){
 await publicDns(url.hostname);await reserveRequest(url.hostname,delayMs);let response:Response;try{response=await fetch(url,{method:'GET',headers:{Accept:'text/html, application/xhtml+xml, application/xml;q=0.9, application/rss+xml;q=0.9','User-Agent':DISCOVERY_AGENT},redirect:'manual',signal:AbortSignal.timeout(8000)});}catch{throw new CareerReadError('unavailable');}
 if(response.status===429||response.status===503){const raw=response.headers.get('retry-after'),until=raw&&/^\d+$/.test(raw)?Date.now()+Number(raw)*1000:raw?Date.parse(raw):Date.now()+3600000;const next=Math.min(Date.now()+86400000,Math.max(Date.now()+60000,Number.isFinite(until)?until:Date.now()+3600000));await save('career-host:'+url.hostname,{until:next});throw new CareerReadError('limit',new Date(next).toISOString());}
 return {response,text:response.status>=300&&response.status<400?'':await readLimited(response,limit)};
}
async function robots(url:URL){
 const id='career-robots:'+url.origin;let cached=await state<{text:string;until:number}>(id);if(!cached||cached.until<=Date.now()){
  let target=new URL('/robots.txt',url),result:Awaited<ReturnType<typeof rawGet>>|undefined;
  for(let n=0;n<4;n++){result=await rawGet(target,512000);if(result.response.status>=300&&result.response.status<400){const next=careerUrl(result.response.headers.get('location')||'',target.href);if(!next)throw new CareerReadError('unsafe');target=new URL(next);continue;}break;}
  if(!result)throw new CareerReadError('unavailable');const status=result.response.status;if([401,403].includes(status))throw new CareerReadError('blocked');if(status===200&&!/text\/(plain|html)/i.test(result.response.headers.get('content-type')||'text/plain'))throw new CareerReadError('format');if(status===200&&/^\s*</.test(result.text))throw new CareerReadError('format');if(status!==200&&![404,410].includes(status))throw new CareerReadError('unavailable');cached={text:status===200?result.text:'',until:Date.now()+86400000};await save(id,cached);
 }
 const permission=robotsPermission(cached.text,url);if(!permission.allowed)throw new CareerReadError('blocked');return permission;
}
export async function fetchCareerPage(value:string){
 const initial=careerUrl(value);if(!initial)throw new CareerReadError('unsafe');let url=new URL(initial);
 for(let n=0;n<4;n++){
  const permission=await robots(url);
  const result=await rawGet(url,1_500_000,permission.delayMs);
  if(result.response.status>=300&&result.response.status<400){const next=careerUrl(result.response.headers.get('location')||'',url.href);if(!next)throw new CareerReadError('unsafe');url=new URL(next);continue;}
  if([401,403].includes(result.response.status))throw new CareerReadError('blocked');if([404,410].includes(result.response.status))return {url:url.href,status:result.response.status,text:''};if(!result.response.ok)throw new CareerReadError('unavailable');if(!/(text\/html|application\/(xhtml\+xml|xml|rss\+xml|atom\+xml))/.test(result.response.headers.get('content-type')||''))throw new CareerReadError('format');return {url:url.href,status:200,text:result.text};
 }
 throw new CareerReadError('unavailable');
}
