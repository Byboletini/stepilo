import Stripe from 'stripe';
import {env} from 'cloudflare:workers';
import {database,HttpError} from './server';
import {billingAccount,ensureBillingAccount,checkoutReady,accountAccess,type BillingAccount} from './billing';
import {plans,planIds,planPriceCents,billingIntervals,type BillingInterval,type PlanId} from './plans';

export const billingEvents=['checkout.session.completed','checkout.session.async_payment_succeeded','customer.subscription.created','customer.subscription.updated','customer.subscription.deleted','customer.subscription.paused','customer.subscription.resumed','invoice.paid','invoice.payment_failed','invoice.payment_action_required','charge.refunded','charge.dispute.created','radar.early_fraud_warning.created'] as const;
export function stripeClient(){if(!env.STRIPE_SECRET_KEY)throw new HttpError(503,'Betaling er under klargjøring. Prøv igjen senere.');return new Stripe(env.STRIPE_SECRET_KEY,{httpClient:Stripe.createFetchHttpClient(),maxNetworkRetries:1});}
const priceIds=(interval:BillingInterval='month'):Record<PlanId,string>=>interval==='year'?{basic:env.STRIPE_PRICE_BASIC_YEAR||'',plus:env.STRIPE_PRICE_PLUS_YEAR||''}:{basic:env.STRIPE_PRICE_BASIC||'',plus:env.STRIPE_PRICE_PLUS||''};
const allPrices=()=>billingIntervals.flatMap(interval=>planIds.map(plan=>({plan,interval,id:priceIds(interval)[plan]}))).filter(p=>!!p.id);
const ref=(value:unknown):string|null=>typeof value==='string'?value:value&&typeof value==='object'&&'id'in value&&typeof value.id==='string'?value.id:null;
const baseUrl=()=>{const url=new URL(env.APP_URL||'https://gethired-jobbagent.kushtrim-peci.chatgpt.site');if(url.protocol!=='https:')throw new HttpError(503,'Betalingsadressen kunne ikke bekreftes.');return url.origin;};

async function customerFor(ownerId:string,email:string,stripe:Stripe){const account=await ensureBillingAccount(ownerId);if(account.customer_id)return account.customer_id;const customer=await stripe.customers.create({email,metadata:{application:'jobelai'}},{idempotencyKey:'jobelai-customer-'+ownerId});if(customer.livemode!==(env.STRIPE_EXPECT_LIVE==='true'))throw new HttpError(503,'Betalingstilkoblingen har feil miljø.');await database().prepare('UPDATE billing_accounts SET customer_id=?,updated_at=? WHERE owner_id=? AND customer_id IS NULL').bind(customer.id,new Date().toISOString(),ownerId).run();return (await billingAccount(ownerId))!.customer_id!;}

