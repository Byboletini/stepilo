import {build} from 'esbuild';import {DatabaseSync} from 'node:sqlite';import {readFileSync,readdirSync} from 'node:fs';import assert from 'node:assert/strict';
import {mock} from 'node:test';
mock.timers.enable({apis:['Date'],now:new Date('2026-11-23T09:00:00Z')});
const db=new DatabaseSync(':memory:');for(const f of readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())db.exec(readFileSync('drizzle/'+f,'utf8'));
const database={prepare(sql){let args=[];const q={bind(...v){args=v;return q},async first(){return db.prepare(sql).get(...args)||null},async all(){return {results:db.prepare(sql).all(...args)}},async run(){const r=db.prepare(sql).run(...args);return {meta:{changes:Number(r.changes)}}}};return q},async batch(items){return Promise.all(items.map(x=>x.run()))}};const blobs=new Map();globalThis.__testEnv={APPLICATION_SCHEDULE_ENABLED:'true',APPLICATION_SENDING_ENABLED:'true',DB:database,APP_OPERATOR_USER_ID:'owner',CREDENTIAL_ENCRYPTION_KEY:Buffer.alloc(32,1).toString('base64'),BUCKET:{async put(k,v){blobs.set(k,new Uint8Array(v))},async get(k){const b=blobs.get(k);return b?{body:b,async arrayBuffer(){return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)}}:null},async delete(k){blobs.delete(k)}}};globalThis.__testUser={userId:'owner'};
const built=await build({stdin:{contents:"export * as agent from './lib/application-agent';export * as queue from './lib/agent-queue';export * as route from './app/api/agent/route';export * as setup from './lib/onboarding';export {savedApplicationAnswer,applicationReadiness} from './lib/application-profile';export {emptyProfile,profileSchema} from './lib/model';export {approvalHash} from './lib/approval';export {quickApply} from './lib/quick-apply';export {applicationProgress} from './lib/application-progress';export {applicationFollowUp} from './lib/application-follow-up';",resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'esm',write:false,logLevel:'silent',plugins:[{name:'boundaries',setup(b){b.onResolve({filter:/^\.\/search$/},()=>({path:'search',namespace:'test'}));b.onResolve({filter:/^cloudflare:workers$/},()=>({path:'env',namespace:'test'}));b.onResolve({filter:/^@\/app\/chatgpt-auth$/},()=>({path:'auth',namespace:'test'}));b.onLoad({filter:/.*/,namespace:'test'},a=>({contents:a.path==='search'?'export async function syncOne(owner){return globalThis.__agentSearch?globalThis.__agentSearch(owner):{partial:false}}':a.path==='env'?'export const env=globalThis.__testEnv;':'export async function getChatGPTUser(){return globalThis.__testUser}',loader:'js'}));}}]});const app=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].text).toString('base64'));
const now='2026-11-23T09:00:00.000Z',profile=app.profileSchema.parse({...app.emptyProfile,name:'Test Candidate',email:'candidate@example.test',phone:'12345678',location:'Oslo, NO',summary:'Financial analysis and process documentation.',skills:'Excel, analysis',languages:'English C1',experience:[{id:'e',title:'Analyst',organization:'Example',period:'2020–2026',description:'Financial analysis and documentation.'},{id:'union',title:'Trade union representative',organization:'Union',period:'',description:'Protected optional content'}],applicationProfile:{residenceCountry:'NO',workRights:[{country:'NO',authorized:'yes',sponsorship:'no'}],relocation:'discuss',availability:'discuss',salaryMode:'discuss',futureRecruitment:'no',genderDisclosure:'decline',reviewedAt:now},preferences:{...app.emptyProfile.preferences,roles:'Controller',minMatchScore:0},onboarding:{...app.setup.defaultOnboarding(),completedAt:now,time:'09:00',timeZone:'Europe/Oslo',mode:'automatic',dailyLimit:1,portalStepReviewed:true,excludedExperienceIds:['union']}});
function save(p=profile,id='owner'){db.prepare('INSERT OR REPLACE INTO profiles VALUES (?,?,?)').run(id,JSON.stringify(p),now);}save();
const req=(body,origin='https://app.test')=>new Request('https://app.test/api/agent',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)});
const originalSkills='Excel, analysis\nTRADE UNION REPRESENTATION\nPrivate union role';const cvProfile={...profile,skills:originalSkills,onboarding:{...profile.onboarding,applicationSkills:'Excel, analysis'}};assert.equal(app.setup.sendingProfile(cvProfile).skills,'Excel, analysis','external CV uses the explicitly chosen skills');assert.equal(cvProfile.skills,originalSkills,'the original private profile is preserved');assert.equal(app.setup.sendingProfile(profile).skills,profile.skills,'old profiles retain their skills without an override');assert.equal(app.setup.onboardingSchema.parse(cvProfile.onboarding).applicationSkills,'Excel, analysis');
assert.equal(app.setup.onboardingMissing(profile).length,0);assert.equal(app.setup.sendingProfile(profile).experience.length,1);assert.equal(app.setup.defaultOnboarding(profile).excludedExperienceIds.includes('union'),true);assert.equal(app.setup.onboardingSchema.safeParse({time:'29:00'}).success,false);assert.equal(app.setup.onboardingSchema.safeParse({timeZone:'Not/AZone'}).success,false);
assert.equal(app.queue.nextAgentTime({...profile.onboarding,time:'02:30',timeZone:'Europe/Oslo'},new Date('2026-03-28T23:30:00Z')),'2026-03-29T01:00:00.000Z','missing spring time runs at the next valid local minute');
assert.equal(app.queue.nextAgentTime({...profile.onboarding,time:'02:30',timeZone:'Europe/Oslo'},new Date('2026-10-24T22:00:00Z')),'2026-10-25T00:30:00.000Z','autumn schedule uses the first occurrence');
assert.equal(app.queue.nextAgentTime({...profile.onboarding,time:'09:00',timeZone:'Asia/Singapore'},new Date('2026-11-25T00:00:00Z')),'2026-11-25T01:00:00.000Z');
assert.equal(app.queue.nextAgentTime({...profile.onboarding,time:'09:00',timeZone:'America/New_York'},new Date('2026-11-25T15:00:00Z'),false),'2026-11-26T14:00:00.000Z');
assert.equal(app.queue.nextApplicationCheck('2026-12-03T00:35:00+01:00',Date.parse('2026-12-03T00:45:00+01:00')),'2026-12-03T00:00:00.000Z','a due queue item is shown at the next actual half-hour tick');
assert.equal(app.queue.nextApplicationCheck('2026-12-03T01:35:00+01:00',Date.parse('2026-12-03T01:31:00+01:00')),'2026-12-03T01:00:00.000Z','five-minute retry eligibility does not look like a scheduled tick');
assert.deepEqual(app.setup.scheduleClock('Europe/Warsaw',new Date('2026-10-25T00:30:00Z')),app.setup.scheduleClock('Europe/Warsaw',new Date('2026-10-25T01:30:00Z')),'repeated DST hour shares one local day');
assert.equal((await app.route.POST(req({action:'activate',confirm:false}))).status,400);assert.equal((await app.route.POST(req({action:'activate',confirm:true},'https://evil.test'))).status,403);assert.equal((await app.route.POST(req({action:'activate',confirm:true}))).status,400,'automatic mode requires the new explicit authorization');assert.equal((await app.route.POST(req({action:'activate',confirm:true,authorizeAutomatic:true}))).status,200);assert.equal((await app.agent.agentStatus('owner')).enabled,true);
globalThis.__testEnv.APPLICATION_SCHEDULE_ENABLED='false';assert.equal((await app.agent.agentStatus('owner')).schedulePaused,true);assert.equal((await app.agent.runAgentForOwner('owner',new Date(now))).reason,'schedule_paused');assert.equal((await app.route.POST(req({action:'activate',confirm:true}))).status,503);globalThis.__testEnv.APPLICATION_SCHEDULE_ENABLED='true';
globalThis.__testEnv.APPLICATION_SENDING_ENABLED='false';assert.equal((await app.agent.agentStatus('owner')).automaticPaused,true);assert.equal((await app.agent.runAgentForOwner('owner',new Date(now))).reason,'automatic_paused');assert.equal((await app.route.POST(req({action:'activate',confirm:true}))).status,503);globalThis.__testEnv.APPLICATION_SENDING_ENABLED='true';
db.prepare("UPDATE sync_state SET data=json_remove(data,'$.automaticConsentVersion') WHERE id='agent:mandate:owner'").run();
assert.equal((await app.agent.runAgentForOwner('owner',new Date(now))).reason,'profile_changed','old automatic mandates cannot send when the feature goes live');
await app.agent.activateAgent('owner',true,true);
save({...profile,name:'Changed'});assert.equal((await app.agent.agentStatus('owner')).needsReview,true);assert.equal((await app.agent.runAgentForOwner('owner',new Date(now))).reason,'profile_changed');save();await app.agent.activateAgent('owner',true,true);
save(profile,'other');globalThis.__testUser={userId:'other'};assert.equal((await(await app.route.GET()).json()).enabled,false,'mandates are owner isolated');globalThis.__testUser={userId:'owner'};
function job(id,slug='good',extra={}){const j={id,title:'Controller',company:'Example',location:'Oslo, NO',workLocations:[{country:'NO'}],content:'Controller working with financial analysis, Excel and process documentation.',url:'https://employer.recruitee.com/o/'+slug,source:'manual',createdAt:now,...extra};db.prepare('INSERT OR REPLACE INTO jobs VALUES (?,?,?,?)').run(id,'owner',JSON.stringify(j),id==='legal'?'2026-11-23T10:00:00Z':now);return j;}
job('legal','legal');job('good');let posts=0,ai=0,gets=0,revokeAt=0,timeout=false;const original=globalThis.fetch;globalThis.fetch=async(url,options={})=>{if(String(url).includes('openai.com')){ai++;throw Error('Paid AI must never run');}if(String(url).endsWith('/candidates')){posts++;assert.ok(!options.body.get('candidate[cover_letter]').includes('Trade union'));if(timeout)throw Error('unknown outcome');return Response.json({candidate:{id:posts}},{status:201});}gets++;if(revokeAt===gets)await app.agent.pauseAgent('owner');const legal=String(url).includes('/legal');return Response.json({offer:{slug:legal?'legal':'good',title:'Controller',company_name:'Example',status:'published',open_questions:legal?[{id:1,body:'Accept new employer terms?',kind:'legal',required:true}]:[]}});};
assert.equal((await app.agent.runAgentForOwner('owner',new Date('2026-11-23T07:55:00Z'))).reason,'not_due');assert.equal(posts,0);
let result=await app.agent.runAgentForOwner('owner',new Date(now));assert.equal(result.submitted,1,JSON.stringify(result));assert.equal(result.needsInfo+result.ready,1,'one unknown legal question does not block the next candidate');assert.equal(result.ready,1,'a legal question is handed to the candidate as ready to finish, not a dead end');assert.equal(posts,1);assert.equal(ai,0);assert.equal((await app.agent.runAgentForOwner('owner',new Date(now))).reason,'daily_limit');assert.equal(posts,1,'same-day repeated ticks never duplicate sending');
const legalNotice=(await app.agent.agentStatus('owner')).lastRun.items.find(item=>item.jobId==='legal');
assert.match(legalNotice.reason,/Bekreft samtykket.*Accept new employer terms/);
const manual=job('direct-without-ai');
const directResult=await app.quickApply('owner',manual.id,await app.approvalHash(manual,profile));
assert.equal(directResult.submission?.status,'submitted');
assert.equal(posts,2);
assert.equal(ai,0,'direct application creates a factual draft without an AI request');
// Unknown delivery consumes the limit and cannot be retried on the following day.
db.prepare('DELETE FROM jobs').run();job('uncertain');timeout=true;result=await app.agent.runAgentForOwner('owner',new Date('2026-11-24T09:00:00Z'));assert.equal(result.processed,1);const count=posts;await app.agent.runAgentForOwner('owner',new Date('2026-11-25T09:00:00Z'));assert.equal(posts,count);
// A reported manual submission is not a provider receipt and is never resent.
db.prepare('DELETE FROM jobs').run();const reported=job('reported');const session={id:'reported-session',jobId:'reported',status:'reported',target:reported.url,documents:[],createdAt:now,expiresAt:now,reportedAt:now};db.prepare('INSERT INTO portal_sessions VALUES (?,?,?,?,?)').run(session.id,'owner',reported.id,JSON.stringify(session),now);for(let i=0;i<101;i++){const closed={...session,id:'newer-'+i,jobId:'unrelated-'+i,status:'closed',createdAt:'2026-11-24T12:00:00Z'};db.prepare('INSERT INTO portal_sessions VALUES (?,?,?,?,?)').run(closed.id,'owner',closed.jobId,JSON.stringify(closed),closed.createdAt);} const direct=await app.quickApply('owner','reported',await app.approvalHash(reported,profile));assert.match(direct.message,/allerede registrert/);assert.equal(posts,count);
// Revocation while a remote form is being inspected stops the final transmission.
db.prepare('DELETE FROM jobs').run();job('revoked');timeout=false;revokeAt=gets+3;await app.agent.activateAgent('owner',true,true);await app.agent.runAgentForOwner('owner',new Date('2026-11-26T09:00:00Z'));await app.agent.runAgentForOwner('owner',new Date('2026-11-26T09:00:00Z'));assert.equal(posts,count,'revoked mandate cannot send after preparation');
const needingSponsor={...profile,preferences:{...profile.preferences,geography:{...profile.preferences.geography,countries:['PL']}},applicationProfile:{...profile.applicationProfile,workRights:[{country:'PL',authorized:'no',sponsorship:'yes'}]}};const pl={...reported,location:'Warsaw, PL',workLocations:[{country:'PL'}]};assert.equal(app.setup.automaticJobBlock(needingSponsor,pl),null,'employer silence does not override the candidate’s factual answers');assert.match(app.setup.automaticJobBlock(needingSponsor,{...pl,content:'We do not offer visa sponsorship.'}),/ikke nødvendig sponsing/);assert.equal(app.setup.automaticJobBlock(needingSponsor,{...pl,content:'We provide visa sponsorship for this role.'}),null);
assert.equal(app.setup.automaticJobBlock(needingSponsor,{...pl,content:'Do not hesitate to ask us about visa sponsorship.'}),null);
const requiresUsWorkRights='Applicants must be currently authorized to work in the United States without the need for visa sponsorship now or in the future.';
assert.equal(app.setup.sponsorshipStatus({...pl,content:requiresUsWorkRights}),'unavailable');

