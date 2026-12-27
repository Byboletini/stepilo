import {needsEmployerBrowser,portalVerificationRequired} from './portal-challenge';
import {fitPortalViewport} from './portal-viewport';
import {personName,personNameInText} from './person-name';
import {portalReason} from './portal-outcomes';
import {applicationQuestionReason,readApplicationForm,validateAnswers} from './recruitee';
import {recruiteeOfficeReceiptScript,recruiteeOfficeScript,type OfficePacket} from './recruitee-office-dom';
import {applicationReadiness} from './application-profile';
import {officeApplicationDraft,preparedOfficeDocuments} from './office-application-package';
import {norm} from './job-match';
import {portalRecipient,recipientGuard,type PortalRecipient} from './portal-recipient';
import {requireFeatureAccess,reserveDeliveryAllowance,settleDeliveryAllowance,reconcileDeliveryAllowance} from './billing';
import {releaseBrowserReservation,reserveBrowserSession} from './browser-budget';
import {deliveryHistory} from './delivery-history';
import {applicationAutofillScript} from './application-autofill';
import {savedApplicationAnswer} from './application-profile';
import {approvalHash,sameProfileFacts} from './approval';
import {profileSchema} from './model';
import {recordApplicationNotice} from './notifications';
import {guestScript,type GuestForm} from './guest-dom';
import {acquireCloudflareBrowser,checkCloudflareBrowserCapacity,closeCloudflareBrowser,CloudflareBrowserCapacityError,connectCloudflareBrowser} from './cloudflare-browser';
import {smartRecruitersScript,type SmartRecruitersPayload} from './smartrecruiters-dom';
import {verifyPortalPrivacy,type PortalPrivacyNotice} from './portal-privacy';
import {supportedPortal} from './portal-host';export {supportedPortal} from './portal-host';import {accountScript,submissionScript} from './portal-dom';import {ensurePortalAccount,portalAccount} from './portal-accounts';import {digest} from './recruitee';
import {env} from 'cloudflare:workers';import {z} from 'zod';import {database,HttpError} from './server';import {encryptCredential,decryptCredential} from './credentials';import {connectCDP} from './cdp';import {buildApplicationDocuments,getDocument,bucket} from './documents';import type {Application,Job,PortalSession,SavedDocument} from './model';
const SERVICE='browserbase';const KEY_CONTEXT='service:browserbase';const API='https://api.browserbase.com/v1';
class PortalCapacityError extends HttpError{constructor(){super(429,'Avslutt en åpen portaløkt før du starter flere.');}}
export const browserConfigSchema=z.object({key:z.string().trim().min(12).max(512).regex(/^[\x21-\x7e]+$/,'API-nøkkelen må kopieres uten mellomrom eller linjeskift.'),projectId:z.string().trim().uuid('Bruk prosjektets UUID fra Browserbase.'),consent:z.literal(true)});
export function isOperator(id:string){return !!env.APP_OPERATOR_USER_ID&&id===env.APP_OPERATOR_USER_ID;}
async function config(){const row=await database().prepare('SELECT encrypted FROM service_credentials WHERE id=?').bind(SERVICE).first<{encrypted:string}>();if(!row)throw new HttpError(503,'Portalnettleseren mangler tilkobling. Eieren må koble til Browserbase i innstillinger først.');try{return JSON.parse(await decryptCredential(KEY_CONTEXT,row.encrypted)) as {key:string;projectId:string};}catch{throw new HttpError(503,'Portaltilkoblingen må legges inn på nytt.');}}
export async function portalBrowserAvailable(){return !!env.HIRLO_BROWSER||await browserReady();}
export async function browserReady(){return !!await database().prepare('SELECT id FROM service_credentials WHERE id=?').bind(SERVICE).first();}
async function provider(path:string,c:{key:string;projectId:string},body?:unknown){let response:Response;try{response=await fetch(API+path,{method:body?'POST':'GET',headers:{'X-BB-API-Key':c.key,Accept:'application/json',...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,redirect:'manual',signal:AbortSignal.timeout(20000)});}catch{throw new HttpError(502,'Fikk ikke kontakt med Browserbase. Prøv igjen om litt.');}
 if(response.status===401||response.status===403)throw new HttpError(422,'Browserbase avviste API-nøkkelen eller tilgangen til prosjektet. Kopier API-nøkkelen fra samme prosjekt som prosjekt-ID-en.');
 if(response.status===404)throw new HttpError(422,'Prosjektet finnes ikke i Browserbase. Kontroller prosjekt-ID-en.');
 if(response.status===402||response.status===429)throw new HttpError(503,'Browserbase har nådd en plan- eller bruksgrense. Kontroller kontoen i Browserbase.');
 if(!response.ok)throw new HttpError(502,'Browserbase kunne ikke behandle forespørselen (HTTP '+response.status+'). Prøv igjen om litt.');
 try{const data:unknown=await response.json();if(!data||typeof data!=='object'||Array.isArray(data))throw Error();return data as Record<string,unknown>;}catch{throw new HttpError(502,'Browserbase svarte i et ukjent format. Prøv igjen om litt.');}}
export async function connectBrowser(ownerId:string,data:z.infer<typeof browserConfigSchema>){if(!isOperator(ownerId))throw new HttpError(403,'Bare eieren kan endre portaltilkoblingen.');await provider('/projects/'+data.projectId,data);const encrypted=await encryptCredential(KEY_CONTEXT,JSON.stringify({key:data.key,projectId:data.projectId}));await database().prepare('INSERT INTO service_credentials (id,encrypted,updated_at) VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET encrypted=excluded.encrypted,updated_at=excluded.updated_at').bind(SERVICE,encrypted,new Date().toISOString()).run();}
type PendingAction={kind:'account'|'send';hash:string;signature:string;expires:number;accountUpdatedAt?:string;accountKind?:string;scheduledAccount?:boolean;profileHash?:string};
type StoredSession=PortalSession&{officeUrl?:string;officePacket?:OfficePacket;recipient?:PortalRecipient;providerId:string;targetId?:string;browserProvider?:'cloudflare';encryptedConnection?:string;application:Application;approvedCvUpload?:{documentId:string;sha256:string;name:string};pendingAction?:PendingAction;accountAttempt?:{kind:string;at:string};};
function safe(data:StoredSession):PortalSession{const {id,jobId,status,target,documents,createdAt,expiresAt,reportedAt,delivery}=data;return {id,jobId,status,target,documents,createdAt,expiresAt,reportedAt,delivery,...(data.officeUrl?{recruiteeOffice:true}: {})};}
export async function portalSessionsFor(ownerId:string){const rows=await database().prepare('SELECT data FROM portal_sessions WHERE owner_id=? ORDER BY created_at DESC LIMIT 100').bind(ownerId).all<{data:string}>();return rows.results.map(r=>safe(JSON.parse(r.data)));}
async function read(ownerId:string,id:string){const row=await database().prepare('SELECT data FROM portal_sessions WHERE owner_id=? AND id=?').bind(ownerId,id).first<{data:string}>();if(!row)throw new HttpError(404,'Portaløkten finnes ikke.');return JSON.parse(row.data) as StoredSession;}
async function sessionConnection(ownerId:string,data:StoredSession){
 if(data.browserProvider==='cloudflare')return connectCloudflareBrowser(data.providerId);
 if(!data.encryptedConnection)throw new HttpError(410,'Portaløkten mangler en gyldig tilkobling.');
 return connectCDP(await decryptCredential(ownerId,data.encryptedConnection));
}
async function releaseSession(data:StoredSession){
 if(data.browserProvider==='cloudflare')return closeCloudflareBrowser(data.providerId);
 await provider('/sessions/'+data.providerId,await config(),{status:'REQUEST_RELEASE'});
}
async function view(ownerId:string,data:StoredSession){
 if(data.browserProvider==='cloudflare'){
  const browser=await sessionConnection(ownerId,data);
  try{
   if(!data.targetId)throw new HttpError(410,'Portaløkten kan ikke åpnes igjen. Start en ny.');
   const attached=await browser.command('Target.attachToTarget',{targetId:data.targetId,flatten:true});
   await fitPortalViewport(browser,String(attached.sessionId));
   const result=await browser.command('Cloudflare.getLiveView',{mode:'tab',expiresInMs:180000},String(attached.sessionId));
   let url:URL;
   try{url=new URL(String(result.devtoolsFrontendUrl||''));}catch{throw new HttpError(502,'Cloudflare kunne ikke åpne portalvisningen.');}
   if(url.origin!=='https://live.browser.run'||url.username||url.password||!url.pathname.startsWith('/ui/')||!url.searchParams.has('wss'))throw new HttpError(502,'Cloudflare returnerte en ukjent portalvisning.');
   return {...safe(data),liveUrl:url.href,liveMode:'tab' as const};
  }finally{browser.close();}
 }
 const c=await config();
 const result=await provider(`/sessions/${data.providerId}/debug`,c);
 const value=String(result.debuggerFullscreenUrl||''),u=new URL(value);
 if(u.protocol!=='https:'||!u.hostname.endsWith('.browserbase.com')&&u.hostname!=='browserbase.com'||value.includes(c.key))throw new HttpError(502,'Nettlesertjenesten ga en ukjent visningsadresse.');
 return {...safe(data),liveUrl:value,liveMode:'embedded' as const};
}
async function startPortalUnlocked(ownerId:string,jobId:string,approvedDocuments?:SavedDocument[],access:'interactive'|'prepare'|'background'='interactive',navigationUrl?:string){const cloud=!!env.HIRLO_BROWSER;const [j,a]=await Promise.all([database().prepare('SELECT data FROM jobs WHERE id=? AND owner_id=?').bind(jobId,ownerId).first<{data:string}>(),database().prepare('SELECT data FROM applications WHERE job_id=? AND owner_id=?').bind(jobId,ownerId).first<{data:string}>()]);if(!j||!a)throw new HttpError(400,'Lagre søknadsutkastet først.');const job=JSON.parse(j.data) as Job;job.url=job.applicationUrl||job.url;if(job.expires&&Date.parse(job.expires)<Date.now())throw new HttpError(410,'Stillingen er utløpt.');const application=JSON.parse(a.data) as Application;if(!supportedPortal(job.url))throw new HttpError(422,'Denne portaladressen er ikke støttet i portalnettleseren ennå.');if(!application.letter.trim()||!application.profile.name.trim())throw new HttpError(400,'Fyll inn navn og søknadstekst først.');
 const existing=await database().prepare("SELECT data FROM portal_sessions WHERE owner_id=? AND job_id=? AND json_extract(data,'$.status')='active' AND json_extract(data,'$.expiresAt')>? ORDER BY created_at DESC LIMIT 1").bind(ownerId,jobId,new Date().toISOString()).first<{data:string}>();if(existing){if(access!=='interactive'&&!approvedDocuments)throw new HttpError(409,'Du har allerede en åpen økt for denne stillingen. Hirlo lar deg fullføre den selv.');const data=JSON.parse(existing.data) as StoredSession;if(navigationUrl&&data.officeUrl!==navigationUrl)throw new HttpError(409,'En annen portaløkt er allerede åpen. Avslutt den før du sender.');if(approvedDocuments&&JSON.stringify(data.documents.map(d=>d.id).sort())!==JSON.stringify(approvedDocuments.map(d=>d.id).sort()))throw new HttpError(409,'En annen portalpakke er allerede åpen. Avslutt den før denne kjøringen.');if(data.application.updatedAt!==application.updatedAt)throw new HttpError(409,'En økt med et eldre utkast er allerede åpen. Avslutt den før du starter en ny.');return access==='interactive'?view(ownerId,data):safe(data);}
 const active=await database().prepare("SELECT count(*) AS n FROM portal_sessions WHERE owner_id=? AND json_extract(data,'$.status')='active' AND json_extract(data,'$.expiresAt')>?").bind(ownerId,new Date().toISOString()).first<{n:number}>();if((active?.n||0)>=2)throw new PortalCapacityError();
 if(cloud)await checkCloudflareBrowserCapacity();
 const recipient=await portalRecipient(job);
 const reservation=await reserveBrowserSession(ownerId);
 const documents=approvedDocuments||await buildApplicationDocuments(ownerId,application,job);
 let providerId:string,encryptedConnection:string|undefined;
 // A paused challenge needs time for the candidate to open the same browser.
 const keepAlive=300000;
 if(cloud){
  try{
   providerId=await acquireCloudflareBrowser(keepAlive);
  }catch(error){
   if(error instanceof CloudflareBrowserCapacityError)await releaseBrowserReservation(reservation);
   throw error;
  }
 }else{
  const c=await config();
  const created=await provider('/sessions',c,{projectId:c.projectId,region:'eu-central-1',keepAlive:true,timeout:300,browserSettings:{recordSession:false,logSession:false,solveCaptchas:false,viewport:{width:1280,height:900}}});
  providerId=String(created.id||'');const connectUrl=String(created.connectUrl||'');
  if(!/^[a-zA-Z0-9-]{10,100}$/.test(providerId)||!connectUrl)throw new HttpError(502,'Nettlesertjenesten opprettet ingen gyldig økt.');
  encryptedConnection=await encryptCredential(ownerId,connectUrl);
 }
 const createdAt=new Date().toISOString();
 const data:StoredSession={id:crypto.randomUUID(),jobId,status:'active',target:job.url,documents,createdAt,expiresAt:new Date(Date.now()+(cloud?keepAlive:300000)).toISOString(),providerId,...(cloud?{browserProvider:'cloudflare'}:{encryptedConnection}),application,recipient,...(navigationUrl?{officeUrl:navigationUrl}: {})};
 try{
  await database().prepare('INSERT INTO portal_sessions (id,owner_id,job_id,data,created_at) VALUES (?,?,?,?,?)').bind(data.id,ownerId,jobId,JSON.stringify(data),createdAt).run();
 }catch(error){await releaseSession(data).catch(()=>{});throw error;}
 try{const browser=await sessionConnection(ownerId,data);try{const targets=await browser.command('Target.getTargets');const page=(targets.targetInfos as {targetId:string;type:string}[]).find(t=>t.type==='page');const targetId=page?.targetId??(cloud?String((await browser.command('Target.createTarget',{url:'about:blank'})).targetId||''):'');if(!targetId)throw Error('No page');if(cloud){data.targetId=targetId;await storeSession(ownerId,data);}const attached=await browser.command('Target.attachToTarget',{targetId,flatten:true});if(cloud)await fitPortalViewport(browser,String(attached.sessionId));await browser.command('Page.navigate',{url:recipient?`https://jobs.smartrecruiters.com/oneclick-ui/company/${encodeURIComponent(recipient.board)}/publication/${recipient.publicationId}?dcr_ci=${encodeURIComponent(recipient.board)}`:navigationUrl||job.url},String(attached.sessionId));}finally{browser.close();}}catch{await releaseSession(data).catch(()=>{});data.status='closed';await database().prepare('UPDATE portal_sessions SET data=? WHERE id=?').bind(JSON.stringify(data),data.id).run();throw new HttpError(502,'Portalnettleseren kunne ikke åpnes. Økten er avsluttet.');}try{return access==='interactive'?await view(ownerId,data):safe(data);}catch(e){await releaseSession(data).catch(()=>{});data.status='closed';await database().prepare('UPDATE portal_sessions SET data=? WHERE id=?').bind(JSON.stringify(data),data.id).run();throw e;}
}
export const autofillScript=applicationAutofillScript;
export async function fillPortal(ownerId:string,id:string,guest?:{title:string;company:string;postingPath?:string;accountEmail?:string;screening?:{label:string;value:string|boolean}[]}){await requireFeatureAccess(ownerId);const data=await read(ownerId,id);await requireSessionProvider(data);if(new URL(data.target).hostname==='jobs.smartrecruiters.com'&&!data.recipient)throw new HttpError(409,'Start en ny portaløkt for å kontrollere mottakeren.');if(data.status!=='active'||Date.parse(data.expiresAt)<Date.now())throw new HttpError(410,'Portaløkten er utløpt. Start en ny.');const row=await database().prepare('SELECT data FROM applications WHERE id=? AND owner_id=?').bind(data.application.id,ownerId).first<{data:string}>();if(!row||JSON.parse(row.data).updatedAt!==data.application.updatedAt)throw new HttpError(409,'Utkastet er endret. Avslutt økten og åpne en ny søknadspakke.');const doc=await getDocument(ownerId,data.documents.find(d=>d.kind==='cv')!.id);const object=await bucket().get(doc.key);if(!object)throw new HttpError(404,'CV-dokumentet mangler.');const bytes=new Uint8Array(await object.arrayBuffer());let encoded='';for(let i=0;i<bytes.length;i+=8192)encoded+=String.fromCharCode(...bytes.slice(i,i+8192));const browser=await sessionConnection(ownerId,data);try{const targets=await browser.command('Target.getTargets');const page=(targets.targetInfos as {targetId:string;type:string;url:string}[]).find(t=>t.type==='page'&&t.url.startsWith(new URL(data.target).origin+'/'));if(!page)throw new HttpError(409,'Åpne arbeidsgiverens søknadsskjema i portalvinduet først.');const attached=await browser.command('Target.attachToTarget',{targetId:page.targetId,flatten:true});const payload={origin:new URL(data.target).origin,name:personName(data.application.profile.name),email:guest?.accountEmail||data.application.profile.email,phone:data.application.profile.phone,letter:personNameInText(data.application.letter,data.application.profile.name),cv:btoa(encoded),cvName:doc.name,recipient:data.recipient,guest:guest?{title:guest.title,company:guest.company,postingPath:guest.postingPath,scheduled:guest.screening!==undefined}:undefined};
 let answers=guest?.screening;
 if(answers===undefined){
 const inspected=await browser.command('Runtime.evaluate',{expression:autofillScript({...payload,name:'',email:'',phone:'',letter:'',cv:'',mode:'inspect'}),returnByValue:true,awaitPromise:true},String(attached.sessionId));
 const labels=((inspected.result as {value?:{labels?:unknown}})?.value)?.labels;const jobRow=await database().prepare('SELECT data FROM jobs WHERE id=? AND owner_id=?').bind(data.jobId,ownerId).first<{data:string}>();const job=jobRow?JSON.parse(jobRow.data) as Job:null;
 answers=job&&Array.isArray(labels)?labels.filter((v):v is string=>typeof v==='string'&&v.length<=2000).slice(0,100).flatMap(label=>{const value=savedApplicationAnswer(data.application.profile,job,label);return value===undefined?[]:[{label,value}];}):[];
 }
 const result=await browser.command('Runtime.evaluate',{expression:autofillScript({...payload,answers}),returnByValue:true,awaitPromise:true},String(attached.sessionId));if(result.exceptionDetails)throw new HttpError(502,'Skjemaet kunne ikke fylles automatisk. Du kan fortsette i portalvinduet.');return ((result.result as {value?:unknown})?.value)||{filled:0,files:0};}finally{browser.close();}}
export async function finishPortal(ownerId:string,id:string,reported:boolean){const data=await read(ownerId,id);if(data.status!=='active')return safe(data);if(reported)await database().prepare('INSERT OR IGNORE INTO sync_state (id,data) VALUES (?,?)').bind('submit:'+ownerId+':'+data.jobId,JSON.stringify({sessionId:id,reportedAt:new Date().toISOString(),manual:true})).run();await releaseSession(data);data.status=reported?'reported':'closed';if(reported)data.reportedAt=new Date().toISOString();await database().prepare('UPDATE portal_sessions SET data=? WHERE id=? AND owner_id=?').bind(JSON.stringify(data),id,ownerId).run();return safe(data);}

export async function startPortal(ownerId:string,jobId:string,access:'interactive'|'prepare'|'background'='interactive',office?:{url:string;documents:SavedDocument[]}){await requireFeatureAccess(ownerId);if(await deliveryHistory(ownerId,jobId))throw new HttpError(409,'Søknaden er allerede sendt eller venter på avklaring.');const id='portal-start:'+ownerId;const token=crypto.randomUUID();const now=Date.now();const acquired=await database().prepare("INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data WHERE CAST(json_extract(sync_state.data,'$.until') AS INTEGER)<? RETURNING id").bind(id,JSON.stringify({token,until:now+90000}),now).first();if(!acquired)throw new HttpError(409,'En portaløkt opprettes allerede. Vent litt før du prøver igjen.');try{return await startPortalUnlocked(ownerId,jobId,office?.documents,access,office?.url);}finally{await database().prepare("DELETE FROM sync_state WHERE id=? AND json_extract(data,'$.token')=?").bind(id,token).run();}}

export async function disconnectBrowser(ownerId:string){if(!isOperator(ownerId))throw new HttpError(403,'Bare eieren kan koble fra portaltilkoblingen.');const c=await config();const rows=await database().prepare("SELECT id,owner_id,data FROM portal_sessions WHERE json_extract(data,'$.status')='active' AND json_extract(data,'$.browserProvider') IS NULL LIMIT 200").all<{id:string;owner_id:string;data:string}>();for(const row of rows.results){const data=JSON.parse(row.data) as StoredSession;await provider('/sessions/'+data.providerId,c,{status:'REQUEST_RELEASE'}).catch(()=>{});data.status='closed';await database().prepare('UPDATE portal_sessions SET data=? WHERE id=? AND owner_id=?').bind(JSON.stringify(data),row.id,row.owner_id).run();}await database().prepare('DELETE FROM service_credentials WHERE id=?').bind(SERVICE).run();}

async function storeSession(ownerId:string,data:StoredSession){await database().prepare('UPDATE portal_sessions SET data=? WHERE id=? AND owner_id=?').bind(JSON.stringify(data),data.id,ownerId).run();}
async function requireSessionProvider(data:StoredSession){
 if(!(data.browserProvider==='cloudflare'?env.HIRLO_BROWSER:await browserReady()))throw new HttpError(503,'Portaltilkoblingen er deaktivert.');
}
async function activeSession(ownerId:string,id:string,readOnly=false){
 if(!readOnly)await requireFeatureAccess(ownerId);const data=await read(ownerId,id);await requireSessionProvider(data);if(data.status!=='active'||Date.parse(data.expiresAt)<Date.now())throw new HttpError(410,'Portaløkten er utløpt. Start en ny.');
 const [a,j]=await Promise.all([database().prepare('SELECT data FROM applications WHERE id=? AND owner_id=?').bind(data.application.id,ownerId).first<{data:string}>(),database().prepare('SELECT data FROM jobs WHERE id=? AND owner_id=?').bind(data.jobId,ownerId).first<{data:string}>()]);const current=a?JSON.parse(a.data) as Application:null;if(!current||!j||current.updatedAt!==data.application.updatedAt||data.officeUrl&&JSON.stringify(current)!==JSON.stringify(data.application))throw new HttpError(409,'Søknaden er endret. Start en ny portaløkt.');const job=JSON.parse(j.data) as Job;if((job.applicationUrl||job.url)!==data.target||job.expires&&Date.parse(job.expires)<Date.now())throw new HttpError(409,'Stillingen eller mottakeradressen er endret. Start fra stillingen på nytt.');return data;
}
async function evaluatePortal(ownerId:string,data:StoredSession,expression:string){const browser=await sessionConnection(ownerId,data);try{const targets=await browser.command('Target.getTargets');const origin=new URL(data.target).origin;const pages=(targets.targetInfos as {type:string;targetId:string;url:string}[]).filter(t=>{try{return t.type==='page'&&new URL(t.url).origin===origin;}catch{return false;}});if(pages.length!==1)throw new HttpError(409,'Velg ett skjema hos den opprinnelige arbeidsgiveren i portalvinduet.');const attached=await browser.command('Target.attachToTarget',{targetId:pages[0].targetId,flatten:true});if(origin==='https://jobs.smartrecruiters.com'&&!data.recipient)throw new HttpError(409,'Start en ny portaløkt for å kontrollere mottakeren før du deler opplysninger.');const guarded=data.recipient?recipientGuard(data.recipient,expression):expression;const result=await browser.command('Runtime.evaluate',{expression:guarded,returnByValue:true,awaitPromise:true},String(attached.sessionId));if(result.exceptionDetails)throw new HttpError(502,'Siden ble endret under handlingen. Kontroller resultatet i portalvinduet.');return ((result.result as {value?:Record<string,unknown>})?.value)||{};}finally{browser.close();}}
async function actionLock<T>(ownerId:string,id:string,run:()=>Promise<T>){const key='portal-action:'+ownerId+':'+id;const token=crypto.randomUUID();const acquired=await database().prepare("INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data WHERE CAST(json_extract(sync_state.data,'$.until') AS INTEGER)<? RETURNING id").bind(key,JSON.stringify({token,until:Date.now()+90000}),Date.now()).first();if(!acquired)throw new HttpError(409,'En portalhandling pågår allerede. Vent på resultatet.');try{return await run();}finally{await database().prepare("DELETE FROM sync_state WHERE id=? AND json_extract(data,'$.token')=?").bind(key,token).run();}}
export type ScheduledPortalAccount={email:string;authorize:()=>Promise<void>};
type AccountAction=ScheduledPortalAccount&{intent:'register'|'login'};
const accountRegistrationKey=(ownerId:string,host:string)=>'account-register:'+ownerId+':'+host;

export async function preparePortalAccount(ownerId:string,id:string,scheduled?:AccountAction){
 return actionLock(ownerId,id,async()=>{
  const data=await activeSession(ownerId,id),url=new URL(data.target);
  const plan=await evaluatePortal(ownerId,data,accountScript({origin:url.origin,mode:'inspect',scheduled:scheduled?.intent}));
  if(plan.blocked)throw new HttpError(422,String(plan.blocked));
  if(typeof plan.signature!=='string')throw new HttpError(422,'Kontoskjemaet støttes ikke.');
  if(plan.kind==='register'&&(data.accountAttempt?.kind==='register'||await database().prepare('SELECT id FROM sync_state WHERE id=?').bind(accountRegistrationKey(ownerId,url.hostname)).first()))
   throw new HttpError(409,'Konto-opprettelse er allerede forsøkt. Kontroller e-post og portalen før du prøver manuelt.');
  await scheduled?.authorize();
  const account=plan.kind==='open'?null:scheduled?.intent==='login'?await portalAccount(ownerId,url.hostname):await ensurePortalAccount(ownerId,data.target,scheduled?.email);
  if(account&&scheduled&&account.email.toLowerCase()!==scheduled.email.toLowerCase())throw new HttpError(422,'Den lagrede portalkontoen bruker en annen e-postadresse enn Hirlo-innloggingen.');
  const hash=await digest(JSON.stringify([id,plan.signature,account?.updated_at,data.application.updatedAt]));
  data.pendingAction={kind:'account',hash,signature:plan.signature,expires:Date.now()+120000,accountUpdatedAt:account?.updated_at,accountKind:String(plan.kind),scheduledAccount:!!scheduled};
  await storeSession(ownerId,data);
  return {kind:plan.kind,label:plan.label,terms:plan.terms,links:plan.links||[],target:url.origin,email:account?.email,hash};
 });
}
export async function performPortalAccount(ownerId:string,id:string,hash:string,scheduled?:AccountAction){
 return actionLock(ownerId,id,async()=>{
  const data=await activeSession(ownerId,id),plan=data.pendingAction;
  if(!plan||plan.kind!=='account'||plan.hash!==hash||plan.expires<Date.now()||!!plan.scheduledAccount!==!!scheduled)throw new HttpError(409,'Godkjenningen er utløpt. Kontroller kontoskjemaet igjen.');
  const url=new URL(data.target);
  const account=plan.accountKind==='open'?null:await portalAccount(ownerId,url.hostname);
  if(account&&(account.updated_at!==plan.accountUpdatedAt||scheduled&&account.email.toLowerCase()!==scheduled.email.toLowerCase()))
   throw new HttpError(409,'Kontodata er endret. Godkjenn igjen.');
  const input={origin:url.origin,scheduled:scheduled?.intent};
  const current=await evaluatePortal(ownerId,data,accountScript({...input,mode:'inspect'}));
  if(current.blocked||current.signature!==plan.signature)throw new HttpError(422,'Kontoskjemaet er endret eller krever manuell kontroll. Kontroller på nytt.');
  await scheduled?.authorize();
  const registerKey=accountRegistrationKey(ownerId,url.hostname),registerToken=crypto.randomUUID();
  if(plan.accountKind==='register'&&!await database().prepare('INSERT OR IGNORE INTO sync_state (id,data) VALUES (?,?) RETURNING id').bind(registerKey,JSON.stringify({token:registerToken,at:new Date().toISOString()})).first())
   throw new HttpError(409,'Konto-opprettelse er allerede forsøkt hos denne portalen. Kontroller portalen og e-posten din.');
  const clearAttempt=async()=>{
   if(plan.accountKind==='register')await database().prepare("DELETE FROM sync_state WHERE id=? AND json_extract(data,'$.token')=?").bind(registerKey,registerToken).run();
   delete data.accountAttempt;
   await storeSession(ownerId,data);
  };
  delete data.pendingAction;
  data.accountAttempt={kind:plan.accountKind||'account',at:new Date().toISOString()};
  await storeSession(ownerId,data);
  try{await scheduled?.authorize();}catch(error){await clearAttempt();throw error;}
  const result=await evaluatePortal(ownerId,data,accountScript({...input,mode:'execute',expected:plan.signature,name:personName(data.application.profile.name),email:account?.email,password:account?.password}));
  if(result.blocked){await clearAttempt();throw new HttpError(422,String(result.blocked));}
  return {performed:!!result.performed,kind:result.kind,message:result.kind==='open'?'Innloggingen er åpnet. Kontroller kontoskjemaet på nytt.':'Kontohandlingen er utført. Fullfør eventuell e-postbekreftelse eller engangskode i portalen. Ingen søknad er sendt.'};
 });
}
type BrowserSubmission={guest?:GuestForm;accountEmail?:string;office?:OfficePacket};
async function submissionPayload(ownerId:string,data:StoredSession,browser?:BrowserSubmission){const cv=data.documents.find(d=>d.kind==='cv');if(!cv)throw new HttpError(400,'CV mangler.');const doc=await getDocument(ownerId,cv.id);const object=await bucket().get(doc.key);if(!object)throw new HttpError(400,'CV-dokumentet mangler.');const bytes=await object.arrayBuffer();const cvDigest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');return {origin:new URL(data.target).origin,cvName:cv.name,cvSize:bytes.byteLength,cvDigest,guest:browser?.guest,email:browser?.accountEmail||data.application.profile.email,name:personName(data.application.profile.name),letter:personNameInText(data.application.letter,data.application.profile.name)};}
async function portalSubmissionScript(ownerId:string,data:StoredSession,mode:'inspect'|'execute',browser?:BrowserSubmission,expected?:string){
 const office=browser?.office||data.officePacket;
 if(office)return recruiteeOfficeScript({...office,mode,expected});
 if(data.recipient){
  const payload=await submissionPayload(ownerId,data);
  const cv=data.documents.find(document=>document.kind==='cv')!;
  return smartRecruitersScript({recipient:data.recipient,mode:mode==='inspect'?'review':'send',expected,
   name:payload.name,email:payload.email,phone:data.application.profile.phone,phoneCountry:data.application.profile.applicationProfile?.residenceCountry,
   location:data.application.profile.location,letter:payload.letter,cvName:cv.name,cvDigest:payload.cvDigest,
   cvPreviouslyUploaded:data.approvedCvUpload?.documentId===cv.id&&data.approvedCvUpload?.sha256===payload.cvDigest&&data.approvedCvUpload?.name===cv.name});
 }
 return submissionScript({...await submissionPayload(ownerId,data,browser),mode,expected});
}
export async function preparePortalSend(ownerId:string,id:string,browser?:BrowserSubmission){return actionLock(ownerId,id,async()=>{const data=await activeSession(ownerId,id);if(data.delivery)throw new HttpError(409,'En innsending er allerede forsøkt i denne økten. Kontroller leveringsstatus.');const locked=await database().prepare('SELECT id FROM sync_state WHERE id=?').bind('submit:'+ownerId+':'+data.jobId).first();if(locked)throw new HttpError(409,'Søknaden er allerede sendt eller venter på avklaring.');const plan=await evaluatePortal(ownerId,data,await portalSubmissionScript(ownerId,data,'inspect',browser));if(plan.blocked)throw new HttpError(422,String(plan.blocked));if(typeof plan.signature!=='string')throw new HttpError(422,'Skjemaet krever manuell sending.');const hash=await digest(JSON.stringify([id,plan.signature,data.application]));data.pendingAction={kind:'send',hash,signature:plan.signature,expires:Date.now()+120000};await storeSession(ownerId,data);return {hash,target:new URL(data.target).origin,fields:plan.fields,label:plan.label};});}
export async function sendPortalApplication(ownerId:string,id:string,hash:string,automatic?:{authorize:()=>Promise<void>;beforeDispatch?:()=>Promise<void>;browser?:BrowserSubmission}){return actionLock(ownerId,id,async()=>{const data=await activeSession(ownerId,id);const plan=data.pendingAction;if(!plan||plan.kind!=='send'||plan.hash!==hash||plan.expires<Date.now())throw new HttpError(409,'Godkjenningen er utløpt. Kontroller og godkjenn skjemaet på nytt.');if(plan.profileHash)await verifyContinuationApproval(ownerId,data,plan.profileHash);const current=await evaluatePortal(ownerId,data,await portalSubmissionScript(ownerId,data,'inspect',automatic?.browser));if(current.blocked||current.signature!==plan.signature)throw new HttpError(409,'Skjemaet er endret. Kontroller og godkjenn igjen.');const key='submit:'+ownerId+':'+data.jobId;const token=crypto.randomUUID();const acquired=await database().prepare('INSERT OR IGNORE INTO sync_state (id,data) VALUES (?,?) RETURNING id').bind(key,JSON.stringify({token,sessionId:id,createdAt:new Date().toISOString()})).first();if(!acquired)throw new HttpError(409,'En søknad til stillingen er allerede sendt eller venter på avklaring.');data.delivery={status:'sending',updatedAt:new Date().toISOString()};delete data.pendingAction;await storeSession(ownerId,data);
 let allowance:string|undefined;try{await requireFeatureAccess(ownerId);allowance=await reserveDeliveryAllowance(ownerId,data.jobId);if(automatic){await automatic.authorize();await automatic.beforeDispatch?.();await automatic.authorize();}}catch(error){if(allowance)await settleDeliveryAllowance(ownerId,allowance,'rejected');delete data.delivery;data.pendingAction=plan;await database().prepare("DELETE FROM sync_state WHERE id=? AND json_extract(data,'$.token')=?").bind(key,token).run();await storeSession(ownerId,data);throw error;}
 try{const result=await evaluatePortal(ownerId,data,await portalSubmissionScript(ownerId,data,'execute',automatic?.browser,plan.signature));if(result.blocked){await settleDeliveryAllowance(ownerId,allowance!,'rejected');delete data.delivery;await database().prepare("DELETE FROM sync_state WHERE id=? AND json_extract(data,'$.token')=?").bind(key,token).run();await storeSession(ownerId,data);throw new HttpError(422,String(result.blocked));}const proof=await pollPortalReceipt(ownerId,data);data.delivery={status:proof.confirmed?'submitted':'unknown',updatedAt:new Date().toISOString(),evidence:proof.confirmed?String(proof.evidence||''):undefined};}
 catch(e){if(!data.delivery)throw e;data.delivery={status:'unknown',updatedAt:new Date().toISOString()};}await storeSession(ownerId,data);await settleDeliveryAllowance(ownerId,allowance!,data.delivery?.status==='submitted'?'confirmed':'unknown');return {session:safe(data)};
 });}
async function pollPortalReceipt(ownerId:string,data:StoredSession){
 const officeUrl=data.officeUrl;
 let proof:Record<string,unknown>={};
 const script=officeUrl?recruiteeOfficeReceiptScript(officeUrl):data.recipient?smartRecruitersScript({recipient:data.recipient,mode:'receipt'}):submissionScript({origin:new URL(data.target).origin,mode:'receipt'});
 const attempts=officeUrl?12:5;
 for(let n=0;n<attempts;n++){proof=await evaluatePortal(ownerId,data,script);if(proof.confirmed)return proof;if(n+1<attempts)await new Promise(resolve=>setTimeout(resolve,officeUrl?500:350));}
 return proof;
}
export async function checkPortalDelivery(ownerId:string,id:string){
 return actionLock(ownerId,id,async()=>{
  const data=await activeSession(ownerId,id,true);
  if(!data.delivery)throw new HttpError(400,'Ingen innsending er forsøkt i denne økten.');
  if(data.delivery.status==='submitted')return {session:safe(data)};
  const receipt=data.officeUrl?recruiteeOfficeReceiptScript(data.officeUrl)
   :data.recipient?smartRecruitersScript({recipient:data.recipient,mode:'receipt'})
   :submissionScript({origin:new URL(data.target).origin,mode:'receipt'});
  const proof=await evaluatePortal(ownerId,data,receipt);
  if(proof.confirmed){
   data.delivery={status:'submitted',updatedAt:new Date().toISOString(),evidence:String(proof.evidence||'')};
   await storeSession(ownerId,data);
   await reconcileDeliveryAllowance(ownerId);
   if(data.officeUrl)await recordPortalOutcome(ownerId,safe(data)).catch(()=>{});
  }
  return {session:safe(data)};
 });
}

async function officeAttachment(ownerId:string,data:StoredSession,kind:'cv'|'letter'){
 const document=data.documents.find(item=>item.kind===kind);
 if(!document)throw new HttpError(409,'CV-en eller søknadsbrevet mangler.');
 const stored=await getDocument(ownerId,document.id),object=await bucket().get(stored.key);
 if(!object)throw new HttpError(409,'CV-en eller søknadsbrevet mangler.');
 const bytes=new Uint8Array(await object.arrayBuffer()),hash=await crypto.subtle.digest('SHA-256',bytes);
 let binary='';for(let offset=0;offset<bytes.length;offset+=8192)binary+=String.fromCharCode(...bytes.subarray(offset,offset+8192));
 return {name:document.name,digest:Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,'0')).join(''),bytes:btoa(binary)};
}

