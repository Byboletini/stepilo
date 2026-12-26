import {build} from 'esbuild';import {DatabaseSync} from 'node:sqlite';import {readFileSync,readdirSync} from 'node:fs';import assert from 'node:assert/strict';import {JSDOM} from 'jsdom';
const db=new DatabaseSync(':memory:');for(const f of readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())db.exec(readFileSync('drizzle/'+f,'utf8'));
const database={prepare(query){let values=[];const s={bind(...args){values=args;return s},async first(){return db.prepare(query).get(...values)||null},async all(){return {results:db.prepare(query).all(...values)}},async run(){const r=db.prepare(query).run(...values);return {meta:{changes:Number(r.changes)}}}};return s},async batch(statements){return Promise.all(statements.map(s=>s.run()))}};
const blobs=new Map();globalThis.__testEnv={DB:database,CREDENTIAL_ENCRYPTION_KEY:Buffer.alloc(32,3).toString('base64'),APP_OPERATOR_USER_ID:'operator',BUCKET:{async put(k,v){blobs.set(k,new Uint8Array(v))},async get(k){const b=blobs.get(k);return b?{body:b,async arrayBuffer(){return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)}}:null},async delete(k){blobs.delete(k)}}};globalThis.__testUser={userId:'operator',email:'operator@example.test'};
let navigations=[],evaluations=[],closed=0;globalThis.__testCDP=async()=>({async command(method,params){if(method==='Target.getTargets')return {targetInfos:[{type:'page',targetId:'page1',url:'https://employer.webcruiter.com/Main/Recruit/Public/1234'}]};if(method==='Target.attachToTarget')return {sessionId:'flat1'};if(method==='Page.navigate'){navigations.push(params.url);return {};}if(method==='Runtime.evaluate'){evaluations.push(params.expression);return {result:{value:{filled:3,files:1}}};}throw Error(method)},close(){closed++}});
const built=await build({stdin:{contents:"export {portalLanguage} from './lib/portal-language';export * as quick from './app/api/applications/quick-apply/route';export {approvalHash} from './lib/approval';export * as guest from './lib/guest-dom';export * as notices from './lib/notifications';export * as accounts from './app/api/settings/accounts/route';export * as reveal from './app/api/settings/accounts/reveal/route';export * as accountLib from './lib/portal-accounts';export * as dom from './lib/portal-dom';export * as docs from './lib/documents';export * as settings from './app/api/settings/browser/route';export * as portal from './app/api/portal/route';export * as browser from './lib/portal-browser';export * as credentials from './lib/credentials';export * as cdp from './lib/cdp';export * as agent from './app/api/agent/route';export {runApplicationAgents} from './lib/application-agent';export {defaultOnboarding} from './lib/onboarding';export {emptyProfile} from './lib/model';",resolveDir:process.cwd(),loader:'ts'},bundle:true,format:'esm',platform:'node',write:false,logLevel:'silent',plugins:[{name:'boundaries',setup(b){b.onResolve({filter:/^cloudflare:workers$/},()=>({path:'env',namespace:'test'}));b.onResolve({filter:/^@\/app\/chatgpt-auth$/},()=>({path:'auth',namespace:'test'}));b.onResolve({filter:/^\.\/cdp$/},()=>({path:'cdp',namespace:'test'}));b.onResolve({filter:/^\.\/search$/},()=>({path:'search',namespace:'test'}));b.onLoad({filter:/.*/,namespace:'test'},a=>({contents:a.path==='search'?'export async function syncOne(){return {partial:false}}':a.path==='env'?'export const env=globalThis.__testEnv':a.path==='auth'?'export async function getChatGPTUser(){return globalThis.__testUser}':'export const connectCDP=(...args)=>globalThis.__testCDP(...args)',loader:'js'}));}}]});const app=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].text).toString('base64'));
const req=(path,body,method='POST',origin='https://app.test')=>new Request('https://app.test'+path,{method,headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)});
const originalFetch=globalThis.fetch;const project='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';globalThis.fetch=async(url,opts={})=>{if(String(url).includes('/projects/'))return Response.json({id:project});if(String(url).endsWith('/debug'))return Response.json({debuggerFullscreenUrl:'https://www.browserbase.com/devtools/test'});if(String(url).endsWith('/sessions'))return Response.json({id:'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',connectUrl:'wss://connect.browserbase.com?test=true'});if(JSON.parse(opts.body||'{}').status==='REQUEST_RELEASE')return Response.json({});throw Error('Unexpected request');};
await app.settings.PUT(req('/api/settings/browser',{key:'synthetic-browser-key',projectId:project,consent:true},'PUT'));
const profile={...app.emptyProfile,name:'Kari Eksempel',email:'candidate@example.test',phone:'12345678',summary:'Analyseerfaring'};
profile.location='Oslo, Norway';profile.applicationProfile={residenceCountry:'NO',workRights:[{country:'NO',authorized:'yes',sponsorship:'no'}],relocation:'discuss',availability:'discuss',startDate:'',noticePeriod:'',salaryMode:'discuss',salaryExpectation:'',futureRecruitment:'no',genderDisclosure:'decline',reviewedAt:new Date().toISOString()};const date=new Date().toISOString();
function seed(id){const job={id,title:'Controller',company:'Bedrift',location:'Oslo',url:'https://employer.webcruiter.com/jobs/'+id,content:'Arbeid med økonomi, rapportering og analyse.',source:'manual',createdAt:date};const application={id:'app-'+id,jobId:id,profile,letter:'Jeg søker stillingen med min dokumenterte erfaring.',cvSummary:'Analyseerfaring',status:'draft',updatedAt:date};db.prepare('INSERT INTO jobs VALUES (?,?,?,?)').run(id,'operator',JSON.stringify(job),date);db.prepare('INSERT INTO applications VALUES (?,?,?,?,?)').run(application.id,'operator',id,JSON.stringify(application),date);return {job,application};}
let dom;let registerPosts=0,loginPosts=0,applicationPosts=0;
const viewportCommands=[];
function page(html,url='https://employer.webcruiter.com/jobs/job1'){dom?.window.close();dom=new JSDOM(html,{url,runScripts:'outside-only'});Object.defineProperty(dom.window.HTMLElement.prototype,'getClientRects',{value(){return [{}]}});Object.defineProperty(dom.window.crypto,'subtle',{value:crypto.subtle});return dom;}
globalThis.__testCDP=async()=>({async command(method,params){if(method==='Target.getTargets')return {targetInfos:[{type:'page',targetId:'p',url:dom.window.location.href}]};if(method==='Target.attachToTarget')return {sessionId:'s'};if(method==='Page.navigate')return {};
 if(method==='Cloudflare.getLiveView'){assert.equal(params.mode,'tab');return {devtoolsFrontendUrl:'https://live.browser.run/ui/view?mode=tab&wss=live.browser.run%2Fmock'};}
 if(method.startsWith('Emulation.')){viewportCommands.push({method,params});return {};}
 if(method==='Runtime.evaluate'){try{return {result:{value:await dom.window.eval(params.expression)}};}catch{return {exceptionDetails:{}};}}throw Error(method);},close(){}});
