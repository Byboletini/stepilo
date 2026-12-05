import {deliveryHistory} from './delivery-history';
import type {PortalSession} from './model';
import {database,HttpError} from './server';

export type OfficeDeliveryStatus={
 status:'not_started'|'processing'|'unknown'|'submitted'|'reported';
 session?:PortalSession;
};

export async function officeDeliveryStatus(ownerId:string,jobId:string):Promise<OfficeDeliveryStatus>{
 const db=database();
 const job=await db.prepare('SELECT id FROM jobs WHERE id=? AND owner_id=?').bind(jobId,ownerId).first();
 if(!job)throw new HttpError(404,'Stillingen finnes ikke i ditt arbeidsområde.');

 const row=await db.prepare(`
  SELECT data FROM portal_sessions
  WHERE owner_id=? AND job_id=? AND json_type(data,'$.officeUrl')='text'
   AND (json_extract(data,'$.delivery.status') IN ('sending','unknown','submitted') OR json_extract(data,'$.status')='reported')
  ORDER BY (json_extract(data,'$.delivery.status') IS 'submitted') DESC, created_at DESC, id DESC
  LIMIT 1
 `).bind(ownerId,jobId).first<{data:string}>();
 if(!row){
  const history=await deliveryHistory(ownerId,jobId);
  return {status:history==='reported'?'reported':history?'unknown':'not_started'};
 }

 const {id,status,target,documents,createdAt,expiresAt,reportedAt,delivery}=JSON.parse(row.data) as PortalSession;
 const session:PortalSession={
  id,jobId,status,target,createdAt,expiresAt,reportedAt,recruiteeOffice:true,
  documents:documents.map(({id,name,mime,size,kind,createdAt,applicationId})=>({id,name,mime,size,kind,createdAt,applicationId})),
  ...(delivery?{delivery:{status:delivery.status,updatedAt:delivery.updatedAt,evidence:delivery.evidence}}:{}),
 };
 if(delivery?.status==='submitted')return {status:'submitted',session};
 if(status==='reported')return {status:'reported',session};
 return {status:delivery?.status==='sending'?'processing':'unknown',session};
}