export async function sendRecruiteeOfficeApplication(ownerId:string,input:{jobId:string;applicationRevision:string;formFingerprint:string;locations:string[]}){
 const {job,application}=await officeApplicationDraft(ownerId,input);
 const db=database();
 if(!applicationReadiness(application.profile,job).ready)throw new HttpError(422,'Søknaden eller søknadsprofilen mangler opplysninger.');
 if(await deliveryHistory(ownerId,job.id))throw new HttpError(409,'Søknaden er allerede sendt eller venter på avklaring.');
 const form=await readApplicationForm(job,true);
 if(!form.office||form.blocked||form.fingerprint!==input.formFingerprint||norm(form.title)!==norm(job.title)||norm(form.company)!==norm(job.company))
  throw new HttpError(409,'Arbeidsgiverens skjema er endret. Åpne gjennomgangen på nytt og kontroller arbeidsstedene.');
 validateAnswers(form,application.profile,{});
 if(!input.locations.length||new Set(input.locations).size!==input.locations.length||!form.office.multiple&&input.locations.length!==1||
    input.locations.some(value=>!form.office!.options.some(option=>option.value===value)))throw new HttpError(422,'Velg et arbeidssted fra arbeidsgiverens skjema.');
 if(!await portalBrowserAvailable())throw new HttpError(503,'Innsending med stedsvalg er midlertidig utilgjengelig. Søknaden er lagret som utkast.');
 const documents=await preparedOfficeDocuments(ownerId,application,job);
 const session=await startPortal(ownerId,job.id,'prepare',{url:form.office.url,documents});
 try{
  const data=await activeSession(ownerId,session.id);
  const authorize=async()=>{
   const current=await activeSession(ownerId,session.id);
   const saved=await db.prepare('SELECT data FROM profiles WHERE owner_id=?').bind(ownerId).first<{data:string}>();
   if(JSON.stringify(current.application)!==JSON.stringify(application)||!saved||!sameProfileFacts(application.profile,profileSchema.parse(JSON.parse(saved.data))))
    throw new HttpError(409,'Søknaden eller CV-profilen er endret. Kontroller den på nytt.');
  };
  const {email,phone}=application.profile;
   const name=personName(application.profile.name);
   const [cv,letterFile]=await Promise.all([officeAttachment(ownerId,data,'cv'),officeAttachment(ownerId,data,'letter')]);
  const packet:OfficePacket={office:form.office,title:form.title,selected:input.locations,profile:{name,email,phone},letter:personNameInText(application.letter,application.profile.name),
   cv:{name:cv.name,digest:cv.digest},letterFile:{name:letterFile.name,digest:letterFile.digest}};
   // Keep the exact approved locations and document hashes for a manual challenge handoff.
   data.officePacket=packet;
   await storeSession(ownerId,data);
  const checkScript=recruiteeOfficeScript({...packet,mode:'check'});
  let checked:Record<string,unknown>={};
  for(let attempt=0;attempt<12;attempt++){
   checked=await evaluatePortal(ownerId,data,checkScript).catch(error=>{
    if(error instanceof HttpError&&error.status===409)return {waiting:true};throw error;
   });
   if(checked.ready||checked.blocked)break;
   await new Promise(resolve=>setTimeout(resolve,450));
  }
   if(!checked.ready)throw new HttpError(422,String(checked.blocked||(checked.challenge?'Arbeidsgiveren ber om en sikkerhetskontroll før sending.':'Arbeidsgiverens skjema kunne ikke åpnes. Ingen søknad er sendt.')));
  await authorize();
  const filled=await evaluatePortal(ownerId,data,recruiteeOfficeScript({...packet,cv,letterFile,mode:'fill'}));
  if(!filled.filled)throw new HttpError(422,String(filled.blocked||'Arbeidsgiverens skjema er endret. Ingen søknad er sendt.'));
  const browser={office:packet};
  const plan=await preparePortalSend(ownerId,session.id,browser);
  const result=await sendPortalApplication(ownerId,session.id,plan.hash,{authorize,browser});
  await recordPortalOutcome(ownerId,result.session).catch(()=>{});
  return {session:result.session.delivery?.status==='submitted'?await finishPortal(ownerId,session.id,false).catch(()=>result.session):result.session};
 }catch(error){
  const current=await read(ownerId,session.id);
   if(!current.delivery&&current.officePacket&&error instanceof HttpError&&!needsEmployerBrowser(error.message)&&
      ['verification','one_time_code'].includes(portalReason(error.message))){
    await recordApplicationNotice(ownerId,job.id,error.message,'needs_review',safe(current));
    return {session:safe(current),message:error.message};
   }
  if(!current.delivery)await finishPortal(ownerId,session.id,false).catch(()=>{});
  throw error;
 }
}

