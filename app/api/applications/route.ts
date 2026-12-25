import {z} from 'zod';
import {personNameInText} from '@/lib/person-name';
import {applicationForReview,ensureTemplateDraft} from '@/lib/application-draft';
import type {Job} from '@/lib/model';
import {withApplicationAllowance} from '@/lib/billing';
import {applicationInput,emptyProfile,profileSchema} from '@/lib/model';
import {owner,database,sameOrigin,jsonBody,json,failure,HttpError} from '@/lib/server';
export async function POST(request:Request){try{
 sameOrigin(request);const userId=await owner(),input=applicationInput.parse(await jsonBody(request)),db=database();
 if(!await db.prepare('SELECT id FROM jobs WHERE id=? AND owner_id=?').bind(input.jobId,userId).first())throw new HttpError(404,'Stillingen finnes ikke i ditt arbeidsområde.');
 const profile=await db.prepare('SELECT data FROM profiles WHERE owner_id=?').bind(userId).first<{data:string}>(),p=profile?profileSchema.parse(JSON.parse(profile.data)):emptyProfile;
 if(input.approve&&(!input.letter.trim()||!p.name.trim()||!p.email.trim()))throw new HttpError(400,'Fyll inn navn, e-post og søknadstekst før godkjenning.');
 const id=`${userId}:${input.jobId}`,now=new Date().toISOString();
 const data={id,jobId:input.jobId,language:input.language||'nb',letter:personNameInText(input.letter,p.name),cvSummary:input.cvSummary,answers:input.answers||[],questions:input.questions||[],fit:input.fit||[],profile:p,status:input.approve?'approved':'draft',approvedAt:input.approve?now:null,updatedAt:now};
 // An edited draft must retain an earlier delivery report, including concurrent saves.
 await withApplicationAllowance(userId,input.jobId,()=>db.prepare("INSERT INTO applications (id,owner_id,job_id,data,updated_at) VALUES (?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET data=CASE WHEN json_type(applications.data,'$.externalDelivery')='object' THEN json_set(excluded.data,'$.externalDelivery',json_extract(applications.data,'$.externalDelivery')) ELSE excluded.data END,updated_at=excluded.updated_at").bind(id,userId,input.jobId,JSON.stringify(data),now).run());
 const stored=await db.prepare('SELECT data FROM applications WHERE id=? AND owner_id=?').bind(id,userId).first<{data:string}>();
 return json({application:stored?JSON.parse(stored.data):data});
}catch(error){return failure(error);}}

export async function PATCH(request:Request){try{
 sameOrigin(request);
 const id=await owner();
 const {jobId,create}=z.object({jobId:z.string().min(1).max(250),create:z.literal(true).optional()}).parse(await jsonBody(request));
 const row=await database().prepare('SELECT data FROM jobs WHERE id=? AND owner_id=?').bind(jobId,id).first<{data:string}>();
 if(!row)throw new HttpError(404,'Stillingen finnes ikke i ditt arbeidsområde.');
 if(create){
  const saved=await database().prepare('SELECT data FROM profiles WHERE owner_id=?').bind(id).first<{data:string}>();
  if(!saved)throw new HttpError(400,'Lagre CV-profilen din først.');
  return json(await ensureTemplateDraft(id,profileSchema.parse(JSON.parse(saved.data)),JSON.parse(row.data) as Job));
 }
 return json({application:await applicationForReview(id,JSON.parse(row.data) as Job)});
}catch(error){return failure(error);}}
