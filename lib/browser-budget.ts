import {accountAccess,billingAccount,billingAdmin,effectiveBillingAccount,requireFeatureAccess} from './billing';
import {plans} from './plans';
import {database,HttpError} from './server';

// Reserve before asking the paid provider. Ambiguous provider failures consume a
// reservation too, so retries cannot create unbounded, untracked browser costs.
export async function reserveBrowserSession(ownerId:string){
 await requireFeatureAccess(ownerId);
 const access=accountAccess(await effectiveBillingAccount(ownerId,await billingAccount(ownerId)),billingAdmin(ownerId));
 const plan=access.plan?plans[access.plan]:null;
 if(!plan)throw new HttpError(402,'Velg en plan for å bruke portalnettleseren.');
 const maximum=Math.ceil(plan.applications*1.2);
 const period=['pilot','admin'].includes(access.period)?new Date().toISOString().slice(0,7):access.period;
 const id='browser-budget:'+ownerId+':'+period,at=new Date().toISOString();
 const reserved=await database().prepare("INSERT INTO sync_state (id,data) VALUES (?,json_object('used',1,'updatedAt',?)) ON CONFLICT(id) DO UPDATE SET data=json_object('used',CAST(json_extract(sync_state.data,'$.used') AS INTEGER)+1,'updatedAt',?) WHERE CAST(json_extract(sync_state.data,'$.used') AS INTEGER)<? RETURNING id").bind(id,at,at,maximum).first();
 if(!reserved)throw new HttpError(429,'Grensen for nye portaløkter i denne perioden er nådd. Eksisterende utkast er beholdt.');
 return id;
}

export async function releaseBrowserReservation(id:string){
 await database().prepare(`
  UPDATE sync_state
  SET data=json_set(data,'$.used',CAST(json_extract(data,'$.used') AS INTEGER)-1,'$.updatedAt',?)
  WHERE id=? AND CAST(json_extract(data,'$.used') AS INTEGER)>0
 `).bind(new Date().toISOString(),id).run();
}