// Called only after the signed-in per-job quick-apply approval, never maintenance.
// Only feed-backed postings may identify their employer by the exact ATS board
// and posting ID when the application page shows a title but no employer text.
export function hostedPostingPath(job:Job){
 if(job.source!=='employer')return;
 const listing=new URL(job.url),target=new URL(job.applicationUrl||job.url);
 // A hosted Greenhouse job may show only the brand instead of the legal company name.
 // Require the exact board and posting from the employer feed as well as a matching heading.
 if(['job-boards.greenhouse.io','job-boards.eu.greenhouse.io'].includes(listing.hostname)){
  const posting=/^\/([a-zA-Z0-9_-]{1,100})\/jobs\/(\d{1,20})\/?$/.exec(listing.pathname);
  if(!posting||listing.protocol!=='https:'||listing.port||listing.origin!==target.origin||
     job.sourceId!=='greenhouse:'+posting[1]+':'+posting[2]||target.pathname!==listing.pathname||
     [listing,target].some(u=>u.username||u.password||[...u.searchParams.keys()].some(k=>!/^utm_|^gh_src$/i.test(k))))return;
  return listing.pathname.replace(/\/$/,'').toLowerCase();
 }
 const provider=listing.hostname==='jobs.ashbyhq.com'?'ashby':['jobs.lever.co','jobs.eu.lever.co'].includes(listing.hostname)?'lever':undefined;
 if(!provider||listing.origin!==target.origin)return;
 const match=listing.pathname.match(/^\/([a-z0-9_-]{1,100})\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\/?$/i);
 if(!match)return;
 const [,board,id]=match,postingPath=('/'+board+'/'+id).toLowerCase();
 const knownId=provider==='lever'?id:job.url;
 if(job.sourceId!==provider+':'+board+':'+knownId)return;
 return [postingPath,postingPath+'/apply',postingPath+'/application'].includes(target.pathname.toLowerCase().replace(/\/$/,''))?postingPath:undefined;
}

