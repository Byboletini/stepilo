import {build} from 'esbuild';import {DatabaseSync} from 'node:sqlite';import {readFileSync,readdirSync} from 'node:fs';import assert from 'node:assert/strict';
import {mock} from 'node:test';
mock.timers.enable({apis:['Date'],now:new Date('2026-11-23T09:00:00Z')});
const db=new DatabaseSync(':memory:');for(const f of readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())db.exec(readFileSync('drizzle/'+f,'utf8'));
const database={prepare(sql){let args=[];const q={bind(...v){args=v;return q},async first(){return db.prepare(sql).get(...args)||null},async all(){return {results:db.prepare(sql).all(...args)}},async run(){const r=db.prepare(sql).run(...args);return {meta:{changes:Number(r.changes)}}}};return q},async batch(items){return Promise.all(items.map(x=>x.run()))}};const blobs=new Map();globalThis.__testEnv={APPLICATION_SCHEDULE_ENABLED:'true',APPLICATION_SENDING_ENABLED:'true',DB:database,APP_OPERATOR_USER_ID:'owner',CREDENTIAL_ENCRYPTION_KEY:Buffer.alloc(32,1).toString('base64'),BUCKET:{async put(k,v){blobs.set(k,new Uint8Array(v))},async get(k){const b=blobs.get(k);return b?{body:b,async arrayBuffer(){return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)}}:null},async delete(k){blobs.delete(k)}}};globalThis.__testUser={userId:'owner'};
const built=await build({stdin:{contents:"export * as agent from './lib/application-agent';export * as letters from './lib/agent-letter';export {letterLanguageFor,advertLanguage} from './lib/letter-language';export {templateApplication,legacyTemplateLetter} from './lib/application-draft';export {scoreJob} from './lib/match-score';export * as queue from './lib/agent-queue';export * as route from './app/api/agent/route';export * as setup from './lib/onboarding';export {savedApplicationAnswer,applicationReadiness} from './lib/application-profile';export {emptyProfile,profileSchema} from './lib/model';export {approvalHash} from './lib/approval';export {quickApply} from './lib/quick-apply';export {applicationProgress} from './lib/application-progress';export {applicationFollowUp} from './lib/application-follow-up';",resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'esm',write:false,logLevel:'silent',plugins:[{name:'boundaries',setup(b){b.onResolve({filter:/^\.\/search$/},()=>({path:'search',namespace:'test'}));b.onResolve({filter:/^cloudflare:workers$/},()=>({path:'env',namespace:'test'}));b.onResolve({filter:/^@\/app\/chatgpt-auth$/},()=>({path:'auth',namespace:'test'}));b.onLoad({filter:/.*/,namespace:'test'},a=>({contents:a.path==='search'?'export async function syncOne(owner){return globalThis.__agentSearch?globalThis.__agentSearch(owner):{partial:false}}':a.path==='env'?'export const env=globalThis.__testEnv;':'export async function getChatGPTUser(){return globalThis.__testUser}',loader:'js'}));}}]});const app=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].text).toString('base64'));
const now='2026-11-23T09:00:00.000Z',profile=app.profileSchema.parse({...app.emptyProfile,name:'Test Candidate',email:'candidate@example.test',phone:'12345678',location:'Oslo, NO',summary:'Financial analysis and process documentation.',skills:'Excel, analysis',languages:'English C1',experience:[{id:'e',title:'Analyst',organization:'Example',period:'2020–2026',description:'Financial analysis and documentation.'},{id:'union',title:'Trade union representative',organization:'Union',period:'',description:'Protected optional content'}],applicationProfile:{residenceCountry:'NO',workRights:[{country:'NO',authorized:'yes',sponsorship:'no'}],relocation:'discuss',availability:'discuss',salaryMode:'discuss',futureRecruitment:'no',genderDisclosure:'decline',reviewedAt:now},preferences:{...app.emptyProfile.preferences,roles:'Controller',minMatchScore:0},onboarding:{...app.setup.defaultOnboarding(),completedAt:now,time:'09:00',timeZone:'Europe/Oslo',mode:'automatic',dailyLimit:1,portalStepReviewed:true,excludedExperienceIds:['union']}});
function save(p=profile,id='owner'){db.prepare('INSERT OR REPLACE INTO profiles VALUES (?,?,?)').run(id,JSON.stringify(p),now);}save();
const req=(body,origin='https://app.test')=>new Request('https://app.test/api/agent',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)});
const env=globalThis.__testEnv;env.OPENAI_API_KEY='synthetic-hirlo-key';env.AGENT_AI_LETTERS_ENABLED='true';env.OPENAI_MODEL='gpt-6.1-sol';
// --- language choice ---
const no={title:'Controller',content:'Vi søker en controller som skal jobbe med analyse og rapportering. Du har erfaring med Excel og er en del av teamet vårt hos oss. Stillingen er fast og vi tilbyr gode betingelser og en spennende arbeidshverdag for deg som søker.'};
const de={title:'Controller',content:'Wir suchen einen Controller für die Analyse und das Reporting. Sie haben Erfahrung mit Excel und Kenntnisse in der Prozessdokumentation. Die Stelle bietet Ihnen spannende Aufgaben bei uns und für Ihre Entwicklung mit dem Team.'};
const en={title:'Controller',content:'We are looking for a controller to join our team. You will work with analysis and reporting, and your experience with Excel will be important for the role and the work we do.'};
assert.equal(app.advertLanguage(no),'nb');assert.equal(app.advertLanguage(de),'de');assert.equal(app.advertLanguage(en),'en');
assert.equal(app.letterLanguageFor({...profile,languages:'Norsk morsmål, English C1'},no),'nb');
assert.equal(app.letterLanguageFor({...profile,languages:'English C1'},de),'en','a German advert gets English when the candidate does not write German');
assert.equal(app.letterLanguageFor({...profile,languages:'English C1, Deutsch C1'},de),'de');
assert.equal(app.letterLanguageFor({...profile,languages:'English C1, tysk grunnleggende'},de),'en','basic German is not enough for a German letter');
assert.equal(app.letterLanguageFor({...profile,languages:'English'},en),'en');
// --- fact check ---
const good=(company='Example',extra='')=>`Dear Hiring Team,\n\nI am applying for the Controller position at ${company}. As an analyst at Example from 2020 to 2026 I have worked with financial analysis and process documentation, which matches the analysis and reporting duties described in the advert. I use Excel daily to build analyses that others can rely on, and I document processes so that colleagues can follow them without asking. ${extra}I would value the opportunity to bring this experience to your finance team and to discuss how I can contribute to the reporting work.\n\nKind regards,\n\nTest Candidate`;
const fixture={id:'x',title:'Controller',company:'Example AS',location:'Oslo',content:en.content,url:'https://employer.recruitee.com/o/x',source:'manual',createdAt:now};
assert.equal(app.letters.letterProblem(good(),profile,fixture),null,'legal suffixes of the employer may be dropped');
assert.equal(app.letters.letterProblem(good('Example','I hold a Master of Finance. '),profile,fixture),'qualification');
assert.equal(app.letters.letterProblem(good('Example','I have led 14 audits. '),profile,fixture),'number');
assert.equal(app.letters.letterProblem(good('Example','Reach me at other@example.test. '),profile,fixture),'email');
assert.equal(app.letters.letterProblem(good('[Company]'),profile,fixture),'placeholder');
assert.equal(app.letters.letterProblem(good().replace('Test Candidate','Someone Else'),profile,fixture),'signature');
assert.equal(app.letters.letterProblem('Short letter for Example. Test Candidate',profile,fixture),'length');
// --- the agent sends a tailored letter, paid with Hirlo's key ---
let reply=good(),ai=0,posts=0,lastBody=null,cover='';
let lastCountRequest=null,inputTokens=4000,failGeneration=false;
globalThis.fetch=async(url,options={})=>{
 if(String(url)==='https://api.openai.com/v1/responses/input_tokens'){
  lastCountRequest=JSON.parse(options.body);
  assert.equal(options.headers.Authorization,'Bearer synthetic-hirlo-key');
  return Response.json({input_tokens:inputTokens,object:'response.input_tokens'});
 }
 if(String(url)==='https://api.openai.com/v1/responses'){ai++;lastBody=JSON.parse(options.body);assert.equal(options.headers.Authorization,'Bearer synthetic-hirlo-key');if(failGeneration)throw Error('Simulated timeout after dispatch');return Response.json({output:[{content:[{type:'output_text',text:JSON.stringify({letter:reply,cvSummary:'Invented summary that must not replace the candidate text.',questions:[],fit:[{requirement:'Excel',evidence:'Excel, analysis'}]})}]}]});}
 if(String(url).endsWith('/candidates')){posts++;cover=options.body.get('candidate[cover_letter]');return Response.json({candidate:{id:posts}},{status:201});}
 return Response.json({offer:{slug:'good',title:'Controller',company_name:'Example',status:'published',open_questions:[]}});
};
const make=(id,extra={},owner='owner')=>{const j={id,title:'Controller',company:'Example',location:'Oslo, NO',workLocations:[{country:'NO'}],content:en.content,url:'https://employer.recruitee.com/o/'+id,source:'manual',createdAt:now,...extra};db.prepare('INSERT OR REPLACE INTO jobs VALUES (?,?,?,?)').run(id,owner,JSON.stringify(j),now);return j;};
await app.agent.activateAgent('owner',true,true);
make('good');
const run=await app.agent.runAgentForOwner('owner',new Date(now));
assert.equal(run.submitted,1,JSON.stringify(run));assert.equal(ai,1);assert.equal(posts,1);
assert.equal(cover,reply,'the employer receives the tailored letter');
assert.equal(lastBody.model,'gpt-6-luna','the agent uses Luna independently of the writing assistant model');
assert.equal(lastBody.service_tier,'default');
assert.equal(lastBody.prompt_cache_options.ttl,'30m');
const {model,instructions,input,text}=lastBody;
assert.deepEqual(lastCountRequest,{model,instructions,input,text},'the token check includes the exact prompt and response schema');
assert.match(lastBody.input,/sendes uten at kandidaten leser/,'unattended letters use the stricter prompt');
assert.match(lastBody.input,/200–350 ord/);
assert.match(lastBody.input,/bakgrunn fra andre fagområder/);
assert.match(lastBody.input,/overførbar kompetanse som et fremtidig bidrag/);
assert.ok(!JSON.stringify(lastBody).includes('Trade union'),'excluded experience never reaches the AI');
const saved=JSON.parse(db.prepare("SELECT data FROM applications WHERE owner_id='owner' AND job_id='good'").get().data);
assert.equal(saved.generated,true);assert.equal(saved.language,'en');assert.equal(saved.cvSummary,profile.summary,'the CV summary stays the candidate\'s own words');
// --- direct writer behaviour ---
const draft=(id,p=profile,refresh=true)=>app.letters.ensureAgentDraft('owner',p,make(id),refresh);
reply=good('Example','I hold a Master of Finance. ');ai=0;
let d=await draft('invented');assert.equal(ai,1);assert.equal(d.application.letter,app.templateApplication(profile,make('invented')).letter,'an invented qualification falls back to the template');
reply=good();ai=0;d=await draft('invented');assert.equal(ai,0,'a rejected letter is not paid for again for the same job and profile');
const updated={...profile,headline:'Financial analyst'};
ai=0;d=await draft('invented',updated);assert.equal(ai,1);assert.equal(d.application.letter,reply,'a template draft is upgraded once the profile changed');
ai=0;d=await draft('invented',updated);assert.equal(ai,0,'an unchanged tailored letter is kept without a new paid call');
db.prepare("UPDATE applications SET data=json_set(data,'$.letter','My own words.') WHERE job_id='invented'").run();
const changed={...profile,summary:'Financial analysis, process documentation and reporting.'};
ai=0;d=await draft('invented',changed);assert.equal(ai,0,'a letter the candidate edited is never rewritten');assert.equal(d.application.letter,'My own words.');
ai=0;reply=good();d=await draft('fresh');const before=d.application.updatedAt;d=await draft('fresh',changed);assert.equal(ai,2,'an unedited tailored letter is rewritten after the profile changed');assert.equal(d.application.profile.summary,changed.summary);assert.ok(d.application.updatedAt>before);
const german={...profile,languages:'English C1, Deutsch C1'};ai=0;d=await app.letters.ensureAgentDraft('owner',german,make('german',{title:de.title,content:de.content}),true);
assert.equal(d.application.language,'de');assert.match(lastBody.instructions,/German|Deutsch/i);
env.AGENT_AI_LETTER_DAILY_LIMIT='0';ai=0;d=await draft('capped');assert.equal(ai,0,'the daily cap stops paid calls');assert.equal(d.application.generated,undefined);
env.AGENT_AI_LETTER_DAILY_LIMIT='2';db.prepare("DELETE FROM ai_usage WHERE id LIKE 'agent-letter:%'").run();ai=0;await draft('c1');await draft('c2');d=await draft('c3');assert.equal(ai,2,'at most the configured number of tailored letters per candidate and day');assert.equal(d.application.generated,undefined);
env.AGENT_AI_LETTER_DAILY_LIMIT='40';env.AGENT_AI_LETTERS_ENABLED='false';ai=0;d=await draft('off');assert.equal(ai,0,'without the switch Hirlo never pays for letters');
env.AGENT_AI_LETTERS_ENABLED='true';delete env.OPENAI_API_KEY;ai=0;d=await draft('nokey');assert.equal(ai,0,'without Hirlo\'s key the template is used');