const multination={...pl,workLocations:[{country:'PL',city:'Warsaw'},{country:'DE',city:'Berlin'}]};
const sponsorQuestion='Will you now or in the future require visa sponsorship?';
assert.equal(app.setup.automaticJobBlock(needingSponsor,multination),null,'the advertised country matching job preferences is selected');
assert.equal(app.applicationReadiness(needingSponsor,multination).ready,true);
assert.equal(app.savedApplicationAnswer(needingSponsor,multination,sponsorQuestion),true);
assert.equal(app.savedApplicationAnswer(needingSponsor,multination,'Are you authorized to work in Germany?'),undefined,'a country excluded by the candidate is never substituted');
const twoCountries={...needingSponsor,preferences:{...needingSponsor.preferences,geography:{...needingSponsor.preferences.geography,countries:['PL','DE']}},applicationProfile:{...needingSponsor.applicationProfile,workRights:[...needingSponsor.applicationProfile.workRights,{country:'DE',authorized:'no',sponsorship:'yes'}]}};
assert.equal(app.setup.automaticJobBlock(twoCountries,multination),null);
assert.equal(app.savedApplicationAnswer(twoCountries,multination,sponsorQuestion),true,'identical saved answers cover multiple eligible countries');
const different={...twoCountries,applicationProfile:{...twoCountries.applicationProfile,workRights:[twoCountries.applicationProfile.workRights[0],{country:'DE',authorized:'yes',sponsorship:'no'}]}};
assert.match(app.setup.automaticJobBlock(different,multination),/arbeidsland.*ulike/);
assert.equal(app.savedApplicationAnswer(different,multination,sponsorQuestion),undefined);
assert.equal(app.savedApplicationAnswer(different,multination,'Are you authorized to work in Germany?'),true);

