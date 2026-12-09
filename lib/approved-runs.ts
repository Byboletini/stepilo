import {env} from 'cloudflare:workers';
import {accountDeletionPending} from './account-deletion-state';
import {database,HttpError} from './server';
import {requireFeatureAccess} from './billing';
import {deliveryHistory} from './delivery-history';
import {recordApplicationNotice} from './notifications';
import {approvedRunInput,type ApprovedRun,type ApprovedRunItem} from './approved-run-model';
import {prepareApprovedItem,verifyApprovedItem,dispatchApprovedItem,frozenHash,type FrozenItem} from './approved-run-dispatch';

type StoredRun=Omit<ApprovedRun,'items'>&{ownerId:string;previewExpiresAt:string;noticeConsent?:boolean;items:FrozenItem[]};
const PREFIX='agent:approved-run:';
const key=(id:string)=>PREFIX+id;
export const approvedRunsAvailable=(ownerId:string)=>!!env.APP_OPERATOR_USER_ID&&ownerId===env.APP_OPERATOR_USER_ID;
export const approvedRunsEnabled=()=>env.APPROVED_APPLICATION_RUNS_ENABLED==='true'&&!!env.APP_OPERATOR_USER_ID;
export async function approvedRunRuntime(){
  const ownerId=env.APP_OPERATOR_USER_ID;
  if(!ownerId)return {enabled:false,active:0,confirmed:0,pending:0};
  const rows=await database().prepare("SELECT data FROM sync_state WHERE id LIKE ? AND json_extract(data,'$.ownerId')=? AND json_extract(data,'$.approvedAt') IS NOT NULL LIMIT 100").bind(PREFIX+'%',ownerId).all<{data:string}>();
  const runs=rows.results.map(row=>JSON.parse(row.data) as StoredRun);
  return {enabled:approvedRunsEnabled(),active:runs.filter(run=>['queued','running'].includes(run.state)).length,confirmed:runs.reduce((n,run)=>n+run.items.filter(item=>item.state==='submitted').length,0),pending:runs.reduce((n,run)=>n+run.items.filter(item=>item.state==='unknown'||item.state==='processing').length,0)};
}
function publicRun(run:StoredRun):ApprovedRun{
  return {id:run.id,state:run.state,hash:run.hash,runAt:run.runAt,expiresAt:run.expiresAt,createdAt:run.createdAt,updatedAt:run.updatedAt,approvedAt:run.approvedAt,
    items:run.items.map(({jobId,title,company,location,target,matchScore,state,documents,answers,privacyNotice,message,attemptedAt,receipt})=>({jobId,title,company,location,target,matchScore,state,documents,answers,privacyNotice,message,attemptedAt,receipt}))};
}
async function read(ownerId:string,id:string){
  const row=await database().prepare('SELECT data FROM sync_state WHERE id=?').bind(key(id)).first<{data:string}>();
  if(!row)throw new HttpError(404,'Bakgrunnskjøringen finnes ikke.');
  const run=JSON.parse(row.data) as StoredRun;if(run.ownerId!==ownerId)throw new HttpError(404,'Bakgrunnskjøringen finnes ikke.');return run;
}
async function write(run:StoredRun){run.updatedAt=new Date().toISOString();await database().prepare('INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').bind(key(run.id),JSON.stringify(run)).run();}
async function state(ownerId:string,id:string,next:StoredRun['state'],allowed:StoredRun['state'][]){
  const result=await database().prepare("UPDATE sync_state SET data=json_set(data,'$.state',?,'$.updatedAt',?) WHERE id=? AND json_extract(data,'$.ownerId')=? AND json_extract(data,'$.state') IN (SELECT value FROM json_each(?))").bind(next,new Date().toISOString(),key(id),ownerId,JSON.stringify(allowed)).run();
  return (result.meta?.changes||0)>0;
}
// Status changes and cancellation are atomic. Saving a receipt never restores a
// cancelled run from an older in-memory copy.
async function saveItems(run:StoredRun){
 const stored=await read(run.ownerId,run.id);if(stored.hash!==run.hash)throw new HttpError(409,'Søknadspakken er endret.');
 // Dispatcher results may change status, never the frozen recipient, letter,
 // consent, documents or hashes that the owner actually reviewed.
 const items=stored.items.map(original=>{const result=run.items.find(item=>item.jobId===original.jobId);return result?{...original,state:result.state,message:result.message,attemptedAt:result.attemptedAt,receipt:result.receipt}:original;});
 await database().prepare("UPDATE sync_state SET data=json_set(data,'$.items',json(?),'$.updatedAt',?) WHERE id=? AND json_extract(data,'$.ownerId')=? AND json_extract(data,'$.hash')=?").bind(JSON.stringify(items),new Date().toISOString(),key(run.id),run.ownerId,run.hash).run();run.items=items;
}
async function releaseActive(run:StoredRun){await database().prepare("DELETE FROM sync_state WHERE id=? AND json_extract(data,'$.runId')=?").bind('agent:approved-active:'+run.ownerId,run.id).run();}

