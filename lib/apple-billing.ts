import {env} from 'cloudflare:workers';
import {Buffer} from 'node:buffer';
import {createPrivateKey, sign} from 'node:crypto';
import {z} from 'zod';
import {accountDeletionPending} from './account-deletion-state';
import type {BillingInterval, PlanId} from './plans';
import {database, HttpError} from './server';

const bundleId = 'work.hirlo.ios';
const subscriptionGroupId = '22693776';
const products = {
 'work.hirlo.basic.monthly': {plan:'basic', interval:'month'},
 'work.hirlo.basic.yearly': {plan:'basic', interval:'year'},
 'work.hirlo.pro.monthly': {plan:'plus', interval:'month'},
 'work.hirlo.pro.yearly': {plan:'plus', interval:'year'},
} satisfies Record<string, {plan:PlanId; interval:BillingInterval}>;
type ProductId = keyof typeof products;
type Environment = 'Sandbox' | 'Production';
const transactionId = z.string().regex(/^\d{1,30}$/);
export const applePurchaseInput = z.object({originalTransactionId:transactionId}).strict();
type Subscription = {
 original_transaction_id:string; product_id:ProductId; status:string; period_start:number;
 period_end:number; cancel_at_period_end:number; checked_at:number;
};
const millis = z.number().int().nonnegative().max(8640000000000000);
const transactionInfo = z.object({
 originalTransactionId:transactionId, bundleId:z.literal(bundleId), environment:z.enum(['Sandbox','Production']),
 productId:z.string(), purchaseDate:millis, expiresDate:millis, appAccountToken:z.string().uuid(),
 inAppOwnershipType:z.literal('PURCHASED'), isUpgraded:z.boolean().optional(), revocationDate:millis.optional(),
});
const renewalInfo = z.object({
 originalTransactionId:transactionId, environment:z.enum(['Sandbox','Production']),
 autoRenewStatus:z.union([z.literal(0),z.literal(1)]), gracePeriodExpiresDate:millis.optional(),
});
const subscriptionResponse = z.object({
 bundleId:z.literal(bundleId), environment:z.enum(['Sandbox','Production']),
 data:z.array(z.object({subscriptionGroupIdentifier:z.string(),lastTransactions:z.array(z.object({
  originalTransactionId:transactionId, status:z.number().int().min(1).max(5),
  signedTransactionInfo:z.string(), signedRenewalInfo:z.string(),
 }))})),
});

function appleEnvironment():Environment|null {
 if (!env.APPLE_BILLING_KEY_ID || !env.APPLE_BILLING_ISSUER_ID || !env.APPLE_BILLING_PRIVATE_KEY) return null;
 if (env.APPLE_BILLING_MODE==='sandbox') return 'Sandbox';
 return env.APPLE_BILLING_MODE==='production' && env.BILLING_ENABLED==='true' ? 'Production' : null;
}

export function appleNativeRequest(request:Request) {
 return /(?:^|\s)HirloNativeApp(?:\s|$)/.test(request.headers.get('user-agent') || '');
}

function apiToken() {
 const now = Math.floor(Date.now()/1000);
 const header = Buffer.from(JSON.stringify({alg:'ES256',kid:env.APPLE_BILLING_KEY_ID,typ:'JWT'})).toString('base64url');
 const payload = Buffer.from(JSON.stringify({iss:env.APPLE_BILLING_ISSUER_ID,iat:now,exp:now+300,aud:'appstoreconnect-v1',bid:bundleId})).toString('base64url');
 const input = `${header}.${payload}`;
 const key = createPrivateKey(env.APPLE_BILLING_PRIVATE_KEY!);
 const signature = sign('sha256',Buffer.from(input),{key,dsaEncoding:'ieee-p1363'}).toString('base64url');
 return `${input}.${signature}`;
}

// Only decode data fetched by this server over HTTPS from Apple's authenticated API.
// The client supplies a transaction identifier, never a payload that can grant access.
function applePayload(value:string):unknown {
 const parts = value.split('.');
 if (parts.length!==3 || !parts.every(part=>/^[\w-]+$/.test(part))) throw new HttpError(502,'Apple returnerte ukjente kjøpsdata.');
 return JSON.parse(Buffer.from(parts[1],'base64url').toString('utf8'));
}