// Definite provider rejections still consume an actual daily dispatch attempt.
save();await app.agent.activateAgent('owner',true,true);db.prepare('DELETE FROM jobs').run();for(let i=0;i<8;i++)job('reject-'+i);
let rejectedPosts=0;globalThis.fetch=async(url,options={})=>{if(String(url).endsWith('/candidates')){rejectedPosts++;return Response.json({error:'invalid'},{status:422});}return Response.json({offer:{slug:'good',title:'Controller',company_name:'Example',status:'published',open_questions:[]}});};
result=await app.agent.runAgentForOwner('owner',new Date('2026-11-27T09:00:00Z'));assert.equal(rejectedPosts,1,'limit 1 permits one provider POST, including a rejection');assert.equal(result.needsInfo,1);assert.equal((await app.agent.runAgentForOwner('owner',new Date('2026-11-27T09:00:00Z'))).reason,'daily_limit');assert.equal(rejectedPosts,1);
// An active older match remains eligible behind more than a page of expired ads.
db.prepare('DELETE FROM jobs').run();job('older-active');for(let i=0;i<501;i++)job('expired-'+i,'good',{createdAt:'2026-11-25T12:00:00Z',expires:'2020-01-01T00:00:00Z'});db.prepare("UPDATE jobs SET created_at='2026-11-25T12:00:00Z' WHERE id LIKE 'expired-%'").run();
globalThis.fetch=async(url,options={})=>{if(String(url).endsWith('/candidates')){rejectedPosts++;return Response.json({candidate:{id:rejectedPosts}},{status:201});}return Response.json({offer:{slug:'good',title:'Controller',company_name:'Example',status:'published',open_questions:[]}});};
result=await app.agent.runAgentForOwner('owner',new Date('2026-11-28T09:00:00Z'));assert.equal(result.submitted,1,'expiry filtering happens before candidate selection');
// Seventy-five paused profiles consume no slots, and due users past one batch
// stay due for the next tick rather than waiting behind already-visited users.
await app.agent.pauseAgent('owner');db.prepare('DELETE FROM jobs').run();for(let i=0;i<75;i++)save(profile,'paused-'+String(i).padStart(3,'0'));for(let i=0;i<55;i++){const id='due-'+String(i).padStart(3,'0');save(profile,id);await app.agent.activateAgent(id,true,true);}
const firstBatch=await app.agent.runApplicationAgents(new Date('2026-11-30T12:00:00Z'));assert.equal(firstBatch.profiles,50);assert.equal(firstBatch.pending,5);const secondBatch=await app.agent.runApplicationAgents(new Date('2026-11-30T12:01:00Z'));assert.equal(secondBatch.profiles,5);assert.equal(secondBatch.pending,0);assert.equal(db.prepare("SELECT count(*) AS n FROM agent_queue WHERE owner_id LIKE 'paused-%'").get().n,0);
// Unchanged blocked candidates do not restart at midnight or consume the
// preparation quota before an older compatible posting can be reached.
const triageProfile={...profile,onboarding:{...profile.onboarding,time:'00:00',timeZone:'UTC'}};save(triageProfile);await app.agent.activateAgent('owner',true,true);db.prepare('DELETE FROM jobs').run();
job('triage-supported');db.prepare("UPDATE jobs SET created_at='2026-11-01T00:00:00Z' WHERE id='triage-supported'").run();for(let i=0;i<250;i++){job('triage-blocked-'+String(i).padStart(3,'0'),'good',{url:'https://employer.webcruiter.com/jobs/'+i});db.prepare("UPDATE jobs SET created_at='2026-12-01T00:00:00Z' WHERE id=?").run('triage-blocked-'+String(i).padStart(3,'0'));}
const triageStart=new Date('2026-12-02T12:00:00Z');
const firstTriage=await app.agent.runAgentForOwner('owner',triageStart);
assert.equal(firstTriage.submitted,1,'a compatible posting is reached on the first tick behind an entire page of newer unsupported postings');
assert.equal((await app.agent.agentStatus('owner')).lastRun.items[0].jobId,'triage-supported');
const afterMidnight=new Date('2026-12-03T12:00:00Z');
await app.agent.runAgentForOwner('owner',afterMidnight);
const dayTwo=(await app.agent.agentStatus('owner')).lastRun.items;
assert.ok(dayTwo.every(i=>i.jobId.startsWith('triage-blocked-')),'an earlier receipt keeps the job out of later runs');
await app.agent.runAgentForOwner('owner',new Date('2026-12-04T12:00:00Z'));
assert.ok(!(await app.agent.agentStatus('owner')).lastRun.items.some(i=>dayTwo.some(old=>old.jobId===i.jobId&&old.status!=='waiting')),'blocked and handed-over decisions survive midnight; only jobs Hirlo deferred are revisited');
assert.ok(db.prepare("SELECT count(*) AS n FROM applications WHERE job_id LIKE 'triage-blocked-%'").get().n<=3*profile.onboarding.dailyLimit,'portals without a usable route never exceed the daily volume, so the monthly preparation allowance is not exhausted');
await app.agent.pauseAgent('owner');db.prepare('DELETE FROM jobs').run();
// A worker using an old profile cannot overwrite a newer activation's schedule.
const raceOwner='race-owner',raceOld={...profile,onboarding:{...profile.onboarding,time:'00:00',timeZone:'UTC'}},raceNew={...profile,onboarding:{...profile.onboarding,time:'23:59',timeZone:'UTC'}};save(raceOld,raceOwner);await app.agent.activateAgent(raceOwner,true,true);
let startedSearch,releaseSearch;const reached=new Promise(r=>startedSearch=r),gate=new Promise(r=>releaseSearch=r);globalThis.__agentSearch=async owner=>{if(owner===raceOwner){startedSearch();await gate;}return {partial:false}};
const running=app.agent.runApplicationAgents(new Date());await reached;save(raceNew,raceOwner);await app.agent.activateAgent(raceOwner,true,true);const newDue=db.prepare('SELECT due_at FROM agent_queue WHERE owner_id=?').get(raceOwner).due_at;releaseSearch();await running;assert.equal(db.prepare('SELECT due_at FROM agent_queue WHERE owner_id=?').get(raceOwner).due_at,newDue,'old lease cannot overwrite reactivated schedule');delete globalThis.__agentSearch;
// With the production release flag off, a cloud tick may prepare private
// drafts but cannot visit/dispatch any of the many due automatic mandates.
const safeOwner='safe-drafts-owner',safeProfile={...profile,onboarding:{...profile.onboarding,mode:'drafts',time:'00:00',timeZone:'UTC'}};save(safeProfile,safeOwner);globalThis.__testEnv.APPLICATION_SENDING_ENABLED='false';await app.agent.activateAgent(safeOwner,true,true);const safeJob=job('safe-draft-job');db.prepare('UPDATE jobs SET owner_id=? WHERE id=?').run(safeOwner,safeJob.id);const providerPostsBeforeSafeTick=rejectedPosts;const safeTick=await app.agent.runApplicationAgents(new Date('2026-12-05T12:00:00Z'));assert.equal(safeTick.profiles,1,'automatic mandates are excluded while sending is gated');assert.equal(rejectedPosts,providerPostsBeforeSafeTick);assert.equal(db.prepare('SELECT count(*) AS n FROM applications WHERE owner_id=?').get(safeOwner).n,1,'draft mode remains available without employer transmission');globalThis.__testEnv.APPLICATION_SENDING_ENABLED='true';
console.log('PASS: rejected-attempt budget, old manual history, active ads behind expired pages, and 55 due users processed fairly without paused-profile starvation.');
const retryOwner='retry-source-owner';
save(safeProfile,retryOwner);
await app.agent.activateAgent(retryOwner,true);
const originalFingerprint=await app.agent.agentFingerprint(safeProfile);
const displayProfile=app.profileSchema.parse({...safeProfile,cvLanguage:'en'});
assert.equal(await app.agent.agentFingerprint(displayProfile),originalFingerprint,'the private CV display language preserves the existing mandate');
assert.equal(await app.approvalHash(safeJob,displayProfile),await app.approvalHash(safeJob,safeProfile),'the private CV display language does not change the application payload');
save(displayProfile,retryOwner);
const queuedRetry=await app.agent.agentStatus(retryOwner);
assert.equal(queuedRetry.enabled,true);
assert.ok(queuedRetry.nextRunAt);
let sourceCalls=0;
globalThis.__agentSearch=async()=>{if(++sourceCalls===1)throw new Error('Search already running');return {partial:false};};
const firstAttempt=await app.agent.runAgentForOwner(retryOwner,new Date());
assert.equal(firstAttempt.continue,true,'a temporarily busy search remains queued');
assert.equal((await app.agent.agentStatus(retryOwner)).lastRun.searchPending,true);
mock.timers.tick(360000);
await app.agent.runAgentForOwner(retryOwner,new Date());
assert.equal(sourceCalls,2,'the next eligible batch retries the search');
assert.equal((await app.agent.agentStatus(retryOwner)).lastRun.searchPending,false);
delete globalThis.__agentSearch;
await app.agent.pauseAgent(retryOwner);
await app.agent.pauseAgent(safeOwner);

