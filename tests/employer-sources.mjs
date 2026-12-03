import {build} from 'esbuild';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const sql=new DatabaseSync(':memory:');
for(const f of readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())sql.exec(readFileSync('drizzle/'+f,'utf8'));
const DB={prepare(query){let args=[];const q={bind(...v){args=v;return q},async first(){return sql.prepare(query).get(...args)||null},async all(){return {results:sql.prepare(query).all(...args)}},async run(){return {meta:{changes:Number(sql.prepare(query).run(...args).changes)}}}};return q},async batch(statements){return Promise.all(statements.map(statement=>statement.run()))}};
globalThis.__swissEnv={DB};
const built=await build({stdin:{contents:"export * as employers from './lib/employer-sources';export * as employerSearch from './lib/employer-search';export {canonicalJobKey} from './lib/job-identity';export {applicationTarget} from './lib/portal-target';export * as source from './lib/europe-search';export * as search from './lib/search';export * as roles from './lib/roles';export {matchReasons} from './lib/job-match';export {searchFeedback} from './lib/search-feedback';export {emptyProfile,profileSchema} from './lib/model';",resolveDir:process.cwd(),loader:'ts'},bundle:true,format:'esm',platform:'node',write:false,logLevel:'silent',plugins:[{name:'env',setup(b){b.onResolve({filter:/^cloudflare:workers$/},()=>({path:'env',namespace:'test'}));b.onResolve({filter:/^@\/app\/chatgpt-auth$/},()=>({path:'auth',namespace:'test'}));b.onLoad({filter:/.*/,namespace:'test'},a=>({contents:a.path==='env'?'export const env=globalThis.__swissEnv':'export async function getChatGPTUser(){return null}',loader:'js'}))}}]});
const app=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].text).toString('base64'));
const profile=structuredClone(app.emptyProfile);profile.preferences.minMatchScore=0; // Transport/dedup fixture; score qualification is tested in match-score.mjs.
profile.preferences.roles='Controller, Sykepleier';profile.preferences.geography.countries=['CH'];profile.preferences.geography.country='Sveits';profile.preferences.monitoring=true;profile.preferences.employment='Heltid';
const date=new Date().toISOString();
const summary=(id,name,company='Swissquote',country='ch')=>({id,name,visibility:'PUBLIC',company:{name:company},location:{city:'Zürich',country},releasedDate:date,typeOfEmployment:{label:'Full-time'},department:{label:''},function:{label:''}});
const detail=(s)=>({...s,postingUrl:'https://jobs.smartrecruiters.com/'+(s.company.name==='Swissquote'?'Swissquote':'SwissMedicalNetwork1')+'/'+s.id+'-role',jobAd:{sections:{jobDescription:{text:'<p>'+s.name+': reporting, patient care and documented professional responsibilities. Full-time.</p>'}}}});
let calls=[];let mode='normal';globalThis.fetch=async(url,opts={})=>{const u=new URL(url);calls.push(u.href);assert.equal(opts.method||'GET','GET','background only reads published job data');assert.equal(opts.redirect,'manual');if(u.hostname==='himalayas.app')return new Response('',{status:503});if(u.hostname==='remotli.ch')return Response.json({jobs:u.searchParams.get('q')==='Nurse'?[]:[{jobs:{id:9,title:'Financial Controller',company:'Swissquote',location:'Zürich, Switzerland',allLocations:['Zürich, Switzerland'],type:'full-time',description:'Financial Controller reporting and analysis responsibilities.',slug:'controller-9',status:'active',publishedAt:date,applyUrl:'https://jobs.smartrecruiters.com/Swissquote/100-different-slug?oga=true'}}],pagination:{totalPages:1}});if(['api.lever.co','api.ashbyhq.com','boards-api.greenhouse.io'].includes(u.hostname))return mode==='error'?new Response('',{status:503}):Response.json(u.hostname==='api.lever.co'?[]:{jobs:[]});if(/\.personio\.(com|de)$/.test(u.hostname))return new Response('<workzag-jobs/>');if(u.hostname==='jobs.crimsoneducation.org')return new Response('<rss><channel/></rss>');if(['careers.tellent.com','jobs.channable.com'].includes(u.hostname))return new Response('<offers/>');assert.equal(u.hostname,'api.smartrecruiters.com','no employer application forms or arbitrary hosts');if(mode==='error')return new Response('',{status:503});if(mode==='rate')return new Response('',{status:429,headers:{'Retry-After':'3600'}});const [, , ,company,,id]=u.pathname.split('/');const rows=company==='Swissquote'?[summary('100','Financial Controller')]:company==='SwissMedicalNetwork1'?[summary('200','Dipl. Pflegefachperson','Swiss Medical Network'),summary('201','Nurse','Swiss Medical Network','fr')]:[];if(id){if(mode==='closed')return new Response('',{status:404});return Response.json(detail(rows.find(r=>r.id===id)));}return Response.json({totalFound:rows.length,content:rows});};
let result=await app.source.syncEurope('owner',profile,false);assert.equal(result.matched,2,'finance and nursing match across employer types');assert.equal(result.newMatches,2,'same job from Remotli and employer creates one alert');assert.equal(sql.prepare('SELECT count(*) n FROM jobs').get().n,2);assert.equal(sql.prepare('SELECT count(*) n FROM notifications').get().n,2);assert.equal(sql.prepare('SELECT count(*) n FROM applications').get().n,0);assert.equal(sql.prepare('SELECT count(*) n FROM submissions').get().n,0);assert.ok(result.sources.filter(s=>s.id==='employer').every(s=>s.status==='ok'));
result=await app.source.syncEurope('owner',profile,false);assert.equal(result.newMatches,0);await app.source.syncEurope('owner',profile,false);const careerCalls=calls.filter(u=>new URL(u).hostname==='api.smartrecruiters.com');assert.equal(careerCalls.length,new Set(careerCalls).size,'career lists and details share cache across bounded query rounds');
const jobs=sql.prepare('SELECT data FROM jobs').all().map(r=>JSON.parse(r.data));const controller=jobs.find(j=>j.title==='Financial Controller');assert.equal(app.canonicalJobKey(controller),app.canonicalJobKey({url:'https://jobs.smartrecruiters.com/Swissquote/100?utm_source=x'}));assert.ok(!jobs.some(j=>j.sourceId?.endsWith(':201')),'country in posting overrides employer headquarters');
const discovered=app.employers.boardFromJob({...controller,applicationUrl:'https://jobs.ashbyhq.com/example/00000000-0000-4000-8000-000000000001'});assert.equal(discovered.board,'example');assert.equal(app.employers.boardFromJob({...controller,applicationUrl:'https://jobs.ashbyhq.com.evil.test/example/job'}),null);assert.equal(app.employers.boardFromJob({...controller,applicationUrl:'https://jobs.ashbyhq.com/example/job',workLocations:[]}),null,'unknown workplace country is never assumed');
const other=structuredClone(profile);other.preferences.geography.countries=['SE'];assert.ok(app.employers.selectedBoards(other,[]).every(b=>b.scope==='international'||b.countries.includes('SE')));
sql.prepare("DELETE FROM sync_state WHERE id LIKE 'career-cache:%'").run();mode='error';await app.source.syncEurope('owner',profile,false);assert.equal(sql.prepare('SELECT count(*) n FROM jobs').get().n,2,'source outage preserves earlier hits');
sql.prepare("DELETE FROM sync_state WHERE id LIKE 'career-cache:%'").run();mode='rate';const board=app.employers.employerBoards.find(b=>b.provider==='smartrecruiters'&&b.board==='Swissquote');assert.ok(board);await assert.rejects(()=>app.employerSearch.loadEmployerJobs(board,profile,'rate'));const afterRate=calls.length;await assert.rejects(()=>app.employerSearch.loadEmployerJobs(board,profile,'rate'));assert.equal(calls.length,afterRate,'rate limit persists across attempts');
mode='closed';await assert.rejects(()=>app.employerSearch.verifyEmployerJob('owner',controller.id));const expired=JSON.parse(sql.prepare('SELECT data FROM jobs WHERE id=?').get(controller.id).data);assert.ok(Date.parse(expired.expires)<Date.now(),'confirmed removal expires the saved hit');
console.log('PASS: verified employer feeds, all saved roles including local nursing titles, country filtering, automatic supported-board discovery, cross-source deduplication, shared cache, rate-limit cooldown, retained results on errors, confirmed closure, and no background account/application actions.');

