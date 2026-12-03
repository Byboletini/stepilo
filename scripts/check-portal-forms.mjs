// Read-only check that real Greenhouse, Lever and Ashby application forms load in
// the Hirlo desktop app and expose the fields Hirlo fills in. It picks one public
// job per board through the systems' public job APIs, opens the form without
// filling or submitting anything, and prints what Hirlo can see.
// Usage (from hirlo-source, after `npm ci` in clients/desktop):
//   node scripts/check-portal-forms.mjs [greenhouse:board] [lever:board] [ashby:board]
import {build} from 'esbuild';import {writeFileSync,mkdtempSync} from 'node:fs';import {spawnSync} from 'node:child_process';import os from 'node:os';import path from 'node:path';
const boards=process.argv.slice(2).length?process.argv.slice(2):['greenhouse:airbnb','greenhouse:stripe','lever:sonatype','lever:spotify','ashby:notion','ashby:ramp'];
const bundled=await build({stdin:{contents:"export {applicationAutofillScript} from './lib/application-autofill';",resolveDir:process.cwd(),loader:'ts'},bundle:true,format:'esm',platform:'node',write:false,logLevel:'silent',plugins:[{name:'b',setup(b){b.onResolve({filter:/^cloudflare:workers$/},()=>({path:'env',namespace:'t'}));b.onLoad({filter:/.*/,namespace:'t'},()=>({contents:'export const env={}',loader:'js'}))}}]});
const {applicationAutofillScript}=await import('data:text/javascript;base64,'+Buffer.from(bundled.outputFiles[0].text).toString('base64'));
const get=async url=>{const r=await fetch(url,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error(url+' '+r.status);return r.json();};
const targets=[];
for(const entry of boards){const [system,board]=entry.split(':');try{
 let url;
 if(system==='greenhouse'){const d=await get('https://boards-api.greenhouse.io/v1/boards/'+board+'/jobs');const j=d.jobs?.[0];if(j)url='https://job-boards.greenhouse.io/embed/job_app?for='+board+'&token='+j.id;}
 if(system==='lever'){const d=await get('https://api.lever.co/v0/postings/'+board+'?mode=json&limit=1');if(d[0])url=d[0].hostedUrl+'/apply';}
 if(system==='ashby'){const d=await get('https://api.ashbyhq.com/posting-api/job-board/'+board);const j=d.jobs?.find(x=>x.isListed);if(j)url=j.jobUrl.replace(/\/$/,'')+'/application';}
 if(!url){console.log(entry+': no open public job');continue;}
 const origin=new URL(url).origin;
 targets.push({system,board,url,origin,inspect:applicationAutofillScript({origin,name:'',email:'',phone:'',letter:'',cv:'',cvName:'',mode:'inspect'})});
}catch(e){console.log(entry+': '+e.message);}}
const dir=mkdtempSync(path.join(os.tmpdir(),'hirlo-check-'));const file=path.join(dir,'targets.json');writeFileSync(file,JSON.stringify(targets));
const electron=path.join('clients','desktop','node_modules','.bin','electron');
const run=spawnSync(electron,[path.join('clients','desktop','smoke','live-form-check.cjs'),file],{encoding:'utf8',timeout:600000});
const line=(run.stdout||'').split('\n').find(l=>l.startsWith('CHECK '));if(!line){console.error(run.stderr||run.stdout);process.exit(1);}
const kinds={name:/name|navn|namn/,email:/e-?mail|e-?post/,phone:/phone|telefon|mobile/,resume:/resume|cv|curriculum/,letter:/cover|letter|søknad|motivation|additional|comments/};
for(const r of JSON.parse(line.slice(6))){
 const labels=(r.labels||[]).join(' | ').toLowerCase();
 const seen=Object.entries(kinds).filter(([,re])=>re.test(labels)).map(([k])=>k);
 console.log(`${r.system}:${r.board}  ${r.error?'FEIL: '+r.error:`skjema lastet, ${r.labels?.length||0} felt, CV-opplasting: ${r.files?'ja':'nei'}, CAPTCHA: ${r.captcha?'ja':'nei'}${r.blocked?', SPERRET':''}${r.inspectBlocked?', '+r.inspectBlocked:''}`}\n    Hirlo gjenkjenner: ${seen.join(', ')||'–'}\n    ${r.url}`);
}
