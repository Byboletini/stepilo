import {withApplicationAllowance} from './billing';
import {personName} from './person-name';
import {sameProfileFacts} from './approval';
import {sendingProfile} from './onboarding';
import {digest} from './recruitee';
import {coverLetterBackground,coverLetterEvidence,earlierShortLetter} from './tailored-letter';
import {database,HttpError} from './server';
import type {Application,Job,Profile} from './model';

function templateLetter(profile:Profile,job:Job,includeBackground:boolean){
 const p=sendingProfile(profile),language=profile.onboarding?.letterLanguage||'en',nb=language==='nb';
 const evidence=coverLetterEvidence(p,job,language);
 const background=includeBackground?coverLetterBackground(p,job,language,evidence):[];
 const closing=includeBackground
  ?nb?'Jeg tar gjerne en samtale om stillingen og hvordan jeg kan bidra hos dere.':'I would be glad to discuss the role and what I could contribute to your team.'
  :evidence.length
   ?nb?'Jeg utdyper gjerne hvordan jeg kan bidra i en samtale.':'I would welcome the opportunity to discuss how I could contribute to this role.'
   :nb?'Jeg legger ved CV-en min og utdyper gjerne bakgrunnen min i en samtale.':'I have included my CV for your review and would be happy to discuss my background with you.';
 const letter=[
  nb?'Til rekrutteringsteamet,':'Dear Hiring Team,',
  nb?`Jeg søker stillingen ${job.title} hos ${job.company}.`:`I am applying for the ${job.title} position at ${job.company}.`,
  ...evidence,...background,closing,
  nb?'Med vennlig hilsen':'Kind regards,',
  personName(p.name)
 ].filter(Boolean).join('\n\n').slice(0,12000);
 return {letter,cvSummary:p.summary,questions:[],fit:[]};
}

export const templateApplication=(profile:Profile,job:Job)=>templateLetter(profile,job,true);

// The template Hirlo used until December 2026. Drafts that still hold it unedited are
// Hirlo's own text and are replaced, because it pasted the raw skills field (including
// imported union sections) into the letter.
export function legacyTemplateLetter(profile:Profile,job:Job){
 const o=profile.onboarding,p={...sendingProfile(profile),skills:o?.applicationSkills??profile.skills},nb=o?.letterLanguage==='nb';
 const facts=[
  p.summary,
  ...p.experience.slice(0,2).map(entry=>[entry.title,entry.organization,entry.period,entry.description].filter(Boolean).join(' · ')),
  p.skills&&(nb?'Kompetanse: ':'Skills: ')+p.skills,
  p.languages&&(nb?'Språk: ':'Languages: ')+p.languages
 ].filter(Boolean);
 return [
  nb?'Til rekrutteringsteamet,':'Dear Hiring Team,',
  nb?`Jeg søker stillingen ${job.title} hos ${job.company}. Nedenfor er bakgrunnen jeg ønsker å bidra med.`:`I am applying for the ${job.title} position at ${job.company}. My relevant background is outlined below.`,
  ...facts,
  nb?'Jeg ser frem til muligheten til å diskutere hvordan bakgrunnen min kan bidra i stillingen.':'I would welcome the opportunity to discuss how my background could contribute to this role.',
  nb?'Med vennlig hilsen':'Kind regards,',
  p.name
 ].join('\n\n').slice(0,12000);
}
export const legacyTemplate=(application:Application,job:Job)=>application.letter===legacyTemplateLetter(application.profile,job);
export const isTemplateLetter=(application:Application,job:Job)=>application.letter===templateApplication(application.profile,job).letter||legacyTemplate(application,job);

export function isOutdatedTemplate(application:Application,job:Job){
 if(application.cvSummary!==application.profile.summary)return false;
 const language=application.language;
 if(language===(application.profile.onboarding?.letterLanguage||'en')){
  if(legacyTemplate(application,job))return true;
  // The previous short fallback has its own closing. Check it before rebuilding the old text.
  if(/Jeg utdyper gjerne hvordan jeg kan bidra i en samtale|Jeg legger ved CV-en min og utdyper gjerne bakgrunnen min|I would welcome the opportunity to discuss how I could contribute to this role|I have included my CV for your review/.test(application.letter)&&
   application.letter===templateLetter(application.profile,job,false).letter)return true;
 }
 return (language==='en'||language==='nb')&&application.letter===earlierShortLetter(application.profile,job,language);
}

const letterSource=(job:Job)=>digest(JSON.stringify([job.title,job.company,job.content]));

async function templateUpdate(profile:Profile,job:Job){
 return {...templateApplication(profile,job),profile,language:profile.onboarding?.letterLanguage||'en',tailoredLetterSource:await letterSource(job)};
}