export async function applyAsGuest(ownerId:string,job:Job,verifyApproval:()=>Promise<void>,beforeDispatch?:()=>Promise<void>,scheduledGuest=false,scheduledAccount?:ScheduledPortalAccount,expected?:Application){
 const prior=await database().prepare("SELECT data FROM portal_sessions WHERE owner_id=? AND job_id=? AND json_extract(data,'$.delivery.status') IN ('submitted','sending','unknown') ORDER BY created_at DESC LIMIT 1").bind(ownerId,job.id).first<{data:string}>();const previous=prior?safe(JSON.parse(prior.data)):null;if(previous)return {portalSession:previous,needsReview:previous.delivery?.status!=='submitted',message:previous.delivery?.status==='submitted'?'Søknad og CV er mottatt i portalen.':'Innsending er allerede forsøkt. Mottak må avklares; Hirlo sender ikke på nytt.'};
 const cloud=!!env.HIRLO_BROWSER;
 if(!await portalBrowserAvailable())return {needsReview:true,message:'Gjesteinnsending kunne ikke forsøkes fordi portalnettleseren mangler tilkobling. Åpne stillingen for å fullføre selv.'};
 await verifyApproval();
 const session=await startPortal(ownerId,job.id,scheduledGuest?'background':'prepare');
 const origin=new URL(session.target).origin;
 try{
 const initial=await activeSession(ownerId,session.id);
 if(expected&&JSON.stringify(expected)!==JSON.stringify(initial.application))throw new HttpError(409,'Utkastet ble endret under klargjøring. Åpne og kontroller søknaden.');
 if(initial.recipient){
  const result=await runSmartRecruiters(ownerId,job,initial.application,initial.documents,initial.recipient,verifyApproval,beforeDispatch,async()=>session);
  const current=await read(ownerId,session.id);
  const pause=!current.delivery&&portalVerificationRequired(result.message);
  const view=result.state!=='unknown'&&(scheduledGuest&&!pause||needsEmployerBrowser(result.message))?await finishPortal(ownerId,session.id,false).catch(()=>safe(current)):safe(current);
  return {portalSession:view,needsReview:result.state!=='submitted',message:result.message};
 }

 const guest={origin,title:job.title,company:job.company,postingPath:scheduledGuest?hostedPostingPath(job):undefined,allowCvOnly:scheduledGuest};
 let submittedAccount=false;
 let accountNavigation=0;
 let jobVerified=false;
 let screening:Exclude<GuestForm['screening'],'inspect'>;
 let ready=false;
 for(let step=0;step<6;step++){
  await verifyApproval();
  const data=await activeSession(ownerId,session.id);
  if(data.delivery)throw new HttpError(409,'En innsending er allerede forsøkt. Kontroller status.');
  const result=await evaluatePortal(ownerId,data,guestScript({...guest,screening:scheduledGuest?'inspect':undefined}));
  jobVerified ||= result.jobVerified===true;
  if(result.ready){
   if(scheduledGuest){
    const labels=result.screening;
    if(!Array.isArray(labels)||labels.length>100)throw new HttpError(422,'Arbeidsgiverens skjema krever manuell kontroll.');
    screening=labels.map(label=>{
     if(typeof label!=='string'||label.length>2000)throw new HttpError(422,'Arbeidsgiverens skjema krever manuell kontroll.');
     const value=savedApplicationAnswer(data.application.profile,job,label);
     if(value===undefined)throw new HttpError(422,applicationQuestionReason(label));
     return {label,value};
    });
   }
   ready=true;
   break;
  }
  if(result.accountRequired){
   if(!scheduledAccount)throw new HttpError(422,'Portalen krever kandidatkonto. Aktiver kontooppretting under Kjøretid og start i søknadsprofilen.');
   if(!jobVerified)throw new HttpError(422,'Arbeidsgiveren og stillingen kunne ikke bekreftes før kontohandlingen.');
   if(submittedAccount||accountNavigation>=2)throw new HttpError(422,'Portalen krever at du fullfører innlogging eller bekrefter kandidatkontoen.');
   const host=new URL(origin).hostname;
   const existing=await database().prepare('SELECT email,generated FROM portal_accounts WHERE owner_id=? AND host=?').bind(ownerId,host).first<{email:string;generated:number}>();
   if(existing&&existing.email.toLowerCase()!==scheduledAccount.email.toLowerCase())throw new HttpError(422,'Den lagrede portalkontoen bruker en annen e-postadresse enn Hirlo-innloggingen.');
   const priorRegistration=await database().prepare('SELECT id FROM sync_state WHERE id=?').bind(accountRegistrationKey(ownerId,host)).first();
   const action:AccountAction={...scheduledAccount,intent:priorRegistration||existing&&!existing.generated?'login':'register',
    authorize:async()=>{await verifyApproval();await scheduledAccount.authorize();}};
   const plan=await preparePortalAccount(ownerId,session.id,action);
   const performed=await performPortalAccount(ownerId,session.id,plan.hash,action);
   if(!performed.performed)throw new HttpError(422,'Kontohandlingen kunne ikke bekreftes i portalen.');
   if(performed.kind==='open')accountNavigation++;
   else submittedAccount=true;
  }else if(result.blocked){
   throw new HttpError(422,String(result.blocked));
  }else if(!result.navigated){
   break;
  }
  await new Promise(resolve=>setTimeout(resolve,700));
 }
 if(!ready)throw new HttpError(422,'Søknadsskjemaet ble ikke klart. Åpne stillingen for å fullføre i portalen.');
 const accountEmail=submittedAccount?scheduledAccount?.email:undefined;
 const filled=await fillPortal(ownerId,session.id,{title:job.title,company:job.company,postingPath:guest.postingPath,accountEmail,screening}) as {blocked?:string};
 if(filled.blocked)throw new HttpError(422,filled.blocked);
 const browser={guest:{...guest,checkOnly:true,screening},accountEmail};
 await verifyApproval();
 if(accountEmail)await scheduledAccount?.authorize();
 const authorize=async()=>{await verifyApproval();if(accountEmail)await scheduledAccount?.authorize();};
 const plan=await preparePortalSend(ownerId,session.id,browser);
 const sent=await sendPortalApplication(ownerId,session.id,plan.hash,{authorize,beforeDispatch,browser});
 const completed=(cloud||sent.session.delivery?.status==='submitted')?await finishPortal(ownerId,session.id,false).catch(()=>sent.session):sent.session;
 return {portalSession:completed,needsReview:sent.session.delivery?.status!=='submitted',message:sent.session.delivery?.status==='submitted'?'Søknad og CV er mottatt i portalen.':'Sending er forsøkt, men mottak er ikke bekreftet. Kontroller portalen; Hirlo sender ikke på nytt.'};
 }catch(e){const current=await read(ownerId,session.id);const pause=!current.delivery&&e instanceof HttpError&&portalVerificationRequired(e.message);
  const outcome=(e instanceof HttpError&&needsEmployerBrowser(e.message)||scheduledGuest&&!pause&&(cloud||!current.delivery))?await finishPortal(ownerId,session.id,false).catch(()=>safe(current)):safe(current);
  if(pause)await recordApplicationNotice(ownerId,job.id,(e as HttpError).message,'needs_review',outcome);
  return {portalSession:outcome,needsReview:true,message:e instanceof HttpError?e.message:'Gjesteinnsendingen kunne ikke fullføres. Kontroller portalvinduet og leveringsstatus før du gjør noe mer.'};}
}

