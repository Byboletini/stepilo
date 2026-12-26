import {build} from 'esbuild';
import {JSDOM} from 'jsdom';
import assert from 'node:assert/strict';

const dom=new JSDOM('<div id="root"></div>',{url:'https://hirlo.example/',pretendToBeVisual:true});
globalThis.window=dom.window;globalThis.document=dom.window.document;
globalThis.HTMLElement=window.HTMLElement;
globalThis.Node=window.Node;
Object.defineProperty(globalThis,'navigator',{value:window.navigator,configurable:true});
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
window.scrollTo=()=>{};
window.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});
const requests=[];const intervals=new Map();let intervalId=0;
const realSetInterval=globalThis.setInterval,realClearInterval=globalThis.clearInterval;
globalThis.setInterval=(fn)=>{intervals.set(++intervalId,fn);return intervalId;};
globalThis.clearInterval=id=>intervals.delete(id);
globalThis.fetch=async(url,options={})=>{requests.push({url,method:options.method||'GET'});throw Error('A popup cannot submit anything');};
const built=await build({stdin:{contents:`
export {default as Popup} from './app/components/application-help-popup';
export {default as Workspace} from './app/workspace';
export {I18nProvider} from './app/components/i18n';
export {AppInstallProvider} from './app/components/app-install';
export {emptyProfile} from './lib/model';
export {createRoot} from 'react-dom/client';
export {createElement,act} from 'react';`,resolveDir:process.cwd(),loader:'tsx'},bundle:true,jsx:'automatic',platform:'node',format:'esm',write:false,logLevel:'silent'});
const app=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].text).toString('base64'));
const root=app.createRoot(document.getElementById('root'));
const opened=[];let allowed=true;
const first={id:'notice-a',jobId:'job-a',title:'Controller',body:'Example Bank · Oslo',createdAt:'2026-12-03T12:00:00Z',readAt:null,applicationStatus:'ready',applicationMessage:'Søknaden er klar.',applicationReason:'Fullfør sikkerhetskontrollen i vinduet nedenfor, og trykk «Ferdig – fortsett og send».',applicationUpdatedAt:'2026-12-03T12:01:00Z'};
const second={...first,id:'notice-b',jobId:'job-b',title:'Analyst',body:'Example Insurance',applicationStatus:'needs_review',applicationReason:'Arbeidslandet må bekreftes før automatisk innsending.'};
let props={ownerKey:'candidate-a',notifications:[first,second],phases:{},onOpen:async n=>{opened.push(n.jobId);return allowed;}};
const render=async(locale='nb')=>app.act(async()=>root.render(app.createElement(app.I18nProvider,{key:locale,initialLocale:locale,hasSavedLocale:true},app.createElement('div',null,app.createElement('input',{'aria-label':'Existing editor',defaultValue:'Unsaved candidate text'}),app.createElement(app.Popup,{key:props.ownerKey,...props})))));
const popup=()=>document.querySelector('.application-help-popup');
const toggle=()=>document.querySelector('.application-help-toggle');
const count=()=>toggle()?.querySelector('.application-help-badge').textContent;
const button=text=>[...popup().querySelectorAll('button')].find(b=>b.textContent===text);
const expand=()=>app.act(async()=>toggle().click());
await render();
assert.equal(popup(),null,'pending notices start collapsed');
assert.equal(count(),'2');
assert.equal(toggle().getAttribute('aria-expanded'),'false');
assert.equal(opened.length,0);assert.equal(requests.length,0,'showing notices never opens a portal or sends an application');
const editor=document.querySelector('input');editor.focus();
props.notifications=[...props.notifications,...Array.from({length:22},(_,i)=>({...second,id:'bulk-'+i,jobId:'bulk-'+i}))];
await render();
assert.equal(count(),'24','a long queue still uses one compact badge');
assert.equal(popup(),null,'new notifications do not open the panel');
assert.equal(document.activeElement,editor,'notifications do not move focus away from the editor');
assert.equal(editor.value,'Unsaved candidate text');
props.notifications=[first,second];
await render();