export async function createCheckout(ownerId:string,email:string,plan:PlanId,interval:BillingInterval='month'){
 if(!planIds.includes(plan)||!billingIntervals.includes(interval))throw new HttpError(400,'Velg en gyldig plan.');
 if(!checkoutReady(interval))throw new HttpError(503,'Betaling er under klargjøring. Ingen beløp trekkes fra denne siden ennå.');
 const account=await ensureBillingAccount(ownerId);
 if(account.complimentary)throw new HttpError(403,'Denne kontoen har gratis pilottilgang.');
 const stripe=stripeClient();
 if(account.subscription_id){const current=await stripe.subscriptions.retrieve(account.subscription_id);if(!['canceled','incomplete_expired'].includes(current.status))throw new HttpError(409,'Du har allerede et abonnement. Bruk Administrer abonnement for å endre planen.');}
 if(plan==='basic'&&accountAccess(account,false,true).status==='trialing')throw new HttpError(409,'Du har fortsatt gratis prøveperiode på Basis. Fortsett å bruke appen uten betaling.');
 const configuredPrice=priceIds(interval)[plan],price=await stripe.prices.retrieve(configuredPrice);
 if(!price.active||price.currency!=='usd'||price.unit_amount!==planPriceCents(plan,interval)||price.recurring?.interval!==interval||price.recurring.interval_count!==1||price.tax_behavior!=='inclusive'||price.livemode!==(env.STRIPE_EXPECT_LIVE==='true'))throw new HttpError(503,'Betalingsplanen kunne ikke bekreftes. Ingen betaling er startet.');
 const customer=await customerFor(ownerId,email,stripe);
 const lock='billing-checkout:'+ownerId,token=crypto.randomUUID();
 const acquired=await database().prepare("INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data WHERE CAST(json_extract(sync_state.data,'$.until') AS INTEGER)<? RETURNING id").bind(lock,JSON.stringify({token,until:Date.now()+60000}),Date.now()).first();if(!acquired)throw new HttpError(409,'Betalingen åpnes allerede. Vent litt.');
 try{
  const already=await stripe.subscriptions.list({customer,status:'all',limit:100});
  if(already.data.some(subscription=>!['canceled','incomplete_expired'].includes(subscription.status)&&subscription.items.data.some(item=>allPrices().some(p=>p.id===item.price.id))))throw new HttpError(409,'Du har allerede et abonnement. Bruk Administrer abonnement for å endre planen.');
  const previous=await database().prepare('SELECT data FROM sync_state WHERE id=?').bind('billing-session:'+ownerId).first<{data:string}>();
  const old=previous?JSON.parse(previous.data):null;
  if(old?.id){const current=await stripe.checkout.sessions.retrieve(old.id);if(ref(current.customer)!==customer)throw new HttpError(503,'Betalingsadressen kunne ikke bekreftes.');if(current.status==='complete')throw new HttpError(409,'Betalingen behandles. Vent på bekreftelse før du prøver igjen.');if(current.status==='open'){if(old.plan===plan&&(old.interval||'month')===interval&&current.url)return {url:current.url};await stripe.checkout.sessions.expire(current.id);}}
  if(old&&!old.id&&old.startedAt>Date.now()-900000&&(old.plan!==plan||(old.interval||'month')!==interval))throw new HttpError(409,'En annen betaling behandles. Prøv den samme planen igjen først.');
  const reusable=old&&!old.id&&old.plan===plan&&(old.interval||'month')===interval&&old.startedAt>Date.now()-900000&&old.price===configuredPrice;
  const attempt=reusable?old:{plan,interval,price:configuredPrice,startedAt:Date.now(),expiresAt:Date.now()+3600000,key:crypto.randomUUID(),suffix:Array.from(crypto.getRandomValues(new Uint8Array(8)),n=>String.fromCharCode(97+n%26)).join('')};
  await database().prepare('INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').bind('billing-session:'+ownerId,JSON.stringify(attempt)).run();
  const session=await stripe.checkout.sessions.create({mode:'subscription',customer,line_items:[{price:configuredPrice,quantity:1}],automatic_tax:{enabled:true},customer_update:{address:'auto'},billing_address_collection:'required',tax_id_collection:{enabled:true},integration_identifier:'jobelai-'+attempt.suffix,subscription_data:{billing_mode:{type:'flexible'}},success_url:baseUrl()+'/pricing?checkout=success',cancel_url:baseUrl()+'/pricing?checkout=cancel',expires_at:Math.floor(attempt.expiresAt/1000)},{idempotencyKey:'jobelai-checkout-'+attempt.key});
  if(!session.url)throw new HttpError(502,'Betalingen kunne ikke åpnes.');
  await database().prepare('INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').bind('billing-session:'+ownerId,JSON.stringify({id:session.id,plan,interval,expiresAt:session.expires_at*1000})).run();return {url:session.url};
 }finally{await database().prepare("DELETE FROM sync_state WHERE id=? AND json_extract(data,'$.token')=?").bind(lock,token).run();}
}
export async function createCustomerPortal(ownerId:string){if(!checkoutReady())throw new HttpError(503,'Betaling er under klargjøring. Prøv igjen senere.');const account=await billingAccount(ownerId);if(account?.complimentary || !account?.customer_id)throw new HttpError(400,'Du har ikke et betalingsabonnement ennå.');const session=await stripeClient().billingPortal.sessions.create({customer:account.customer_id,configuration:env.STRIPE_PORTAL_CONFIGURATION,return_url:baseUrl()+'/pricing'});return {url:session.url};}

