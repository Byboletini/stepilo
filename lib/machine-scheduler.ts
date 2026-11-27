import {env} from 'cloudflare:workers';
import {database,HttpError} from './server';
import {applicationRuntimeStatus,applicationScheduleEnabled,runApplicationAgents} from './application-agent';
import {approvedRunsEnabled,runApprovedApplications} from './approved-runs';

export const schedulerPath='/api/maintenance/applications';
export async function machineSchedulerTick(request:Request){
 if(request.method!=='POST'||new URL(request.url).pathname!==schedulerPath||request.headers.has('origin'))throw new HttpError(403,'Planlegging krever en signert serverforespørsel.');
 const secret=env.APPLICATION_SCHEDULER_SIGNING_KEY;if(!secret||secret.length<43)throw new HttpError(503,'Planleggingstilkoblingen er ikke konfigurert.');
 if(Number(request.headers.get('content-length')||0)>2000)throw new HttpError(413,'Ugyldig planleggingsforespørsel.');
 const reader=request.body?.getReader();let body='',size=0;const decoder=new TextDecoder('utf-8',{fatal:true});if(reader){try{while(true){const chunk=await reader.read();if(chunk.done)break;size+=chunk.value.length;if(size>2000)throw new HttpError(413,'Ugyldig planleggingsforespørsel.');body+=decoder.decode(chunk.value,{stream:true});}body+=decoder.decode();}catch(e){await reader.cancel().catch(()=>{});if(e instanceof HttpError)throw e;throw new HttpError(400,'Ugyldig planleggingsforespørsel.');}}
 const signature=request.headers.get('x-stepilo-signature')||'';if(!/^[a-f0-9]{64}$/.test(signature))throw new HttpError(401,'Planleggingssignaturen kunne ikke bekreftes.');
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify']);
 const bytes=Uint8Array.from(signature.match(/../g)!,v=>parseInt(v,16));
 if(!await crypto.subtle.verify('HMAC',key,bytes,new TextEncoder().encode('POST\n'+schedulerPath+'\n'+body)))throw new HttpError(401,'Planleggingssignaturen kunne ikke bekreftes.');
 let data:{version:number;mode:string;scheduledAt:number;nonce:string};try{data=JSON.parse(body);}catch{throw new HttpError(400,'Ugyldig planleggingsforespørsel.');}
 if(!data||Object.keys(data).sort().join(',')!=='mode,nonce,scheduledAt,version'||data.version!==1||!['health','execute','approved'].includes(data.mode)||!Number.isSafeInteger(data.scheduledAt)||Math.abs(Date.now()-data.scheduledAt)>300000||typeof data.nonce!=='string'||!/^[a-f0-9-]{36}$/i.test(data.nonce))throw new HttpError(400,'Planleggingsforespørselen er utløpt eller ugyldig.');
 if(data.mode==='execute'&&(env.APPLICATION_MACHINE_SCHEDULER_ENABLED!=='true'||!applicationScheduleEnabled()))throw new HttpError(503,'Planleggingstjenesten er ikke aktivert. Ingen søknadskjøring er startet.');
 if(data.mode==='approved'&&!approvedRunsEnabled())throw new HttpError(503,'Den avgrensede bakgrunnskøen er ikke aktivert.');
 const db=database(),id='agent:tick:'+data.nonce,now=new Date().toISOString();
 const accepted=await db.prepare('INSERT OR IGNORE INTO sync_state (id,data) VALUES (?,?) RETURNING id').bind(id,JSON.stringify({until:Date.now()+600000})).first();if(!accepted)throw new HttpError(409,'Denne planleggingsforespørselen er allerede behandlet.');
 await db.prepare("DELETE FROM sync_state WHERE id LIKE 'agent:tick:%' AND CAST(json_extract(data,'$.until') AS INTEGER)<?").bind(Date.now()).run();
 if(data.mode==='health'){
  await db.prepare('INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').bind('agent:scheduler:health',JSON.stringify({checkedAt:now,mode:'health'})).run();
  return {ok:true,mode:'health',checkedAt:now,runtime:await applicationRuntimeStatus()};
 }
 const result=data.mode==='approved'?await runApprovedApplications():await runApplicationAgents();
 await db.prepare('INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').bind('agent:scheduler:health',JSON.stringify({checkedAt:now,mode:data.mode})).run();return {ok:true,mode:data.mode,result};
}