// Exercise the production scheduler branch with an already-running search and
// a later search batch publishing another job. The transport remains synthetic.
const schedulerOwner='scheduled-synthetic';
const monitoredProfile={...triageProfile,preferences:{...triageProfile.preferences,monitoring:true},onboarding:{...triageProfile.onboarding,dailyLimit:2}};
save(monitoredProfile,schedulerOwner);
await app.agent.activateAgent(schedulerOwner,true,true);
db.prepare("DELETE FROM agent_queue WHERE owner_id<>?").run(schedulerOwner);
db.prepare("DELETE FROM sync_state WHERE id LIKE 'agent:mandate:due-%'").run();
const scheduledAt=new Date('2026-12-06T12:00:00Z');
const savedMatch=id=>{
 const value=job(id);
 db.prepare('UPDATE jobs SET owner_id=? WHERE id=?').run(schedulerOwner,value.id);
};
savedMatch('scheduled-existing-match');
globalThis.__agentSearch=()=>{throw Error('The separately scheduled send must not run a live search.');};
const postsBeforeScheduled=rejectedPosts;
assert.equal((await app.agent.runApplicationAgents(scheduledAt,8000,true)).processed,1);
assert.equal(rejectedPosts,postsBeforeScheduled+1,'saved match reaches the provider while source search is pending');
assert.equal((await app.agent.agentStatus(schedulerOwner)).lastRun.searchPending,true);
savedMatch('scheduled-new-match');
db.prepare('INSERT INTO sync_state VALUES (?,?)').run('search:'+schedulerOwner,JSON.stringify({lastRunAt:'2026-12-06T12:05:00Z'}));
assert.equal((await app.agent.runApplicationAgents(new Date('2026-12-06T12:30:00Z'),8000,true)).processed,1);
assert.equal(rejectedPosts,postsBeforeScheduled+2,'the next application tick sees new matches from a completed source batch');
assert.equal((await app.agent.agentStatus(schedulerOwner)).lastRun.items.filter(i=>i.status==='submitted').length,2);
await app.agent.runApplicationAgents(new Date('2026-12-06T13:00:00Z'),8000,true);
assert.equal(rejectedPosts,postsBeforeScheduled+2,'later ticks cannot send either receipt twice');
await app.agent.pauseAgent(schedulerOwner);
const retryBeforeSendOwner='scheduled-pre-dispatch-retry';
save(monitoredProfile,retryBeforeSendOwner);
await app.agent.activateAgent(retryBeforeSendOwner,true,true);
const recoverable=job('scheduled-pre-dispatch-job');
db.prepare('UPDATE jobs SET owner_id=? WHERE id=?').run(retryBeforeSendOwner,recoverable.id);
db.prepare('INSERT INTO sync_state VALUES (?,?)').run('search:'+retryBeforeSendOwner,JSON.stringify({lastRunAt:'2026-12-07T11:55:00Z'}));
const healthyProvider=globalThis.fetch;
let reads=0;
globalThis.fetch=async(url,options)=>{
 if(!String(url).endsWith('/candidates')&&++reads===1)return Response.json({error:'Temporary provider error'},{status:503});
 return healthyProvider(url,options);
};
const postCountBeforeRecovery=rejectedPosts;
await app.agent.runApplicationAgents(new Date('2026-12-07T12:00:00Z'),8000,true);
assert.equal(rejectedPosts,postCountBeforeRecovery,'a failed form read made no submission attempt');
assert.equal(db.prepare('SELECT due_at FROM agent_queue WHERE owner_id=?').get(retryBeforeSendOwner).due_at,'2026-12-07T13:00:00.000Z','a confirmed failure before sending has a same-day retry');
assert.equal((await app.agent.runApplicationAgents(new Date('2026-12-07T12:30:00Z'),8000,true)).processed,0);
await app.agent.runApplicationAgents(new Date('2026-12-07T13:00:00Z'),8000,true);
assert.equal(rejectedPosts,postCountBeforeRecovery+1,'the later tick retries and receives a synthetic receipt');
await app.agent.pauseAgent(retryBeforeSendOwner);
delete globalThis.__agentSearch;