const call=async(action,extra={})=>app.portal.POST(req('/api/portal',{action,id:session.id,...extra}));
const {application}=seed('job1');page('<h1>Career site</h1>');const started=await app.portal.POST(req('/api/portal',{action:'start',jobId:'job1'}));assert.equal(started.status,200);const {session}=await started.json();
assert.equal((await app.accounts.PUT(req('/api/settings/accounts',{email:profile.email,enabled:true,consent:false},'PUT'))).status,400);assert.equal((await app.accounts.PUT(req('/api/settings/accounts',{email:profile.email,enabled:true,consent:true},'PUT'))).status,200);
page('<form><label>Email<input type=email name=email required></label><label>Name<input name=name required></label><label>Password<input type=password required></label><label>Confirm password<input type=password required></label><label><input type=checkbox required>Accept terms</label><button type=submit>Create account</button></form>');
dom.window.document.querySelector('form').addEventListener('submit',e=>{e.preventDefault();registerPosts++;});
assert.equal((await call('account-preview')).status,422,'required terms remain for user');assert.equal(db.prepare('SELECT count(*) n FROM portal_accounts').get().n,0);
dom.window.document.querySelector('input[type=checkbox]').checked=true;let r=await call('account-preview');assert.equal(r.status,200);let plan=(await r.json()).plan;assert.equal(plan.kind,'register');assert.ok(!JSON.stringify(plan).includes('ciphertext'));
const account=await app.accountLib.portalAccount('operator','employer.webcruiter.com');assert.ok(account.password.length>=32);const stored=db.prepare('SELECT encrypted FROM portal_accounts').get().encrypted;assert.ok(!stored.includes(account.password));assert.equal((await call('account-execute',{hash:plan.hash,confirm:false})).status,400);assert.equal(registerPosts,0);
let results=await Promise.all([call('account-execute',{hash:plan.hash,confirm:true}),call('account-execute',{hash:plan.hash,confirm:true})]);assert.equal(registerPosts,1,'double tap creates account once');assert.ok(results.some(r=>r.status===200));assert.equal(dom.window.document.querySelector('input[type=password]').value,account.password);assert.equal((await call('account-preview')).status,409,'uncertain registration is never retried');
assert.equal((await app.accounts.POST(req('/api/settings/accounts',{url:'https://other.webcruiter.com',email:profile.email,password:account.password,consent:true}))).status,400,'password reuse is rejected');assert.equal((await app.accounts.POST(req('/api/settings/accounts',{url:'https://webcruiter.com.evil.test',email:profile.email,consent:true}))).status,422);
const settings=await(await app.accounts.GET()).json();assert.ok(!JSON.stringify(settings).includes(account.password));assert.equal((await app.reveal.POST(req('/api/settings/accounts/reveal',{id:account.id,confirm:true},'POST','https://evil.test'))).status,403);
globalThis.__testUser={userId:'other'};assert.equal((await app.reveal.POST(req('/api/settings/accounts/reveal',{id:account.id,confirm:true}))).status,404);assert.equal((await call('account-preview')).status,404);globalThis.__testUser={userId:'operator'};
page('<form><input type=email name=email required><input type=password required><button type=submit>Sign in</button></form>');dom.window.document.querySelector('form').addEventListener('submit',e=>{e.preventDefault();loginPosts++;});plan=(await(await call('account-preview')).json()).plan;dom.window.document.querySelector('form').action='https://evil.test';assert.equal((await call('account-execute',{hash:plan.hash,confirm:true})).status,422);assert.equal(loginPosts,0,'cross-origin form cannot receive credentials');dom.window.document.querySelector('form').action=dom.window.location.href;plan=(await(await call('account-preview')).json()).plan;assert.equal((await call('account-execute',{hash:plan.hash,confirm:true})).status,200);assert.equal(loginPosts,1);
const cv=session.documents.find(d=>d.kind==='cv');const cvDoc=await app.docs.getDocument('operator',cv.id);const cvBytes=blobs.get(cvDoc.key);
function applicationPage(receipt=true){page('<form><label>Full name<input name="full_name" required></label><label>Email<input type=email name=email required></label><label>Cover letter<textarea name=cover_letter required></textarea></label><label>CV<input type=file name=cv></label><label><input type=checkbox required>Privacy consent</label><button type=submit>Submit application</button></form>');dom.window.document.querySelector('input[name=full_name]').value=profile.name;dom.window.document.querySelector('input[type=email]').value=profile.email;dom.window.document.querySelector('textarea').value=application.letter;Object.defineProperty(dom.window.document.querySelector('input[type=file]'),'files',{value:[{name:cv.name,size:cvBytes.byteLength,async arrayBuffer(){return cvBytes.buffer.slice(cvBytes.byteOffset,cvBytes.byteOffset+cvBytes.byteLength);}}],configurable:true});dom.window.document.querySelector('form').addEventListener('submit',e=>{e.preventDefault();applicationPosts++;if(receipt)dom.window.document.body.innerHTML='<h1>Your application has been received</h1>';});}
applicationPage();assert.equal((await call('send-preview')).status,422);dom.window.document.querySelector('input[type=checkbox]').checked=true;r=await call('send-preview');assert.equal(r.status,200);plan=(await r.json()).plan;assert.ok(plan.fields.some(f=>f.value.includes(cv.name)));dom.window.document.querySelector('textarea').value='Changed letter';assert.equal((await call('send-execute',{hash:plan.hash,confirm:true})).status,409);assert.equal(applicationPosts,0);
applicationPage();dom.window.document.querySelector('input[type=checkbox]').checked=true;plan=(await(await call('send-preview')).json()).plan;results=await Promise.all([call('send-execute',{hash:plan.hash,confirm:true}),call('send-execute',{hash:plan.hash,confirm:true})]);assert.equal(applicationPosts,1,'double tap sends once');const success=results.find(r=>r.status===200);assert.ok(success);assert.equal((await success.json()).session.delivery.status,'submitted');assert.equal((await call('send-preview')).status,409);
await call('close');seed('job2');applicationPage(false);const start2=await(await app.portal.POST(req('/api/portal',{action:'start',jobId:'job2'}))).json();const session2=start2.session;const cv2=session2.documents.find(d=>d.kind==='cv');const doc2=await app.docs.getDocument('operator',cv2.id);const bytes2=blobs.get(doc2.key);Object.defineProperty(dom.window.document.querySelector('input[type=file]'),'files',{value:[{name:cv2.name,size:bytes2.byteLength,async arrayBuffer(){return bytes2.buffer.slice(bytes2.byteOffset,bytes2.byteOffset+bytes2.byteLength);}}]});dom.window.document.querySelector('input[type=checkbox]').checked=true;
const call2=(action,extra={})=>app.portal.POST(req('/api/portal',{action,id:session2.id,...extra}));plan=(await(await call2('send-preview')).json()).plan;r=await call2('send-execute',{hash:plan.hash,confirm:true});assert.equal((await r.json()).session.delivery.status,'unknown');assert.equal((await call2('send-preview')).status,409);assert.equal(applicationPosts,2,'unknown outcome cannot send again');assert.equal((await(await call2('delivery')).json()).session.delivery.status,'unknown');
// Guest navigation never uses login/account controls or accepts terms.
page('<form><input type=password></form><button type=button>Continue as guest</button>');
let guestClicks=0;dom.window.document.querySelector('button').onclick=()=>guestClicks++;
assert.equal(dom.window.eval(app.guest.guestScript({origin:'https://employer.webcruiter.com',title:'Controller',company:'Bedrift'})).navigated,true);assert.equal(guestClicks,1);
page('<a href="https://evil.test/apply">Continue as guest</a>');assert.ok(dom.window.eval(app.guest.guestScript({origin:'https://employer.webcruiter.com',title:'Controller',company:'Bedrift'})).blocked);
page('<form><button>Apply</button></form>');assert.ok(dom.window.eval(app.guest.guestScript({origin:'https://employer.webcruiter.com',title:'Controller',company:'Bedrift'})).blocked,'never clicks a submit button while navigating');
// One per-job approval tries the guest route, attaches exact PDF and sends once.
profile.experience=[{id:'e',title:'Analyst',organization:'Example',period:'2020',description:'Analysis'}];
db.prepare('INSERT OR REPLACE INTO profiles VALUES (?,?,?)').run('operator',JSON.stringify(profile),date);
const guestJob=seed('guest-job').job;await app.notices.notifyMatch('operator',guestJob);
page('<form><input type=password></form><button type=button>Continue as guest</button>');
const guestWindow=dom.window;Object.defineProperty(guestWindow,'File',{value:File});Object.defineProperty(guestWindow,'DataTransfer',{value:class {files=[];items={add:f=>this.files.push(f)}}});
guestWindow.document.querySelector('button').onclick=()=>{guestWindow.document.body.innerHTML='<h1>Controller · Bedrift</h1><form><label>Name<input name=full_name required></label><label>Email<input type=email name=email required></label><label>Cover letter<textarea name=cover_letter></textarea></label><label>CV<input type=file name=cv></label><button type=submit>Submit application</button></form>';let attached=[];Object.defineProperty(guestWindow.document.querySelector('input[type=file]'),'files',{get:()=>attached,set:v=>attached=v});guestWindow.document.querySelector('form').checkValidity=()=>true;guestWindow.document.querySelector('form').onsubmit=e=>{e.preventDefault();applicationPosts++;guestWindow.document.body.innerHTML='<h1>Your application has been received</h1>';};};
const guestHash=await app.approvalHash(guestJob,profile);const guestCall=()=>app.quick.POST(req('/api/applications/quick-apply',{jobId:guestJob.id,hash:guestHash,confirm:true}));
const guestCount=applicationPosts;const guestResponse=await guestCall();const guestResult=await guestResponse.json();assert.equal(guestResponse.status,200);assert.equal(guestResult.portalSession?.delivery?.status,'submitted',JSON.stringify(guestResult));assert.equal(applicationPosts,guestCount+1);await guestCall();assert.equal(applicationPosts,guestCount+1,'guest delivery is never duplicated');
const guestNotice=(await app.notices.notificationsFor('operator')).find(n=>n.jobId===guestJob.id);assert.equal(guestNotice.applicationStatus,'submitted');
const blockedJob=seed('guest-blocked').job;await app.notices.notifyMatch('operator',blockedJob);page('<h1>Controller Bedrift</h1><form><label>CV<input type=file name=cv></label><textarea name=cover_letter></textarea><input type=checkbox required><button>Submit</button></form>');const blocked=await(await app.quick.POST(req('/api/applications/quick-apply',{jobId:blockedJob.id,hash:await app.approvalHash(blockedJob,profile),confirm:true}))).json();assert.equal(blocked.needsReview,true);assert.match(blocked.message,/samtykke/);assert.equal(applicationPosts,guestCount+1);assert.equal((await app.notices.notificationsFor('operator')).find(n=>n.jobId===blockedJob.id).applicationStatus,'needs_review');
// Pause on CAPTCHA, notify once, reopen the exact owner-scoped session, then resume.
const pausedId=blocked.portalSession.id;const continueCall=(extra={})=>app.portal.POST(req('/api/portal',{action:'continue',id:pausedId,hash:appHash,confirm:true,...extra}));const appHash=await app.approvalHash(blockedJob,profile);
function resumeForm(extra='',receipt=true,url){page('<h1>Controller · Bedrift</h1><form><label>Name<input name=full_name required></label><label>Email<input type=email name=email required></label><label>Cover letter<textarea name=cover_letter></textarea></label><label>CV<input type=file name=cv></label>'+extra+'<button type=submit>Submit application</button></form>',url);const w=dom.window;Object.defineProperty(w,'File',{value:File});Object.defineProperty(w,'DataTransfer',{value:class {files=[];items={add:f=>this.files.push(f)}}});let files=[];Object.defineProperty(w.document.querySelector('input[type=file]'),'files',{get:()=>files,set:v=>files=v});w.document.querySelector('form').onsubmit=e=>{e.preventDefault();applicationPosts++;if(receipt)w.document.body.innerHTML='<h1>Your application has been received</h1>';};return w;}
const w=resumeForm('<iframe src="https://www.google.com/recaptcha/api2/anchor"></iframe><textarea hidden name=g-recaptcha-response></textarea>');const captchaToken=w.document.querySelector('[name=g-recaptcha-response]');Object.defineProperty(captchaToken,'getClientRects',{value:()=>[]});
const beforeContinue=applicationPosts;assert.equal((await continueCall({confirm:false})).status,400);assert.equal((await continueCall({hash:'0'.repeat(64)})).status,409);
let obstacle=await continueCall();assert.equal(obstacle.status,422);assert.equal(applicationPosts,beforeContinue);let pausedNotice=(await app.notices.notificationsFor('operator')).find(n=>n.jobId===blockedJob.id);assert.equal(pausedNotice.applicationSessionId,pausedId);assert.match(pausedNotice.applicationMessage,/sikkerhetskontrollen/);
db.prepare('UPDATE notifications SET read_at=? WHERE id=?').run(date,pausedNotice.id);await continueCall();assert.equal((await app.notices.notificationsFor('operator')).find(n=>n.id===pausedNotice.id).readAt,date,'same obstacle does not repeatedly mark an alert unread');
globalThis.__testUser={userId:'other'};assert.equal((await app.portal.POST(req('/api/portal',{action:'resume',id:pausedId}))).status,404);globalThis.__testUser={userId:'operator'};
const reopened=await(await app.portal.POST(req('/api/portal',{action:'resume',id:pausedId}))).json();assert.equal(reopened.session.id,pausedId);assert.ok(reopened.session.liveUrl);assert.ok(!JSON.stringify(reopened).includes('encryptedConnection'));
const inspectOnly=(values={})=>app.portal.POST(req('/api/portal',{
 action:'prepare-review',id:pausedId,hash:appHash,consent:true,revision:date,...values
}));
assert.equal((await inspectOnly({consent:false})).status,400);
assert.equal((await inspectOnly({revision:'changed'})).status,409);
assert.equal((await inspectOnly()).status,422,'the check still requires human verification');
captchaToken.value='synthetic-human-completion';
const mandatory=w.document.createElement('input');
mandatory.required=true;mandatory.setAttribute('aria-label','Specific qualification');
w.document.querySelector('form').append(mandatory);
const missingField=await inspectOnly();
assert.equal(missingField.status,422);
assert.match(await missingField.text(),/Specific qualification/);
assert.equal(applicationPosts,beforeContinue);
mandatory.value='Synthetic answer';
const preparedReview=await(await inspectOnly()).json();
assert.ok(preparedReview.plan?.hash,JSON.stringify(preparedReview));
assert.equal(w.document.querySelector('[name=email]').value,profile.email);
assert.equal(w.document.querySelector('[type=file]').files.length,1);
assert.equal(applicationPosts,beforeContinue,'guided preparation never submits');
assert.ok((await(await inspectOnly()).json()).plan,'already filled fields are verified, not re-uploaded');
assert.equal(applicationPosts,beforeContinue);
mandatory.remove();
const continued=await(await continueCall()).json();assert.equal(continued.session?.delivery?.status,'submitted',JSON.stringify(continued));assert.equal(applicationPosts,beforeContinue+1);await continueCall();assert.equal(applicationPosts,beforeContinue+1,'resuming never duplicates delivery');await app.portal.POST(req('/api/portal',{action:'close',id:pausedId}));
// User answers and consent are reviewed once; changes invalidate the send approval.
const extraJob=seed('resume-answers').job;await app.notices.notifyMatch('operator',extraJob);const ew=resumeForm('<label>Work permit<input name=permit required></label><label><input name=consent type=checkbox required>Privacy consent</label>');const extraHash=await app.approvalHash(extraJob,profile);const extraPaused=await(await app.quick.POST(req('/api/applications/quick-apply',{jobId:extraJob.id,hash:extraHash,confirm:true}))).json();assert.equal(extraPaused.needsReview,true);const extraId=extraPaused.portalSession.id;ew.document.querySelector('[name=permit]').value='Yes';ew.document.querySelector('[name=consent]').checked=true;
let review=await(await app.portal.POST(req('/api/portal',{action:'continue',id:extraId,hash:extraHash,confirm:true}))).json();assert.ok(review.plan);assert.equal(applicationPosts,beforeContinue+1,'new answers are not silently sent');assert.ok(review.plan.fields.some(f=>f.value==='Yes'));
ew.document.querySelector('[name=permit]').value='Changed';assert.equal((await app.portal.POST(req('/api/portal',{action:'send-execute',id:extraId,hash:review.plan.hash,confirm:true}))).status,409);
review=await(await app.portal.POST(req('/api/portal',{action:'continue',id:extraId,hash:extraHash,confirm:true}))).json();const changedProfile={...profile,phone:'99999'};db.prepare('UPDATE profiles SET data=? WHERE owner_id=?').run(JSON.stringify(changedProfile),'operator');assert.equal((await app.portal.POST(req('/api/portal',{action:'send-execute',id:extraId,hash:review.plan.hash,confirm:true}))).status,409,'profile changes invalidate continuation approval');db.prepare('UPDATE profiles SET data=? WHERE owner_id=?').run(JSON.stringify(profile),'operator');
review=await(await app.portal.POST(req('/api/portal',{action:'continue',id:extraId,hash:extraHash,confirm:true}))).json();const answerSent=await(await app.portal.POST(req('/api/portal',{action:'send-execute',id:extraId,hash:review.plan.hash,confirm:true}))).json();assert.equal(answerSent.session.delivery.status,'submitted');assert.equal(applicationPosts,beforeContinue+2);
// Expired sessions are explicit and never start a replacement automatically.
const expired=JSON.parse(db.prepare('SELECT data FROM portal_sessions WHERE id=?').get(extraId).data);expired.expiresAt=new Date(0).toISOString();db.prepare('UPDATE portal_sessions SET data=? WHERE id=?').run(JSON.stringify(expired),extraId);assert.equal((await app.portal.POST(req('/api/portal',{action:'resume',id:extraId}))).status,410);
// The queue uses the existing guest browser flow only under explicit, current authority.
Object.assign(globalThis.__testEnv,{APPLICATION_SENDING_ENABLED:'true',APPLICATION_SCHEDULE_ENABLED:'true'});
const readyProfile={...profile,skills:'Financial analysis',languages:'English C1',experience:[{id:'work',title:'Controller',organization:'Bedrift',period:'2020–2026',description:'Financial analysis'}],preferences:{...profile.preferences,roles:'Controller',minMatchScore:0},onboarding:{...app.defaultOnboarding(),mode:'automatic',time:'00:00',timeZone:'UTC',dailyLimit:1,completedAt:date,portalStepReviewed:true}};
db.prepare('UPDATE profiles SET data=? WHERE owner_id=?').run(JSON.stringify(readyProfile),'operator');
const activate=(authorizeBrowser,authorizePortalAccounts=false)=>app.agent.POST(req('/api/agent',{action:'activate',confirm:true,authorizeAutomatic:true,authorizeBrowser,authorizePortalAccounts}));
assert.equal((await activate(true)).status,503,'disabled browser capacity cannot be authorized');
let cloudAcquisitions=0,cloudConnections=0,cloudReleases=0;
const cloudId='cloudflare-test-session';
globalThis.__testEnv.HIRLO_BROWSER={async fetch(url,init={}){
 if(init.method==='POST'){cloudAcquisitions++;return Response.json({sessionId:cloudId});}
 if(init.method==='DELETE'){assert.ok(url.endsWith(cloudId));cloudReleases++;return new Response(null,{status:204});}
 assert.ok(url.endsWith(cloudId));
 assert.equal(init.headers.Upgrade,'websocket');
 cloudConnections++;
 const browser=await globalThis.__testCDP();
 class MockSocket extends EventTarget {
  accept(){}
  send(message){
   const {id,method,params}=JSON.parse(message);
   browser.command(method,params).then(
    result=>this.dispatchEvent(new MessageEvent('message',{data:JSON.stringify({id,result})})),
    ()=>this.dispatchEvent(new MessageEvent('message',{data:JSON.stringify({id,error:true})}))
   );
  }
  close(){browser.close();this.dispatchEvent(new Event('close'));}
 }
 return {webSocket:new MockSocket()};
}};
assert.equal((await activate(false)).status,200);
assert.equal((await (await app.agent.GET()).json()).browserAuthorized,false,'existing consent remains Recruitee-only');
const browserJob=seed('scheduled-guest').job;
const hostedId='00000000-0000-4000-8000-000000000001';
Object.assign(browserJob,{source:'employer',sourceId:'lever:example:'+hostedId,url:'https://jobs.lever.co/example/'+hostedId,
 applicationUrl:'https://jobs.lever.co/example/'+hostedId+'/apply',workLocations:[{country:'NO'}]});