async function refreshTemplateDraft(ownerId:string,profile:Profile,job:Job,existing:{data:string},application:Application){
 if(application.status!=='draft'||application.approvedAt||application.externalDelivery||
  application.answers!==undefined||application.questions?.length||application.fit?.length)return null;
 if(!isOutdatedTemplate(application,job)){
  const sameProfile=sameProfileFacts(application.profile,profile);
  if(application.tailoredLetterSource){
   if(sameProfile&&application.tailoredLetterSource===await letterSource(job))return null;
  }else if(sameProfile||!isTemplateLetter(application,job)||
   application.cvSummary!==sendingProfile(application.profile).summary||
   application.language!==(application.profile.onboarding?.letterLanguage||'en'))return null;
 }
 return replaceDraft(ownerId,job,existing,application,await templateUpdate(profile,job));
}

export function unreviewedOutdatedLetter(application:Application,job:Job){
 return application.status==='draft'&&!application.approvedAt&&!application.externalDelivery&&
  !application.questions?.length&&!application.fit?.length&&isOutdatedTemplate(application,job);
}

// Opening an untouched legacy draft for review can refresh it without invalidating a sent packet.
export async function applicationForReview(ownerId:string,job:Job,stored?:{data:string}){
 const read=()=>database().prepare('SELECT data FROM applications WHERE owner_id=? AND job_id=?').bind(ownerId,job.id).first<{data:string}>();
 const row=stored||await read();
 if(!row)return null;
 const application=JSON.parse(row.data) as Application;
 if(!unreviewedOutdatedLetter(application,job))return application;
 const updated=await replaceDraft(ownerId,job,row,application,await templateUpdate(application.profile,job),true);
 if(updated)return updated;
 const current=await read();
 return current?JSON.parse(current.data) as Application:null;
}

// Rewrites an unsent draft only while nothing is being sent, reported or locked
// for this job, and only if the stored row is still exactly what was read.
export async function replaceDraft(ownerId:string,job:Job,existing:{data:string},application:Application,changes:Partial<Application>,allowNewReview=false){
 const now=new Date().toISOString();
 const updatedAt=new Date(Math.max(Date.now(),(Date.parse(application.updatedAt)||0)+1)).toISOString();
 const updated:Application={...application,...changes,updatedAt};
 const result=await database().prepare(`
  UPDATE applications SET data=?,updated_at=?
  WHERE id=? AND owner_id=? AND data=?
  AND NOT EXISTS (SELECT 1 FROM submissions WHERE owner_id=? AND job_id=? AND (status IN ('sending','submitted','unknown') OR (status='ready' AND ?=0)))
  AND NOT EXISTS (
   SELECT 1 FROM portal_sessions WHERE owner_id=? AND job_id=? AND (
    (json_extract(data,'$.status')='active' AND json_extract(data,'$.expiresAt')>?)
    OR json_extract(data,'$.status')='reported'
    OR json_extract(data,'$.delivery.status') IN ('sending','submitted','unknown')
   )
  )
  AND NOT EXISTS (SELECT 1 FROM sync_state WHERE id=?)
 `).bind(JSON.stringify(updated),updatedAt,application.id,ownerId,existing.data,
  ownerId,job.id,allowNewReview?1:0,ownerId,job.id,now,'submit:'+ownerId+':'+job.id).run();
 return result.meta?.changes?updated:null;
}

export async function ensureTemplateDraft(ownerId:string,profile:Profile,job:Job,refreshForAutomatic=false){
 const db=database();
 const read=()=>db.prepare('SELECT data FROM applications WHERE owner_id=? AND job_id=?').bind(ownerId,job.id).first<{data:string}>();
 const existing=await read();
 if(existing){
  const application=JSON.parse(existing.data) as Application;
  if(!refreshForAutomatic)return {application,created:false};
  const updated=await refreshTemplateDraft(ownerId,profile,job,existing,application);
  if(updated)return {application:updated,created:false};
  const current=await read();
  if(!current)throw new HttpError(409,'Utkastet ble endret samtidig. Oppdater søknaden og prøv igjen.');
  return {application:JSON.parse(current.data) as Application,created:false};
 }
 const now=new Date().toISOString(),application:Application={
  ...await templateUpdate(profile,job),
  id:ownerId+':'+job.id,jobId:job.id,status:'draft',approvedAt:null,updatedAt:now
 };
 const result=await withApplicationAllowance(ownerId,job.id,()=>db.prepare(
  'INSERT OR IGNORE INTO applications (id,owner_id,job_id,data,updated_at) VALUES (?,?,?,?,?)'
 ).bind(application.id,ownerId,job.id,JSON.stringify(application),now).run());
 if(result.meta?.changes)return {application,created:true};
 const saved=await read();
 if(!saved)throw new HttpError(409,'Utkastet ble endret samtidig. Oppdater søknaden og prøv igjen.');
 return {application:JSON.parse(saved.data) as Application,created:false};
}

// Existing callers use the same fallback as the application agent.
export const ensureApplicationDraft=ensureTemplateDraft;

export async function currentTailoredLetter(application:Application,job:Job){
 return !isOutdatedTemplate(application,job)&&(!application.tailoredLetterSource||application.tailoredLetterSource===await letterSource(job));
}
