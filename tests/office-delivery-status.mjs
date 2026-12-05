import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {build} from 'esbuild';

const db=new DatabaseSync(':memory:');
for(const file of readdirSync('drizzle').filter(file=>file.endsWith('.sql')).sort()){
 db.exec(readFileSync('drizzle/'+file,'utf8'));
}
globalThis.__officeStatusEnv={DB:{
 prepare(sql){
  assert.match(sql,/^\s*SELECT\b/i,'status lookup must be read-only');
  return {bind(...values){return {async first(){return db.prepare(sql).get(...values)||null;}};}};
 },
}};
globalThis.__officeStatusUser={userId:'candidate-a',email:'candidate-a@example.invalid'};
const built=await build({
 entryPoints:['app/api/submissions/office/status/route.ts'],bundle:true,platform:'node',format:'esm',write:false,
 plugins:[{name:'office-status-boundaries',setup(builder){
  builder.onResolve({filter:/^cloudflare:workers$/},()=>({path:'env',namespace:'test'}));
  builder.onResolve({filter:/^@\/app\/chatgpt-auth$/},()=>({path:'auth',namespace:'test'}));
  builder.onLoad({filter:/.*/,namespace:'test'},args=>({
   contents:args.path==='env'?'export const env=globalThis.__officeStatusEnv;':'export async function getChatGPTUser(){return globalThis.__officeStatusUser;}',
  }));
 }}],
});
const {POST}=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].text).toString('base64'));
const now='2026-11-01T08:00:00.000Z';
const target='https://synthetic.recruitee.com/o/synthetic-job';
function seedJob(jobId,ownerId='candidate-a'){
 db.prepare('INSERT INTO jobs VALUES (?,?,?,?)').run(jobId,ownerId,'{}',now);
}
function seedSession(id,jobId,data={},ownerId='candidate-a',createdAt=now){
 const session={id,jobId,status:'active',target,documents:[],createdAt,expiresAt:now,officeUrl:target+'/c/new',...data};
 db.prepare('INSERT INTO portal_sessions VALUES (?,?,?,?,?)').run(id,ownerId,jobId,JSON.stringify(session),createdAt);
}
function request(jobId,origin='https://app.test'){
 return POST(new Request('https://app.test/api/submissions/office/status',{
  method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},
  body:JSON.stringify({jobId}),
 }));
}
try{
 seedJob('job-a');
 seedJob('job-b','candidate-b');
 seedSession('other-session','job-b',{delivery:{status:'submitted',updatedAt:now}},'candidate-b');
 assert.equal((await request('job-b')).status,404);
 assert.equal((await request('unknown')).status,404);
 assert.equal((await request('job-a','https://unrelated.example')).status,403);
 assert.equal((await request('')).status,400);
 assert.deepEqual(await (await request('job-a')).json(),{status:'not_started'});
 seedSession('unattempted','job-a');
 assert.deepEqual(await (await request('job-a')).json(),{status:'not_started'});

 db.prepare('INSERT INTO sync_state VALUES (?,?)').run('submit:candidate-a:job-a',JSON.stringify({sessionId:'unattempted'}));
 assert.deepEqual(await (await request('job-a')).json(),{status:'unknown'});
 const document={id:'file-id',name:'Synthetic.pdf',mime:'application/pdf',size:120,kind:'cv',createdAt:now,applicationId:'app-a',key:'never-return-private-key'};
 seedSession('attempted','job-a',{
  delivery:{status:'sending',updatedAt:now},
  documents:[document],providerId:'never-return-provider-id',encryptedConnection:'never-return-connection',application:{letter:'never-return-application'},
 });
 const processingResponse=await request('job-a');
 assert.equal(processingResponse.headers.get('Cache-Control'),'private, no-store');
 const processing=await processingResponse.json();
 assert.equal(processing.status,'processing');
 assert.equal(processing.session.id,'attempted');
 assert.equal(processing.session.recruiteeOffice,true);
 assert.deepEqual(processing.session.delivery,{status:'sending',updatedAt:now});
 assert.ok(!JSON.stringify(processing).includes('never-return'));
 assert.ok(!('officeUrl' in processing.session));

 seedSession('uncertain','job-a',{delivery:{status:'unknown',updatedAt:now}},'candidate-a','2026-11-01T08:01:00.000Z');
 const uncertain=await (await request('job-a')).json();
 assert.equal(uncertain.status,'unknown');
 assert.equal(uncertain.session.id,'uncertain');
 seedSession('confirmed','job-a',{status:'closed',delivery:{status:'submitted',updatedAt:now,evidence:'Synthetic receipt'}});
 const confirmed=await (await request('job-a')).json();
 assert.equal(confirmed.status,'submitted');
 assert.equal(confirmed.session.id,'confirmed');
 assert.equal(confirmed.session.delivery.evidence,'Synthetic receipt');
 seedJob('reported');
 seedSession('manual','reported',{status:'reported',officeUrl:undefined,reportedAt:now});
 assert.deepEqual(await (await request('reported')).json(),{status:'reported'});
 seedJob('prior-non-office');
 seedSession('prior-session','prior-non-office',{officeUrl:undefined,delivery:{status:'unknown',updatedAt:now}});
 assert.deepEqual(await (await request('prior-non-office')).json(),{status:'unknown'});
 globalThis.__officeStatusUser=null;
 assert.equal((await request('job-a')).status,401);
}finally{
 db.close();
 delete globalThis.__officeStatusEnv;
 delete globalThis.__officeStatusUser;
}
console.log('PASS: office delivery status is read-only and owner-scoped, distinguishes pending and confirmed delivery, and keeps interrupted or non-office attempts from looking unsent.');
