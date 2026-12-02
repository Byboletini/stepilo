import {build} from 'esbuild';
import {JSDOM} from 'jsdom';
import {zipSync,strToU8} from 'fflate';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {PDFDocument} from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import {prepareCvReader} from '../scripts/prepare-cv-reader.mjs';

await prepareCvReader();
const pdfReader=await import('../public/cv-reader/pdf.min.mjs');
pdfReader.GlobalWorkerOptions.workerSrc=pathToFileURL('public/cv-reader/pdf.worker.min.mjs').href;
const fixture=await PDFDocument.create();
fixture.registerFontkit(fontkit);
const font=await fixture.embedFont(readFileSync('node_modules/pdfjs-dist/standard_fonts/LiberationSans-Regular.ttf'),{subset:true});
const pdfName='Alex Example – økonomi';
fixture.addPage().drawText(pdfName,{font});
const originalTransfer=Object.getOwnPropertyDescriptor(ArrayBuffer.prototype,'transferToFixedLength');
Reflect.deleteProperty(ArrayBuffer.prototype,'transferToFixedLength');
const loadPdf=pdfReader.getDocument({data:await fixture.save(),useSystemFonts:false,disableFontFace:true,stopAtErrors:true});
try{
 const page=await (await loadPdf.promise).getPage(1);
 assert.equal((await page.getTextContent()).items.map(item=>item.str).join(''),pdfName);
 const operators=await page.getOperatorList();
 assert.ok(operators.fnArray.includes(pdfReader.OPS.showText),'embedded fonts work without ArrayBuffer.transferToFixedLength');
}finally{
 await loadPdf.destroy();
 if(originalTransfer)Object.defineProperty(ArrayBuffer.prototype,'transferToFixedLength',originalTransfer);
}
const dom=new JSDOM('<html><body><div id="root"></div></body></html>',{url:'https://stepilo.example'});
globalThis.window=dom.window;globalThis.document=dom.window.document;globalThis.DOMParser=dom.window.DOMParser;globalThis.HTMLElement=dom.window.HTMLElement;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const built=await build({stdin:{contents:"export {default as CvImport} from './app/components/cv-import';export {readCvLocally,docxText} from './lib/cv-local';export {parseCvText} from './lib/cv-text';export {cvLanguage,localizedProfileText} from './lib/profile-text';export {emptyProfile} from './lib/model';export {createRoot} from 'react-dom/client';export {act,createElement} from 'react';",resolveDir:process.cwd(),loader:'tsx'},bundle:true,jsx:'automatic',platform:'node',format:'esm',write:false,logLevel:'silent'});
const catalogue=JSON.parse(readFileSync('lib/i18n/cv-import.json','utf8'));for(const messages of Object.values(catalogue)){assert.deepEqual(Object.keys(messages).sort(),Object.keys(catalogue.en).sort());assert.ok(Object.values(messages).every(v=>v.trim()));}
const app=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].text).toString('base64'));
const englishCv={...app.emptyProfile,experience:[{id:'sample',title:'Analyst',organization:'Example',period:'2020 - present',description:'Reviewed the annual reports and supported training during an office reorganization.'}]};
assert.equal(app.cvLanguage(englishCv,'nb'),'en','English experience receives English CV section headings even when the app is Norwegian');
assert.match(app.localizedProfileText(englishCv,app.cvLanguage(englishCv,'nb')),/WORK EXPERIENCE/i);
assert.equal(app.cvLanguage({...englishCv,cvLanguage:'nb'},'en'),'nb','an explicit CV language overrides automatic detection');
assert.equal(app.cvLanguage({...app.emptyProfile,summary:'Arbeid med opplæring og vurdering av erfaring.'},'en'),'nb');
assert.equal(app.cvLanguage(app.emptyProfile,'fr'),'fr','an empty CV follows the app language');
const text='Alex Example\nSoftware Developer\nalex@example.test\nPhone: +47 999 88 777\nLocation: Oslo\n\nPROFILE\nDevelops reliable services.\n\nWORK EXPERIENCE\nDeveloper | Example Company\n2020 – 2025\n• Built internal tools.\n\nAnalyst | Second Company\n2017 – 2020\n• Analysed reports.\n\nEDUCATION\nBSc Computer Science\nExample University\n2014 – 2017\n\nSKILLS\nJavaScript, SQL\n\nLANGUAGES\nNorwegian, English';
const parsed=app.parseCvText(text);assert.equal(parsed.profile.name,'Alex Example');assert.equal(parsed.profile.email,'alex@example.test');assert.equal(parsed.profile.phone,'+47 999 88 777');assert.equal(parsed.profile.location,'Oslo');assert.equal(parsed.profile.experience.length,2);assert.equal(parsed.profile.experience[0].organization,'Example Company');assert.equal(parsed.profile.education[0].period,'2014 – 2017');assert.equal(parsed.text,text);assert.equal(parsed.changes.length,0,'local import never claims AI writing improvements');
const dateFirst=app.parseCvText('Alex Example\nWORK EXPERIENCE\n2021 – present\nDeveloper | Company One\n• Built services\n2018 – 2021\nAnalyst | Company Two\n• Analysed reports');assert.equal(dateFirst.profile.experience.length,2);assert.equal(dateFirst.profile.experience[1].organization,'Company Two');
const fullDates=app.parseCvText('Alex Example\nWORK EXPERIENCE\n[01/05/2020 – 30/06/2024]\nDeveloper | Example Company\n• Built services\nEDUCATION\n2019\nComputer Science\nExample University');assert.equal(fullDates.profile.experience[0].period,'01/05/2020 – 30/06/2024');assert.equal(fullDates.profile.experience[0].title,'Developer');assert.equal(fullDates.profile.education[0].period,'2019');
const unknown=app.parseCvText('Alex Example\nUnconventional section\nAll original facts remain here.');assert.equal(unknown.text.includes('All original facts remain here.'),true);assert.ok(unknown.questions.length>1);assert.equal(unknown.profile.summary,'','unclassified facts are not fabricated into a summary');
assert.throws(()=>app.parseCvText('x'.repeat(80001)),/80 000/);assert.throws(()=>app.parseCvText('  '),/lesbar tekst/);
const xml='<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+text.split('\n').map(line=>'<w:p><w:r><w:t>'+line.replaceAll('&','&amp;').replaceAll('<','&lt;')+'</w:t></w:r></w:p>').join('')+'<w:p><w:r><w:t>Unicode: Ø Æ Å ë é</w:t></w:r></w:p><w:del><w:r><w:delText>Deleted private text</w:delText></w:r></w:del></w:body></w:document>';
const zip=zipSync({'word/document.xml':strToU8(xml),'word/header1.xml':strToU8('<w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:r><w:t>Contact</w:t></w:r></w:p></w:hdr>')});
const extracted=app.docxText(zip);assert.match(extracted,/Ø Æ Å ë é/);assert.ok(!extracted.includes('Deleted private text'));assert.ok(extracted.startsWith('Contact'));
const word=await app.readCvLocally(new File([zip],'test.docx'));assert.equal(word.profile.name,'Alex Example');assert.equal(word.profile.experience.length,2);assert.ok(word.text.includes('Example University'));
await assert.rejects(()=>app.readCvLocally(new File([zip],'old.doc')),/\.docx/);
await assert.rejects(()=>app.readCvLocally(new File(['not a PDF'],'broken.pdf')),/gyldig/);
await assert.rejects(()=>app.readCvLocally(new File([new Uint8Array([80,75,3,4,0,0,0])],'broken.docx')),/Word-filen kunne ikke åpnes/);
await assert.rejects(()=>app.readCvLocally(new File([new Uint8Array(8_000_001)],'large.txt')),/8 MB/);
await assert.rejects(()=>app.readCvLocally(new File([new Uint8Array([255,0,253])],'bad.txt')),/UTF-8/);
assert.throws(()=>app.docxText(zipSync({'word/document.xml':strToU8('x'.repeat(2_000_001))})),/mye tekst/);
assert.throws(()=>app.docxText(zipSync({'word/document.xml':strToU8('<!DOCTYPE x [<!ENTITY e "x">]><x/>')})),/kunne ikke åpnes/);
const controller=new AbortController();controller.abort();await assert.rejects(()=>app.readCvLocally(new File([text],'cv.txt'),controller.signal),e=>e.name==='AbortError');
const requests=[];let patch;globalThis.fetch=async(url,options={})=>{requests.push({url,options});if(url==='/api/cv/original')return Response.json({document:{id:'private-original',name:'cv.txt',mime:'text/plain',kind:'attachment',size:text.length,createdAt:new Date().toISOString()}});throw Error('Unexpected network call: '+url);};
let docs=[];let root=app.createRoot(document.getElementById('root'));
const props={profile:structuredClone(app.emptyProfile),ready:false,signedIn:true,onApply:p=>{patch=p;},onDocument:d=>docs.push(d),onNotice:()=>{}};
await app.act(async()=>root.render(app.createElement(app.CvImport,props)));
const button=label=>[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===label);
assert.equal(document.querySelector('input[value=local]').checked,true);assert.ok(!document.body.textContent.includes('Koble til AI-skrivehjelp'));
await app.act(async()=>document.querySelector('input[type=checkbox]').click()); // No original upload.
async function chooseAndRead(){const input=document.querySelector('input[type=file]');Object.defineProperty(input,'files',{value:[new File([text],'cv.txt',{type:'text/plain'})],configurable:true});await app.act(async()=>input.dispatchEvent(new window.Event('change',{bubbles:true})));assert.equal(button('Importer uten AI').disabled,false,'no key, consent, or credit is required');await app.act(async()=>{button('Importer uten AI').click();await new Promise(resolve=>setTimeout(resolve,30));});}
await chooseAndRead();assert.match(document.body.textContent,/Kontroller det vi fant/);assert.equal(patch,undefined,'reading the CV never modifies the profile');assert.equal(requests.length,0,'local parsing without original storage makes no network request');
const name=document.querySelector('input[aria-label=Navn]');await app.act(async()=>{Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(name,'Edited Example');name.dispatchEvent(new window.Event('input',{bubbles:true}));});
await app.act(async()=>button('Bruk valgte opplysninger').click());assert.equal(patch.name,'Edited Example');assert.equal(patch.experience.length,2);assert.equal(button('Importer uten AI').disabled,true,'closing review clears the old file selection');
await app.act(async()=>document.querySelector('input[type=checkbox]').click());await chooseAndRead();assert.equal(docs.length,1);assert.equal(requests.length,1);assert.equal(requests[0].url,'/api/cv/original','the only request stores an opted-in private original');
await app.act(async()=>button('Forkast forslaget').click());await app.act(async()=>document.querySelector('input[value=ai]').click());assert.equal(button('Les og forbedre CV-en').disabled,true,'AI import remains gated without a key');assert.ok(document.body.textContent.includes('Koble til AI-skrivehjelp'));
assert.equal(requests.filter(r=>r.url==='/api/cv/import').length,0,'the AI import endpoint is never used by ordinary import');
await app.act(async()=>root.unmount());dom.window.close();console.log('PASS: real DOCX/TXT parsing, Unicode, preserved source, multi-job facts, malformed/oversized files, cancellation, editable review, explicit apply, optional private storage, and local import without AI credentials or provider calls.');process.exit(0);
