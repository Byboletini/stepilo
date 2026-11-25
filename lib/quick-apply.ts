import {requireFeatureAccess} from './billing';
import {applicationReadiness,prefillApplicationAnswers} from './application-profile';
import type {FormAnswers} from './recruitee';
import {deliveryHistory} from './delivery-history';
import {applyAsGuest,supportedPortal} from './portal-browser';
import {norm} from './job-match';
import {database,HttpError} from './server';
import {approvalHash,sameProfileFacts} from './approval';
import {generate,type LetterResult} from './generator';
import {readApplicationForm,validateAnswers,applicationTarget} from './recruitee';
import {prepareSubmission,submitApplication,submissionForJob} from './submissions';
import {profileSchema,type Job,type Application} from './model';
export async function quickApply(ownerId:string,jobId:string,expectedHash:string,automatic?:{authorize:()=>Promise<void>;beforeDispatch?:()=>Promise<void>;template:boolean}){
 await requireFeatureAccess(ownerId);const db=database();const row=await db.prepare('SELECT data FROM jobs WHERE id=? AND owner_id=?').bind(jobId,ownerId).first<{data:string}>();if(!row)throw new HttpError(404,'Stillingen finnes ikke.');const job=JSON.parse(row.data) as Job;
 if(job.expires&&Date.parse(job.expires)<Date.now())throw new HttpError(410,'Stillingen er utløpt.');
 if(automatic)await automatic.authorize();
 const reported=await deliveryHistory(ownerId,jobId)==='reported';if(reported)return {needsReview:true,message:'Søknaden er allerede registrert som sendt av deg. Den sendes ikke på nytt.'};
 const prior=await submissionForJob(ownerId,jobId);if(prior)return {submission:prior};
 const lock='quick-apply:'+ownerId+':'+jobId;const token=crypto.randomUUID();const acquired=await db.prepare("INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data WHERE CAST(json_extract(sync_state.data,'$.until') AS INTEGER)<? RETURNING id").bind(lock,JSON.stringify({token,until:Date.now()+180000}),Date.now()).first();if(!acquired)throw new HttpError(409,'Denne søknaden behandles allerede. Vent på status.');
 try{
 const saved=await db.prepare('SELECT data FROM profiles WHERE owner_id=?').bind(ownerId).first<{data:string}>();if(!saved)throw new HttpError(400,'Lagre CV-profilen din først.');const profile=profileSchema.parse(JSON.parse(saved.data));
 if(await approvalHash(job,profile)!==expectedHash)throw new HttpError(409,'Stillingen eller CV-profilen er endret. Last varselet på nytt og godkjenn igjen.');
 const readiness=applicationReadiness(profile,job);if(!readiness.ready)return {needsReview:true,needsSetup:true,message:'Klargjør søknadsprofilen før du starter. Gjenstår: '+readiness.missing.join(' · ')};
 const direct=!!applicationTarget(job.applicationUrl||job.url);
 if(!direct&&!supportedPortal(job.applicationUrl||job.url))return {needsReview:true,message:'Automatisk innsending støttes ikke for denne portaladressen. Fullfør søknaden selv.'};
 let savedFields:FormAnswers={};
 if(direct){
 const form=await readApplicationForm(job);
 if(norm(form.title)!==norm(job.title)||norm(form.company)!==norm(job.company))return {needsReview:true,message:'Arbeidsgiverens skjema viser endrede stillingsopplysninger. Kontroller mottakeren før du søker.'};
 savedFields=prefillApplicationAnswers(profile,job,form.questions);
 if(form.blocked||form.questions.some(q=>q.required&&(q.kind==='legal'||savedFields[q.id]===undefined)))return {needsReview:true,message:form.blocked||'Arbeidsgiveren krever nye svar eller et konkret samtykke. De vanlige svarene fra søknadsprofilen er allerede klargjort.'};
 validateAnswers(form,profile,savedFields);
 }
 const previous=await db.prepare('SELECT data FROM applications WHERE owner_id=? AND job_id=?').bind(ownerId,jobId).first<{data:string}>();let app=previous?JSON.parse(previous.data) as Application:null;
 if(app&&!sameProfileFacts(app.profile,profile))return {needsReview:true,message:'CV-profilen er endret etter utkastet. Kontroller søknaden før innsending.'};
 if(!app&&automatic?.template)return {needsReview:true,message:'Søknadsutkastet må klargjøres fra den godkjente profilen først.'};
 if(!app){const result=await generate(ownerId,{action:'letter',profile,job,language:profile.preferences.geography.countries.includes('NO')||profile.preferences.geography.country==='Norge'?'nb':'en',tone:'profesjonell'}) as LetterResult;const now=new Date().toISOString();app={id:ownerId+':'+jobId,jobId,language:profile.preferences.geography.countries.includes('NO')||profile.preferences.geography.country==='Norge'?'nb':'en',letter:result.letter,cvSummary:result.cvSummary,questions:result.questions,fit:result.fit,profile,status:'draft',approvedAt:null,updatedAt:now};await db.prepare('INSERT OR IGNORE INTO applications (id,owner_id,job_id,data,updated_at) VALUES (?,?,?,?,?)').bind(app.id,ownerId,jobId,JSON.stringify(app),now).run();}
 if(!app.letter.trim()||app.questions?.length)return {needsReview:true,message:'Utkastet er lagret, men inneholder spørsmål som må avklares før det sendes.'};
 const latest=await db.prepare('SELECT data FROM jobs WHERE id=? AND owner_id=?').bind(jobId,ownerId).first<{data:string}>();const latestProfile=await db.prepare('SELECT data FROM profiles WHERE owner_id=?').bind(ownerId).first<{data:string}>();if(!latest||!latestProfile||await approvalHash(JSON.parse(latest.data),profileSchema.parse(JSON.parse(latestProfile.data)))!==expectedHash)throw new HttpError(409,'Stillingen eller CV-profilen er endret under klargjøring. Godkjenn på nytt.');
 if(automatic)await automatic.authorize();
 if(!direct)return await applyAsGuest(ownerId,job,async()=>{if(automatic)await automatic.authorize();const currentJob=await db.prepare('SELECT data FROM jobs WHERE id=? AND owner_id=?').bind(jobId,ownerId).first<{data:string}>();const currentProfile=await db.prepare('SELECT data FROM profiles WHERE owner_id=?').bind(ownerId).first<{data:string}>();if(!currentJob||!currentProfile||await approvalHash(JSON.parse(currentJob.data),profileSchema.parse(JSON.parse(currentProfile.data)))!==expectedHash)throw new HttpError(409,'Stillingen eller CV-profilen er endret. Godkjenn på nytt.');},automatic?.beforeDispatch);
 const packet=await prepareSubmission(ownerId,jobId,savedFields);
 if(packet.status!=='ready')return {submission:packet};
 return {submission:await submitApplication(ownerId,packet.id,packet.hash,automatic?async()=>{await automatic.authorize();await automatic.beforeDispatch?.();}:undefined)};
 }finally{await db.prepare("DELETE FROM sync_state WHERE id=? AND json_extract(data,'$.token')=?").bind(lock,token).run();}
}
