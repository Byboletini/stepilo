import {database} from './server';
import {env} from 'cloudflare:workers';
import {deleteEmailIdentity} from './email-auth';
import {finishPortal, portalSessionsFor} from './portal-browser';
import {stripeClient} from './stripe-billing';
import {deletionPrefix, receiptPrefix, revokedPrefix, type DeletionRequest} from './account-deletion-state';

const byOwner = [
  'profiles', 'jobs', 'applications', 'documents', 'submissions', 'credentials',
  'notifications', 'push_subscriptions', 'employer_sources', 'portal_sessions',
  'portal_accounts', 'portal_preferences', 'agent_queue', 'application_usage',
  'delivery_usage', 'apple_subscriptions', 'apple_billing_accounts', 'billing_accounts', 'auth_sessions', 'auth_identities',
];
const stateKeys = [
  'agent:mandate:', 'agent:last:', 'agent:lock:', 'search:', 'seen:', 'eu-progress:',
  'search-lock:', 'search-timing:', 'employer-discovery:', 'employer-discovery-lock:',
  'employer-check:', 'agent:approved-active:', 'billing:complimentary:',
  'billing-session:', 'billing-checkout:', 'apple-billing-check:', 'apple-billing-submit:',
];
const statePrefixes = [
  'agent:job:', 'agent:run:', 'agent-letter:tried:', 'career-progress:', 'submit:',
  'portal-start:', 'portal-action:', 'portal-continue:', 'account-register:',
];
const missing = (error: unknown) => (error as {statusCode?:number})?.statusCode === 404;

async function removeDocuments(ownerId: string) {
  const storage = env.BUCKET;
  if (!storage) throw new Error('Missing document storage');
  const objects = await storage.list({prefix:'private/' + encodeURIComponent(ownerId) + '/', limit:200});
  if (objects.objects.length) await storage.delete(objects.objects.map(object => object.key));
  return !objects.truncated;
}

async function removeStripeCustomer(customerId: string) {
  const stripe = stripeClient();
  const customer = await stripe.customers.retrieve(customerId).catch(error => {
    if (!missing(error)) throw error;
    return null;
  });
  if (!customer || customer.deleted) return;
  if (customer.livemode !== (env.STRIPE_EXPECT_LIVE === 'true') ||
      customer.metadata.application !== 'jobelai') throw new Error('Unexpected billing customer');
  for await (const session of stripe.checkout.sessions.list({customer:customerId,status:'open'})) {
    await stripe.checkout.sessions.expire(session.id);
  }
  await stripe.customers.del(customerId).catch(error => {
    if (!missing(error)) throw error;
  });
}

async function deleteAccount(request: DeletionRequest, key: string, leaseUntil: number) {
  const {ownerId, providerUserId, receiptKey, revokedKey} = request;
  const db = database();
  for (const session of await portalSessionsFor(ownerId)) {
    if (session.status === 'active' && Date.parse(session.expiresAt) > Date.now()) {
      await finishPortal(ownerId, session.id, false);
    }
  }
  if (!await removeDocuments(ownerId)) return false;
  const billing = await db.prepare('SELECT customer_id,subscription_id FROM billing_accounts WHERE owner_id=?')
    .bind(ownerId).first<{customer_id:string|null;subscription_id:string|null}>();
  if (billing?.customer_id) await removeStripeCustomer(billing.customer_id);
  await deleteEmailIdentity(providerUserId);

  const conditions = stateKeys.map(() => '?').join(',');
  const prefixes = JSON.stringify(statePrefixes.map(prefix => prefix + ownerId + ':'));
  const aiPrefixes = JSON.stringify([ownerId + ':', 'agent-letter:' + ownerId + ':', 'ai-cv:' + ownerId + ':']);
  const now = Date.now();
  await db.batch([
    db.prepare(`DELETE FROM sync_state
      WHERE id IN (${conditions}) OR EXISTS (SELECT 1 FROM json_each(?) WHERE substr(sync_state.id,1,length(value))=value)
      OR (id LIKE 'agent:approved-run:%' AND json_valid(data)
          AND json_extract(data,'$.ownerId')=?)`)
      .bind(...stateKeys.map(prefix => prefix + ownerId), prefixes, ownerId),
    db.prepare('DELETE FROM ai_usage WHERE EXISTS (SELECT 1 FROM json_each(?) WHERE substr(ai_usage.id,1,length(value))=value)').bind(aiPrefixes),
    db.prepare('DELETE FROM admin_audit WHERE actor_owner_id=? OR target_owner_id=?').bind(ownerId, ownerId),
    db.prepare('UPDATE billing_events SET customer_id=NULL,subscription_id=NULL,requires_review=0 WHERE customer_id=? OR subscription_id=?')
      .bind(billing?.customer_id ?? null, billing?.subscription_id ?? null),
    ...byOwner.map(table => db.prepare(`DELETE FROM ${table} WHERE owner_id=?`).bind(ownerId)),
    db.prepare('INSERT OR REPLACE INTO sync_state (id,data) VALUES (?,?)')
      .bind(revokedKey, JSON.stringify({expiresAt:now + 7200000})),
    db.prepare('UPDATE sync_state SET data=? WHERE id=?')
      .bind(JSON.stringify({status:'complete', expiresAt:now + 2592000000}), receiptKey),
    db.prepare("DELETE FROM sync_state WHERE id=? AND json_extract(data,'$.leaseUntil')=?").bind(key, leaseUntil),
  ]);
  return true;
}

export async function runAccountDeletions(now = Date.now()) {
  const db = database();
  await db.prepare(`DELETE FROM sync_state WHERE (id LIKE ? OR id LIKE ?)
    AND json_extract(data,'$.expiresAt')<=?`).bind(receiptPrefix + '%', revokedPrefix + '%', now).run();
  const row = await db.prepare(`SELECT id FROM sync_state
    WHERE id LIKE ? AND json_extract(data,'$.readyAt')<=? AND json_extract(data,'$.leaseUntil')<=?
    ORDER BY json_extract(data,'$.readyAt') LIMIT 1`)
    .bind(deletionPrefix + '%', now, now).first<{id:string}>();
  if (!row) return;
  const leaseUntil = now + 600000;
  const claimed = await db.prepare(`UPDATE sync_state SET data=json_set(data,'$.leaseUntil',?)
    WHERE id=? AND json_extract(data,'$.leaseUntil')<=? RETURNING data`)
    .bind(leaseUntil, row.id, now).first<{data:string}>();
  if (!claimed) return;
  try {
    if (await deleteAccount(JSON.parse(claimed.data) as DeletionRequest, row.id, leaseUntil)) return;
  } catch {
    console.error('Hirlo account deletion will retry.');
  }
  await db.prepare(`UPDATE sync_state SET data=json_set(data,'$.leaseUntil',0,'$.readyAt',?)
    WHERE id=? AND json_extract(data,'$.leaseUntil')=?`)
    .bind(now + 900000, row.id, leaseUntil).run();
}
