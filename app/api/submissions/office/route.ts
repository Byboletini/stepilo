import {z} from 'zod';
import {sendRecruiteeOfficeApplication} from '@/lib/portal-browser';
import {failure,json,jsonBody,owner,sameOrigin} from '@/lib/server';

const input=z.object({jobId:z.string().min(1).max(120),applicationRevision:z.string().datetime(),
 formFingerprint:z.string().regex(/^[a-f0-9]{64}$/),locations:z.array(z.string().regex(/^\d{1,12}$/)).min(1).max(50),confirm:z.literal(true)});

export async function POST(request:Request){
 try{sameOrigin(request);const id=await owner();return json(await sendRecruiteeOfficeApplication(id,input.parse(await jsonBody(request))));}
 catch(error){return failure(error);}
}
