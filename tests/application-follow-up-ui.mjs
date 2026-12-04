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

await app.act(async()=>root.unmount());
window.close();
console.log('PASS: application follow-up explains each case, inspects fields without sending or resaving, and retries only after explicit approval.');
process.exit(0);
