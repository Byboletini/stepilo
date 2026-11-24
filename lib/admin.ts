import {env} from 'cloudflare:workers';
import {z} from 'zod';
import {getStepiloUser,type StepiloUser} from './auth-user';
import {database,HttpError} from './server';
import {profileSchema} from './model';
import type {MemberPage,MemberSummary,SupportView,SupportAudit} from './admin-types';

// Both settings are owner-managed runtime values. CV fields and request bodies never grant roles.
export function isAdminUser(user:StepiloUser|null){
 const pinnedId=env.APP_ADMIN_USER_ID||env.APP_OPERATOR_USER_ID;
 return !!user&&!!pinnedId&&!!env.APP_ADMIN_EMAIL&&user.userId===pinnedId&&user.email.trim().toLowerCase()===env.APP_ADMIN_EMAIL.trim().toLowerCase();
}
export async function requireAdmin(){const user=await getStepiloUser();if(!user)throw new HttpError(401,'Logg inn for å åpne administrasjonen.');if(!isAdminUser(user))throw new HttpError(403,'Denne kontoen har ikke administratortilgang.');return user;}

// Include registered email accounts and older workspaces, even if their profile is still empty.
// D1 permits at most five terms in each compound SELECT; keep each group below that limit.
const owners=`SELECT owner_id FROM (SELECT owner_id FROM profiles UNION SELECT owner_id FROM jobs UNION SELECT owner_id FROM applications UNION SELECT owner_id FROM documents) UNION SELECT owner_id FROM auth_identities UNION SELECT owner_id FROM billing_accounts UNION SELECT owner_id FROM submissions`;
const selection=`SELECT o.owner_id AS ownerId,
 COALESCE(json_extract(CASE WHEN json_valid(p.data) THEN p.data ELSE '{}' END,'$.name'),'') AS name,
 COALESCE(json_extract(CASE WHEN json_valid(p.data) THEN p.data ELSE '{}' END,'$.email'),'') AS contactEmail,
 COALESCE(p.updated_at,b.updated_at,a.created_at) AS updatedAt,
 CASE WHEN p.owner_id IS NULL THEN 0 ELSE 1 END AS hasProfile,
 CASE WHEN a.owner_id IS NULL THEN 0 ELSE 1 END AS emailLinked,
 (SELECT COUNT(*) FROM jobs j WHERE j.owner_id=o.owner_id) AS jobs,
 (SELECT COUNT(*) FROM applications x WHERE x.owner_id=o.owner_id) AS applications,
 (SELECT COUNT(*) FROM submissions s WHERE s.owner_id=o.owner_id AND s.status='submitted') AS submitted
 FROM owners o LEFT JOIN profiles p ON p.owner_id=o.owner_id LEFT JOIN auth_identities a ON a.owner_id=o.owner_id LEFT JOIN billing_accounts b ON b.owner_id=o.owner_id`;
type SummaryRow=Omit<MemberSummary,'hasProfile'|'emailLinked'>&{hasProfile:number;emailLinked:number};
const safeSummary=(r:SummaryRow):MemberSummary=>({...r,name:typeof r.name==='string'?r.name.slice(0,160):'',contactEmail:typeof r.contactEmail==='string'?r.contactEmail.slice(0,320):'',hasProfile:!!r.hasProfile,emailLinked:!!r.emailLinked});

export async function memberPage(request:Request):Promise<MemberPage>{await requireAdmin();const url=new URL(request.url),q=(url.searchParams.get('q')||'').trim(),rawPage=url.searchParams.get('page')||'0';
 if(q.length>120||!/^\d{1,4}$/.test(rawPage)||Number(rawPage)>1000)throw new HttpError(400,'Søket eller sidetallet er ugyldig.');
 const page=Number(rawPage),db=database();
 const [rows,total]=await Promise.all([
  db.prepare(`WITH owners AS (${owners}), members AS (${selection}) SELECT * FROM members WHERE (?='' OR instr(lower(name),lower(?))>0 OR instr(lower(contactEmail),lower(?))>0 OR instr(lower(ownerId),lower(?))>0) ORDER BY ownerId LIMIT 26 OFFSET ?`).bind(q,q,q,q,page*25).all<SummaryRow>(),
  db.prepare(`WITH owners AS (${owners}) SELECT COUNT(*) AS n FROM owners`).first<{n:number}>(),
 ]);
 return {members:rows.results.slice(0,25).map(safeSummary),page,hasMore:rows.results.length>25,total:total?.n||0};
}