// --- union sections imported into the skills field never reach employers ---
const imported='Analysis and reporting Excel, Power Query, Power BI\nProgramming and data SQL, Python, R, C#\nCore strengths Documentation control, financial assessment\nTRADE UNION REPRESENTATION\nNational Trade Union Representative Jan 2026 - present\nAVYO / Delta | Public agency\nMember support, employee participation and dialogue with management.';
assert.equal(app.setup.shareableSkills(imported),'Analysis and reporting Excel, Power Query, Power BI\nProgramming and data SQL, Python, R, C#\nCore strengths Documentation control, financial assessment');
assert.equal(app.setup.shareableSkills('Excel\nFagforening: tillitsvalgt 2024\nSQL'),'Excel\nSQL');
const unionProfile={...profile,skills:imported,languages:'Albanian — native\nEnglish — advanced\nNorwegian — fluent'};
const plain=app.templateApplication(unionProfile,make('union-job')).letter;
assert.ok(!/union|avyo|delta|employee participation/i.test(plain),plain);
assert.match(plain,/financial analysis and documentation/i);
assert.match(plain,/Power BI/,'additional skills give context about the candidate');
assert.match(plain,/Python/);
assert.match(plain,/Albanian — native/,'the reserve also describes supporting language skills');
assert.equal(app.setup.sendingProfile({...unionProfile,onboarding:{...unionProfile.onboarding,applicationSkills:'Union work I want to share'}}).skills,'Union work I want to share','an explicit choice by the candidate is respected');
// --- drafts holding the old template are replaced without sending ---
const legacyJob=make('legacy');const legacyLetter=app.legacyTemplateLetter(unionProfile,legacyJob);assert.match(legacyLetter,/TRADE UNION/);
db.prepare('INSERT OR REPLACE INTO applications (id,owner_id,job_id,data,updated_at) VALUES (?,?,?,?,?)').run('owner:legacy','owner','legacy',JSON.stringify({id:'owner:legacy',jobId:'legacy',language:'en',letter:legacyLetter,cvSummary:unionProfile.summary,questions:[],fit:[],profile:unionProfile,status:'draft',approvedAt:null,updatedAt:now}),now);
db.prepare('INSERT OR REPLACE INTO applications (id,owner_id,job_id,data,updated_at) VALUES (?,?,?,?,?)').run('owner:edited','owner','edited',JSON.stringify({id:'owner:edited',jobId:'edited',language:'en',letter:'Written by me. TRADE UNION work included on purpose.',cvSummary:unionProfile.summary,questions:[],fit:[],profile:unionProfile,status:'draft',approvedAt:null,updatedAt:now}),now);make('edited');
const postsBefore=posts;ai=0;
assert.equal(await app.letters.refreshLegacyDrafts('owner',unionProfile),1);
const upgraded=JSON.parse(db.prepare("SELECT data FROM applications WHERE job_id='legacy'").get().data);
assert.equal(upgraded.letter,app.templateApplication(unionProfile,legacyJob).letter);assert.ok(!/union/i.test(upgraded.letter));
assert.match(JSON.parse(db.prepare("SELECT data FROM applications WHERE job_id='edited'").get().data).letter,/on purpose/,'the candidate\'s own letter is untouched');
assert.equal(posts,postsBefore);assert.equal(ai,0,'replacing old drafts never sends or pays');
assert.equal(await app.letters.refreshLegacyDrafts('owner',unionProfile),0,'already replaced drafts are left alone');
// --- matching: a word in the title is not enough ---
const seeker=app.profileSchema.parse({...app.emptyProfile,name:'Synthetic Person',summary:'Case officer with financial assessment and documentation control.',skills:'Excel, Power BI, SQL\nDocumentation control, financial assessment',languages:'English — advanced\nNorwegian — fluent',experience:[{id:'a',title:'Saksbehandler',organization:'Public agency',period:'2021 - present',description:'Assess benefit claims, documentation and regulatory requirements.'}],preferences:{...app.emptyProfile.preferences,roles:'Saksbehandler, Consultant',minMatchScore:60,geography:{...app.emptyProfile.preferences.geography,countries:['EUROPE']}}});
const chemist={title:'Klinisch chemicus (Consultant)',company:'Lab',location:'Groningen, NL',url:'',workLocations:[{country:'NL'}],content:'Voor ons laboratorium in Groningen zoeken wij een klinisch chemicus. Je bent verantwoordelijk voor de kwaliteit van het laboratorium en de validatie van methoden. Je hebt een afgeronde opleiding tot klinisch chemicus en ervaring met bioanalyse. Wij bieden een uitdagende functie in een internationaal team.'};
let score=app.scoreJob(seeker,chemist);assert.equal(score.selected,false,JSON.stringify(score));assert.ok(score.parts.find(x=>x.key==='languages').missing.includes('Nederlandsk'),'a Dutch advert needs Dutch');
const caseWork={title:'Saksbehandler',company:'Kommune',location:'Oslo',url:'',workLocations:[{country:'NO'}],content:'Vi søker en saksbehandler som skal jobbe med vurdering av søknader og dokumentasjon. Du har erfaring med saksbehandling, er god i Excel og trives med regelverk. Stillingen er fast og du blir en del av et godt team hos oss.'};
score=app.scoreJob(seeker,caseWork);assert.equal(score.selected,true,JSON.stringify(score));
score=app.scoreJob({...seeker,languages:'English — advanced'},caseWork);assert.equal(score.selected,false,'a Norwegian advert needs a Scandinavian language');
score=app.scoreJob({...seeker,languages:'English — advanced\nSwedish — advanced'},caseWork);assert.equal(score.selected,true,'Swedish is accepted for a Norwegian advert');
// The dollar cap is shared by all users, including concurrent agent runs.
env.OPENAI_API_KEY='synthetic-hirlo-key';
const budgetKey='agent-letter:reserved-cost:2026-11-23';
const remaining=22_500; // 4000 cache-write input tokens at 1.25 units + 3500 output at 5 units.
const setReserved=db.prepare('INSERT OR REPLACE INTO ai_usage (id,count) VALUES (?,?)');
const reserved=db.prepare('SELECT count FROM ai_usage WHERE id=?');
setReserved.run(budgetKey,1_000_000-remaining);
save(profile,'another-owner');
const parallelPostCount=posts;
ai=0;
const pair=await Promise.all([
 draft('budget-owner-one'),
 app.letters.ensureAgentDraft('another-owner',profile,make('budget-owner-two',{},'another-owner'),true)
]);
assert.equal(ai,1,'only one request can reserve the remaining shared budget');
assert.equal(pair.filter(result=>result.application.generated).length,1);
assert.equal(reserved.get(budgetKey).count,1_000_000);
assert.equal(posts,parallelPostCount,'fallback generation never submits a real application');

