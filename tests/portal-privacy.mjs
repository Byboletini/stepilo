import {build} from 'esbuild';
import assert from 'node:assert/strict';
const built=await build({stdin:{contents:"export * from './lib/portal-privacy'",resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'esm',write:false,logLevel:'silent',plugins:[{name:'errors',setup(b){b.onResolve({filter:/^\.\/server$/},()=>({path:'errors',namespace:'qa'}));b.onLoad({filter:/.*/,namespace:'qa'},()=>({contents:'export class HttpError extends Error {constructor(status,message){super(message);this.status=status}}',loader:'js'}));}}]});
const policy=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].text).toString('base64'));
const now=Date.now,fetch=globalThis.fetch;let requests=0;
globalThis.fetch=()=>{requests++;throw Error('Reviewed notice verification must not proxy a blocked CDN');};
try{
 Date.now=()=>Date.parse('2026-11-27T13:00:00Z');
 const notice=await policy.portalPrivacyNotice({board:'Eurofins'});
 await policy.verifyPortalPrivacy(notice);
 for(const changed of [{url:'https://example.invalid/new-terms'},{label:'I agree to other terms'},{sha256:'0'.repeat(64)},{expiresAt:'2027-01-01T00:00:00Z'},{reviewedAt:undefined}])await assert.rejects(()=>policy.verifyPortalPrivacy({...notice,...changed}));
 Date.now=()=>Date.parse(notice.expiresAt);await assert.rejects(()=>policy.verifyPortalPrivacy(notice),/utløpt/);
 Date.now=()=>Date.parse(notice.reviewedAt)-1;await assert.rejects(()=>policy.verifyPortalPrivacy(notice),/utløpt/);
 assert.equal(await policy.portalPrivacyNotice({board:'Unknown'}),undefined);
 assert.equal(requests,0);
 console.log('PASS: exact reviewed notice revision, bounded validity, changed notice and expired review rejection, and no workaround of a refused CDN request.');
}finally{Date.now=now;globalThis.fetch=fetch;}
