import {build} from 'esbuild';import {DatabaseSync} from 'node:sqlite';import {readFileSync,readdirSync} from 'node:fs';import assert from 'node:assert/strict';
const sql=new DatabaseSync(':memory:');for(const file of readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())sql.exec(readFileSync('drizzle/'+file,'utf8'));
const DB={prepare(query){let args=[];const s={bind(...values){args=values;return s},async first(){return sql.prepare(query).get(...args)||null},async all(){return {results:sql.prepare(query).all(...args)}},async run(){return {meta:{changes:Number(sql.prepare(query).run(...args).changes)}}}};return s},async batch(list){return Promise.all(list.map(s=>s.run()))}};
globalThis.__providerEnv={DB};globalThis.__providerDraftCalls=0;
const RealDate=Date;let now=RealDate.now();globalThis.Date=class extends RealDate{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}};
const built=await build({stdin:{contents:"export {syncEurope} from './lib/europe-search';export {syncOne as syncNavOne} from './lib/nav';export {emptyProfile} from './lib/model';",resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'esm',write:false,logLevel:'silent',plugins:[{name:'provider-boundaries',setup(b){
 b.onResolve({filter:/^cloudflare:workers$/},()=>({path:'env',namespace:'provider'}));b.onResolve({filter:/^@\/app\/chatgpt-auth$/},()=>({path:'auth',namespace:'provider'}));
 b.onResolve({filter:/^\.\/generator$/},a=>/\/(nav|europe-search)\.ts$/.test(a.importer)?{path:'draft',namespace:'provider'}:null);
 b.onResolve({filter:/^\.\/credentials$/},a=>/\/(nav|europe-search)\.ts$/.test(a.importer)?{path:'key',namespace:'provider'}:null);
 b.onResolve({filter:/^\.\/employer-sources$/},a=>a.importer.endsWith('/lib/europe-search.ts')?{path:'boards',namespace:'provider'}:null);
 b.onLoad({filter:/.*/,namespace:'provider'},a=>({loader:'js',contents:a.path==='env'?'export const env=globalThis.__providerEnv':a.path==='auth'?'export async function getChatGPTUser(){return null}':a.path==='draft'?"export async function automaticDraft(){globalThis.__providerDraftCalls++;throw Error('Synthetic AI provider failure')}":a.path==='key'?'export async function hasUserApiKey(){return true}':'export function selectedBoards(){return []} export function employerBoardKey(){return "fixture"}'}));
}}]});
const app=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].text).toString('base64'));
const p=structuredClone(app.emptyProfile);p.name='Synthetic User';p.preferences.roles='Controller';p.preferences.minMatchScore=0;p.preferences.monitoring=true;p.preferences.autoDraft=true;p.preferences.geography.countries=['US'];
let requests=[],failPage2=false;
const job=i=>({title:'Controller',companyName:'Fixture',applicationLink:'https://himalayas.app/companies/fixture/jobs/controller-'+i,guid:'https://himalayas.app/companies/fixture/jobs/controller-'+i,description:'Controller with accounting, budgeting and reporting duties. Full-time role.',locationRestrictions:['United States'],pubDate:Math.floor(Date.now()/1000)});
globalThis.fetch=async(url,options={})=>{const u=new URL(url);assert.equal(u.hostname,'himalayas.app');assert.equal(options.method||'GET','GET');requests.push(u);const page=Number(u.searchParams.get('page'));if(page===2&&failPage2)return new Response('',{status:503});return Response.json({totalCount:999999,jobs:page===1?Array.from({length:20},(_,i)=>job(i)):page===2?[job(20)]:[]});};
const first=await app.syncEurope('paging',p,true,2,true);assert.equal(first.matched,20);assert.equal(first.partial,true,'a full Himalayas page keeps the search pending');assert.equal(globalThis.__providerDraftCalls,1,'one failed AI call stops further AI attempts in this batch');assert.equal(sql.prepare('SELECT COUNT(*) n FROM jobs WHERE owner_id=?').get('paging').n,20,'all matches are saved despite the draft failure');assert.ok(first.draftError);
const cursor=()=>JSON.parse(sql.prepare("SELECT data FROM sync_state WHERE id LIKE 'himalayas-page:paging:%'").get().data);
assert.equal(cursor().page,2);
const deferred=await app.syncEurope('paging',p,false);assert.equal(deferred.partial,true);assert.ok(deferred.sources[0].deferredUntil);assert.equal(requests.length,1,'anonymous Himalayas requests are provider-wide paced');assert.equal(cursor().page,2,'pacing never advances the unrequested page');
now+=60001;failPage2=true;const failed=await app.syncEurope('paging',p,false);assert.equal(failed.partial,true);assert.equal(cursor().page,2,'failed requests preserve the current page');failPage2=false;now+=60001;
const last=await app.syncEurope('paging',p,false);assert.equal(last.matched,1);assert.equal(last.partial,false,'last partial page completes independently of estimated totalCount');assert.equal(sql.prepare('SELECT COUNT(*) n FROM jobs WHERE owner_id=?').get('paging').n,21);assert.deepEqual(requests.map(u=>u.searchParams.get('page')),['1','2','2']);
await app.syncEurope('paging',p,false,0,true);assert.equal(cursor().page,2,'a new cycle starts at page one and reuses the public page cache');assert.equal(requests.length,3);
// A 429 without Retry-After suspends anonymous requests until the next daily
// refresh. Other queries/profiles cannot restart the same provider early.
now+=60001;let limitedCalls=0;
globalThis.fetch=async()=>{limitedCalls++;return new Response('',{status:429});};
const limitedProfile=structuredClone(p);limitedProfile.preferences.roles='Treasury';
const limited=await app.syncEurope('limited',limitedProfile,false);assert.ok(limited.sources.some(s=>s.status==='error'));
const cooldown=JSON.parse(sql.prepare("SELECT data FROM sync_state WHERE id='source-cooldown:himalayas.app'").get().data);
assert.equal(cooldown.until-now,86400000);assert.equal(limitedCalls,1);
now+=3600000;await app.syncEurope('another-profile',limitedProfile,false);assert.equal(limitedCalls,1,'saved cooldown is shared across profiles and queries');
now=cooldown.until+1;globalThis.fetch=async()=>{limitedCalls++;return Response.json({jobs:[]});};
const recovered=await app.syncEurope('limited',limitedProfile,false);assert.equal(limitedCalls,2);assert.equal(recovered.partial,false);assert.ok(recovered.sources.every(s=>s.status==='ok'));assert.equal(sql.prepare('SELECT COUNT(*) n FROM jobs WHERE owner_id=?').get('paging').n,21,'source rate limiting preserves earlier matches');
// The same failed-draft guard also applies to the separate NAV matching loop.
const no=structuredClone(p);no.preferences.geography.countries=['NO'];sql.prepare('INSERT INTO profiles VALUES (?,?,?)').run('nav-owner',JSON.stringify(no),new Date().toISOString());globalThis.__providerDraftCalls=0;
globalThis.fetch=async(url,options={})=>{const u=new URL(url);assert.equal(u.hostname,'pam-stilling-feed.nav.no');assert.equal(options.method||'GET','GET');if(u.pathname==='/api/publicToken')return new Response('fixture.public.token');if(u.pathname==='/api/v1/feed')return Response.json({items:Array.from({length:3},(_,i)=>({_feed_entry:{uuid:'fixture-nav-000'+i,status:'ACTIVE',title:'Controller',businessName:'Fixture'},url:'/api/v1/ad/fixture-nav-000'+i,content_text:'Controller with accounting, budgeting and reporting duties.',date_modified:new Date().toISOString()}))});return Response.json({status:'ACTIVE',ad_content:{title:'Controller',description:'Controller with accounting, budgeting and reporting duties. Full-time role.',employer:{name:'Fixture'},workLocations:[{country:'Norway',city:'Oslo'}]}});};
const nav=await app.syncNavOne('nav-owner');assert.equal(nav.matched,3);assert.equal(globalThis.__providerDraftCalls,1);assert.equal(sql.prepare('SELECT COUNT(*) n FROM jobs WHERE owner_id=?').get('nav-owner').n,3);
globalThis.Date=RealDate;
console.log('PASS: Himalayas advances across real-sized pages, retries preserve cursors, shared caches stay isolated, and both European and NAV search save every match while stopping repeated failed AI calls.');
