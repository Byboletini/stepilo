import {z} from 'zod';import {owner,json,jsonBody,sameOrigin,failure} from '@/lib/server';import {submissionForm} from '@/lib/submissions';
export async function POST(request:Request){try{sameOrigin(request);const id=await owner();const input=z.object({jobId:z.string().max(120)}).parse(await jsonBody(request));return json({form:await submissionForm(id,input.jobId)});}catch(e){return failure(e);}}
