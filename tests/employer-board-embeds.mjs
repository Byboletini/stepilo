// Employer homepages that embed an applicant tracking system must reveal the real board.
import {build} from 'esbuild';import assert from 'node:assert/strict';
const bundled=await build({stdin:{contents:"export * from './lib/employer-sources';export * from './lib/career-parser';",resolveDir:process.cwd(),loader:'ts'},bundle:true,format:'esm',platform:'node',write:false,logLevel:'silent',plugins:[{name:'b',setup(b){b.onResolve({filter:/^cloudflare:workers$/},()=>({path:'env',namespace:'t'}));b.onLoad({filter:/.*/,namespace:'t'},()=>({contents:'export const env={}',loader:'js'}))}}]});
const app=await import('data:text/javascript;base64,'+Buffer.from(bundled.outputFiles[0].text).toString('base64'));
const b=u=>{const r=app.employerBoardFromUrl(u);return r&&[r.provider,r.board,r.careerUrl,r.region||''].join('|');};
assert.equal(b('https://boards.greenhouse.io/embed/job_board?for=examplebnb'),'greenhouse|examplebnb|https://job-boards.greenhouse.io/examplebnb|','Greenhouse embed is not a board called "embed"');
assert.equal(b('https://job-boards.greenhouse.io/embed/job_app?for=examplebnb&token=123'),'greenhouse|examplebnb|https://job-boards.greenhouse.io/examplebnb|');
assert.equal(b('https://boards-api.greenhouse.io/v1/boards/examplebnb/jobs'),'greenhouse|examplebnb|https://job-boards.greenhouse.io/examplebnb|');
assert.equal(b('https://job-boards.greenhouse.io/examplebnb/jobs/1'),'greenhouse|examplebnb|https://job-boards.greenhouse.io/examplebnb|');
assert.equal(b('https://careers.smartrecruiters.com/ExampleCo'),'smartrecruiters|ExampleCo|https://jobs.smartrecruiters.com/ExampleCo|');
assert.equal(b('https://api.lever.co/v0/postings/exampleco?mode=json'),'lever|exampleco|https://jobs.lever.co/exampleco|');
assert.equal(b('https://api.eu.lever.co/v0/postings/exampleco'),'lever|exampleco|https://jobs.eu.lever.co/exampleco|eu');
assert.equal(b('https://api.ashbyhq.com/posting-api/job-board/exampleco'),'ashby|exampleco|https://jobs.ashbyhq.com/exampleco|');
assert.equal(b('https://boards.greenhouse.io/embed/job_board?for=bad%20name'),null,'unsafe board names are rejected');
const page='<html><body><h1>Careers</h1><div id="grnhse_app"></div><script src="https://boards.greenhouse.io/embed/job_board/js?for=examplebnb"></script><script src="https://cdn.example.com/app.js"></script></body></html>';
const parsed=app.parseCareerHtml(page,'https://careers.example.com/','Example');
assert.deepEqual(parsed.boards.map(x=>x.provider+':'+x.board),['greenhouse:examplebnb'],'a script-embedded board on the employer site is discovered');
assert.equal(parsed.boards[0].name,'Example');
console.log('PASS: Greenhouse/Lever/Ashby/SmartRecruiters embeds and API addresses on employer sites resolve to the real board.');
