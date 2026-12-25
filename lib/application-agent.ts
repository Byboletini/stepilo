import {env} from 'cloudflare:workers';
import {enqueueAgent,removeQueuedAgent,nextAgentTime,nextApplicationCheck} from './agent-queue';
import {requireFeatureAccess,assertPlanPreferences} from './billing';
import {currentTailoredLetter} from './application-draft';
import {ensureAgentDraft,refreshLegacyDrafts} from './agent-letter';
import {letterNeedsReview} from './tailored-letter';
export {templateApplication} from './application-draft';
import {syncOne} from './search';
import {database,HttpError} from './server';
import {profileSchema,type Profile,type Job} from './model';
import {onboardingMissing,scheduleClock,automaticJobBlock} from './onboarding';
import {applicationFacts,approvalHash,sameProfileFacts} from './approval';
import {digest,applicationTarget} from './recruitee';
import {quickApply} from './quick-apply';
import {needsEmployerBrowser} from './portal-challenge';
import {browserReady} from './portal-browser';
import {CloudflareBrowserCapacityError} from './cloudflare-browser';
import {applicationPortalLabel,portalInfo,supportsGuestPortal,supportedPortal} from './portal-host';
import {scoreJob,compareMatches} from './match-score';
import {matchReasons} from './job-match';
import {deliveryHistory} from './delivery-history';
import {recordApplicationNotice,notifyMatch} from './notifications';
export const applicationScheduleEnabled=()=>env.APPLICATION_SCHEDULE_ENABLED==='true';
export const applicationSendingEnabled=()=>env.APPLICATION_SENDING_ENABLED==='true';
const automaticConsentVersion=1;
export const browserSendingEnabled=()=>env.HIRLO_BROWSER?env.APPLICATION_BROWSER_SENDING_ENABLED!=='false':env.APPLICATION_BROWSER_SENDING_ENABLED==='true';
const browserSendingAvailable=async()=>applicationSendingEnabled()&&browserSendingEnabled()&&(!!env.HIRLO_BROWSER||await browserReady());
type Mandate={enabled:boolean;fingerprint:string;approvedAt:string;mode:'drafts'|'automatic';automaticConsentVersion?:number;browserAuthorized?:boolean;portalAccountEmail?:string};
const hasCurrentConsent=(mandate:Mandate)=>mandate.mode==='drafts'||mandate.automaticConsentVersion===automaticConsentVersion;
export type AgentItem={jobId:string;title:string;company:string;portal?:string;attemptedAt?:string;retryAfter?:string;status:'processing'|'draft'|'submitted'|'unknown'|'needs_info'|'waiting'|'skipped'|'ready';message:string;reason?:string};
const pendingRetry=(item:AgentItem)=>(item.status==='needs_info'||item.status==='waiting')&&!item.attemptedAt?item.retryAfter:undefined;
const oldProfileMismatch='CV-profilen er endret etter utkastet. Kontroller søknaden før innsending.';
const staleTemplateStop=(item:AgentItem)=>item.status==='needs_info'&&!item.attemptedAt&&item.message===oldProfileMismatch;
type CandidateCursor={createdAt:string;id:string;direct:number};
type Run={routeScope?:string;scan?:CandidateCursor;searchCheckedAt?:string;searchPending?:boolean;scanPending?:boolean;searchMessage?:string;day:string;startedAt:string;updatedAt:string;items:AgentItem[]};
async function read<T>(id:string):Promise<T|null>{const row=await database().prepare('SELECT data FROM sync_state WHERE id=?').bind(id).first<{data:string}>();return row?JSON.parse(row.data):null;}
async function write(id:string,value:unknown){await database().prepare('INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').bind(id,JSON.stringify(value)).run();}
const stable=(v:unknown):unknown=>Array.isArray(v)?v.map(stable):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b)).map(([k,x])=>[k,stable(x)])):v;
export async function agentFingerprint(p:Profile){return digest(JSON.stringify(stable({...applicationFacts(p),applicationProfile:p.applicationProfile?{...p.applicationProfile,reviewedAt:undefined}:undefined,onboarding:p.onboarding?{...p.onboarding,step:0,completedAt:undefined}:undefined})));}
export async function agentStatus(ownerId:string,profile?:Profile){const p=profile||await savedProfile(ownerId),mandate=await read<Mandate>('agent:mandate:'+ownerId),current=!!mandate&&hasCurrentConsent(mandate)&&mandate.fingerprint===await agentFingerprint(p),lastRun=await read<Run>('agent:last:'+ownerId);const schedulePaused=!!mandate?.enabled&&current&&!applicationScheduleEnabled();const automaticPaused=!!mandate?.enabled&&current&&p.onboarding?.mode==='automatic'&&!applicationSendingEnabled();const enabled=!!mandate?.enabled&&current&&!automaticPaused&&!schedulePaused;const browserAvailable=applicationScheduleEnabled()&&await browserSendingAvailable();const queued=enabled?await database().prepare('SELECT due_at FROM agent_queue WHERE owner_id=?').bind(ownerId).first<{due_at:string}>():null;return {enabled,nextRunAt:nextApplicationCheck(queued?.due_at||null),scheduleAvailable:applicationScheduleEnabled(),schedulePaused,sendingAvailable:applicationSendingEnabled(),supportedAutomaticPortals:['Recruitee'],browserAvailable,browserAuthorized:!!mandate?.browserAuthorized&&current,portalAccountsAuthorized:!!mandate?.portalAccountEmail&&current,automaticPaused,needsReview:!!mandate?.enabled&&!current,approvedAt:mandate?.approvedAt||null,mode:p.onboarding?.mode||'drafts',lastRun};}
async function savedProfile(ownerId:string){const row=await database().prepare('SELECT data FROM profiles WHERE owner_id=?').bind(ownerId).first<{data:string}>();if(!row)throw new HttpError(400,'Lagre profilen først.');return profileSchema.parse(JSON.parse(row.data));}
export async function activateAgent(ownerId:string,confirm:boolean,authorizeAutomatic=false,authorizeBrowser=false,portalAccountEmail?:string){const p=await savedProfile(ownerId);await requireFeatureAccess(ownerId);await assertPlanPreferences(ownerId,p);const missing=onboardingMissing(p);if(missing.length||!p.onboarding?.completedAt||!p.applicationProfile?.reviewedAt)throw new HttpError(400,'Fullfør profiloppsettet: '+missing.join(' · '));if(!confirm)throw new HttpError(400,'Bekreft oppsettet og fullmakten før agenten aktiveres.');if(!applicationScheduleEnabled())throw new HttpError(503,'Daglig planlegging venter på aktivering. Profilen og utkastene dine er beholdt.');if(p.onboarding.mode==='automatic'&&!applicationSendingEnabled())throw new HttpError(503,'Automatisk innsending er under verifisering. Du kan starte daglig søk og utkast nå.');if(p.onboarding.mode==='automatic'&&!authorizeAutomatic)throw new HttpError(400,'Bekreft fullmakten for automatisk innsending.');
 if(authorizeBrowser&&(p.onboarding.mode!=='automatic'||!await browserSendingAvailable()))throw new HttpError(503,'Automatisk gjesteinnsending er ikke tilgjengelig. Lagre med Recruitee eller prøv igjen senere.');
 if(portalAccountEmail&&!authorizeBrowser)throw new HttpError(400,'Aktiver nettleserinnsending før du gir fullmakt til portal­kontoer.');
 const mandate:Mandate={enabled:true,fingerprint:await agentFingerprint(p),approvedAt:new Date().toISOString(),mode:p.onboarding.mode,...(authorizeBrowser?{browserAuthorized:true,portalAccountEmail}:{}),...(p.onboarding.mode==='automatic'?{automaticConsentVersion}:{})};await write('agent:mandate:'+ownerId,mandate);await enqueueAgent(ownerId,p.onboarding!);return agentStatus(ownerId,p);}
