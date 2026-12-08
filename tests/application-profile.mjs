import {build} from 'esbuild';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
const built=await build({stdin:{contents:"export * from './lib/application-profile';export {profileSchema,emptyProfile} from './lib/model';export {applicationAutofillScript} from './lib/application-autofill';export {approvalHash} from './lib/approval';",resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'esm',write:false,logLevel:'silent',plugins:[{name:'test-boundaries',setup(b){b.onResolve({filter:/^cloudflare:workers$/},()=>({path:'env',namespace:'test'}));b.onResolve({filter:/^@\/app\/chatgpt-auth$/},()=>({path:'auth',namespace:'test'}));b.onLoad({filter:/.*/,namespace:'test'},a=>({contents:a.path==='env'?'export const env={};':'export async function getChatGPTUser(){return null}',loader:'js'}));}}]});
const app=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].text).toString('base64'));
const legacy=app.profileSchema.parse(app.emptyProfile);assert.equal(legacy.applicationProfile,undefined,'existing profiles load without invented defaults');assert.equal(app.applicationReadiness(legacy).ready,false);
const profile={...legacy,name:'Example Candidate',email:'candidate@example.test',phone:'+4712345678',location:'Oslo',education:[{id:'e',title:'Finance',organization:'University',period:'2020',description:''}],applicationProfile:{...app.emptyApplicationProfile(),residenceCountry:'NO',workRights:[{country:'PL',authorized:'no',sponsorship:'yes'},{country:'NO',authorized:'yes',sponsorship:'no'}],relocation:'yes',availability:'date',startDate:'2027-01-15',salaryMode:'discuss',futureRecruitment:'no',genderDisclosure:'decline',reviewedAt:new Date().toISOString()}};
const job={id:'j',title:'Controller',company:'Example',location:'Katowice, PL',workLocations:[{country:'PL'}],url:'https://employer.recruitee.com/o/controller',content:'A financial controller role',source:'manual',createdAt:new Date().toISOString()};
assert.equal(app.applicationReadiness(profile,job).ready,true);
assert.equal(app.savedApplicationAnswer(profile,job,'Do you live in Poland and have a valid work permit?'),false);
assert.equal(app.savedApplicationAnswer(profile,job,'Are you legally authorized to work in Poland?'),false);
assert.equal(app.savedApplicationAnswer(profile,job,'Do you require sponsorship?'),true);
assert.equal(app.savedApplicationAnswer(profile,job,'Are you willing to relocate?'),true);
assert.equal(app.savedApplicationAnswer(profile,job,'Earliest start date?'),'2027-01-15');
assert.equal(app.savedApplicationAnswer(profile,job,'Expected salary?'),'To be discussed');
assert.equal(app.savedApplicationAnswer(profile,job,'Expected salary in PLN per month?'),undefined,'no invented amount or conversion');
assert.equal(app.savedApplicationAnswer(profile,job,'May we use your data for future recruitment?'),false);
assert.equal(app.savedApplicationAnswer(profile,job,'Which gender do you identify as?'),'I prefer not to say');
for(const label of ['Do you accept our privacy notice?','Do you have a disability?','What is your nationality?','Are you legally authorized to work in Germany?','Are you authorized to work or a citizen of Poland?','Are you authorized to work in Poland without sponsorship?','Are you authorized to work in Poland and have a driving licence?','Do you have a work permit valid for at least 12 months?'])assert.equal(app.savedApplicationAnswer(profile,job,label),undefined,label);
assert.equal(app.savedApplicationAnswer({...profile,applicationProfile:{...profile.applicationProfile,reviewedAt:undefined}},job,'Do you require sponsorship?'),undefined,'unconfirmed answers cannot be used');
assert.equal(app.savedApplicationAnswer(profile,{...job,location:'Remote',workLocations:[],remote:true},'Do you require sponsorship?'),undefined,'remote locations do not imply jurisdiction');
assert.equal(app.applicationReadiness(profile,{...job,workLocations:[{country:'DE'}]}).ready,false,'new search countries require explicit answers');
const questions=[{id:'permit',label:'Are you legally authorized to work in Poland?',kind:'boolean',options:[],required:true},{id:'gender',label:'Which gender do you identify as?',kind:'single_choice',options:['Female','Male','I prefer not to say'],required:true},{id:'legal',label:'Do you consent to future recruitment?',kind:'legal',options:[],required:true}];
assert.deepEqual(app.prefillApplicationAnswers(profile,job,questions),{permit:false,gender:'I prefer not to say'});
assert.deepEqual(app.prefillApplicationAnswers(profile,job,[{id:'salary',label:'Expected salary?',kind:'text',inputType:'number',options:[],required:true},{id:'date',label:'Earliest start date?',kind:'text',inputType:'date',options:[],required:true}]),{date:'2027-01-15'},'typed salary and date fields never receive incompatible free text');
assert.equal(app.applicationProfileSchema.safeParse({...profile.applicationProfile,startDate:'2027-02-30'}).success,false);
assert.equal(app.answerForOptions(false,['Yes','No, I am not authorized']),undefined,'similar words do not imply a matching choice');
assert.equal(app.applicationProfileSchema.safeParse({...profile.applicationProfile,workRights:[...profile.applicationProfile.workRights,profile.applicationProfile.workRights[0]]}).success,false);
const reordered=Object.fromEntries(Object.entries(profile).reverse());assert.equal(await app.approvalHash(job,profile),await app.approvalHash(job,app.profileSchema.parse(reordered)),'schema normalization preserves the same reviewed facts');
const dom=new JSDOM('<form><fieldset><legend>Do you require sponsorship?</legend><label><input type=radio name=sponsor value=yes>Yes</label><label><input type=radio name=sponsor value=no>No</label></fieldset><label>Which gender do you identify as?<select name=gender><option value="">Choose</option><option value=decline>I prefer not to say</option></select></label><label>Privacy notice<input type=checkbox required></label><label>Custom question<input name=custom></label><div id=host></div></form>',{url:'https://employer.test/apply',runScripts:'outside-only'});
Object.defineProperty(dom.window.HTMLElement.prototype,'getClientRects',{value(){return [{}]}});const shadow=dom.window.document.querySelector('#host').attachShadow({mode:'open'});shadow.innerHTML='<label>Email<input type=email name=email></label>';
const payload={origin:'https://employer.test',name:profile.name,email:profile.email,phone:profile.phone,letter:'A letter',cv:'',cvName:'cv.pdf'};
const inspected=dom.window.eval(app.applicationAutofillScript({...payload,mode:'inspect'}));assert.ok(inspected.labels.some(l=>l.includes('email')),'open shadow DOM fields are discovered');
const answers=inspected.labels.flatMap(label=>{const value=app.savedApplicationAnswer(profile,job,label);return value===undefined?[]:[{label,value}];});let posts=0;dom.window.document.querySelector('form').onsubmit=()=>posts++;
const result=dom.window.eval(app.applicationAutofillScript({...payload,answers}));assert.equal(result.filled,3);assert.equal(shadow.querySelector('input').value,profile.email);assert.equal(dom.window.document.querySelector('[value=yes]').checked,true);assert.equal(dom.window.document.querySelector('select').value,'decline');assert.equal(dom.window.document.querySelector('[type=checkbox]').checked,false);assert.equal(dom.window.document.querySelector('[name=custom]').value,'');assert.equal(posts,0);
assert.ok(dom.window.eval(app.applicationAutofillScript({...payload,origin:'https://another.test',answers})).blocked,'cross-origin fill remains blocked');dom.window.close();
console.log('PASS: legacy compatibility, explicit per-country work rights, accurate compound screening, no inferred protected facts or legal consent, exact option matching, reviewed profiles, stable approvals, and reusable answers in standard and shadow DOM fields.');
const noticeSalary={...profile,applicationProfile:{...profile.applicationProfile,availability:'notice',noticePeriod:'3 months',salaryMode:'provide',salaryExpectation:'20,000 NOK gross per month'}};
assert.equal(app.savedApplicationAnswer(noticeSalary,job,'Are you available to start immediately?'),false);
assert.equal(app.savedApplicationAnswer({...noticeSalary,applicationProfile:{...noticeSalary.applicationProfile,availability:'immediate'}},job,'Are you available to start immediately?'),true);
assert.equal(app.savedApplicationAnswer(noticeSalary,job,'What is your salary expectation (gross per month)?'),'20,000 NOK gross per month');
for(const question of ['Expected salary in PLN per month?','Expected salary gross per year?','Expected net salary per month?'])assert.equal(app.savedApplicationAnswer(noticeSalary,job,question),undefined,'explicit salary units cannot be changed: '+question);

