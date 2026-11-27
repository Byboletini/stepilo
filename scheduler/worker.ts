// This thin Worker never receives CVs, profiles or applications. Default: health only.
export interface SchedulerEnv {STEPILO_SCHEDULER_SIGNING_KEY:string;STEPILO_SITE_SERVICE_TOKEN:string;STEPILO_SCHEDULER_MODE?:string}
const endpoint='https://gethired-jobbagent.kushtrim-peci.chatgpt.site/api/maintenance/applications';
export async function tick(env:SchedulerEnv,scheduledAt=Date.now()){
 if(!env.STEPILO_SCHEDULER_SIGNING_KEY||env.STEPILO_SCHEDULER_SIGNING_KEY.length<43)throw Error('Scheduler signing key is missing.');
 if(!env.STEPILO_SITE_SERVICE_TOKEN)throw Error('Sites service access is missing.');
 const mode=env.STEPILO_SCHEDULER_MODE==='execute'?'execute':env.STEPILO_SCHEDULER_MODE==='approved'?'approved':'health';
 const body=JSON.stringify({version:1,mode,scheduledAt,nonce:crypto.randomUUID()});
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(env.STEPILO_SCHEDULER_SIGNING_KEY),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const signature=Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode('POST\n/api/maintenance/applications\n'+body))),v=>v.toString(16).padStart(2,'0')).join('');
 // Workers supports manual/follow, not the browser-only redirect:error option.
 // Manual rejects redirects below without forwarding either credential elsewhere.
 const response=await fetch(endpoint,{method:'POST',redirect:'manual',headers:{'Content-Type':'application/json','X-Stepilo-Signature':signature,'OAI-Sites-Authorization':'Bearer '+env.STEPILO_SITE_SERVICE_TOKEN},body,signal:AbortSignal.timeout(180000)});
 // Never log response bodies or credentials; ambiguous requests are not retried here.
 if(!response.ok)throw Error('Stepilo scheduler returned HTTP '+response.status);return {ok:true};
}
export default {
 async scheduled(controller:{scheduledTime:number},env:SchedulerEnv){await tick(env,controller.scheduledTime);},
 async fetch(){return Response.json({service:'Stepilo scheduler',publicExecution:false});}
};
