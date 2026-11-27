import {build} from 'esbuild';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import assert from 'node:assert/strict';

const sqlite=new DatabaseSync(':memory:');for(const f of readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())sqlite.exec(readFileSync('drizzle/'+f,'utf8'));
const db={prepare(sql){let args=[];const stmt={bind(...values){args=values;return stmt;},async first(){return sqlite.prepare(sql).get(...args)||null;},async all(){return {results:sqlite.prepare(sql).all(...args)};},async run(){return {meta:{changes:Number(sqlite.prepare(sql).run(...args).changes)}};}};return stmt;}};
globalThis.__runEnv={DB:db,APP_OPERATOR_USER_ID:'owner-a',APPROVED_APPLICATION_RUNS_ENABLED:'true'};
globalThis.__runSent=[];globalThis.__runSeen=new Set();globalThis.__runVersion=1;globalThis.__runHook=null;globalThis.__runMode='success';globalThis.__runUser='owner-a';
const mockDispatch=`
 import {HttpError} from './server';
 export async function frozenHash(value){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value))))).map(v=>v.toString(16).padStart(2,'0')).join('');}
 export async function prepareApprovedItem(ownerId,input){const i=input.jobId;return {jobId:i,title:'Approved role '+i,company:'Named employer '+i,location:'Warsaw, PL',target:'https://employer-'+i+'.recruitee.com/o/role',matchScore:49,state:'queued',documents:[{id:'doc-'+i,kind:'cv',name:'CV.pdf',mime:'application/pdf',size:100,createdAt:new Date().toISOString()}],privacyNotice:i.startsWith('privacy')?{url:'https://owned.example.invalid/notice',label:'Owned notice',sha256:'owned-test'}:undefined,snapshotHash:String(globalThis.__runVersion),driver:'recruitee',packet:{id:'packet-'+i,hash:'packet-hash'},documentDigests:[]};}
 export async function verifyApprovedItem(ownerId,item){if(item.snapshotHash!==String(globalThis.__runVersion))throw new HttpError(409,'Changed facts or CV');}
 export async function dispatchApprovedItem(ownerId,item,authorize,beforeDispatch){await authorize();if(globalThis.__runHook)await globalThis.__runHook(item);await authorize();if(globalThis.__runMode==='preblock')return {state:'blocked',message:'Known failure before dispatch'};if(globalThis.__runMode==='capacity')return {state:'queued',message:'Waiting for a browser slot'};await beforeDispatch();globalThis.__runSent.push({ownerId,jobId:item.jobId,target:item.target});if(globalThis.__runMode==='timeout')throw Error('uncertain network');globalThis.__runSeen.add(item.jobId);return {state:'submitted',receipt:{provider:'Owned test',reference:'receipt-'+item.jobId,receivedAt:new Date().toISOString()}};}
`;
const bundle=await build({stdin:{contents:"export * from './lib/approved-runs';export * as route from './app/api/approved-runs/route';",resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'esm',write:false,logLevel:'silent',plugins:[{name:'isolated-boundaries',setup(b){
 b.onResolve({filter:/^cloudflare:workers$/},()=>({path:'env',namespace:'isolated'}));
 b.onResolve({filter:/^\.\/approved-run-dispatch$/},()=>({path:'dispatch',namespace:'isolated'}));
 b.onResolve({filter:/^\.\/billing$/},()=>({path:'billing',namespace:'isolated'}));
 b.onResolve({filter:/^\.\/delivery-history$/},()=>({path:'history',namespace:'isolated'}));
 b.onResolve({filter:/^\.\/notifications$/},()=>({path:'notices',namespace:'isolated'}));
 b.onResolve({filter:/^@\/app\/chatgpt-auth$/},()=>({path:'auth',namespace:'isolated'}));
 b.onResolve({filter:/^\.\/server$/,namespace:'isolated'},()=>({path:process.cwd()+'/lib/server.ts'}));
 b.onLoad({filter:/.*/,namespace:'isolated'},a=>({loader:'js',contents:a.path==='env'?'export const env=globalThis.__runEnv;':a.path==='dispatch'?mockDispatch:a.path==='billing'?'export async function requireFeatureAccess(){}':a.path==='history'?'export async function deliveryHistory(owner,id){return globalThis.__runSeen.has(id)?"submitted":null;}':a.path==='notices'?'export async function recordApplicationNotice(){}':'export async function getChatGPTUser(){return {userId:globalThis.__runUser,email:"qa@example.invalid"}}'}));
}}]});
const app=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].text).toString('base64'));
const owner='owner-a',now=()=>new Date(),input=(ids,delay=0)=>({jobs:ids.map(jobId=>({jobId})),runAt:new Date(Date.now()+delay).toISOString()});
const preview=ids=>app.previewApprovedRun(owner,input(ids));const approve=p=>app.approveRun(owner,p.id,p.hash,true);
const saved=id=>JSON.parse(sqlite.prepare('SELECT data FROM sync_state WHERE id=?').get('agent:approved-run:'+id).data);
const mutate=(id,change)=>{const value={...saved(id),...change};sqlite.prepare('UPDATE sync_state SET data=? WHERE id=?').run(JSON.stringify(value),'agent:approved-run:'+id);};
const blocked=async(fn,status)=>{await assert.rejects(fn,error=>error.status===status);};