db.prepare('DELETE FROM jobs WHERE id<>?').run(browserJob.id);
db.prepare('UPDATE jobs SET data=? WHERE id=?').run(JSON.stringify(browserJob),browserJob.id);
db.prepare('DELETE FROM applications WHERE job_id=?').run(browserJob.id);
const priorPosts=applicationPosts;
const greenhouseUrl='https://job-boards.eu.greenhouse.io/proalpha/jobs/1234';
const ghJob={source:'employer',sourceId:'greenhouse:proalpha:1234',url:greenhouseUrl};
assert.equal(app.browser.hostedPostingPath(ghJob),'/proalpha/jobs/1234');
for(const url of [greenhouseUrl+'5',greenhouseUrl.replace('proalpha','other'),greenhouseUrl+'?gh_jid=999']){
 assert.equal(app.browser.hostedPostingPath({...ghJob,applicationUrl:url}),undefined);
}
const ghPage=resumeForm('<label>Vorname *<input id="first"></label>',false,greenhouseUrl);
ghPage.document.querySelector('h1').textContent='Technical Consultant m/w/d';
const language=ghPage.eval('('+app.portalLanguage.toString()+')()');
assert.equal(language.applicantField(ghPage.document.querySelector('#first')),'firstName');
assert.ok(language.firstName.test('Vorname'));
assert.ok(language.matchesJob('Technical Consultant m/w/d','proAlpha GmbH','/proalpha/jobs/1234'));
assert.equal(language.matchesJob('Other role','proAlpha GmbH','/proalpha/jobs/1234'),false);
const scheduledPage=resumeForm('<label>Will you now or in the future require visa sponsorship?<select name="sponsorship" required><option value="">Choose</option><option value="y">Yes</option><option value="n">No</option></select></label><label>Referral full name<input name="referral_name"></label><label>Portfolio URL<input name="portfolio" type="url"></label><label>Pronouns<input type="radio" name="pronouns" value="they"></label>',true,browserJob.applicationUrl);
scheduledPage.document.querySelector('h1').textContent='Controller';
const vendorProbe={origin:'https://jobs.lever.co',title:'Controller',company:'Bedrift',postingPath:'/example/'+hostedId,allowCvOnly:true,screening:'inspect'};
const formTarget=scheduledPage.document.querySelector('form');
formTarget.action='https://jobs.lever.co/other/'+hostedId+'/apply';
assert.match(scheduledPage.eval(app.guest.guestScript(vendorProbe)).blocked,/annen adresse/,'a matching title cannot authorize a different employer on the same host');
formTarget.action=browserJob.applicationUrl;
formTarget.method='post';
const candidateNeedsSponsor={...readyProfile,applicationProfile:{...readyProfile.applicationProfile,workRights:[{country:'NO',authorized:'no',sponsorship:'yes'}]}};
db.prepare('UPDATE profiles SET data=? WHERE owner_id=?').run(JSON.stringify(candidateNeedsSponsor),'operator');
scheduledPage.document.querySelector('form').addEventListener('submit',event=>{
 assert.equal(event.target.querySelector('select').value,'y','the saved sponsorship answer reaches the guest form');
 assert.equal(event.target.querySelector('[name=referral_name]').value,'','the candidate name is never copied to an optional referral field');
 assert.equal(event.target.querySelector('[name=portfolio]').value,'');
 assert.equal(event.target.querySelector('[name=pronouns]').checked,false);
});
scheduledPage.document.querySelector('textarea').remove();
const queuedState=()=>db.prepare("UPDATE agent_queue SET due_at=? WHERE owner_id='operator'").run('2000-01-01');
queuedState();
await app.runApplicationAgents(new Date());
assert.equal(applicationPosts,priorPosts,'scheduled guest delivery requires a separate mandate');
assert.equal(cloudAcquisitions,0);
assert.equal((await activate(true)).status,200);
assert.equal((await (await app.agent.GET()).json()).browserAuthorized,true);
assert.equal((await (await app.agent.GET()).json()).browserAvailable,true);
assert.equal(applicationPosts,priorPosts,'activation must not send');
const nextTick=new Date();
queuedState();
await app.runApplicationAgents(nextTick);
const status=await (await app.agent.GET()).json();
assert.equal(status.lastRun?.items.find(i=>i.jobId===browserJob.id)?.status,'submitted',JSON.stringify(status.lastRun));
assert.equal(applicationPosts,priorPosts+1);
assert.equal(cloudAcquisitions,1);
assert.ok(cloudConnections>1,'the Cloudflare browser can be reattached across application steps');
assert.equal(cloudReleases,1,'the scheduled session is closed after confirmation');
queuedState();
await app.runApplicationAgents(nextTick);
assert.equal(applicationPosts,priorPosts+1,'the scheduled queue never submits the same job twice');

