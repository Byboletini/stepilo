import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {webcrypto} from 'node:crypto';
import {build} from 'esbuild';
import {JSDOM} from 'jsdom';

const sqlite=new DatabaseSync(':memory:');
for(const file of readdirSync('drizzle').filter(file=>file.endsWith('.sql')).sort())sqlite.exec(readFileSync('drizzle/'+file,'utf8'));
const database={prepare(query){
 let values=[];
 const statement={bind(...args){values=args;return statement;},
  async first(){return sqlite.prepare(query).get(...values)||null;},
  async all(){return {results:sqlite.prepare(query).all(...values)};},
  async run(){return {meta:{changes:Number(sqlite.prepare(query).run(...values).changes)}};},
 };return statement;
},async batch(statements){return Promise.all(statements.map(statement=>statement.run()));}};
const files=new Map();
const bucket={async put(key,bytes){files.set(key,new Uint8Array(bytes));},
 async head(key){const bytes=files.get(key);return bytes?{size:bytes.byteLength}:null;},
 async get(key){const bytes=files.get(key);return bytes?{async arrayBuffer(){return bytes.slice().buffer;}}:null;},
 async delete(key){files.delete(key);}};
globalThis.__officeContinuationEnv={DB:database,BUCKET:bucket,CREDENTIAL_ENCRYPTION_KEY:Buffer.alloc(32,7).toString('base64'),APP_OPERATOR_USER_ID:'candidate-a'};
globalThis.__officeContinuationUser={userId:'candidate-a',email:'candidate@example.test'};

const target='https://synthetic.recruitee.com/o/controller';
const html=`<h1>Synthetic Controller</h1><form id="offer-application-form">
 <input name="candidate.name" required><input name="candidate.email" type="email" required>
 <input name="candidate.phone" required><input name="candidate.cv" type="file" required>
 <input name="candidate.coverLetterFile" type="file" required>
 <fieldset><legend>Preferred location *</legend>
 <input name="candidate.locations.value" type="checkbox" value="17" id="office-1"><label for="office-1">Oslo</label>
 <input name="candidate.locations.value" type="checkbox" value="18" id="office-2"><label for="office-2">Bergen</label>
 </fieldset><button type="submit" data-testid="submit-application-form-button">Send</button></form>`;