async function verifySubscription(id:string, accountToken:string, environment:Environment) {
 const parsedId = transactionId.parse(id);
 const start = Date.now();
 const base = environment==='Sandbox' ? 'https://api.storekit-sandbox.apple.com' : 'https://api.storekit.apple.com';
 const response = await fetch(`${base}/inApps/v1/subscriptions/${parsedId}`,{
  headers:{Authorization:`Bearer ${apiToken()}`,Accept:'application/json'},
  redirect:'error',signal:AbortSignal.timeout(8000),
 });
 if (response.status===404) throw new HttpError(404,'Apple fant ikke abonnementet i dette miljøet.');
 if (!response.ok) throw new HttpError(502,'Apple kunne ikke bekrefte abonnementet. Prøv igjen.');
 const data = subscriptionResponse.safeParse(await response.json());
 if (!data.success || data.data.environment!==environment) throw new HttpError(502,'Apple returnerte ukjente kjøpsdata.');
 const item = data.data.data.find(group=>group.subscriptionGroupIdentifier===subscriptionGroupId)?.lastTransactions
  .find(entry=>entry.originalTransactionId===parsedId);
 if (!item) throw new HttpError(404,'Apple fant ikke abonnementet i dette miljøet.');
 const tx = transactionInfo.safeParse(applePayload(item.signedTransactionInfo));
 const renewal = renewalInfo.safeParse(applePayload(item.signedRenewalInfo));
 if (!tx.success || !renewal.success || tx.data.environment!==environment || renewal.data.environment!==environment ||
     tx.data.originalTransactionId!==parsedId || renewal.data.originalTransactionId!==parsedId ||
     !Object.hasOwn(products,tx.data.productId) || tx.data.expiresDate<=tx.data.purchaseDate || tx.data.purchaseDate>start+60000) {
  throw new HttpError(502,'Apple returnerte ukjente kjøpsdata.');
 }
 if (tx.data.appAccountToken.toLowerCase()!==accountToken) throw new HttpError(403,'Abonnementet tilhører en annen Hirlo-konto.');
 const end = item.status===4 ? Math.max(tx.data.expiresDate,renewal.data.gracePeriodExpiresDate ?? 0) : tx.data.expiresDate;
 const paid = (item.status===1 || item.status===4) && end>start && !tx.data.isUpgraded && tx.data.revocationDate===undefined;
 return {
  original_transaction_id:parsedId,product_id:tx.data.productId as ProductId,status:paid?'active':item.status===3?'past_due':'expired',
  period_start:tx.data.purchaseDate,period_end:end,cancel_at_period_end:Number(renewal.data.autoRenewStatus===0),checked_at:start,
 } satisfies Subscription;
}

async function storefrontOwner(ownerId:string, environment:Environment) {
 if (await accountDeletionPending(ownerId)) throw new HttpError(409,'Kontoen er under sletting.');
 if (environment==='Sandbox' && ownerId!==env.APP_OPERATOR_USER_ID) throw new HttpError(403,'Apple-testkjøp er kun tilgjengelig for testkontoen.');
}

async function readAppleToken(ownerId:string) {
 return (await database().prepare('SELECT account_token FROM apple_billing_accounts WHERE owner_id=?').bind(ownerId).first<{account_token:string}>())?.account_token;
}

async function persistSubscription(ownerId:string, environment:Environment, accountToken:string, item:Subscription) {
 const id = `${environment}:${item.original_transaction_id}`;
 const result = await database().prepare(`INSERT INTO apple_subscriptions
  (id,owner_id,environment,original_transaction_id,product_id,status,period_start,period_end,cancel_at_period_end,checked_at)
  SELECT ?,?,?,?,?,?,?,?,?,? WHERE EXISTS (
   SELECT 1 FROM apple_billing_accounts WHERE owner_id=? AND account_token=?
  ) ON CONFLICT(id) DO UPDATE SET product_id=excluded.product_id,status=excluded.status,
   period_start=excluded.period_start,period_end=excluded.period_end,cancel_at_period_end=excluded.cancel_at_period_end,checked_at=excluded.checked_at
  WHERE apple_subscriptions.owner_id=excluded.owner_id AND apple_subscriptions.checked_at<=excluded.checked_at
  RETURNING id`).bind(id,ownerId,environment,item.original_transaction_id,item.product_id,item.status,item.period_start,item.period_end,
   item.cancel_at_period_end,item.checked_at,ownerId,accountToken).first();
 if (!result && !await database().prepare('SELECT id FROM apple_subscriptions WHERE id=? AND owner_id=?').bind(id,ownerId).first()) {
  throw new HttpError(409,'Apple-abonnementet kunne ikke knyttes til denne kontoen.');
 }
}