export async function pauseAgent(ownerId:string){const old=await read<Mandate>('agent:mandate:'+ownerId);if(old)await write('agent:mandate:'+ownerId,{...old,enabled:false});await removeQueuedAgent(ownerId);return {enabled:false};}
export async function requireAgentApproval(ownerId:string,profile:Profile){if(!applicationScheduleEnabled())throw new HttpError(503,'Planleggingstjenesten er ikke aktivert.');if(profile.onboarding?.mode==='automatic'&&!applicationSendingEnabled())throw new HttpError(503,'Automatisk innsending er ikke aktivert i denne utgaven.');const mandate=await read<Mandate>('agent:mandate:'+ownerId);if(!mandate?.enabled||!hasCurrentConsent(mandate)||mandate.fingerprint!==await agentFingerprint(profile)||!profile.onboarding?.completedAt||onboardingMissing(profile).length)throw new HttpError(409,'Automatikken er pauset eller profilen er endret. Gjennomgå oppsettet på nytt.');return mandate;}
export async function verifyCurrentAgent(ownerId:string,expected:Profile){const current=await savedProfile(ownerId);if(await agentFingerprint(current)!==await agentFingerprint(expected))throw new HttpError(409,'Profilen ble endret under kjøringen. Ingen ny søknad sendes.');return requireAgentApproval(ownerId,current);}

