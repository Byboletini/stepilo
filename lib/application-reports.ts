import {z} from 'zod';
import {database,HttpError} from './server';
import {deliveryHistory} from './delivery-history';
import type {Application} from './model';

export const externalDeliveryInput=z.object({jobId:z.string().min(1).max(250),confirm:z.literal(true),evidence:z.string().trim().min(10).max(2000),receiptUrl:z.union([z.literal(''),z.string().max(2000).url().refine(value=>value.startsWith('https://'))]).optional()});

// A private owner report is distinct from a provider-verified receipt. It never
// contacts an employer or bills a submission, but it must block a duplicate.
export async function reportExternalDelivery(ownerId:string,input:unknown){
 const value=externalDeliveryInput.parse(input),db=database();
 const row=await db.prepare('SELECT data FROM applications WHERE owner_id=? AND job_id=?').bind(ownerId,value.jobId).first<{data:string}>();
 if(!row)throw new HttpError(404,'Lagre søknadsutkastet før du registrerer innsendingen.');
 const application=JSON.parse(row.data) as Application;if(application.externalDelivery)return application;
 if(await deliveryHistory(ownerId,value.jobId))throw new HttpError(409,'En innsending er allerede registrert eller venter på avklaring.');
 const key='submit:'+ownerId+':'+value.jobId,token=crypto.randomUUID(),reportedAt=new Date().toISOString();
 if(!await db.prepare('INSERT OR IGNORE INTO sync_state (id,data) VALUES (?,?) RETURNING id').bind(key,JSON.stringify({token,kind:'external-report',reportedAt})).first())throw new HttpError(409,'Søknaden behandles allerede eller venter på avklaring.');
 try{
  const report={reportedAt,evidence:value.evidence,...(value.receiptUrl?{receiptUrl:value.receiptUrl}:{})};
  const saved=await db.prepare("UPDATE applications SET data=json_set(data,'$.externalDelivery',json(?),'$.updatedAt',?),updated_at=? WHERE owner_id=? AND job_id=? RETURNING data").bind(JSON.stringify(report),reportedAt,reportedAt,ownerId,value.jobId).first<{data:string}>();
  if(!saved)throw new HttpError(404,'Søknaden finnes ikke lenger.');
  return JSON.parse(saved.data) as Application;
 }catch(error){await db.prepare("DELETE FROM sync_state WHERE id=? AND json_extract(data,'$.token')=?").bind(key,token).run();throw error;}
}
