// This thin Worker never receives CVs, profiles or applications. Default: health only.
export interface SchedulerEnv {STEPILO_SCHEDULER_SIGNING_KEY:string;STEPILO_SCHEDULER_MODE?:string}
const endpoint='https://gethired-jobbagent.kushtrim-peci.chatgpt.site/api/maintenance/applications';
export async function tick(env:SchedulerEnv,scheduledAt=Date.now()){
 if(!env.STEPILO_SCHEDULER_SIGNING_KEY||env.STEPILO_SCHEDULER_SIGNING_KEY.length<43)throw Error('Scheduler signing key is missing.');
 const body=JSON.stringify({version:1,mode:env.STEPILO_SCHEDULER_MODE==='execute'?'execute':'health',scheduledAt,nonce:crypto.randomUUID()});
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(env.STEPILO_SCHEDULER_SIGNING_KEY),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const signature=Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode('POST\n/api/maintenance/applications\n'+body))),v=>v.toString(16).padStart(2,'0')).join('');
 const response=await fetch(endpoint,{method:'POST',redirect:'error',headers:{'Content-Type':'application/json','X-Stepilo-Signature':signature},body,signal:AbortSignal.timeout(180000)});
 // Never log response bodies or credentials; ambiguous requests are not retried here.
 if(!response.ok)throw Error('Stepilo scheduler returned HTTP '+response.status);return {ok:true};
}
export default {
 async scheduled(controller:{scheduledTime:number},env:SchedulerEnv){await tick(env,controller.scheduledTime);},
 async fetch(){return Response.json({service:'Stepilo scheduler',publicExecution:false});}
};
