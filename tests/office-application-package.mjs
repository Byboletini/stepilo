import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {build} from 'esbuild';

const sqlite=new DatabaseSync(':memory:');
for(const migration of readdirSync('drizzle').filter(name=>name.endsWith('.sql')).sort()){
 sqlite.exec(readFileSync('drizzle/'+migration,'utf8'));
}

const files=new Map();
let puts=0, deletions=0;
const database={prepare(query){
 let args=[];
 const statement={
  bind(...values){args=values;return statement;},
  async first(){return sqlite.prepare(query).get(...args)||null;},
  async run(){return {success:true,meta:{changes:Number(sqlite.prepare(query).run(...args).changes)}};},
  async all(){return {results:sqlite.prepare(query).all(...args)};},
 };
 return statement;
}};
const storage={
 async head(key){const bytes=files.get(key);return bytes?{size:bytes.byteLength}:null;},
 async put(key,bytes){puts++;files.set(key,new Uint8Array(bytes));},
 async delete(key){deletions++;files.delete(key);},
};
globalThis.__officeTestEnv={DB:database,BUCKET:storage};
globalThis.__officeTestUser={userId:'candidate-a',email:'candidate-a@example.test'};

const bundle=await build({
 stdin:{contents:`export {POST as prepare} from './app/api/submissions/office/prepare/route';
 export {preparedOfficeDocuments} from './lib/office-application-package';
 export {getDocument,listDocuments} from './lib/documents';
 export {emptyProfile} from './lib/model';`,resolveDir:process.cwd(),loader:'ts'},
 bundle:true,platform:'node',format:'esm',write:false,logLevel:'silent',
 plugins:[{name:'office-test-bindings',setup(plugin){
  plugin.onResolve({filter:/^cloudflare:workers$/},()=>({path:'env',namespace:'office-test'}));
  plugin.onResolve({filter:/^@\/app\/chatgpt-auth$/},()=>({path:'auth',namespace:'office-test'}));
  plugin.onLoad({filter:/.*/,namespace:'office-test'},input=>({contents:input.path==='env'
   ?'export const env=globalThis.__officeTestEnv;'
   :'export async function getChatGPTUser(){return globalThis.__officeTestUser;}'}));
 }}],
});
const app=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));

const profile={...app.emptyProfile,name:'Synthetic Candidate',headline:'Supply chain analyst',email:'candidate-a@example.test',phone:'+4712345678',
 location:'Oslo, NO',summary:'Synthetic career profile.',skills:'Inventory and reporting',languages:'English and Norwegian',
 experience:[{id:'example-1',title:'Analyst',organization:'Synthetic Logistics',period:'2024–2026',description:'Assessed tariffs and wrote internal procedures.'}]};
const job={id:'test-vacancy',title:'Logistics Analyst',company:'Example Employer',location:'Oslo, NO',url:'https://example.recruitee.com/o/analyst',
 source:'manual',content:'A synthetic posting used to test PDF preparation.',createdAt:'2026-12-05T19:00:00.000Z'};
let application={id:'test-draft',jobId:job.id,letter:'I would like to apply for the Analyst role.',cvSummary:profile.summary,profile,language:'en',
 status:'draft',updatedAt:'2026-12-05T19:00:00.000Z',approvedAt:null};
function updateDraft(changes){
 const updatedAt=new Date(Date.parse(application.updatedAt)+1000).toISOString();
 application={...application,...changes,updatedAt};
 sqlite.prepare('UPDATE applications SET data=?,updated_at=? WHERE id=?').run(JSON.stringify(application),updatedAt,application.id);
}
sqlite.prepare('INSERT INTO jobs VALUES (?,?,?,?)').run(job.id,'candidate-a',JSON.stringify(job),job.createdAt);
sqlite.prepare('INSERT INTO applications VALUES (?,?,?,?,?)').run(application.id,'candidate-a',job.id,JSON.stringify(application),application.updatedAt);

const prepare=(kind,{origin='https://app.example.test',jobId=job.id,applicationRevision=application.updatedAt}={})=>app.prepare(new Request(
 'https://app.example.test/api/submissions/office/prepare',
 {method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({jobId,applicationRevision,kind})}));
