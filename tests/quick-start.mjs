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
const built=await build({stdin:{contents:`
export {default as Workspace} from './app/workspace';
export {I18nProvider} from './app/components/i18n';
export {AppInstallProvider} from './app/components/app-install';
export {emptyProfile} from './lib/model';
export {createRoot} from 'react-dom/client';
export {createElement,act} from 'react';`,resolveDir:process.cwd(),loader:'tsx'},bundle:true,jsx:'automatic',platform:'node',format:'esm',write:false,logLevel:'silent'});
const app=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].text).toString('base64'));
const root=app.createRoot(document.getElementById('root'));
const now=new Date().toISOString();
const profile={...structuredClone(app.emptyProfile),name:'Synthetic Candidate',email:'synthetic@example.test'};
const job={id:'live-job',title:'Synthetic Controller',company:'Synthetic Employer',location:'Oslo, NO',content:'Synthetic job.',source:'manual',url:'https://employer.example/jobs/controller',createdAt:now};
const application={id:'draft',jobId:job.id,profile,letter:'Saved application text',cvSummary:'',status:'draft',updatedAt:now};
globalThis.requestAnimationFrame=window.requestAnimationFrame.bind(window);
let results=[],writes=[];
globalThis.fetch=async(url,opts={})=>{
 if(opts.method==='POST'||opts.method==='PUT')writes.push(url);
 if(url==='/api/workspace')return Response.json({profile,jobs:results,applications:results.length?[application]:[],notifications:[],submissions:[],portalSessions:[],search:{}});
 if(url==='/api/approved-runs')return Response.json({available:false,runs:[]});
 if(url==='/api/agent')return Response.json({enabled:false});
 if(url==='/api/profile'){Object.assign(profile,JSON.parse(opts.body));return Response.json({ok:true});}
 if(url==='/api/search/sync'){
  results=[job,...Array.from({length:23},(_,i)=>({...job,id:'j'+i,title:'Controller '+i,createdAt:new Date(Date.now()+i*60000).toISOString()}))];
  return Response.json({search:{matched:24}});
 }
 throw Error('Unexpected '+url);
};
async function mount(){
await app.act(async()=>root.render(app.createElement(app.I18nProvider,{initialLocale:'nb',hasSavedLocale:true},app.createElement(app.AppInstallProvider,null,app.createElement(app.Workspace,{user:profile,signInUrl:'/login'})))));
}
const click=async el=>{assert.ok(el);await app.act(async()=>el.click());};
const cards=()=>document.querySelectorAll('.job-card');
await mount();
const input=document.querySelector('.first-search input');
assert.ok(input);
await app.act(async()=>{
 Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(input,'Controller');
 input.dispatchEvent(new window.Event('input',{bubbles:true}));
});
await click(document.querySelector('.first-search .primary'));
assert.deepEqual(writes,['/api/profile','/api/search/sync']);
assert.equal(profile.preferences.monitoring,false);
assert.equal(cards().length,20);
await click(document.querySelector('.job-list>button'));
assert.equal(cards().length,24);
await click(document.querySelector('.simple-search label:last-of-type input'));
assert.equal(cards().length,20);
await click(document.querySelector('.job-list>button'));
assert.equal(cards().length,23);
await click(document.querySelector('.brand'));
assert.equal(cards().length,3);
await click(cards()[1].querySelector('.job-apply-actions .secondary'));
await click(document.querySelector('.back-button'));
assert.equal(cards().length,3);
await app.act(async()=>root.render(null));
results=[];profile.preferences.roles='';
window.history.replaceState(null,'','/?view=cv');
await mount();
assert.ok(document.querySelector('.cv-start'));
assert.equal(writes.length,2);
await app.act(async()=>root.unmount());window.close();
console.log('PASS first search, no agent activation, pagination, unstarted jobs, return and CV deep link');
process.exit(0);