const signupJob={...seed('scheduled-account').job,url:'https://new-employer.webcruiter.com/jobs/scheduled-account',workLocations:[{country:'NO'}]};
db.prepare('UPDATE jobs SET data=? WHERE id=?').run(JSON.stringify(signupJob),signupJob.id);
db.prepare('DELETE FROM jobs WHERE id<>?').run(signupJob.id);
db.prepare('DELETE FROM applications WHERE job_id=?').run(signupJob.id);
const signupMarkup='<h1>Controller · Bedrift</h1><form method="post"><label>Email<input type="email" required></label><label>Full name<input name="full_name" required></label><label>Password<input type="password" required></label><button type="submit">Create account</button></form>';
const signupPage=page(signupMarkup,signupJob.url).window;
const loginEmail='hirlo-login@example.test';
globalThis.__testUser={userId:'operator',email:loginEmail};
let externalSignupEmail,submittedEmail;
signupPage.document.querySelector('form').onsubmit=event=>{
 event.preventDefault();
 registerPosts++;
 externalSignupEmail=event.target.querySelector('input[type=email]').value;
 assert.equal(event.target.querySelector('input[type=password]').value.length,36);
 assert.equal(event.target.querySelector('input[name=full_name]').value,readyProfile.name);
 const application=resumeForm('',true,signupJob.url);
 application.document.querySelector('form').addEventListener('submit',event=>{submittedEmail=event.target.querySelector('input[type=email]').value;});
};
const accountTick=new Date(nextTick.getTime()+86400000);
const previousRegistrations=registerPosts;
queuedState();
await app.runApplicationAgents(accountTick);
assert.equal(registerPosts,previousRegistrations,'a guest mandate never creates a portal account');
assert.match((await(await app.agent.GET()).json()).lastRun.items.find(i=>i.jobId===signupJob.id).message,/Aktiver kontooppretting/);
assert.equal((await activate(false,true)).status,400,'portal accounts require browser submission authority');
assert.equal((await activate(true,true)).status,200);
const accountStatus=await(await app.agent.GET()).json();
assert.equal(accountStatus.portalAccountsAuthorized,true);
assert.equal(JSON.stringify(accountStatus).includes(loginEmail),false,'the authority status only exposes a boolean');
queuedState();
await app.runApplicationAgents(accountTick);
const signupStatus=await(await app.agent.GET()).json();
assert.equal(signupStatus.lastRun.items.find(i=>i.jobId===signupJob.id).status,'submitted',JSON.stringify(signupStatus.lastRun));
assert.equal(registerPosts,previousRegistrations+1);
assert.equal(externalSignupEmail,loginEmail,'the verified login email wins over the CV contact email');
assert.equal(submittedEmail,loginEmail);
assert.equal(applicationPosts,priorPosts+2);
queuedState();
await app.runApplicationAgents(accountTick);
assert.equal(registerPosts,previousRegistrations+1,'retries never recreate the account');
assert.equal(applicationPosts,priorPosts+2,'retries never resubmit the application');
const accountOrigin=new URL(signupJob.url).origin;
page(signupMarkup.replace('<button','<label>Accept terms<input type=checkbox checked required></label><button'),signupJob.url);
assert.match(dom.window.eval(app.dom.accountScript({origin:accountOrigin,mode:'inspect',scheduled:'register'})).blocked,/vilkår/);
page(signupMarkup.replace('<button','<button formaction="https://other.example.test"'),signupJob.url);
assert.match(dom.window.eval(app.dom.accountScript({origin:accountOrigin,mode:'inspect',scheduled:'register'})).blocked,/annen adresse/);
page('<h1>Confirm your email address</h1>',signupJob.url);
assert.match(dom.window.eval(app.guest.guestScript({origin:accountOrigin,title:signupJob.title,company:signupJob.company})).blocked,/bekrefter e-postadressen/);

