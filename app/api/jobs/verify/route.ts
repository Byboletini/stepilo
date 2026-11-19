import { z } from 'zod';
import { owner,sameOrigin,jsonBody,json,failure } from '@/lib/server';
import {verifyEmployerJob} from '@/lib/employer-search';
import {database} from '@/lib/server';
import { verifySavedJob } from '@/lib/nav';
export async function POST(request:Request){try{sameOrigin(request);const id=await owner();const input=z.object({id:z.string().max(250)}).parse(await jsonBody(request));const row=await database().prepare('SELECT data FROM jobs WHERE id=? AND owner_id=?').bind(input.id,id).first<{data:string}>();return json({job:row&&JSON.parse(row.data).source==='employer'?await verifyEmployerJob(id,input.id):await verifySavedJob(id,input.id)});}catch(e){return failure(e);}}