const netherlands=structuredClone(profile);
netherlands.preferences.roles='Controller';
netherlands.preferences.geography.countries=['NL'];
netherlands.preferences.geography.country='Nederland';
netherlands.onboarding={...netherlands.onboarding,mode:'automatic'};
let nativeOrigin='';
globalThis.fetch=async(input,options)=>{
 const url=new URL(input);
 assert.equal(options.method||'GET','GET');
 if(['qps.recruitee.com','customssupport.recruitee.com'].includes(url.hostname)){
  assert.equal(url.pathname,'/api/offers/');
  nativeOrigin=url.origin;
  return Response.json({offers:[{id:55,title:'Financial Controller',company_name:'QPS',status:'published',
   careers_url:url.origin+'/o/financial-controller',country:'NL',city:'Groningen',description:'Financial Controller for budgeting, reporting and accounting.',employment_type:'Full-time',published_at:date}]});
 }
 return new Response('',{status:503});
};
await app.source.syncEurope('native-feed',netherlands,false);
assert.ok(nativeOrigin,'an automatic search prioritizes an employer with a direct Recruitee route');
const imported=sql.prepare('SELECT data FROM jobs WHERE owner_id=?').all('native-feed').map(row=>JSON.parse(row.data));
assert.ok(imported.some(job=>app.applicationTarget(job.applicationUrl)?.origin===nativeOrigin));
assert.equal(sql.prepare('SELECT count(*) n FROM submissions').get().n,0);