await blocked(()=>app.previewApprovedRun('owner-b',input(['other'])),403);
await assert.rejects(()=>app.previewApprovedRun(owner,input(['a','b','c','d'])));
await assert.rejects(()=>app.previewApprovedRun(owner,input(['a','a'])));
const p=await preview(['a','b','c']);assert.equal(globalThis.__runSent.length,0,'preview never contacts employers');assert.equal(p.items.length,3);assert.ok(!('ownerId'in p));assert.ok(!('snapshotHash'in p.items[0]));assert.ok(!('packet'in p.items[0]));
await blocked(()=>app.approveRun('owner-b',p.id,p.hash,true),503);
await blocked(()=>app.approveRun(owner,p.id,p.hash,false),400);
await blocked(()=>app.approveRun(owner,p.id,'0'.repeat(64),true),409);
globalThis.__runEnv.APPROVED_APPLICATION_RUNS_ENABLED='false';await blocked(()=>approve(p),503);assert.equal((await app.runApprovedApplications()).enabled,false);globalThis.__runEnv.APPROVED_APPLICATION_RUNS_ENABLED='true';
await approve(p);await blocked(()=>approve(p),409);
await preview(['not-approved']);assert.equal((await app.runApprovedApplications(now())).submitted,3);
assert.deepEqual(globalThis.__runSent.map(s=>s.jobId),['a','b','c'],'only the three named recipients can be dispatched');assert.equal(saved(p.id).state,'completed');await app.runApprovedApplications(now());assert.equal(globalThis.__runSent.length,3,'confirmed packets never repeat');

const stale=await preview(['stale']);globalThis.__runVersion++;await blocked(()=>approve(stale),409);globalThis.__runVersion--;
const expired=await preview(['expired']);mutate(expired.id,{previewExpiresAt:new Date(Date.now()-1000).toISOString()});await blocked(()=>approve(expired),409);
const future=await app.previewApprovedRun(owner,input(['future'],3600000));await approve(future);await app.runApprovedApplications(now());assert.equal(globalThis.__runSent.length,3,'a future run does not start early');await app.cancelApprovedRun(owner,future.id);

const first=await preview(['race-1']),second=await preview(['race-2']);const race=await Promise.allSettled([approve(first),approve(second)]);assert.equal(race.filter(r=>r.status==='fulfilled').length,1,'parallel approvals cannot create two active runs');const accepted=race[0].status==='fulfilled'?first:second;await app.cancelApprovedRun(owner,accepted.id);

const cancelled=await preview(['cancel-before-dispatch']);await approve(cancelled);globalThis.__runHook=async()=>{await app.cancelApprovedRun(owner,cancelled.id);};await app.runApprovedApplications(now());assert.equal(globalThis.__runSent.length,3);assert.equal(saved(cancelled.id).state,'cancelled','a result update must never resurrect a cancelled run');globalThis.__runHook=null;
const revoked=await preview(['revoke-before-dispatch']);await approve(revoked);globalThis.__runHook=async()=>{globalThis.__runEnv.APPROVED_APPLICATION_RUNS_ENABLED='false';};await app.runApprovedApplications(now());assert.equal(globalThis.__runSent.length,3,'release revocation is checked immediately before dispatch');globalThis.__runHook=null;globalThis.__runEnv.APPROVED_APPLICATION_RUNS_ENABLED='true';

