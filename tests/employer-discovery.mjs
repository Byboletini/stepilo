import {build} from 'esbuild';import {DatabaseSync} from 'node:sqlite';import {readFileSync,readdirSync,writeFileSync} from 'node:fs';import assert from 'node:assert/strict';
const sql=new DatabaseSync(':memory:');for(const f of readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())sql.exec(readFileSync('drizzle/'+f,'utf8'));
const DB={prepare(query){let args=[];const q={bind(...v){args=v;return q},async first(){return sql.prepare(query).get(...args)||null},async all(){return {results:sql.prepare(query).all(...args)}},async run(){return {meta:{changes:Number(sql.prepare(query).run(...args).changes)}}}};return q},async batch(statements){return Promise.all(statements.map(statement=>statement.run()))}};globalThis.__discoveryEnv={DB,EMPLOYER_DISCOVERY_ENABLED:'true'};
const bundled=await build({stdin:{contents:"export * from './lib/employer-discovery-plan';export * from './lib/employer-directory';export * from './lib/employer-discovery';export * from './lib/career-fetch';export * from './lib/career-parser';export {emptyProfile} from './lib/model';export {syncEurope} from './lib/europe-search';export {scoreJob} from './lib/match-score';export * as discoveryRoute from './app/api/employer-discovery/route';",resolveDir:process.cwd(),loader:'ts'},bundle:true,format:'esm',platform:'node',write:false,logLevel:'silent',plugins:[{name:'boundaries',setup(b){b.onResolve({filter:/^cloudflare:workers$/},()=>({path:'env',namespace:'test'}));b.onResolve({filter:/^@\/app\/chatgpt-auth$/},()=>({path:'auth',namespace:'test'}));b.onLoad({filter:/.*/,namespace:'test'},a=>({contents:a.path==='env'?'export const env=globalThis.__discoveryEnv':'export async function getChatGPTUser(){return globalThis.__discoveryUser||null}',loader:'js'}))}}]});const app=await import('data:text/javascript;base64,'+Buffer.from(bundled.outputFiles[0].text).toString('base64'));
const finance=structuredClone(app.emptyProfile);finance.preferences.roles='Økonomi';finance.preferences.areas=['økonomi'];finance.preferences.geography.countries=['SE'];finance.preferences.minMatchScore=0;
const nursing=structuredClone(finance);nursing.preferences.roles='Sykepleier';nursing.preferences.areas=['helse'];nursing.preferences.geography.countries=['DE'];
assert.deepEqual(app.employerDiscoveryPlan(finance).sectors,['banks','accounting','insurance','business','organisations']);assert.deepEqual(app.employerDiscoveryPlan(nursing).sectors,['hospitals','clinics','care','business']);assert.deepEqual(app.employerDiscoveryPlan(nursing).countries,['DE'],'target country follows preference, not candidate residence');
const economist=structuredClone(finance);
economist.preferences.roles='Økonom';
economist.preferences.areas=[];
economist.preferences.geography.countries=['NO'];
assert.deepEqual(app.employerDiscoveryPlan(economist).sectors,['banks','accounting','insurance','business','organisations']);
assert.ok(app.employerDirectoryQuery('SE','insurance').includes('wd:Q2143354'));
const microdataUrl='https://bank.example.com/job/Haugesund-Finansradgiver/123/';
const microdata=(address,deadline='2099-12-06T22:00:00Z')=>`
 <article itemscope itemtype="http://schema.org/JobPosting">
  <span itemprop="jobLocation" itemscope itemtype="https://schema.org/Place">
   <span itemprop="address" itemscope itemtype="https://schema.org/PostalAddress">
    <meta itemprop="streetAddress" content="${address}">
   </span>
  </span>
  <meta itemprop="hiringOrganization" content="Eksempelbank">
  <meta itemprop="validThrough" content="${deadline}">
  <h1 itemprop="title">Finansrådgiver</h1>
  <div itemprop="description">Rådgivning innen lån, sparing og forsikring. Heltid på vårt lokalkontor.</div>
 </article>`;
