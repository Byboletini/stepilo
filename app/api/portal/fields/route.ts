import {z} from 'zod';
import {owner,json,failure,sameOrigin,jsonBody} from '@/lib/server';
import {mobilePortal} from '@/lib/portal-browser';
const edit=z.object({
 index:z.number().int().min(0).max(79),text:z.string().min(1).max(16000).optional(),
 documentId:z.string().uuid().optional(),
 file:z.object({name:z.string().min(1).max(185),data:z.string().max(4000000).regex(/^[A-Za-z0-9+/]+={0,2}$/)}).optional()
}).strict().refine(e=>[e.text,e.documentId,e.file].filter(Boolean).length===1);
const schema=z.object({id:z.string().uuid(),signature:z.string().regex(/^[a-f0-9]{64}$/).optional(),edits:z.array(edit).max(80),consent:z.literal(true).optional()}).strict().refine(x=>!x.edits.length||x.consent===true);
export async function POST(request:Request){
 try{
  sameOrigin(request);
  const userId=await owner();
  const {id,signature,edits}=schema.parse(await jsonBody(request,4200000));
  return json(await mobilePortal(userId,id,signature,edits));
 }catch(e){return failure(e);}
}
