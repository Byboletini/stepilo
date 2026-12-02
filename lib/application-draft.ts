import {withApplicationAllowance} from './billing';
import {sendingProfile} from './onboarding';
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
  nb?`Jeg søker stillingen ${job.title} hos ${job.company}. Nedenfor er bakgrunnen jeg ønsker å bidra med.`:`I am applying for the ${job.title} position at ${job.company}. My relevant background is outlined below.`,
  ...facts,
  nb?'Jeg ser frem til muligheten til å diskutere hvordan bakgrunnen min kan bidra i stillingen.':'I would welcome the opportunity to discuss how my background could contribute to this role.',
  nb?'Med vennlig hilsen':'Kind regards,',
  p.name
 ].join('\n\n').slice(0,12000);
 return {letter,cvSummary:p.summary,questions:[],fit:[]};
}

export async function ensureTemplateDraft(ownerId:string,profile:Profile,job:Job){
 const db=database();
 const read=()=>db.prepare('SELECT data FROM applications WHERE owner_id=? AND job_id=?').bind(ownerId,job.id).first<{data:string}>();
 const existing=await read();
 if(existing)return {application:JSON.parse(existing.data) as Application,created:false};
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