const bankJob=app.parseCareerHtml(microdata('Haugesund, Norge, 5528'),microdataUrl,'Bank').jobs[0];
assert.ok(bankJob);
assert.equal(bankJob.company,'Eksempelbank');
assert.equal(bankJob.applicationUrl,microdataUrl);
assert.equal(bankJob.expires,'2099-12-06T22:00:00.000Z');
assert.deepEqual(bankJob.workLocations.map(({country,city})=>[country,city]),[['NO','Haugesund']]);
assert.equal(app.scoreJob(economist,bankJob).selected,true,'a local adviser vacancy matches an economist job search');
assert.equal(app.parseCareerHtml(microdata('Haugesund, 5528'),microdataUrl,'Bank').jobs.length,0);
assert.equal(app.parseCareerHtml(microdata('San Francisco, CA, 94103'),microdataUrl,'Bank').jobs.length,0);
assert.equal(app.parseCareerHtml(microdata('Haugesund, Norge, 5528','2000-01-01'),microdataUrl,'Bank').jobs.length,0);
for(const bad of ['https://127.0.0.1','https://[::1]/','https://2130706433','https://metadata.internal','https://example.com/?token=secret','https://example.com/login','https://user:pass@example.com'])assert.equal(app.careerUrl(bad),null,bad);assert.equal(app.careerUrl('https://public.example.com:443/careers?utm_source=advert'),'https://public.example.com/careers');for(const ip of ['127.0.0.1','10.0.0.1','169.254.169.254','100.64.0.1','::1','fd00::1','::ffff:127.0.0.1','2001:db8::1'])assert.equal(app.publicIp(ip),false,ip);assert.equal(app.publicIp('8.8.8.8'),true);
assert.equal(app.robotsPermission('User-agent: *\nDisallow: /jobs\nAllow: /jobs/public',new URL('https://firm.example.com/jobs/public/1')).allowed,true);assert.equal(app.robotsPermission('User-agent: *\nDisallow: /\nUser-agent: StepiloBot\nAllow: /jobs',new URL('https://firm.example.com/jobs/1')).allowed,true);assert.equal(app.robotsPermission('User-agent: *\nDisallow: /*?private=*',new URL('https://firm.example.com/jobs?private=yes')).allowed,false);assert.equal(app.robotsPermission('User-agent: *\nCrawl-delay: 30',new URL('https://firm.example.com/')).delayMs,30000);
const posting=(title='Financial Controller',country='SE')=>({'@context':'https://schema.org','@type':'JobPosting',title,url:'https://firm.example.com/jobs/controller',description:'Financial reporting, budgeting and accounting responsibilities. Full-time.',hiringOrganization:{name:'Synthetic Firm'},jobLocation:{address:{addressCountry:country,addressLocality:'Stockholm'}},datePosted:'2026-11-25'});
assert.equal(app.structuredCareerJob({...posting(),jobLocation:{address:{addressLocality:'Stockholm'}}},'https://firm.example.com/jobs/controller','Firm'),null,'directory country never fills missing workplace country');assert.equal(app.structuredCareerJob({...posting(),validThrough:'2020-01-01'},'https://firm.example.com/jobs/controller','Firm'),null);assert.equal(app.structuredCareerJob({...posting(),url:'https://evil.example.com/job'},'https://firm.example.com/jobs/controller','Firm'),null);assert.equal(app.structuredCareerJob({...posting(),jobLocationType:'TELECOMMUTE',jobLocation:undefined},'https://firm.example.com/jobs/controller','Firm'),null,'remote is not worldwide');
const ld='<script type="application/ld+json">'+JSON.stringify({'@graph':[posting()]})+'</script>';assert.equal(app.parseCareerHtml(ld,'https://firm.example.com/jobs/controller','Firm').jobs[0].workLocations[0].country,'SE');
assert.equal(app.structuredCareerJob(posting('Pflegefachkraft','Deutschland'),'https://firm.example.com/jobs/controller','Firm').workLocations[0].country,'DE','local country names in employer listings are accepted');
const pageLinks=app.parseCareerHtml('<a href="/stellenangebote/detail/8653">Pflegefachkraft</a><a href="/karrieremagazin/weiter">Weiter</a><a rel="next" href="/stellenangebote?page=2">Weiter</a>','https://firm.example.com/stellenangebote','Firm').jobLinks;
assert.equal(pageLinks[0],'https://firm.example.com/stellenangebote/detail/8653','job details are read before pagination and generic next links');
assert.ok(pageLinks.includes('https://firm.example.com/stellenangebote?page=2'));
const candidateUrl='https://firm.example.com/jobs/controller';
const personio='https://firm.jobs.personio.de/job/123?display=en';
const applyButton='<a href="'+personio+'">Apply now</a>';
assert.equal(app.parseCareerHtml(ld+applyButton,candidateUrl,'Firm').jobs[0].applicationUrl,personio,'a single explicit portal link is retained from the matching employer page');
assert.equal(app.parseCareerHtml(ld+applyButton,'https://firm.example.com/careers','Firm').jobs[0].applicationUrl,candidateUrl,'a listing page cannot assign its form to a different job');
assert.equal(app.parseCareerHtml(ld+applyButton+'<a href="https://another.jobs.personio.de/job/456">Apply now</a>',candidateUrl,'Firm').jobs[0].applicationUrl,candidateUrl,'ambiguity leaves the original job link');
const html='<a href="/careers">Jobb hos oss</a><a href="https://jobs.lever.co/real-firm">Vacancies</a><a href="/login">Login</a><a href="https://127.0.0.1/">Careers</a>';
const links=app.parseCareerHtml(html,'https://firm.example.com/','Firm');assert.ok(links.careerLinks.includes('https://firm.example.com/careers'));assert.equal(links.boards[0].board,'real-firm');assert.ok(!links.careerLinks.some(u=>u.includes('127.0.0.1')));
if(process.argv.includes('--live')){
 const results={checkedAt:new Date().toISOString(),directory:[],crawls:[]};for(const [country,sector] of [['NO','accounting'],['NO','hospitals'],['SE','banks'],['DE','hospitals']]){try{results.directory.push({country,sector,...await app.refreshEmployerDirectory(country,sector)});}catch(error){results.directory.push({country,sector,error:error.message});}}
 const seeds=JSON.parse(readFileSync('lib/employer-discovery-seeds.json'));for(const name of ['Handelsbanken','PwC Sverige','Charité Berlin','Zahneins']){const lead=seeds.find(s=>s.name===name);if(!lead)continue;for(let batch=0;batch<3;batch++){const r=await app.crawlEmployer(lead,4);const c=r.snapshot;results.crawls.push({name,batch,status:c?.status,pagesRead:r.read,careerUrls:c?.careerUrls,jobs:c?.jobs?.length,countries:[...new Set(c?.jobs?.flatMap(j=>j.workLocations.map(l=>l.country))||[])],boards:c?.boards?.map(b=>b.provider+':'+b.board),pending:c?.queue?.length,reason:c?.reason});if(!c?.queue?.length||c?.status==='unavailable')break;}}
 if(process.env.STEPILO_DISCOVERY_REPORT)writeFileSync(process.env.STEPILO_DISCOVERY_REPORT,JSON.stringify(results,null,2)+'\n');console.log(JSON.stringify(results,null,2));process.exit(0);
}
let calls=[],mode='ok',directoryPage=0;globalThis.fetch=async(input,options={})=>{const u=new URL(input);calls.push(u.href);assert.equal(options.method||'GET','GET');assert.equal(options.redirect,'manual');assert.ok(!options.headers?.Authorization&&!options.headers?.Cookie);if(u.hostname==='data.brreg.no'){
  const page=Number(u.searchParams.get('page'));
  assert.equal(u.searchParams.get('naeringskode'),'69.2');
  const company=(org,home)=>({organisasjonsnummer:org,navn:'Accounting Firm',hjemmeside:home,organisasjonsform:{kode:'AS'},forretningsadresse:{landkode:'NO'}});
  return Response.json({page:{number:page,totalPages:2},_embedded:{enheter:page?[company('123456789','www.second.example.no')]:[company('987654321','www.first.example.no'),company('234567890','https://localhost/'),{...company('345678901','www.closed.example.no'),underAvvikling:true}]}});
 }if(u.hostname==='query-next.wikidata.org'){directoryPage++;const query=u.searchParams.get('query');assert.ok(query.includes('P297 "SE"'));return Response.json({results:{bindings:directoryPage===1?Array.from({length:20},(_,i)=>({employer:{value:'http://www.wikidata.org/entity/Q'+String(100+i)},website:{value:'https://firm'+i+'.example.com/'},label:{value:'Firm '+i}})):[]}});}if(u.hostname==='cloudflare-dns.com')return Response.json({Status:0,Answer:[{type:u.searchParams.get('type')==='A'?1:28,TTL:1,data:mode==='private'?'127.0.0.1':u.searchParams.get('type')==='A'?'8.8.8.8':'2606:4700:4700::1111'}]});if(u.pathname==='/robots.txt')return new Response(mode==='blocked'?'User-agent: *\nDisallow: /':'User-agent: *\nAllow: /',{headers:{'content-type':'text/plain'}});if(mode==='redirect')return new Response('',{status:302,headers:{location:'https://127.0.0.1/private'}});if(mode==='outage')return new Response('Unavailable',{status:503,headers:{'retry-after':'3600'}});if(u.pathname==='/')return new Response('<a href="/careers">Karriere</a>',{headers:{'content-type':'text/html'}});if(u.pathname==='/careers')return new Response('<a href="/jobs/controller">Financial Controller</a>',{headers:{'content-type':'text/html'}});return new Response(ld,{headers:{'content-type':'text/html'}});};