// Reopens the exact paused tab. It never creates an account or a second session.
export async function inspectPortalForm(ownerId:string,id:string){
 const data=await activeSession(ownerId,id);
 if(!data.recipient)return {fields:[],message:'Åpne skjemaet for å se arbeidsgiverens spørsmål og valg.'};
 const result=await evaluatePortal(ownerId,data,smartRecruitersScript({recipient:data.recipient,mode:'inspect'}));
 if(result.blocked){
  const message=String(result.blocked);
  if(needsEmployerBrowser(message)&&!data.delivery)await recordApplicationNotice(ownerId,data.jobId,message,'needs_review',safe(data)).catch(()=>{});
  return {fields:[],message};
 }
 const fields=(Array.isArray(result.fields)?result.fields:[]) as {required?:boolean;label?:string;kind?:string;value?:string;checked?:boolean}[];
 const missing=[...new Set(fields.filter(f=>f.required&&(f.kind==='checkbox'?!f.checked:!f.value?.trim())).map(f=>f.label?.slice(0,260)).filter((label):label is string=>!!label))].slice(0,24);
 return {fields:missing,message:!result.hasNext&&!result.hasSubmit?'Åpne skjemaet og gå til søknadstrinnet for å se spørsmålene.':undefined};
}
export async function openPortalContinuation(ownerId:string,id:string){
 const data=await activeSession(ownerId,id);
 try{return {session:await view(ownerId,data)};}catch(error){
  if(!data.delivery&&error instanceof HttpError&&error.status===410){data.status='closed';await storeSession(ownerId,data);}
  throw error;
 }
}
type ReviewRequest={revision:string;login:(profile:Application['profile'])=>Promise<string|undefined>};