export const supportInput=z.object({ownerId:z.string().trim().min(1).max(250),reason:z.string().trim().min(5,'Skriv en kort grunn til at du åpner profilen.').max(300)}).strict();
export async function openSupportProfile(input:unknown):Promise<SupportView>{const actor=await requireAdmin(),{ownerId,reason}=supportInput.parse(input),db=database();
 const member=await db.prepare(`WITH owners AS (${owners}) ${selection} WHERE o.owner_id=?`).bind(ownerId).first<SummaryRow>();if(!member)throw new HttpError(404,'Medlemsprofilen finnes ikke.');
 const [saved,documentCount,portalCount,credential,billing,applications]=await Promise.all([
  db.prepare('SELECT data FROM profiles WHERE owner_id=?').bind(ownerId).first<{data:string}>(),
  db.prepare('SELECT COUNT(*) AS n FROM documents WHERE owner_id=?').bind(ownerId).first<{n:number}>(),
  db.prepare('SELECT COUNT(*) AS n FROM portal_accounts WHERE owner_id=?').bind(ownerId).first<{n:number}>(),
  db.prepare('SELECT owner_id FROM credentials WHERE owner_id=?').bind(ownerId).first(),
  db.prepare('SELECT plan,status FROM billing_accounts WHERE owner_id=?').bind(ownerId).first<{plan:string|null;status:string}>(),
  db.prepare(`SELECT a.id,COALESCE(json_extract(CASE WHEN json_valid(j.data) THEN j.data ELSE '{}' END,'$.title'),'Ukjent stilling') AS title,COALESCE(json_extract(CASE WHEN json_valid(j.data) THEN j.data ELSE '{}' END,'$.company'),'') AS company,COALESCE(json_extract(CASE WHEN json_valid(a.data) THEN a.data ELSE '{}' END,'$.status'),'draft') AS status,a.updated_at AS updatedAt FROM applications a LEFT JOIN jobs j ON j.id=a.job_id AND j.owner_id=a.owner_id WHERE a.owner_id=? ORDER BY a.updated_at DESC,a.id LIMIT 20`).bind(ownerId).all<SupportView['applications'][number]>(),
 ]);
 let profile:SupportView['profile']=null,profileIssue=false;if(saved)try{const parsed=profileSchema.safeParse(JSON.parse(saved.data));if(parsed.success)profile=parsed.data;else profileIssue=true;}catch{profileIssue=true;}
 const auditId=crypto.randomUUID(),openedAt=new Date().toISOString();
 // Fail closed if the audit cannot be saved; never return the profile without a durable record.
 const audit=await db.prepare('INSERT INTO admin_audit (id,actor_owner_id,actor_email,target_owner_id,reason,created_at) VALUES (?,?,?,?,?,?)').bind(auditId,actor.userId,actor.email,ownerId,reason,openedAt).run();
 if(!audit.success)throw new HttpError(503,'Tilgangsloggen kunne ikke lagres. Profilen er ikke åpnet.');
 return {member:safeSummary(member),profile,profileIssue,documents:documentCount?.n||0,portalAccounts:portalCount?.n||0,aiConnected:!!credential,billing,applications:applications.results,auditId,openedAt};
}
export async function supportAudit():Promise<SupportAudit[]>{await requireAdmin();const rows=await database().prepare('SELECT id,actor_email AS actorEmail,target_owner_id AS targetOwnerId,reason,created_at AS createdAt FROM admin_audit ORDER BY created_at DESC,id DESC LIMIT 100').all<SupportAudit>();return rows.results;}