const across={id:'SE:banks:midnight',country:'SE',sector:'banks',name:'Midnight',website:'https://midnight.example.com/',sourceUrl:'https://www.wikidata.org/wiki/Q101',discoveredAt:new Date().toISOString()};let midnight=await app.crawlEmployer(across,1);assert.equal(midnight.snapshot.visited.length,1);midnight.snapshot.cycleStartedAt=new Date(Date.now()-25*3600000).toISOString();sql.prepare('UPDATE employer_crawls SET data=?,next_at=? WHERE website=?').run(JSON.stringify(midnight.snapshot),'2000-01-01',across.website);midnight=await app.crawlEmployer(across,1);assert.ok(midnight.snapshot.visited.includes('https://midnight.example.com/careers'),'incomplete frontier survives midnight and continues past the first page');assert.equal(calls.filter(u=>u==='https://midnight.example.com/').length,1,'daily restart cannot starve the tail');
let result=await app.refreshEmployerDirectory('SE','banks');assert.equal(result.added,20);assert.equal(result.pending,true);let saved=JSON.parse(sql.prepare("SELECT data FROM sync_state WHERE id='employer-directory:SE:banks'").get().data);assert.equal(saved.after,'http://www.wikidata.org/entity/Q119');await app.refreshEmployerDirectory('SE','banks');assert.equal(sql.prepare('SELECT COUNT(*) n FROM employer_directory').get().n,20);assert.ok(app.employerDirectoryQuery('SE','banks',saved.after).includes('FILTER(STR(?employer)>"'+saved.after+'")'));
const norwegianFirst=await app.refreshEmployerDirectory('NO','accounting');
assert.equal(norwegianFirst.added,1);
assert.equal(norwegianFirst.pending,true);
const norwegianNext=await app.refreshEmployerDirectory('NO','accounting');
assert.equal(norwegianNext.added,1);
assert.equal(norwegianNext.pending,false);
assert.deepEqual(sql.prepare("SELECT website FROM employer_directory WHERE country='NO' ORDER BY website").all().map(row=>row.website),['https://www.first.example.no/','https://www.second.example.no/']);
const lead={id:'SE:banks:fixture',country:'SE',sector:'banks',name:'Synthetic Firm',website:'https://firm.example.com/',sourceUrl:'https://www.wikidata.org/wiki/Q100',discoveredAt:new Date().toISOString()};result=await app.crawlEmployer(lead,3);assert.equal(result.snapshot.jobs.length,1);assert.equal(result.snapshot.status,'ready');const requestCount=calls.length;await app.crawlEmployer(lead,3);assert.equal(calls.length,requestCount,'same public website shared across profiles without another daily crawl');
mode='blocked';sql.prepare("DELETE FROM sync_state WHERE id LIKE 'career-robots:%'").run();result=await app.crawlEmployer({...lead,website:'https://blocked.example.com/'},2);assert.equal(result.snapshot.status,'blocked');assert.ok(!calls.includes('https://blocked.example.com/'),'robots block prevents reading employer page');
mode='private';sql.prepare("DELETE FROM sync_state WHERE id LIKE 'career-dns:%'").run();result=await app.crawlEmployer({...lead,website:'https://private.example.com/'},2);assert.equal(result.snapshot.status,'blocked');assert.ok(!calls.some(u=>u.startsWith('https://private.example.com/')),'private DNS answers never cause target request');
mode='redirect';result=await app.crawlEmployer({...lead,website:'https://redirect.example.com/'},2);assert.equal(result.snapshot.status,'blocked');assert.ok(!calls.some(u=>u.includes('127.0.0.1')),'redirects cannot reach internal hosts');
mode='outage';sql.prepare('UPDATE employer_crawls SET next_at=? WHERE website=?').run('2000-01-01',lead.website);result=await app.crawlEmployer(lead,3);assert.equal(result.snapshot.jobs.length,1,'outage keeps prior jobs');assert.equal(result.snapshot.status,'unavailable');
mode='ok';sql.prepare('DELETE FROM employer_directory').run();sql.prepare("INSERT INTO sync_state (id,data) VALUES ('discovery-seeds',?) ON CONFLICT(id) DO UPDATE SET data=excluded.data").run(JSON.stringify({version:3}));sql.prepare('INSERT INTO employer_directory VALUES (?,?,?,?,?,?)').run(lead.id,lead.country,lead.sector,lead.website,JSON.stringify(lead),new Date().toISOString());sql.prepare('UPDATE employer_crawls SET next_at=? WHERE website=?').run(new Date(Date.now()+86400000).toISOString(),lead.website);
const resultA=await app.syncEurope('owner-a',finance,false);assert.ok(resultA.discovery.employers>=1);assert.ok(sql.prepare('SELECT data FROM jobs WHERE owner_id=?').all('owner-a').some(row=>JSON.parse(row.data).sourceId==='career:https://firm.example.com/jobs/controller'),'discovered real career data reaches personal job matching');await app.syncEurope('owner-b',finance,false);assert.ok(sql.prepare('SELECT COUNT(*) n FROM jobs WHERE owner_id=?').get('owner-b').n>=1,'public data reused while private matches remain owner scoped');assert.ok(sql.prepare('SELECT id FROM jobs WHERE owner_id=?').all('owner-b').every(r=>r.id.startsWith('owner-b:')));
assert.equal(sql.prepare('SELECT COUNT(*) n FROM applications').get().n,0);assert.equal(sql.prepare('SELECT COUNT(*) n FROM submissions').get().n,0);console.log('PASS: profile/target-country sector plans; real keyset contract; official-link traversal and JSON-LD; shared daily cache; robots, private DNS, redirect and quota protections; retained outage data; no CV, credential or application actions.');

