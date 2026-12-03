import {withApplicationAllowance} from './billing';
import {sameProfileFacts} from './approval';
import {sendingProfile} from './onboarding';
import {earlierShortLetter,legacyLetterIntro,tailoredLetter} from './tailored-letter';
import {digest} from './recruitee';
import {database,HttpError} from './server';
import type {Application,Job,Profile} from './model';

export function templateApplication(profile:Profile,job:Job){
 const p=sendingProfile(profile),nb=profile.onboarding?.letterLanguage==='nb';
 const facts=[
  p.summary,
  ...p.experience.slice(0,2).map(entry=>[entry.title,entry.organization,entry.period,entry.description].filter(Boolean).join(' · ')),
  p.skills&&(nb?'Kompetanse: ':'Skills: ')+p.skills,
  p.languages&&(nb?'Språk: ':'Languages: ')+p.languages
 ].filter(Boolean);
 const letter=[
  nb?'Til rekrutteringsteamet,':'Dear Hiring Team,',
  nb?`Jeg søker stillingen ${job.title} hos ${job.company}. ${legacyLetterIntro.nb}`:`I am applying for the ${job.title} position at ${job.company}. ${legacyLetterIntro.en}`,
  ...facts,
  nb?'Jeg ser frem til muligheten til å diskutere hvordan bakgrunnen min kan bidra i stillingen.':'I would welcome the opportunity to discuss how my background could contribute to this role.',
  nb?'Med vennlig hilsen':'Kind regards,',
  p.name
 ].join('\n\n').slice(0,12000);
 return {letter,cvSummary:p.summary,questions:[],fit:[]};
}

export function isLegacyTemplate(application:Application,job:Job){
 const original=templateApplication(application.profile,job);
 return application.letter===original.letter&&application.cvSummary===original.cvSummary&&
  application.language===(application.profile.onboarding?.letterLanguage||'en');
}

export function isOutdatedTemplate(application:Application,job:Job){
 if(isLegacyTemplate(application,job))return true;
 const language=application.language;
 return (language==='en'||language==='nb')&&application.cvSummary===application.profile.summary&&
  application.letter===earlierShortLetter(application.profile,job,language);
}

const letterSource=(job:Job)=>digest(JSON.stringify([job.title,job.company,job.content]));

async function refreshTemplateDraft(ownerId:string,profile:Profile,job:Job,existing:{data:string},application:Application){
 if(application.status!=='draft'||application.approvedAt||application.externalDelivery||
  application.answers?.length||application.questions?.length||application.fit?.length)return null;
 const oldTemplate=isOutdatedTemplate(application,job);
 const source=await letterSource(job);
 if(!oldTemplate&&(!application.tailoredLetterSource||
  (source===application.tailoredLetterSource&&sameProfileFacts(application.profile,profile))))return null;
 return replaceDraft(ownerId,job,existing,application,{...tailoredLetter(profile,job),profile,tailoredLetterSource:source});
}

export function unreviewedOutdatedLetter(application:Application,job:Job){
 return application.status==='draft'&&!application.approvedAt&&!application.externalDelivery&&
  !application.questions?.length&&!application.fit?.length&&isOutdatedTemplate(application,job);
}

// Opening a draft for review may replace an unapproved legacy letter. An older
// ready packet retains its snapshot and will require fresh per-packet approval.
export async function applicationForReview(ownerId:string,job:Job,stored?:{data:string}){
 const read=()=>database().prepare('SELECT data FROM applications WHERE owner_id=? AND job_id=?').bind(ownerId,job.id).first<{data:string}>();
 const row=stored||await read();
 if(!row)return null;
 const application=JSON.parse(row.data) as Application;
 if(!unreviewedOutdatedLetter(application,job))return application;
 const update=await replaceDraft(ownerId,job,row,application,{
  ...tailoredLetter(application.profile,job),tailoredLetterSource:await letterSource(job)
 },true);
 if(update)return update;
 const current=await read();
 return current?JSON.parse(current.data) as Application:null;
}

// Rewrite only if the original draft is still present and delivery is clear.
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

export async function ensureApplicationDraft(ownerId:string,profile:Profile,job:Job,refreshForAutomatic=false){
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
  ...tailoredLetter(profile,job),tailoredLetterSource:await letterSource(job),
  id:ownerId+':'+job.id,jobId:job.id,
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

export async function currentTailoredLetter(application:Application,job:Job){
 return !isOutdatedTemplate(application,job)&&(!application.tailoredLetterSource||application.tailoredLetterSource===await letterSource(job));
}
