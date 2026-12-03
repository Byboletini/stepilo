// "Fyll ut og send i Hirlo-appen": the desktop window rules, the server packet,
// and the fill script against synthetic Greenhouse, Lever and Ashby forms.
import {build} from 'esbuild';import {DatabaseSync} from 'node:sqlite';import {readFileSync,readdirSync} from 'node:fs';import assert from 'node:assert/strict';import {createRequire} from 'node:module';import {JSDOM} from 'jsdom';
const require=createRequire(import.meta.url);
const rules=require('../clients/desktop/portal-rules.cjs');

// 1. Desktop window rules (no Electron needed).
const packet={jobId:'j1',title:'Controller',company:'Example',url:'https://jobs.lever.co/example/1',origin:'https://jobs.lever.co',script:'1'};
assert.ok(rules.validPacket(packet));
for(const bad of [{...packet,url:'http://jobs.lever.co/example/1',origin:'http://jobs.lever.co'},{...packet,origin:'https://evil.example'},{...packet,url:'https://user:pw@jobs.lever.co/x'},{...packet,url:'https://jobs.lever.co:8443/x',origin:'https://jobs.lever.co:8443'},{...packet,script:''},{...packet,jobId:''},null,'x'])assert.equal(rules.validPacket(bad),null,JSON.stringify(bad));
assert.equal(rules.allowedNavigation('https://job-boards.greenhouse.io/x'),true);
for(const bad of ['http://example.com','file:///etc/passwd','javascript:alert(1)','https://u:p@example.com','data:text/html,x'])assert.equal(rules.allowedNavigation(bad),false,bad);
for(const receipt of ['Thank you for applying! We will be in touch.','Your application has been submitted.','Takk for din søknad til Example AS','Tack för din ansökan','Vielen Dank für Ihre Bewerbung','Votre candidature a bien été envoyée','Gracias por tu candidatura','Application submitted'])assert.ok(rules.receiptEvidence('Header\n'+receipt+'\nFooter'),receipt);
for(const ad of ['Apply for this job. Submit your application today.','We look forward to receiving your application!',''])assert.equal(rules.receiptEvidence(ad),null,ad);
assert.ok(rules.receiptEvidence('x'.repeat(5000)+' Thank you for your application '+'y'.repeat(5000)).length<400,'evidence is a short excerpt');

// 2. Server packet.
const sql=new DatabaseSync(':memory:');for(const f of readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())sql.exec(readFileSync('drizzle/'+f,'utf8'));
const DB={prepare(query){let args=[];const q={bind(...v){args=v;return q},async first(){return sql.prepare(query).get(...args)||null},async all(){return {results:sql.prepare(query).all(...args)}},async run(){return {meta:{changes:Number(sql.prepare(query).run(...args).changes)}}}};return q},async batch(s){return Promise.all(s.map(x=>x.run()))}};
const blobs=new Map();globalThis.__env={DB,BUCKET:{async put(k,v){blobs.set(k,new Uint8Array(v))},async get(k){const b=blobs.get(k);return b?{async arrayBuffer(){return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)}}:null},async delete(k){blobs.delete(k)}}};
const bundled=await build({stdin:{contents:"export * from './lib/desktop-portal';export {emptyProfile,profileSchema} from './lib/model';",resolveDir:process.cwd(),loader:'ts'},bundle:true,format:'esm',platform:'node',write:false,logLevel:'silent',plugins:[{name:'b',setup(b){b.onResolve({filter:/^cloudflare:workers$/},()=>({path:'env',namespace:'t'}));b.onLoad({filter:/.*/,namespace:'t'},()=>({contents:'export const env=globalThis.__env',loader:'js'}))}}]});
const app=await import('data:text/javascript;base64,'+Buffer.from(bundled.outputFiles[0].text).toString('base64'));
const now=new Date().toISOString();
const profile=app.profileSchema.parse({...app.emptyProfile,name:'Synthetic Candidate',email:'candidate@example.test',phone:'+4712345678',location:'Oslo, NO',summary:'Synthetic summary.'});
sql.prepare('INSERT INTO profiles VALUES (?,?,?)').run('owner',JSON.stringify(profile),now);
const addJob=(id,extra)=>{const job={id,title:'Controller',company:'Example Company',location:'Oslo, NO',workLocations:[{country:'NO'}],content:'Synthetic job with enough content for matching.',url:'https://example.com/jobs/'+id,source:'employer',createdAt:now,...extra};sql.prepare('INSERT INTO jobs VALUES (?,?,?,?)').run(id,'owner',JSON.stringify(job),now);
 const application={id:'owner:'+id,jobId:id,letter:'Synthetic cover letter for the controller role.',profile,status:'draft',approvedAt:null,updatedAt:now,language:'en',questions:[]};
 sql.prepare('INSERT INTO applications VALUES (?,?,?,?,?)').run(application.id,'owner',id,JSON.stringify(application),now);
 const doc={id:'cv-'+id,key:'private/owner/cv-'+id,name:'CV-Synthetic.pdf',mime:'application/pdf',size:7,kind:'cv',createdAt:now,applicationId:application.id};
 blobs.set(doc.key,new TextEncoder().encode('%PDF-cv'));sql.prepare('INSERT INTO documents (id,owner_id,data,created_at) VALUES (?,?,?,?)').run(doc.id,'owner',JSON.stringify(doc),now);return job;};