export async function listApprovedRuns(ownerId:string){
  const rows=await database().prepare("SELECT data FROM sync_state WHERE id LIKE ? AND json_extract(data,'$.ownerId')=? ORDER BY json_extract(data,'$.createdAt') DESC LIMIT 20").bind(PREFIX+'%',ownerId).all<{data:string}>();
  return {available:approvedRunsAvailable(ownerId),enabled:approvedRunsAvailable(ownerId)&&approvedRunsEnabled(),runs:rows.results.map(r=>publicRun(JSON.parse(r.data)))};
}

export async function previewApprovedRun(ownerId:string,input:unknown){
  if(!approvedRunsAvailable(ownerId))throw new HttpError(403,'Denne avgrensede testen er bare tilgjengelig for eierkontoen.');
  await requireFeatureAccess(ownerId);const parsed=approvedRunInput.parse(input),now=Date.now(),at=Date.parse(parsed.runAt);
  if(at<now-60000||at>now+23*3600000)throw new HttpError(400,'Velg et tidspunkt innen det neste døgnet.');
  const items:FrozenItem[]=[];for(const selected of parsed.jobs)items.push(await prepareApprovedItem(ownerId,selected));
  const createdAt=new Date().toISOString(),id=crypto.randomUUID();
  const run:StoredRun={id,ownerId,state:'preview',hash:'',createdAt,updatedAt:createdAt,runAt:new Date(Math.max(now,at)).toISOString(),expiresAt:new Date(now+24*3600000).toISOString(),previewExpiresAt:new Date(now+15*60000).toISOString(),items};
  run.hash=await frozenHash({id,ownerId,runAt:run.runAt,expiresAt:run.expiresAt,items});await write(run);return publicRun(run);
}