await expand();
assert.equal(toggle().getAttribute('aria-expanded'),'true');
assert.match(popup().textContent,/Example Bank/);assert.match(popup().textContent,/sikkerhetskontrollen/);
await app.act(async()=>popup().querySelector('[aria-label="Lukk varsel"]').click());
assert.equal(popup(),null,'the close button collapses the panel');
assert.equal(count(),'2','closing keeps both notifications');
assert.equal(document.activeElement,toggle());
await expand();
await app.act(async()=>popup().dispatchEvent(new window.KeyboardEvent('keydown',{key:'Escape',bubbles:true})));
assert.equal(popup(),null,'Escape collapses the panel');
await expand();
await app.act(async()=>editor.dispatchEvent(new window.Event('pointerdown',{bubbles:true})));
assert.equal(popup(),null,'clicking elsewhere closes the panel without changing the queue');
assert.equal(count(),'2');
await expand();
await app.act(async()=>button('Senere').click());
assert.equal(popup(),null,'postponing one notice does not immediately show the next');
assert.equal(count(),'1');
await render();
assert.equal(popup(),null,'polling keeps the panel closed');
await expand();
assert.match(popup().textContent,/Example Insurance/);
assert.doesNotMatch(popup().textContent,/sikkerhetskontrollen/);
allowed=false;
await app.act(async()=>button('Åpne og fullfør').click());
assert.ok(popup(),'failed navigation keeps the notification available');
allowed=true;
await app.act(async()=>button('Åpne og fullfør').click());
assert.equal(toggle(),null);
assert.deepEqual(opened,['job-b','job-b'],'the button targets the actual application');

// A remount keeps acknowledgements, and a new obstacle only updates the compact badge.
await app.act(async()=>root.render(null));
await render();
assert.equal(toggle(),null);
props.notifications=[{...second,applicationUpdatedAt:'2026-12-03T12:02:00Z',applicationReason:'Nytt spørsmål fra arbeidsgiveren.'}];
await render();
assert.equal(count(),'1');
assert.equal(popup(),null);
await expand();
assert.match(popup().textContent,/Nytt spørsmål/);
props.phases={'job-b':'confirmed'};await render();assert.equal(toggle(),null,'a receipt suppresses a stale obstacle');
props.phases={'job-b':'reported'};await render();assert.equal(toggle(),null,'an owner report suppresses a stale obstacle');
props.phases={'job-b':'processing'};await render();assert.equal(toggle(),null,'an in-flight application has no retry badge');
props.phases={};props.notifications=[{...second,readAt:'2026-12-03T12:03:00Z'}];await render();assert.equal(toggle(),null);
props.notifications=[{...second,applicationStatus:'queued'}];await render();assert.equal(toggle(),null,'capacity waits are omitted');
props.ownerKey='candidate-b';props.notifications=[first];await render();assert.ok(toggle(),'another account never inherits dismissals');
for(const locale of ['en','de','fr','es','sq']){
 await render(locale);
 assert.equal(popup(),null);
 assert.ok(!toggle().textContent.includes('Varsler'));
 await expand();
 assert.ok(!popup().textContent.includes('Søknaden trenger din hjelp'));
 assert.ok(!popup().textContent.includes('Åpne og fullfør'));
}
props.notifications=[{...first,applicationStatus:'unknown',applicationUpdatedAt:'2026-12-03T12:04:00Z',applicationReason:undefined,applicationMessage:'Sending er forsøkt, men mottak er ikke bekreftet.'}];
await render();
await expand();
assert.match(popup().textContent,/Kontroller bekreftelsen før/);
assert.equal(requests.length,0);

