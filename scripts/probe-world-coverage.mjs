import {readFile} from 'node:fs/promises';
import {build} from 'esbuild';
const registry=JSON.parse(await readFile('lib/employer-registry.json','utf8'));
const candidates=[['lever','spotify','Spotify'],['greenhouse','stripe','Stripe'],['greenhouse','cloudflare','Cloudflare'],['greenhouse','airbnb','Airbnb'],['ashby','notion','Notion'],['ashby','ramp','Ramp']];
for(const [provider,board,name]of candidates)if(!registry.some(b=>b.provider===provider&&b.board===board))registry.push({provider,board,name,scope:'international',countries:[],sectors:['Alle yrker'],careerUrl:'https://'+(provider==='lever'?'jobs.lever.co':provider==='ashby'?'jobs.ashbyhq.com':'boards.greenhouse.io')+'/'+board});
const bundled=await build({stdin:{contents:"export {employerFeed,employerJob,employerCountryLocations} from './lib/employer-sources';export {countryCode,worldCountries} from './lib/europe';",resolveDir:process.cwd(),loader:'ts'},bundle:true,format:'esm',platform:'node',write:false,logLevel:'silent'});
const api=await import('data:text/javascript;base64,'+Buffer.from(bundled.outputFiles[0].text).toString('base64'));
const evidence=new Map(),failures=[],checkedAt=new Date().toISOString();
for(let offset=0;offset<registry.length;offset+=3)await Promise.all(registry.slice(offset,offset+3).map(async board=>{
 try{
  const feed=api.employerFeed(board);const response=await fetch(feed.url,{redirect:'manual',signal:AbortSignal.timeout(18000),headers:{Accept:'application/json'}});
  if(!response.ok)throw Error('HTTP '+response.status);const value=await response.json();const rows=Array.isArray(value)?value:value[feed.field];if(!Array.isArray(rows)||!rows.length)throw Error('No public listings');
  const local=new Set();let count=0;
  for(const row of rows){
   if(board.provider==='smartrecruiters'){if(row.visibility&&row.visibility!=='PUBLIC'||row.location?.remote)continue;const code=api.countryCode(row.location?.country||'');if(code&&row.name)local.add(code);}
   else if(board.provider==='greenhouse'){if(row.internal_job_id===null||/remote/i.test(row.location?.name||''))continue;for(const l of api.employerCountryLocations(row))local.add(l.country);}
   else{const job=api.employerJob(board,row);if(!job||job.remote)continue;for(const l of job.workLocations||[])local.add(l.country);}
   count++;
  }
  board.observedCountries=[...local].sort();board.countries=[...new Set([...board.countries,...local])].sort();board.verifiedAt=checkedAt;board.sampleTotal=Number(value.totalFound)||rows.length;
  for(const code of local){const entries=evidence.get(code)||[];entries.push(board.provider+':'+board.board);evidence.set(code,entries);}
 }catch(e){failures.push({provider:board.provider,board:board.board,error:e.message});}
}));
const prior=JSON.parse(await readFile('lib/employer-coverage.json','utf8'));
if(Date.now()-Date.parse(prior.checkedAt)<86400000)for(const country of prior.countries)for(const board of country.observedBoards){const entries=evidence.get(country.code)||[];if(!entries.includes('smartrecruiters:'+board))entries.push('smartrecruiters:'+board);evidence.set(country.code,entries);}
const coverage={samples:[{checkedAt:prior.checkedAt,type:'Targeted European country probes'},{checkedAt,type:'Global public inventory sample'}],checkedAt,boards:registry.length,countries:api.worldCountries.map(c=>({code:c.code,observedBoards:evidence.get(c.code)||[]})),failures,sample:true};
console.log(JSON.stringify({registry,coverage}));