// Recover a persisted same-day stop with the already approved current profile.
const recoveryOwner='stale-template-owner',recoveryAt=new Date('2026-12-08T12:00:00Z');
const recoveryProfile={...monitoredProfile,onboarding:{...monitoredProfile.onboarding,dailyLimit:1}};
const previousProfile={...monitoredProfile,summary:'Earlier synthetic CV'};
save(recoveryProfile,recoveryOwner);
await app.agent.activateAgent(recoveryOwner,true,true);
const seedDraft=(value,overrides={})=>{
 db.prepare('UPDATE jobs SET owner_id=? WHERE id=?').run(recoveryOwner,value.id);
 const draft={...app.agent.templateApplication(previousProfile,value),profile:previousProfile,
  id:recoveryOwner+':'+value.id,jobId:value.id,status:'draft',approvedAt:null,
  updatedAt:now,language:previousProfile.onboarding.letterLanguage,...overrides};
 db.prepare('INSERT INTO applications VALUES (?,?,?,?,?)').run(draft.id,recoveryOwner,value.id,JSON.stringify(draft),now);
 return draft;
};
const pristine=job('stale-template'),edited=job('stale-user-edited'),prepared=job('stale-prepared');
for(let index=0;index<250;index++){
 const fresh=job('fresh-before-retry-'+index);
 db.prepare('UPDATE jobs SET owner_id=?,created_at=? WHERE id=?').run(recoveryOwner,'2026-12-08T10:00:00Z',fresh.id);
}
seedDraft(pristine);
const userDraft=seedDraft(edited,{letter:'A letter written by the candidate.',answers:[]});
const preparedDraft=seedDraft(prepared);
db.prepare('INSERT INTO submissions (id,owner_id,job_id,application_id,status,data,updated_at) VALUES (?,?,?,?,?,?,?)')
 .run('stale-ready-packet',recoveryOwner,prepared.id,preparedDraft.id,'ready','{}',now);
const priorItems=[pristine,edited,prepared].map(j=>({jobId:j.id,title:j.title,company:j.company,status:'needs_info',
 message:'CV-profilen er endret etter utkastet. Kontroller søknaden før innsending.'}));
db.prepare('INSERT INTO sync_state VALUES (?,?)').run('agent:run:'+recoveryOwner+':2026-12-08',JSON.stringify({
 day:'2026-12-08',startedAt:now,updatedAt:now,routeScope:'portal-v5:direct',searchCheckedAt:now,
 scan:{createdAt:'2000-01-01',id:'older',direct:0},items:priorItems
}));
db.prepare('INSERT INTO sync_state VALUES (?,?)').run('search:'+recoveryOwner,JSON.stringify({lastRunAt:now}));
const fingerprint=await app.agent.agentFingerprint(recoveryProfile);
const serialized=JSON.stringify(['confirmed-delivery-v4-candidate-help',pristine.title,pristine.company,pristine.content,pristine.url,pristine.applicationUrl,pristine.expires,pristine.workLocations]);
const jobHash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(serialized))).toString('hex');
db.prepare('INSERT INTO sync_state VALUES (?,?)').run('agent:job:'+recoveryOwner+':'+pristine.id,JSON.stringify({fingerprint,jobHash,status:'needs_info'}));
const currentDraft=id=>JSON.parse(db.prepare('SELECT data FROM applications WHERE owner_id=? AND job_id=?').get(recoveryOwner,id).data);
const recoveryPosts=rejectedPosts;
const recovered=await app.agent.runAgentForOwner(recoveryOwner,recoveryAt,8000,true);
assert.equal(recovered.submitted,1);
assert.equal(rejectedPosts,recoveryPosts+1);
assert.equal(currentDraft(pristine.id).profile.summary,recoveryProfile.summary,'a due recovery stays first behind a page of new matches');
assert.match(currentDraft(pristine.id).letter,/financial analysis and documentation/i);
assert.deepEqual(currentDraft(edited.id),userDraft);
assert.deepEqual(currentDraft(prepared.id),preparedDraft);
await app.agent.pauseAgent(recoveryOwner);