// A new stop on a workspace page updates the badge. Opening it shows the saved draft.
await app.act(async()=>root.render(null));
window.sessionStorage.clear();
const now=new Date().toISOString();
const profile={...structuredClone(app.emptyProfile),name:'Synthetic Candidate',email:'synthetic@example.test'};
const job={id:'live-job',title:'Synthetic Controller',company:'Synthetic Employer',location:'Oslo, NO',content:'Synthetic job.',source:'manual',url:'https://employer.example/jobs/controller',createdAt:now};
const application={id:'draft',jobId:job.id,profile,letter:'Saved application text',cvSummary:'',status:'draft',updatedAt:now};
let notices=[];
const workspace=()=>({profile,jobs:[job],applications:[application],notifications:notices,submissions:[],portalSessions:[],browserConnected:false,search:{},pushReady:false,publicPushKey:null});
globalThis.fetch=async(url,options={})=>{
 requests.push({url,method:options.method||'GET'});
 assert.equal(options.method||'GET','GET','popup and navigation must not transmit a candidate package');
 if(url==='/api/workspace')return Response.json(workspace());
 if(url==='/api/approved-runs')return Response.json({available:false,runs:[]});
 if(url==='/api/notifications')return Response.json({notifications:notices});
 if(url==='/api/agent')return Response.json({enabled:false});
 throw Error('Unexpected request '+url);
};
await app.act(async()=>root.render(app.createElement(app.I18nProvider,{initialLocale:'nb',hasSavedLocale:true},app.createElement(app.AppInstallProvider,null,app.createElement(app.Workspace,{user:profile,signInUrl:'/login'})))));
const cvButton=[...document.querySelectorAll('nav button')].find(b=>b.textContent==='CV-bygger');
await app.act(async()=>cvButton.click());
notices=[{...first,id:'live-notice',jobId:job.id,title:job.title,body:job.company}];
await app.act(async()=>{window.dispatchEvent(new window.Event('focus'));});
assert.ok(toggle(),'new stops update the badge outside the dashboard with push disabled');
assert.equal(popup(),null,'background activity leaves the preview closed');
await expand();
assert.match(popup().textContent,/Synthetic Employer/);
const openedReview={opener:window,location:{replace(url){openedReview.url=url;}}};
window.open=()=>openedReview;
await app.act(async()=>button('Åpne og fullfør').click());
assert.equal(openedReview.opener,null,'the review window has no access to its opener');
assert.equal(new URL(openedReview.url,window.location.href).searchParams.get('review'),job.id);
assert.equal(document.querySelector('#application-draft'),null,'the workspace does not open a second editor');
await app.act(async()=>root.render(null));
await app.act(async()=>root.render(app.createElement(app.I18nProvider,{initialLocale:'nb',hasSavedLocale:true},app.createElement(app.AppInstallProvider,null,app.createElement(app.Workspace,{user:profile,signInUrl:'/login',reviewJobId:job.id})))));
assert.ok(document.querySelector('.application-review-window'));
assert.equal(document.querySelector('nav'),null,'the review window has no workspace navigation');
assert.equal(document.querySelector('#review-window-title').textContent,job.title);
assert.equal(document.querySelector('#application-draft textarea').value,'Saved application text','the exact saved draft is opened');
assert.match(document.querySelector('.review-window-reason').textContent,/sikkerhetskontrollen/);
assert.equal(requests.filter(r=>r.method!=='GET').length,0,'neither popup nor opening sends an application, solves a challenge or changes a mandate');
await app.act(async()=>root.render(null));
const directJob={...job,url:'https://example.recruitee.com/o/controller'};
let directNotices=[{...notices[0],applicationReason:'Bekreft samtykket i skjemaet. «Godtar du vilkårene?»'}];
const directReads=[];
const formFingerprint='a'.repeat(64);
const requiredLocation='Dette skjemaet krever et eget stedsvalg som integrasjonen ennå ikke støtter.';
let directBlocked;
let office;
const expectedEmployerForm='https://example.recruitee.com/o/controller/c/new';
const directProfile={...profile,phone:'+12025550111',location:'Oslo',
 experience:[{id:'synthetic',title:'Controller',organization:'Synthetic Employer',period:'',description:''}],
 applicationProfile:{residenceCountry:'NO',workRights:[{country:'NO',authorized:'yes',sponsorship:'no'}],relocation:'discuss',
  availability:'discuss',salaryMode:'discuss',futureRecruitment:'no',genderDisclosure:'decline',reviewedAt:now}};
