import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
const root=process.cwd();
const {build}=await import(pathToFileURL(path.join(root,'node_modules/esbuild/lib/main.js')).href);
const sql=new DatabaseSync(':memory:');
for(const file of readdirSync(path.join(root,'drizzle')).filter(f=>f.endsWith('.sql')).sort())sql.exec(readFileSync(path.join(root,'drizzle',file),'utf8'));
const DB={prepare(query){let args=[];const s={bind(...v){args=v;return s},async first(){return sql.prepare(query).get(...args)||null},async all(){return {results:sql.prepare(query).all(...args)}},async run(){return {success:true,meta:{changes:Number(sql.prepare(query).run(...args).changes)}}}};return s},async batch(statements){return Promise.all(statements.map(s=>s.run()))}};
globalThis.__reviewEnv={DB};globalThis.__reviewUser={userId:'audit-user'};globalThis.__reviewSourceCalls=0;
globalThis.fetch=async()=>{throw Error('External HTTP disabled for local reproductions')};
const compiled=await build({stdin:{contents:`export * as sources from './lib/europe-search'; export * as geo from './lib/geography'; export * as search from './lib/search';export * as employers from './lib/employer-search';export * as workspace from './app/api/workspace/route';export {emptyProfile} from './lib/model';export {jobtechPage} from './lib/jobtech';`,resolveDir:root,loader:'ts'},bundle:true,platform:'node',format:'esm',write:false,logLevel:'silent',plugins:[{name:'review-boundaries',setup(b){
 b.onResolve({filter:/^cloudflare:workers$/},()=>({path:'env',namespace:'review'}));
 b.onResolve({filter:/^@\/app\/chatgpt-auth$/},()=>({path:'auth',namespace:'review'}));
 b.onResolve({filter:/^\.\/(nav|europe-search)$/},a=>a.importer.endsWith('/lib/search.ts')?{path:a.path,namespace:'review'}:null);
 b.onLoad({filter:/.*/,namespace:'review'},a=>({loader:'js',contents:a.path==='env'?'export const env=globalThis.__reviewEnv':a.path==='auth'?'export async function getChatGPTUser(){return globalThis.__reviewUser}':a.path==='./nav'?`export async function syncOne(){throw Error('NAV unexpected')}export async function searchStatus(){return {lastSearch:null,source:null}}`:`export async function readSearchProfile(id){const r=await globalThis.__reviewEnv.DB.prepare('SELECT data FROM profiles WHERE owner_id=?').bind(id).first();return JSON.parse(r.data)}export async function syncEurope(){globalThis.__reviewSourceCalls++;return {lastRunAt:new Date().toISOString(),matched:0,scanned:1,autoDrafts:0,newMatches:0,sources:[{id:'synthetic',name:'Synthetic public feed',status:'ok',matched:0,checkedAt:new Date().toISOString()}],partial:false}}`}));
 }}]});
