// Regression: occupation titles alone (no manual area) must pick the right employer sectors.
import {build} from 'esbuild';import assert from 'node:assert/strict';
const bundled=await build({stdin:{contents:"export * from './lib/employer-discovery-plan';export * from './lib/employer-directory';export {emptyProfile} from './lib/model';",resolveDir:process.cwd(),loader:'ts'},bundle:true,format:'esm',platform:'node',write:false,logLevel:'silent',plugins:[{name:'boundaries',setup(b){b.onResolve({filter:/^cloudflare:workers$/},()=>({path:'env',namespace:'test'}));b.onLoad({filter:/.*/,namespace:'test'},()=>({contents:'export const env={}',loader:'js'}))}}]});
const app=await import('data:text/javascript;base64,'+Buffer.from(bundled.outputFiles[0].text).toString('base64'));
const plan=(role,countries=['NO','SE'])=>{const p=structuredClone(app.emptyProfile);p.preferences.roles=role;p.preferences.areas=[];p.preferences.geography.countries=countries;return app.employerDiscoveryPlan(p);};
const economist=plan('Økonom');
assert.deepEqual(economist.countries,['NO','SE']);
for(const s of ['banks','insurance','accounting'])assert.ok(economist.sectors.includes(s),'Økonom alone must include '+s+': '+economist.sectors);
const insurance=plan('Forsikringsrådgiver');
assert.ok(insurance.sectors.includes('insurance'),'Forsikringsrådgiver must include insurance: '+insurance.sectors);
const ekonom=plan('Ekonom');assert.ok(ekonom.sectors.includes('banks'),'Swedish Ekonom: '+ekonom.sectors);
const nurse=plan('Sykepleier');
assert.deepEqual(nurse.sectors,['hospitals','clinics','care','business']);
assert.ok(!plan('Sykepleier').sectors.includes('insurance'));
assert.ok(!plan('Bonde').sectors.includes('banks'),'unrelated titles do not borrow finance sectors');
// Insurance has a concrete directory query in both catalog paths.
assert.match(app.employerDirectoryQuery('SE','insurance'),/wd:Q2143354/);
console.log('PASS: Økonom/Forsikringsrådgiver/Sykepleier titles alone choose bank, insurance, accounting or health sectors.');