const officeDraft={...application,profile:directProfile};
const documentPrepCalls=[];
let failOfficeResponse=false;
const pendingOfficeSession={id:'synthetic-pending-office',jobId:job.id,status:'active',target:directJob.url,
 documents:[],recruiteeOffice:true,expiresAt:new Date(Date.now()+600000).toISOString(),
 delivery:{status:'sending',updatedAt:now}};
const directPacket={id:'synthetic-package',hash:'synthetic-hash',jobId:job.id,jobTitle:job.title,provider:'recruitee',
 target:'https://example.recruitee.com',status:'ready',documents:[]};
globalThis.fetch=async(url,options={})=>{
 if(url==='/api/workspace')return Response.json({...workspace(),profile:directProfile,jobs:[directJob],notifications:directNotices,
  ...(office?{applications:[officeDraft]}:{})});
 if(url==='/api/submissions/form'){
  assert.equal(options.method,'POST');
  assert.equal(JSON.parse(options.body).jobId,directJob.id);
  directReads.push(url);
  return Response.json({form:{provider:'recruitee',target:'https://example.recruitee.com',slug:'controller',title:directJob.title,company:directJob.company,phoneRequired:true,fingerprint:formFingerprint,blocked:directBlocked,office,questions:office?[]:[{id:'consent',label:'Godtar du vilkårene?',kind:'legal',options:[],required:true}]}});
 }
 const body=options.body?JSON.parse(options.body):null;
 directReads.push(url);
 if(url==='/api/profile'||url==='/api/applications')return Response.json({application});
 if(url==='/api/submissions/office/prepare'){
  assert.deepEqual(body,{jobId:job.id,applicationRevision:officeDraft.updatedAt,kind:body.kind});
  assert.ok(['cv','letter'].includes(body.kind));
  documentPrepCalls.push(body.kind);
  return Response.json({document:{id:'synthetic-'+body.kind,kind:body.kind,name:body.kind+'.pdf'}});
 }
 if(url==='/api/submissions/office/status'){
  assert.deepEqual(body,{jobId:job.id});
  return Response.json({status:'processing',session:pendingOfficeSession});
 }
 if(url==='/api/portal'){
  assert.deepEqual(body,{action:'resume',id:pendingOfficeSession.id});
  return Response.json({session:pendingOfficeSession});
 }
 if(url==='/api/submissions/office'){
  assert.deepEqual(body,{jobId:job.id,locations:['17'],formFingerprint,applicationRevision:officeDraft.updatedAt,confirm:true});
  if(failOfficeResponse)return new Response('<html>Worker exceeded resource limits</html>',{status:500});
  return Response.json({session:{id:'synthetic-office',jobId:job.id,status:'closed',target:directJob.url,
   documents:[],recruiteeOffice:true,delivery:{status:'submitted',updatedAt:now,evidence:'synthetic receipt'}}});
 }
 if(url==='/api/submissions/prepare'){
  assert.deepEqual(body,{jobId:job.id,fields:{consent:true},formFingerprint,applicationRevision:application.updatedAt});
  return Response.json({submission:directPacket});
 }
 if(url==='/api/submissions/send'){
  assert.deepEqual(body,{id:directPacket.id,hash:directPacket.hash,confirm:true});
  return Response.json({submission:{...directPacket,status:'submitted',receipt:{reference:'synthetic-receipt',receivedAt:now}}});
 }
 throw Error('Unexpected review request '+url);
};
await app.act(async()=>root.render(app.createElement(app.I18nProvider,{initialLocale:'nb',hasSavedLocale:true},app.createElement(app.AppInstallProvider,null,app.createElement(app.Workspace,{user:profile,signInUrl:'/login',reviewJobId:job.id})))));
assert.equal(directReads.length,1,'the separate window loads the direct screening questions');
assert.match(document.querySelector('.portal-question-missing').textContent,/Godtar du vilkårene\?/);
const reviewButton=label=>[...document.querySelectorAll('.application-review-window button')].find(button=>button.textContent.trim()===label);
assert.equal(reviewButton('Marker som gjennomgått'),undefined);
assert.equal(reviewButton('Send søknad')?.disabled,true,'a required consent prevents sending');
assert.equal(document.querySelector('#application-direct-form a')?.href,expectedEmployerForm,'manual handoff uses the inspected employer form');
assert.doesNotMatch(document.querySelector('#application-direct-form').textContent,/Arbeidsgiveren krever telefonnummer/,'a saved phone satisfies the requirement');
await app.act(async()=>{
 const select=document.querySelector('.portal-question-missing select');
 select.value='true';
 select.dispatchEvent(new window.Event('change',{bubbles:true}));
});
assert.equal(document.querySelector('.portal-question-missing'),null);
assert.deepEqual(directReads,['/api/submissions/form'],'opening and choosing an answer are not consent to send');
const sendButton=reviewButton('Send søknad');
assert.equal(sendButton.disabled,false);
assert.equal(reviewButton('Klargjør søknadspakken'),undefined);
await app.act(async()=>{sendButton.click();sendButton.click();});
assert.equal(directReads.filter(url=>url==='/api/submissions/prepare').length,1,'one click prepares the package and a rapid second click has no effect');
assert.equal(directReads.filter(url=>url==='/api/submissions/send').length,1);
assert.match(document.querySelector('.review-window-content').textContent,/Innsendt – bekreftet/);
assert.equal(reviewButton('Send søknad'),undefined,'confirmed delivery cannot be retried from the review');

