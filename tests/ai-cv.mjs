import {build} from 'esbuild';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {PDFDocument} from 'pdf-lib';
import {JSDOM} from 'jsdom';
import assert from 'node:assert/strict';

const db=new DatabaseSync(':memory:');
for(const file of readdirSync('drizzle').filter(file=>file.endsWith('.sql')).sort())db.exec(readFileSync('drizzle/'+file,'utf8'));
const objects=new Map();
globalThis.__cvEnv={APP_OPERATOR_USER_ID:'administrator',AI_CV_PILOT_OWNER_ID:'operator',OPENAI_API_KEY:'synthetic-key',
 DB:{prepare(query){
  let values=[];
  return {bind(...args){values=args;return this;},async first(){return db.prepare(query).get(...values)||null;},async all(){return {results:db.prepare(query).all(...values)};},async run(){return {meta:{changes:Number(db.prepare(query).run(...values).changes)}};}};
 }},
 BUCKET:{async put(key,bytes){objects.set(key,bytes);},async delete(key){objects.delete(key);}},
};
globalThis.__cvUser={userId:'other'};
const dom=new JSDOM('<div id="root"></div>',{url:'https://hirlo.example/',pretendToBeVisual:true});
globalThis.window=dom.window;globalThis.document=dom.window.document;
Object.defineProperty(globalThis,'navigator',{value:dom.window.navigator,configurable:true});
globalThis.IS_REACT_ACT_ENVIRONMENT=true;

const built=await build({stdin:{contents:`
 export {GET,POST} from './app/api/cv/ai/route';
 export {GET as savedCvs} from './app/api/cv/saved/route';
 export {applicationPdf} from './lib/documents';
 export {europeanCvLanguages,cvPresentationDirection} from './lib/ai-cv-languages';
 export {emptyProfile} from './lib/model';
 export {scheduleClock} from './lib/onboarding';
 export {default as Builder} from './app/components/ai-cv-builder';
 export {I18nProvider} from './app/components/i18n';
 export {createRoot} from 'react-dom/client';
 export {createElement,act} from 'react';
 `,resolveDir:process.cwd(),loader:'tsx'},bundle:true,jsx:'automatic',platform:'node',format:'esm',write:false,
 plugins:[{name:'cv-fixture',setup(plugin){
  plugin.onResolve({filter:/^(cloudflare:workers|\.\/auth-user)$/},args=>({path:args.path,namespace:'cv-fixture'}));
  plugin.onLoad({filter:/.*/,namespace:'cv-fixture'},args=>({contents:args.path==='cloudflare:workers'
   ?'export const env=globalThis.__cvEnv;':'export async function getStepiloUser(){return globalThis.__cvUser;}'}));
 }}]});
const app=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].text).toString('base64'));
const profile={...structuredClone(app.emptyProfile),name:'Élise Exemple',email:'elise@example.test',phone:'+4720000000',
 experience:[{id:'job',title:'Rådgiver',organization:'Eksempel Regnskap',period:'2020 – 2025',description:'Vurderte dokumentasjon og fulgte opp saker.'}],
 education:[{id:'degree',title:'Regnskap',organization:'Eksempelskolen',period:'2017 – 2020',description:'Analyserte budsjettdata i Excel.'}],
 skills:'Excel',languages:'Norsk – flytende'};
