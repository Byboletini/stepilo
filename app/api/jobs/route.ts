import { canonicalJobUrl,jobSource } from '@/lib/job-sources';
import { jobSchema } from '@/lib/model';
import { owner,database,sameOrigin,jsonBody,json,failure } from '@/lib/server';
export async function POST(request:Request){try{
 sameOrigin(request);const userId=await owner();const input=jobSchema.parse(await jsonBody(request));const url=canonicalJobUrl(input.url);const db=database();
 if(url){const existing=await db.prepare("SELECT data FROM jobs WHERE owner_id=? AND json_extract(data,'$.url')=?").bind(userId,url).first<{data:string}>();if(existing)return json({job:JSON.parse(existing.data),duplicate:true});}
 const digest=url?Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(userId+'\n'+url)))).map(v=>v.toString(16).padStart(2,'0')).join(''):'';
 const data={...input,url,id:url?`import:${digest}`:crypto.randomUUID(),createdAt:new Date().toISOString(),source:jobSource(url),importMethod:'manual'};
 const result=await db.prepare('INSERT OR IGNORE INTO jobs (id,owner_id,data,created_at) VALUES (?,?,?,?)').bind(data.id,userId,JSON.stringify(data),data.createdAt).run();
 if(!result.meta?.changes){const existing=await db.prepare('SELECT data FROM jobs WHERE id=? AND owner_id=?').bind(data.id,userId).first<{data:string}>();if(existing)return json({job:JSON.parse(existing.data),duplicate:true});}
 return json({job:data},201);
}catch(e){return failure(e);}}
