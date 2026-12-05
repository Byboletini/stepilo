import assert from 'node:assert/strict';
import {createHash, webcrypto} from 'node:crypto';
import {build} from 'esbuild';
import {JSDOM} from 'jsdom';

const bundled=await build({
 stdin:{contents:"export {parseRecruiteeOfficeForm} from './lib/recruitee-office-form'; export {recruiteeOfficeScript,recruiteeOfficeReceiptScript} from './lib/recruitee-office-dom';",resolveDir:process.cwd()},
 bundle:true,write:false,platform:'node',format:'esm',
 plugins:[{name:'worker-env',setup(build){
  build.onResolve({filter:/^cloudflare:workers$/},()=>({path:'env',namespace:'test'}));
  build.onLoad({filter:/^env$/,namespace:'test'},()=>({contents:'export const env={};'}));
 }}],
});
const {parseRecruiteeOfficeForm,recruiteeOfficeScript,recruiteeOfficeReceiptScript}=await import(
 'data:text/javascript;base64,'+Buffer.from(bundled.outputFiles[0].text).toString('base64'));
const url='https://synthetic.recruitee.com/o/office-job/c/new';
const html=`<h1>Synthetic Controller</h1>
<form id="offer-application-form">
 <label>Name <input name="candidate.name" required></label>
 <input name="candidate.email" type="email" required>
 <input name="candidate.phone" type="tel" required>
 <input name="candidate.cv" type="file" required>
 <input name="candidate.coverLetterFile" type="file" required>
 <input name="candidate.textingConsent" type="checkbox">
 <input name="candidate.locations.type" type="hidden" value="multiple_choice">
 <fieldset><legend>Preferred location *</legend>
  <input name="candidate.locations.value" type="checkbox" value="17" id="office-1"><label for="office-1">Rotterdam</label>
  <input name="candidate.locations.value" type="checkbox" value="18" id="office-2"><label for="office-2">Anvers &amp; Port</label>
 </fieldset>
 <button type="submit" data-testid="submit-application-form-button">Send</button>
</form>`;
const office=parseRecruiteeOfficeForm(html,url);
assert.deepEqual(office,{url,label:'Preferred location',multiple:true,options:[{value:'17',label:'Rotterdam'},{value:'18',label:'Anvers & Port'}]});
const radio=html.replace('multiple_choice','single_choice').replaceAll('candidate.locations.value" type="checkbox','candidate.locations.value" type="radio');
assert.equal(parseRecruiteeOfficeForm(radio,url).multiple,false);
assert.equal(parseRecruiteeOfficeForm(html.replace('value="18"','value="17"'),url),undefined);
const newRequired=html.replace('</form>','<label for="extra">Work permit</label><select id="extra" name="custom" required></select></form>');
assert.deepEqual(parseRecruiteeOfficeForm(newRequired,url).unsupportedFields,['Work permit']);

const dom=new JSDOM(html,{url,runScripts:'outside-only'});
const {window}=dom;
Object.defineProperty(window.crypto,'subtle',{value:webcrypto.subtle});
window.File=File;
window.DataTransfer=class {
 files=[];
 items={add:file=>this.files.push(file)};
};
for(const input of window.document.querySelectorAll('input[type=file]')){
 let files=[];
 Object.defineProperty(input,'files',{get:()=>files,set:value=>{files=value;}});
 // jsdom does not check synthetic files assigned through the property shim.
 Object.defineProperty(input,'validity',{get:()=>({valid:files.length===1})});
}
const attachment=(name,content)=>({name,bytes:Buffer.from(content).toString('base64'),digest:createHash('sha256').update(content).digest('hex')});
const packet={office,title:'Synthetic Controller',selected:['18'],
 profile:{name:'Synthetic Candidate',email:'candidate@example.test',phone:'+47 90000000'},
 letter:'Synthetic application letter.',cv:attachment('cv.pdf','%PDF-cv'),letterFile:attachment('letter.pdf','%PDF-letter')};
const run=(mode,overrides={})=>window.eval(recruiteeOfficeScript({...packet,mode,...overrides}));
let attempts=0;
// The adapter checks validity itself. Allow jsdom to deliver the submit event
// because its internal file inputs do not see the files assigned by the shim.
window.document.querySelector('form').noValidate=true;
window.document.querySelector('form').addEventListener('submit',event=>{event.preventDefault();attempts++;});
assert.equal((await run('check')).ready,true);
const securityCheck=window.document.createElement('iframe');
securityCheck.src='https://example.test/recaptcha';
securityCheck.getClientRects=()=>[{}];
window.document.body.append(securityCheck);
assert.equal((await run('check')).challenge,true,'a visible security challenge prevents the adapter from filling the form');
securityCheck.remove();
assert.match((await run('check',{selected:['89']})).blocked,/Velg et arbeidssted/);
assert.match((await run('check',{title:'Wrong posting'})).blocked,/stillingen er endret/);
assert.match((await run('check',{office:{...office,url:'https://unrelated.example/o/office-job/c/new'}})).blocked,/stillingen er endret/);
const extra=window.document.createElement('input');
extra.name='custom';extra.required=true;
window.document.querySelector('form').append(extra);
assert.match((await run('check')).blocked,/ekstra felt/);extra.remove();
const location=window.document.querySelector('#office-2');
location.value='98';
assert.match((await run('check')).blocked,/Arbeidsstedene i skjemaet er endret/);location.value='18';
assert.equal((await run('fill')).filled,true);
assert.equal(window.document.querySelector('input[type=email]').value,packet.profile.email);
assert.equal(window.document.querySelector('#office-1').checked,false);
assert.equal(location.checked,true);
assert.equal(window.document.querySelector('input[name="candidate.textingConsent"]').checked,false);
const plan=await run('inspect');
assert.equal(plan.fields[0].value,'Anvers & Port');
assert.equal(attempts,0,'read, fill and preview never send');
assert.match((await run('execute',{expected:'changed'})).blocked,/endret/);
const savedCv=window.document.querySelector('input[name="candidate.cv"]');
const original=savedCv.files;
savedCv.files=[new File(['other bytes'],'cv.pdf')];
assert.match((await run('execute',{expected:plan.signature})).blocked,/Vedleggene/);
savedCv.files=original;
assert.equal(attempts,0);
assert.equal((await run('execute',{expected:plan.signature})).performed,true);
assert.equal(attempts,1);
const receipt=()=>window.eval(recruiteeOfficeReceiptScript(url));
assert.equal((await receipt()).confirmed,false,'clicking send is not delivery confirmation');
window.document.body.innerHTML='<div aria-live="assertive"><p>Your application has been successfully submitted!</p></div>';
assert.equal((await receipt()).confirmed,true);
dom.reconfigure({url:'https://synthetic.recruitee.com/o/another-job/c/new'});
assert.equal((await receipt()).confirmed,false);
window.close();
console.log('PASS: native office choices, explicit sending, document integrity and receipt verification on a synthetic form.');