const dom=new JSDOM(html,{url:target+'/c/new',runScripts:'outside-only'});
Object.defineProperty(dom.window.crypto,'subtle',{value:webcrypto.subtle});
dom.window.File=File;
dom.window.DataTransfer=class {files=[];items={add:file=>this.files.push(file)};};
for(const field of dom.window.document.querySelectorAll('input[type=file]')){
 let files=[];
 Object.defineProperty(field,'files',{get:()=>files,set:value=>{files=value;}});
 Object.defineProperty(field,'validity',{get:()=>({valid:files.length===1})});
}
const challenge=dom.window.document.createElement('iframe');
challenge.src='https://synthetic.example/recaptcha';
challenge.getClientRects=()=>[{}];
dom.window.document.body.append(challenge);
let submissions=0,created=0,released=0;
const formElement=dom.window.document.querySelector('form');
formElement.noValidate=true;
formElement.addEventListener('submit',event=>{
 event.preventDefault();submissions++;
 dom.window.document.body.innerHTML='<div aria-live="assertive"><p>Your application has been successfully submitted!</p></div>';
});
globalThis.__officeContinuationCDP=async()=>({
 async command(method,params){
  if(method==='Target.getTargets')return {targetInfos:[{type:'page',targetId:'page-one',url:target+'/c/new'}]};
  if(method==='Target.attachToTarget')return {sessionId:'attached'};
  if(method==='Page.navigate')return {};
  if(method==='Runtime.evaluate')return {result:{value:await dom.window.eval(params.expression)}};
  throw Error('Unexpected browser command: '+method);
 },close(){},
});
const bundled=await build({
 stdin:{contents:`export * as portal from './lib/portal-browser';
 export {prepareOfficeDocument} from './lib/office-application-package';
 export {getDocument} from './lib/documents';
 export {approvalHash} from './lib/approval';
 export {emptyProfile} from './lib/model';`,resolveDir:process.cwd(),loader:'ts'},
 bundle:true,write:false,platform:'node',format:'esm',logLevel:'silent',
 plugins:[{name:'synthetic-office-boundaries',setup(builder){
  builder.onResolve({filter:/^cloudflare:workers$/},()=>({path:'env',namespace:'test'}));
  builder.onResolve({filter:/^@\/app\/chatgpt-auth$/},()=>({path:'auth',namespace:'test'}));
  builder.onResolve({filter:/^\.\/cdp$/},()=>({path:'cdp',namespace:'test'}));
  builder.onResolve({filter:/^\.\/recruitee$/},args=>args.importer.endsWith('/lib/portal-browser.ts')?{path:'form',namespace:'test'}:undefined);
  builder.onLoad({filter:/.*/,namespace:'test'},args=>({resolveDir:process.cwd(),contents:args.path==='env'?'export const env=globalThis.__officeContinuationEnv;'
   :args.path==='auth'?'export async function getChatGPTUser(){return globalThis.__officeContinuationUser;}'
   :args.path==='cdp'?'export const connectCDP=(...args)=>globalThis.__officeContinuationCDP(...args);'
   :`export {validateAnswers,applicationQuestionReason,digest} from ${JSON.stringify(process.cwd()+'/lib/recruitee.ts')};
     export async function readApplicationForm(){return globalThis.__officeContinuationForm;}`}));
 }}],
});
const app=await import('data:text/javascript;base64,'+Buffer.from(bundled.outputFiles[0].text).toString('base64'));
const now=new Date().toISOString();
const profile={...structuredClone(app.emptyProfile),name:'Synthetic Candidate',email:'candidate@example.test',phone:'+4712345678',location:'Oslo, NO',summary:'Synthetic profile',
 experience:[{id:'experience',title:'Analyst',organization:'Example Employer',period:'2024–2026',description:'Financial reporting'}],
 applicationProfile:{residenceCountry:'NO',workRights:[{country:'NO',authorized:'yes',sponsorship:'no'}],relocation:'discuss',availability:'discuss',startDate:'',noticePeriod:'',salaryMode:'discuss',salaryExpectation:'',futureRecruitment:'no',genderDisclosure:'decline',reviewedAt:now}};
const job={id:'office-job',title:'Synthetic Controller',company:'Synthetic Employer',url:target,source:'manual',content:'Financial reporting',location:'Oslo, NO',workLocations:[{country:'NO'}],createdAt:now};
const application={id:'office-draft',jobId:job.id,profile,letter:'Synthetic application letter.',cvSummary:profile.summary,language:'en',status:'draft',approvedAt:null,updatedAt:now};
sqlite.prepare('INSERT INTO profiles VALUES (?,?,?)').run('candidate-a',JSON.stringify(profile),now);
sqlite.prepare('INSERT INTO jobs VALUES (?,?,?,?)').run(job.id,'candidate-a',JSON.stringify(job),now);
sqlite.prepare('INSERT INTO applications VALUES (?,?,?,?,?)').run(application.id,'candidate-a',job.id,JSON.stringify(application),now);
globalThis.__officeContinuationForm={provider:'recruitee',title:job.title,company:job.company,target:new URL(target).origin,offerId:1,phoneRequired:true,questions:[],fingerprint:'a'.repeat(64),
 office:{url:target+'/c/new',label:'Preferred location',multiple:true,options:[{value:'17',label:'Oslo'},{value:'18',label:'Bergen'}]}};
