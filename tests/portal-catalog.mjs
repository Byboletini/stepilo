import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';

const built=await build({
 stdin:{
  contents:"export * from './lib/portal-host';export * from './lib/guest-dom';export * from './lib/application-autofill';export * from './lib/portal-dom';",
  resolveDir:process.cwd(),
  loader:'ts'
 },
 bundle:true,format:'esm',platform:'node',write:false,
 plugins:[{name:'test-environment',setup(build){
  build.onResolve({filter:/^cloudflare:workers$/},()=>({path:'env',namespace:'test'}));
  build.onLoad({filter:/.*/,namespace:'test'},()=>({contents:'export const env={}',loader:'js'}));
 }}]
});
const app=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].text).toString('base64'));

const guest={
 'https://clinic.jobs.personio.de/job/123':'Personio',
 'https://sample.breezy.hr/p/2f345-demo':'Breezy HR',
 'https://sample.applytojob.com/apply/aBc123/Analyst':'JazzHR',
 'https://sample.bamboohr.com/careers/15':'BambooHR',
 'https://sample.pinpointhq.com/postings/123-456':'Pinpoint',
 'https://jobs.jobvite.com/sample/job/a14':'Jobvite',
 'https://manatal-tech-team.careers-page.com/jobs/123-456':'Manatal',
 'https://3xn.career.emply.com/apply/architect/mojytx':'Emply',
 'https://sample.homerun.co/controller/apply':'Homerun'
};
for(const [url,expected] of Object.entries(guest)){
 assert.equal(app.portalInfo(url)?.name,expected,url);
 assert.equal(app.supportsGuestPortal(url),true,url);
}
const assisted={
 'https://edel.fa.us2.oraclecloud.com/hcmUI/CandidateExperience/en/sites/CX_2001/job/10':'Oracle Recruiting Cloud',
 'https://jobs.dayforcehcm.com/en-AU/sample/site/jobs/2489':'Dayforce',
 'https://careers.pageuppeople.com/434/cimic/en/job/502708/role':'PageUp',
 'https://sample.gupy.io/job/123':'Gupy',
 'https://sample.pandape.computrabajo.com/Detail/123':'Pandapé',
 'https://hrmos.co/pages/hrmos/jobs/xyz':'HRMOS',
 'https://herp.careers/v1/sample/role':'HERP Careers',
 'https://app.mokahr.com/social-recruitment/sample/123':'Moka',
 'https://sample.simplify.hr/Vacancy/Apply/123':'Simplify.hr',
 'https://ksa.talentera.com/ar/jobs/role-123':'Talentera'
};
for(const [url,expected] of Object.entries(assisted)){
 assert.equal(app.portalInfo(url)?.name,expected,url);
 assert.equal(app.supportsGuestPortal(url),false,url);
}
for(const url of ['https://sample.jobs.personio.de.evil.test/job/123','https://sample.jobs.personio.de/admin','https://fake.oraclecloud.com/console','https://user:secret@sample.breezy.hr/p/123','https://fake.sample.breezy.hr/p/123','http://sample.breezy.hr/p/123','https://sample.applytojob.com/apply/jobs']){
 assert.equal(app.supportedPortal(url),false,url);
}
assert.ok(app.portalCatalog.length>=40);

const languages=[
 ['Português','Nome completo','E-mail','Telefone','Currículo','Enviar candidatura','Candidatura recebida'],
 ['Nederlands','Volledige naam','E-mail','Telefoon','CV','Verstuur sollicitatie','Sollicitatie ontvangen'],
 ['Polski','Imię i nazwisko','Email','Telefon','Życiorys','Wyślij aplikację','Aplikacja została wysłana'],
 ['Svenska','Namn','E-post','Telefon','CV','Skicka ansökan','Tack för din ansökan'],
 ['日本語','氏名','メールアドレス','電話番号','履歴書','応募を送信','応募を受け付けました']
];
const bytes=Buffer.from('test cv');
const cvDigest=Buffer.from(await crypto.subtle.digest('SHA-256',bytes)).toString('hex');
const profile={origin:'https://sample.career.emply.com',name:'Example Candidate',email:'candidate@example.test',phone:'12345678',letter:'Synthetic cover letter.',cv:bytes.toString('base64'),cvName:'cv.pdf'};
for(const [language,name,email,phone,cv,send,receipt] of languages){
 const dom=new JSDOM(`<h1>Controller · Example Company</h1><form id="job" action="/application">
 <label>${name}<input required></label><label>${email}<input type="email" required></label>
 <label>${phone}<input type="tel" required></label><label>${cv}<input type="file" id="cv"></label>
 <label>Newsletter<input type="checkbox"></label><button>${send}</button></form>
 <form id="unrelated"><input name="email" type="email"></form>`,{url:profile.origin+'/apply/controller/123',runScripts:'outside-only'});
 const {window}=dom;
 Object.defineProperty(window.HTMLElement.prototype,'getClientRects',{value(){return this.type==='file'?[]:[{}]}});
 Object.defineProperty(window.crypto,'subtle',{value:crypto.subtle});
 Object.defineProperty(window,'File',{value:File});
 Object.defineProperty(window,'DataTransfer',{value:class { files=[];items={add:f=>this.files.push(f)} }});
 let attachment=[];
 const doc=window.document;
 Object.defineProperty(doc.querySelector('#cv'),'files',{get:()=>attachment,set:v=>attachment=v});
 const form=doc.forms[0];
 const job={company:'Example Company',title:'Controller'};
 const guestCheck=app.guestScript({...job,origin:profile.origin,allowCvOnly:true});
 assert.equal(window.eval(guestCheck).ready,true,language);
 const newsletter=form.querySelector('input[type=checkbox]');
 newsletter.required=true;
 assert.match(window.eval(guestCheck).blocked,/samtykke/,language);
 newsletter.required=false;
 assert.ok(window.eval(app.applicationAutofillScript({...profile,guest:{...job,company:'Other company'}})).blocked,language);
 assert.equal(attachment.length,0);
 const fill=window.eval(app.applicationAutofillScript({...profile,guest:job}));
 assert.equal(fill.filled,3,language);
 assert.equal(fill.files,1,language);
 assert.equal(doc.querySelector('#unrelated input').value,'',language);
 assert.equal(newsletter.checked,false,language);
 const packet={...profile,cvSize:bytes.length,cvDigest,mode:'inspect'};
 const button=form.querySelector('button');
 button.setAttribute('formaction','https://external.example.test/receive');
 assert.match((await window.eval(app.submissionScript(packet))).blocked,/annen adresse/,language);
 button.removeAttribute('formaction');
 const plan=await window.eval(app.submissionScript(packet));
 assert.ok(plan.signature,JSON.stringify(plan));
 let sent=0;
 form.onsubmit=event=>{event.preventDefault();sent++;doc.body.innerHTML='<h1>'+receipt+'</h1>';};
 assert.equal((await window.eval(app.submissionScript({...packet,mode:'execute',expected:plan.signature}))).performed,true,language);
 assert.equal((await window.eval(app.submissionScript({origin:profile.origin,mode:'receipt'}))).confirmed,true,language);
 assert.equal(sent,1);
 dom.window.close();
}
console.log('PASS: '+app.portalCatalog.length+' catalog entries, documented domain patterns, five localized form flows, CV upload and receipt, no unrelated form fill, and mandatory consent or cross-origin rejection.');