const app=await import('data:text/javascript;base64,'+Buffer.from(compiled.outputFiles[0].text).toString('base64'));
const clear=()=>sql.exec('DELETE FROM profiles; DELETE FROM sync_state; DELETE FROM jobs; DELETE FROM billing_accounts;');
const profile=(country='SE')=>{const p=structuredClone(app.emptyProfile);p.preferences.roles='Controller';p.preferences.minMatchScore=0;p.preferences.geography.countries=[country];p.preferences.geography.country=country;return p};
const advert=(i,country='Sverige')=>({id:'se-'+i,headline:'Controller',employer:{name:'Synthetic Employer'},description:{text:'Controller with accounting, budgeting and reporting responsibilities. Full-time.'},workplace_address:{country,country_code:country==='Norge'?'155':'199',city:country==='Norge'?'Oslo':'Stockholm'},webpage_url:'https://example.test/se-'+i});
const foreign=app.sources.jobtechJob(advert('foreign','Norge'));
assert.equal(foreign.workLocations[0].country,'NO');assert.equal(app.geo.geographyReason(profile('SE'),foreign),null);assert.ok(app.geo.geographyReason(profile('NO'),foreign));
assert.equal(app.sources.jobtechJob(advert('unknown','Unknown')),null,'missing country evidence cannot default to Sweden');
const save=(id,p)=>sql.prepare('INSERT INTO profiles VALUES (?,?,?)').run(id,JSON.stringify(p),new Date().toISOString());
for(let i=0;i<100;i++)save('p'+String(i).padStart(3,'0'),profile('CH'));
const monitored=profile('CH');monitored.preferences.monitoring=true;save('p100',monitored);
assert.equal((await app.search.syncScheduled()).scanPending,true);assert.equal((await app.search.syncScheduled()).updated,1,'the next page reaches monitored profile 101');
clear();globalThis.__reviewSourceCalls=0;
for(let i=0;i<150;i++)save('p'+String(i).padStart(3,'0'),monitored);
for(let i=0;i<15;i++)assert.equal((await app.search.syncScheduled()).updated,10,'each tick stays bounded while rotating users');
assert.equal(globalThis.__reviewSourceCalls,150);assert.equal(sql.prepare("SELECT COUNT(*) n FROM sync_state WHERE id LIKE 'search-timing:%'").get().n,150,'every profile is processed, including profiles after 100');
clear();save('audit-user',profile('NO'));
const makeJob=(id,expires)=>({id,source:'employer',sourceId:'lever:fixture:'+id,title:'Controller',company:'Synthetic Employer',url:'https://jobs.lever.co/fixture/'+id,content:'Controller with accounting, budgeting and reporting responsibilities. Full-time.',location:'Oslo, Norway',workLocations:[{country:'NO',city:'Oslo'}],createdAt:'2020-01-01T00:00:00.000Z',...(expires?{expires}:{})});
const addJob=(j,owner='audit-user',date=new Date().toISOString())=>sql.prepare('INSERT INTO jobs VALUES (?,?,?,?)').run(j.id,owner,JSON.stringify(j),date);
for(let i=0;i<500;i++)addJob(makeJob('expired-'+i,'2020-01-01T00:00:00.000Z'));
addJob(makeJob('still-active'),'audit-user','2020-01-01T00:00:00.000Z');addJob(makeJob('other-owner'),'other-user');
const body=await (await app.workspace.GET()).json();assert.deepEqual(body.jobs.map(j=>j.id),['still-active']);assert.equal(body.jobCountryCounts.NO,1);
clear();
let fail=false;const offsets=[];globalThis.fetch=async url=>{const u=new URL(url);if(u.hostname==='jobsearch.api.jobtechdev.se'){const offset=Number(u.searchParams.get('offset')||0);offsets.push(offset);if(offset===100&&fail)return new Response('',{status:503});return Response.json({total:{value:101},hits:Array.from({length:offset===0?100:1},(_,i)=>advert(offset+i))});}return Response.json({totalFound:0,content:[],jobs:[],postings:[],offers:[],data:[],hits:[]})};
const p=profile();
// Correct retained legacy evidence even when the refreshed advert no longer matches Sweden.
const legacy={...app.sources.jobtechJob(advert('foreign','Norge')),id:'legacy',workLocations:[{country:'Sweden'}]};addJob(legacy,'paging-owner');
// Include this Norway-based advert on the first Swedish public result page.
const sourceFetch=globalThis.fetch;globalThis.fetch=async url=>{const r=await sourceFetch(url);if(new URL(url).hostname!=='jobsearch.api.jobtechdev.se'||!r.ok)return r;const data=await r.json();if(!Number(new URL(url).searchParams.get('offset')))data.hits[0]=advert('foreign','Norge');return Response.json(data)};
await app.sources.syncEurope('paging-owner',p,false);fail=true;
for(let i=0;i<4;i++)await app.sources.syncEurope('paging-owner',p,false);
const old=JSON.parse(sql.prepare("SELECT data FROM jobs WHERE id='legacy'").get().data);assert.equal(old.workLocations[0].country,'NO','saved legacy geography is corrected without deleting the job');
assert.equal(sql.prepare("SELECT COUNT(*) n FROM jobs WHERE owner_id='paging-owner'").get().n,100,'failed second page preserves the first page and the retained foreign job');
fail=false;let resetObserved=false;for(let i=0;i<6;i++){await app.sources.syncEurope('paging-owner',p,false);const saved=sql.prepare("SELECT data FROM sync_state WHERE id LIKE 'jobtech-page:paging-owner:%'").get();if(saved&&JSON.parse(saved.data).offset===0){resetObserved=true;break;}}
assert.ok(offsets.includes(100),'provider second page is queried');assert.ok(sql.prepare("SELECT id FROM jobs WHERE owner_id='paging-owner' AND json_extract(data,'$.sourceId')='se-100'").get());
assert.ok(resetObserved,'completed source resets to its first page');
await app.sources.syncEurope('second-owner',p,false);const second=sql.prepare("SELECT data FROM sync_state WHERE id LIKE 'jobtech-page:second-owner:%'").get();assert.equal(JSON.parse(second.data).offset,100,'owners have independent progress even when pages share cache');
// API offset cap is explicit and cannot create an infinite continuation.
const cap=app.jobtechPage({total:{value:3000},hits:Array.from({length:100},(_,i)=>advert(2000+i))},2000);assert.equal(cap.nextOffset,undefined);assert.equal(cap.limitReached,true);assert.ok(cap.warning);
clear();
// Verify each provider using only its generated public API; failures must preserve records.
const definitions=[
 {provider:'smartrecruiters',id:'123',url:'https://jobs.smartrecruiters.com/Fixture/123',raw:{id:'123',name:'Controller',visibility:'PUBLIC',location:{country:'NO',city:'Oslo'},postingUrl:'https://jobs.smartrecruiters.com/Fixture/123',jobAd:{sections:{jobDescription:{text:'Controller with accounting, budgeting and reporting responsibilities. Full-time.'}}}}},
 {provider:'greenhouse',id:'456',url:'https://boards.greenhouse.io/Fixture/jobs/456',raw:{id:456,internal_job_id:2,title:'Controller',absolute_url:'https://boards.greenhouse.io/Fixture/jobs/456',location:{name:'Oslo, Norway'},content:'Controller with accounting, budgeting and reporting responsibilities. Full-time.'}},
 {provider:'lever',id:'abc-123',url:'https://jobs.eu.lever.co/Fixture/abc-123',raw:{id:'abc-123',text:'Controller',country:'NO',hostedUrl:'https://jobs.eu.lever.co/Fixture/abc-123',categories:{location:'Oslo',commitment:'Full-time'},descriptionPlain:'Controller with accounting, budgeting and reporting responsibilities. Full-time.'}},
 {provider:'ashby',id:'https://jobs.ashbyhq.com/Fixture/abc',url:'https://jobs.ashbyhq.com/Fixture/abc',raw:{isListed:true,title:'Controller',jobUrl:'https://jobs.ashbyhq.com/Fixture/abc',descriptionPlain:'Controller with accounting, budgeting and reporting responsibilities. Full-time.',address:{postalAddress:{addressCountry:'NO',addressLocality:'Oslo'}}}},
 {provider:'recruitee',id:'789',url:'https://fixture.recruitee.com/o/controller',board:'fixture',raw:{id:789,title:'Controller',status:'published',careers_url:'https://fixture.recruitee.com/o/controller',country:'Norway',city:'Oslo',description:'Controller with accounting, budgeting and reporting responsibilities. Full-time.'}}
];
for(const d of definitions){
 const key='verify-'+d.provider,job={...makeJob(key),sourceId:d.provider+':'+(d.board||'Fixture')+':'+d.id,url:d.url};addJob(job);
 let mode='ok',reads=0;globalThis.fetch=async(url,options)=>{reads++;const u=new URL(url);assert.equal(options.method||'GET','GET');assert.equal(options.redirect,'manual');assert.ok(['api.smartrecruiters.com','boards-api.greenhouse.io','api.eu.lever.co','api.ashbyhq.com','fixture.recruitee.com'].includes(u.hostname));if(mode==='outage')return new Response('',{status:503});if(mode==='malformed')return Response.json({unexpected:true});if(mode==='null')return Response.json(null);if(mode==='invalid-list')return Response.json(d.provider==='ashby'?{jobs:[null]}:{offers:[null]});if(mode==='removed'&&!['ashby','recruitee'].includes(d.provider))return new Response('',{status:404});const payload=mode==='removed'?[]:[d.raw];return Response.json(d.provider==='ashby'?{jobs:payload}:d.provider==='recruitee'?{offers:payload}:d.raw)};
 await assert.rejects(()=>app.employers.verifyEmployerJob('other-owner',key),e=>e.status===404);assert.equal(reads,0);
 assert.equal((await app.employers.verifyEmployerJob('audit-user',key)).id,key);assert.equal(reads,1,'verification performs a fresh provider GET');
 mode='outage';await assert.rejects(()=>app.employers.verifyEmployerJob('audit-user',key),e=>e.status===502);assert.equal(JSON.parse(sql.prepare('SELECT data FROM jobs WHERE id=?').get(key).data).expires,undefined);
 mode='malformed';await assert.rejects(()=>app.employers.verifyEmployerJob('audit-user',key),e=>e.status===502);assert.equal(JSON.parse(sql.prepare('SELECT data FROM jobs WHERE id=?').get(key).data).expires,undefined);
 mode='null';await assert.rejects(()=>app.employers.verifyEmployerJob('audit-user',key),e=>e.status===502);assert.equal(JSON.parse(sql.prepare('SELECT data FROM jobs WHERE id=?').get(key).data).expires,undefined,'a JSON null response is not proof of removal');
 if(['ashby','recruitee'].includes(d.provider)){mode='invalid-list';await assert.rejects(()=>app.employers.verifyEmployerJob('audit-user',key),e=>e.status===502);assert.equal(JSON.parse(sql.prepare('SELECT data FROM jobs WHERE id=?').get(key).data).expires,undefined);}
 mode='removed';await assert.rejects(()=>app.employers.verifyEmployerJob('audit-user',key),e=>e.status===410);assert.ok(Date.parse(JSON.parse(sql.prepare('SELECT data FROM jobs WHERE id=?').get(key).data).expires)<Date.now());
}
clear();
globalThis.__reviewEnv.JOBICY_ENABLED='true';
const jobicyPost=(id,geo)=>({
 id,jobTitle:'Controller',companyName:'Example Employer',jobGeo:geo,jobType:['Full-Time'],pubDate:new Date().toISOString(),
 jobDescription:'Controller with accounting, budgeting and financial reporting responsibilities.',
 url:'https://jobicy.com/jobs/example-'+id,
});
let jobicyCalls=0;
globalThis.fetch=async(input,options)=>{
 const url=new URL(input);
 if(url.hostname!=='jobicy.com')throw Error('Other providers unavailable');
 assert.equal(url.href,'https://jobicy.com/api/jobs?count=100');
 assert.ok(!options.headers.Authorization);
 jobicyCalls++;
 return Response.json({jobs:[jobicyPost(1,'USA, UK'),jobicyPost(2,'Canada'),jobicyPost(3,'Unknown')]});
};
await app.sources.syncEurope('great-britain',profile('GB'),false);
await app.sources.syncEurope('canada',profile('CA'),false);
assert.equal(jobicyCalls,1,'all profiles share one public source refresh');
const storedSourceIds=owner=>sql.prepare("SELECT json_extract(data,'$.sourceId') id FROM jobs WHERE owner_id=?").all(owner).map(row=>row.id);
assert.deepEqual(storedSourceIds('great-britain'),['1']);
assert.deepEqual(storedSourceIds('canada'),['2']);

