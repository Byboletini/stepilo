import {isLocale,translate} from './i18n';
import {applicationCapability} from './application-capability';
import {jobSummary} from './job-summary';
import {database} from './server';
import {deliverPush,pushReady,type PushSubscriptionData} from './push';
import {digest} from './recruitee';
import type {Job,JobNotification} from './model';
export async function notificationsFor(ownerId:string){const rows=await database().prepare('SELECT data,read_at FROM notifications WHERE owner_id=? ORDER BY created_at DESC LIMIT 100').bind(ownerId).all<{data:string;read_at:string|null}>();return rows.results.map(r=>{const notice=JSON.parse(r.data) as JobNotification;return {...notice,applicationMessage:notice.applicationMessage?translate('nb',notice.applicationMessage):notice.applicationMessage,applicationReason:notice.applicationReason?translate('nb',notice.applicationReason):notice.applicationReason,readAt:r.read_at};});}
async function matchNotification(ownerId:string,job:Job){
 const id=await digest(`${ownerId}:match:${job.id}`),createdAt=new Date().toISOString();
 const data:JobNotification={id,jobId:job.id,title:job.title,body:[job.company,job.location].filter(Boolean).join(' · '),createdAt,readAt:null,summary:jobSummary(job),matchScore:job.match?.score,applicationMessage:applicationCapability(job).message};
 return database().prepare("INSERT OR IGNORE INTO notifications (id,owner_id,data,read_at,created_at) SELECT ?,?,?,NULL,? WHERE NOT EXISTS (SELECT 1 FROM notifications WHERE owner_id=? AND json_extract(data,'$.jobId')=?)").bind(id,ownerId,JSON.stringify(data),createdAt,ownerId,job.id);
}
export async function notifyMatch(ownerId:string,job:Job){const result=await (await matchNotification(ownerId,job)).run();return !!result.meta?.changes;}
export async function notifyMatches(ownerId:string,jobs:Job[]){
 if(!jobs.length)return 0;
 const statements=await Promise.all(jobs.map(job=>matchNotification(ownerId,job)));
 const results=await database().batch(statements);
 return results.reduce((count,result)=>count+(result.meta?.changes||0),0);
}
export async function notifyPush(ownerId:string,count:number){if(!pushReady()||count<1)return {sent:0,failed:0};const db=database();const [devices,notices]=await Promise.all([db.prepare('SELECT id,data FROM push_subscriptions WHERE owner_id=? LIMIT 5').bind(ownerId).all<{id:string;data:string}>(),db.prepare('SELECT data FROM notifications WHERE owner_id=? ORDER BY created_at DESC LIMIT ?').bind(ownerId,Math.min(count,50)).all<{data:string}>()]);const savedProfile=await db.prepare('SELECT data FROM profiles WHERE owner_id=?').bind(ownerId).first<{data:string}>();const selectedLanguage=savedProfile?JSON.parse(savedProfile.data).preferences?.uiLanguage:null;const language=isLocale(selectedLanguage)?selectedLanguage:'nb';const t=(text:string|undefined)=>translate(language,text);let sent=0,failed=0;for(const item of notices.results){const notice=JSON.parse(item.data) as JobNotification;for(const row of devices.results){try{const r=await deliverPush(JSON.parse(row.data) as PushSubscriptionData,{title:notice.title,lang:language,body:[notice.body,notice.matchScore!==undefined?`${notice.matchScore}/100`:undefined,notice.summary,t(notice.applicationMessage),t('Vil du søke? Åpne Hirlo for å godkjenne.')].filter(Boolean).join(' · ').slice(0,700),url:'/?view=notifications&job='+encodeURIComponent(notice.jobId),tag:'gethired-match-'+notice.id});if(r.status===404||r.status===410)await db.prepare('DELETE FROM push_subscriptions WHERE id=? AND owner_id=?').bind(row.id,ownerId).run();if(r.ok)sent++;else failed++;}catch{failed++;}}}return {sent,failed};}

export async function recordApplicationNotice(ownerId:string,jobId:string,message:string,status:NonNullable<JobNotification['applicationStatus']>,session?:{id:string;expiresAt:string;status?:string},reason?:string){
 const db=database();let rows=await db.prepare("SELECT id,data FROM notifications WHERE owner_id=? AND json_extract(data,'$.jobId')=?").bind(ownerId,jobId).all<{id:string;data:string}>();
 if(!rows.results.length){const job=await db.prepare('SELECT data FROM jobs WHERE id=? AND owner_id=?').bind(jobId,ownerId).first<{data:string}>();if(!job)return;await notifyMatch(ownerId,JSON.parse(job.data));rows=await db.prepare("SELECT id,data FROM notifications WHERE owner_id=? AND json_extract(data,'$.jobId')=?").bind(ownerId,jobId).all<{id:string;data:string}>();}
 for(const row of rows.results){const data=JSON.parse(row.data) as JobNotification;
 if(data.applicationStatus==='submitted'&&status!=='submitted'||data.applicationStatus==='unknown'&&status!=='submitted'&&status!=='unknown')continue;
 const activeSession=session&&(!session.status||session.status==='active')&&Date.parse(session.expiresAt)>Date.now()?session:undefined;
 const changed=data.applicationMessage!==message||data.applicationStatus!==status||data.applicationReason!==reason||(activeSession?data.applicationSessionId!==activeSession.id:!!session&&!!data.applicationSessionId);
 if(!changed)continue;
 data.applicationMessage=message;data.applicationStatus=status;data.applicationUpdatedAt=new Date().toISOString();if(reason)data.applicationReason=reason;else delete data.applicationReason;if(activeSession){data.applicationSessionId=activeSession.id;data.applicationSessionExpiresAt=activeSession.expiresAt;}else if(session){delete data.applicationSessionId;delete data.applicationSessionExpiresAt;}
 await db.prepare('UPDATE notifications SET data=?,read_at=NULL WHERE id=? AND owner_id=?').bind(JSON.stringify(data),row.id,ownerId).run();
 if(!['needs_review','ready'].includes(status)||!pushReady())continue;
 const profile=await db.prepare('SELECT data FROM profiles WHERE owner_id=?').bind(ownerId).first<{data:string}>();if(!profile||!JSON.parse(profile.data).preferences?.notifyMatches)continue;const preferredLanguage=JSON.parse(profile.data).preferences?.uiLanguage;const language=isLocale(preferredLanguage)?preferredLanguage:'nb';
 // One push per persisted obstacle/session, including concurrent continuation requests.
 const key='application-push:'+await digest(JSON.stringify([ownerId,row.id,status,message,reason,session?.id||data.applicationSessionId]));
 const once=await db.prepare('INSERT OR IGNORE INTO sync_state (id,data) VALUES (?,?) RETURNING id').bind(key,JSON.stringify({at:new Date().toISOString()})).first();if(!once)continue;
 const devices=await db.prepare('SELECT id,data FROM push_subscriptions WHERE owner_id=? LIMIT 5').bind(ownerId).all<{id:string;data:string}>();
 for(const device of devices.results){try{const response=await deliverPush(JSON.parse(device.data) as PushSubscriptionData,{title:translate(language,'Søknaden trenger din hjelp'),lang:language,body:[data.title,translate(language,message)].join(' · ').slice(0,500),url:'/?view=notifications&job='+encodeURIComponent(jobId)+'&continue=1',tag:'gethired-application-'+data.id});if(response.status===404||response.status===410)await db.prepare('DELETE FROM push_subscriptions WHERE id=? AND owner_id=?').bind(device.id,ownerId).run();}catch{/* The in-app obstacle remains available; never retry ambiguous delivery here. */}}
 }
}