const greenhouse=addJob('gh',{sourceId:'greenhouse:examplebnb:8365363',url:'https://careers.example.com/positions/8365363?gh_jid=8365363',applicationUrl:'https://careers.example.com/positions/8365363?gh_jid=8365363'});
addJob('lever',{applicationUrl:'https://jobs.lever.co/example/00000000-0000-4000-8000-000000000001/apply'});
addJob('ashby',{applicationUrl:'https://jobs.ashbyhq.com/example/00000000-0000-4000-8000-000000000002/application'});
assert.equal(app.desktopFormUrl(greenhouse),'https://job-boards.greenhouse.io/embed/job_app?for=examplebnb&token=8365363','Greenhouse opens its own form, not the employer redirect');
const packets={};for(const id of ['gh','lever','ashby'])packets[id]=await app.desktopPortalPacket('owner',id);
assert.equal(packets.gh.origin,'https://job-boards.greenhouse.io');assert.equal(packets.lever.origin,'https://jobs.lever.co');assert.equal(packets.ashby.origin,'https://jobs.ashbyhq.com');
for(const p of Object.values(packets))assert.ok(rules.validPacket(p),'every server packet passes the desktop checks');
assert.equal(sql.prepare('SELECT count(*) n FROM documents').get().n,3,'the CV made for the draft is reused, not rebuilt');
// Never reopened after delivery, never with a stale profile.
sql.prepare('INSERT INTO submissions (id,owner_id,job_id,application_id,status,data,updated_at) VALUES (?,?,?,?,?,?,?)').run('s1','owner','lever','owner:lever','submitted','{}',now);
await assert.rejects(app.desktopPortalPacket('owner','lever'),/allerede sendt/);
sql.prepare('UPDATE profiles SET data=? WHERE owner_id=?').run(JSON.stringify({...profile,email:'changed@example.test'}),'owner');
await assert.rejects(app.desktopPortalPacket('owner','ashby'),/CV-profilen er endret/);

// 3. The fill script on synthetic forms shaped like each system's public form.
const forms={
 gh:['https://job-boards.greenhouse.io/embed/job_app?for=examplebnb&token=8365363',`<h1>Controller</h1><p>at Example Company</p><form id="application_form" action="/embed/job_app"><label for="first_name">First Name</label><input id="first_name" name="job_application[first_name]"><label for="last_name">Last Name</label><input id="last_name" name="job_application[last_name]"><label for="email">Email</label><input id="email" type="email"><label for="phone">Phone</label><input id="phone" type="tel"><label for="resume">Resume/CV</label><input id="resume" type="file"><label for="cover_letter_text">Cover Letter</label><textarea id="cover_letter_text"></textarea><label>I agree to the privacy policy<input type="checkbox" required></label><div class="g-recaptcha"></div><button type="submit">Submit Application</button></form>`],
 lever:['https://jobs.lever.co/example/00000000-0000-4000-8000-000000000001/apply',`<h2>Controller</h2><form action="/example/00000000-0000-4000-8000-000000000001/apply"><label>Resume/CV<input type="file" name="resume"></label><label>Full name<input name="name"></label><label>Email<input name="email" type="email"></label><label>Phone<input name="phone"></label><label>Cover letter<textarea name="comments"></textarea></label><div class="h-captcha"></div><button type="submit">Submit application</button></form>`],
 ashby:['https://jobs.ashbyhq.com/example/00000000-0000-4000-8000-000000000002/application',`<h1>Controller</h1><form><label for="n">Name</label><input id="n" name="_systemfield_name"><label for="e">Email</label><input id="e" type="email" name="_systemfield_email"><label for="p">Phone</label><input id="p" type="tel"><label for="r">Resume</label><input id="r" type="file" name="_systemfield_resume"><label for="c">Cover letter</label><textarea id="c"></textarea><button type="submit">Submit Application</button></form>`],
};
for(const [id,[url,html]] of Object.entries(forms)){
 const dom=new JSDOM(html,{url,runScripts:'outside-only'}),{window}=dom,doc=window.document;
 Object.defineProperty(window.HTMLElement.prototype,'getClientRects',{value(){return [{}]}});
 Object.defineProperty(window,'File',{value:File});
 Object.defineProperty(window,'DataTransfer',{value:class{files=[];items={add:f=>this.files.push(f)}}});
 let attachment=[];const file=doc.querySelector('input[type=file]');Object.defineProperty(file,'files',{get:()=>attachment,set:v=>attachment=v});
 let submitted=0;doc.querySelector('form').addEventListener('submit',e=>{submitted++;e.preventDefault();});
 const result=window.eval(packets[id].script);
 assert.equal(result.blocked,null,id+': '+result.blocked);
 assert.equal(result.files,1,id+' CV attached');assert.equal(attachment[0].name,'CV-Synthetic.pdf');
 const email=doc.querySelector('input[type=email]');assert.equal(email.value,'candidate@example.test',id);
 assert.equal(doc.querySelector('input[type=tel],input[name=phone]').value,'+4712345678',id);
 assert.equal(doc.querySelector('textarea').value,'Synthetic cover letter for the controller role.',id+' letter');
 const names=[...doc.querySelectorAll('input:not([type]),input[type=text]')].filter(e=>!['phone'].includes(e.name)).map(e=>e.value).join(' ');
 assert.match(names,/Synthetic/,id+' name');
 assert.equal(submitted,0,id+': Hirlo never submits; the candidate presses send');
 const consent=doc.querySelector('input[type=checkbox]');if(consent)assert.equal(consent.checked,false,id+': consent is left to the candidate');
 // Wrong origin: the script refuses and shares no CV.
 const other=new JSDOM(html,{url:'https://evil.example/apply',runScripts:'outside-only'});Object.defineProperty(other.window.HTMLElement.prototype,'getClientRects',{value(){return [{}]}});
 assert.match(other.window.eval(packets[id].script).blocked,/annen adresse/,id);
}
console.log('PASS: desktop portal rules, receipt evidence, Greenhouse/Lever/Ashby packets and fills, CV reuse, no reopening after delivery or with a stale profile, no automatic send or consent.');