const originalFetch=globalThis.fetch;
globalThis.fetch=async(url,options={})=>{
 const address=String(url);
 if(address.includes('/projects/'))return Response.json({id:'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa'});
 if(address==='https://api.browserbase.com/v1/sessions'){
  created++;
  assert.equal(JSON.parse(options.body).browserSettings.solveCaptchas,false);
  return Response.json({id:'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',connectUrl:'wss://connect.browserbase.com?apiKey=synthetic-test-key'});
 }
 if(address.endsWith('/debug'))return Response.json({debuggerFullscreenUrl:'https://www.browserbase.com/devtools/synthetic-office'});
 if(options.method==='POST'&&JSON.parse(options.body).status==='REQUEST_RELEASE'){released++;return Response.json({});}
 throw Error('Unexpected outbound request: '+address);
};
try{
 await app.portal.connectBrowser('candidate-a',{key:'synthetic-test-key',projectId:'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',consent:true});
 await Promise.all(['cv','letter'].map(kind=>app.prepareOfficeDocument('candidate-a',application,job,kind)));
 const result=await app.portal.sendRecruiteeOfficeApplication('candidate-a',{jobId:job.id,applicationRevision:now,formFingerprint:'a'.repeat(64),locations:['18']});
 assert.equal(result.session.status,'active','a security challenge must retain the browser session');
 assert.match(result.message,/sikkerhetskontrollen/);
 assert.equal(result.session.delivery,undefined,'a challenge before sending is not an uncertain delivery');
 assert.equal(released,0);
 assert.equal(created,1);
 assert.equal(submissions,0);
 assert.ok(!JSON.stringify(result).includes('officePacket'),'private continuation payload stays on the server');
 const stored=JSON.parse(sqlite.prepare('SELECT data FROM portal_sessions WHERE id=?').get(result.session.id).data);
 assert.deepEqual(stored.officePacket.selected,['18']);
 assert.equal(stored.officePacket.cv.bytes,undefined,'document bytes are not persisted in the continuation');
 const notice=JSON.parse(sqlite.prepare('SELECT data FROM notifications').get().data);
 assert.equal(notice.applicationSessionId,result.session.id,'reloads can recover the exact interrupted session');
 assert.equal(notice.applicationStatus,'needs_review');
 const resumed=await app.portal.openPortalContinuation('candidate-a',result.session.id);
 assert.equal(resumed.session.id,result.session.id);
 assert.equal(resumed.session.liveMode,'embedded');
 assert.match(resumed.session.liveUrl,/browserbase/);
 assert.equal(created,1,'resuming never opens a second employer session');
 await assert.rejects(()=>app.portal.openPortalContinuation('candidate-b',result.session.id),error=>error.status===404);
 const hash=await app.approvalHash(job,profile);
 await assert.rejects(()=>app.portal.continuePortalApplication('candidate-a',result.session.id,hash,true),error=>error.status===422);
 assert.equal(submissions,0,'a pending challenge cannot be continued or submitted');

 // Remove only the synthetic fixture challenge; this test never solves a real CAPTCHA.
 challenge.remove();
 const cv=await app.getDocument('candidate-a',result.session.documents.find(document=>document.kind==='cv').id);
 const originalCv=files.get(cv.key);
 files.set(cv.key,new TextEncoder().encode('changed attachment'));
 await assert.rejects(()=>app.portal.continuePortalApplication('candidate-a',result.session.id,hash,true),error=>error.status===409);
 files.set(cv.key,originalCv);
 await assert.rejects(()=>app.portal.continuePortalApplication('candidate-a',result.session.id,'0'.repeat(64),true),error=>error.status===409);
 const review=await app.portal.continuePortalApplication('candidate-a',result.session.id,hash,true);
 assert.ok(review.plan.hash);
 assert.equal(submissions,0,'finishing a challenge only prepares a separate review');
 assert.equal(dom.window.document.querySelector('#office-1').checked,false);
 assert.equal(dom.window.document.querySelector('#office-2').checked,true,'approved locations survive the handoff');
 assert.equal(dom.window.document.querySelector('input[type=email]').value,profile.email);
 await assert.rejects(()=>app.portal.sendPortalApplication('candidate-a',result.session.id,'0'.repeat(64)),error=>error.status===409);
 assert.equal(submissions,0);
 const sent=await app.portal.sendPortalApplication('candidate-a',result.session.id,review.plan.hash);
 assert.equal(sent.session.delivery.status,'submitted');
 assert.equal(submissions,1);
 await assert.rejects(()=>app.portal.sendPortalApplication('candidate-a',result.session.id,review.plan.hash),error=>error.status===409);
 assert.equal(submissions,1,'the old approval cannot send twice');
 assert.equal(created,1);
}finally{
 globalThis.fetch=originalFetch;
 dom.window.close();sqlite.close();
 delete globalThis.__officeContinuationEnv;delete globalThis.__officeContinuationUser;
 delete globalThis.__officeContinuationCDP;delete globalThis.__officeContinuationForm;
}
console.log('PASS: office security challenges preserve a resumable live session and approved locations, enforce ownership and document hashes, and require a separate approval before one confirmed submission.');
