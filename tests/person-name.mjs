import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {PDFDocument} from 'pdf-lib';

const result=await build({stdin:{contents:`export {personName,personNameInText} from './lib/person-name';
 export {profileSchema,emptyProfile} from './lib/model';
 export {parseCvText} from './lib/cv-text';
 export {sameProfileFacts,approvalHash} from './lib/approval';
 export {applicationPdf} from './lib/documents';`,resolveDir:process.cwd(),loader:'ts'},
 bundle:true,write:false,format:'esm',platform:'node',logLevel:'silent',
 plugins:[{name:'name-test-env',setup(builder){
  builder.onResolve({filter:/^cloudflare:workers$/},()=>({path:'env',namespace:'test'}));
  builder.onLoad({filter:/^env$/,namespace:'test'},()=>({contents:'export const env={};'}));
 }}]});
const app=await import('data:text/javascript;base64,'+Buffer.from(result.outputFiles[0].text).toString('base64'));
for(const [input,expected] of [
 ['KUSHTRIM BOLETINI','Kushtrim Boletini'],['  kushtrim   boletini  ','Kushtrim Boletini'],
 ['Kushtrim BOLETINI','Kushtrim Boletini'],['ÅSE ØDEGÅRD','Åse Ødegård'],
 ["ANNE-MARIE O’NEILL","Anne-Marie O’Neill"],['Jane McDonald','Jane McDonald'],
 ['Anna van der Meer','Anna van der Meer'],['李 小龙','李 小龙'],['',''],
])assert.equal(app.personName(input),expected);
const profile={...structuredClone(app.emptyProfile),name:'KUSHTRIM BOLETINI',skills:'NAV, BI, SQL og Power BI',headline:'NAV rådgiver'};
const parsed=app.profileSchema.parse(profile);
assert.equal(parsed.name,'Kushtrim Boletini');
assert.equal(parsed.skills,profile.skills);assert.equal(parsed.headline,profile.headline);
assert.equal(app.parseCvText('KUSHTRIM BOLETINI\nexample@example.test\nSkills\nSQL and Power BI').profile.name,'Kushtrim Boletini');
const letter='Dear Hiring Team,\n\nMy experience at NAV uses SQL and Power BI.\n\nKind regards,\nKUSHTRIM BOLETINI';
const corrected=app.personNameInText(letter,profile.name);
assert.ok(corrected.endsWith('Kushtrim Boletini'));
assert.ok(corrected.includes('NAV uses SQL and Power BI'));
assert.equal(app.sameProfileFacts(profile,parsed),true,'name casing does not change the underlying candidate facts');
assert.equal(app.sameProfileFacts(profile,{...parsed,name:'Another Person'}),false);
const pdf=await PDFDocument.load(await app.applicationPdf(profile,'letter',letter));
assert.equal(pdf.getAuthor(),'Kushtrim Boletini');
console.log('PASS: imported names, PDF identity and signature use normal casing; Unicode, existing mixed-case names, acronyms and substantive profile checks are preserved.');
