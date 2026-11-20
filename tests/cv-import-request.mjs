import {build} from 'esbuild';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {PDFDocument,StandardFonts} from 'pdf-lib';
import assert from 'node:assert/strict';
const sql=new DatabaseSync(':memory:');for(const file of readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())sql.exec(readFileSync('drizzle/'+file,'utf8'));
const DB={prepare(query){let args=[];const s={bind(...values){args=values;return s},async first(){return sql.prepare(query).get(...args)||null},async all(){return {results:sql.prepare(query).all(...args)}},async run(){return {meta:{changes:Number(sql.prepare(query).run(...args).changes)}}}};return s}};
globalThis.__cvEnv={DB,CREDENTIAL_ENCRYPTION_KEY:Buffer.alloc(32,3).toString('base64')};
const built=await build({stdin:{contents:"export {importCv} from './lib/cv-import';export {encryptCredential} from './lib/credentials';export {cvProviderFailureReason} from './lib/cv-import-format';",resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'esm',write:false,logLevel:'silent',plugins:[{name:'cv-boundaries',setup(b){b.onResolve({filter:/^cloudflare:workers$/},()=>({path:'env',namespace:'cv'}));b.onResolve({filter:/^@\/app\/chatgpt-auth$/},()=>({path:'auth',namespace:'cv'}));b.onLoad({filter:/.*/,namespace:'cv'},a=>({contents:a.path==='env'?'export const env=globalThis.__cvEnv':'export async function getChatGPTUser(){return null}',loader:'js'}))}}]});
const app=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].text).toString('base64'));
const secret='synthetic-cv-test-credential';sql.prepare('INSERT INTO credentials VALUES (?,?,?)').run('owner',await app.encryptCredential('owner',secret),new Date().toISOString());
const pdf=await PDFDocument.create(),page=pdf.addPage(),font=await pdf.embedFont(StandardFonts.Helvetica);page.drawText('Alex Test - Software Developer',{x:45,y:700,font,size:16});page.drawText('Example Company, 2020-2025. JavaScript and SQL.',{x:45,y:670,font,size:11});
const bytes=await pdf.save();const file=()=>new File([bytes],'synthetic-cv.pdf',{type:'application/pdf'});
const profile={name:'Alex Test',headline:'Software Developer',email:'',phone:'',location:'',summary:'Software development.',skills:'JavaScript, SQL',languages:'',experience:[{title:'Developer',organization:'Example Company',period:'2020-2025',description:'Software development.'}],education:[]};
let calls=0;const originalFetch=globalThis.fetch;globalThis.fetch=async(url,options)=>{
 calls++;assert.equal(url,'https://api.openai.com/v1/responses');assert.equal(options.redirect,'manual');const body=JSON.parse(options.body);
 assert.equal(body.store,false);assert.equal(body.model,'gpt-6.1-sol');assert.equal(body.text.format.type,'json_schema');assert.equal(body.text.format.strict,true);assert.equal(body.text.format.name,'stepilo_cv_import');
 const check=s=>{if(s.type==='object'){assert.equal(s.additionalProperties,false);assert.deepEqual(s.required,Object.keys(s.properties));Object.values(s.properties).forEach(check)}if(s.type==='array')check(s.items)};check(body.text.format.schema);
 const content=body.input[0].content;assert.match(content.find(c=>c.type==='input_text').text,/JSON/);const input=content.find(c=>c.type==='input_file');assert.equal(input.filename,'cv.pdf');
 const encoded=Buffer.from(input.file_data.split(',')[1],'base64');assert.deepEqual(encoded,Buffer.from(bytes));assert.equal((await PDFDocument.load(encoded)).getPageCount(),1);assert.ok(!options.body.includes(secret));
 return Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify({profile,questions:[],changes:[]})}]}]});
};
const result=await app.importCv('owner',file(),'en');assert.equal(result.profile.name,profile.name);assert.ok(result.profile.experience[0].id);assert.equal(sql.prepare('SELECT COUNT(*) n FROM profiles').get().n,0,'import never replaces saved profile');assert.equal(calls,1);
const originalError=console.error;const logs=[];console.error=(...args)=>logs.push(args.join(' '));
for(const [message,expected,pattern] of [
 ['The input messages must contain the word json','json_context',/AI-tjenesten/],
 ['Unable to process encrypted PDF: private-user-text','encrypted_file',/passordbeskyttet/],
 ['Invalid PDF document: private-user-text','unreadable_file',/ny PDF/]
]){
 globalThis.fetch=async()=>Response.json({error:{type:'invalid_request_error',param:'input',message}},{status:400,headers:{'x-request-id':'req_synthetic123'}});
 assert.equal(app.cvProviderFailureReason(message),expected);await assert.rejects(()=>app.importCv('owner',file(),'en'),e=>e.status===502&&pattern.test(e.message));
 assert.ok(logs.at(-1).includes('"reason":"'+expected+'"'));assert.ok(!logs.at(-1).includes(message));assert.ok(!logs.at(-1).includes('private-user-text'));assert.ok(!logs.at(-1).includes(secret));
}
for(const problem of [
 {code:'credit_balance_exhausted',type:'insufficient_quota'},
 {code:'credit_balance_exhausted'},
 {code:'insufficient_quota',type:'invalid_request_error'},
 {type:'insufficient_quota'}
]){
 globalThis.fetch=async()=>Response.json({error:problem},{status:429});
 await assert.rejects(()=>app.importCv('owner',file(),'en'),e=>e.status===429&&/API-kreditt/.test(e.message)&&!/forespørselsgrense/.test(e.message));
 assert.ok(logs.at(-1).includes('"quota":true'));
}
globalThis.fetch=async()=>Response.json({error:{code:'rate_limit_exceeded',type:'rate_limit_error'}},{status:429});
await assert.rejects(()=>app.importCv('owner',file(),'en'),e=>e.status===429&&/forespørselsgrense/.test(e.message));assert.ok(logs.at(-1).includes('"quota":false'));
console.error=originalError;globalThis.fetch=originalFetch;
console.log('PASS: a valid synthetic PDF is encoded unchanged, the request includes an explicit strict JSON schema and JSON instruction, import never replaces the profile, and safe error categories distinguish exhausted API credit from rate limits without leaking provider messages or credentials.');