export async function approveRun(ownerId:string,id:string,hash:string,confirm:boolean,retry=false,noticeConsent=false){
  if(!approvedRunsAvailable(ownerId)||!approvedRunsEnabled())throw new HttpError(503,'Den avgrensede bakgrunnskøen er ikke aktivert. Pakken er lagret privat.');
  if(!confirm)throw new HttpError(400,'Godkjenn de navngitte mottakerne og dokumentene før køen starter.');
  await requireFeatureAccess(ownerId);const run=await read(ownerId,id);
  if(run.hash!==hash||Date.parse(run.expiresAt)<Date.now()||(!retry&&(run.state!=='preview'||Date.parse(run.previewExpiresAt)<Date.now()))||retry&&(run.state!=='completed'||!run.approvedAt))throw new HttpError(409,'Gjennomgangen er endret eller utløpt. Lag en ny pakke.');
  const selected=retry?run.items.filter(item=>item.state==='blocked'&&!item.attemptedAt):run.items;
  if(selected.some(item=>item.privacyNotice)&&!run.noticeConsent&&!noticeConsent)throw new HttpError(400,'Gjennomgå personvernmeldingen som er lenket til disse konkrete pakkene.');
  if(!selected.length)throw new HttpError(409,'Ingen søknader kan prøves igjen uten å avklare et tidligere sendeforsøk.');
  const active=await database().prepare("SELECT id FROM sync_state WHERE id LIKE ? AND json_extract(data,'$.ownerId')=? AND json_extract(data,'$.state') IN ('queued','running') LIMIT 1").bind(PREFIX+'%',ownerId).first();
  if(active)throw new HttpError(409,'Du har allerede en aktiv bakgrunnskjøring. Avslutt den før du starter en ny.');
  for(const item of selected){await verifyApprovedItem(ownerId,item);if(await deliveryHistory(ownerId,item.jobId))throw new HttpError(409,'En valgt stilling er allerede sendt eller venter på avklaring.');}
  // The owner and at most three immutable, named packets are the entire grant.
  // This does not activate the old broad mandate or any other member account.
  const activeKey='agent:approved-active:'+ownerId;
  const lock=await database().prepare('INSERT OR IGNORE INTO sync_state (id,data) VALUES (?,?) RETURNING id').bind(activeKey,JSON.stringify({runId:id})).first();
  if(!lock)throw new HttpError(409,'Du har allerede en aktiv bakgrunnskjøring.');
  try{
    run.state='queued';run.approvedAt=run.approvedAt||new Date().toISOString();
    run.noticeConsent=run.noticeConsent||noticeConsent;
    for(const item of selected){item.state='queued';delete item.message;}
    const at=new Date().toISOString();
    const saved=await database().prepare("UPDATE sync_state SET data=json_set(data,'$.state','queued','$.approvedAt',?,'$.updatedAt',?,'$.items',json(?),'$.noticeConsent',json(?)) WHERE id=? AND json_extract(data,'$.state')=? AND json_extract(data,'$.hash')=? AND json_extract(data,'$.ownerId')=?").bind(run.approvedAt,at,JSON.stringify(run.items),JSON.stringify(run.noticeConsent),key(id),retry?'completed':'preview',hash,ownerId).run();
    if(!saved.meta?.changes)throw new HttpError(409,'Gjennomgangen er allerede brukt eller avsluttet.');
    return publicRun(run);
  }catch(error){await releaseActive(run);throw error;}
}

export async function cancelApprovedRun(ownerId:string,id:string){const run=await read(ownerId,id);await state(ownerId,id,'cancelled',['preview','queued','running']);await releaseActive(run);return publicRun(await read(ownerId,id));}

async function authorize(ownerId:string,id:string,hash:string,item:FrozenItem){
  if(!approvedRunsEnabled()||!approvedRunsAvailable(ownerId))throw new HttpError(403,'Bakgrunnskjøringen er deaktivert.');
  const run=await read(ownerId,id);
  if(item.privacyNotice&&!run.noticeConsent)throw new HttpError(403,'Personvernmeldingen for denne pakken er ikke gjennomgått.');
  if(!run.approvedAt||run.hash!==hash||!['queued','running'].includes(run.state)||Date.parse(run.expiresAt)<Date.now()||run.items.length>3)throw new HttpError(409,'Tillatelsen til denne kjøringen er avsluttet eller utløpt.');
  const permitted=run.items.find(i=>i.jobId===item.jobId&&['queued','processing'].includes(i.state));
  const immutable=(value:FrozenItem)=>{const {state:_state,message:_message,attemptedAt:_attemptedAt,receipt:_receipt,...packet}=value;return packet;};
  if(!permitted||await frozenHash(immutable(permitted))!==await frozenHash(immutable(item)))throw new HttpError(403,'Denne pakken er ikke omfattet av den godkjente kjøringen.');
  await verifyApprovedItem(ownerId,item);await requireFeatureAccess(ownerId);
}

