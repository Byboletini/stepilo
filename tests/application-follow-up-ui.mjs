import {build} from 'esbuild';
import {JSDOM} from 'jsdom';
import assert from 'node:assert/strict';

const dom=new JSDOM('<div id="root"></div>',{url:'https://hirlo.example/?view=applications'});
globalThis.window=dom.window;
globalThis.document=dom.window.document;
Object.defineProperty(globalThis,'navigator',{value:dom.window.navigator,configurable:true});
globalThis.HTMLElement=window.HTMLElement;
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
window.scrollTo=()=>{};
window.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});

const bundled=await build({stdin:{contents:`
 export {default as Workspace} from './app/workspace';
 export {I18nProvider} from './app/components/i18n';
 export {AppInstallProvider} from './app/components/app-install';
 export {emptyProfile} from './lib/model';
 export {disconnectedGuestMessage} from './lib/application-follow-up';
 export {createRoot} from 'react-dom/client';
 export {act,createElement} from 'react';`,resolveDir:process.cwd(),loader:'tsx'},
 bundle:true,jsx:'automatic',platform:'node',format:'esm',write:false,logLevel:'silent'});
const app=await import('data:text/javascript;base64,'+Buffer.from(bundled.outputFiles[0].text).toString('base64'));

const now=new Date().toISOString();
const profile={...structuredClone(app.emptyProfile),name:'Synthetic Candidate',email:'synthetic@example.test',phone:'+12025550115',location:'New York',
 experience:[{id:'experience',title:'Controller',organization:'Synthetic Employer',period:'',description:''}]};
profile.preferences.roles='Controller';
profile.preferences.geography.countries=['US'];
profile.applicationProfile={residenceCountry:'US',workRights:[{country:'US',authorized:'yes',sponsorship:'no'}],relocation:'discuss',
 availability:'discuss',salaryMode:'discuss',futureRecruitment:'no',genderDisclosure:'decline',reviewedAt:now};

const jobs=['browser','form','unknown','reported'].map((id,i)=>({
 id,title:id,company:'Synthetic Employer',location:'New York, US',source:'manual',content:'Controller job.',createdAt:now,
 url:'https://jobs.smartrecruiters.com/SyntheticEmployer/74400016463683'+i,
 workLocations:[{country:'US'}],
}));
const applications=jobs.map(({id})=>({
 id:'draft-'+id,jobId:id,profile,cvSummary:'',letter:'Saved synthetic draft.',status:'draft',updatedAt:now,approvedAt:null,
 ...(id==='reported'?{externalDelivery:{reportedAt:now,evidence:'User report'}}:{})
}));
const messages={
 browser:app.disconnectedGuestMessage+' Åpne stillingen for å fullføre selv.',
 form:'Portalskjemaet kunne ikke fullføres. Åpne søknaden for gjennomgang.',
 unknown:'Sending er forsøkt, men mottak er ikke bekreftet.',
};
const notifications=Object.entries(messages).map(([jobId,applicationMessage])=>({
 id:jobId,jobId,title:jobId,body:'',createdAt:now,readAt:null,applicationMessage,
 applicationStatus:jobId==='unknown'?'unknown':'needs_review',
}));
const requests=[];
let allowRetry=false;
globalThis.fetch=async(url,options={})=>{
 const body=options.body?JSON.parse(options.body):null;
 requests.push({url,method:options.method||'GET',body});
 if(url==='/api/workspace')return Response.json({profile,jobs,applications,notifications,browserConnected:true,search:{}});
 if(url==='/api/approved-runs')return Response.json({available:false,runs:[]});
 if(url==='/api/portal'&&body.action==='start')return Response.json({session:{
  id:'session',jobId:'form',target:jobs[1].url,status:'active',documents:[],expiresAt:new Date(Date.now()+60000).toISOString(),
 }});
 if(url==='/api/portal'&&body.action==='inspect')return Response.json({fields:['Are you available to work on site?']});
 if(url==='/api/applications/quick-apply'&&allowRetry){
  assert.equal(body.jobId,'browser');
  assert.equal(body.confirm,true);
  assert.match(body.hash,/^[a-f0-9]{64}$/);
  return Response.json({message:'Synthetic attempt'});
 }
 throw Error('Unexpected request '+url+' '+JSON.stringify(body));
};

const root=app.createRoot(document.getElementById('root'));
const render=async reviewJobId=>app.act(async()=>root.render(app.createElement(app.I18nProvider,{key:reviewJobId||'list',initialLocale:'nb',hasSavedLocale:true},
 app.createElement(app.AppInstallProvider,null,app.createElement(app.Workspace,{user:profile,signInUrl:'/login',reviewJobId})))));
