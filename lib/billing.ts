import {env} from 'cloudflare:workers';
import {database,HttpError} from './server';
import {plans,isPlan,trialDays,monthlyUsagePeriod,type BillingInterval,type PlanId,type BillingSummary} from './plans';
import {selectedRoles} from './roles';
import {selectedCountryCodes} from './europe';
import type {Profile} from './model';

export type BillingAccount={owner_id:string;customer_id:string|null;subscription_id:string|null;plan:string|null;status:string;trial_started_at:string|null;trial_ends_at:string|null;period_start:string|null;period_end:string|null;billing_interval?:string;cancel_at_period_end:number;updated_at:string};
export const billingEnabled=()=>env.BILLING_ENABLED==='true';
export const billingAdmin=(id:string)=>!!env.APP_OPERATOR_USER_ID&&id===env.APP_OPERATOR_USER_ID;
export const checkoutReady=(interval:BillingInterval='month')=>billingEnabled()&&env.BILLING_PUBLIC_WEBHOOK==='true'&&env.STRIPE_TAX_READY==='true'&&!!(env.STRIPE_SECRET_KEY&&env.STRIPE_WEBHOOK_SECRET&&(interval==='year'?env.STRIPE_PRICE_BASIC_YEAR&&env.STRIPE_PRICE_PLUS_YEAR:env.STRIPE_PRICE_BASIC&&env.STRIPE_PRICE_PLUS)&&env.STRIPE_PORTAL_CONFIGURATION);
export async function billingAccount(ownerId:string){return database().prepare('SELECT * FROM billing_accounts WHERE owner_id=?').bind(ownerId).first<BillingAccount>();}
export async function ensureBillingAccount(ownerId:string){
 const now=new Date().toISOString();await database().prepare("INSERT OR IGNORE INTO billing_accounts (owner_id,status,updated_at) VALUES (?,'inactive',?)").bind(ownerId,now).run();
 if(billingEnabled()&&!billingAdmin(ownerId)){const end=new Date(Date.now()+trialDays*86400000).toISOString();await database().prepare("UPDATE billing_accounts SET trial_started_at=?,trial_ends_at=?,updated_at=? WHERE owner_id=? AND trial_started_at IS NULL").bind(now,end,now,ownerId).run();}
 return (await billingAccount(ownerId))!;
}
export function accountAccess(account:BillingAccount|null,operator=false,enabled=billingEnabled(),now=Date.now()):{plan:PlanId|null;status:BillingSummary['status'];period:string}{
 if(operator)return {plan:'plus',status:'admin',period:'admin'};
 if(!enabled)return {plan:'plus',status:'pilot',period:'pilot'};
 if(account&&isPlan(account.plan)&&account.period_end&&Date.parse(account.period_end)>now&&['active','trialing'].includes(account.status))return {plan:account.plan,status:'active',period:account.period_start?(account.billing_interval==='year'?monthlyUsagePeriod(account.period_start,now):account.period_start):new Date(now).toISOString().slice(0,7)};
 if(account?.trial_ends_at&&Date.parse(account.trial_ends_at)>now)return {plan:'basic',status:'trialing',period:'trial:'+account.trial_started_at};
 return {plan:null,status:account?.status==='past_due'?'past_due':account?.trial_ends_at?'expired':'inactive',period:new Date(now).toISOString().slice(0,7)};
}
export async function billingSummary(ownerId:string):Promise<BillingSummary>{const account=await ensureBillingAccount(ownerId);const access=accountAccess(account,billingAdmin(ownerId));const plan=access.plan?plans[access.plan]:null;const usage=await database().prepare("SELECT COUNT(*) AS count FROM application_usage WHERE owner_id=? AND period=? AND (state='committed' OR reserved_at>?)").bind(ownerId,access.period,new Date(Date.now()-900000).toISOString()).first<{count:number}>();return {plan:access.plan,status:access.status,trialEndsAt:account.trial_ends_at,periodEnd:account.period_end,cancelAtPeriodEnd:!!account.cancel_at_period_end,used:usage?.count||0,limit:plan?.applications??null,roles:plan?.roles||0,countries:plan?.countries||0,checkoutReady:checkoutReady(),annualCheckoutReady:checkoutReady('year'),billingInterval:account.billing_interval==='year'?'year':'month',canManage:!!account.customer_id&&checkoutReady(),enabled:billingEnabled()};}
export async function requireFeatureAccess(ownerId:string){if(!billingEnabled()||billingAdmin(ownerId))return;const access=accountAccess(await ensureBillingAccount(ownerId));if(!access.plan)throw new HttpError(402,'Prøveperioden eller abonnementet er utløpt. Velg en plan for å fortsette.');}
export async function canAutoSearch(ownerId:string){if(!billingEnabled()||billingAdmin(ownerId))return true;return !!accountAccess(await billingAccount(ownerId)).plan;}
export async function assertPlanPreferences(ownerId:string,p:Profile){if(!billingEnabled()||billingAdmin(ownerId))return;const access=accountAccess(await ensureBillingAccount(ownerId));if(!access.plan){if(p.preferences.monitoring)throw new HttpError(402,'Velg en plan for å aktivere automatisk stillingssøk.');return;}const limits=plans[access.plan];if(selectedRoles(p.preferences.roles).length>limits.roles)throw new HttpError(402,'Den valgte planen har plass til {0} roller. Fjern noen roller eller oppgrader.'.replace('{0}',String(limits.roles)));if(selectedCountryCodes(p).length>limits.countries)throw new HttpError(402,'Den valgte planen har plass til {0} land. Velg færre land eller oppgrader.'.replace('{0}',String(limits.countries)));}
export async function withApplicationAllowance<T>(ownerId:string,jobId:string|undefined,work:()=>Promise<T>):Promise<T>{
 if(!billingEnabled()||billingAdmin(ownerId))return work();await requireFeatureAccess(ownerId);
 if(!jobId)throw new HttpError(400,'Velg en lagret stilling før du lager søknaden.');
 const db=database();const job=await db.prepare('SELECT id FROM jobs WHERE id=? AND owner_id=?').bind(jobId,ownerId).first();if(!job)throw new HttpError(404,'Stillingen finnes ikke i ditt arbeidsområde.');
 const existing=await db.prepare('SELECT id FROM applications WHERE owner_id=? AND job_id=?').bind(ownerId,jobId).first();if(existing)return work();
 const access=accountAccess(await billingAccount(ownerId));const maximum=access.plan?plans[access.plan].applications:0;const id=ownerId+':'+jobId+':'+access.period;
 const old=await db.prepare('SELECT state,reserved_at FROM application_usage WHERE id=?').bind(id).first<{state:string;reserved_at:string}>();if(old?.state==='committed')return work();
 await db.prepare("DELETE FROM application_usage WHERE owner_id=? AND state='reserved' AND reserved_at<?").bind(ownerId,new Date(Date.now()-900000).toISOString()).run();
 const reserved=await db.prepare("INSERT OR IGNORE INTO application_usage (id,owner_id,job_id,period,state,reserved_at) SELECT ?,?,?,?,'reserved',? WHERE (SELECT COUNT(*) FROM application_usage WHERE owner_id=? AND period=?)<? RETURNING id").bind(id,ownerId,jobId,access.period,new Date().toISOString(),ownerId,access.period,maximum).first();
 if(!reserved)throw new HttpError(old?.state==='reserved'?409:402,old?.state==='reserved'?'Denne søknaden behandles allerede. Vent på status.':'Du har brukt søknadskvoten for perioden. Du kan redigere eksisterende utkast eller oppgradere.');
 try{const result=await work();await db.prepare("UPDATE application_usage SET state='committed' WHERE id=?").bind(id).run();return result;}catch(error){await db.prepare("DELETE FROM application_usage WHERE id=? AND state='reserved'").bind(id).run();throw error;}
}