const origin='https://hirlo.example',url=origin+'/api/cv/ai';
const post=(body,from=origin)=>app.POST(new Request(url,{method:'POST',headers:{Origin:from,'Content-Type':'application/json'},body:JSON.stringify(body)}));
const quota=async()=>(await (await app.GET()).json()).quota;
const generate=(language='fr',data=profile)=>post({action:'generate',language,profile:data});
let tokens=3000,fail=false,malformed=false;
let paidCalls=0,pdfCalls=0,countCalls=0,pdfRequest;
const requestLog=[];
globalThis.fetch=async(target,options={})=>{
 if(target==='/api/cv/ai'){
  if(options.method!=='POST')return app.GET();
  const body=JSON.parse(options.body);
  const response=post(body);
  if(body.action==='pdf'){pdfCalls++;pdfRequest=response;}
  return response;
 }
 assert.ok(target.startsWith('https://api.openai.com/v1/responses'));
 const body=JSON.parse(options.body);
 assert.equal(body.model,'gpt-6-luna');
 assert.equal(body.text.format.name,'stepilo_cv');
 const {language,facts}=JSON.parse(body.input);
 assert.match(language.name,/French|English|Walloon|Norwegian Bokmål/);
 for(const value of [profile.name,profile.email,profile.phone,profile.experience[0].organization,profile.experience[0].period]){
  assert.ok(!body.input.includes(value),'contact and identity fields stay out of the AI request');
 }
 assert.equal(facts.experience[0].description,profile.experience[0].description);
 if(target.endsWith('/input_tokens')){countCalls++;return Response.json({input_tokens:tokens});}
 paidCalls++;
 assert.equal(body.max_output_tokens,4000);
 assert.equal(body.store,false);
 assert.equal(body.prompt_cache_options.ttl,'30m');
 requestLog.push(language);
 if(fail)return Response.json({error:{code:'rate_limit_exceeded'}},{status:429});
 const french=language.tag==='fr';
 const bokmaal=language.tag==='nb';
 const result={presentation:{tag:bokmaal?'norwegian bokmål':language.tag||'wa',headings:french?
  {profile:'Profil',experience:'Expérience professionnelle',education:'Formation',skills:'Compétences',languages:'Langues'}:
  {profile:'Profile',experience:'Work experience',education:'Education',skills:'Skills',languages:'Languages'}},headline:bokmaal?'':french?'Conseillère en comptabilité':'Accounting adviser',
  summary:bokmaal?'Vurderte dokumentasjon og fulgte opp saker.':french?'Évaluation de documents et suivi de dossiers.':'Reviewed documentation and followed up cases.',
  skills:'Excel',languages:french?'Norvégien – courant':'Norwegian – fluent',
  experience:bokmaal?[
   {ref:'experience-3',title:'Kontrollør',description:'Kontrollerte dokumentasjon.'},
   {ref:'experience-99',title:'Oppdiktet rolle',description:'Skal ignoreres.'},
   {ref:'experience-1',title:'Saksbehandler',description:'Fulgte opp saker.'},
  ]:[{ref:'experience-1',title:french?'Conseillère':'Adviser',description:french?'Évaluation des pièces et suivi des dossiers.':'Reviewed documents and followed up cases.'}],
  education:bokmaal?[]:[{ref:'education-1',title:french?'Comptabilité':'Accounting',description:french?'Analyse de données budgétaires dans Excel.':'Analysed budget data in Excel.'}]};
 return Response.json({status:'completed',output:[{content:[{type:'output_text',text:malformed?'{':JSON.stringify(result)}]}]});
};

assert.equal((await app.GET()).status,403);
assert.equal((await generate()).status,403);
globalThis.__cvUser={userId:'administrator'};
assert.equal((await app.GET()).status,403,'billing administrators do not inherit access to the CV pilot');
globalThis.__cvUser={userId:'operator'};
delete globalThis.__cvEnv.AI_CV_PILOT_OWNER_ID;
assert.equal((await app.GET()).status,403,'a missing configuration leaves the pilot closed');
globalThis.__cvEnv.AI_CV_PILOT_OWNER_ID='operator';
assert.equal((await post({action:'generate',language:'fr',profile},'https://other.example')).status,403);
assert.equal((await generate('fr',{...profile,name:''})).status,400);
assert.equal((await generate('invalid')).status,400);
assert.equal(countCalls,0);
assert.deepEqual(await quota(),{used:0,limit:2});

tokens=8001;
assert.equal((await generate()).status,413);
assert.equal(paidCalls,0);
assert.equal((await quota()).used,0);
tokens=3000;
const dailyKey='agent-letter:reserved-cost:'+app.scheduleClock('Europe/Oslo').day;
db.prepare('INSERT INTO ai_usage VALUES (?,?)').run(dailyKey,990000);
assert.equal((await generate()).status,429,'existing letter spending and CV spending use one daily reservation');
assert.equal(paidCalls,0);
assert.equal((await quota()).used,0);
db.prepare('DELETE FROM ai_usage WHERE id=?').run(dailyKey);

malformed=true;
assert.equal((await generate()).status,502);
assert.equal((await quota()).used,0);
assert.equal(db.prepare('SELECT count FROM ai_usage WHERE id=?').get(dailyKey).count,23750,'paid attempts stay reserved against the daily budget');
malformed=false;
fail=true;
assert.equal((await generate()).status,429);
assert.equal((await quota()).used,0,'a provider error does not consume a monthly CV');
fail=false;

