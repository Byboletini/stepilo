import {build} from 'esbuild';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import assert from 'node:assert/strict';
import {WorkOS} from '@workos-inc/node/worker';

const sqlite=new DatabaseSync(':memory:');for(const f of readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())sqlite.exec(readFileSync('drizzle/'+f,'utf8'));
const db={async batch(statements){
 sqlite.exec('BEGIN');
 try {const result=[];for(const statement of statements)result.push(await statement.run());sqlite.exec('COMMIT');return result;}
 catch(error){sqlite.exec('ROLLBACK');throw error;}
},prepare(sql){let values=[];return {bind(...args){values=args;return this;},async first(){return sqlite.prepare(sql).get(...values)||null;},async all(){return {results:sqlite.prepare(sql).all(...values)};},async run(){return {meta:{changes:Number(sqlite.prepare(sql).run(...values).changes)}};}};}};
globalThis.__authEnv={DB:db,CREDENTIAL_ENCRYPTION_KEY:Buffer.alloc(32,7).toString('base64'),WORKOS_AUTH_ENABLED:'false',WORKOS_API_KEY:'sk_test_synthetic_only',WORKOS_CLIENT_ID:'client_stepilo_test',WORKOS_COOKIE_PASSWORD:'synthetic-test-cookie-password-32-characters',WORKOS_ISSUER:'https://api.workos.com/user_management/client_stepilo_test',APP_URL:'https://stepilo.test'};
globalThis.__platformUser=null;globalThis.__authCookies={};
const bundle=await build({stdin:{contents:"export * as auth from './lib/email-auth';export * as identity from './lib/auth-user';export * as server from './lib/server';export * as callback from './app/auth/callback/route';export * as logout from './app/auth/logout/route';export * as status from './app/api/auth/status/route';export * as maintenance from './lib/maintenance-auth';export * as crypt from './lib/credentials';export * as deleteRoute from './app/auth/delete-account/route';export * as deletion from './lib/account-deletion';export * as receipt from './lib/account-deletion-state';",resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'esm',write:false,logLevel:'silent',plugins:[{name:'boundaries',setup(b){b.onResolve({filter:/^cloudflare:workers$/},()=>({path:'env',namespace:'test'}));b.onResolve({filter:/^@\/app\/chatgpt-auth$/},()=>({path:'platform',namespace:'test'}));b.onResolve({filter:/^next\/headers$/},()=>({path:'cookies',namespace:'test'}));b.onLoad({filter:/.*/,namespace:'test'},a=>({contents:a.path==='env'?'export const env=globalThis.__authEnv;':a.path==='platform'?'export async function getChatGPTUser(){return globalThis.__platformUser;}':'export async function cookies(){return {get(name){return globalThis.__authCookies[name]?{value:globalThis.__authCookies[name]}:undefined;}}}',loader:'js'}));}}]});
const app=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].text).toString('base64'));
const {privateKey,publicKey}=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']),jwk={...await crypto.subtle.exportKey('jwk',publicKey),kid:'stepilo-test',alg:'RS256',use:'sig'};
async function signedToken(payload){const data=Buffer.from(JSON.stringify({alg:'RS256',kid:'stepilo-test'})).toString('base64url')+'.'+Buffer.from(JSON.stringify(payload)).toString('base64url');return data+'.'+Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',privateKey,new TextEncoder().encode(data))).toString('base64url');}
const realFetch=globalThis.fetch;
const providerDeletes=[],stripeCalls=[];
let providerDeletionStatus=503,stripeDeleted=false;
let tokenCalls=0,refreshCalls=0,jwksCalls=0,holdRefresh,refreshMode='ok',codeUser='user_A',codeEmail='candidate@example.test',emailVerified=true,tokenClient='client_stepilo_test',tokenIssuer=__authEnv.WORKOS_ISSUER;
async function authResponse(userId=codeUser,expired=false){const now=Math.floor(Date.now()/1000);return {user:{object:'user',id:userId,email:codeEmail,email_verified:emailVerified,first_name:'Test',last_name:'Candidate',name:'Test Candidate',profile_picture_url:null,created_at:new Date().toISOString(),updated_at:new Date().toISOString()},access_token:await signedToken({sid:'session_'+userId,client_id:tokenClient,auth_time:now-10,sub:userId,iss:tokenIssuer,iat:now-10,exp:expired?now-5:now+300}),refresh_token:'test-refresh-'+userId,authentication_method:'MagicAuth'};}
globalThis.fetch=async(input,init={})=>{const u=new URL(typeof input==='string'?input:input instanceof URL?input:input.url);if(u.hostname==='api.stripe.com'){
 stripeCalls.push([init.method,u.pathname]);
 if(u.pathname==='/v1/customers/cus_Delete'&&init.method==='GET')
  return Response.json({id:'cus_Delete',object:'customer',...(stripeDeleted?{deleted:true}:{livemode:false,metadata:{application:'jobelai'}})});
 if(u.pathname==='/v1/checkout/sessions'&&init.method==='GET'){
  assert.equal(u.searchParams.get('customer'),'cus_Delete');
  assert.equal(u.searchParams.get('status'),'open');
  return Response.json({object:'list',url:u.pathname,has_more:false,data:[{id:'cs_test_Delete'}]});
 }
 if(u.pathname==='/v1/checkout/sessions/cs_test_Delete/expire'&&init.method==='POST')
  return Response.json({id:'cs_test_Delete',status:'expired'});
 if(u.pathname==='/v1/customers/cus_Delete'&&init.method==='DELETE'){
  stripeDeleted=true;return Response.json({id:'cus_Delete',object:'customer',deleted:true});
 }
 throw Error('Unexpected billing request');
}
assert.equal(u.hostname,'api.workos.com','No unplanned external calls, including OpenAI');
if(u.pathname.startsWith('/user_management/users/')&&init.method==='DELETE'){
 const id=u.pathname.split('/').at(-1);assert.equal(id,'user_DeleteOnly');providerDeletes.push(id);
 return providerDeletionStatus===204?new Response(null,{status:204}):Response.json({message:'simulated failure'},{status:providerDeletionStatus});
}if(u.pathname.includes('jwks')){jwksCalls++;return Response.json({keys:[jwk]});}if(u.pathname==='/user_management/authenticate'){const data=JSON.parse(init.body);tokenCalls++;assert.equal(data.client_id,__authEnv.WORKOS_CLIENT_ID);if(data.grant_type==='refresh_token'){refreshCalls++;if(holdRefresh)await holdRefresh();if(refreshMode==='outage')return Response.json({message:'Private provider diagnostic must not leak'},{status:503});if(refreshMode==='revoked')return Response.json({error:'invalid_grant',error_description:'revoked'},{status:400});}else{assert.equal(data.grant_type,'authorization_code');assert.ok(data.code_verifier.length>=43,'PKCE verifier included');}return Response.json(await authResponse(codeUser,data.code==='expired'));}throw Error('Unexpected network request '+u.pathname);};
const req=(path,method='GET',cookie='',origin='https://stepilo.test')=>new Request('https://stepilo.test'+path,{method,headers:{...(method==='POST'?{Origin:origin}:{}),...(cookie?{Cookie:cookie}:{}),'cf-connecting-ip':'192.0.2.11'}});
const cookieValue=(r,name)=>r.headers.getSetCookie().find(c=>c.startsWith(name+'='))?.split(';')[0].slice(name.length+1);
const flowCookie='__Host-stepilo_auth_flow',sessionCookie='__Host-stepilo_session';
async function begin(path='/?ignored=1',link=false){const r=await app.auth.beginEmailAuth(req('/auth/'+(link?'link':'start')+'?returnTo='+encodeURIComponent(path),link?'POST':'GET'),link);const state=new URL(r.headers.get('location')).searchParams.get('state');return {r,state,cookie:flowCookie+'='+cookieValue(r,flowCookie)};}
async function complete(flow,code='good'){return app.auth.finishEmailAuth(req('/auth/callback?code='+code+'&state='+flow.state,'GET',flow.cookie));}
assert.equal(app.auth.emailAuthReady(),false);await assert.rejects(app.auth.beginEmailAuth(req('/auth/start')),e=>e.status===503);assert.equal(tokenCalls,0);
__authEnv.WORKOS_AUTH_ENABLED='true';assert.equal(app.auth.emailAuthReady(),true);
for(const path of ['//evil.test/','https://evil.test/','/auth/logout','/\\evil.test','/api/profile'])assert.equal(app.auth.safeAuthReturn(path),'/');
let flow=await begin('//evil.test/');const target=new URL(flow.r.headers.get('location'));assert.equal(target.origin,'https://api.workos.com');assert.equal(target.searchParams.get('code_challenge_method'),'S256');assert.equal(target.searchParams.get('redirect_uri'),'https://stepilo.test/auth/callback');assert.match(flow.r.headers.get('set-cookie'),/HttpOnly/);assert.match(flow.r.headers.get('set-cookie'),/Secure/);
await assert.rejects(app.auth.finishEmailAuth(req('/auth/callback?code=good&state='+flow.state)),e=>e.status===400);assert.equal(tokenCalls,0,'A state URL without the browser cookie cannot authenticate');
const stored=sqlite.prepare('SELECT encrypted FROM auth_flows').get().encrypted;assert.ok(!stored.includes('verifier'),'PKCE storage is encrypted');
__authEnv.HIRLO_COMPLIMENTARY_EMAIL=codeEmail.toUpperCase();
let result=await complete(flow);
assert.ok(sqlite.prepare("SELECT 1 FROM sync_state WHERE id=?").get('billing:complimentary:workos:'+codeUser));
assert.equal(result.headers.get('location'),'https://stepilo.test/');const token=cookieValue(result,sessionCookie);assert.match(token,/^[a-f0-9]{64}$/);assert.ok(!token.includes('.'),'Browser receives only an opaque cookie');assert.match(result.headers.getSetCookie()[0],/HttpOnly; SameSite=Lax/);
await assert.rejects(complete(flow),e=>e.status===400);assert.equal(tokenCalls,1,'OAuth callbacks are one-use');
__authCookies[sessionCookie]=token;assert.equal(await app.server.owner(),'workos:user_A');assert.equal((await app.status.GET()).status,200);assert.equal((await(await app.status.GET()).json()).provider,'workos');await assert.rejects(app.maintenance.requireMaintenanceOperator(),e=>e.status===403);
const row=sqlite.prepare('SELECT * FROM auth_sessions').get();assert.notEqual(row.id,token);assert.ok(!row.sealed.includes('candidate@example.test'));assert.ok(!row.sealed.includes('test-refresh'));
// The real SDK seals, verifies issuer/signature/expiry, and rotates the server-held refresh token.
const sdk=new WorkOS(__authEnv.WORKOS_API_KEY,{clientId:__authEnv.WORKOS_CLIENT_ID,issuer:__authEnv.WORKOS_ISSUER,maxRetries:0});
let expired=await sdk.userManagement.authenticateWithCode({clientId:__authEnv.WORKOS_CLIENT_ID,code:'expired',codeVerifier:'a'.repeat(43),session:{sealSession:true,cookiePassword:__authEnv.WORKOS_COOKIE_PASSWORD}});
sqlite.prepare('UPDATE auth_sessions SET sealed=? WHERE id=?').run(expired.sealedSession,row.id);refreshMode='outage';await assert.rejects(app.server.owner(),e=>e.status===503);assert.equal(sqlite.prepare('SELECT count(*) AS n FROM auth_sessions').get().n,1,'Transient provider failures retain the session');
refreshMode='ok';assert.equal(await app.server.owner(),'workos:user_A');assert.ok(refreshCalls>=2);assert.notEqual(sqlite.prepare('SELECT sealed FROM auth_sessions').get().sealed,expired.sealedSession);
// Parallel API calls reuse one rotated session and never replay the stale refresh token.
sqlite.prepare('UPDATE auth_sessions SET sealed=? WHERE id=?').run(expired.sealedSession,row.id);
const beforeConcurrentRefresh=refreshCalls;
let releaseRefresh,markRefreshStarted;
const refreshStarted=new Promise(resolve=>{markRefreshStarted=resolve;});
const refreshGate=new Promise(resolve=>{releaseRefresh=resolve;});
holdRefresh=()=>{markRefreshStarted();return refreshGate;};
const firstRequest=app.server.owner();
await refreshStarted;
const parallelRequests=[app.status.GET(),app.server.owner()];
const results=Promise.all([firstRequest,...parallelRequests]);
const releaseTimer=setTimeout(releaseRefresh,100);
try{
 const [firstOwner,status,parallelOwner]=await results;
 assert.equal(firstOwner,'workos:user_A');
 assert.equal(status.status,200);
 assert.equal(parallelOwner,firstOwner);
 assert.equal(refreshCalls,beforeConcurrentRefresh+1,'Only one request refreshes the expired session');
}finally{clearTimeout(releaseTimer);releaseRefresh();holdRefresh=undefined;}
// Unverified addresses and a valid token issued to a different application cannot create sessions.
flow=await begin();emailVerified=false;await assert.rejects(complete(flow),e=>e.status===401);emailVerified=true;flow=await begin();tokenClient='client_other';await assert.rejects(complete(flow),e=>e.status===401);tokenClient=__authEnv.WORKOS_CLIENT_ID;
flow=await begin();tokenIssuer='https://evil.test';await assert.rejects(complete(flow),e=>e.status===401);tokenIssuer=__authEnv.WORKOS_ISSUER;
// Explicit linking preserves the original owner ID, records, mandates and encryption context.
__platformUser={userId:'sites-existing-owner',email:'owner@example.test',displayName:'Existing',fullName:'Existing'};__authEnv.APP_OPERATOR_USER_ID='sites-existing-owner';
sqlite.prepare('INSERT INTO profiles VALUES (?,?,?)').run('sites-existing-owner','{"preserved":"private-cv"}',new Date().toISOString());const encrypted=await app.crypt.encryptCredential('sites-existing-owner','synthetic-owner-secret');
await assert.rejects(app.auth.beginEmailAuth(req('/auth/link','POST','','https://foreign.test'),true),e=>e.status===403);
flow=await begin('/',true);codeUser='user_Linked';codeEmail='wrong@example.test';await assert.rejects(complete(flow),e=>e.status===403);assert.equal(sqlite.prepare('SELECT count(*) AS n FROM auth_identities WHERE provider_user_id=?').get(codeUser).n,0);
flow=await begin('/',true);codeEmail='owner@example.test';result=await complete(flow);const linkedToken=cookieValue(result,sessionCookie);__platformUser=null;__authCookies[sessionCookie]=linkedToken;assert.equal(await app.server.owner(),'sites-existing-owner');assert.equal(await app.maintenance.requireMaintenanceOperator(),'sites-existing-owner');assert.equal(await app.crypt.decryptCredential(await app.server.owner(),encrypted),'synthetic-owner-secret');assert.equal(sqlite.prepare('SELECT data FROM profiles WHERE owner_id=?').get(await app.server.owner()).data,'{"preserved":"private-cv"}');
await assert.rejects(app.auth.beginEmailAuth(req('/auth/link','POST'),true),e=>e.status===401);
// Logout is a same-origin POST and revokes the opaque app cookie immediately.
assert.equal((await app.logout.POST(req('/auth/logout','POST',sessionCookie+'='+linkedToken,'https://foreign.test'))).status,403);
result=await app.logout.POST(req('/auth/logout','POST',sessionCookie+'='+linkedToken));assert.equal(result.status,303);assert.ok(result.headers.get('location').startsWith('https://api.workos.com/'));assert.ok(result.headers.getSetCookie().every(c=>c.includes('Max-Age=0')));assert.equal(await app.identity.getStepiloUser(),null,'A replayed cookie after logout has no session');
// Unknown callback errors expose a fixed message code, never provider diagnostics.
result=await app.callback.GET(req('/auth/callback?code=private-provider-message&state=invalid'));assert.equal(result.headers.get('location'),'/login?auth_error=failed');assert.equal(result.headers.get('referrer-policy'),'no-referrer');
__authCookies[sessionCookie]='0'.repeat(64);assert.equal(await app.identity.getStepiloUser(),null,'Invented opaque cookies do not grant access');
flow=await begin();sqlite.prepare('UPDATE auth_flows SET expires_at=0 WHERE id=?').run(await app.auth.authHash(flow.state));const beforeExpiry=tokenCalls;await assert.rejects(complete(flow),e=>e.status===400);assert.equal(tokenCalls,beforeExpiry,'Expired login flows do not exchange credentials');
// A freshly issued provider code can complete after a realistic email-reading delay.
flow=await begin();assert.match(flow.r.headers.get('set-cookie'),/Max-Age=1800/);const realNow=Date.now;Date.now=()=>realNow()+21*60*1000;try{result=await complete(flow);assert.equal(result.status,303,'A 21-minute email flow remains valid within the bounded 30-minute window');}finally{Date.now=realNow;}
result=await app.callback.GET(req('/auth/callback?code=unused&state='+('a'.repeat(64))));assert.equal(result.headers.get('location'),'/login?auth_error=expired','Missing browser state offers safe expiry recovery');
codeUser='user_Independent';codeEmail='owner@example.test';flow=await begin();result=await complete(flow);__authCookies[sessionCookie]=cookieValue(result,sessionCookie);assert.equal(await app.server.owner(),'workos:user_Independent','Matching email alone never moves an existing workspace');
for(let i=0;i<20;i++)await app.auth.beginEmailAuth(new Request('https://stepilo.test/auth/start',{headers:{'cf-connecting-ip':'192.0.2.99'}}));await assert.rejects(app.auth.beginEmailAuth(new Request('https://stepilo.test/auth/start',{headers:{'cf-connecting-ip':'192.0.2.99'}})),e=>e.status===429);
__authEnv.WORKOS_AUTH_ENABLED='false';__platformUser={userId:'sites-existing-owner',email:'owner@example.test',displayName:'Existing',fullName:'Existing'};assert.equal(await app.server.owner(),'sites-existing-owner','Existing Sites ownership works with email auth disabled');

// Account deletion requires both the original session and a fresh confirmation for the exact same identity.
__platformUser=null;
__authEnv.WORKOS_AUTH_ENABLED='true';
codeUser='user_DeleteOnly';
codeEmail='deletion@example.test';
const deletedOwner='workos:'+codeUser, retainedOwner='workos:user_Independent';
const login=await complete(await begin('/'));
const accountToken=cookieValue(login,sessionCookie);
__authCookies[sessionCookie]=accountToken;
const deletionRequest=(body='confirm=yes',origin='https://stepilo.test')=>new Request('https://stepilo.test/auth/delete-account',{method:'POST',
 headers:{Origin:origin,'Content-Type':'application/x-www-form-urlencoded',Cookie:sessionCookie+'='+accountToken},body});
assert.match((await app.deleteRoute.POST(deletionRequest('confirm=yes','https://other.test'))).headers.get('location'),/failed=1/);
assert.match((await app.deleteRoute.POST(deletionRequest('confirm=no'))).headers.get('location'),/failed=1/);
async function deletionFlow(){
 const response=await app.deleteRoute.POST(deletionRequest());
 const authorization=new URL(response.headers.get('location'));
 assert.equal(authorization.searchParams.get('prompt'),'login');
 return {state:authorization.searchParams.get('state'),cookie:flowCookie+'='+cookieValue(response,flowCookie)};
}
const wrong=await deletionFlow();
codeUser='user_Independent';
let confirmed=await app.auth.finishEmailAuth(req('/auth/callback?code=good&state='+wrong.state,'GET',wrong.cookie+'; '+sessionCookie+'='+accountToken));
assert.match(confirmed.headers.get('location'),/failed=1/);
assert.equal(await app.receipt.accountDeletionPending(deletedOwner),false);
assert.equal(providerDeletes.length,0);
codeUser='user_DeleteOnly';
for(const id of [deletedOwner,retainedOwner]){
 sqlite.prepare('INSERT INTO profiles (owner_id,data,updated_at) VALUES (?,?,?)').run(id,'{}',new Date().toISOString());
 sqlite.prepare('INSERT INTO sync_state (id,data) VALUES (?,?)').run('agent:mandate:'+id,JSON.stringify({enabled:true}));
 sqlite.prepare('INSERT INTO sync_state (id,data) VALUES (?,?)').run('career-progress:'+id+':test','{}');
 sqlite.prepare('INSERT INTO ai_usage (id,count) VALUES (?,?)').run('ai-cv:'+id+':2026-12',1);
}
const deletedDocument='private/'+encodeURIComponent(deletedOwner)+'/cv.pdf';
const retainedDocument='private/'+encodeURIComponent(retainedOwner)+'/cv.pdf';
const files = new Set([deletedDocument,retainedDocument]);
__authEnv.BUCKET={
 async list({prefix}){return {objects:[...files].filter(key=>key.startsWith(prefix)).map(key=>({key})),truncated:false};},
 async delete(keys){for(const key of keys)files.delete(key);},
};
__authEnv.STRIPE_SECRET_KEY='sk_test_synthetic_stripe';
sqlite.prepare("INSERT INTO billing_accounts (owner_id,customer_id,updated_at) VALUES (?,?,?)").run(deletedOwner,'cus_Delete',new Date().toISOString());
const correct=await deletionFlow();
confirmed=await app.auth.finishEmailAuth(req('/auth/callback?code=good&state='+correct.state,'GET',correct.cookie+'; '+sessionCookie+'='+accountToken));
assert.equal(confirmed.headers.get('location'),'/account-deletion');
const proof=cookieValue(confirmed,'__Host-hirlo_deletion_receipt');
assert.match(proof,/^[a-f0-9]{64}$/);
assert.ok(confirmed.headers.getSetCookie().every(value=>value.includes('HttpOnly')&&value.includes('Secure')));
assert.equal(await app.receipt.accountDeletionStatus(await app.auth.authHash(proof)),'pending');
assert.equal(await app.identity.getStepiloUser(),null);
assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM auth_sessions WHERE owner_id=?').get(deletedOwner).n,0);
assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM sync_state WHERE id=?').get('agent:mandate:'+deletedOwner).n,0);
assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM sync_state WHERE id=?').get('agent:mandate:'+retainedOwner).n,1);
await assert.rejects(complete(await begin('/')),e=>e.status===403,'A pending deletion cannot be bypassed by a new sign-in');
const clock=Date.now()+300005;
await app.deletion.runAccountDeletions(clock);
assert.equal(await app.receipt.accountDeletionStatus(await app.auth.authHash(proof)),'pending','Provider failure cannot mark deletion complete');
assert.ok(sqlite.prepare('SELECT owner_id FROM profiles WHERE owner_id=?').get(deletedOwner));
providerDeletionStatus=404;
await app.deletion.runAccountDeletions(clock+900005);
assert.equal(await app.receipt.accountDeletionStatus(await app.auth.authHash(proof)),'complete');
assert.deepEqual(providerDeletes,['user_DeleteOnly','user_DeleteOnly']);
assert.deepEqual(stripeCalls,[
 ['GET','/v1/customers/cus_Delete'],['GET','/v1/checkout/sessions'],
 ['POST','/v1/checkout/sessions/cs_test_Delete/expire'],['DELETE','/v1/customers/cus_Delete'],
 ['GET','/v1/customers/cus_Delete'],
]);
assert.deepEqual([...files],[retainedDocument]);
assert.ok(!sqlite.prepare('SELECT owner_id FROM profiles WHERE owner_id=?').get(deletedOwner));
assert.ok(!sqlite.prepare('SELECT owner_id FROM auth_identities WHERE owner_id=?').get(deletedOwner));
assert.ok(!sqlite.prepare('SELECT owner_id FROM billing_accounts WHERE owner_id=?').get(deletedOwner));
assert.ok(!sqlite.prepare('SELECT id FROM sync_state WHERE id=?').get('career-progress:'+deletedOwner+':test'));
assert.ok(!sqlite.prepare('SELECT id FROM ai_usage WHERE id=?').get('ai-cv:'+deletedOwner+':2026-12'));
assert.ok(sqlite.prepare('SELECT owner_id FROM profiles WHERE owner_id=?').get(retainedOwner));
assert.ok(sqlite.prepare('SELECT id FROM sync_state WHERE id=?').get('career-progress:'+retainedOwner+':test'));
assert.ok(sqlite.prepare('SELECT id FROM ai_usage WHERE id=?').get('ai-cv:'+retainedOwner+':2026-12'));
await assert.rejects(complete(await begin('/')),e=>e.status===409,'A deleted provider identity cannot recreate data with a stale token');
console.log('PASS: confirmation is bound to the original account, sessions and schedules stop, deleted files and provider data are isolated, retry and receipt complete.');

globalThis.fetch=realFetch;assert.ok(jwksCalls>0);console.log('PASS: real WorkOS SDK/JWT verification, one-use encrypted PKCE flows, opaque HttpOnly cookies, verified email and app binding, stable explicit account linking, owner/operator isolation, refresh rotation and outage retention, same-origin logout and immediate local revocation. No live provider or OpenAI request.');