const uncertain=await preview(['uncertain']);await approve(uncertain);globalThis.__runMode='timeout';await app.runApprovedApplications(now());assert.equal(saved(uncertain.id).items[0].state,'unknown');const attempts=globalThis.__runSent.length;await app.runApprovedApplications(now());assert.equal(globalThis.__runSent.length,attempts,'unknown outcomes are never retried');globalThis.__runMode='success';
const changed=await preview(['changed-after-approval']);await approve(changed);globalThis.__runVersion++;await app.runApprovedApplications(now());assert.equal(saved(changed.id).items[0].state,'blocked');assert.equal(globalThis.__runSent.length,attempts);globalThis.__runVersion--;
const manual=await preview(['manual-history']);await approve(manual);globalThis.__runSeen.add('manual-history');await app.runApprovedApplications(now());assert.equal(saved(manual.id).items[0].state,'blocked');assert.equal(globalThis.__runSent.length,attempts);
await app.approveRun(owner,changed.id,changed.hash,true,true);await app.runApprovedApplications(now());assert.equal(saved(changed.id).items[0].state,'submitted','a known pre-dispatch block may reuse the exact unchanged named grant');
await blocked(()=>app.approveRun(owner,uncertain.id,uncertain.hash,true,true),409);
await blocked(()=>app.approveRun(owner,manual.id,manual.hash,true,true),409);

const capacity=await preview(['wait-for-capacity']);await approve(capacity);globalThis.__runMode='capacity';const beforeCapacity=globalThis.__runSent.length;await app.runApprovedApplications(now());assert.equal(saved(capacity.id).items[0].state,'queued');assert.equal(saved(capacity.id).items[0].attemptedAt,undefined);assert.equal(globalThis.__runSent.length,beforeCapacity);globalThis.__runMode='success';await app.runApprovedApplications(now());assert.equal(saved(capacity.id).items[0].state,'submitted');assert.equal(globalThis.__runSent.length,beforeCapacity+1);
const expiredRun=await preview(['expired-run']);await approve(expiredRun);mutate(expiredRun.id,{expiresAt:new Date(Date.now()-1000).toISOString()});await app.runApprovedApplications(now());assert.equal(saved(expiredRun.id).state,'expired');
const other=await preview(['operator-change']);await approve(other);globalThis.__runEnv.APP_OPERATOR_USER_ID='owner-b';const beforeOwnerChange=globalThis.__runSent.length;await app.runApprovedApplications(now());assert.equal(globalThis.__runSent.length,beforeOwnerChange,'deployment configuration cannot release another account');globalThis.__runEnv.APP_OPERATOR_USER_ID=owner;await app.cancelApprovedRun(owner,other.id);

const privacy=await preview(['privacy-ack']);await blocked(()=>approve(privacy),400);await app.approveRun(owner,privacy.id,privacy.hash,true,false,true);globalThis.__runMode='preblock';await app.runApprovedApplications(now());assert.equal(saved(privacy.id).items[0].attemptedAt,undefined);globalThis.__runMode='success';await app.approveRun(owner,privacy.id,privacy.hash,true,true);await app.runApprovedApplications(now());assert.equal(saved(privacy.id).items[0].state,'submitted','a retry retains only the already reviewed notice consent');
const tampered=await preview(['immutable-document-name']);await approve(tampered);const initialDocument=saved(tampered.id).items[0].documents[0].name;const beforeTamper=globalThis.__runSent.length;globalThis.__runHook=async(item)=>{item.documents[0].name='Changed without approval';};await app.runApprovedApplications(now());assert.equal(globalThis.__runSent.length,beforeTamper);assert.equal(saved(tampered.id).items[0].documents[0].name,initialDocument,'saving a blocked result must preserve immutable packet data');globalThis.__runHook=null;
globalThis.__runUser='owner-b';const list=await(await app.route.GET()).json();assert.equal(list.available,false);assert.equal(list.runs.length,0,'account isolation also covers readback');
console.log('PASS: three-packet limits, named recipients, owner isolation, explicit approval, no egress in preview, future timing, duplicate protection, concurrent activation, late cancellation/revocation, changed CV facts, expiry and no retries after uncertain delivery.');