db.prepare('DELETE FROM service_credentials WHERE id=?').run('browserbase');
assert.equal(await app.browser.browserReady(),false);
assert.equal(await app.browser.portalBrowserAvailable(),true);
const manualCloud=seed('manual-cloud-approval').job;
manualCloud.workLocations=[{country:'NO'}];
db.prepare('UPDATE jobs SET data=? WHERE id=?').run(JSON.stringify(manualCloud),manualCloud.id);
db.prepare('DELETE FROM applications WHERE job_id=?').run(manualCloud.id);
resumeForm();
const manualResp=await app.quick.POST(req('/api/applications/quick-apply',{jobId:manualCloud.id,hash:await app.approvalHash(manualCloud,candidateNeedsSponsor),confirm:true}));
const manualResult=await manualResp.json();
assert.equal(manualResult.portalSession?.delivery?.status,'submitted',JSON.stringify(manualResult));
assert.equal(applicationPosts,priorPosts+3);
assert.equal('liveUrl' in manualResult.portalSession,false,'the link is omitted from background status and notices');

const needsReviewJob=seed('manual-cloud-review').job;
resumeForm();
const reviewResponse=await app.portal.POST(req('/api/portal',{action:'start',jobId:needsReviewJob.id}));
const cloudReview=(await reviewResponse.json()).session;
assert.equal(reviewResponse.status,200);
assert.equal(cloudReview.liveMode,'tab');
assert.match(cloudReview.liveUrl,/^https:\/\/live.browser.run\/ui\/view/);
assert.equal(JSON.stringify(await app.browser.portalSessionsFor('operator')).includes('live.browser.run'),false);
globalThis.__testUser={userId:'other'};
assert.equal((await app.portal.POST(req('/api/portal',{action:'resume',id:cloudReview.id}))).status,404);
globalThis.__testUser={userId:'operator',email:loginEmail};
const resumedView=await(await app.portal.POST(req('/api/portal',{action:'resume',id:cloudReview.id}))).json();
assert.equal(resumedView.session?.liveMode,'tab');
assert.deepEqual(viewportCommands.slice(-2),[
 {method:'Emulation.setDeviceMetricsOverride',params:{width:1280,height:800,deviceScaleFactor:1,mobile:false}},
 {method:'Emulation.setPageScaleFactor',params:{pageScaleFactor:1}},
],'opening or resuming Live View resets remote density and zoom before handing control to the user');
await app.portal.POST(req('/api/portal',{action:'close',id:cloudReview.id}));
console.log('PASS: manual approval through Cloudflare without Browserbase, owner-only Live View and no session link in saved data.');

