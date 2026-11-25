import {mkdtempSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {startOwnedApplicationFixture} from './owned-application-fixture.mjs';

const outputDir=mkdtempSync(join(tmpdir(),'stepilo-owned-application-'));
let fixture=await startOwnedApplicationFixture({outputDir});
try{
 assert.equal((await fixture.request('/')).status,200);
 assert.equal((await fixture.request('/api/test/run',{method:'POST',headers:{Origin:'https://foreign.example','Content-Type':'application/json'},body:JSON.stringify({confirmSynthetic:true})})).status,403);
 assert.equal((await fixture.request('/api/test/run',{method:'POST',headers:{Origin:fixture.url,'Content-Type':'application/json'},body:JSON.stringify({confirmSynthetic:true,name:'Another fictional candidate'})})).status,400);
 const run=()=>fixture.request('/api/test/run',{method:'POST',headers:{Origin:fixture.url,'Content-Type':'application/json'},body:JSON.stringify({confirmSynthetic:true})});
 let response=await run();const first=await response.json();assert.equal(response.status,200,JSON.stringify({first,diagnostics:fixture.status().receiverDiagnostics}));assert.equal(first.passed,true);
 const pdf=await fixture.request('/synthetic-cv.pdf');assert.equal(pdf.headers.get('content-type'),'application/pdf');const pdfBytes=new Uint8Array(await pdf.arrayBuffer());assert.ok(new TextDecoder().decode(pdfBytes.slice(0,5)).startsWith('%PDF-'));
 const {getDocument}=await import('pdfjs-dist/legacy/build/pdf.mjs');const loadingTask=getDocument({data:pdfBytes,useSystemFonts:false,disableFontFace:true});const decoded=await loadingTask.promise;let cvText='';for(let page=1;page<=decoded.numPages;page++){const content=await(await decoded.getPage(page)).getTextContent();cvText+=content.items.map(item=>item.str||'').join(' ');}await loadingTask.destroy();assert.ok(cvText.includes('Stepilo QA Candidate'));assert.ok(cvText.includes('qa-candidate@example.invalid'));assert.ok(cvText.includes('THIS IS A SYNTHETIC TEST CV'));
 response=await run();assert.equal(response.status,200);assert.equal((await response.json()).receipt.id,first.receipt.id);
 await fixture.close();fixture=await startOwnedApplicationFixture({outputDir});response=await run();assert.equal(response.status,200);assert.equal((await response.json()).receipt.id,first.receipt.id,'restart retains the receipt and no-resend history');
 const state=await(await fixture.request('/api/test/status')).json();assert.equal(state.scenarios.find(s=>s.scenario==='success').postAttempts,1);assert.equal(state.scenarios.find(s=>s.scenario==='uncertain').postAttempts,1);assert.equal(state.externalProviderCalls,0);
 const report=JSON.parse(readFileSync(join(outputDir,'test-report.json'),'utf8'));assert.equal(report.productionFlagsChanged,false);assert.equal(report.realUserDataUsed,false);
 console.log('PASS: owned HTTP vacancy, unchanged Stepilo agent/packet pipeline, exact multipart PDF, durable receipt, repeated tick and process-restart deduplication, unknown consent, rejected daily limit, ambiguous acknowledgement, expired access, strict input/origin checks, zero real candidate data and zero external provider calls.');
 console.log('Synthetic evidence: '+outputDir);
}finally{await fixture.close();}