assert.equal((await app.discoveryRoute.GET()).status,401);assert.equal((await app.discoveryRoute.POST(new Request('https://app.test/api/employer-discovery',{method:'POST',headers:{Origin:'https://app.test'}}))).status,401);sql.prepare('INSERT INTO profiles (owner_id,data,updated_at) VALUES (?,?,?)').run('owner-a',JSON.stringify(finance),new Date().toISOString());globalThis.__discoveryUser={userId:'owner-a',email:'a@example.test'};const beforeRouteCalls=calls.length;assert.equal((await app.discoveryRoute.GET()).status,200);assert.equal(calls.length,beforeRouteCalls,'status GET is read-only and never crawls');assert.equal((await app.discoveryRoute.POST(new Request('https://app.test/api/employer-discovery',{method:'POST',headers:{Origin:'https://evil.test'}}))).status,403);globalThis.__discoveryEnv.EMPLOYER_DISCOVERY_ENABLED='false';assert.equal((await app.discoveryRoute.POST(new Request('https://app.test/api/employer-discovery',{method:'POST',headers:{Origin:'https://app.test'}}))).status,503);assert.equal(calls.length,beforeRouteCalls,'blocked requests never read external pages');console.log('PASS: discovery API authentication, same-origin writes, disabled feature gate and read-only status.');

