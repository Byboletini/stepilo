import {requireFeatureAccess} from './billing';
import {deliveryHistory} from './delivery-history';
import {applicationAutofillScript} from './application-autofill';
import {sameProfileFacts} from './approval';
import {buildApplicationDocuments,bucket,getDocument} from './documents';
import {database,HttpError} from './server';
import {profileSchema,type Application,type Job} from './model';

// The desktop app opens the employer's form in a real window on the candidate's
// own computer. Hirlo fills in name, contact details, letter and CV there; the
// candidate checks the form, completes any security check and presses send.
// Hirlo never presses send in this window.
export type DesktopPortalPacket={jobId:string;title:string;company:string;url:string;origin:string;script:string};

// Greenhouse's own application form, without the employer site's redirect.
export function desktopFormUrl(job:Job){
 const target=job.applicationUrl||job.url;
 const greenhouse=/^greenhouse:([A-Za-z0-9_-]{1,100}):(\d{1,20})$/.exec(job.sourceId||'');
 if(greenhouse)return 'https://job-boards.greenhouse.io/embed/job_app?for='+encodeURIComponent(greenhouse[1])+'&token='+greenhouse[2];
 return target;
}

export async function desktopPortalPacket(ownerId:string,jobId:string):Promise<DesktopPortalPacket>{
 await requireFeatureAccess(ownerId);
 if(await deliveryHistory(ownerId,jobId))throw new HttpError(409,'Denne søknaden er allerede sendt eller venter på avklaring. Hirlo åpner den ikke på nytt.');
 const db=database();
 const [j,a,p]=await Promise.all([
  db.prepare('SELECT data FROM jobs WHERE id=? AND owner_id=?').bind(jobId,ownerId).first<{data:string}>(),
  db.prepare('SELECT data FROM applications WHERE job_id=? AND owner_id=?').bind(jobId,ownerId).first<{data:string}>(),
  db.prepare('SELECT data FROM profiles WHERE owner_id=?').bind(ownerId).first<{data:string}>(),
 ]);
 if(!j||!a||!p)throw new HttpError(400,'Lagre søknadsutkastet først.');
 const job=JSON.parse(j.data) as Job,application=JSON.parse(a.data) as Application;
 if(job.expires&&Date.parse(job.expires)<Date.now())throw new HttpError(410,'Stillingen er utløpt.');
 if(!sameProfileFacts(application.profile,profileSchema.parse(JSON.parse(p.data))))throw new HttpError(409,'CV-profilen er endret etter utkastet. Kontroller søknaden før innsending.');
 if(!application.letter.trim()||!application.profile.name.trim())throw new HttpError(400,'Fyll inn navn og søknadstekst først.');
 let url:URL;try{url=new URL(desktopFormUrl(job));}catch{throw new HttpError(422,'Stillingen har ingen gyldig søknadsadresse.');}
 if(url.protocol!=='https:'||url.username||url.password||url.port)throw new HttpError(422,'Stillingen har ingen sikker søknadsadresse.');
 // Reuse the CV made for this exact draft; build it once otherwise.
 const reused=await db.prepare("SELECT id FROM documents WHERE owner_id=? AND json_extract(data,'$.applicationId')=? AND json_extract(data,'$.kind')='cv' AND created_at>=? ORDER BY created_at DESC LIMIT 1").bind(ownerId,application.id,application.updatedAt).first<{id:string}>();
 const cvDocument=reused||(await buildApplicationDocuments(ownerId,application,job)).find(d=>d.kind==='cv');
 if(!cvDocument)throw new HttpError(500,'CV-en kunne ikke lages.');
 const stored=await getDocument(ownerId,cvDocument.id),object=await bucket().get(stored.key);if(!object)throw new HttpError(404,'CV-dokumentet mangler.');
 const bytes=new Uint8Array(await object.arrayBuffer());let encoded='';for(let i=0;i<bytes.length;i+=8192)encoded+=String.fromCharCode(...bytes.slice(i,i+8192));
 const profile=application.profile;
 const script=applicationAutofillScript({origin:url.origin,name:profile.name,email:profile.email,phone:profile.phone,letter:application.letter,cv:btoa(encoded),cvName:stored.name});
 return {jobId,title:job.title,company:job.company,url:url.href,origin:url.origin,script};
}
