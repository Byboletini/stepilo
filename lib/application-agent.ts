import {env} from 'cloudflare:workers';
import {enqueueAgent,removeQueuedAgent,nextAgentTime} from './agent-queue';
import {withApplicationAllowance,requireFeatureAccess,assertPlanPreferences} from './billing';
import {syncOne} from './search';
import {database,HttpError} from './server';
import {profileSchema,type Profile,type Job,type Application} from './model';
import {onboardingMissing,sendingProfile,scheduleClock,automaticJobBlock} from './onboarding';
import {applicationFacts,approvalHash} from './approval';
import {digest,applicationTarget} from './recruitee';
import {quickApply} from './quick-apply';
import {scoredJob,compareMatches} from './match-score';
import {geographyReason} from './geography';
import {deliveryHistory} from './delivery-history';
import {recordApplicationNotice,notifyMatch} from './notifications';
export const applicationScheduleEnabled=()=>env.APPLICATION_SCHEDULE_ENABLED==='true';
export const applicationSendingEnabled=()=>env.APPLICATION_SENDING_ENABLED==='true';
const automaticConsentVersion=1;
type Mandate={enabled:boolean;fingerprint:string;approvedAt:string;mode:'drafts'|'automatic';automaticConsentVersion?:number};
const hasCurrentConsent=(mandate:Mandate)=>mandate.mode==='drafts'||mandate.automaticConsentVersion===automaticConsentVersion;
export type AgentItem={jobId:string;title:string;company:string;attemptedAt?:string;retryAfter?:string;status:'processing'|'draft'|'submitted'|'unknown'|'needs_info'|'skipped';message:string};
type Run={scan?:{createdAt:string;id:string};searchCheckedAt?:string;searchPending?:boolean;searchMessage?:string;day:string;startedAt:string;updatedAt:string;items:AgentItem[]};
async function read<T>(id:string):Promise<T|null>{const row=await database().prepare('SELECT data FROM sync_state WHERE id=?').bind(id).first<{data:string}>();return row?JSON.parse(row.data):null;}
async function write(id:string,value:unknown){await database().prepare('INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').bind(id,JSON.stringify(value)).run();}
const stable=(v:unknown):unknown=>Array.isArray(v)?v.map(stable):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b)).map(([k,x])=>[k,stable(x)])):v;
export async function agentFingerprint(p:Profile){return digest(JSON.stringify(stable({...applicationFacts(p),applicationProfile:p.applicationProfile?{...p.applicationProfile,reviewedAt:undefined}:undefined,onboarding:p.onboarding?{...p.onboarding,step:0,completedAt:undefined}:undefined})));}
export async function agentStatus(ownerId:string,profile?:Profile){const p=profile||await savedProfile(ownerId),mandate=await read<Mandate>('agent:mandate:'+ownerId),current=!!mandate&&hasCurrentConsent(mandate)&&mandate.fingerprint===await agentFingerprint(p),lastRun=await read<Run>('agent:last:'+ownerId);const schedulePaused=!!mandate?.enabled&&current&&!applicationScheduleEnabled();const automaticPaused=!!mandate?.enabled&&current&&p.onboarding?.mode==='automatic'&&!applicationSendingEnabled();const enabled=!!mandate?.enabled&&current&&!automaticPaused&&!schedulePaused;const queued=enabled?await database().prepare('SELECT due_at FROM agent_queue WHERE owner_id=?').bind(ownerId).first<{due_at:string}>():null;return {enabled,nextRunAt:queued?.due_at||null,scheduleAvailable:applicationScheduleEnabled(),schedulePaused,sendingAvailable:applicationSendingEnabled(),supportedAutomaticPortals:['Recruitee'],automaticPaused,needsReview:!!mandate?.enabled&&!current,approvedAt:mandate?.approvedAt||null,mode:p.onboarding?.mode||'drafts',lastRun};}
async function savedProfile(ownerId:string){const row=await database().prepare('SELECT data FROM profiles WHERE owner_id=?').bind(ownerId).first<{data:string}>();if(!row)throw new HttpError(400,'Lagre profilen først.');return profileSchema.parse(JSON.parse(row.data));}
export async function activateAgent(ownerId:string,confirm:boolean,authorizeAutomatic=false){const p=await savedProfile(ownerId);await requireFeatureAccess(ownerId);await assertPlanPreferences(ownerId,p);const missing=onboardingMissing(p);if(missing.length||!p.onboarding?.completedAt||!p.applicationProfile?.reviewedAt)throw new HttpError(400,'Fullfør profiloppsettet: '+missing.join(' · '));if(!confirm)throw new HttpError(400,'Bekreft oppsettet og fullmakten før agenten aktiveres.');if(!applicationScheduleEnabled())throw new HttpError(503,'Daglig planlegging venter på aktivering. Profilen og utkastene dine er beholdt.');if(p.onboarding.mode==='automatic'&&!applicationSendingEnabled())throw new HttpError(503,'Automatisk innsending er under verifisering. Du kan starte daglig søk og utkast nå.');if(p.onboarding.mode==='automatic'&&!authorizeAutomatic)throw new HttpError(400,'Bekreft fullmakten for automatisk innsending.');
 const mandate:Mandate={enabled:true,fingerprint:await agentFingerprint(p),approvedAt:new Date().toISOString(),mode:p.onboarding.mode,...(p.onboarding.mode==='automatic'?{automaticConsentVersion}:{})};await write('agent:mandate:'+ownerId,mandate);await enqueueAgent(ownerId,p.onboarding!);return agentStatus(ownerId,p);}
