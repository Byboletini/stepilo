import {env} from 'cloudflare:workers';
import {accountDeletionPending} from './account-deletion-state';
import {currentAppleAccess} from './apple-billing';
import {database,HttpError} from './server';
import {plans,isPlan,trialDays,monthlyUsagePeriod,type BillingInterval,type PlanId,type BillingSummary} from './plans';
import {selectedRoles} from './roles';
import {selectedCountryCodes} from './europe';
import type {Profile} from './model';

export type BillingAccount={complimentary?:number;owner_id:string;customer_id:string|null;subscription_id:string|null;plan:string|null;status:string;trial_started_at:string|null;trial_ends_at:string|null;period_start:string|null;period_end:string|null;billing_interval?:string;cancel_at_period_end:number;updated_at:string};
export const billingEnabled=()=>env.BILLING_ENABLED==='true';
export const billingAdmin=(id:string)=>!!env.APP_OPERATOR_USER_ID&&id===env.APP_OPERATOR_USER_ID;
export const checkoutReady=(interval:BillingInterval='month')=>billingEnabled()&&env.BILLING_PUBLIC_WEBHOOK==='true'&&env.STRIPE_TAX_READY==='true'&&!!(env.STRIPE_SECRET_KEY&&env.STRIPE_WEBHOOK_SECRET&&(interval==='year'?env.STRIPE_PRICE_BASIC_YEAR&&env.STRIPE_PRICE_PLUS_YEAR:env.STRIPE_PRICE_BASIC&&env.STRIPE_PRICE_PLUS)&&env.STRIPE_PORTAL_CONFIGURATION);
export async function billingAccount(ownerId:string){return database().prepare("SELECT b.*, EXISTS(SELECT 1 FROM sync_state WHERE id='billing:complimentary:' || b.owner_id) AS complimentary FROM billing_accounts b WHERE b.owner_id=?").bind(ownerId).first<BillingAccount>();}
export async function ensureBillingAccount(ownerId:string){
 const now=new Date().toISOString();await database().prepare("INSERT OR IGNORE INTO billing_accounts (owner_id,status,updated_at) VALUES (?,'inactive',?)").bind(ownerId,now).run();
 if(billingEnabled()&&!billingAdmin(ownerId)){const end=new Date(Date.now()+trialDays*86400000).toISOString();await database().prepare("UPDATE billing_accounts SET trial_started_at=?,trial_ends_at=?,updated_at=? WHERE owner_id=? AND trial_started_at IS NULL AND NOT EXISTS (SELECT 1 FROM sync_state WHERE id='billing:complimentary:' || billing_accounts.owner_id)").bind(now,end,now,ownerId).run();}
 return (await billingAccount(ownerId))!;
}
export function accountAccess(account:BillingAccount|null,operator=false,enabled=billingEnabled(),now=Date.now()):{plan:PlanId|null;status:BillingSummary['status'];period:string}{
 if(operator)return {plan:'plus',status:'admin',period:'admin'};
 if(!enabled || account?.complimentary)return {plan:'plus',status:'pilot',period:'pilot'};
 if(account&&isPlan(account.plan)&&account.period_end&&Date.parse(account.period_end)>now&&['active','trialing'].includes(account.status))return {plan:account.plan,status:'active',period:account.period_start?(account.billing_interval==='year'?monthlyUsagePeriod(account.period_start,now):account.period_start):new Date(now).toISOString().slice(0,7)};
 if(account?.trial_ends_at&&Date.parse(account.trial_ends_at)>now)return {plan:'basic',status:'trialing',period:'trial:'+account.trial_started_at};
 return {plan:null,status:account?.status==='past_due'?'past_due':account?.trial_ends_at?'expired':'inactive',period:new Date(now).toISOString().slice(0,7)};
}
export async function effectiveBillingAccount(ownerId:string, account:BillingAccount|null) {
 if (!account || billingAdmin(ownerId) || account.complimentary || accountAccess(account,false,true).status==='active') return account;
 const apple=await currentAppleAccess(ownerId);
 return apple ? {...account,...apple,provider:'apple' as const} : account;
}
export async function billingSummary(ownerId:string):Promise<BillingSummary>{const account=(await effectiveBillingAccount(ownerId,await ensureBillingAccount(ownerId)))!;const apple='provider' in account;const access=accountAccess(account,billingAdmin(ownerId));const plan=access.plan?plans[access.plan]:null;await reconcileDeliveryAllowance(ownerId);const period=['pilot','admin'].includes(access.period)?new Date().toISOString().slice(0,7):access.period;const usage=await database().prepare("SELECT SUM(CASE WHEN state='confirmed' THEN 1 ELSE 0 END) AS used,SUM(CASE WHEN state IN ('pending','unknown') THEN 1 ELSE 0 END) AS pending FROM delivery_usage WHERE owner_id=? AND period=?").bind(ownerId,period).first<{used:number;pending:number}>();return {plan:access.plan,status:access.status,trialEndsAt:account.trial_ends_at,periodEnd:account.period_end,cancelAtPeriodEnd:!!account.cancel_at_period_end,used:usage?.used||0,pending:usage?.pending||0,limit:plan?.applications??null,roles:plan?.roles||0,countries:plan?.countries||0,checkoutReady:!apple && !account.complimentary && checkoutReady(),annualCheckoutReady:!apple && !account.complimentary && checkoutReady('year'),billingInterval:account.billing_interval==='year'?'year':'month',canManage:!apple && !account.complimentary && !!account.customer_id&&checkoutReady(),enabled:!account.complimentary && billingEnabled()};}
export async function requireFeatureAccess(ownerId:string){if(await accountDeletionPending(ownerId))throw new HttpError(409,'Kontoen er under sletting.');if(!billingEnabled()||billingAdmin(ownerId))return;const access=accountAccess(await effectiveBillingAccount(ownerId,await ensureBillingAccount(ownerId)));if(!access.plan)throw new HttpError(402,'Prøveperioden eller abonnementet er utløpt. Velg en plan for å fortsette.');}
export async function canAutoSearch(ownerId:string){if(!billingEnabled()||billingAdmin(ownerId))return true;return !!accountAccess(await effectiveBillingAccount(ownerId,await billingAccount(ownerId))).plan;}
export async function assertPlanPreferences(ownerId:string,p:Profile){if(!billingEnabled()||billingAdmin(ownerId))return;const access=accountAccess(await effectiveBillingAccount(ownerId,await ensureBillingAccount(ownerId)));if(!access.plan){if(p.preferences.monitoring)throw new HttpError(402,'Velg en plan for å aktivere automatisk stillingssøk.');return;}const limits=plans[access.plan];if(selectedRoles(p.preferences.roles).length>limits.roles)throw new HttpError(402,'Den valgte planen har plass til {0} roller. Fjern noen roller eller oppgrader.'.replace('{0}',String(limits.roles)));if(selectedCountryCodes(p).length>limits.countries)throw new HttpError(402,'Den valgte planen har plass til {0} land. Velg færre land eller oppgrader.'.replace('{0}',String(limits.countries)));}
// Preparing and editing drafts never consumes a delivery allowance.
export async function withApplicationAllowance<T>(ownerId:string,jobId:string|undefined,work:()=>Promise<T>):Promise<T>{
 await requireFeatureAccess(ownerId);if(!jobId)throw new HttpError(400,'Velg en lagret stilling før du lager søknaden.');
 const job=await database().prepare('SELECT id FROM jobs WHERE id=? AND owner_id=?').bind(jobId,ownerId).first();if(!job)throw new HttpError(404,'Stillingen finnes ikke i ditt arbeidsområde.');return work();
}
export async function reconcileDeliveryAllowance(ownerId:string){
 // Recover a crash between persisting an authenticated receipt and updating the allowance.
 // Manual reports, legacy draft usage and HTTP attempts are not receipts.
 await database().prepare("UPDATE delivery_usage SET state='confirmed',updated_at=? WHERE owner_id=? AND state IN ('pending','unknown') AND (EXISTS (SELECT 1 FROM submissions s WHERE s.owner_id=delivery_usage.owner_id AND s.job_id=delivery_usage.job_id AND s.status='submitted' AND json_extract(s.data,'$.receipt.reference') IS NOT NULL) OR EXISTS (SELECT 1 FROM portal_sessions p WHERE p.owner_id=delivery_usage.owner_id AND p.job_id=delivery_usage.job_id AND json_extract(p.data,'$.delivery.status')='submitted' AND length(json_extract(p.data,'$.delivery.evidence'))>0))").bind(new Date().toISOString(),ownerId).run();
}
export async function reserveDeliveryAllowance(ownerId:string,jobId:string){
 await requireFeatureAccess(ownerId);const db=database();if(!await db.prepare('SELECT id FROM jobs WHERE id=? AND owner_id=?').bind(jobId,ownerId).first())throw new HttpError(404,'Stillingen finnes ikke i ditt arbeidsområde.');
 await reconcileDeliveryAllowance(ownerId);const access=accountAccess(await effectiveBillingAccount(ownerId,await ensureBillingAccount(ownerId)),billingAdmin(ownerId));const maximum=access.plan?plans[access.plan].applications:0,period=['pilot','admin'].includes(access.period)?new Date().toISOString().slice(0,7):access.period;
 const id=crypto.randomUUID(),at=new Date().toISOString();const held=await db.prepare("INSERT OR IGNORE INTO delivery_usage (id,owner_id,job_id,period,state,created_at,updated_at) SELECT ?,?,?,?,'pending',?,? WHERE ?=1 OR (SELECT COUNT(*) FROM delivery_usage WHERE owner_id=? AND period=? AND state IN ('pending','unknown','confirmed'))<? RETURNING id").bind(id,ownerId,jobId,period,at,at,billingAdmin(ownerId)?1:0,ownerId,period,maximum).first();
 if(!held){const existing=await db.prepare('SELECT state FROM delivery_usage WHERE owner_id=? AND job_id=?').bind(ownerId,jobId).first();throw new HttpError(existing?409:402,existing?'Denne innsendingen er allerede sendt eller venter på avklaring.':'Søknadskvoten er brukt eller reservert av pågående innsendinger. Utkastene dine er beholdt.');}return id;
}
export async function settleDeliveryAllowance(ownerId:string,id:string,outcome:'confirmed'|'unknown'|'rejected'){
 const db=database();if(outcome==='rejected'){await db.prepare("DELETE FROM delivery_usage WHERE owner_id=? AND id=? AND state='pending'").bind(ownerId,id).run();return;}
 await db.prepare("UPDATE delivery_usage SET state=?,updated_at=? WHERE owner_id=? AND id=? AND state IN ('pending','unknown')").bind(outcome,new Date().toISOString(),ownerId,id).run();
}
