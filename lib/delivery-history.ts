import {database} from './server';

// Delivery decisions must query the job's complete history, never a paginated UI list.
export async function deliveryHistory(ownerId:string,jobId:string){
 const db=database();
 const external=await db.prepare("SELECT id FROM applications WHERE owner_id=? AND job_id=? AND json_extract(data,'$.externalDelivery.reportedAt') IS NOT NULL LIMIT 1").bind(ownerId,jobId).first();
 if(external)return 'reported' as const;
 const manual=await db.prepare("SELECT id FROM portal_sessions WHERE owner_id=? AND job_id=? AND json_extract(data,'$.status')='reported' LIMIT 1").bind(ownerId,jobId).first();
 if(manual)return 'reported' as const;
 const attempted=await db.prepare("SELECT id FROM submissions WHERE owner_id=? AND job_id=? AND status IN ('submitted','sending','unknown') UNION ALL SELECT id FROM portal_sessions WHERE owner_id=? AND job_id=? AND json_extract(data,'$.delivery.status') IN ('submitted','sending','unknown') LIMIT 1").bind(ownerId,jobId,ownerId,jobId).first();
 if(attempted)return 'attempted' as const;
 const locked=await db.prepare('SELECT id FROM sync_state WHERE id=?').bind('submit:'+ownerId+':'+jobId).first();
 return locked?'attempted' as const:null;
}