export async function applePurchaseOptions(ownerId:string) {
 const environment = appleEnvironment();
 if (!environment || environment==='Sandbox' && ownerId!==env.APP_OPERATOR_USER_ID) {
  return {accountToken:null,productIds:[],canPurchase:false,manage:false};
 }
 await storefrontOwner(ownerId,environment);
 const db = database();
 await db.prepare('INSERT OR IGNORE INTO apple_billing_accounts (owner_id, account_token) VALUES (?,?)').bind(ownerId,crypto.randomUUID()).run();
 const accountToken = await readAppleToken(ownerId);
 const stripe = await db.prepare('SELECT subscription_id, status, period_end FROM billing_accounts WHERE owner_id=?').bind(ownerId)
  .first<{subscription_id:string|null;status:string;period_end:string|null}>();
 const existing = await db.prepare('SELECT id FROM apple_subscriptions WHERE owner_id=? AND environment=? LIMIT 1').bind(ownerId,environment).first();
 const stripeActive = !!stripe?.subscription_id && ['active','trialing','past_due'].includes(stripe.status);
 return {accountToken,productIds:Object.keys(products),canPurchase:!!accountToken && !stripeActive,manage:!!existing};
}

export async function syncApplePurchase(ownerId:string, id:string) {
 const environment = appleEnvironment();
 if (!environment) throw new HttpError(503,'Apple-kjøp er ikke tilgjengelig akkurat nå.');
 await storefrontOwner(ownerId,environment);
 const accountToken = await readAppleToken(ownerId);
 if (!accountToken) throw new HttpError(409,'Åpne abonnementssiden før du gjenoppretter kjøpet.');
 const now = Date.now();
 const minute = Math.floor(now/60000);
 const request = await database().prepare(`INSERT INTO sync_state (id,data) VALUES (?,json_object('minute',?,'count',1))
  ON CONFLICT(id) DO UPDATE SET data=json_object('minute',?,'count',
   CASE WHEN json_extract(sync_state.data,'$.minute')=? THEN json_extract(sync_state.data,'$.count')+1 ELSE 1 END)
  WHERE json_extract(sync_state.data,'$.minute')<>? OR json_extract(sync_state.data,'$.count')<8 RETURNING id`)
  .bind('apple-billing-submit:'+ownerId,minute,minute,minute,minute).first();
 if (!request) throw new HttpError(429,'Vent litt før du prøver å bekrefte kjøpet igjen.');
 const item = await verifySubscription(id,accountToken,environment);
 await persistSubscription(ownerId,environment,accountToken,item);
 return {status:item.status,environment};
}

export async function currentAppleAccess(ownerId:string) {
 if (appleEnvironment()!=='Production') return null;
 const db = database();
 const now = Date.now();
 const minimumEnd = now-31*86400000;
 const query = `SELECT original_transaction_id,product_id,status,period_start,period_end,cancel_at_period_end,checked_at
  FROM apple_subscriptions WHERE owner_id=? AND environment='Production'
  AND period_end>? ORDER BY status='active' AND period_end>? DESC,period_end DESC LIMIT 1`;
 let item = await db.prepare(query).bind(ownerId,minimumEnd,now).first<Subscription>();
 if (!item || !Object.hasOwn(products,item.product_id)) return null;
 if (item.checked_at<now-15*60000 || item.checked_at<item.period_end && item.period_end<=now) {
  const until = now+60000;
  const lease = await db.prepare(`INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data
   WHERE CAST(sync_state.data AS INTEGER)<=? RETURNING id`).bind('apple-billing-check:'+ownerId,String(until),now).first();
  if (lease) {
   const token = await readAppleToken(ownerId);
   if (!token) return null;
   try {
    const verified = await verifySubscription(item.original_transaction_id,token,'Production');
    await persistSubscription(ownerId,'Production',token,verified);
    item = await db.prepare(query).bind(ownerId,minimumEnd,now).first<Subscription>();
   } catch {
    // During an outage, only the previously confirmed paid period can continue.
    if (!item || item.period_end<=now) return null;
   }
  }
 }
 if (!item || item.status!=='active' || item.period_end<=Date.now()) return null;
 const product = products[item.product_id];
 return {plan:product.plan,billing_interval:product.interval,period_start:new Date(item.period_start).toISOString(),
  period_end:new Date(item.period_end).toISOString(),cancel_at_period_end:item.cancel_at_period_end,status:'active' as const};
}