export async function runApprovedApplications(now=new Date(),budgetMs=120000){
  if(!approvedRunsEnabled())return {enabled:false,processed:0,submitted:0,blocked:0,unknown:0};
  const ownerId=env.APP_OPERATOR_USER_ID!,db=database(),started=Date.now();
  if(await accountDeletionPending(ownerId))return {enabled:true,processed:0,submitted:0,blocked:0,unknown:0};
  const rows=await db.prepare("SELECT data FROM sync_state WHERE id LIKE ? AND json_extract(data,'$.ownerId')=? AND json_extract(data,'$.state') IN ('queued','running') AND json_extract(data,'$.runAt')<=? ORDER BY json_extract(data,'$.runAt') LIMIT 1").bind(PREFIX+'%',ownerId,now.toISOString()).all<{data:string}>();
  const result={enabled:true,processed:0,submitted:0,blocked:0,unknown:0};
  for(const row of rows.results){
    let run=JSON.parse(row.data) as StoredRun;const lease='agent:approved-lease:'+run.id,token=crypto.randomUUID();
    const locked=await db.prepare("INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data WHERE CAST(json_extract(sync_state.data,'$.until') AS INTEGER)<? RETURNING id").bind(lease,JSON.stringify({token,until:Date.now()+240000}),Date.now()).first();
    if(!locked)continue;
    try{
      run=await read(ownerId,run.id);if(!['queued','running'].includes(run.state))continue;
      if(Date.parse(run.expiresAt)<Date.now()){await state(ownerId,run.id,'expired',['queued','running']);await releaseActive(run);continue;}
      if(!await state(ownerId,run.id,'running',['queued','running']))continue;run.state='running';
      for(const item of run.items){if(item.state==='processing'){item.state=item.attemptedAt?'unknown':'blocked';item.message='En tidligere kjøring ble avbrutt. Denne søknaden forsøkes ikke igjen automatisk.';}}
      await saveItems(run);
      for(let index=0;index<run.items.length&&Date.now()-started<budgetMs;index++){
        run=await read(ownerId,run.id);if(run.state!=='running')break;
        const item=run.items[index];if(item.state!=='queued')continue;
        if(await deliveryHistory(ownerId,item.jobId)){item.state='blocked';item.message='Stillingen har allerede en innsending eller et uavklart resultat.';result.blocked++;await saveItems(run);continue;}
        result.processed++;
        try{
          await authorize(ownerId,run.id,run.hash,item);item.state='processing';await saveItems(run);
          const outcome=await dispatchApprovedItem(ownerId,item,()=>authorize(ownerId,run.id,run.hash,item),async()=>{
            await authorize(ownerId,run.id,run.hash,item);item.attemptedAt=new Date().toISOString();
            const latest=await read(ownerId,run.id);if(latest.state!=='running')throw new HttpError(409,'Kjøringen er avbrutt.');latest.items[index]=item;await saveItems(latest);
          });
          item.state=outcome.state;item.message=outcome.message;item.receipt=outcome.receipt;
        }catch(error){item.state=item.attemptedAt?'unknown':'blocked';item.message=error instanceof HttpError?error.message:'Søknaden kunne ikke fullføres. Resultatet må kontrolleres før et nytt forsøk.';}
        const latest=await read(ownerId,run.id);latest.items[index]=item;await saveItems(latest);run=latest;
        if(item.state==='queued'||item.state==='skipped')continue;
        if(item.state==='submitted')result.submitted++;else if(item.state==='unknown')result.unknown++;else result.blocked++;
        await recordApplicationNotice(ownerId,item.jobId,item.state==='submitted'?'Arbeidsgiveren har bekreftet mottak.':item.message||'Søknaden trenger gjennomgang.',item.state==='submitted'?'submitted':item.state==='unknown'?'unknown':'needs_review');
      }
      run=await read(ownerId,run.id);if(run.state==='running'&&run.items.every(i=>!['queued','processing'].includes(i.state))){await state(ownerId,run.id,'completed',['running']);await releaseActive(run);}
    }finally{await db.prepare("DELETE FROM sync_state WHERE id=? AND json_extract(data,'$.token')=?").bind(lease,token).run();}
  }
  return result;
}
