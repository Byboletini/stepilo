import {build} from 'esbuild';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';

const built=await build({stdin:{contents:"export * from './lib/portal-recipient';export * from './lib/application-autofill';",resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'esm',write:false,logLevel:'silent',plugins:[{name:'boundaries',setup(b){b.onResolve({filter:/^cloudflare:workers$/},()=>({path:'env',namespace:'test'}));b.onResolve({filter:/^@\/app\/chatgpt-auth$/},()=>({path:'auth',namespace:'test'}));b.onLoad({filter:/.*/,namespace:'test'},a=>({contents:a.path==='env'?'export const env={};':'export async function getChatGPTUser(){return null}',loader:'js'}));}}]});
const app=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].text).toString('base64'));
const markets=JSON.parse(readFileSync('tests/fixtures/eight-market-postings.json','utf8'));
const original=globalThis.fetch;
let reads=0;
for(const market of markets){
 const job={title:market.title,url:market.canonicalUrl,applicationUrl:market.apiApplyUrl};
 globalThis.fetch=async(url,options)=>{reads++;assert.equal(String(url),`https://api.smartrecruiters.com/v1/companies/${market.board}/postings/${market.postingId}`);assert.equal(options.method||'GET','GET');assert.equal(options.redirect,'manual');return Response.json({id:market.postingId,uuid:market.uuid,name:market.title,company:{identifier:market.board},active:true,visibility:'PUBLIC'});};
 const recipient=await app.portalRecipient(job);
 const dom=new JSDOM(`<h1>${market.title}</h1><oc-contact></oc-contact><oc-apply-with-resume></oc-apply-with-resume><oc-resume-upload></oc-resume-upload><oc-message></oc-message><button type="button">Next</button>`,{url:`https://jobs.smartrecruiters.com/oneclick-ui/company/${market.board}/publication/${market.uuid}`,runScripts:'outside-only'});
 const w=dom.window;Object.defineProperty(w.HTMLElement.prototype,'getClientRects',{value(){return [{}]}});
 const contact=w.document.querySelector('oc-contact').attachShadow({mode:'open'});contact.innerHTML='<spl-input id="first"></spl-input><spl-input id="last"></spl-input><spl-input id="email"></spl-input><spl-input id="confirm"></spl-input><spl-phone></spl-phone><label>City<input aria-required="true" id="unknown-city"></label><label>Accept terms<input type="checkbox" required></label>';
 const input=(host,id,type='text')=>{const root=host.attachShadow({mode:'open'});root.innerHTML=`<input id="${id}" type="${type}" aria-required="true">`;return root.querySelector('input');};
 const first=input(contact.querySelector('#first'),'first-name-input'),last=input(contact.querySelector('#last'),'last-name-input'),email=input(contact.querySelector('#email'),'email-input','email'),confirm=input(contact.querySelector('#confirm'),'confirm-email-input','email'),phone=input(contact.querySelector('spl-phone'),'phone-input','tel');
 const files=[];
 for(const tag of ['oc-apply-with-resume','oc-resume-upload']){const root=w.document.querySelector(tag).attachShadow({mode:'open'});root.innerHTML='<spl-dropzone></spl-dropzone>';const drop=root.querySelector('spl-dropzone').attachShadow({mode:'open'});drop.innerHTML='<label>Choose a file or drop it here<input type="file"></label>';const file=drop.querySelector('input');let selected=[];Object.defineProperty(file,'files',{get:()=>selected,set:v=>selected=v});files.push(file);}
 const message=w.document.querySelector('oc-message').attachShadow({mode:'open'});message.innerHTML='<textarea id="hiring-manager-message-input" aria-required="true"></textarea>';
 Object.defineProperty(w,'DataTransfer',{value:class {files=[];items={add:f=>this.files.push(f)}}});
 let next=0;w.document.querySelector('button').onclick=()=>next++;
 const payload={origin:'https://jobs.smartrecruiters.com',recipient,name:'Candidate Example',email:'candidate@example.test',phone:'+47 12345678',letter:'This application contains documented facts only.',cv:btoa('%PDF-synthetic-exact-packet'),cvName:'application-cv.pdf'};
 const inspection=w.eval(app.applicationAutofillScript({...payload,mode:'inspect'}));assert.ok(inspection.labels.some(v=>v.includes('first-name')));assert.equal(first.value,'','inspection is read-only');
 const filled=w.eval(app.applicationAutofillScript(payload));assert.equal(filled.blocked,null);assert.equal(first.value,'Candidate');assert.equal(last.value,'Example');assert.equal(email.value,payload.email);assert.equal(confirm.value,payload.email);assert.equal(message.querySelector('textarea').value,payload.letter);assert.equal(files[0].files.length,0,'CV parser/autocomplete is never used as the resume attachment');assert.equal(files[1].files.length,1);assert.equal(files[1].files[0].name,payload.cvName);assert.equal(phone.value,'','a default foreign dialing code is not silently combined with the saved phone');assert.equal(contact.querySelector('#unknown-city').value,'');assert.equal(contact.querySelector('[type=checkbox]').checked,false);assert.equal(next,0,'filling never advances or sends');
 dom.reconfigure({url:`https://jobs.smartrecruiters.com/oneclick-ui/company/OtherEmployer/publication/${market.uuid}`});first.value='';const blocked=w.eval(app.applicationAutofillScript(payload));assert.ok(blocked.blocked);assert.equal(first.value,'','same-origin different employer receives no field data');
 dom.reconfigure({url:`https://jobs.smartrecruiters.com/oneclick-ui/company/${market.board}/publication/00000000-0000-4000-8000-000000000000`});assert.ok(w.eval(app.applicationAutofillScript(payload)).blocked,'same employer different posting is blocked');dom.window.close();
 globalThis.fetch=async()=>Response.json({id:market.postingId,uuid:market.uuid,name:'Changed title',company:{identifier:market.board},active:true,visibility:'PUBLIC'});await assert.rejects(()=>app.portalRecipient(job),e=>e.status===409);
}
globalThis.fetch=original;
assert.equal(reads,8);console.log('PASS: eight-market controlled SmartRecruiters shadow forms, official publication identity, correct resume attachment, factual contact/letter fill, no guessed city/dialing code/consent, no navigation or submit, and same-origin tenant/posting isolation. This is not a live submission certification.');