const root=app.createRoot(document.getElementById('root'));
let stored,documentSaved;
const savedPdf=new Promise(resolve=>{documentSaved=resolve;});
await app.act(async()=>root.render(app.createElement(app.I18nProvider,{initialLocale:'nb',hasSavedLocale:true},
 app.createElement(app.Builder,{profile,available:true,onDocument:doc=>{stored=doc;documentSaved();},
  renderPreview:(preview,presentation)=>app.createElement('article',{lang:presentation.tag},presentation.headings.experience+' '+preview.summary)}))));
const button=label=>[...document.querySelectorAll('button')].find(button=>button.textContent.trim()===label);
await app.act(async()=>{
 const select=document.querySelector('select');
 const languages=[...select.options].map(option=>option.value);
 for(const code of ['bg','hr','cs','da','nl','en','et','fi','fr','de','el','hu','ga','it','lv','lt','mt','pl','pt','ro','sk','sl','es','sv','nn','uk','is','se','sr-Cyrl','ar','yi','other'])assert.ok(languages.includes(code),code);
 select.value='fr';
 select.dispatchEvent(new window.Event('change',{bubbles:true}));
});
await app.act(async()=>button('Lag AI-utkast').click());
assert.match(document.querySelector('article[lang=fr]').textContent,/Expérience professionnelle.*Évaluation/);
assert.match(document.body.textContent,/1 av 2 AI-CV-er igjen/);
await app.act(async()=>{
 button('Lagre som PDF').click();
 const response=await pdfRequest;
 assert.equal(response.status,201,JSON.stringify(await response.clone().json()));
 await savedPdf;
});
assert.equal(pdfCalls,1);
assert.ok(stored,document.querySelector('[role=alert]')?.textContent||'PDF did not save');
assert.equal(stored.kind,'cv');
assert.equal(stored.mime,'application/pdf');
assert.match(stored.name,/-fr\.pdf$/);
assert.equal(document.querySelector('a[download]').textContent.trim(),'Last ned PDF');
assert.equal((await quota()).used,1,'exporting a PDF does not consume a generation');
assert.equal(db.prepare('SELECT COUNT(*) AS n FROM profiles').get().n,0,'the main profile is preserved');
const row=db.prepare('SELECT owner_id,data FROM documents WHERE id=?').get(stored.id);
assert.equal(row.owner_id,'operator');
const bytes=objects.get(JSON.parse(row.data).key);
const insertLibraryDocument=db.prepare('INSERT INTO documents (id,owner_id,data,created_at) VALUES (?,?,?,?)');
const insertCv=(id,ownerId,changes)=>{
 const createdAt='2099-01-01T00:00:00.000Z';
 insertLibraryDocument.run(id,ownerId,JSON.stringify({...stored,id,key:'private/test/'+id,createdAt,...changes}),createdAt);
};
for(let n=0;n<101;n++)insertCv('application-cv-'+n,'operator',{applicationId:'job-'+n});
insertCv('original-attachment','operator',{kind:'attachment'});
insertCv('other-cv','other',{name:'CV-Other-nb.pdf'});
const callsBeforeLibrary=paidCalls;
const savedCvResponse=await app.savedCvs();
assert.equal(savedCvResponse.headers.get('Cache-Control'),'private, no-store');
assert.deepEqual((await savedCvResponse.json()).documents,[stored],'standalone PDFs remain visible behind newer application attachments');
assert.equal(paidCalls,callsBeforeLibrary,'reading the saved CV list does not use AI');
globalThis.__cvUser={userId:'other'};
assert.deepEqual((await (await app.savedCvs()).json()).documents.map(doc=>doc.id),['other-cv'],'the library only exposes the signed-in owner’s PDFs');
globalThis.__cvUser=null;
assert.equal((await app.savedCvs()).status,401);
globalThis.__cvUser={userId:'operator'};
assert.equal(Buffer.from(bytes).subarray(0,5).toString(),'%PDF-');
const pdf=await PDFDocument.load(bytes);
assert.equal(pdf.getPageCount(),1);
assert.equal(pdf.getAuthor(),profile.name);
if(process.env.HIRLO_TEST_CV_PDF)writeFileSync(process.env.HIRLO_TEST_CV_PDF,bytes);