const renderDirectReview=()=>app.act(async()=>root.render(app.createElement(app.I18nProvider,{initialLocale:'nb',hasSavedLocale:true},app.createElement(app.AppInstallProvider,null,app.createElement(app.Workspace,{user:profile,signInUrl:'/login',reviewJobId:job.id})))));
await app.act(async()=>root.render(null));
directReads.length=0;
directNotices=[{...notices[0],applicationStatus:'ready',applicationReason:requiredLocation}];
office={url:expectedEmployerForm,label:'What is your preferred work location?',multiple:true,
 options:[{value:'17',label:'Rotterdam'},{value:'18',label:'Antwerpen'}]};
await renderDirectReview();
const locations=document.querySelector('#application-direct-form fieldset');
assert.match(locations.textContent,/Foretrukket arbeidssted/);
assert.deepEqual([...locations.querySelectorAll('label')].map(label=>label.textContent.trim()),['Rotterdam','Antwerpen']);
assert.equal(document.querySelector('#application-direct-form a'),null,'supported office selection stays in Hirlo');
assert.equal(reviewButton('Send søknad')?.disabled,true,'the send action stays disabled until an office is chosen');
assert.deepEqual(directReads,['/api/submissions/form','/api/submissions/office/prepare','/api/submissions/office/prepare']);
assert.deepEqual(documentPrepCalls,['cv','letter'],'opening a saved office application prepares each PDF independently');
assert.ok(!directReads.includes('/api/submissions/office'),'preparing PDFs never sends');
await app.act(async()=>{locations.querySelector('input').click();});
assert.equal(directReads.length,3,'location selection does not send or rebuild documents');
const officeSend=reviewButton('Send søknad');
assert.ok(officeSend);
await app.act(async()=>{officeSend.click();officeSend.click();});
assert.equal(directReads.filter(url=>url==='/api/submissions/office').length,1);
assert.ok(!directReads.includes('/api/submissions/send'),'native location must use the office-aware sender');
assert.ok(!directReads.includes('/api/applications'),'an unchanged saved draft is sent at its original revision');
assert.equal(documentPrepCalls.length,2,'sending reuses the already prepared package');
assert.match(document.querySelector('.review-window-content').textContent,/Innsendt – bekreftet/);

await app.act(async()=>root.render(null));
directReads.length=0;
failOfficeResponse=true;
await renderDirectReview();
await app.act(async()=>document.querySelector('#application-direct-form fieldset input').click());
await app.act(async()=>reviewButton('Send søknad').click());
assert.equal(directReads.filter(url=>url==='/api/submissions/office').length,1);
assert.equal(directReads.filter(url=>url==='/api/submissions/office/status').length,1,'a lost result triggers a read-only status query');
assert.ok(reviewButton('Sjekk mottak'),'a saved sending attempt opens receipt checking');
assert.equal(reviewButton('Send søknad'),undefined,'an ambiguous attempt cannot be sent again');

