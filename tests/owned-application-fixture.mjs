// Owned HTTP receiver for synthetic application tests. No production bindings,
// credentials, accounts, public job boards or external network calls are used.
import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync,mkdirSync,writeFileSync,existsSync,unlinkSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {randomBytes,createHash,randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import {build} from 'esbuild';

const project=resolve(fileURLToPath(new URL('..',import.meta.url)));
const fixtureOrigin='https://stepilo-test-only.recruitee.com';
const candidate={name:'Hirlo Test Candidate',email:'qa-candidate@example.invalid',phone:'00000000'};
const cases=['success','required','rejection','uncertain','expired'];
const title='Financial Analyst — SYNTHETIC TEST ONLY';
const company='Hirlo Test Employer';
const ownerFor=c=>'owned-qa:'+c;
const jobFor=c=>'owned-qa-job:'+c;
const slugFor=c=>'stepilo-test-'+c;
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');

export async function startOwnedApplicationFixture({outputDir,port=0}={}){
 if(!outputDir)throw new Error('An explicit synthetic output directory is required.');
 const out=resolve(outputDir);mkdirSync(out,{recursive:true});mkdirSync(join(out,'blobs'),{recursive:true});
 const sqlite=new DatabaseSync(join(out,'synthetic-test.sqlite'));
 sqlite.exec('CREATE TABLE IF NOT EXISTS qa_migrations(name TEXT PRIMARY KEY); CREATE TABLE IF NOT EXISTS qa_events(id INTEGER PRIMARY KEY,scenario TEXT NOT NULL,method TEXT NOT NULL,path TEXT NOT NULL,created_at TEXT NOT NULL); CREATE TABLE IF NOT EXISTS qa_receipts(id TEXT PRIMARY KEY,scenario TEXT NOT NULL,cv_hash TEXT NOT NULL,cv_bytes INTEGER NOT NULL,cv_path TEXT NOT NULL,created_at TEXT NOT NULL);');
 for(const name of readdirSync(join(project,'drizzle')).filter(f=>f.endsWith('.sql')).sort())if(!sqlite.prepare('SELECT name FROM qa_migrations WHERE name=?').get(name)){sqlite.exec(readFileSync(join(project,'drizzle',name),'utf8'));sqlite.prepare('INSERT INTO qa_migrations VALUES (?)').run(name);}
 const database={prepare(sql){let values=[];const q={bind(...args){values=args;return q;},async first(){return sqlite.prepare(sql).get(...values)||null;},async all(){return {results:sqlite.prepare(sql).all(...values)};},async run(){const r=sqlite.prepare(sql).run(...values);return {meta:{changes:Number(r.changes)}};}};return q;},async batch(items){return Promise.all(items.map(q=>q.run()));}};
 const blobPath=key=>join(out,'blobs',sha(key));
 const testEnv={DB:database,APPLICATION_SCHEDULE_ENABLED:'true',APPLICATION_SENDING_ENABLED:'true',BILLING_ENABLED:'false',APP_OPERATOR_USER_ID:'owned-qa-service',CREDENTIAL_ENCRYPTION_KEY:randomBytes(32).toString('base64'),BUCKET:{async put(key,value){writeFileSync(blobPath(key),new Uint8Array(value));},async get(key){const path=blobPath(key);if(!existsSync(path))return null;const bytes=readFileSync(path);return {body:bytes,async arrayBuffer(){return bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);}};},async delete(key){if(existsSync(blobPath(key)))unlinkSync(blobPath(key));}}};
 globalThis.__stepiloOwnedFixtureEnv=testEnv;
 const code=await build({stdin:{contents:"export * as agent from './lib/application-agent'; export * as setup from './lib/onboarding'; export * as documents from './lib/documents'; export {emptyProfile,profileSchema} from './lib/model';",resolveDir:project,loader:'ts'},bundle:true,platform:'node',format:'esm',write:false,logLevel:'silent',plugins:[{name:'isolated-test-boundaries',setup(b){
  b.onResolve({filter:/^cloudflare:workers$/},()=>({path:'env',namespace:'owned-fixture'}));
  b.onResolve({filter:/^@\/app\/chatgpt-auth$/},()=>({path:'auth',namespace:'owned-fixture'}));
  // The posting is already saved in this isolated workspace. Live job discovery
  // is intentionally outside this application-delivery test.
  b.onResolve({filter:/^\.\/search$/},()=>({path:'search',namespace:'owned-fixture'}));
  b.onLoad({filter:/.*/,namespace:'owned-fixture'},a=>({contents:a.path==='env'?'export const env=globalThis.__stepiloOwnedFixtureEnv;':a.path==='auth'?'export async function getChatGPTUser(){return null;}':'export async function syncOne(){return {partial:false};}',loader:'js'}));
 }}]});
 const app=await import('data:text/javascript;base64,'+Buffer.from(code.outputFiles[0].text).toString('base64')+'#'+randomUUID());
 const nativeFetch=globalThis.fetch,receiverToken=randomBytes(32).toString('hex');
 let origin,busy=false,externalRequestsBlocked=0;const receiverDiagnostics=[];

 function seed(scenario){
  const owner=ownerFor(scenario);if(sqlite.prepare('SELECT owner_id FROM profiles WHERE owner_id=?').get(owner))return;
  const now=new Date().toISOString();
  const profile=app.profileSchema.parse({...app.emptyProfile,...candidate,headline:'Fictional candidate — internal test',location:'Synthetic test location',summary:'THIS IS A SYNTHETIC TEST CV. No real person is represented.',skills:'Excel, graphics design\nTRADE UNION REPRESENTATION\nUnrelated fictional role',languages:'English — fictional test record',experience:[{id:'test-experience',title:'Test Financial Analyst',organization:'Fictional QA Employer',period:'2020–2026 (test data)',description:'Synthetic financial analysis and process documentation.'}],education:[],preferences:{...app.emptyProfile.preferences,roles:'Financial Analyst',minMatchScore:0,geography:{...app.emptyProfile.preferences.geography,countries:['SG']}},applicationProfile:{residenceCountry:'SG',workRights:[{country:'SG',authorized:'yes',sponsorship:'no'}],relocation:'discuss',availability:'discuss',salaryMode:'discuss',futureRecruitment:'no',genderDisclosure:'decline',reviewedAt:now},onboarding:{...app.setup.defaultOnboarding(),completedAt:now,time:'00:00',timeZone:'UTC',mode:'automatic',dailyLimit:1,portalStepReviewed:true}});
  const job={id:jobFor(scenario),title,company,location:'Singapore — TEST ONLY',workLocations:[{country:'SG',city:'Singapore'}],content:'SYNTHETIC TEST VACANCY. This is not an employment opportunity. Test financial analysis, Excel and process documentation with an entirely fictional candidate.',url:fixtureOrigin+'/o/'+slugFor(scenario),source:'manual',createdAt:now};
  sqlite.prepare('INSERT INTO profiles VALUES (?,?,?)').run(owner,JSON.stringify(profile),now);sqlite.prepare('INSERT INTO jobs VALUES (?,?,?,?)').run(job.id,owner,JSON.stringify(job),now);
 }
 for(const c of cases)seed(c);

 async function body(req,max=1_000_000){let bytes=0;const chunks=[];for await(const chunk of req){bytes+=chunk.length;if(bytes>max)throw new Error('Request too large');chunks.push(chunk);}return Buffer.concat(chunks);}
 const json=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(value));};
 const posts=scenario=>sqlite.prepare("SELECT count(*) AS n FROM qa_events WHERE scenario=? AND method='POST'").get(scenario).n;
 const receipts=scenario=>sqlite.prepare('SELECT id,cv_hash,cv_bytes,created_at FROM qa_receipts WHERE scenario=? ORDER BY created_at').all(scenario);
 const agentRun=scenario=>{const row=sqlite.prepare("SELECT data FROM sync_state WHERE id=?").get('agent:last:'+ownerFor(scenario));return row?JSON.parse(row.data):null;};
 function status(){const reportPath=join(out,'test-report.json');return {synthetic:true,title,company,candidate,productionAccess:false,externalProviderCalls:0,externalRequestsBlocked,receiverDiagnostics,busy,scenarios:cases.map(s=>({scenario:s,postAttempts:posts(s),receipts:receipts(s),run:agentRun(s)})),report:existsSync(reportPath)?JSON.parse(readFileSync(reportPath,'utf8')):null};}

 async function receiver(req,res,path){
  if(req.headers['x-hirlo-fixture-run']!==receiverToken)return json(res,403,{error:'Fixture transport only.'});
  const match=path.match(/^\/fixture\/api\/offers\/stepilo-test-(success|required|rejection|uncertain|expired)(\/candidates)?$/);if(!match)return json(res,404,{error:'Unknown fixture posting.'});const scenario=match[1];
  sqlite.prepare('INSERT INTO qa_events(scenario,method,path,created_at) VALUES (?,?,?,?)').run(scenario,req.method,path,new Date().toISOString());
  if(req.method==='GET'&&!match[2])return json(res,200,{offer:{id:1,slug:slugFor(scenario),title,company_name:company,status:'published',options_phone:'required',open_questions:scenario==='required'?[{id:3,body:'Accept a new test-only employer consent?',kind:'legal',required:true}]:[{id:1,body:'Are you legally authorized to work in Singapore?',kind:'boolean',required:true},{id:2,body:'Do you need visa sponsorship?',kind:'boolean',required:true}],dynamic_fields:[]}});
  if(req.method!=='POST'||!match[2])return json(res,405,{error:'Unsupported fixture method.'});
  const raw=await body(req);const request=new Request(origin+path,{method:'POST',headers:{'Content-Type':req.headers['content-type']||''},body:raw});const form=await request.formData();
  const fields=Object.fromEntries(form);const allowed=new Set(['candidate[name]','candidate[email]','candidate[phone]','candidate[cover_letter]','candidate[referrer]','candidate[cv]','candidate[open_question_answers_attributes][0][open_question_id]','candidate[open_question_answers_attributes][0][flag]','candidate[open_question_answers_attributes][1][open_question_id]','candidate[open_question_answers_attributes][1][flag]']);
  if(Object.keys(fields).some(k=>!allowed.has(k))||form.get('candidate[name]')!==candidate.name||form.get('candidate[email]')!==candidate.email||form.get('candidate[phone]')!==candidate.phone||form.get('candidate[referrer]')!=='Hirlo')return json(res,400,{error:'Only the fixed synthetic candidate is accepted.'});
  const row=sqlite.prepare('SELECT data FROM applications WHERE owner_id=? AND job_id=?').get(ownerFor(scenario),jobFor(scenario));const application=row?JSON.parse(row.data):null;
  if(!application||String(form.get('candidate[cover_letter]')).replace(/\r\n/g,'\n')!==application.letter.replace(/\r\n/g,'\n'))return json(res,400,{error:'Synthetic letter does not match the saved packet.'});
  if(!application.letter.includes('synthetic financial analysis and process documentation')||
   !application.letter.includes('Excel')||!application.letter.includes('graphics design')||
   /TRADE UNION|Unrelated fictional role/i.test(application.letter))return json(res,400,{error:'Synthetic letter is missing shared facts or includes excluded facts.'});
  if(form.get('candidate[open_question_answers_attributes][0][open_question_id]')!=='1'||form.get('candidate[open_question_answers_attributes][0][flag]')!=='true'||form.get('candidate[open_question_answers_attributes][1][open_question_id]')!=='2'||form.get('candidate[open_question_answers_attributes][1][flag]')!=='false')return json(res,400,{error:'Saved synthetic screening answers must match exactly.'});
  const cv=form.get('candidate[cv]');if(!(cv instanceof File)||cv.type!=='application/pdf')return json(res,400,{error:'Synthetic PDF required.'});const uploaded=Buffer.from(await cv.arrayBuffer());
  const docs=sqlite.prepare('SELECT data FROM documents WHERE owner_id=?').all(ownerFor(scenario)).map(r=>JSON.parse(r.data));const expected=docs.find(d=>d.kind==='cv'&&d.applicationId===application.id);
  if(!expected||cv.name!==expected.name||!existsSync(blobPath(expected.key))||sha(uploaded)!==sha(readFileSync(blobPath(expected.key)))||!uploaded.subarray(0,5).equals(Buffer.from('%PDF-')))return json(res,400,{error:'CV differs from the exact synthetic packet.'});
  if(scenario==='rejection')return json(res,422,{error:'Intentional fixture field rejection.'});
  const receipt='HIRLO-TEST-'+randomUUID();const cvPath=join(out,receipt+'.pdf');writeFileSync(cvPath,uploaded);sqlite.prepare('INSERT INTO qa_receipts VALUES (?,?,?,?,?,?)').run(receipt,scenario,sha(uploaded),uploaded.length,cvPath,new Date().toISOString());
  if(scenario==='uncertain')return json(res,200,{testOnly:true,acceptedWithoutProviderReceipt:true});
  return json(res,201,{candidate:{id:receipt},testOnly:true});
 }

 async function runScenario(scenario){
  const owner=ownerFor(scenario);const row=sqlite.prepare('SELECT data FROM sync_state WHERE id=?').get('agent:mandate:'+owner);if(!row)await app.agent.activateAgent(owner,true,true);
  if(scenario==='expired'){
   const now=new Date().toISOString();sqlite.prepare("INSERT OR REPLACE INTO billing_accounts(owner_id,status,trial_started_at,trial_ends_at,updated_at) VALUES (?,'inactive','2020-01-01T00:00:00Z','2020-01-15T00:00:00Z',?)").run(owner,now);testEnv.BILLING_ENABLED='true';
  }
  try{const first=await app.agent.runAgentForOwner(owner);const before=posts(scenario);const second=await app.agent.runAgentForOwner(owner);assert.equal(posts(scenario),before,'A second tick may not create another POST.');return {first,second};}finally{testEnv.BILLING_ENABLED='false';}
 }

 async function runSuite(){
  if(busy)throw Object.assign(new Error('Testen kjører allerede.'),{status:409});busy=true;
  try{
   const runs={};for(const scenario of cases)runs[scenario]=await runScenario(scenario);
   assert.equal(posts('success'),1);assert.equal(receipts('success').length,1);assert.equal(agentRun('success').items[0].status,'submitted');
   assert.equal(posts('required'),0,'new employer consent must never trigger an automatic POST');
   assert.equal(receipts('required').length,0);
   const consentStep=agentRun('required').items[0];
   assert.equal(consentStep.status,'ready','the candidate can finish the prepared application');
   assert.equal(consentStep.attemptedAt,undefined);
   assert.match(consentStep.reason,/samtykke.*Accept a new test-only employer consent/i);
   const consentNotice=sqlite.prepare("SELECT data FROM notifications WHERE owner_id=? AND json_extract(data,'$.jobId')=?").get(ownerFor('required'),jobFor('required'));
   assert.ok(consentNotice,'the candidate receives an application notice');
   const savedNotice=JSON.parse(consentNotice.data);
   assert.equal(savedNotice.applicationStatus,'ready');
   assert.equal(savedNotice.applicationReason,consentStep.reason);
   assert.equal(posts('rejection'),1);assert.ok(agentRun('rejection').items[0].attemptedAt);assert.equal(receipts('rejection').length,0);
   assert.equal(posts('uncertain'),1);assert.equal(receipts('uncertain').length,1);assert.equal(agentRun('uncertain').items[0].status,'unknown');
   assert.equal(posts('expired'),0);assert.equal(externalRequestsBlocked,0);assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM delivery_usage WHERE owner_id=? AND state='confirmed'").get(ownerFor('success')).n,1);assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM delivery_usage WHERE owner_id=?').get(ownerFor('rejection')).n,0,'rejection releases delivery quota');assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM delivery_usage WHERE owner_id=? AND state='unknown'").get(ownerFor('uncertain')).n,1,'ambiguous acknowledgement holds capacity without counting as success');
   const report={passed:true,checkedAt:new Date().toISOString(),scope:'Owned HTTP fixture using unchanged Hirlo application engine and isolated synthetic storage. Recruitee API shape is emulated; this is not live provider certification.',candidateIsSynthetic:true,realUserDataUsed:false,externalProviderCalls:0,openaiCalls:0,productionFlagsChanged:false,receipt:receipts('success')[0],checks:{actualHttpMultipartAndExactPdf:true,storedSubmissionReceipt:true,confirmedOnlyDeliveryQuota:true,rejectedAttemptDoesNotConsumeQuota:true,uncertainOutcomeHoldsCapacity:true,repeatedTickDoesNotResend:true,newRequiredConsentDoesNotSend:true,rejectedAttemptConsumesDailyLimit:true,uncertainAcknowledgementDoesNotResend:true,expiredAccessDoesNotSend:true},runs};
   writeFileSync(join(out,'test-report.json'),JSON.stringify(report,null,2)+'\n');return report;
  }finally{busy=false;}
 }

 const server=createServer(async(req,res)=>{try{
  if(req.headers.host!==new URL(origin).host)return json(res,400,{error:'Unexpected host.'});
  const path=new URL(req.url,origin).pathname;
  if(path.startsWith('/fixture/'))return await receiver(req,res,path);
  if(path==='/'&&req.method==='GET'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'unsafe-inline'; object-src 'none'; frame-ancestors 'none'"});return res.end(html);}
  if(path==='/client.js'&&req.method==='GET'){res.writeHead(200,{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-store'});return res.end(client);}
  if(path==='/api/test/status'&&req.method==='GET')return json(res,200,status());
  if(path==='/api/test/run'&&req.method==='POST'){
   if(req.headers.origin!==origin)return json(res,403,{error:'Start the test from its own page.'});
   const input=JSON.parse((await body(req,1024)).toString());if(input.confirmSynthetic!==true||Object.keys(input).some(k=>k!=='confirmSynthetic'))return json(res,400,{error:'Only the fixed synthetic test is accepted.'});
   return json(res,200,await runSuite());
  }
  if(path==='/synthetic-cv.pdf'&&req.method==='GET'){const row=sqlite.prepare("SELECT cv_path FROM qa_receipts WHERE scenario='success' LIMIT 1").get();if(!row)return json(res,404,{error:'Run the synthetic test first.'});res.writeHead(200,{'Content-Type':'application/pdf','Cache-Control':'no-store','Content-Disposition':'inline; filename="Hirlo-synthetic-test-CV.pdf"'});return res.end(readFileSync(row.cv_path));}
  return json(res,404,{error:'Not found.'});
 }catch(error){json(res,error.status||500,{error:error.message||'Synthetic test failed.'});}});
 await new Promise((ok,fail)=>{server.once('error',fail);server.listen(port,'127.0.0.1',ok);});origin='http://127.0.0.1:'+server.address().port;
 globalThis.fetch=async(input,options={})=>{
  const url=new URL(String(input));
  if(url.origin!==fixtureOrigin||!/^\/api\/offers\/stepilo-test-(success|required|rejection|uncertain|expired)(\/candidates)?$/.test(url.pathname)||!['GET','POST'].includes(options.method||'GET')){externalRequestsBlocked++;throw new Error('Non-fixture network destination blocked.');}
  const headers=new Headers(options.headers);headers.set('X-Hirlo-Fixture-Run',receiverToken);
  const response=await nativeFetch(origin+'/fixture'+url.pathname,{...options,headers,redirect:'manual'});if(!response.ok)receiverDiagnostics.push({path:url.pathname,status:response.status,detail:await response.clone().json()});return response;
 };
 return {url:origin,outputDir:out,status,runSuite,request:(path,options)=>nativeFetch(origin+path,options),async close(){await new Promise((ok,fail)=>server.close(error=>error?fail(error):ok()));globalThis.fetch=nativeFetch;sqlite.close();delete globalThis.__stepiloOwnedFixtureEnv;}};
}

const html=`<!doctype html><html lang="nb"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Hirlo · Egen teststilling</title><style>*{box-sizing:border-box}body{margin:0;background:#f5f7f3;color:#233a30;font:16px/1.6 system-ui,sans-serif}main{max-width:1040px;margin:auto;padding:42px 26px}.brand{font-size:27px;font-weight:750}.tag{font-size:12px;font-weight:700;letter-spacing:.12em;color:#66815f}h1{font-size:38px;line-height:1.15;font-weight:650;max-width:750px;margin:12px 0 18px}h2{font-size:21px}p{color:#617166}.card{background:white;border:1px solid #dde5d9;border-radius:18px;padding:26px;margin:20px 0}.grid{display:grid;grid-template-columns:1fr 1fr;gap:20px}.grid .card{margin:0}button{border:0;border-radius:10px;background:#214c3a;color:white;font:600 16px system-ui;padding:17px 25px;cursor:pointer}button:disabled{opacity:.6}a{color:#214c3a}.success{background:#e7f1e1;border-color:#c5daba}.muted{font-size:14px}dl{margin:0}dt{font-size:12px;color:#75836e;margin-top:14px}dd{margin:0;word-break:break-word}table{border-collapse:collapse;width:100%;font-size:14px}th,td{text-align:left;padding:11px 5px;border-bottom:1px solid #e4e9e1}code{font-size:12px;word-break:break-all}.hidden{display:none}@media(max-width:650px){.grid{grid-template-columns:1fr}h1{font-size:30px}main{padding:22px 16px}table{font-size:12px}}</style><main><div class="brand">stepilo.</div><section class="card"><div class="tag">ISOLERT TEST · BARE OPPDIKTEDE DATA</div><h1>En egen teststilling. En trygg testsøknad.</h1><p>Hele Hirlos søknadsflyt kjører mot vårt eget testmottak. Ingen ekte arbeidsgiver, kundeprofil eller API-nøkkel brukes.</p><button id="run">Kjør testsøknaden</button><p id="message" role="status" class="muted">Klar til å teste søknad, PDF-CV, kvittering og vern mot dobbeltsending.</p></section><div class="grid"><section class="card"><h2>Teststillingen</h2><dl><dt>STILLING</dt><dd>Financial Analyst — SYNTHETIC TEST ONLY</dd><dt>ARBEIDSGIVER</dt><dd>Hirlo Test Employer</dd><dt>ARBEIDSSTED</dt><dd>Singapore · kun test</dd></dl></section><section class="card"><h2>Den oppdiktede kandidaten</h2><dl><dt>NAVN</dt><dd>Hirlo Test Candidate</dd><dt>E-POST</dt><dd>qa-candidate@example.invalid</dd><dt>CV</dt><dd>Genereres som PDF fra en oppdiktet profil.</dd></dl></section></div><section id="receipt" class="card success hidden"><div class="tag">TESTMOTTAK BEKREFTET</div><h2>Søknad og PDF-CV er mottatt.</h2><p id="receipt-id"></p><p id="cv-proof" class="muted"></p><a href="/synthetic-cv.pdf" target="_blank" rel="noopener">Se den oppdiktede test-CV-en</a></section><section class="card"><h2>Kontroller</h2><table><thead><tr><th>Kontroll</th><th>Resultat</th><th>Innsendingsforsøk</th></tr></thead><tbody id="checks"><tr><td colspan="3">Testen er ikke kjørt ennå.</td></tr></tbody></table></section><p class="muted">Dette er et eget HTTP-testmottak med Recruitee-lignende API. Testen bekrefter Hirlos interne flyt, og er ikke en sertifisering av SmartRecruiters eller andre eksterne portaler. Produksjonsautomatikk og betaling endres ikke.</p></main><script src="/client.js"></script></html>`;
const client=`const run=document.querySelector('#run'),message=document.querySelector('#message');const names={success:'Søknad, nøyaktig PDF og kvittering',required:'Ukjent samtykke stopper sending',rejection:'Avvist forsøk teller mot dagsgrensen',uncertain:'Usikkert mottak sendes ikke på nytt',expired:'Utløpt tilgang stopper sending'};function render(s){const report=s.report;if(!report)return;document.querySelector('#receipt').classList.remove('hidden');document.querySelector('#receipt-id').textContent='Kvittering: '+report.receipt.id;document.querySelector('#cv-proof').textContent='PDF kontrollert byte for byte · '+report.receipt.cv_bytes+' byte · SHA-256 '+report.receipt.cv_hash;const body=document.querySelector('#checks');body.replaceChildren();for(const item of s.scenarios){const row=document.createElement('tr');for(const value of [names[item.scenario],report.passed?'Bestått':'Kontroller',String(item.postAttempts)]){const td=document.createElement('td');td.textContent=value;row.append(td);}body.append(row);}message.textContent='Alle fem kontroller bestått. Ny kjøring beholder én mottatt testsøknad uten dobbeltsending.';}async function load(){const r=await fetch('/api/test/status');if(r.ok)render(await r.json());}run.onclick=async()=>{run.disabled=true;message.textContent='Kjører ekte HTTP-innsending med oppdiktet kandidat …';try{const r=await fetch('/api/test/run',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({confirmSynthetic:true})});const data=await r.json();if(!r.ok)throw Error(data.error);await load();}catch(e){message.textContent='Testen stoppet: '+e.message;}finally{run.disabled=false;}};load();`;

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const args=process.argv.slice(2),index=args.indexOf('--output');if(index<0||!args[index+1])throw new Error('Use --output <isolated-synthetic-directory>.');
 const fixture=await startOwnedApplicationFixture({outputDir:args[index+1]});
 console.log('Local: '+fixture.url);console.log('Synthetic output: '+fixture.outputDir);
 const stop=async()=>{await fixture.close();process.exit(0);};process.once('SIGINT',stop);process.once('SIGTERM',stop);
}