// Both a general guest portal and SmartRecruiters retain a scheduled challenge.
db.prepare('UPDATE profiles SET data=? WHERE owner_id=?').run(JSON.stringify(profile),'operator');
const verificationJob=seed('scheduled-verification').job;
page('<iframe src="https://geo.captcha-delivery.com/captcha/"></iframe>',verificationJob.url);
const releasesBeforeChallenge=cloudReleases,acquisitionsBeforeChallenge=cloudAcquisitions,postsBeforeChallenge=applicationPosts;
const verification=await app.browser.applyAsGuest('operator',verificationJob,async()=>{},undefined,true);
assert.equal(verification.portalSession.status,'active');assert.match(verification.message,/sikkerhetskontrollen/);
assert.equal(cloudReleases,releasesBeforeChallenge,'a scheduled human challenge is kept, not released');
assert.ok(Date.parse(verification.portalSession.expiresAt)-Date.now()>240000,'the handover has five minutes rather than the background timeout');
const reconnect=await(await app.portal.POST(req('/api/portal',{action:'resume',id:verification.portalSession.id}))).json();
assert.equal(reconnect.session.id,verification.portalSession.id);assert.equal(cloudAcquisitions,acquisitionsBeforeChallenge+1,'resume reuses the browser');
resumeForm('',true,verificationJob.url);
const genericReview=await(await app.portal.POST(req('/api/portal',{action:'continue',id:verification.portalSession.id,hash:await app.approvalHash(verificationJob,profile),confirm:true,previewOnly:true}))).json();
assert.ok(genericReview.plan,JSON.stringify(genericReview));assert.equal(applicationPosts,postsBeforeChallenge);
await app.portal.POST(req('/api/portal',{action:'close',id:verification.portalSession.id}));

