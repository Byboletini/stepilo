import assert from 'node:assert/strict';
import {generateKeyPairSync, verify} from 'node:crypto';
import {readFileSync, readdirSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {build} from 'esbuild';

const sql = new DatabaseSync(':memory:');
for (const file of readdirSync('drizzle').filter(file => file.endsWith('.sql')).sort()) {
 sql.exec(readFileSync(`drizzle/${file}`, 'utf8'));
}
const DB = {prepare(query) {
 let args = [];
 const statement = {
  bind(...values) { args = values; return statement; },
  async first() { return sql.prepare(query).get(...args) || null; },
  async run() { return {meta:{changes:Number(sql.prepare(query).run(...args).changes)}}; },
 };
 return statement;
}};
const {privateKey, publicKey} = generateKeyPairSync('ec', {namedCurve:'P-256'});
globalThis.__appleBillingEnv = {
 DB, APP_OPERATOR_USER_ID:'operator', APPLE_BILLING_KEY_ID:'test-key-id', APPLE_BILLING_ISSUER_ID:'test-issuer',
 APPLE_BILLING_PRIVATE_KEY:privateKey.export({type:'pkcs8', format:'pem'}),
};
const env = globalThis.__appleBillingEnv;
const bundle = await build({
 stdin:{contents:"export * from './lib/apple-billing'; export * from './lib/billing';",resolveDir:process.cwd(),loader:'ts'},
 bundle:true,format:'esm',platform:'node',write:false,logLevel:'silent',
 plugins:[{name:'test-bindings',setup(plugin) {
  plugin.onResolve({filter:/^cloudflare:workers$/},()=>({path:'env',namespace:'test'}));
  plugin.onResolve({filter:/^@\/app\/chatgpt-auth$/},()=>({path:'auth',namespace:'test'}));
  plugin.onLoad({filter:/.*/,namespace:'test'},args=>({
   contents:args.path==='env'?'export const env=globalThis.__appleBillingEnv':'export async function getChatGPTUser(){return null}',loader:'js',
  }));
 }}],
});
const app = await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].text).toString('base64'));

assert.deepEqual(await app.applePurchaseOptions('member'),{accountToken:null,productIds:[],canPurchase:false,manage:false});
assert.equal(app.appleNativeRequest(new Request('https://hirlo.work',{headers:{'User-Agent':'Mozilla/5.0 HirloNativeApp'}})),true);
assert.equal(app.appleNativeRequest(new Request('https://hirlo.work')),false);

const originalId = '123456789012345';
const now = Date.now();
const stubJWS = value => `header.${Buffer.from(JSON.stringify(value)).toString('base64url')}.signature`;
let calls = 0;
let apple;
let responseStatus = 1;
let returnedEnvironment = 'Sandbox';
let renewalStatus = 1;
let gracePeriodExpiresDate;
globalThis.fetch = async (url, options) => {
 calls++;
 const location = new URL(url);
 assert.equal(location.origin, env.APPLE_BILLING_MODE==='sandbox'?'https://api.storekit-sandbox.apple.com':'https://api.storekit.apple.com');
 assert.equal(location.pathname,`/inApps/v1/subscriptions/${originalId}`);
 assert.equal(options.redirect,'error');
 const [header, claims, signature] = options.headers.Authorization.slice(7).split('.');
 assert.equal(verify('sha256',Buffer.from(`${header}.${claims}`),{key:publicKey,dsaEncoding:'ieee-p1363'},Buffer.from(signature,'base64url')),true);
 assert.equal(JSON.parse(Buffer.from(header,'base64url')).alg,'ES256');
 const body = JSON.parse(Buffer.from(claims,'base64url'));
 assert.equal(body.aud,'appstoreconnect-v1');
 assert.equal(body.bid,'work.hirlo.ios');
 assert.equal(body.exp-body.iat,300);
 return Response.json({bundleId:'work.hirlo.ios',environment:returnedEnvironment,data:[{subscriptionGroupIdentifier:'22693776',lastTransactions:[{
  originalTransactionId:originalId,status:responseStatus,signedTransactionInfo:stubJWS(apple),
  signedRenewalInfo:stubJWS({originalTransactionId:originalId,environment:returnedEnvironment,autoRenewStatus:renewalStatus,gracePeriodExpiresDate}),
 }]}]});
};

env.APPLE_BILLING_MODE = 'sandbox';
const sandbox = await app.applePurchaseOptions('operator');
assert.equal(sandbox.canPurchase,true);
assert.equal((await app.applePurchaseOptions('member')).canPurchase,false);
await assert.rejects(app.syncApplePurchase('member',originalId),{status:403});
apple = {originalTransactionId:originalId,bundleId:'work.hirlo.ios',environment:'Sandbox',
 appAccountToken:sandbox.accountToken,productId:'work.hirlo.basic.monthly',purchaseDate:now-60000,
 expiresDate:now+3600000,inAppOwnershipType:'PURCHASED'};
assert.deepEqual(await app.syncApplePurchase('operator',originalId),{status:'active',environment:'Sandbox'});
assert.equal(await app.currentAppleAccess('operator'),null,'sandbox receipt never grants paid access');

env.APPLE_BILLING_MODE = 'production';
env.BILLING_ENABLED = 'true';
returnedEnvironment = 'Production';
const member = await app.applePurchaseOptions('member');
assert.equal(member.productIds.length,4);
assert.equal(member.accountToken,(await app.applePurchaseOptions('member')).accountToken);
apple = {...apple,environment:'Production',appAccountToken:member.accountToken,productId:'work.hirlo.pro.yearly'};
await app.syncApplePurchase('member',originalId);
assert.equal((await app.billingSummary('member')).limit,50);
assert.equal((await app.billingSummary('member')).billingInterval,'year');
assert.equal((await app.billingSummary('member')).checkoutReady,false);
assert.equal(await app.canAutoSearch('member'),true);

await app.applePurchaseOptions('other');
await assert.rejects(app.syncApplePurchase('other',originalId),{status:403});
returnedEnvironment = 'Sandbox';
await assert.rejects(app.syncApplePurchase('member',originalId),{status:502});
returnedEnvironment = 'Production';
apple = {...apple,productId:'unrecognized-product'};
await assert.rejects(app.syncApplePurchase('member',originalId),{status:502});
apple = {...apple,productId:'work.hirlo.pro.yearly',expiresDate:now-30000};
responseStatus = 4;
renewalStatus = 0;
gracePeriodExpiresDate = now+1800000;
await app.syncApplePurchase('member',originalId);
assert.equal((await app.billingSummary('member')).periodEnd,new Date(gracePeriodExpiresDate).toISOString());
assert.equal((await app.billingSummary('member')).cancelAtPeriodEnd,true);
responseStatus = 5;
apple = {...apple,revocationDate:now};
await app.syncApplePurchase('member',originalId);
assert.equal(await app.currentAppleAccess('member'),null,'Apple revocation removes access');
assert.equal((await app.billingSummary('member')).status,'trialing','paid revocation preserves a still valid app trial');
assert.equal(sql.prepare('SELECT COUNT(*) count FROM apple_subscriptions').get().count,2,'repeated signals and sandbox stay isolated');
assert.equal(calls,7);

await app.ensureBillingAccount('web');
sql.prepare("UPDATE billing_accounts SET status='active', subscription_id='existing_web_subscription' WHERE owner_id='web'").run();
assert.equal((await app.applePurchaseOptions('web')).canPurchase,false);
console.log('PASS: authenticated Apple lookup, signed ES256 request, account ownership, sandbox isolation, quotas, grace periods, revocation and existing Stripe subscribers. No Apple or Stripe requests.');