// A stale-profile stop from an earlier day is not stuck behind its persisted decision.
const carryOwner='stale-carry-owner',carryAt=new Date('2026-12-08T12:30:00Z');
save(monitoredProfile,carryOwner);
await app.agent.activateAgent(carryOwner,true,true);
const carryDraft=(value,overrides={})=>{
 db.prepare('UPDATE jobs SET owner_id=? WHERE id=?').run(carryOwner,value.id);
 const draft={...app.agent.templateApplication(previousProfile,value),profile:previousProfile,
  id:carryOwner+':'+value.id,jobId:value.id,status:'draft',approvedAt:null,
  updatedAt:now,language:previousProfile.onboarding.letterLanguage,...overrides};
 db.prepare('INSERT INTO applications VALUES (?,?,?,?,?)').run(draft.id,carryOwner,value.id,JSON.stringify(draft),now);
 return draft;
};
const carried=job('carry-template'),carriedEdited=job('carry-user-edited');
carryDraft(carried);
const carriedUserDraft=carryDraft(carriedEdited,{letter:'A letter written by the candidate.',answers:[]});
const carryFingerprint=await app.agent.agentFingerprint(monitoredProfile);
const carryHash=async value=>Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(['confirmed-delivery-v4-candidate-help',value.title,value.company,value.content,value.url,value.applicationUrl,value.expires,value.workLocations])))).toString('hex');
// Yesterday's run holds the stop; today's run does not exist yet.
db.prepare('INSERT INTO sync_state VALUES (?,?)').run('agent:run:'+carryOwner+':2026-12-07',JSON.stringify({
 day:'2026-12-07',startedAt:now,updatedAt:now,routeScope:'portal-v5:direct',searchCheckedAt:now,
 items:[carried,carriedEdited].map(j=>({jobId:j.id,title:j.title,company:j.company,status:'needs_info',message:'CV-profilen er endret etter utkastet. Kontroller søknaden før innsending.'}))
}));
for(const value of [carried,carriedEdited])db.prepare('INSERT INTO sync_state VALUES (?,?)').run('agent:job:'+carryOwner+':'+value.id,JSON.stringify({fingerprint:carryFingerprint,jobHash:await carryHash(value),status:'needs_info'}));
db.prepare('INSERT INTO sync_state VALUES (?,?)').run('search:'+carryOwner,JSON.stringify({lastRunAt:now}));
const carryDraftNow=id=>JSON.parse(db.prepare('SELECT data FROM applications WHERE owner_id=? AND job_id=?').get(carryOwner,id).data);
const carryPosts=rejectedPosts;
const carriedResult=await app.agent.runAgentForOwner(carryOwner,carryAt,8000,true);
assert.equal(carriedResult.submitted,1,'a pristine template stopped on an earlier day is refreshed and sent: '+JSON.stringify(carriedResult));
assert.equal(rejectedPosts,carryPosts+1);
assert.deepEqual(carryDraftNow(carriedEdited.id),carriedUserDraft,'candidate-written text is never overwritten');
const editedItem=(await app.agent.agentStatus(carryOwner)).lastRun.items.find(i=>i.jobId===carriedEdited.id);
assert.equal(editedItem.status,'needs_info');
assert.match(editedItem.message,/lagre utkastet/,'the candidate gets a concrete next step');
// One recheck only: later ticks do not keep reprocessing the same edited draft.
const recheckRuns=JSON.parse(db.prepare('SELECT data FROM sync_state WHERE id=?').get('agent:run:'+carryOwner+':2026-12-08').data);
db.prepare('DELETE FROM sync_state WHERE id=?').run('agent:run:'+carryOwner+':2026-12-08');
const nextDay=await app.agent.runAgentForOwner(carryOwner,new Date('2026-12-09T12:30:00Z'),8000,true);
assert.equal(nextDay.processed,0,'an already rechecked decision is not retried every day');
assert.equal(rejectedPosts,carryPosts+1,'no double sending across days');
assert.ok(recheckRuns.items.length>=2);
// The candidate follows the instruction and saves the draft with the current profile.
const savedByCandidate={...carriedUserDraft,profile:monitoredProfile,updatedAt:'2026-12-09T14:00:00.000Z'};
db.prepare('UPDATE applications SET data=?,updated_at=? WHERE owner_id=? AND job_id=?').run(JSON.stringify(savedByCandidate),'2026-12-09T14:00:00.000Z',carryOwner,carriedEdited.id);
const afterSave=await app.agent.runAgentForOwner(carryOwner,new Date('2026-12-10T12:30:00Z'),8000,true);
assert.equal(afterSave.submitted,1,'a draft the candidate saved after the stop is sent on the next run: '+JSON.stringify(afterSave));
assert.equal(rejectedPosts,carryPosts+2);
assert.equal(carryDraftNow(carriedEdited.id).letter,'A letter written by the candidate.','the candidate letter is what was sent');
const again=await app.agent.runAgentForOwner(carryOwner,new Date('2026-12-11T12:30:00Z'),8000,true);
assert.equal(rejectedPosts,carryPosts+2,'a delivered job is never sent twice ('+JSON.stringify(again)+')');
await app.agent.pauseAgent(carryOwner);

