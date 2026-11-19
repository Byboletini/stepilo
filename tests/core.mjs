import { build } from 'esbuild';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync,readdirSync } from 'node:fs';
import assert from 'node:assert/strict';
const sqlite=new DatabaseSync(':memory:');
for(const f of readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())sqlite.exec(readFileSync('drizzle/'+f,'utf8'));
const db={prepare(sql){let values=[];const api={bind(...v){values=v;return api},async first(){return sqlite.prepare(sql).get(...values)||null},async all(){return {results:sqlite.prepare(sql).all(...values)}},async run(){const result=sqlite.prepare(sql).run(...values);return {success:true,meta:{changes:Number(result.changes)}}}};return api},async batch(list){return Promise.all(list.map(s=>s.run()))}};
globalThis.__testEnv={DB:db};globalThis.__testUser=null;
const result=await build({stdin:{contents:`export * as workspace from './app/api/workspace/route'; export * as profile from './app/api/profile/route'; export * as jobs from './app/api/jobs/route'; export * as applications from './app/api/applications/route'; export * as ai from './app/api/ai/route';export {emptyProfile} from './lib/model'; export * as keyRoute from './app/api/settings/ai/route';export * as nav from './lib/nav';export * as credentials from './lib/credentials';export * as geography from './lib/geography';export * as sources from './lib/job-sources';export {profileSchema} from './lib/model';`,resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'esm',write:false,logLevel:'silent',plugins:[{name:'test-boundaries',setup(build){build.onResolve({filter:/^cloudflare:workers$/},()=>({path:'env',namespace:'test'}));build.onResolve({filter:/^@\/app\/chatgpt-auth$/},()=>({path:'auth',namespace:'test'}));build.onLoad({filter:/.*/,namespace:'test'},args=>({contents:args.path==='env'?'export const env=globalThis.__testEnv;':'export async function getChatGPTUser(){return globalThis.__testUser}',loader:'js'}));}}]});
const app=await import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].text).toString('base64'));
function user(id){globalThis.__testUser=id?{userId:id,email:id+'@example.test'}:null;}
function req(path,body,method='POST',origin='https://gethired.test'){return new Request('https://gethired.test'+path,{method,headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)});}
assert.equal((await app.workspace.GET()).status,401,'anonymous data access rejected');
user('a');
const p={...app.emptyProfile,name:'Test A',email:'a@example.test',headline:'Analytiker',summary:'Testprofil'};
assert.equal((await app.profile.PUT(req('/api/profile',p,'PUT','https://untrusted.test'))).status,403,'cross-origin write rejected');
assert.equal((await app.profile.PUT(req('/api/profile',p,'PUT'))).status,200);
let current=await (await app.workspace.GET()).json();assert.equal(current.profile.name,'Test A');
user('b');current=await (await app.workspace.GET()).json();assert.equal(current.profile.name,'','profiles isolated');
user('a');
const job={title:'Testrolle',company:'Testbedrift',location:'Teststed',url:'https://example.test/job',content:'Dette er en testannonse med mer enn tretti tegn.'};
assert.equal((await app.jobs.POST(req('/api/jobs',{...job,url:'javascript:alert(1)'}))).status,400,'unsafe URL rejected');
const {job:savedJob}=await (await app.jobs.POST(req('/api/jobs',job))).json();
user('b');assert.equal((await app.applications.POST(req('/api/applications',{jobId:savedJob.id,letter:'test',cvSummary:'',approve:true}))).status,404,'cannot act on another user job');
user('a');
assert.equal((await app.applications.POST(req('/api/applications',{jobId:savedJob.id,letter:'',cvSummary:'',approve:true}))).status,400,'empty application approval rejected');
const {application:approved}=await (await app.applications.POST(req('/api/applications',{jobId:savedJob.id,letter:'En test av søknadstekst.',cvSummary:'Profil til testrolle',approve:true}))).json();
assert.equal(approved.status,'approved');assert.ok(approved.approvedAt);assert.equal(approved.profile.name,'Test A');assert.notEqual(approved.status,'sent','approval is never represented as delivery');
const {application:edited}=await (await app.applications.POST(req('/api/applications',{jobId:savedJob.id,letter:'Endret tekst',cvSummary:'',approve:false}))).json();assert.equal(edited.status,'draft');assert.equal(edited.approvedAt,null,'editing resets approval');
assert.equal((await app.ai.POST(req('/api/ai',{action:'profile',profile:p}))).status,503,'missing AI key is explicit, no fabricated output');
await app.profile.DELETE(req('/api/profile',{},'DELETE'));current=await (await app.workspace.GET()).json();assert.equal(current.jobs.length,0);assert.equal(current.applications.length,0);assert.equal(current.profile.name,'');
console.log('PASS: authentication, owner isolation, origin protection, input validation, approval snapshot, draft reset, explicit AI unavailability, deletion.');
// Credential and live-flow boundaries are tested with synthetic keys and source fixtures.
const originalFetch=globalThis.fetch;
let aiCalls=0;let sourceFails=false;let revoked=false;let overflow=false;let requests=[];
const testSecret='sk-synthetic-key-for-automated-testing-only';
globalThis.__testEnv.CREDENTIAL_ENCRYPTION_KEY=Buffer.alloc(32,7).toString('base64');
const sourceId='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';
const wrongId='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb';
const date=new Date().toISOString();
const expiry=new Date(Date.now()+2*86400000).toISOString();
globalThis.fetch=async(url,options={})=>{
 const u=String(url);requests.push(u);
 if(u==='https://api.openai.com/v1/models')return Response.json({data:[]});
 if(u==='https://api.openai.com/v1/responses'){aiCalls++;const payload=JSON.parse(options.body);assert.equal(payload.model,'gpt-6.1-sol');assert.ok(payload.instructions.includes('Aldri dikt opp'));assert.ok(!options.body.includes(testSecret),'API secret never enters model input');const input=JSON.parse(payload.input.split('KILDEDATA:\n')[1]);if(input.action==='writing'){assert.ok(payload.instructions.includes(input.language==='en'?'Write all output in English':'Svar på bokmål'));return Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify({text:input.task==='answer'?'Oppgi din faktiske oppsigelsestid før du svarer.':'En konkret formulering basert på dokumenterte opplysninger.',questions:input.task==='answer'?['Hva er din oppsigelsestid?']:[]})}]}]});}return Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify({letter:'Jeg søker stillingen som controller og ønsker å bidra med dokumentert analyseerfaring fra min profil.',cvSummary:'Analytiker med dokumentert erfaring.',questions:['Er Excel-nivået dokumentert?'],fit:[{requirement:'Analyse',evidence:'Kandidatens profil oppgir analyseerfaring.'}]})}]}]});}
 if(u==='https://pam-stilling-feed.nav.no/api/publicToken')return new Response('Current public token for Nav Job Vacancy Feed:\na.b.c');
 if(u==='https://pam-stilling-feed.nav.no/api/v1/feed'){
  if(sourceFails)return new Response('Unavailable',{status:503});
  const extras=overflow?Array.from({length:40},(_,i)=>{const id='cccccccc-cccc-4ccc-cccc-'+String(i).padStart(12,'0');return {id,url:'/api/v1/feedentry/'+id,date_modified:date,_feed_entry:{uuid:id,status:'ACTIVE',title:'Controller',businessName:'Testbedrift Bergen',municipal:'BERGEN'}}}):[];return Response.json({items:[...extras,{id:sourceId,url:'/api/v1/feedentry/'+sourceId,title:'Controller',date_modified:overflow?new Date(Date.parse(date)-10000).toISOString():date,_feed_entry:{uuid:sourceId,status:'ACTIVE',title:'Controller',businessName:'Testbedrift',municipal:'OSLO'}},{id:wrongId,url:'/api/v1/feedentry/'+wrongId,title:'Controller',date_modified:date,_feed_entry:{uuid:wrongId,status:'ACTIVE',title:'Controller',businessName:'Testbedrift Bergen',municipal:'BERGEN'}}],next_url:null});
 }
 if(u.startsWith('https://pam-stilling-feed.nav.no/api/v1/feedentry/')){const wrong=!u.endsWith(sourceId);return Response.json({uuid:wrong?wrongId:sourceId,status:revoked&&!wrong?'INACTIVE':'ACTIVE',ad_content:{title:'Controller',description:'<p>Arbeid med analyse og Power BI. Hybrid og hjemmekontor er mulig.</p>',employer:{name:'Testbedrift'},workLocations:[{city:wrong?'Bergen':overflow?'Halden':'Oslo',municipal:wrong?'Bergen':overflow?'Halden':'Oslo',county:wrong?'Vestland':overflow?'Østfold':'Oslo'}],extent:'Heltid',engagementtype:'Fast',expires:expiry,published:date}});}
 throw Error('Unapproved request host: '+new URL(u).origin);
};
user('a');
const connect=await app.keyRoute.PUT(req('/api/settings/ai',{key:testSecret,consent:true},'PUT'));assert.equal(connect.status,200);
const encrypted=sqlite.prepare('SELECT encrypted FROM credentials WHERE owner_id=?').get('a').encrypted;assert.ok(!encrypted.includes(testSecret),'stored credential is encrypted');assert.equal(await app.credentials.userApiKey('a'),testSecret);assert.equal(await app.credentials.userApiKey('b'),null,'credential ownership enforced');
const {owner_id,...encryptedCopy}=sqlite.prepare('SELECT * FROM credentials WHERE owner_id=?').get('a');sqlite.prepare('INSERT INTO credentials VALUES (?,?,?)').run('b',encryptedCopy.encrypted,date);await assert.rejects(()=>app.credentials.userApiKey('b'),'ciphertext is bound to owner identity');sqlite.prepare('DELETE FROM credentials WHERE owner_id=?').run('b');
const monitored={...p,skills:'Power BI, Excel',experience:[{id:'controller',title:'Controller',organization:'Example',period:'2020–2025',description:'Analyse og Power BI.'}],preferences:{...p.preferences,roles:'Controller',locations:'Oslo',workplace:'Hybrid',employment:'Heltid',monitoring:true,autoDraft:true}};
await app.profile.PUT(req('/api/profile',monitored,'PUT'));
assert.equal(app.nav.matchReasons(monitored,{title:'Controller',location:'Bergen',content:'Hybrid og Heltid analyse'}).length,0,'required geography enforced');
const found=await app.nav.syncOne('a');assert.equal(found.matched,1);assert.equal(found.autoDrafts,1);assert.equal(aiCalls,1);let after=await(await app.workspace.GET()).json();assert.equal(after.jobs.length,1);assert.equal(after.applications.length,1);assert.equal(after.applications[0].status,'draft');assert.ok(after.applications[0].fit.length);assert.ok(!JSON.stringify(after).includes(testSecret),'credentials never returned to browser');
await app.nav.syncScheduled();after=await(await app.workspace.GET()).json();assert.equal(after.jobs.length,1,'feed refresh is idempotent');assert.equal(aiCalls,1,'existing application is never regenerated automatically');
sourceFails=true;await assert.rejects(()=>app.nav.syncOne('a'));after=await(await app.workspace.GET()).json();assert.equal(after.jobs.length,1,'source errors preserve earlier results');assert.ok(after.search.lastSearch.error);sourceFails=false;
revoked=true;await assert.rejects(()=>app.nav.verifySavedJob('a',after.jobs[0].id));after=await(await app.workspace.GET()).json();assert.equal(after.jobs.length,0,'revoked advertisements are removed before applying');assert.ok(requests.every(u=>u.startsWith('https://api.openai.com/')||u.startsWith('https://pam-stilling-feed.nav.no/')));
overflow=true;revoked=false;await app.profile.PUT(req('/api/profile',{...monitored,preferences:{...monitored.preferences,locations:'Østfold',autoDraft:false}},'PUT'));const early=await app.nav.syncOne('a');assert.equal(early.matched,0);const continued=await app.nav.syncOne('a');assert.equal(continued.matched,1,'next batch continues past earlier geography mismatches');

