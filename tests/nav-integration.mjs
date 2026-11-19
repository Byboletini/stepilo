// Live NAV read-only integration probe. Uses only synthetic local profile data.
import {build} from 'esbuild';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
const sql=new DatabaseSync(':memory:');for(const f of readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())sql.exec(readFileSync('drizzle/'+f,'utf8'));
const db={prepare(query){let args=[];const stmt={bind(...v){args=v;return stmt},async first(){return sql.prepare(query).get(...args)||null},async all(){return {results:sql.prepare(query).all(...args)}},async run(){const r=sql.prepare(query).run(...args);return {success:true,meta:{changes:Number(r.changes)}}}};return stmt},async batch(statements){return Promise.all(statements.map(s=>s.run()))}};
globalThis.__testEnv={DB:db};
const built=await build({stdin:{contents:"export {syncOne,searchStatus} from './lib/nav';export {emptyProfile} from './lib/model';",resolveDir:process.cwd(),loader:'ts'},bundle:true,platform:'node',format:'esm',write:false,logLevel:'silent',plugins:[{name:'integration-boundaries',setup(b){b.onResolve({filter:/^cloudflare:workers$/},()=>({path:'env',namespace:'probe'}));b.onResolve({filter:/^@\/app\/chatgpt-auth$/},()=>({path:'auth',namespace:'probe'}));b.onLoad({filter:/.*/,namespace:'probe'},a=>({contents:a.path==='env'?'export const env=globalThis.__testEnv;':'export async function getChatGPTUser(){return null;}',loader:'js'}));}}]});
const module=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].text).toString('base64'));
const p={...module.emptyProfile,name:'Integrasjonstest',preferences:{...module.emptyProfile.preferences,roles:'medarbeider,rådgiver,konsulent,sykepleier,controller',minMatchScore:0,monitoring:true}};
sql.prepare('INSERT INTO profiles VALUES (?,?,?)').run('integration-test',JSON.stringify(p),new Date().toISOString());
try{const result=await module.syncOne('integration-test');const state=await module.searchStatus('integration-test');const n=sql.prepare('SELECT count(*) AS n FROM jobs').get().n;console.log(JSON.stringify({liveSource:'NAV',result,storedJobs:n,headersProcessed:state.source.total,sourceMode:state.source.mode},null,2));if(!n)process.exitCode=1;}catch(e){console.log('NAV integration failed:',e.message);process.exitCode=1;}