// "Klar – trykk send": a portal step that needs a person is handed to the candidate.
{
const readyOwner='ready-handover-owner',readyAt=new Date('2026-12-08T13:00:00Z');
save(monitoredProfile,readyOwner);
let readyBrowserStarts=0;
globalThis.__testEnv.HIRLO_BROWSER={async fetch(){readyBrowserStarts++;return new Response(null,{status:500});}};
await app.agent.activateAgent(readyOwner,true,true,true);
const own=(id,url)=>{const value=job(id,'good',{url});db.prepare('UPDATE jobs SET owner_id=? WHERE id=?').run(readyOwner,value.id);return value;};
// Hosts where Hirlo recently met a security check that only a person can pass.
db.prepare('INSERT INTO sync_state VALUES (?,?)').run('portal-candidate-step:v2:'+readyOwner+':ready-lever',JSON.stringify({until:readyAt.getTime()+86400000,message:'Fullfør sikkerhetskontrollen i vinduet nedenfor, og trykk «Ferdig – fortsett og send».'}));
db.prepare('INSERT INTO sync_state VALUES (?,?)').run('portal-candidate-step:v2:'+readyOwner+':ready-workable',JSON.stringify({until:readyAt.getTime()+86400000,message:'Arbeidsgiverens portal har blokkert Hirlos nettleserøkt. Åpne stillingen direkte hos arbeidsgiveren.'}));
const formReady=own('ready-lever','https://jobs.lever.co/example/00000000-0000-4000-8000-0000000000aa');
const employerReady=own('ready-workable','https://apply.workable.com/example/j/ABCDEF1234/');
db.prepare('INSERT INTO sync_state VALUES (?,?)').run('search:'+readyOwner,JSON.stringify({lastRunAt:readyAt.toISOString()}));
const postsBefore=rejectedPosts;
const handed=await app.agent.runAgentForOwner(readyOwner,readyAt,8000,true);
assert.equal(handed.ready,2,'both security-check portals are handed over: '+JSON.stringify(handed));
assert.equal(readyBrowserStarts,0,'no background browser session is spent on a host known to need a person');
assert.equal(rejectedPosts,postsBefore,'nothing is sent on the candidate\'s behalf');
const readyItems=(await app.agent.agentStatus(readyOwner)).lastRun.items;
const formItem=readyItems.find(i=>i.jobId===formReady.id),employerItem=readyItems.find(i=>i.jobId===employerReady.id);
assert.equal(formItem.status,'ready');assert.equal(formItem.message,app.agent.readyWithFormMessage);assert.match(formItem.reason,/sikkerhetskontrollen/);
assert.equal(employerItem.status,'ready');assert.equal(employerItem.message,app.agent.readyManualMessage,'a portal that blocks Hirlo is finished at the employer');
assert.ok(db.prepare('SELECT 1 FROM applications WHERE owner_id=? AND job_id=?').get(readyOwner,formReady.id),'the application and CV are prepared');
const notice=db.prepare("SELECT data FROM notifications WHERE owner_id=? AND json_extract(data,'$.jobId')=?").get(readyOwner,formReady.id);
assert.equal(JSON.parse(notice.data).applicationReason,formItem.reason,'the popup keeps the actual observed obstacle');assert.ok(notice,'the candidate gets a notice');assert.equal(JSON.parse(notice.data).applicationStatus,'ready');
const progress=app.applicationProgress([{jobId:formReady.id,status:'draft'}],[],[],{},[{jobId:formReady.id,applicationStatus:'ready'}]);
assert.equal(progress.phases[formReady.id],'ready');assert.equal(progress.ready,1);
const followUp=app.applicationFollowUp({job:formReady,profile:monitoredProfile,phase:'ready',message:app.agent.readyWithFormMessage,browserConnected:true});
assert.equal(followUp.action,'portal');assert.equal(followUp.title,'Klar – trykk send');
assert.equal(app.applicationFollowUp({job:employerReady,profile:monitoredProfile,phase:'ready',message:app.agent.readyManualMessage,browserConnected:true}).action,'employer');
// The handover is stable: later runs do not redo it or start a browser.
const again=await app.agent.runAgentForOwner(readyOwner,new Date('2026-12-09T13:00:00Z'),8000,true);
assert.equal(again.processed,0,'a ready application is not reprocessed: '+JSON.stringify(again));
// Once the candidate has sent it, Hirlo never touches it again.
db.prepare('INSERT INTO submissions (id,owner_id,job_id,application_id,status,data,updated_at) VALUES (?,?,?,?,?,?,?)').run('ready-sent',readyOwner,formReady.id,readyOwner+':'+formReady.id,'submitted','{}',now);
db.prepare('DELETE FROM sync_state WHERE id=?').run('agent:job:'+readyOwner+':'+formReady.id);
const afterSend=await app.agent.runAgentForOwner(readyOwner,new Date('2026-12-10T13:00:00Z'),8000,true);
assert.ok(!(await app.agent.agentStatus(readyOwner)).lastRun.items.some(i=>i.jobId===formReady.id),'a sent application is never handed over or sent again ('+JSON.stringify(afterSend)+')');
assert.equal(readyBrowserStarts,0);assert.equal(rejectedPosts,postsBefore);
// A security check for one job must never suppress another employer on the same host.
const otherEmployer=own('ready-other-employer','https://jobs.lever.co/another-employer/00000000-0000-4000-8000-0000000000bb');
db.prepare('INSERT INTO sync_state VALUES (?,?)').run('portal-candidate-step:jobs.lever.co',JSON.stringify({until:readyAt.getTime()+864000000,message:'Legacy global stop'}));
db.prepare('INSERT INTO sync_state VALUES (?,?)').run('portal-candidate-step:v2:someone-else:'+otherEmployer.id,JSON.stringify({until:readyAt.getTime()+864000000,message:'Other candidate stop'}));
await app.agent.runAgentForOwner(readyOwner,new Date('2026-12-11T13:00:00Z'),8000,true);
assert.ok(readyBrowserStarts>0,'a different employer and candidate still get their own automatic attempt');
assert.equal(rejectedPosts,postsBefore,'a failed browser inspection never sends anything');
await app.agent.pauseAgent(readyOwner);
delete globalThis.__testEnv.HIRLO_BROWSER;
db.prepare("DELETE FROM sync_state WHERE id LIKE 'portal-candidate-step:%'").run();
console.log('PASS: ready-to-send handover for security-check portals, employer fallback, no background browser or sending, stable across days, never after delivery.');
}

const capacityOwner='browser-capacity-owner';
mock.timers.setTime(Date.parse('2026-12-09T12:00:00Z'));
save(monitoredProfile,capacityOwner);
let browserStarts=0;
let exhaustedBrowserDay=false;
globalThis.__testEnv.HIRLO_BROWSER={async fetch(url,options){
 assert.equal(options.method,'POST');
 browserStarts++;
 return new Response(exhaustedBrowserDay?'Unable to create new browser: Browser time limit exceeded for today':null,{status:429,headers:{'Retry-After':'1800'}});
}};
await app.agent.activateAgent(capacityOwner,true,true,true);
const capacityJob=(id,url)=>{
 const value=job(id,'good',url?{url}:{});
 db.prepare('UPDATE jobs SET owner_id=? WHERE id=?').run(capacityOwner,value.id);
};
capacityJob('capacity-guest-one','https://jobs.lever.co/example/00000000-0000-4000-8000-000000000001');
capacityJob('capacity-guest-two','https://jobs.lever.co/example/00000000-0000-4000-8000-000000000002');
const firstCapacityRun=await app.agent.runAgentForOwner(capacityOwner,new Date(),8000,true);
assert.equal(firstCapacityRun.nextRetryAt,'2026-12-09T12:30:00.000Z');
assert.equal(browserStarts,1,'a rejected browser start defers all further browser starts until the retry time');
const browserBudget=db.prepare("SELECT json_extract(data,'$.used') AS used FROM sync_state WHERE id LIKE ?").get('browser-budget:'+capacityOwner+':%');
assert.equal(browserBudget.used,0,'a rejected start does not consume a browser reservation');
assert.equal((await app.agent.agentStatus(capacityOwner)).lastRun.items.filter(i=>i.status==='waiting').length,2);
const queuedNotices=db.prepare("SELECT count(*) AS n FROM notifications WHERE owner_id=? AND json_extract(data,'$.applicationStatus')='queued'").get(capacityOwner);
assert.equal(queuedNotices.n,2);
capacityJob('capacity-direct');
db.prepare('INSERT INTO sync_state VALUES (?,?)').run('search:'+capacityOwner,JSON.stringify({lastRunAt:new Date().toISOString()}));
assert.equal((await app.agent.runAgentForOwner(capacityOwner,new Date(),8000,true)).submitted,1,'direct sending continues during the browser cooldown');
assert.equal(browserStarts,1);
mock.timers.tick(30*60*1000);
await app.agent.runAgentForOwner(capacityOwner,new Date(),8000,true);
assert.equal(browserStarts,2,'the browser is retried after the provider wait');
exhaustedBrowserDay=true;
mock.timers.tick(30*60*1000);
const dayLimitRun=await app.agent.runAgentForOwner(capacityOwner,new Date(),8000,true);
assert.equal(browserStarts,3);
assert.equal(dayLimitRun.nextRetryAt,'2026-12-10T00:00:00.000Z','a confirmed daily quota waits until the provider resets it');
assert.match((await app.agent.agentStatus(capacityOwner)).lastRun.items.find(i=>i.status==='waiting').message,/dagsgrense/);
mock.timers.tick(30*60*1000);
await app.agent.runAgentForOwner(capacityOwner,new Date(),8000,true);
assert.equal(browserStarts,3,'a known daily quota prevents more launches until reset');
delete globalThis.__testEnv.HIRLO_BROWSER;
console.log('PASS: stale template recovery with one receipt, manual draft and prepared packet protection, and isolated browser capacity retries.');