// Navigation and filling are isolated from dispatch. A saved account can only
// be used under a still-current login grant. Never register from this path.
async function prepareGuestReview(ownerId:string,data:StoredSession,job:Job,hash:string,request:ReviewRequest){
 const url=new URL(data.target);
 const guest={origin:url.origin,title:job.title,company:job.company,postingPath:hostedPostingPath(job),
  userCompleted:true,allowCvOnly:true,prepareReview:true};
 let navigated=false,loginAttempted=!!data.accountAttempt;
 for(let i=0;i<5;i++){
  if(i)await new Promise(resolve=>setTimeout(resolve,650));
  const current=await activeSession(ownerId,data.id);
  if(current.delivery||current.application.updatedAt!==request.revision)throw new HttpError(409,'Søknaden er endret. Oppdater siden.');
  await verifyContinuationApproval(ownerId,current,hash);
  const page=await evaluatePortal(ownerId,current,guestScript({...guest,checkOnly:navigated}));
  if(page.ready){
   const result=await fillPortal(ownerId,data.id,guest) as {blocked?:string;filled:number;files:number};
   if(result.blocked)throw new HttpError(422,result.blocked);
   // Previously populated fields also qualify if the exact submission validates.
   return !!(result.filled||result.files);
  }
  if(page.navigated){navigated=true;continue;}
  if(page.accountRequired){
   const email=page.jobVerified&&!loginAttempted?await request.login(current.application.profile).catch(()=>undefined):undefined;
   if(!email)throw new HttpError(422,'Logg inn i portalvinduet for å fortsette.');
   const authorize=async()=>{
    await verifyContinuationApproval(ownerId,current,hash);
    if(await request.login(current.application.profile)!==email)throw new HttpError(409,'Kontofullmakten er endret.');
   };
   const action={intent:'login' as const,email,authorize};
   const plan=await preparePortalAccount(ownerId,current.id,action);
   if(plan.kind!=='login'||plan.terms||!Array.isArray(plan.links)||plan.links.length)throw new HttpError(422,'Fullfør innloggingen i portalvinduet.');
   await performPortalAccount(ownerId,current.id,plan.hash,action);
   loginAttempted=true;
   continue;
  }
  const reason=String(page.blocked||'Åpne søknadsskjemaet i portalvinduet.');
  if(/Ingen entydig støttet vei|kunne ikke gjenkjennes/.test(reason)){
   if(i<4)continue;
   throw new HttpError(422,'Åpne søknadsskjemaet i portalvinduet. Hirlo fortsetter når skjemaet er klart.');
  }
  throw new HttpError(422,reason.replace('Ferdig – fortsett og send','Fortsett utfyllingen'));
 }
 throw new HttpError(422,'Åpne søknadsskjemaet i portalvinduet for å fortsette.');
}

