import {env} from 'cloudflare:workers';
import {database} from './server';
export function himalayasAccess(){const key=typeof env.HIMALAYAS_API_KEY==='string'?env.HIMALAYAS_API_KEY.trim():'';const headers:Record<string,string>=key?{Authorization:'Bearer '+key}:{};return {headers,intervalMs:key?1100:60000,retryMs:key?60000:86400000};}
export function retryUntil(response:Response,fallbackMs:number,now=Date.now()){
 const header=response.headers.get('Retry-After');
 const retry=header&&/^\d+$/.test(header)?now+Number(header)*1000:header?Date.parse(header):NaN;
 return Number.isFinite(retry)&&retry>now?Math.max(now+1000,retry):now+fallbackMs;
}
export async function reserveSourceRequest(source:'himalayas'|'jobicy',intervalMs:number){
 const now=Date.now(),id='source-request:'+source;
 // One atomic provider-wide reservation also protects concurrent profiles and
 // workers. Deferred queries retain their owner cursor for the next batch.
 const row=await database().prepare("INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data WHERE CAST(json_extract(sync_state.data,'$.until') AS INTEGER)<=? RETURNING id").bind(id,JSON.stringify({until:now+intervalMs}),now).first();
 if(row)return null;
 const saved=await database().prepare("SELECT data FROM sync_state WHERE id=?").bind(id).first<{data:string}>();
 return new Date(saved?JSON.parse(saved.data).until:now+intervalMs).toISOString();
}
