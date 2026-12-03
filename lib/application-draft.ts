import {withApplicationAllowance} from './billing';
import {sameProfileFacts} from './approval';
import {sendingProfile} from './onboarding';
import {digest} from './recruitee';
import {earlierShortLetter} from './tailored-letter';
import {database,HttpError} from './server';
import type {Application,Job,Profile} from './model';

const lines=(text:string)=>text.split('\n').map(line=>line.trim().replace(/[.;,]+$/,'')).filter(Boolean);

// Fallback letter when no tailored letter can be written: short paragraphs, the
// candidate's own facts only, and lists folded into sentences instead of pasted blocks.
export function templateApplication(profile:Profile,job:Job){
 const p=sendingProfile(profile),nb=profile.onboarding?.letterLanguage==='nb';
 const roles=p.experience.slice(0,2).filter(e=>e.title||e.organization).map(e=>{
  const role=[e.title,e.organization&&(nb?'hos ':'at ')+e.organization].filter(Boolean).join(' ');
  const work=lines(e.description).join('; ');
  return role+(e.period?' ('+e.period+')':'')+(work?(nb?'. Arbeidsoppgaver: ':'. Work: ')+work:'')+'.';
 });
 const skills=lines(p.skills).join('; '),languages=lines(p.languages).join(', ');
 const letter=[
  nb?'Til rekrutteringsteamet,':'Dear Hiring Team,',
  nb?`Jeg søker stillingen ${job.title} hos ${job.company}.`:`I am applying for the ${job.title} position at ${job.company}.`,
  p.summary.trim(),
  roles.length?(nb?'Relevant erfaring:\n':'Relevant experience:\n')+roles.join('\n'):'',
  skills&&(nb?'Kompetanse: ':'Skills: ')+skills+'.',
  languages&&(nb?'Språk: ':'Languages: ')+languages+'.',
  nb?'Jeg ser frem til muligheten til å fortelle mer om hvordan jeg kan bidra i stillingen.':'I would welcome the opportunity to discuss how I could contribute to this role.',
  nb?'Med vennlig hilsen':'Kind regards,',
  p.name
 ].filter(Boolean).join('\n\n').slice(0,12000);
 return {letter,cvSummary:p.summary,questions:[],fit:[]};
}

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
export const legacyTemplate=(application:Application,job:Job)=>application.letter===legacyTemplateLetter(application.profile,job)&&application.letter!==templateApplication(application.profile,job).letter;
export const isTemplateLetter=(application:Application,job:Job)=>application.letter===templateApplication(application.profile,job).letter||legacyTemplate(application,job);

export function isOutdatedTemplate(application:Application,job:Job){
 if(application.cvSummary!==application.profile.summary)return false;
 const language=application.language;
 return legacyTemplate(application,job)&&language===(application.profile.onboarding?.letterLanguage||'en')||
  (language==='en'||language==='nb')&&application.letter===earlierShortLetter(application.profile,job,language);
}

const letterSource=(job:Job)=>digest(JSON.stringify([job.title,job.company,job.content]));

function templateUpdate(profile:Profile,job:Job):Partial<Application>{
 return {...templateApplication(profile,job),profile,language:profile.onboarding?.letterLanguage||'en',tailoredLetterSource:undefined};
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
 return replaceDraft(ownerId,job,existing,application,templateUpdate(profile,job));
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
 const updated=await replaceDraft(ownerId,job,row,application,templateUpdate(application.profile,job),true);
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
  ...templateApplication(profile,job),
  id:ownerId+':'+job.id,jobId:job.id,language:profile.onboarding?.letterLanguage||'en',
  profile,status:'draft',approvedAt:null,updatedAt:now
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