function invoiceSubscription(invoice:unknown){const item=invoice as {parent?:{subscription_details?:{subscription?:unknown}};subscription?:unknown};return ref(item.parent?.subscription_details?.subscription)||ref(item.subscription);}
async function riskSubscriptions(stripe:Stripe,event:Stripe.Event){const object=event.data.object as unknown as {object:string;id:string;charge?:unknown};const charge=await stripe.charges.retrieve(object.object==='charge'?object.id:ref(object.charge)||'');const paymentIntent=ref(charge.payment_intent);const subscriptions=new Set<string>();if(paymentIntent){const payments=await stripe.invoicePayments.list({payment:{type:'payment_intent',payment_intent:paymentIntent},limit:100});if(payments.has_more)throw new HttpError(503,'Betalingshendelsen krever ny kontroll.');for(const payment of payments.data){const id=ref(payment.invoice);if(id){const invoice=await stripe.invoices.retrieve(id);const sub=invoiceSubscription(invoice);if(sub)subscriptions.add(sub);}}}else{const legacy=(charge as unknown as {invoice?:unknown}).invoice;if(ref(legacy)){const sub=invoiceSubscription(await stripe.invoices.retrieve(ref(legacy)!));if(sub)subscriptions.add(sub);}}return {subscriptions:[...subscriptions],customer:ref(charge.customer)};}
async function synchronizeSubscription(stripe:Stripe,id:string){
 const lock='billing-subscription:'+id,token=crypto.randomUUID(),db=database();const acquired=await db.prepare("INSERT INTO sync_state (id,data) VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data WHERE CAST(json_extract(sync_state.data,'$.until') AS INTEGER)<? RETURNING id").bind(lock,JSON.stringify({token,until:Date.now()+60000}),Date.now()).first();if(!acquired)throw new HttpError(503,'Abonnementet oppdateres. Prøv igjen om litt.');
 try{const subscription=await stripe.subscriptions.retrieve(id);const customer=ref(subscription.customer);if(!customer)return null;const account=await db.prepare('SELECT * FROM billing_accounts WHERE customer_id=?').bind(customer).first<BillingAccount>();if(!account)return null;
 const item=subscription.items.data.length===1?subscription.items.data[0]:null;const selected=allPrices().find(p=>item?.price.id===p.id),plan=selected?.plan,interval=selected?.interval;
 if(!plan||!interval||!item||item.quantity!==1||item.price.currency!=='usd'||item.price.unit_amount!==planPriceCents(plan,interval)||item.price.recurring?.interval!==interval||item.price.recurring.interval_count!==1||item.price.tax_behavior!=='inclusive')return null;
 if(account.subscription_id&&account.subscription_id!==id&&!['canceled','inactive','incomplete_expired'].includes(account.status))return {customer,subscription:id,review:true};
 // Flexible-billing Portal cancellations can set cancel_at without the legacy flag.
 // Only a cancellation on/before this paid period ends prevents the next renewal.
 const stopsBeforeRenewal=subscription.cancel_at_period_end||(typeof subscription.cancel_at==='number'&&subscription.cancel_at>0&&subscription.cancel_at<=item.current_period_end);
 await db.prepare('UPDATE billing_accounts SET subscription_id=?,plan=?,status=?,period_start=?,period_end=?,billing_interval=?,cancel_at_period_end=?,updated_at=? WHERE owner_id=?').bind(id,plan,subscription.status,new Date(item.current_period_start*1000).toISOString(),new Date(item.current_period_end*1000).toISOString(),interval,stopsBeforeRenewal?1:0,new Date().toISOString(),account.owner_id).run();return {customer,subscription:id,review:false};
 }finally{await db.prepare("DELETE FROM sync_state WHERE id=? AND json_extract(data,'$.token')=?").bind(lock,token).run();}
}

export async function handleBillingWebhook(raw:string,signature:string){
 if(!env.STRIPE_WEBHOOK_SECRET)throw new HttpError(503,'Betalingsbekreftelser er ikke konfigurert.');const stripe=stripeClient();let event:Stripe.Event;
 try{event=await stripe.webhooks.constructEventAsync(raw,signature,env.STRIPE_WEBHOOK_SECRET,300,Stripe.createSubtleCryptoProvider());}catch{throw new HttpError(400,'Betalingsbekreftelsen kunne ikke verifiseres.');}
 if(event.livemode!==(env.STRIPE_EXPECT_LIVE==='true'))throw new HttpError(400,'Betalingstilkoblingen har feil miljø.');
 if(!(billingEvents as readonly string[]).includes(event.type))return {received:true,ignored:true};
 const db=database(),started=new Date().toISOString();const claimed=await db.prepare("INSERT INTO billing_events (id,type,state,started_at) VALUES (?,?,'processing',?) ON CONFLICT(id) DO UPDATE SET state='processing',started_at=excluded.started_at WHERE billing_events.state='failed' OR (billing_events.state='processing' AND billing_events.started_at<?) RETURNING id").bind(event.id,event.type,started,new Date(Date.now()-300000).toISOString()).first();
 if(!claimed){const old=await db.prepare('SELECT state FROM billing_events WHERE id=?').bind(event.id).first<{state:string}>();if(old?.state==='processed')return {received:true,duplicate:true};throw new HttpError(503,'Betalingen behandles. Prøv igjen om litt.');}
 try{
  const object=event.data.object as unknown as {id:string;subscription?:unknown;customer?:unknown;payment_status?:string};let subscriptions:string[]=[],customer=ref(object.customer),review=false;
  if(event.type.startsWith('customer.subscription.'))subscriptions=[object.id];
  else if(event.type.startsWith('invoice.')){const id=invoiceSubscription(object);if(id)subscriptions=[id];}
  else if(event.type.startsWith('checkout.session.')){if(['paid','no_payment_required'].includes(object.payment_status||'')){const id=ref(object.subscription);if(id)subscriptions=[id];}}
  else{const risk=await riskSubscriptions(stripe,event);subscriptions=risk.subscriptions;customer=risk.customer;review=true;}
  let matched:string|null=null;
  for(const id of subscriptions){const result=await synchronizeSubscription(stripe,id);if(result){matched=id;customer=result.customer;review||=result.review;}}
  const owned=customer?await db.prepare('SELECT owner_id FROM billing_accounts WHERE customer_id=?').bind(customer).first():null;
  await db.prepare("UPDATE billing_events SET state='processed',processed_at=?,customer_id=?,subscription_id=?,requires_review=? WHERE id=?").bind(new Date().toISOString(),owned?customer:null,matched,review&&owned?1:0,event.id).run();
  return {received:true};
 }catch{await db.prepare("UPDATE billing_events SET state='failed' WHERE id=?").bind(event.id).run();throw new HttpError(503,'Betalingsbekreftelsen kunne ikke behandles ennå.');}
}