const smartJob=seed('smart-verification').job;
smartJob.url='https://jobs.smartrecruiters.com/OwnedQA/12345-controller';
db.prepare('UPDATE jobs SET data=? WHERE id=?').run(JSON.stringify(smartJob),smartJob.id);
const smartProfile={...profile,phone:''};
const smartApplication=JSON.parse(db.prepare('SELECT data FROM applications WHERE job_id=?').get(smartJob.id).data);smartApplication.profile=smartProfile;
db.prepare('UPDATE applications SET data=? WHERE job_id=?').run(JSON.stringify(smartApplication),smartJob.id);
db.prepare('UPDATE profiles SET data=? WHERE owner_id=?').run(JSON.stringify(smartProfile),'operator');
const nativeTestFetch=globalThis.fetch;
globalThis.fetch=async(url,options)=>String(url)==='https://api.smartrecruiters.com/v1/companies/OwnedQA/postings/12345'?Response.json({id:'12345',uuid:project,name:smartJob.title,company:{identifier:'OwnedQA'},active:true,visibility:'PUBLIC'}):nativeTestFetch(url,options);
const smartUrl='https://jobs.smartrecruiters.com/oneclick-ui/company/OwnedQA/publication/'+project;
page('<iframe src="https://geo.captcha-delivery.com/captcha/"></iframe>',smartUrl);
const smartReleaseCount=cloudReleases;
const smartPaused=await app.browser.applyAsGuest('operator',smartJob,async()=>{},undefined,true);
assert.equal(smartPaused.portalSession.status,'active');assert.equal(cloudReleases,smartReleaseCount);assert.match(smartPaused.message,/sikkerhetskontrollen/);
assert.equal((await app.notices.notificationsFor('operator')).find(n=>n.jobId===smartJob.id).applicationSessionId,smartPaused.portalSession.id,'the saved notice retains the exact session');
const smartWindow=page('<input id="first-name-input" required><input id="last-name-input" required><input id="email-input" type="email" required><input id="confirm-email-input" type="email" required><textarea id="hiring-manager-message-input"></textarea><oc-resume-upload></oc-resume-upload><button>Next</button>',smartUrl).window;
Object.defineProperty(smartWindow,'File',{value:File});Object.defineProperty(smartWindow,'DataTransfer',{value:class{files=[];items={add:f=>this.files.push(f)}}});
const smartCv=smartWindow.document.querySelector('oc-resume-upload').attachShadow({mode:'open'});smartCv.innerHTML='<input type="file">';let smartFiles=[];Object.defineProperty(smartCv.querySelector('input'),'files',{get:()=>smartFiles,set:v=>smartFiles=v});
smartWindow.document.querySelector('button').onclick=()=>{assert.equal(smartWindow.document.querySelector('#first-name-input').value,'Kari');assert.equal(smartWindow.document.querySelector('#last-name-input').value,'Eksempel');assert.equal(smartFiles.length,1);smartWindow.document.body.innerHTML='<h1>Review application</h1><button>Submit application</button>';smartWindow.document.querySelector('button').onclick=()=>{applicationPosts++;smartWindow.document.body.innerHTML='<h1>Thank you for applying</h1>';};};
const smartContinue=await app.portal.POST(req('/api/portal',{action:'continue',id:smartPaused.portalSession.id,hash:await app.approvalHash(smartJob,smartProfile),confirm:true,previewOnly:true}));
const smartReview=await smartContinue.json();assert.equal(smartContinue.status,200,JSON.stringify(smartReview));assert.ok(smartReview.plan);assert.equal(smartReview.session.id,smartPaused.portalSession.id);assert.equal(applicationPosts,postsBeforeChallenge,'continue fills and advances without submitting');
const smartSend=await app.portal.POST(req('/api/portal',{action:'send-execute',id:smartPaused.portalSession.id,hash:smartReview.plan.hash,confirm:true}));const smartSent=await smartSend.json();assert.equal(smartSend.status,200,JSON.stringify(smartSent));assert.equal(smartSent.session.delivery.status,'submitted');assert.equal(applicationPosts,postsBeforeChallenge+1);
assert.equal((await app.portal.POST(req('/api/portal',{action:'send-execute',id:smartPaused.portalSession.id,hash:smartReview.plan.hash,confirm:true}))).status,409);
assert.equal(applicationPosts,postsBeforeChallenge+1,'a repeated click never sends the resumed application twice');
await app.portal.POST(req('/api/portal',{action:'close',id:smartPaused.portalSession.id}));globalThis.fetch=nativeTestFetch;
console.log('PASS: scheduled challenges preserve one browser for general and SmartRecruiters portals, exact-CV continuation, five-minute handover and separate reviewed send without duplicates.');

console.log('PASS: scheduled guest application, separate mandate, Cloudflare session reuse, synthetic receipt handling, duplicate protection.');
dom.window.close();globalThis.fetch=originalFetch;
console.log('PASS: encrypted per-owner per-host account vault, explicit terms, CSRF and owner checks, no password leaks, cross-origin credential blocking, unique passwords, account and submission double-click locks, reviewed field fingerprints, exact CV content verification, observed receipt, and no retries on unknown delivery.');
