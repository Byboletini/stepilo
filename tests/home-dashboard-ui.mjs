import {build} from 'esbuild';
import {JSDOM} from 'jsdom';
import assert from 'node:assert/strict';

const dom=new JSDOM('<div id="root"></div>',{url:'https://app.test/'});
globalThis.window=dom.window;
globalThis.document=dom.window.document;
globalThis.HTMLElement=dom.window.HTMLElement;
Object.defineProperty(globalThis,'navigator',{value:dom.window.navigator,configurable:true});
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
let external=0;
globalThis.fetch=()=>{external++;throw Error('Presentation must not send anything');};
const built=await build({stdin:{contents:`
 export {default as Dashboard,ApplicationProgressBar} from './app/components/home-dashboard';
 export {I18nProvider} from './app/components/i18n';
 export {emptyProfile} from './lib/model';
 export {defaultOnboarding} from './lib/onboarding';
 export {applicationProgress,matchesApplicationFilter} from './lib/application-progress';
 export {createElement,act} from 'react';
 export {createRoot} from 'react-dom/client';
 `,resolveDir:process.cwd(),loader:'tsx'},bundle:true,platform:'node',format:'esm',jsx:'automatic',write:false,logLevel:'silent'});
const app=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].text).toString('base64'));
const root=app.createRoot(document.getElementById('root'));
let target='';
const empty=app.applicationProgress([],[],[]);
const props={profile:structuredClone(app.emptyProfile),agent:{enabled:false,scheduleAvailable:false,sendingAvailable:false},
 search:{lastSearch:null},progress:empty,loading:false,statusReady:true,statusError:false,
 onSetup:()=>target='setup',onJobs:()=>target='jobs',onApplications:f=>target=f,onPause:()=>target='pause'};
const render=async(locale='nb')=>app.act(async()=>root.render(app.createElement(app.I18nProvider,{key:locale,initialLocale:locale,hasSavedLocale:true},app.createElement(app.Dashboard,props))));
const nextStep=()=>document.querySelector('.dashboard-next');
const primary=()=>nextStep().querySelector('button');
const stats=()=>Array.from(document.querySelectorAll('.dashboard-stat p')).map(node=>node.textContent);
const details=()=>document.querySelector('.dashboard-run-details');

await render();
assert.match(nextStep().textContent,/Gjør profilen klar/);
assert.equal(nextStep().querySelectorAll('.primary').length,1);
await app.act(async()=>primary().click());
assert.equal(target,'setup');
assert.equal(details().open,false,'operational details are collapsed');
assert.equal(document.querySelectorAll('.dashboard-stat').length,2);
assert.doesNotMatch(nextStep().textContent,/Installer app/);

props.loading=true;props.statusReady=false;
await render();
assert.equal(primary(),null,'loading never offers an action based on stale status');
assert.deepEqual(stats(),['—','—'],'loading never invents zero progress');

const jobs=['ready','unknown','missing','draft','sent','reported','queued'].map(jobId=>({jobId,status:'draft',...(jobId==='reported'?{externalDelivery:{}}:{})}));
props.progress=app.applicationProgress(jobs,[{jobId:'unknown',status:'unknown'},{jobId:'sent',status:'submitted'}],[],{},[
 {jobId:'ready',applicationStatus:'ready'},{jobId:'missing',applicationStatus:'needs_review'},{jobId:'queued',applicationStatus:'queued'},
]);
props.loading=false;props.statusReady=true;
await render();
assert.match(nextStep().textContent,/1 klare til å sende.*2 trenger avklaring/);
assert.equal(nextStep().querySelectorAll('.primary').length,1);
await app.act(async()=>primary().click());
assert.equal(target,'follow-up');
assert.deepEqual(Object.entries(props.progress.phases).filter(([,phase])=>app.matchesApplicationFilter(phase,target)).map(([id])=>id).sort(),['missing','ready','unknown']);
assert.equal(stats()[0],'1','only receipts are counted as confirmed');
assert.equal(details().open,false);

props.progress=empty;
props.profile={...structuredClone(app.emptyProfile),name:'Example',email:'example@example.test',phone:'12345678',location:'Oslo',skills:'Excel',languages:'Norsk C1',
 experience:[{id:'work',title:'Analyst',organization:'Example',period:'2020',description:'Analysis'}],
 preferences:{...app.emptyProfile.preferences,roles:'Controller',monitoring:true},
 applicationProfile:{residenceCountry:'NO',workRights:[{country:'NO',authorized:'yes',sponsorship:'no'}],relocation:'discuss',availability:'discuss',
  startDate:'',noticePeriod:'',salaryMode:'discuss',salaryExpectation:'',futureRecruitment:'no',genderDisclosure:'decline',reviewedAt:'2026-11-29T12:00:00Z'}};
props.profile.onboarding={...app.defaultOnboarding(props.profile),completedAt:'2026-11-29T12:00:00Z',portalStepReviewed:true};
await render();
await app.act(async()=>primary().click());
assert.equal(target,'jobs','a ready profile can browse jobs when automation is unavailable');
props.agent={enabled:true,scheduleAvailable:true,sendingAvailable:true,nextRunAt:'2027-01-10T19:00:00Z'};
props.search={lastSearch:null,schedule:{intervalDays:1,lastAttemptAt:null,nextRunAt:'2027-01-10T17:00:00Z'}};
await render();
assert.equal(document.querySelector('.dashboard-stat time').dateTime,'2027-01-10T17:00:00Z','the earliest enabled run is shown');
assert.match(stats()[1],/Stillingssøk/);
assert.match(details().textContent,/Daglig søk og utkast er aktivt/);
assert.doesNotMatch(details().textContent,/Automatisk innsending er aktiv/);
assert.equal(details().open,false);
const pause=[...details().querySelectorAll('button')].find(button=>button.textContent==='Pause agenten');
await app.act(async()=>pause.click());
assert.equal(target,'pause','pause is still available under details');

for(const locale of ['en','de','fr','es','sq']){
 await render(locale);
 assert.doesNotMatch(nextStep().textContent,/Alt klart akkurat nå/);
 assert.doesNotMatch(document.querySelector('.dashboard-summary').textContent,/Neste kjøring/);
}
await app.act(async()=>root.render(app.createElement(app.ApplicationProgressBar,{progress:empty,selected:'all',statusReady:true,onSelect:f=>target=f})));
assert.equal(document.querySelectorAll('.application-filters button').length,4);
await app.act(async()=>[...document.querySelectorAll('.application-filters button')].find(b=>b.textContent.includes('Utkast')).click());
assert.equal(target,'drafts');
assert.equal(external,0,'navigation and overview never send employer or AI requests');
await app.act(async()=>root.unmount());
dom.window.close();
console.log('PASS: compact dashboard, one action, combined follow-up queue, receipt accuracy, run timing, expandable details, six languages and zero outbound actions.');
process.exit(0);