globalThis.__discoveryEnv.EMPLOYER_DISCOVERY_ENABLED='true';
sql.prepare('DELETE FROM jobs WHERE owner_id=?').run('owner-a');
const response=await app.discoveryRoute.POST(new Request('https://app.test/api/employer-discovery',{method:'POST',headers:{Origin:'https://app.test'}}));
assert.equal(response.status,200);
assert.ok((await response.json()).summary.employers>=1);
const matches=sql.prepare('SELECT data FROM jobs WHERE owner_id=?').all('owner-a');
assert.ok(matches.some(({data})=>JSON.parse(data).sourceId==='career:https://firm.example.com/jobs/controller'),'the career search action saves jobs for the current profile');

const template=JSON.parse(matches.find(({data})=>JSON.parse(data).source==='employer').data);
const careerJobs=Array.from({length:60},(_,index)=>{
 const url='https://firm.example.com/jobs/controller-'+index;
 return {...template,id:url,sourceId:'career:'+url,url,sourceUrl:url,applicationUrl:url,title:'Financial Controller '+index};
});
sql.prepare("UPDATE employer_crawls SET data=json_set(data,'$.jobs',json(?)) WHERE website=?").run(JSON.stringify(careerJobs),lead.website);
const monitored={...finance,preferences:{...finance.preferences,monitoring:true,notifyMatches:true}};
sql.prepare('INSERT INTO profiles (owner_id,data,updated_at) VALUES (?,?,?)').run('owner-c',JSON.stringify(monitored),new Date().toISOString());
globalThis.__discoveryUser={userId:'owner-c',email:'c@example.test'};
const search=()=>app.discoveryRoute.POST(new Request('https://app.test/api/employer-discovery',{method:'POST',headers:{Origin:'https://app.test'}}));
assert.equal((await search()).status,200);
assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM jobs WHERE owner_id=? AND json_extract(data,'$.source')='employer'").get('owner-c').n,60);
const noticeCount=()=>sql.prepare('SELECT COUNT(*) AS n FROM notifications WHERE owner_id=?').get('owner-c').n;
assert.equal(noticeCount(),60);
assert.equal((await search()).status,200);
assert.equal(noticeCount(),60,'repeated discovery does not resend match notifications');