globalThis.fetch=original;console.log('PASS: persisted owner-scoped mandates, complete onboarding, time zones/DST, profile-change invalidation, free factual templates, scoped CV content, required-term queues, daily limits, no duplicate or unknown retries, manual-send protection, late revocation, explicit sponsorship checks, and retry after a busy search.');

// Existing same-day stops from the deployed version are revisited once for handover.
{
 const legacyOwner='legacy-handover-owner',at=new Date('2026-12-12T13:00:00Z');
 save(monitoredProfile,legacyOwner);await app.agent.activateAgent(legacyOwner,true,true);
 const legacy=job('legacy-legal','legal');db.prepare('UPDATE jobs SET owner_id=? WHERE id=?').run(legacyOwner,legacy.id);
 const {createHash}=await import('node:crypto');
 const fingerprint=await app.agent.agentFingerprint(monitoredProfile);
 const jobHash=createHash('sha256').update(JSON.stringify(['confirmed-delivery-v3',legacy.title,legacy.company,legacy.content,legacy.url,legacy.applicationUrl,legacy.expires,legacy.workLocations])).digest('hex');
 db.prepare('INSERT INTO sync_state VALUES (?,?)').run('agent:job:'+legacyOwner+':'+legacy.id,JSON.stringify({fingerprint,jobHash,status:'needs_info',retryAfter:'2026-12-13T13:00:00Z'}));
 db.prepare('INSERT INTO sync_state VALUES (?,?)').run('agent:run:'+legacyOwner+':2026-12-12',JSON.stringify({day:'2026-12-12',startedAt:at.toISOString(),updatedAt:at.toISOString(),items:[{jobId:legacy.id,title:legacy.title,company:legacy.company,status:'needs_info',message:'Arbeidsgiveren krever nye svar eller et konkret samtykke.',retryAfter:'2026-12-13T13:00:00Z'}]}));
 db.prepare('INSERT INTO sync_state VALUES (?,?)').run('search:'+legacyOwner,JSON.stringify({lastRunAt:at.toISOString()}));
 globalThis.fetch=async(url,options={})=>{assert.equal(options.method||'GET','GET');return Response.json({offer:{slug:'legal',title:'Controller',company_name:'Example',status:'published',open_questions:[{id:1,body:'Accept new employer terms?',kind:'legal',required:true}]}});};
 const upgraded=await app.agent.runAgentForOwner(legacyOwner,at,8000,true);
 assert.equal(upgraded.ready,1,'an existing consent stop becomes a candidate handover on the next tick');
 const again=await app.agent.runAgentForOwner(legacyOwner,new Date(at.getTime()+1800000),8000,true);
 assert.equal(again.processed,0,'the upgrade does not repeatedly notify or prepare');
 await app.agent.pauseAgent(legacyOwner);
 console.log('PASS: existing same-day stops migrate to the new handover once without sending.');
}

const weakOwner='weak-letter-owner';
const weakProfile={...triageProfile,onboarding:{...triageProfile.onboarding,time:'18:00',timeZone:'Europe/Oslo'},summary:'Coordinates induction for volunteers.',skills:'Gardening',experience:[{...profile.experience[0],description:'Organises planting in the neighbourhood garden.'}]};
save(weakProfile,weakOwner);
await app.agent.activateAgent(weakOwner,true,true);
const weakJob=job('no-relevant-letter-facts');
db.prepare('UPDATE jobs SET owner_id=? WHERE id=?').run(weakOwner,weakJob.id);
let weakSent=0;
globalThis.fetch=async(url,options={})=>{
 if(String(url).endsWith('/candidates')){
  weakSent++;
  const letter=String(options.body.get('candidate[cover_letter]'));
  assert.match(letter,/Controller position at Example/);
  assert.match(letter,/Gardening/);
  assert.match(letter,/volunteers/i);
  assert.match(letter,/neighbourhood garden/i);
  assert.doesNotMatch(letter,/I (?:have worked|worked) as (?:a )?Controller|My relevant background is outlined below/i);
  return Response.json({candidate:{id:'synthetic-weak-match-receipt'}},{status:201});
 }
 return Response.json({offer:{slug:'good',title:'Controller',company_name:'Example',status:'published',open_questions:[]}});
};
assert.equal((await app.agent.runAgentForOwner(weakOwner,new Date('2026-12-13T16:59:00Z'),8000,true)).reason,'not_due');
const weakRun=await app.agent.runAgentForOwner(weakOwner,new Date('2026-12-13T17:00:00Z'),8000,true);
assert.equal(weakRun.submitted,1);
assert.equal(weakSent,1);
await app.agent.pauseAgent(weakOwner);
console.log('PASS: a broader fallback uses documented background even without a direct skills match.');

const transferableOwner='transferable-letter-owner';
const transferableTitle='Clinical Chemist';
const transferableProfile={...weakProfile,summary:'Administrative case handling.',skills:'Gardening\nTrade union representation',
 preferences:{...weakProfile.preferences,roles:transferableTitle},experience:[
  {...profile.experience[0],title:'Case Officer',organization:'Example Benefits Agency',description:'Reviewed wage claims, employment records and supporting documentation. Supported workflow improvements.'},
  {...profile.experience[0],id:'union',title:'Trade union representative',description:'Prepared reports in support of union membership.'},
 ]};
save(transferableProfile,transferableOwner);
await app.agent.activateAgent(transferableOwner,true,true);
const clinical=job('transferable-clinical','clinical',{title:transferableTitle,content:'Clinical Chemist. Laboratory chemistry, assay validation and patient diagnostics.'});
db.prepare('UPDATE jobs SET owner_id=? WHERE id=?').run(transferableOwner,clinical.id);
let transferableSent=0;
globalThis.fetch=async(url,options={})=>{
 if(String(url).endsWith('/candidates')){
  transferableSent++;
  const letter=String(options.body.get('candidate[cover_letter]'));
  assert.match(letter,/Clinical Chemist position at Example/);
  assert.match(letter,/at Example Benefits Agency, I reviewed wage claims, employment records and supporting documentation/i);
  assert.match(letter,/I supported workflow improvements/);
  assert.match(letter,/bring the same care with documentation and verification to the validation work/i);
  assert.match(letter,/Gardening/);
  assert.doesNotMatch(letter,/union|I have experience in laboratory chemistry|I (?:have validated|validated) assays|patient diagnostics/i);
  return Response.json({candidate:{id:'synthetic-transferable-receipt'}},{status:201});
 }
 return Response.json({offer:{slug:'clinical',title:transferableTitle,company_name:'Example',status:'published',open_questions:[]}});
};
const transferableRun=await app.agent.runAgentForOwner(transferableOwner,new Date('2026-12-13T17:00:00Z'),8000,true);
assert.equal(transferableRun.submitted,1);
assert.equal(transferableSent,1);
await app.agent.pauseAgent(transferableOwner);
console.log('PASS: a weak specialist match uses concrete transferable facts and can still send without claiming specialist experience.');