await app.act(async()=>root.render(null));
directReads.length=0;
office=undefined;
directNotices=[];
directBlocked=requiredLocation;
await renderDirectReview();
const checkedLocationLink=document.querySelector('#application-direct-form a');
assert.equal(checkedLocationLink.href,expectedEmployerForm);
assert.equal(checkedLocationLink.textContent,'Åpne søknadsskjema og velg arbeidssted');
assert.equal(reviewButton('Send søknad'),undefined,'a blocker discovered during inspection cannot be sent');
assert.deepEqual(directReads,['/api/submissions/form']);

await app.act(async()=>root.render(null));
const portalJob={...job,url:'https://jobs.lever.co/synthetic/00000000-0000-4000-8000-000000000000'};
const session={id:'portal-session',jobId:job.id,target:portalJob.url,status:'active',documents:[],expiresAt:new Date(Date.now()+600000).toISOString()};
const portalCalls=[];
let portalSent=false;
globalThis.fetch=async(url,options={})=>{
 if(url==='/api/workspace')return Response.json({...workspace(),profile:directProfile,jobs:[portalJob],browserConnected:true,
  portalSessions:[portalSent?{...session,delivery:{status:'submitted'}}:session],
  notifications:[{...notices[0],applicationSessionId:session.id,applicationSessionExpiresAt:session.expiresAt}]});
 assert.equal(url,'/api/portal');
 const body=JSON.parse(options.body);
 portalCalls.push(body.action);
 if(body.action==='resume')return Response.json({session});
 if(body.action==='continue'){
  assert.equal(body.previewOnly,true,'checking the portal must request a preview only');
  return Response.json({session,plan:{hash:'synthetic-plan',target:portalJob.url,fields:[{label:'Navn',value:'Synthetic Candidate'}]}});
 }
 assert.deepEqual(body,{action:'send-execute',id:session.id,hash:'synthetic-plan',confirm:true});
 portalSent=true;
 return Response.json({session:{...session,delivery:{status:'submitted'}}});
};
await app.act(async()=>root.render(app.createElement(app.I18nProvider,{initialLocale:'nb',hasSavedLocale:true},app.createElement(app.AppInstallProvider,null,app.createElement(app.Workspace,{user:directProfile,signInUrl:'/login',reviewJobId:job.id})))));
assert.equal(document.querySelector('dialog'),null,'a resumed session stays in the same window');
assert.match(document.querySelector('.continuation-inline').textContent,/sikkerhetskontrollen/);
assert.deepEqual(portalCalls,['resume']);
assert.equal(reviewButton('Send søknad'),undefined);
await app.act(async()=>reviewButton('Kontroller før sending').click());
assert.deepEqual(portalCalls,['resume','continue']);
assert.ok(reviewButton('Send søknad'));
await app.act(async()=>reviewButton('Send søknad').click());
assert.deepEqual(portalCalls,['resume','continue','send-execute']);
assert.match(document.querySelector('.review-window-content').textContent,/Innsendt – bekreftet/);
// Existing application, ordinary workspace, one preparation action and one final approval.
for(const [direct,fresh] of [[true,false],[false,false],[true,true],[false,true]]){
 await app.act(async()=>root.render(null));
 const current=direct?directJob:{...portalJob,url:'https://candidate.webcruiter.com/jobs/test'};
 const approved={...officeDraft,status:'approved',approvedAt:now,questions:['Check your background']};
 const actions=[];
 const recorded={...session,target:current.url,liveMode:'tab',liveUrl:'https://example.test/preview'};
 globalThis.fetch=async(url,options={})=>{
  if(url==='/api/workspace')return Response.json({...workspace(),jobs:[current],profile:directProfile,applications:fresh?[]:[approved],aiReady:true,browserConnected:true});
  if(url==='/api/approved-runs')return Response.json({available:false,runs:[]});
  if(url==='/api/notifications')return Response.json({notifications:[]});
  if(url==='/api/agent')return Response.json({enabled:false});
  const body=JSON.parse(options.body);
  actions.push(body.action||url);
  if(url==='/api/profile')return Response.json({saved:true});
  if(url==='/api/ai')return Response.json({result:{letter:'New tailored text',cvSummary:'New profile',questions:['Check facts'],fit:[]}});
  if(url==='/api/applications'){
   assert.equal(body.letter,'New tailored text');
   return Response.json({application:{...approved,...body,status:'draft',approvedAt:null}});
  }
  if(url==='/api/submissions/form')return Response.json({form:{title:current.title,company:current.company,target:current.url,questions:[],fingerprint:formFingerprint}});
  if(url==='/api/submissions/prepare'){assert.equal(body.applicationRevision,now);return Response.json({submission:directPacket});}
  if(url==='/api/submissions/send')return Response.json({submission:{...directPacket,status:'submitted',receipt:{reference:'example',receivedAt:now}}});
  if(body.action==='start')return Response.json({session:recorded});
  if(body.action==='prepare-review'){
   assert.equal(body.revision,now);assert.equal(body.consent,true);
   assert.equal(body.confirm,undefined);
   if(fresh&&actions.filter(a=>a==='prepare-review').length===1)return Response.json({error:'Fullfør sikkerhetskontrollen.'},{status:422});
   return Response.json({plan:{hash:'plan',target:current.url,fields:[{label:'Email',value:profile.email}]}});
  }
  if(body.action==='send-execute'&&body.hash==='plan'&&body.confirm)return Response.json({session:{...recorded,delivery:{status:'submitted'}}});
  throw Error('Unexpected request '+url);
 };
 window.history.replaceState(null,'',fresh?'/':'/?view=jobs');
 await app.act(async()=>root.render(app.createElement(app.I18nProvider,{initialLocale:'nb',hasSavedLocale:true},app.createElement(app.AppInstallProvider,null,app.createElement(app.Workspace,{user:directProfile,signInUrl:'/login'})))));
 const clickAction=async label=>{
  const button=[...document.querySelectorAll('button')].find(el=>el.textContent.trim()===label);
  assert.ok(button,document.body.textContent.slice(-1100));
  await app.act(async()=>{button.click();button.click();});
 };
 if(fresh){
  assert.equal(actions.length,0);
  const start=window.hirloStartJob;
  assert.equal(start(current.id,current.title,'Other',current.url),false);
  assert.equal(start(current.id,current.title,current.company,'https://wrong.example/'),false);
  await app.act(async()=>{
   assert.equal(start(current.id,current.title,current.company,current.applicationUrl||current.url),true);
   assert.equal(start(current.id,current.title,current.company,current.applicationUrl||current.url),false);
  });
 }else await clickAction('Søk med Hirlo');
 if(fresh)assert.deepEqual(actions.splice(0,3),['/api/profile','letter','/api/applications']);
 assert.deepEqual(actions,direct?['/api/submissions/form']:['start','prepare-review']);
 if(fresh&&!direct){
  assert.equal(document.querySelector('.portal-approval'),null);
  assert.equal(document.querySelector('.portal-local a')?.href,current.url);
  await app.act(async()=>document.dispatchEvent(new window.Event('visibilitychange')));
  assert.deepEqual(actions,['start','prepare-review','prepare-review']);
  actions.pop();
 }
 assert.ok(!document.body.textContent.includes('Marker som gjennomgått'));
 assert.ok(document.querySelector('.guided-preview').textContent.includes(fresh?'New tailored text':approved.letter));
 await clickAction('Godkjenn og send');
 assert.deepEqual(actions,direct?['/api/submissions/form','/api/submissions/prepare','/api/submissions/send']:['start','prepare-review','send-execute']);
 assert.ok(!document.body.textContent.includes('Godkjenn og send'));
}
await app.act(async()=>root.unmount());
globalThis.setInterval=realSetInterval;globalThis.clearInterval=realClearInterval;dom.window.close();
console.log('PASS: collapsed alert badge, close button and Escape, no automatic expansion or focus theft, actual obstacle, exact application, six languages, and explicit send actions with synthetic forms.');
await import('./recruitee-office.mjs');
await import('./office-application-package.mjs');
await import('./office-delivery-status.mjs');
process.exit(0);