export async function continuePortalApplication(ownerId:string,id:string,expectedHash:string,previewOnly=false,review?:ReviewRequest){
 const data=await activeSession(ownerId,id);
 if(data.delivery)return {session:safe(data)};
 if(review&&(!previewOnly||review.revision!==data.application.updatedAt))throw new HttpError(409,'Start på nytt med siste versjon av søknaden.');
 const db=database();const row=await db.prepare('SELECT data FROM jobs WHERE id=? AND owner_id=?').bind(data.jobId,ownerId).first<{data:string}>();if(!row)throw new HttpError(404,'Stillingen finnes ikke.');const job=JSON.parse(row.data) as Job;
 const saved=await db.prepare('SELECT data FROM profiles WHERE owner_id=?').bind(ownerId).first<{data:string}>();if(!saved)throw new HttpError(409,'Lagre CV-profilen før du fortsetter.');const profile=profileSchema.parse(JSON.parse(saved.data));
 if(await approvalHash(job,profile)!==expectedHash||!sameProfileFacts(data.application.profile,profile))throw new HttpError(409,'Stillingen eller CV-en er endret. Åpne stillingen og godkjenn den oppdaterte søknaden.');
 const key='portal-continue:'+ownerId+':'+data.jobId;const token=crypto.randomUUID();const acquired=await db.prepare("INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data WHERE CAST(json_extract(sync_state.data,'$.until') AS INTEGER)<? RETURNING id").bind(key,JSON.stringify({token,until:Date.now()+90000}),Date.now()).first();if(!acquired)throw new HttpError(409,'Søknaden behandles. Vent på resultatet.');
 try{
  if(data.recipient){
   const result=await runSmartRecruiters(ownerId,job,data.application,data.documents,data.recipient,()=>verifyContinuationApproval(ownerId,data,expectedHash),undefined,async()=>safe(data),undefined,true);
   if(!('plan' in result)||!result.plan)throw new HttpError(422,result.message);
   const pending=await read(ownerId,id);
   if(pending.pendingAction?.hash!==result.plan.hash)throw new HttpError(409,'Skjemaet ble endret. Kontroller igjen.');
   pending.pendingAction.profileHash=expectedHash;await storeSession(ownerId,pending);
   return {plan:result.plan,session:safe(pending)};
  }
  if(data.officePacket){
   const packet=data.officePacket;
   const checked=await evaluatePortal(ownerId,data,recruiteeOfficeScript({...packet,mode:'check'}));
   if(!checked.ready)throw new HttpError(422,String(checked.blocked||'Fullfør det som mangler i portalvinduet.'));
   const [cv,letterFile]=await Promise.all([officeAttachment(ownerId,data,'cv'),officeAttachment(ownerId,data,'letter')]);
   if(cv.digest!==packet.cv.digest||letterFile.digest!==packet.letterFile.digest)
    throw new HttpError(409,'Vedleggene er endret. Kontroller søknaden på nytt.');
   const filled=await evaluatePortal(ownerId,data,recruiteeOfficeScript({...packet,cv,letterFile,mode:'fill'}));
   if(!filled.filled)throw new HttpError(422,String(filled.blocked||'Fullfør det som mangler i portalvinduet.'));
   const plan=await preparePortalSend(ownerId,id,{office:packet});
   const pending=await read(ownerId,id);
   if(pending.pendingAction?.hash!==plan.hash)throw new HttpError(409,'Skjemaet ble endret. Kontroller igjen.');
   pending.pendingAction.profileHash=expectedHash;
   await storeSession(ownerId,pending);
   // Completing a challenge only prepares the review. Sending requires its own click.
   return {plan,session:safe(data)};
  }
 if(review){
   if(await deliveryHistory(ownerId,job.id))throw new HttpError(409,'Søknaden er allerede sendt eller venter på avklaring.');
   const changed=await prepareGuestReview(ownerId,data,job,expectedHash,review);
   try{
    const plan=await preparePortalSend(ownerId,id);
    const pending=await read(ownerId,id);
    if(pending.pendingAction?.hash!==plan.hash)throw new HttpError(409,'Skjemaet ble endret. Kontroller igjen.');
    pending.pendingAction.profileHash=expectedHash;
    await storeSession(ownerId,pending);
    return {plan,session:safe(pending)};
   }catch(error){
    if(!changed&&error instanceof HttpError&&error.status===422)
     throw new HttpError(422,'Ingen nye felt ble fylt ut. '+error.message);
    throw error;
   }
  }
 const origin=new URL(data.target).origin;const inspect={origin,title:job.title,company:job.company,checkOnly:true};
 const checked=await evaluatePortal(ownerId,data,guestScript({...inspect,userCompleted:true}));if(!checked.ready)throw new HttpError(422,String(checked.blocked||'Fullfør det som mangler i portalvinduet.'));
 const filled=await fillPortal(ownerId,id) as {blocked?:string};if(filled.blocked)throw new HttpError(422,filled.blocked);
 const plan=await preparePortalSend(ownerId,id);const pending=await read(ownerId,id);if(pending.pendingAction?.hash!==plan.hash)throw new HttpError(409,'Skjemaet ble endret. Kontroller igjen.');pending.pendingAction.profileHash=expectedHash;await storeSession(ownerId,pending);
 // The review window asks for a separate click on the exact plan before sending.
 if(previewOnly)return {plan,session:safe(data)};
 const strict=await evaluatePortal(ownerId,data,guestScript(inspect));
 // Extra answers and choices require a single review of the exact form values.
 if(!strict.ready)return {plan,session:safe(data)};
 const sent=await sendPortalApplication(ownerId,id,plan.hash);await recordPortalOutcome(ownerId,sent.session);return sent;
 }finally{await db.prepare("DELETE FROM sync_state WHERE id=? AND json_extract(data,'$.token')=?").bind(key,token).run();}
}
export async function recordPortalOutcome(ownerId:string,session:PortalSession){
 const status=session.delivery?.status;await recordApplicationNotice(ownerId,session.jobId,status==='submitted'?'Søknad og CV er mottatt.':status?'Sending er forsøkt, men mottak er ikke bekreftet. Hirlo sender ikke på nytt.':'Fullfør det som mangler i portalvinduet.',status==='submitted'?'submitted':status?'unknown':'needs_review',session);
}
export async function recordPortalObstacle(ownerId:string,id:string,error:unknown){
 // Owner-scoped read: another user's session cannot be used to write a notification.
 const data=await read(ownerId,id);if(data.delivery){await recordPortalOutcome(ownerId,safe(data));return;}await recordApplicationNotice(ownerId,data.jobId,error instanceof HttpError?error.message:'Søknaden trenger din hjelp. Åpne portalvinduet for å fortsette.','needs_review',safe(data));
}

async function verifyContinuationApproval(ownerId:string,data:StoredSession,expectedHash:string){
 const db=database();const [j,p]=await Promise.all([db.prepare('SELECT data FROM jobs WHERE id=? AND owner_id=?').bind(data.jobId,ownerId).first<{data:string}>(),db.prepare('SELECT data FROM profiles WHERE owner_id=?').bind(ownerId).first<{data:string}>()]);
 if(!j||!p||await approvalHash(JSON.parse(j.data),profileSchema.parse(JSON.parse(p.data)))!==expectedHash)throw new HttpError(409,'Stillingen eller CV-en er endret. Åpne stillingen og godkjenn på nytt.');
}