mock.timers.setTime(Date.parse('2026-11-23T23:00:00Z')); // Midnight in Oslo.
const nextBudgetKey='agent-letter:reserved-cost:2026-11-24';
inputTokens=null;
ai=0;
d=await draft('missing-token-count');
assert.equal(ai,0,'a failed token count cannot start paid generation');
assert.equal(d.application.generated,undefined);
assert.equal(reserved.get(nextBudgetKey),undefined);
inputTokens=400_000;
d=await draft('long-context-over-budget');
assert.equal(ai,0,'a single high-cost request cannot exceed an unused daily budget');
assert.equal(reserved.get(nextBudgetKey),undefined);


inputTokens=4000;
setReserved.run(nextBudgetKey,1_000_000-remaining);
failGeneration=true;
d=await draft('budget-timeout');
assert.equal(ai,1,'the new Oslo day has an independent budget');
assert.equal(d.application.generated,undefined);
assert.equal(reserved.get(nextBudgetKey).count,1_000_000,'a timeout retains its reservation');
failGeneration=false;
inputTokens=1;
d=await draft('after-timeout');
assert.equal(ai,1,'a full budget cannot start another generation');
assert.equal(d.application.generated,undefined);

const budgetSendOwner='budget-send-owner';
const budgetSendAt=new Date('2026-11-24T08:00:00Z');
mock.timers.setTime(budgetSendAt.getTime());
save(profile,budgetSendOwner);
make('budget-send',{},budgetSendOwner);
await app.agent.activateAgent(budgetSendOwner,true,true);
const beforeBudgetSubmit=posts;
const budgetSend=await app.agent.runAgentForOwner(budgetSendOwner,budgetSendAt);
assert.equal(budgetSend.submitted,1,'exhausting the AI budget still allows a valid simulated application: '+JSON.stringify(budgetSend));
assert.equal(posts,beforeBudgetSubmit+1);
assert.equal(ai,1,'a paid request was not made for the application that used the fallback');
assert.match(cover,/financial analysis and documentation/i);
assert.doesNotMatch(cover,/union|My relevant background is outlined below/i);
// Production batches resume from their saved job cursor after a feed refresh.
const scanOwner='scheduled-draft-only';
const scanProfile={...profile,preferences:{...profile.preferences,monitoring:true},onboarding:{...profile.onboarding,mode:'drafts'}};
const scanAt=new Date('2026-11-25T08:00:00Z');
mock.timers.setTime(scanAt.getTime()-60_000);
env.APPLICATION_SENDING_ENABLED='false';
save(scanProfile,scanOwner);
for(let i=0;i<36;i++){
 make('scan-nonmatch-'+i,{title:'Welder',content:'This vacancy is for metal welding and machine maintenance in a workshop.'},scanOwner);
}
const match=make('scan-older-match',{url:'https://fixture.example.invalid/controller'},scanOwner);
db.prepare("UPDATE jobs SET created_at='2026-11-20T08:00:00.000Z' WHERE id=?").run(match.id);
await app.agent.activateAgent(scanOwner,true);
ai=0;
inputTokens=4000;
const beforeScanPosts=posts;
for(let i=0;i<3;i++){
 const at=new Date(scanAt.getTime()+i*30*60_000);
 mock.timers.setTime(at.getTime());
 db.prepare('INSERT OR REPLACE INTO sync_state (id,data) VALUES (?,?)').run('search:'+scanOwner,JSON.stringify({lastRunAt:at.toISOString()}));
 const batch=await app.agent.runApplicationAgents(at,8_000,true,true);
 assert.equal(batch.profiles,1);
 assert.equal(batch.processed,i===2?1:0,'each scheduled tick advances by one batch despite a fresh feed');
}
const scanDraft=JSON.parse(db.prepare('SELECT data FROM applications WHERE owner_id=? AND job_id=?').get(scanOwner,match.id).data);
assert.equal(scanDraft.status,'draft');
assert.equal(scanDraft.generated,true);
assert.equal(lastBody.model,'gpt-6-luna');
assert.equal(ai,1);
assert.equal(posts,beforeScanPosts,'the scheduled draft-only profile never submits');
console.log('agent letter tests passed');