// New structured geography is backward compatible with stored v0.2 profiles.
const oldProfile=JSON.parse(JSON.stringify(monitored));delete oldProfile.preferences.geography;
assert.equal(app.profileSchema.parse(oldProfile).preferences.geography.country,'Norge');
const withGeo=(patch)=>({...monitored,preferences:{...monitored.preferences,locations:'',geography:{...monitored.preferences.geography,...patch}}});
const geoJob=(location,workLocations)=>({title:'Controller',location,content:'Analyse med Power BI. Hybrid og Heltid.',workLocations});
assert.ok(app.nav.matchReasons(withGeo({mode:'areas',counties:['31']}),geoJob('Halden, Østfold')).length,'county includes its municipalities');
assert.equal(app.nav.matchReasons(withGeo({mode:'areas',counties:['31']}),geoJob('Bergen, Vestland')).length,0);
assert.ok(app.nav.matchReasons(withGeo({mode:'areas',counties:['31'],municipalities:['0301']}),geoJob('Oslo')).length,'county and municipality selections are a union');
assert.equal(app.nav.matchReasons(withGeo({mode:'areas',municipalities:['3114']}),geoJob('Våler, Innlandet',[{municipality:'Våler',county:'Innlandet',country:'NO'}])).length,0,'same-named municipality cannot cross county boundaries');
assert.equal(app.nav.matchReasons(withGeo({mode:'areas',municipalities:['3114']}),geoJob('Våler')).length,0,'ambiguous location is not guessed');
assert.ok(app.nav.matchReasons(withGeo({mode:'radius',center:'3101',radiusKm:50}),geoJob('Sarpsborg')).length,'nearby municipality matches radius');
assert.equal(app.nav.matchReasons(withGeo({mode:'radius',center:'3101',radiusKm:50}),geoJob('Bergen')).length,0);
assert.equal(app.nav.matchReasons(withGeo({mode:'radius',center:'3101',radiusKm:50}),geoJob('Ukjent')).length,0,'unknown municipality does not bypass radius');
assert.ok(app.nav.matchReasons(withGeo({mode:'any',country:'Sverige'}),geoJob('Stockholm',[{city:'Stockholm',country:'Sweden'}])).length);
assert.equal(app.nav.matchReasons(withGeo({mode:'any',country:'Norge'}),geoJob('Stockholm',[{city:'Stockholm',country:'Sweden'}])).length,0);
const aPoint={lat:59.1,lon:11.3};assert.equal(app.geography.distanceKm(aPoint,aPoint),0);
const finn={...job,url:'https://www.finn.no/job/fulltime/ad.html?finnkode=123456789&utm_source=test'};
const f1=await(await app.jobs.POST(req('/api/jobs',finn))).json();assert.equal(f1.job.source,'finn');assert.equal(f1.job.importMethod,'manual');
const f2=await(await app.jobs.POST(req('/api/jobs',{...finn,url:'https://www.finn.no/job/ad/123456789?utm_source=else'}))).json();assert.equal(f2.job.id,f1.job.id);assert.equal(f2.duplicate,true);
const concurrent=await Promise.all([app.jobs.POST(req('/api/jobs',{...finn,url:'https://www.finn.no/job/ad/222333444'})),app.jobs.POST(req('/api/jobs',{...finn,url:'https://www.finn.no/job/ad/222333444?utm_source=test'}))]);const pair=await Promise.all(concurrent.map(r=>r.json()));assert.equal(pair[0].job.id,pair[1].job.id,'concurrent imports share a deterministic owner-bound identity');
assert.equal(app.sources.jobSource('https://finn.no.evil.test/job/ad/123'),'manual','source names require the real host');
assert.equal(app.sources.canonicalJobUrl('https://no.linkedin.com/jobs/view/test-123456789/?trk=public'),'https://www.linkedin.com/jobs/view/123456789/');
const linkedinJob=await(await app.jobs.POST(req('/api/jobs',{...job,url:'https://www.linkedin.com/jobs/view/123456789/'}))).json();assert.equal(linkedinJob.job.source,'linkedin');
const external=new URL(app.sources.externalSearch(withGeo({mode:'areas',counties:['31']}),'finn'));assert.ok(external.searchParams.get('q').includes('Østfold'),'external query uses names, not internal geography IDs');
for(const task of ['headline','experience','education','skills','improve','shorten','proofread','translate','answer']){
 const response=await app.ai.POST(req('/api/ai',{action:'writing',task,language:'en',profile:monitored,text:'Arbeid med analyse og Power BI.',question:'Hva er din oppsigelsestid?',entry:{title:'Analytiker',organization:'Testbedrift',period:'2020–2024',description:'Analyse og opplæring.'}}));
 assert.equal(response.status,200,'writing task '+task);const body=await response.json();assert.ok(body.result.text);assert.ok(Array.isArray(body.result.questions));
}
const beforeInvalid=aiCalls;assert.equal((await app.ai.POST(req('/api/ai',{action:'writing',task:'answer',question:'',profile:monitored}))).status,400);assert.equal(aiCalls,beforeInvalid,'empty questions never cause an AI request');
const answerSave=await(await app.applications.POST(req('/api/applications',{jobId:f1.job.id,letter:'Et fullstendig søknadsutkast.',cvSummary:'Profil',answers:[{question:'Når kan du starte?',answer:'Etter avtale.'}]}))).json();assert.equal(answerSave.application.answers[0].answer,'Etter avtale.');assert.equal(answerSave.application.status,'draft');
user('b');assert.equal((await app.applications.POST(req('/api/applications',{jobId:f1.job.id,letter:'Test',cvSummary:'',answers:[]}))).status,404);user('a');
console.log('PASS: structured areas, country and radius, ambiguous towns, legacy profiles, canonical source import and deduplication, multilingual writing actions, missing-fact questions and saved application answers.');

await app.profile.DELETE(req('/api/profile',{},'DELETE'));assert.equal(sqlite.prepare('SELECT count(*) AS n FROM credentials').get().n,0,'account deletion also removes AI credentials');
globalThis.fetch=originalFetch;
console.log('PASS: encrypted key storage, owner binding, safe generation, NAV feed compatibility, required geography, opt-in automatic drafts, idempotency, stale-source handling, revocation and credential deletion.');
