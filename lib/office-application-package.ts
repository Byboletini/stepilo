import {requireFeatureAccess} from './billing';
import {personName,personNameInText} from './person-name';
import {applicationPdf,bucket,findPreparedOfficeDocument,publicDocument,storeDocument,type StoredDocument} from './documents';
import type {Application,Job} from './model';
import {sendingProfile} from './onboarding';
import {applicationTarget} from './portal-target';
import {digest} from './recruitee';
import {database,HttpError} from './server';

type OfficeDocumentKind='cv'|'letter';
type DraftReference={jobId:string;applicationRevision:string};

export async function officeApplicationDraft(ownerId:string,input:DraftReference){
 await requireFeatureAccess(ownerId);
 const db=database();
 const [jobRow,applicationRow]=await Promise.all([
  db.prepare('SELECT data FROM jobs WHERE id=? AND owner_id=?').bind(input.jobId,ownerId).first<{data:string}>(),
  db.prepare('SELECT data FROM applications WHERE job_id=? AND owner_id=?').bind(input.jobId,ownerId).first<{data:string}>(),
 ]);
 if(!jobRow||!applicationRow)throw new HttpError(404,'Stillingen eller søknadsutkastet finnes ikke.');
 const job=JSON.parse(jobRow.data) as Job;
 const application=JSON.parse(applicationRow.data) as Application;
 if(application.updatedAt!==input.applicationRevision)throw new HttpError(409,'Utkastet er endret. Åpne gjennomgangen igjen.');
 if(!application.letter.trim()||!application.profile.name.trim())throw new HttpError(422,'Fyll inn navn og søknadstekst først.');
 if(!applicationTarget(job.applicationUrl||job.url))throw new HttpError(422,'Denne stillingen har ikke et støttet Recruitee-skjema.');
 if(job.expires&&Date.parse(job.expires)<Date.now())throw new HttpError(410,'Stillingen er utløpt.');
 return {job,application};
}

async function documentInput(application:Application,job:Job,kind:OfficeDocumentKind){
 const isCv=kind==='cv';
 const original=isCv?sendingProfile(application.profile):application.profile;
 const profile={...original,name:personName(original.name)};
 const {name,headline,email,phone,location,experience,education,skills,languages}=profile;
 const language=application.language||'nb';
 const summary=isCv?application.cvSummary||profile.summary:'';
 const letter=isCv?'':personNameInText(application.letter,profile.name);
 const entries=(values:typeof experience)=>values.map(({title,organization,period,description})=>[title,organization,period,description]);
 const rendered=isCv?[summary,entries(experience),entries(education),skills,languages]:[job.title,job.company,letter];
 // Fingerprint the actual document inputs. Saving an unchanged draft may
 // create a new application revision, but does not change the PDF.
 const renderKey=await digest(JSON.stringify(['office-pdf-v2',kind,language,name,headline,email,phone,location,rendered]));
 return {profile,language,summary,letter,renderKey};
}

async function hasPdf(doc:StoredDocument){
 if(doc.mime!=='application/pdf')return false;
 const file=await bucket().head(doc.key);
 return !!file&&file.size===doc.size&&file.size>0;
}

export async function prepareOfficeDocument(ownerId:string,application:Application,job:Job,kind:OfficeDocumentKind){
 const input=await documentInput(application,job,kind);
 const existing=await findPreparedOfficeDocument(ownerId,application.id,kind,input.renderKey);
 if(existing&&await hasPdf(existing))return publicDocument(existing);
 if(existing){
  // Leave old document references intact. A missing or invalid object cannot
  // occupy the prepared slot when the candidate opens the review again.
  await database().prepare("UPDATE documents SET data=json_remove(data,'$.officeRenderKey') WHERE id=? AND owner_id=? AND json_extract(data,'$.officeRenderKey')=?")
   .bind(existing.id,ownerId,input.renderKey).run();
 }
 const bytes=await applicationPdf(input.profile,kind,input.letter,input.summary,job,input.language);
 const name=kind==='cv'?`CV-${input.profile.name}.pdf`:`Soknad-${job.company}.pdf`;
 return storeDocument(ownerId,{name,kind,mime:'application/pdf',bytes,applicationId:application.id,officeRenderKey:input.renderKey});
}

export async function preparedOfficeDocuments(ownerId:string,application:Application,job:Job){
 return Promise.all((['cv','letter'] as const).map(async kind=>{
  const {renderKey}=await documentInput(application,job,kind);
  const doc=await findPreparedOfficeDocument(ownerId,application.id,kind,renderKey);
  if(!doc||!await hasPdf(doc))throw new HttpError(409,'Dokumentene må klargjøres på nytt før du kan sende søknaden.');
  return publicDocument(doc);
 }));
}
