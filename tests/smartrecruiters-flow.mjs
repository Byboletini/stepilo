import {build} from 'esbuild';
import {JSDOM} from 'jsdom';
import assert from 'node:assert/strict';
const compiled=await build({entryPoints:['lib/smartrecruiters-dom.ts'],bundle:true,minify:true,format:'esm',platform:'browser',write:false,logLevel:'silent',plugins:[{name:'server-boundary',setup(b){b.onResolve({filter:/^\.\/server$/},()=>({path:'server',namespace:'test'}));b.onLoad({filter:/.*/,namespace:'test'},()=>({contents:'export class HttpError extends Error {}',loader:'js'}));}}]});
const {smartRecruitersScript:sourceScript}=await import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].text).toString('base64'));
const smartRecruitersScript=process.env.STEPILO_TEST_PRODUCTION_BUNDLE==='1'?(await import('./production-portal-actor.mjs')).productionPortalActor():sourceScript;
const recipient={kind:'smartrecruiters',board:'OwnedQA',postingId:'12345',publicationId:'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',title:'Synthetic finance vacancy'};
const candidate={recipient,name:'Stepilo QA Candidate',email:'qa@example.invalid',phone:'+4712345678',letter:'Synthetic application only.',cvName:'synthetic.pdf',cv:Buffer.from('%PDF-synthetic-qa').toString('base64'),cvDigest:Buffer.from(await crypto.subtle.digest('SHA-256',Buffer.from('%PDF-synthetic-qa'))).toString('hex')};
let dom,posts=0,advances=0;
function page(html='',board='OwnedQA'){
 dom?.window.close();dom=new JSDOM(html,{url:`https://jobs.smartrecruiters.com/oneclick-ui/company/${board}/publication/${recipient.publicationId}`,runScripts:'outside-only'});
 const w=dom.window;
 Object.defineProperty(w.Element.prototype,'getClientRects',{value(){return this.hidden||this.getAttribute('type')==='hidden'?[]:[{}];}});
 Object.defineProperty(w.crypto,'subtle',{value:crypto.subtle});Object.defineProperty(w,'File',{value:File});
 Object.defineProperty(w,'DataTransfer',{value:class{files=[];items={add:f=>this.files.push(f)};}});
 return w;
}
const call=(mode,extra={})=>dom.window.eval(smartRecruitersScript({...candidate,mode,...extra}));
function profilePage(){
 const w=page();const d=w.document;
 for(const [id,label] of [['first-name-input','First name'],['last-name-input','Last name'],['email-input','Email'],['confirm-email-input','Confirm email']]){
  const host=d.createElement('spl-input');host.setAttribute('required','');host.setAttribute('label',label);host.attachShadow({mode:'open'}).innerHTML=`<input id="${id}" ${id.includes('email')?'type="email"':''}>`;d.body.append(host);
 }
 const phone=d.createElement('spl-phone-field');phone.setAttribute('value',JSON.stringify({country:'PL'}));phone.attachShadow({mode:'open'}).innerHTML='<input type="tel"><spl-select-option value="PL">Poland +48</spl-select-option><spl-select-option value="NO">Norway +47</spl-select-option>';
 phone.shadowRoot.querySelectorAll('spl-select-option').forEach(option=>option.onclick=()=>phone.setAttribute('value',JSON.stringify({country:option.getAttribute('value')})));d.body.append(phone);
 const resume=d.createElement('oc-resume-upload');resume.attachShadow({mode:'open'}).innerHTML='<input type="file">';const file=resume.shadowRoot.querySelector('input');let files=[];Object.defineProperty(file,'files',{get:()=>files,set:v=>files=v});file.checkValidity=()=>true;d.body.append(resume);
 // The unrelated parser/photo file fields must stay empty.
 d.body.insertAdjacentHTML('beforeend','<input id="parser-file" type="file"><textarea id="hiring-manager-message-input"></textarea>');
 const button=d.createElement('spl-button');button.textContent='Next';button.attachShadow({mode:'open'}).innerHTML='<button><slot></slot></button>';button.shadowRoot.querySelector('button').onclick=()=>{advances++;questions();};d.body.append(button);
 return w;
}
function questions(){
 const d=dom.window.document;d.body.innerHTML='<label>Do you require sponsorship?<select id="sponsorship" required><option value="">Choose</option><option value="yes">Yes</option><option value="no">No</option></select></label><button>Next</button>';
 d.querySelector('button').onclick=()=>{advances++;finalPage();};
}
function finalPage(receipt=true){const d=dom.window.document;d.body.innerHTML='<h1>Review application</h1><button>Submit application</button>';d.querySelector('button').onclick=()=>{posts++;d.body.innerHTML=receipt?'<h1>Thank you for applying</h1>':'<h1>Please wait</h1>';};}
profilePage();let inspected=await call('inspect');assert.equal(inspected.phase,'profile');assert.equal(inspected.fields[0].required,true,'custom host required must be respected');
assert.ok((await call('advance',{expected:inspected.signature})).blocked);assert.equal(advances,0);
for(let i=0;i<4;i++)await call('fill');
assert.equal(dom.window.document.getElementById('parser-file').files.length,0,'only the actual resume control receives the CV');
inspected=await call('inspect');assert.ok((await call('advance',{expected:inspected.signature,cvDigest:'0'.repeat(64)})).blocked);assert.equal(advances,0);
const phone=dom.window.document.querySelector('spl-phone-field').shadowRoot.querySelector('input');phone.value='99999999';inspected=await call('inspect');assert.ok((await call('advance',{expected:inspected.signature})).blocked,'changed phone blocks disclosure');phone.value='12345678';
inspected=await call('inspect');assert.ok((await call('send',{expected:inspected.signature})).blocked,'profile Next cannot be used as Submit');
const advanced=await call('advance',{expected:inspected.signature});assert.equal(advanced.advanced,true,JSON.stringify(advanced));assert.equal(posts,0);
inspected=await call('inspect');assert.ok((await call('advance',{expected:inspected.signature})).blocked,'missing required answer blocks');
const question=inspected.fields[0];assert.equal((await call('fill',{answers:[{key:question.key,label:question.label,value:true}]})).filled,1);
inspected=await call('inspect');await call('advance',{expected:inspected.signature});assert.equal(posts,0,'question advance never submits');
inspected=await call('inspect');assert.equal((await call('send',{expected:inspected.signature})).performed,true);assert.equal(posts,1);assert.equal((await call('receipt')).confirmed,true);
page('<h1>Thank you for applying</h1><button>Submit application</button>');assert.equal((await call('receipt')).confirmed,false,'a success phrase beside a live form is not a receipt');
page('<h1 hidden>Thank you for applying</h1>');assert.equal((await call('receipt')).confirmed,false,'hidden success template is not a receipt');
page('<h1>Thank you for applying</h1>','OtherEmployer');assert.ok((await call('receipt')).blocked,'same-origin tenant switch never confirms another employer');
page('<label>Agree to terms<input type="checkbox" required></label><button>Submit application</button>');inspected=await call('inspect');assert.ok((await call('send',{expected:inspected.signature})).blocked);assert.equal(posts,1,'terms are never accepted automatically');
page('<p>By clicking Submit you agree to our new terms</p><button>Submit application</button>');inspected=await call('inspect');assert.ok((await call('send',{expected:inspected.signature})).blocked,'implicit click-to-agree terms require review');
page('<input autocomplete="one-time-code"><button>Next</button>');assert.ok((await call('inspect')).blocked);
page();const custom=dom.window.document.createElement('qa-challenge');custom.attachShadow({mode:'open'}).innerHTML='<iframe src="https://www.google.com/recaptcha/"></iframe>';dom.window.document.body.append(custom);assert.ok((await call('inspect')).blocked,'shadow-root security checks remain manual');
page('<input id="unknown" required><button>Submit application</button>');inspected=await call('inspect');assert.ok((await call('fill',{answers:[{key:'old',label:'old',value:'invented'}]})).blocked);assert.ok((await call('send',{expected:inspected.signature})).blocked);
finalPage(false);inspected=await call('inspect');await call('send',{expected:inspected.signature});assert.equal((await call('receipt')).confirmed,false,'a click without confirmation is not a receipt');
dom.window.close();console.log('PASS: synthetic multi-step shadow-DOM form, exact PDF and telephone, required custom fields, first-page and question navigation, final observed receipt, wrong tenant, hidden success template, unknown questions, terms and security controls. No external calls or real candidate data.');