export async function pauseAgent(ownerId:string){const old=await read<Mandate>('agent:mandate:'+ownerId);if(old)await write('agent:mandate:'+ownerId,{...old,enabled:false});await removeQueuedAgent(ownerId);return {enabled:false};}
export async function requireAgentApproval(ownerId:string,profile:Profile){if(!applicationScheduleEnabled())throw new HttpError(503,'Planleggingstjenesten er ikke aktivert.');if(profile.onboarding?.mode==='automatic'&&!applicationSendingEnabled())throw new HttpError(503,'Automatisk innsending er ikke aktivert i denne utgaven.');const mandate=await read<Mandate>('agent:mandate:'+ownerId);if(!mandate?.enabled||!hasCurrentConsent(mandate)||mandate.fingerprint!==await agentFingerprint(profile)||!profile.onboarding?.completedAt||onboardingMissing(profile).length)throw new HttpError(409,'Automatikken er pauset eller profilen er endret. Gjennomgå oppsettet på nytt.');return mandate;}
export async function verifyCurrentAgent(ownerId:string,expected:Profile){const current=await savedProfile(ownerId);if(await agentFingerprint(current)!==await agentFingerprint(expected))throw new HttpError(409,'Profilen ble endret under kjøringen. Ingen ny søknad sendes.');await requireAgentApproval(ownerId,current);}