const rotterdam={...job,location:'Rotterdam, NL',workLocations:[{country:'NL'}]};
const screeningProfile={...noticeSalary,applicationProfile:{...noticeSalary.applicationProfile,
 workRights:[{country:'NL',authorized:'yes',sponsorship:'no'}],
 salaryExpectation:'55,000–65,000 EUR gross per year'}};
const screeningQuestions=[
 {id:'right',label:'Do you have the legal right to work in Netherlands, or would you require visa sponsorship for this role?'},
 {id:'notice',label:"What's Your period of notice?"},
 {id:'salary',label:'What is your expected gross annual salary range (in EUR)?'},
].map(q=>({...q,kind:'text',options:[],required:true}));
assert.deepEqual(app.prefillApplicationAnswers(screeningProfile,rotterdam,screeningQuestions),{
 right:'I have the legal right to work in the Netherlands and do not require visa sponsorship.',
 notice:'3 months',
 salary:'55,000–65,000 EUR gross per year',
});
assert.deepEqual(app.prefillApplicationAnswers(noticeSalary,rotterdam,screeningQuestions),{notice:'3 months'},'other countries and mismatched salary units stay blank');
assert.equal(app.savedApplicationAnswer({...screeningProfile,applicationProfile:{...screeningProfile.applicationProfile,workRights:[{country:'NL',authorized:'yes',sponsorship:'yes'}]}},rotterdam,screeningQuestions[0].label),undefined,'inconsistent authorization stays manual');