type Decision={fingerprint:string;jobHash:string;retryAfter?:string;status?:string;draftRecheck?:boolean;handoverVersion?:number;updatedAt?:string};
// What the saved draft says about an earlier stop: still built from an older CV
// profile, or saved again (by the candidate) after the stop was recorded.
// "Klar – trykk send": the application is prepared and the remaining portal step
// (security check, consent, an extra question) is done by the candidate in person.
// Stops about the candidate's own data, the profile, the plan or an unverified
// recipient are never handed over this way.
const candidateDataStop=/^(Hoppet over|Arbeidslandet|Sponsing|Klargjør søknadsprofilen|Automatikken er pauset|Profilen ble endret|Stillingen eller CV|CV-profilen er endret|Åpne søknaden og lagre|Søknadsutkastet må|Utkastet er lagret, men inneholder|Utkastet ble endret|Dagsgrensen|Grensen for nye portaløkter|Velg en plan|Automatisk gjesteinnsending er pauset|Fullmakten|Arbeidsgiverens skjema viser endrede|Portalen byttet adresse|Søknadsskjemaet sender til en annen adresse|Portalen viser en annen annonse|Stillingen og arbeidsgiveren kunne ikke bekreftes|Portalen krever kandidatkonto|Innsending er allerede forsøkt|Sending er forsøkt|En innsending er allerede forsøkt)/;
export const readyWithFormMessage='Søknaden er klar. Trykk «Fullfør og send»: Hirlo fyller ut skjemaet, og du fullfører steget som vises.';
export const readyManualMessage='Søknad og CV er klare. Åpne stillingen hos arbeidsgiveren og send selv.';
const securityStepMessage='Portalen bruker en sikkerhetskontroll som du må ta selv.';
const securityStep=(message:string)=>needsEmployerBrowser(message)||/sikkerhetskontroll|engangskoden/i.test(message);
const portalHostOf=(value:string)=>{try{return new URL(value).hostname.toLowerCase();}catch{return '';}};
const candidateStepKey=(ownerId:string,jobId:string)=>'portal-candidate-step:v2:'+encodeURIComponent(ownerId)+':'+encodeURIComponent(jobId);
async function portalNeedsCandidate(ownerId:string,jobId:string,now:Date){const v=await read<{until:number;message?:string}>(candidateStepKey(ownerId,jobId));return v&&v.until>now.getTime()?v.message||securityStepMessage:null;}
async function savedDraftState(ownerId:string,profile:Profile,jobId:string,decision:Decision|null){
 const none={stale:false,savedAfterStop:false};
 if(decision?.status!=='needs_info')return none;
 const row=await database().prepare('SELECT data,updated_at FROM applications WHERE owner_id=? AND job_id=?').bind(ownerId,jobId).first<{data:string;updated_at:string}>();
 if(!row)return none;
 let stale=false;
 try{const saved=JSON.parse(row.data) as {profile?:Profile};stale=!!saved.profile&&!sameProfileFacts(saved.profile,profile);}catch{}
 const savedAfterStop=!!decision.updatedAt&&Date.parse(row.updated_at)>Date.parse(decision.updatedAt);
 return {stale,savedAfterStop};
}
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
const scheduledScanSize=18;
export async function runAgentForOwner(ownerId:string,now=new Date(),budgetMs=20000,searchRunsSeparately=false,scheduledBatch=false){const profile=await savedProfile(ownerId),o=profile.onboarding;if(!o)return {processed:0,reason:'not_configured'};const status=await agentStatus(ownerId,profile);if(!status.enabled)return {processed:0,reason:status.schedulePaused?'schedule_paused':status.automaticPaused?'automatic_paused':status.needsReview?'profile_changed':'paused'};const clock=scheduleClock(o.timeZone,now);if(clock.time<o.time)return {processed:0,reason:'not_due'};
 const fingerprint=await agentFingerprint(profile);const db=database(),lock='agent:lock:'+ownerId,token=crypto.randomUUID(),at=Date.now();const acquired=await db.prepare("INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data WHERE CAST(json_extract(sync_state.data,'$.until') AS INTEGER)<? RETURNING id").bind(lock,JSON.stringify({token,until:at+180000}),at).first();if(!acquired)return {processed:0,reason:'running'};
 try{const mandate=await verifyCurrentAgent(ownerId,profile);await refreshLegacyDrafts(ownerId,profile,scheduledBatch?2:20,scheduledBatch?scheduledScanSize:200);const browserAllowed=o.mode==='automatic'&&mandate.browserAuthorized===true;const browserAvailable=browserAllowed&&await browserSendingAvailable();const key='agent:run:'+ownerId+':'+clock.day;const run=await read<Run>(key)||{day:clock.day,startedAt:now.toISOString(),updatedAt:now.toISOString(),items:[]};
 const routeScope=browserAvailable?(mandate.portalAccountEmail?'portal-v5:account':'portal-v5:guest'):'portal-v5:direct';
 if(run.routeScope!==routeScope){run.routeScope=routeScope;delete run.scan;delete run.scanPending;}
 // The production scheduler refreshes search on a separate trigger. A slow
 // source should never prevent the current batch from using saved matches.
 const useSavedJobs=searchRunsSeparately&&profile.preferences.monitoring;
 if(useSavedJobs){
  const search=await read<{lastRunAt?:string;nextBatchAt?:string}>('search:'+ownerId);
  // Finish an in-progress scan even if a feed refreshed between scheduled batches.
  if(!scheduledBatch||!run.scanPending){
   if(run.searchCheckedAt!==search?.lastRunAt)delete run.scan;
   run.searchCheckedAt=search?.lastRunAt;
  }
  run.searchPending=!search?.lastRunAt||!!search.nextBatchAt;
  run.searchMessage=run.searchPending?'Stillingssøket oppdateres i bakgrunnen.':'Stillingskildene er kontrollert.';
 }else if(!run.searchCheckedAt)await refreshAgentSearch(ownerId,key,run);
 const workStartedAt=Date.now();const used=()=>run.items.filter(i=>!!i.attemptedAt||['processing','submitted','unknown',...(o.mode==='drafts'?['draft']:[])].includes(i.status)).length;if(used()>=o.dailyLimit)return {processed:0,reason:'daily_limit'};
 const pageSize=scheduledBatch?scheduledScanSize:250,processingLimit=scheduledBatch?3:8;
 let processed=0,scanMore=true;
 const dueRetries=new Set(o.mode==='automatic'?run.items.filter(item=>staleTemplateStop(item)||Date.parse(pendingRetry(item)||'')<=now.getTime()).map(item=>item.jobId):[]);
 if(run.scan&&typeof run.scan.direct!=='number')delete run.scan;
 const retryJobs=dueRetries.size?await db.prepare(`
  SELECT id,created_at,data FROM jobs WHERE owner_id=? AND id IN (SELECT value FROM json_each(?))
 `).bind(ownerId,JSON.stringify(scheduledBatch?[...dueRetries].slice(0,pageSize):[...dueRetries])).all<{id:string;created_at:string;data:string}>():null;
 scan: while(Date.now()-workStartedAt<=budgetMs&&processed<processingLimit&&used()<o.dailyLimit){
 const cursor=run.scan;
 // The SQL rank is an ordering hint only. applicationTarget validates the
 // exact destination before any application is prepared or transmitted.
 const rows=await db.prepare(`
  WITH available AS (
   SELECT id,created_at,data,
    CASE WHEN ?=1 AND lower(coalesce(nullif(json_extract(data,'$.applicationUrl'),''),json_extract(data,'$.url'))) LIKE 'https://%.recruitee.com/o/%'
     THEN 1 ELSE 0 END AS direct
   FROM jobs WHERE owner_id=?
   AND (json_extract(data,'$.expires') IS NULL OR json_extract(data,'$.expires')='' OR julianday(json_extract(data,'$.expires'))>julianday(?))
  )
  SELECT id,created_at,data,direct FROM available
  WHERE ? IS NULL OR direct<? OR (direct=? AND (created_at<? OR (created_at=? AND id<?)))
  ORDER BY direct DESC,created_at DESC,id DESC LIMIT ?
 `).bind(o.mode==='automatic'?1:0,ownerId,now.toISOString(),cursor?.direct??null,cursor?.direct??null,cursor?.direct??null,cursor?.createdAt??null,cursor?.createdAt??null,cursor?.id??null,pageSize).all<{id:string;created_at:string;data:string;direct:number}>();
 if(!rows.results.length&&!retryJobs?.results.length){scanMore=false;break;}
 const candidates=new Map([...rows.results,...(retryJobs?.results||[])].map(row=>[row.id,row]));
 const jobs:Job[]=[];
 for(const row of candidates.values()){
  const job=JSON.parse(row.data) as Job;
  if(job.expires&&!(Date.parse(job.expires)>now.getTime()))continue;
  const reasons=matchReasons(profile,job);
  if(!reasons.length)continue;
  const match=scoreJob(profile,job,reasons);
  if(match.selected)jobs.push({...job,reasons,match});
 }
 const priority=(job:Job)=>{
  const url=job.applicationUrl||job.url;
  return applicationTarget(url)?2:browserAvailable&&supportsGuestPortal(url)?1:0;
 };
 jobs.sort(o.mode==='automatic'?(a,b)=>priority(b)-priority(a)||Number(dueRetries.has(b.id))-Number(dueRetries.has(a.id))||compareMatches(a,b):compareMatches);
 for(const job of jobs){if(Date.now()-workStartedAt>budgetMs||processed>=processingLimit||used()>=o.dailyLimit)break scan;const previousIndex=run.items.findIndex(item=>item.jobId===job.id);
  const previous=run.items[previousIndex];
  const staleDraft=!!previous&&staleTemplateStop(previous);
  const decisionKey='agent:job:'+ownerId+':'+job.id,priorDecision=await read<Decision>(decisionKey);
  const draftState=await savedDraftState(ownerId,profile,job.id,priorDecision);
  const handoverUpgrade=priorDecision?.handoverVersion!==1&&previous?.status==='needs_info'&&!previous.attemptedAt&&(!!applicationTarget(job.applicationUrl||job.url)||supportedPortal(job.applicationUrl||job.url));
  // The candidate saved the draft after Hirlo asked them to: try again once.
  const savedAfterStop=o.mode==='automatic'&&!(previous?.attemptedAt)&&draftState.savedAfterStop&&!draftState.stale;
  if(previousIndex>=0){
   const wasUnavailable=previous.status==='needs_info'&&!previous.attemptedAt&&/^(Automatisk innsending støttes ikke|Automatisk gjesteinnsending er ikke aktivert|Portalnettleseren er utilgjengelig|Gjesteinnsending kunne ikke forsøkes fordi portalnettleseren mangler tilkobling|Denne portalen krever at du fullfører)/.test(previous.message);
   const corrected=previous.status==='needs_info'&&!previous.attemptedAt&&/^(Arbeidslandet må bekreftes|Sponsing må avklares med arbeidsgiveren)/.test(previous.message)&&!automaticJobBlock(profile,job);
   const accountAuthorized=!!mandate.portalAccountEmail&&browserAvailable&&previous.status==='needs_info'&&!previous.attemptedAt&&/^(Ingen entydig gjestevei|Portalen krever kandidatkonto)/.test(previous.message);
   const smartRecruitersUpgrade=browserAvailable&&(job.applicationUrl||job.url).startsWith('https://jobs.smartrecruiters.com/')&&previous.status==='needs_info'&&!previous.attemptedAt&&previous.message.startsWith('Ingen entydig støttet vei til gjestesøknaden');
   const retryDue=Date.parse(pendingRetry(previous)||'')<=now.getTime();
   if(o.mode!=='automatic'||(!priority(job)&&!handoverUpgrade)||!(retryDue||staleDraft||savedAfterStop||wasUnavailable||corrected||accountAuthorized||smartRecruitersUpgrade||handoverUpgrade))continue;
  }
  const browserCandidate=o.mode==='automatic'&&!applicationTarget(job.applicationUrl||job.url)&&supportsGuestPortal(job.applicationUrl||job.url);
  const browserPath=browserCandidate&&browserAvailable;
  const jobHash=await digest(JSON.stringify(['confirmed-delivery-v4-candidate-help',...(browserCandidate&&browserAllowed?[routeScope]:[]),job.title,job.company,job.content,job.url,job.applicationUrl,job.expires,job.workLocations]));
  // Run items are per day, decisions are not. A stale-profile stop from an earlier
  // day only exists as a decision, so detect it from the saved draft itself and
  // allow exactly one recheck; ensureAgentDraft still protects candidate text.
  const carriedStale=!staleDraft&&previousIndex<0&&o.mode==='automatic'&&!priorDecision?.draftRecheck&&draftState.stale;
  const recheckDraft=staleDraft||carriedStale||savedAfterStop;
  if(!recheckDraft&&priorDecision?.fingerprint===fingerprint&&priorDecision.jobHash===jobHash&&(!priorDecision.retryAfter||Date.parse(priorDecision.retryAfter)>now.getTime()))continue;
  if(await deliveryHistory(ownerId,job.id))continue;
  if(previousIndex>=0)run.items.splice(previousIndex,1);
  const item:AgentItem={jobId:job.id,title:job.title,company:job.company,portal:applicationPortalLabel(job.applicationUrl||job.url),status:'processing',message:''};run.items.push(item);processed++;
  const blocked=automaticJobBlock(profile,job);if(blocked){item.status=blocked.startsWith('Hoppet over:')?'skipped':'needs_info';item.message=blocked;}else if(o.mode==='automatic'&&!priority(job)){
   item.status='needs_info';
   item.message=browserCandidate?(browserAllowed?'Portalnettleseren er utilgjengelig for automatisk innsending.':'Automatisk gjesteinnsending er ikke aktivert for denne profilen.'):portalInfo(job.applicationUrl||job.url)?.mode==='assisted'?'Denne portalen krever at du fullfører innsendingen. Hirlo kan klargjøre CV og søknad.':'Automatisk innsending støttes ikke for denne portalen ennå. Du kan klargjøre søknaden fra stillingen.';
  }else{
   let draft;
   try{
    await verifyCurrentAgent(ownerId,profile);
    draft=(await ensureAgentDraft(ownerId,profile,job,true)).application;
   }catch(error){
    item.status='needs_info';
    item.message=error instanceof HttpError?error.message:'Utkastet kunne ikke klargjøres.';
    await write(key,run);
    await write('agent:last:'+ownerId,run);
    await recordApplicationNotice(ownerId,job.id,item.message,'needs_review');
    return {processed,reason:'setup_or_plan_changed'};
   }
   if(!draft.letter.trim()||!(await currentTailoredLetter(draft,job))){
    item.status='needs_info';
    item.message=letterNeedsReview;
   }else if(o.mode==='drafts'){
    item.status='draft';
    item.message='Søknadsutkast er lagret fra den gjennomgåtte profilen.';
   }else{
    // Only this candidate and this job remember a verified security stop:
    // no background browser session is spent on a form that will stop again.
    const portalHost=portalHostOf(job.applicationUrl||job.url);
    const knownStep=browserPath&&portalHost?await portalNeedsCandidate(ownerId,job.id,now):null;
    if(knownStep){item.status='needs_info';item.message=knownStep;}else{
    run.updatedAt=new Date().toISOString();await write(key,run);await write('agent:last:'+ownerId,run);
    try{const result=await quickApply(ownerId,job.id,await approvalHash(job,profile),{authorize:async()=>{
     const current=await verifyCurrentAgent(ownerId,profile);
     if(browserPath&&(!current.browserAuthorized||!browserSendingEnabled()))throw new HttpError(409,'Automatisk gjesteinnsending er pauset.');
    },scheduledBrowser:browserPath,scheduledAccount:browserPath&&mandate.portalAccountEmail?{
     email:mandate.portalAccountEmail,authorize:async()=>{
      const current=await verifyCurrentAgent(ownerId,profile);
      if(!current.browserAuthorized||current.portalAccountEmail!==mandate.portalAccountEmail||!browserSendingEnabled())throw new HttpError(409,'Fullmakten til portalkontoer er endret.');
     }
    }:undefined,beforeDispatch:async()=>{await requireFeatureAccess(ownerId);if(used()>o.dailyLimit)throw new HttpError(429,'Dagsgrensen for søknadsforsøk er nådd.');item.attemptedAt=new Date().toISOString();await write(key,run);await write('agent:last:'+ownerId,run);},template:true});const submission='submission' in result?result.submission:undefined;const session='portalSession' in result?result.portalSession:undefined;const delivery=submission?.status||session?.delivery?.status;item.status=delivery==='submitted'?'submitted':['sending','unknown'].includes(delivery||'')?'unknown':'needs_info';item.message=('message' in result?result.message:undefined)||submission?.error||(item.status==='submitted'?'Arbeidsgiveren har bekreftet mottak.':'Arbeidsgiverens skjema trenger nye svar eller samtykke.');item.reason='reason' in result?result.reason:undefined;}catch(error){
     item.status='needs_info';
     item.message=error instanceof HttpError?error.message:'Denne søknaden kunne ikke fullføres. Ingen bekreftet innsending.';
     if(!item.attemptedAt&&error instanceof CloudflareBrowserCapacityError){
      item.status='waiting';
      item.retryAfter=error.retryAfter;
     }else if(!item.attemptedAt&&error instanceof HttpError&&[429,500,502,503,504].includes(error.status))item.retryAfter=new Date(now.getTime()+3600000).toISOString();
    }
    }
   }
  }
  if(browserPath&&item.status==='needs_info'&&!item.attemptedAt&&securityStep(item.message)){const host=portalHostOf(job.applicationUrl||job.url);if(host)await write(candidateStepKey(ownerId,job.id),{until:now.getTime()+14*86400000,seenAt:now.toISOString(),message:item.message});}
  // Only portals Hirlo can fill (direct or catalogued) are handed over. Unknown
  // portals keep their stop so they never use the plan's preparation allowance.
  const handoverPortal=!!applicationTarget(job.applicationUrl||job.url)||supportedPortal(job.applicationUrl||job.url);
  if(o.mode==='automatic'&&handoverPortal&&item.status==='needs_info'&&!item.attemptedAt&&!item.retryAfter&&!candidateDataStop.test(item.message)){
   // Ready handovers have their own daily volume, so the plan's preparation
   // allowance is never flooded and automatic sending is never displaced.
   if(run.items.filter(i=>i.status==='ready').length>=o.dailyLimit){
    item.status='waiting';item.reason??=item.message;
    item.message='Hirlo klargjør denne søknaden ved neste kjøring.';
    item.retryAfter=new Date(Date.parse(nextAgentTime(o,now,false))).toISOString();
   }else try{
    await verifyCurrentAgent(ownerId,profile);
    const {application}=await ensureAgentDraft(ownerId,profile,job,true);
    if(!sameProfileFacts(application.profile,profile)){
     item.message='Åpne søknaden og lagre utkastet med den oppdaterte CV-profilen.';
    }else if(!application.letter.trim()||application.questions?.length||!(await currentTailoredLetter(application,job))){
     item.reason=undefined;
     item.message=application.questions?.length
      ?'Utkastet er lagret, men inneholder spørsmål som må avklares før det sendes.'
      :letterNeedsReview;
    }else{
     item.reason??=item.message;
     item.status='ready';
     // A portal that blocked Hirlo's own browser can only be finished at the employer.
     item.message=needsEmployerBrowser(item.reason)?readyManualMessage:readyWithFormMessage;
    }
   }catch{}
  }
  if(browserPath&&item.status==='needs_info'&&!item.attemptedAt&&!item.retryAfter&&!needsEmployerBrowser(item.message))item.retryAfter=new Date(now.getTime()+86400000).toISOString();
  if(['needs_info','waiting','draft','skipped','ready'].includes(item.status))await write(decisionKey,{fingerprint,jobHash,handoverVersion:1,status:item.status,retryAfter:item.retryAfter,...(recheckDraft?{draftRecheck:true}:{}),updatedAt:new Date().toISOString()});
  run.updatedAt=new Date().toISOString();await write(key,run);await write('agent:last:'+ownerId,run);await notifyMatch(ownerId,job);if(!['draft','skipped'].includes(item.status))await recordApplicationNotice(ownerId,job.id,item.message,item.status==='submitted'?'submitted':item.status==='unknown'?'unknown':item.status==='waiting'?'queued':item.status==='ready'?'ready':'needs_review',undefined,item.reason);
 }
 const last=rows.results.at(-1);
 if(last){run.scan={createdAt:last.created_at,id:last.id,direct:last.direct};await write(key,run);}
 if(rows.results.length<pageSize){scanMore=false;break;}
 if(scheduledBatch)break;
 }
 if(!useSavedJobs&&!processed&&run.searchPending&&run.searchCheckedAt&&Date.now()-Date.parse(run.searchCheckedAt)>300000){delete run.scan;await refreshAgentSearch(ownerId,key,run);scanMore=true;}
 if(scheduledBatch)run.scanPending=scanMore&&used()<o.dailyLimit;
 if(useSavedJobs||scheduledBatch){run.updatedAt=new Date().toISOString();await write(key,run);await write('agent:last:'+ownerId,run);}
 const nextRetryAt=used()<o.dailyLimit?run.items.map(pendingRetry).filter((date):date is string=>!!date&&Date.parse(date)>now.getTime()).sort()[0]:undefined;
 return {processed,submitted:run.items.filter(i=>i.status==='submitted').length,drafts:run.items.filter(i=>i.status==='draft').length,needsInfo:run.items.filter(i=>i.status==='needs_info').length,ready:run.items.filter(i=>i.status==='ready').length,continue:used()<o.dailyLimit&&(run.searchPending||scanMore),nextRetryAt};
 }finally{await db.prepare("DELETE FROM sync_state WHERE id=? AND json_extract(data,'$.token')=?").bind(lock,token).run();}
}
// The queue contains explicit mandates only. Paused and not-yet-due profiles
// never consume the dispatch batch. Leases and the owner lock protect overlapping ticks.
export async function runApplicationAgents(now=new Date(),budgetMs=45000,searchRunsSeparately=false,scheduledBatch=false){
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
   const p=await savedProfile(ownerId),value=await runAgentForOwner(ownerId,now,Math.min(8000,Math.max(0,budgetMs-(Date.now()-started))),searchRunsSeparately,scheduledBatch);processed+=value.processed;
   if(['paused','profile_changed','not_configured'].includes('reason' in value?value.reason||'':'')){await removeQueuedAgent(ownerId,token);continue;}
   const retry=('continue' in value&&value.continue)||('reason' in value&&['running','automatic_paused','schedule_paused'].includes(value.reason||''));
   let due:string;
   if(retry)due=new Date(at+300000).toISOString();
   else{
    const nextScheduled=nextAgentTime(p.onboarding!,now,'reason' in value&&value.reason==='not_due');
    const nextRetry='nextRetryAt' in value?value.nextRetryAt:undefined;
    due=nextRetry&&nextRetry<nextScheduled?nextRetry:nextScheduled;
   }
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
