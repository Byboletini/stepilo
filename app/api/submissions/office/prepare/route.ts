import {z} from 'zod';
import {officeApplicationDraft,prepareOfficeDocument} from '@/lib/office-application-package';
import {failure,json,jsonBody,owner,sameOrigin} from '@/lib/server';

const input=z.object({jobId:z.string().min(1).max(120),applicationRevision:z.string().datetime(),kind:z.enum(['cv','letter'])});

export async function POST(request:Request){
 try{
  sameOrigin(request);
  const ownerId=await owner();
  const draft=input.parse(await jsonBody(request));
  const {job,application}=await officeApplicationDraft(ownerId,draft);
  return json({document:await prepareOfficeDocument(ownerId,application,job,draft.kind)});
 }catch(error){return failure(error);}
}