// The immutable named grant is checked before every employer disclosure.
// The old app-wide agent flags do not authorize this operator-only test.
export async function sendApprovedSmartRecruiters(ownerId:string,job:Job,application:Application,documents:SavedDocument[],recipient:PortalRecipient,authorize:()=>Promise<void>,beforeDispatch:()=>Promise<void>,privacyNotice?:PortalPrivacyNotice){
 if(!isOperator(ownerId)||env.APPROVED_APPLICATION_RUNS_ENABLED!=='true')throw new HttpError(403,'Denne bakgrunnstesten er ikke aktivert for kontoen.');
 await authorize();if(privacyNotice)await verifyPortalPrivacy(privacyNotice);
 if(await deliveryHistory(ownerId,job.id))throw new HttpError(409,'Stillingen har allerede en innsending eller et uavklart resultat.');
 if(JSON.stringify(await portalRecipient(job))!==JSON.stringify(recipient))throw new HttpError(409,'Mottakeren er endret siden pakken ble godkjent.');
 if(documents.length!==2||documents.filter(d=>d.kind==='cv').length!==1||documents.filter(d=>d.kind==='letter').length!==1)throw new HttpError(400,'Den kontrollerte dokumentpakken mangler.');
 for(const document of documents){const stored=await getDocument(ownerId,document.id);if(stored.applicationId!==application.id||stored.kind!==document.kind)throw new HttpError(403,'Dokumentet tilhører ikke denne søknadspakken.');}
 return runSmartRecruiters(ownerId,job,application,documents,recipient,authorize,beforeDispatch,()=>startPortalUnlocked(ownerId,job.id,documents,'background'),privacyNotice);
}
async function runSmartRecruiters(ownerId:string,job:Job,application:Application,documents:SavedDocument[],recipient:PortalRecipient,authorize:()=>Promise<void>,beforeDispatch:(()=>Promise<void>)|undefined,openSession:()=>Promise<PortalSession>,privacyNotice?:PortalPrivacyNotice,reviewOnly=false){
 const key='submit:'+ownerId+':'+job.id,token=crypto.randomUUID(),db=database();
 // A crash retains the marker, preventing a second unattended submission.
 if(!await db.prepare('INSERT OR IGNORE INTO sync_state (id,data) VALUES (?,?) RETURNING id').bind(key,JSON.stringify({token,kind:'approved-portal',at:new Date().toISOString()})).first())throw new HttpError(409,'Søknaden behandles allerede eller venter på avklaring.');
 let session:PortalSession|undefined,allowance:string|undefined,attempted=false;
 const unlock=()=>db.prepare("DELETE FROM sync_state WHERE id=? AND json_extract(data,'$.token')=?").bind(key,token).run();
 try{
  // Its history check would reject our own reservation in startPortal().
  session=await openSession();
  const data=await activeSession(ownerId,session.id);
  const cv=await getDocument(ownerId,documents.find(d=>d.kind==='cv')!.id),object=await bucket().get(cv.key);
  if(!object)throw new HttpError(404,'CV-dokumentet mangler.');
  const bytes=new Uint8Array(await object.arrayBuffer());let encoded='';for(let i=0;i<bytes.length;i+=8192)encoded+=String.fromCharCode(...bytes.slice(i,i+8192));
  const cvDigest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
  const payload={recipient,name:personName(application.profile.name),email:application.profile.email,phone:application.profile.phone,phoneCountry:application.profile.applicationProfile?.residenceCountry,location:application.profile.location,privacyNotice,letter:personNameInText(application.letter,application.profile.name),cv:btoa(encoded),cvName:cv.name,cvDigest,cvPreviouslyUploaded:data.approvedCvUpload?.documentId===cv.id&&data.approvedCvUpload?.sha256===cvDigest&&data.approvedCvUpload?.name===cv.name};
  const inspect=()=>evaluatePortal(ownerId,data,smartRecruitersScript({recipient,mode:'inspect'}));
  const perform=async(extra:Partial<SmartRecruitersPayload>&{mode:SmartRecruitersPayload['mode']})=>{await authorize();return evaluatePortal(ownerId,data,smartRecruitersScript({...payload,...extra}));};
  let previous='',unchanged=0;
  for(let step=0;step<60;step++){
   await authorize();
   const page=await inspect().catch(error=>{
    if(step<4&&error instanceof HttpError&&error.status===409)return {};
    throw error;
   }) as Record<string,unknown>;
   if(page.blocked)throw new HttpError(422,String(page.blocked));
   if(page.confirmed)throw new HttpError(409,'Skjemaet viser et tidligere mottak før denne kjøringen. Kontroller leveringshistorikken.');
   if(typeof page.signature!=='string'||!page.hasNext&&!page.hasSubmit){await new Promise(resolve=>setTimeout(resolve,500));continue;}
   if(page.signature===previous){if(++unchanged>25)throw new HttpError(422,'Skjemaet går ikke videre. Kontroller den konkrete portalen før et nytt forsøk.');}else{previous=page.signature;unchanged=0;}
   type Field={key:string;label:string;kind:string;required:boolean;value:string};
   const fields=(Array.isArray(page.fields)?page.fields:[]) as Field[];
   const answers=page.phase==='profile'?[]:fields.filter(f=>!['checkbox','file','hidden'].includes(f.kind)).flatMap(field=>{
    const value=savedApplicationAnswer(application.profile,job,field.label);return value===undefined?[]:[{key:field.key,label:field.label,value}];
   }).sort((a,b)=>Number(b.value==='No proficiency')-Number(a.value==='No proficiency'));
   // The first page may upload the CV before the final Submit button.
   const filled=await perform({mode:'fill',answers});if(filled.ineligible){await finishPortal(ownerId,data.id,false).catch(()=>{});await unlock();return {state:'skipped' as const,message:String(filled.ineligible)};}if(filled.blocked)throw new HttpError(422,String(filled.blocked));
   if(filled.progress){if(filled.action==='cv-upload'&&filled.cvDigest===cvDigest){data.approvedCvUpload={documentId:cv.id,sha256:cvDigest,name:cv.name};await storeSession(ownerId,data);payload.cvPreviouslyUploaded=true;}await new Promise(resolve=>setTimeout(resolve,350));continue;}
   const current=await inspect();if(current.blocked)throw new HttpError(422,String(current.blocked));
   if(current.hasNext){const advanced=await perform({mode:'advance',expected:String(current.signature),answers});if(advanced.blocked)throw new HttpError(422,String(advanced.blocked));await new Promise(resolve=>setTimeout(resolve,500));continue;}
   if(!current.hasSubmit)throw new HttpError(422,'Den endelige sendeknappen er ikke tilgjengelig.');
   if(reviewOnly){
    await unlock();
    const plan=await preparePortalSend(ownerId,data.id);
    return {state:'blocked' as const,plan,message:'Skjemaet er fylt ut. Se over opplysningene før du sender.'};
   }
   if(privacyNotice)await verifyPortalPrivacy(privacyNotice);allowance=await reserveDeliveryAllowance(ownerId,job.id);await authorize();await beforeDispatch?.();await authorize();
   data.delivery={status:'sending',updatedAt:new Date().toISOString()};await storeSession(ownerId,data);attempted=true;
   const sent=await perform({mode:'send',expected:String(current.signature),answers});
   if(sent.blocked){attempted=false;delete data.delivery;await storeSession(ownerId,data);throw new HttpError(422,String(sent.blocked));}
   if(!sent.performed)throw new HttpError(502,'Portalen bekreftet ikke at sendeknappen ble brukt.');
   let proof:Record<string,unknown>={};
   for(let n=0;n<12;n++){proof=await evaluatePortal(ownerId,data,smartRecruitersScript({recipient,mode:'receipt'}));if(proof.confirmed)break;await new Promise(resolve=>setTimeout(resolve,500));}
   const at=new Date().toISOString(),confirmed=proof.confirmed===true&&typeof proof.evidence==='string'&&proof.evidence.length>0;
   data.delivery={status:confirmed?'submitted':'unknown',updatedAt:at,evidence:confirmed?String(proof.evidence):undefined};await storeSession(ownerId,data);
   await settleDeliveryAllowance(ownerId,allowance,confirmed?'confirmed':'unknown').catch(()=>{});
   if(confirmed){await finishPortal(ownerId,data.id,false).catch(()=>{});return {state:'submitted' as const,receipt:{provider:'smartrecruiters',receivedAt:at,evidence:String(proof.evidence)},message:'Mottak er bekreftet i arbeidsgiverens skjema.'};}
   return {state:'unknown' as const,message:'Sendeknappen er brukt, men mottak er ikke bekreftet. Hirlo sender ikke på nytt.'};
  }
  throw new HttpError(422,'Skjemaet ble ikke ferdig innen denne avgrensede kjøringen.');
 }catch(error){
  if(attempted){if(session){const data=await read(ownerId,session.id);data.delivery={status:'unknown',updatedAt:new Date().toISOString()};await storeSession(ownerId,data);}if(allowance)await settleDeliveryAllowance(ownerId,allowance,'unknown');return {state:'unknown' as const,message:'Innsending er forsøkt, men resultatet må avklares. Ingen automatisk gjentakelse.'};}
  if(allowance)await settleDeliveryAllowance(ownerId,allowance,'rejected');await unlock();
  if(session&&error instanceof HttpError&&portalVerificationRequired(error.message)){
   const paused=await read(ownerId,session.id);
   if(!paused.delivery)await recordApplicationNotice(ownerId,job.id,error.message,'needs_review',safe(paused));
  }
  if(error instanceof PortalCapacityError)return {state:'queued' as const,message:'Venter på en ledig portaløkt. Ingen opplysninger er sendt i dette forsøket.'};
  return {state:'blocked' as const,message:error instanceof HttpError?error.message:'Portalskjemaet kunne ikke fullføres. Åpne søknaden for gjennomgang.'};
 }
}

import {mobileScript,type MobileEdit} from './mobile-form';
export async function mobilePortal(ownerId:string,id:string,signature:string|undefined,changes:{index:number;text?:string;documentId?:string;file?:{name:string;data:string}}[]){
 return actionLock(ownerId,id,async()=>{
  const data=await activeSession(ownerId,id);
  if(data.delivery||data.officeUrl||data.officePacket)throw new HttpError(409,'Denne økten kan ikke redigeres.');
  const row=await database().prepare('SELECT data FROM jobs WHERE id=? AND owner_id=?').bind(data.jobId,ownerId).first<{data:string}>();
  if(!row)throw new HttpError(404,'Stillingen mangler.');
  const job=JSON.parse(row.data) as Job;
  const edits:MobileEdit[]=[];
  let total=0;
  for(const change of changes){
   const {index,text,documentId}=change;
   if(text!==undefined){edits.push({index,text});continue;}
   let file=change.file;
   if(documentId){
    if(!data.documents.some(doc=>doc.id===documentId))throw new HttpError(403,'Velg et vedlegg fra denne søknaden.');
    const doc=await getDocument(ownerId,documentId);
    if(doc.mime!=='application/pdf'||doc.size>3000000)throw new HttpError(400,'Velg en PDF på maks 3 MB.');
    const object=await bucket().get(doc.key);
    if(!object)throw new HttpError(404,'Dokumentet mangler.');
    const bytes=new Uint8Array(await object.arrayBuffer());
    let encoded='';for(let i=0;i<bytes.length;i+=8192)encoded+=String.fromCharCode(...bytes.slice(i,i+8192));
    file={name:doc.name,data:btoa(encoded)};
   }
   if(!file||!file.data.startsWith('JVBERi0')||!/^[-\w. ()\p{L}]+\.pdf$/iu.test(file.name)||file.data.length%4!==0)throw new HttpError(400,'Velg en gyldig PDF.');
   total+=file.data.length;
   if(total>4000000)throw new HttpError(413,'Overfør maks 3 MB med vedlegg om gangen.');
   edits.push({index,file});
  }
  if(edits.length){
   if(!signature)throw new HttpError(409,'Hent feltene på nytt.');
   delete data.pendingAction;
   if(edits.some(edit=>edit.file))delete data.approvedCvUpload;
   await storeSession(ownerId,data);
  }
  const result=await evaluatePortal(ownerId,data,mobileScript({target:data.target,title:job.title,company:job.company,postingPath:hostedPostingPath(job),guarded:!!data.recipient,signature,edits}));
  if(result.blocked||!(edits.length?result.count===edits.length:Array.isArray(result.fields)&&result.signature))throw new HttpError(422,typeof result.blocked==='string'?result.blocked:'Kontroller skjemaet i portalvinduet.');
  return edits.length?{count:result.count}:{fields:result.fields,signature:result.signature};
 });
}