async function prepared(kind){
 const response=await prepare(kind);
 assert.equal(response.status,200,response.ok?undefined:await response.text());
 return (await response.json()).document;
}
const lookup=()=>app.preparedOfficeDocuments('candidate-a',application,job);
const outsideFetch=globalThis.fetch;
globalThis.fetch=()=>{throw Error('Preparation must not contact an employer or any external service');};
try{
 assert.equal((await prepare('cv',{origin:'https://other.example.test'})).status,403);
 assert.equal((await prepare('attachment')).status,400);
 assert.equal((await prepare('cv',{applicationRevision:'2026-12-05T18:00:00.000Z'})).status,409);
 assert.equal((await prepare('cv',{jobId:'unknown-vacancy'})).status,404);
 globalThis.__officeTestUser={userId:'candidate-b',email:'candidate-b@example.test'};
 assert.equal((await prepare('cv')).status,404,'another owner cannot prepare this draft');
 globalThis.__officeTestUser=null;
 assert.equal((await prepare('cv')).status,401);
 globalThis.__officeTestUser={userId:'candidate-a',email:'candidate-a@example.test'};
 await assert.rejects(lookup,error=>error.status===409);
 assert.equal(puts,0,'looking up an unprepared package never renders PDFs');

 const cv=await prepared('cv');
 assert.equal(puts,1,'one preparation request writes exactly one PDF');
 assert.equal(cv.kind,'cv');
 assert.equal(cv.applicationId,application.id);
 assert.ok(!('key' in cv)&&!('officeRenderKey' in cv),'private storage and render identifiers stay off the wire');
 await assert.rejects(lookup,error=>error.status===409,'one prepared part is not a complete package');
 assert.equal(puts,1);
 const letter=await prepared('letter');
 assert.equal(puts,2);
 assert.deepEqual(await lookup(),[cv,letter]);
 for(const document of [cv,letter]){
  const saved=await app.getDocument('candidate-a',document.id);
  assert.equal(Buffer.from(files.get(saved.key)).subarray(0,5).toString(),'%PDF-');
  assert.match(saved.officeRenderKey,/^[a-f0-9]{64}$/);
 }
 assert.ok((await app.listDocuments('candidate-a')).every(document=>!('officeRenderKey' in document)));

 const preSaveRevision=application.updatedAt;
 updateDraft({});
 assert.equal((await prepare('letter',{applicationRevision:preSaveRevision})).status,409);
 assert.equal((await prepared('cv')).id,cv.id);
 assert.equal((await prepared('letter')).id,letter.id);
 assert.equal(puts,2,'a no-op save does not re-render any PDF');

 updateDraft({letter:'This is the second version of the letter.'});
 await assert.rejects(lookup,error=>error.status===409);
 assert.equal((await prepared('cv')).id,cv.id);
 const [editedLetter,concurrentLetter]=await Promise.all([prepared('letter'),prepared('letter')]);
 assert.notEqual(editedLetter.id,letter.id);
 assert.equal(editedLetter.id,concurrentLetter.id,'an atomic insert chooses one package after concurrent renders');
 assert.equal(files.size,3,'the unused temporary blob from a racing prepare is removed');
 assert.ok(deletions<=1);
 assert.deepEqual(await lookup(),[cv,editedLetter]);
 assert.equal(sqlite.prepare('SELECT COUNT(*) AS count FROM documents WHERE owner_id=?').get('candidate-a').count,3);
 await assert.rejects(()=>app.preparedOfficeDocuments('candidate-b',application,job),error=>error.status===409);

 files.delete((await app.getDocument('candidate-a',cv.id)).key);
 await assert.rejects(lookup,error=>error.status===409,'an unavailable cached object is not eligible for sending');
 const replacement=await prepared('cv');
 assert.notEqual(replacement.id,cv.id);
 assert.deepEqual(await lookup(),[replacement,editedLetter]);
 assert.equal((await app.getDocument('candidate-a',cv.id)).officeRenderKey,undefined,'old document references are preserved');

 updateDraft({profile:{...profile,phone:'+4712348765'}});
 await assert.rejects(lookup,error=>error.status===409,'changed contacts invalidate both PDFs');
 const [updatedCv,updatedLetter]=await Promise.all([prepared('cv'),prepared('letter')]);
 assert.notEqual(updatedCv.id,replacement.id);
 assert.notEqual(updatedLetter.id,editedLetter.id);
 await assert.rejects(()=>app.preparedOfficeDocuments('candidate-a',application,{...job,title:'Different title'}),error=>error.status===409);
 updateDraft({profile:{...application.profile,onboarding:{excludedExperienceIds:['example-1'],excludedEducationIds:[]}}});
 await assert.rejects(lookup,error=>error.status===409,'the old CV is ineligible after the candidate excludes experience');
 assert.notEqual((await prepared('cv')).id,updatedCv.id);
 assert.equal((await prepared('letter')).id,updatedLetter.id,'the PDF letter does not include the CV entries');
 updateDraft({language:'nb'});
 await assert.rejects(lookup,error=>error.status===409,'the output locale contributes to both document fingerprints');
 sqlite.prepare('UPDATE jobs SET data=? WHERE id=?').run(JSON.stringify({...job,url:'https://employer.example.test/other'}),job.id);
 assert.equal((await prepare('cv')).status,422,'unsupported targets cannot use office preparation');
}finally{
 globalThis.fetch=outsideFetch;
}
console.log('PASS: owner-scoped one-PDF preparation, exact cache invalidation, concurrency, missing attachments, legacy references and read-only send lookup.');