export function templateApplication(profile:Profile,job:Job){const p=sendingProfile(profile),nb=profile.onboarding?.letterLanguage==='nb',e=p.experience.slice(0,2);const facts=[p.summary,...e.map(x=>[x.title,x.organization,x.period,x.description].filter(Boolean).join(' · ')),p.skills&&(nb?'Kompetanse: ':'Skills: ')+p.skills,p.languages&&(nb?'Språk: ':'Languages: ')+p.languages].filter(Boolean);return {letter:[nb?'Til rekrutteringsteamet,':'Dear Hiring Team,',nb?`Jeg søker stillingen ${job.title} hos ${job.company}. Nedenfor er bakgrunnen jeg ønsker å bidra med.`:`I am applying for the ${job.title} position at ${job.company}. My relevant background is outlined below.`,...facts,nb?'Jeg ser frem til muligheten til å diskutere hvordan bakgrunnen min kan bidra i stillingen.':'I would welcome the opportunity to discuss how my background could contribute to this role.',nb?'Med vennlig hilsen':'Kind regards,',p.name].join('\n\n').slice(0,12000),cvSummary:p.summary,questions:[],fit:[]};}
async function ensureDraft(ownerId:string,p:Profile,job:Job){const old=await database().prepare('SELECT data FROM applications WHERE owner_id=? AND job_id=?').bind(ownerId,job.id).first<{data:string}>();if(old)return JSON.parse(old.data) as Application;const now=new Date().toISOString(),application:Application={...templateApplication(p,job),id:ownerId+':'+job.id,jobId:job.id,language:p.onboarding?.letterLanguage||'en',profile:p,status:'draft',approvedAt:null,updatedAt:now};await withApplicationAllowance(ownerId,job.id,()=>database().prepare('INSERT OR IGNORE INTO applications (id,owner_id,job_id,data,updated_at) VALUES (?,?,?,?,?)').bind(application.id,ownerId,job.id,JSON.stringify(application),now).run());return application;}
async function refreshAgentSearch(ownerId:string,key:string,run:Run){
 run.searchCheckedAt=new Date().toISOString();
 run.searchPending=true;
 run.searchMessage='Stillingssøket pågår.';
 run.updatedAt=run.searchCheckedAt;
 await write(key,run);
 try{
  const search=await syncOne(ownerId);
  run.searchPending=!!(search.partial||search.error);
  run.searchMessage=search.error?'Kildesøket venter. Tidligere treff er beholdt.':search.partial?'Stillingssøket fortsetter i senere puljer.':'Stillingskildene er kontrollert.';
 }catch{
  run.searchMessage='Kildesøket venter. Tidligere treff er beholdt.';
 }
 await write(key,run);
 await write('agent:last:'+ownerId,run);
}
export async function runAgentForOwner(ownerId:string,now=new Date(),budgetMs=20000){const profile=await savedProfile(ownerId),o=profile.onboarding;if(!o)return {processed:0,reason:'not_configured'};const status=await agentStatus(ownerId,profile);if(!status.enabled)return {processed:0,reason:status.schedulePaused?'schedule_paused':status.automaticPaused?'automatic_paused':status.needsReview?'profile_changed':'paused'};const clock=scheduleClock(o.timeZone,now);if(clock.time<o.time)return {processed:0,reason:'not_due'};
 const fingerprint=await agentFingerprint(profile);const db=database(),lock='agent:lock:'+ownerId,token=crypto.randomUUID(),at=Date.now();const acquired=await db.prepare("INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data WHERE CAST(json_extract(sync_state.data,'$.until') AS INTEGER)<? RETURNING id").bind(lock,JSON.stringify({token,until:at+180000}),at).first();if(!acquired)return {processed:0,reason:'running'};
 try{await verifyCurrentAgent(ownerId,profile);const key='agent:run:'+ownerId+':'+clock.day;const run=await read<Run>(key)||{day:clock.day,startedAt:now.toISOString(),updatedAt:now.toISOString(),items:[]};
 if(!run.searchCheckedAt)await refreshAgentSearch(ownerId,key,run);
 const workStartedAt=Date.now();const used=()=>run.items.filter(i=>!!i.attemptedAt||['processing','submitted','unknown',...(o.mode==='drafts'?['draft']:[])].includes(i.status)).length;if(used()>=o.dailyLimit)return {processed:0,reason:'daily_limit'};
 let processed=0,scanMore=true;
 scan: while(Date.now()-workStartedAt<=budgetMs&&processed<8&&used()<o.dailyLimit){
 const cursor=run.scan;
 const rows=await db.prepare("SELECT id,created_at,data FROM jobs WHERE owner_id=? AND (json_extract(data,'$.expires') IS NULL OR json_extract(data,'$.expires')='' OR julianday(json_extract(data,'$.expires'))>julianday(?)) AND (? IS NULL OR created_at<? OR (created_at=? AND id<?)) ORDER BY created_at DESC,id DESC LIMIT 250").bind(ownerId,now.toISOString(),cursor?.createdAt||null,cursor?.createdAt||null,cursor?.createdAt||null,cursor?.id||null).all<{id:string;created_at:string;data:string}>();
 if(!rows.results.length){scanMore=false;break;}
 const jobs=rows.results.map(r=>scoredJob(profile,JSON.parse(r.data) as Job)).filter(j=>j.match?.selected&&geographyReason(profile,j)&&(!j.expires||Date.parse(j.expires)>now.getTime())).sort(compareMatches);
 for(const job of jobs){if(Date.now()-workStartedAt>budgetMs||processed>=8||used()>=o.dailyLimit)break scan;if(run.items.some(i=>i.jobId===job.id))continue;if(await deliveryHistory(ownerId,job.id))continue;
  const decisionKey='agent:job:'+ownerId+':'+job.id,jobHash=await digest(JSON.stringify(['confirmed-delivery-v2',job.title,job.company,job.content,job.url,job.applicationUrl,job.expires,job.workLocations]));
  const priorDecision=await read<{fingerprint:string;jobHash:string;retryAfter?:string}>(decisionKey);if(priorDecision?.fingerprint===fingerprint&&priorDecision.jobHash===jobHash&&(!priorDecision.retryAfter||Date.parse(priorDecision.retryAfter)>Date.now()))continue;
  const item:AgentItem={jobId:job.id,title:job.title,company:job.company,status:'processing',message:''};run.items.push(item);processed++;
  const blocked=automaticJobBlock(profile,job);if(blocked){item.status=blocked.startsWith('Hoppet over:')?'skipped':'needs_info';item.message=blocked;}else if(o.mode==='automatic'&&!applicationTarget(job.applicationUrl||job.url)){item.status='needs_info';item.message='Automatisk innsending støttes ikke for denne portalen ennå. Du kan klargjøre søknaden fra stillingen.';}else{
   let draft:Application;try{await verifyCurrentAgent(ownerId,profile);draft=await ensureDraft(ownerId,profile,job);}catch(error){item.status='needs_info';item.message=error instanceof HttpError?error.message:'Utkastet kunne ikke klargjøres.';await write(key,run);await write('agent:last:'+ownerId,run);await recordApplicationNotice(ownerId,job.id,item.message,'needs_review');return {processed,reason:'setup_or_plan_changed'};}if(o.mode==='drafts'){item.status='draft';item.message='Søknadsutkast er lagret fra den gjennomgåtte profilen.';}else{
    run.updatedAt=new Date().toISOString();await write(key,run);await write('agent:last:'+ownerId,run);
    try{const result=await quickApply(ownerId,job.id,await approvalHash(job,profile),{authorize:()=>verifyCurrentAgent(ownerId,profile),beforeDispatch:async()=>{await requireFeatureAccess(ownerId);if(used()>o.dailyLimit)throw new HttpError(429,'Dagsgrensen for søknadsforsøk er nådd.');item.attemptedAt=new Date().toISOString();await write(key,run);await write('agent:last:'+ownerId,run);},template:true});const submission='submission' in result?result.submission:undefined;const session='portalSession' in result?result.portalSession:undefined;const delivery=submission?.status||session?.delivery?.status;item.status=delivery==='submitted'?'submitted':['sending','unknown'].includes(delivery||'')?'unknown':'needs_info';item.message=('message' in result?result.message:undefined)||submission?.error||(item.status==='submitted'?'Arbeidsgiveren har bekreftet mottak.':'Arbeidsgiverens skjema trenger nye svar eller samtykke.');}catch(error){item.status='needs_info';item.message=error instanceof HttpError?error.message:'Denne søknaden kunne ikke fullføres. Ingen bekreftet innsending.';if(error instanceof HttpError&&[402,409,422,429,500,502,503].includes(error.status))item.retryAfter=new Date(Date.now()+3600000).toISOString();}
   }
  }
  if(['needs_info','draft','skipped'].includes(item.status))await write(decisionKey,{fingerprint,jobHash,status:item.status,retryAfter:item.retryAfter,updatedAt:new Date().toISOString()});
  run.updatedAt=new Date().toISOString();await write(key,run);await write('agent:last:'+ownerId,run);await notifyMatch(ownerId,job);if(!['draft','skipped'].includes(item.status))await recordApplicationNotice(ownerId,job.id,item.message,item.status==='submitted'?'submitted':item.status==='unknown'?'unknown':'needs_review');
 }
 const last=rows.results.at(-1)!;run.scan={createdAt:last.created_at,id:last.id};await write(key,run);
 if(rows.results.length<250){scanMore=false;break;}
 }
 if(!processed&&run.searchPending&&Date.now()-Date.parse(run.searchCheckedAt)>300000){delete run.scan;await refreshAgentSearch(ownerId,key,run);scanMore=true;}
 return {processed,submitted:run.items.filter(i=>i.status==='submitted').length,drafts:run.items.filter(i=>i.status==='draft').length,needsInfo:run.items.filter(i=>i.status==='needs_info').length,continue:used()<o.dailyLimit&&(run.searchPending||scanMore)};
 }finally{await db.prepare("DELETE FROM sync_state WHERE id=? AND json_extract(data,'$.token')=?").bind(lock,token).run();}
}
// The queue contains explicit mandates only. Paused and not-yet-due profiles
// never consume the dispatch batch. Leases and the owner lock protect overlapping ticks.
export async function runApplicationAgents(now=new Date(),budgetMs=45000){
 const db=database(),started=Date.now(),at=now.getTime();
 const missing=await db.prepare("SELECT p.owner_id,p.data FROM profiles p JOIN sync_state m ON m.id='agent:mandate:'||p.owner_id WHERE json_extract(m.data,'$.enabled')=1 AND json_extract(p.data,'$.onboarding.completedAt') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM agent_queue q WHERE q.owner_id=p.owner_id) AND (?=1 OR json_extract(p.data,'$.onboarding.mode')='drafts') ORDER BY p.owner_id LIMIT 200").bind(applicationSendingEnabled()?1:0).all<{owner_id:string;data:string}>();
 for(const row of missing.results){try{const p=profileSchema.parse(JSON.parse(row.data));if(p.onboarding)await enqueueAgent(row.owner_id,p.onboarding,now);}catch{}}
 const rows=await db.prepare("SELECT q.owner_id FROM agent_queue q JOIN profiles p ON p.owner_id=q.owner_id WHERE q.due_at<=? AND q.lease_until<? AND (?=1 OR json_extract(p.data,'$.onboarding.mode')='drafts') ORDER BY q.due_at,q.owner_id LIMIT 50").bind(now.toISOString(),at,applicationSendingEnabled()?1:0).all<{owner_id:string}>();
 let profiles=0,processed=0,failed=0;
 for(const row of rows.results){
  if(Date.now()-started>=budgetMs)break;
  const token=crypto.randomUUID(),ownerId=row.owner_id;
  const leased=await db.prepare('UPDATE agent_queue SET lease_until=?,lease_token=? WHERE owner_id=? AND lease_until<? RETURNING owner_id').bind(at+180000,token,ownerId,at).first();if(!leased)continue;
  profiles++;
  try{
   const p=await savedProfile(ownerId),value=await runAgentForOwner(ownerId,now,Math.min(8000,Math.max(0,budgetMs-(Date.now()-started))));processed+=value.processed;
   if(['paused','profile_changed','not_configured'].includes('reason' in value?value.reason||'':'')){await removeQueuedAgent(ownerId,token);continue;}
   const retry=('continue' in value&&value.continue)||('reason' in value&&['running','automatic_paused','schedule_paused'].includes(value.reason||''));
   const due=retry?new Date(at+300000).toISOString():nextAgentTime(p.onboarding!,now,'reason' in value&&value.reason==='not_due');
   await db.prepare('UPDATE agent_queue SET due_at=?,lease_until=0,lease_token=NULL,updated_at=? WHERE owner_id=? AND lease_token=?').bind(due,now.toISOString(),ownerId,token).run();
  }catch{
   failed++;await db.prepare('UPDATE agent_queue SET due_at=?,lease_until=0,lease_token=NULL,updated_at=? WHERE owner_id=? AND lease_token=?').bind(new Date(at+3600000).toISOString(),now.toISOString(),ownerId,token).run();
  }
 }
 const pending=await db.prepare("SELECT count(*) AS n FROM agent_queue q JOIN profiles p ON p.owner_id=q.owner_id WHERE q.due_at<=? AND (?=1 OR json_extract(p.data,'$.onboarding.mode')='drafts')").bind(now.toISOString(),applicationSendingEnabled()?1:0).first<{n:number}>();
 const result={profiles,processed,failed,pending:pending?.n||0,lastChecked:now.toISOString()};await write('agent:service',result);return result;
}
export async function agentServiceStatus(){return read<{profiles:number;processed:number;failed:number;lastChecked:string}>('agent:service');}