await render();
const panel=()=>document.querySelector('.application-follow-up');
const card=title=>[...document.querySelectorAll('.job-card')].find(node=>node.querySelector('h3').textContent===title);
const button=(selector,label)=>[...document.querySelectorAll(selector)].find(node=>node.textContent.trim()===label);
let reviewUrl='';
window.open=()=>({opener:window,location:{replace(url){reviewUrl=url;}}});
const open=async title=>{
 await app.act(async()=>card(title).querySelector('button').click());
 const id=new URL(reviewUrl,window.location.href).searchParams.get('review');
 assert.equal(id,title,'Applications opens the correct dedicated review');
 await render(id);
 assert.ok(document.querySelector('.application-review-window'));
 assert.equal(document.querySelector('nav'),null);
};
const back=async()=>{
 assert.equal(document.querySelector('.review-window-header a').getAttribute('href'),'/?view=applications');
 await render();
};

assert.match(card('browser').textContent,/Hirlo fikk ikke åpnet arbeidsgiverens portal.*Åpne/);
assert.match(card('form').textContent,/Kontroller arbeidsgiverens skjema.*Åpne/);
assert.match(card('reported').textContent,/Sendt – registrert av deg/);

await open('unknown');
assert.match(panel().textContent,/Sjekk om arbeidsgiveren mottok søknaden/);
assert.equal(panel().querySelector('button'),null,'uncertain delivery may not be retried');
await back();
await open('reported');
assert.equal(panel(),null,'self-reported delivery has no retry or follow-up');
await back();

await open('form');
assert.match(panel().textContent,/Forrige forsøk ga ingen detaljer/);
await app.act(async()=>button('.application-follow-up button','Sjekk skjemaet').click());
assert.match(document.getElementById('application-portal').textContent,/Are you available to work on site\?/);
assert.deepEqual(requests.filter(r=>r.method==='POST').map(r=>[r.url,r.body.action]),[
 ['/api/portal','start'],['/api/portal','inspect'],
],'inspecting an existing draft opens the exact form without rewriting or sending the application');

await back();
await open('browser');
let confirmation='';
window.confirm=message=>{confirmation=message;return false;};
await app.act(async()=>button('.application-follow-up button','Godkjenn og prøv igjen').click());
assert.match(confirmation,/lagrede søknaden og CV-en til Synthetic Employer/);
assert.equal(requests.filter(r=>r.url==='/api/applications/quick-apply').length,0);
window.confirm=()=>true;
allowRetry=true;
await app.act(async()=>button('.application-follow-up button','Godkjenn og prøv igjen').click());
assert.equal(requests.filter(r=>r.url==='/api/applications/quick-apply').length,1);

// A security challenge on a direct Recruitee application must open a continuation,
// both immediately after Send and when reopening the saved review.
const officeJob={...jobs[0],id:'office-challenge',title:'Office challenge',url:'https://synthetic.recruitee.com/o/controller'};
const officeDraft={...applications[0],id:'office-draft',jobId:officeJob.id};
jobs.push(officeJob);applications.push(officeDraft);
const challengeMessage='Fullfør sikkerhetskontrollen i vinduet nedenfor, og trykk «Ferdig – fortsett og send».';
const pausedOffice={id:'office-session',jobId:officeJob.id,target:officeJob.url,status:'active',recruiteeOffice:true,documents:[],createdAt:now,expiresAt:new Date(Date.now()+120000).toISOString()};
const previousFetch=globalThis.fetch;
let officePaused=false,officeSends=0;
globalThis.fetch=async(url,options={})=>{
 const body=options.body?JSON.parse(options.body):null;
 if(url==='/api/workspace')return Response.json({profile,jobs,applications,notifications,browserConnected:true,search:{},portalSessions:officePaused?[pausedOffice]:[]});
 if(url==='/api/submissions/form')return Response.json({form:{provider:'recruitee',title:officeJob.title,company:officeJob.company,target:new URL(officeJob.url).origin,
  questions:[],fingerprint:'a'.repeat(64),office:{url:officeJob.url+'/c/new',label:'Preferred location',multiple:true,options:[{value:'17',label:'New York'}]}}});
 if(url==='/api/submissions/office/prepare')return Response.json({document:{id:'office-'+body.kind,kind:body.kind,name:body.kind+'.pdf',mime:'application/pdf',size:100,createdAt:now,applicationId:officeDraft.id}});
 if(url==='/api/submissions/office'){
  officeSends++;officePaused=true;
  notifications.push({id:'office-notice',jobId:officeJob.id,title:officeJob.title,body:'',createdAt:now,readAt:null,applicationStatus:'needs_review',applicationMessage:challengeMessage,
   applicationSessionId:pausedOffice.id,applicationSessionExpiresAt:pausedOffice.expiresAt});
  return Response.json({session:pausedOffice,message:challengeMessage});
 }
 if(url==='/api/portal'&&body.action==='resume'){
  assert.equal(body.id,pausedOffice.id);
  return Response.json({session:{...pausedOffice,liveUrl:'https://live.browser.run/ui/synthetic',liveMode:'tab'}});
 }
 return previousFetch(url,options);
};
await render(officeJob.id);
const location=document.querySelector('input[name="recruitee-office"]');
assert.ok(location,'the office selector is available in the direct review');
await app.act(async()=>location.click());
const send=button('.application-send-panel button','Send søknad');
assert.ok(send);
await app.act(async()=>send.click());
const continuation=()=>document.querySelector('.continuation-inline');
assert.ok(continuation(),'a challenge response displays the continuation instead of a bare error');
const liveLink=()=>[...continuation().querySelectorAll('a')].find(link=>link.textContent.includes('Åpne skjemaet i portalvinduet'));
assert.equal(liveLink().href,'https://live.browser.run/ui/synthetic');
assert.equal(liveLink().target,'_blank');
assert.equal(officeSends,1);
await app.act(async()=>root.render(null));
await render(officeJob.id);
assert.ok(continuation(),'reopening a review recovers a challenge with no attempted delivery');
assert.ok(liveLink());
assert.equal(officeSends,1,'reopening only resumes the session and never sends again');