clear();
const multiMarket=profile('GB');
multiMarket.preferences.geography.countries=['GB','US','CA','NZ','AU'];
const fixtureBoard={provider:'smartrecruiters',board:'Fixture',name:'Example Employer',scope:'international',countries:['GB'],careerUrl:'https://careers.smartrecruiters.com/Fixture'};
const targetedRequests=[];
const targeted={id:'123',name:'Financial Controller',location:{country:'gb',city:'London'},
 jobAd:{sections:{jobDescription:{text:'Financial Controller with accounting and budgeting duties.'}}}};
globalThis.fetch=async(input)=>{
 const url=new URL(input);
 if(url.pathname.endsWith('/123'))return Response.json(targeted);
 targetedRequests.push([url.searchParams.get('q'),url.searchParams.get('country'),url.searchParams.get('destination')]);
 return Response.json({totalFound:url.searchParams.has('q')?1:0,content:url.searchParams.has('q')?[targeted]:[]});
};
assert.equal((await app.employers.loadEmployerJobs(fixtureBoard,multiMarket,'global-owner')).jobs.length,1);
assert.equal((await app.employers.loadEmployerJobs(fixtureBoard,multiMarket,'global-owner')).partial,false);
assert.deepEqual(targetedRequests,[['Financial controller',null,'PUBLIC'],[null,null,'PUBLIC']],'wide search starts with a role and still checks the general public feed');

console.log('PASS: source paging, scheduler fairness, owner isolation, preserved jobs during outages, shared Jobicy refresh and geographic filtering, and targeted public career searches.');