// Aggregate diagnostics only: no candidate, job, CV, credential or outbound request.
export async function applicationRuntimeStatus(){
 const db=database(),now=new Date().toISOString();const mandates=await db.prepare("SELECT COUNT(*) AS active FROM sync_state WHERE id LIKE 'agent:mandate:%' AND json_extract(data,'$.enabled')=1").first<{active:number}>();const queue=await db.prepare('SELECT COUNT(*) AS queued,SUM(CASE WHEN due_at<=? THEN 1 ELSE 0 END) AS due FROM agent_queue').bind(now).first<{queued:number;due:number}>();const usage=await db.prepare("SELECT SUM(CASE WHEN state='confirmed' THEN 1 ELSE 0 END) AS confirmed,SUM(CASE WHEN state IN ('pending','unknown') THEN 1 ELSE 0 END) AS pending FROM delivery_usage").first<{confirmed:number;pending:number}>();
 const {approvedRunRuntime}=await import('./approved-runs');const approvedRuns=await approvedRunRuntime();
 return {approvedRuns,scheduleEnabled:applicationScheduleEnabled(),sendingEnabled:applicationSendingEnabled(),machineSchedulerEnabled:env.APPLICATION_MACHINE_SCHEDULER_ENABLED==='true',machineSchedulerConfigured:!!env.APPLICATION_SCHEDULER_SIGNING_KEY,activeMandates:mandates?.active||0,queued:queue?.queued||0,due:queue?.due||0,confirmed:usage?.confirmed||0,pending:usage?.pending||0,supportedAutomaticPortals:['Recruitee'],lastRun:await agentServiceStatus(),schedulerHealth:await read<{checkedAt:string;mode:string}>('agent:scheduler:health')};
}