// An old DataDome handover must recover the Hirlo tab rather than hide it.
const smartJob={...jobs[1],id:'smart-verification'};
const smartDraft={...applications[1],id:'smart-draft',jobId:smartJob.id};
jobs.push(smartJob);applications.push(smartDraft);
const legacyVerification='Arbeidsgiverens portal viser en sikkerhetskontroll før skjemaet åpnes. Åpne stillingen direkte hos arbeidsgiveren.';
const pausedSmart={id:'smart-session',jobId:smartJob.id,target:smartJob.url,status:'active',documents:[],createdAt:now,expiresAt:new Date(Date.now()+240000).toISOString()};
notifications.push({id:'smart-notice',jobId:smartJob.id,title:smartJob.title,body:'',createdAt:now,readAt:null,applicationStatus:'ready',applicationMessage:'Søknad og CV er klare.',applicationReason:legacyVerification,applicationSessionId:pausedSmart.id,applicationSessionExpiresAt:pausedSmart.expiresAt});
const officeFetch=globalThis.fetch;let smartContinues=0,smartResumes=0;
globalThis.fetch=async(url,options={})=>{
 const body=options.body?JSON.parse(options.body):null;
 if(url==='/api/portal'&&body.id===pausedSmart.id){
  if(body.action==='resume'){smartResumes++;return Response.json({session:{...pausedSmart,liveUrl:'https://live.browser.run/ui/smart-synthetic',liveMode:'tab'}});}
  if(body.action==='inspect')return Response.json({fields:[],message:legacyVerification});
  if(body.action==='continue'){smartContinues++;assert.equal(body.previewOnly,true);assert.equal(body.confirm,true);return Response.json({session:pausedSmart,plan:{hash:'b'.repeat(64),target:'https://jobs.smartrecruiters.com',fields:[{label:'Name',value:profile.name}]}});}
  throw Error('Unexpected smart action '+body.action);
 }
 return officeFetch(url,options);
};
await render(smartJob.id);
assert.equal(document.querySelector('.review-window-content > [role=status]').textContent,'Trenger avklaring');
assert.ok(continuation());assert.equal(liveLink().href,'https://live.browser.run/ui/smart-synthetic');
assert.match(continuation().textContent,/fullfør sikkerhetskontrollen/i);
assert.equal(smartContinues,0,'opening a challenge only reconnects; it never fills or sends');
await app.act(async()=>button('.continuation-inline button','Oppdater portalvinduet').click());
assert.equal(smartResumes,2,'refreshing the link reconnects the same session');
await app.act(async()=>button('.continuation-inline button','Fortsett utfyllingen').click());
assert.equal(smartContinues,1);assert.ok(button('.continuation-inline button','Send søknad'),'continuing only prepares a review with a separate send click');

await app.act(async()=>root.unmount());
window.close();
console.log('PASS: follow-up and retries require approval; office challenges show the live portal link immediately and after reopening, without resending.');
process.exit(0);