const bokmaalProfile={...profile,experience:[
 ...profile.experience,
 {id:'retained',title:'Økonomimedarbeider',organization:'Eksempel KF',period:'2018–2020',description:'Avstemte regnskapet.'},
 {id:'rewritten',title:'Kontormedarbeider',organization:'Eksempel AS',period:'2015–2018',description:'Kontrollerte dokumentasjon.'},
]};
const [second,third]=await Promise.all([generate('nb',bokmaalProfile),generate('nb',bokmaalProfile)]);
assert.deepEqual([second.status,third.status].sort(),[200,429],'concurrent requests cannot exceed the monthly limit');
const accepted=await (second.ok?second:third).json();
assert.equal(accepted.draft.experience[0].period,profile.experience[0].period);
assert.equal(accepted.draft.experience[0].organization,profile.experience[0].organization);
assert.equal(accepted.preservedEntries,2,'a missing experience and education stay in the CV');
assert.deepEqual(accepted.draft.experience.map(({title})=>title),['Saksbehandler','Økonomimedarbeider','Kontrollør']);
assert.deepEqual(accepted.draft.experience[1],bokmaalProfile.experience[1]);
assert.deepEqual(accepted.draft.education,profile.education);
assert.equal(accepted.presentation.tag,'nb');
assert.equal(accepted.presentation.headings.experience,'Arbeidserfaring');
assert.deepEqual(requestLog.at(-1),{tag:'nb',name:'Norwegian Bokmål'});
const nbExport=await post({action:'pdf',draft:accepted.draft,presentation:accepted.presentation});
assert.equal(nbExport.status,201);
const nbDocument=(await nbExport.json()).document;
assert.match(nbDocument.name,/-nb\.pdf$/);
const nbRow=db.prepare('SELECT data FROM documents WHERE id=?').get(nbDocument.id);
const nbPdf=await PDFDocument.load(objects.get(JSON.parse(nbRow.data).key));
assert.equal(nbPdf.getPageCount(),1);
assert.equal(paidCalls,4,'the Norwegian PDF export never calls OpenAI');
assert.deepEqual(await quota(),{used:2,limit:2});
const scriptCases={
 el:['Προφίλ','Επαγγελματική εμπειρία','Εκπαίδευση','Δεξιότητες','Γλώσσες'],
 uk:['Профіль','Досвід роботи','Освіта','Навички','Мови'],
 ka:['პროფილი','სამუშაო გამოცდილება','განათლება','უნარები','ენები'],
 hy:['Անձնական տվյալներ','Աշխատանքային փորձ','Կրթություն','Հմտություններ','Լեզուներ'],
 ar:['الملف الشخصي','الخبرة العملية','التعليم','المهارات','اللغات'],
 yi:['פּראָפֿיל','אַרבעטס־דערפֿאַרונג','בילדונג','קענטענישן','שפּראַכן'],
 'aii-Syrc':['ܦܪܨܘܦܐ','ܢܣܝܢܐ','ܝܘܠܦܢܐ','ܡܗܝܪܘܬܐ','ܠܫܢ̈ܐ'],
 'zgh-Tfng':['ⴰⵎⵎⵓⵖ','ⵜⴰⵎⵓⵙⵙⵏⵉ','ⴰⵙⵙⵍⵎⴷ','ⵜⵉⵣⵎⵎⴰⵔ','ⵜⵓⵜⵍⴰⵢⵉⵏ'],
};
for(const [tag,[profileTitle,experience,education,skills,languages]] of Object.entries(scriptCases)){
 const presentation={tag,headings:{profile:profileTitle,experience,education,skills,languages}};
 const direction=app.cvPresentationDirection(presentation);
 assert.equal(direction,['ar','yi','aii-Syrc'].includes(tag)?'rtl':'ltr');
 const bytes=await app.applicationPdf(profile,'cv','',profileTitle+' (Excel 123)',undefined,presentation);
 const document=await PDFDocument.load(bytes);
 assert.equal(document.getPageCount(),1,tag);
 if(process.env.HIRLO_TEST_CV_PDF)writeFileSync(process.env.HIRLO_TEST_CV_PDF.replace(/\.pdf$/,'-'+tag+'.pdf'),bytes);
}
await app.act(async()=>root.unmount());
dom.window.close();
console.log('PASS: explicitly configured pilot-only access, source facts and private contact exclusion, selected language, PDF download, monthly quota under concurrency and shared daily budget. All provider responses are simulated.');
process.exit(0);
