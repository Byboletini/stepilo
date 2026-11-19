import {build} from 'esbuild';
import assert from 'node:assert/strict';
const built=await build({entryPoints:['lib/search-queue.ts'],bundle:true,format:'esm',platform:'node',write:false});
const {sourceQueue}=await import('data:text/javascript;base64,'+Buffer.from(built.outputFiles[0].text).toString('base64'));
const tasks=Array.from({length:30},(_,i)=>String(i));const id=t=>t;
let a=sourceQueue(tasks,id,null,'criteria');
assert.equal(a.queue.length,12);
a.queue.forEach(t=>a.completed.add(t));a.completed.delete('1'); // failed/paginated task
let b=sourceQueue(tasks,id,{criteria:'criteria',offset:12,completed:[...a.completed]},'criteria');
assert.ok(b.queue.every(t=>!a.completed.has(t)));b.queue.forEach(t=>b.completed.add(t));
let c=sourceQueue(tasks,id,{criteria:'criteria',offset:24,completed:[...b.completed]},'criteria');
assert.ok(c.queue.includes('1'),'failed task remains pending and is eventually retried');
assert.equal(c.queue.length,7);c.queue.forEach(t=>c.completed.add(t));assert.equal(c.completed.size,30);
assert.equal(sourceQueue(tasks,id,{criteria:'criteria',offset:0,completed:[...c.completed]},'criteria').queue.length,12,'next full cycle starts only after every task completes');
assert.equal(sourceQueue(tasks,id,{criteria:'criteria',offset:0,completed:['0']},'changed').completed.size,0,'changed search criteria invalidate completion');
assert.equal(sourceQueue(tasks,id,{criteria:'criteria',offset:0,completed:['0']},'criteria',true).completed.size,0,'manual new search resets the completed set');
console.log('PASS: finite fair source queue, no repeated completed tasks, retained failed/page tasks, criteria change and explicit new cycle.');