const nordic=structuredClone(economist);
nordic.preferences.geography.countries=['NO','SE'];
const timestamp=new Date().toISOString(),nextAt=new Date(Date.now()+86400000).toISOString();
for(const country of ['NO','SE']){
 const cursorKey='employer-directory:'+country+':banks';
 sql.prepare('INSERT OR REPLACE INTO sync_state (id,data) VALUES (?,?)').run(cursorKey,JSON.stringify({checkedAt:timestamp,nextAt:Date.parse(nextAt)}));
}
for(let i=0;i<14;i++){
 const website='https://bank'+i+'.example.com/';
 const id='NO:banks:'+String(i).padStart(2,'0');
 const employer={...lead,id,country:'NO',website};
 const job={...bankJob,workLocations:[{country:'NO'}],sourceCheckedAt:timestamp};
 sql.prepare('INSERT INTO employer_directory VALUES (?,?,?,?,?,?)').run(id,'NO','banks',website,JSON.stringify(employer),timestamp);
 sql.prepare('INSERT INTO employer_crawls (website,data,next_at,checked_at,lease_until) VALUES (?,?,?,?,0)')
  .run(website,JSON.stringify({jobs:[job],boards:[],queue:[],checkedAt:timestamp,status:'ready'}),nextAt,timestamp);
}
const norwayBatch=await app.advanceEmployerDiscovery('nordic-test',nordic,true);
const swedenBatch=await app.advanceEmployerDiscovery('nordic-test',nordic,true);
assert.ok(norwayBatch.jobs.some(job=>job.workLocations.some(place=>place.country==='NO')));
assert.ok(swedenBatch.jobs.some(job=>job.workLocations.some(place=>place.country==='SE')),
 'Swedish banks are reached while Norwegian banks still have pending entries');
