import {z} from 'zod';
import {owner,json,jsonBody,sameOrigin,failure} from '@/lib/server';
import {listApprovedRuns,previewApprovedRun,approveRun,cancelApprovedRun} from '@/lib/approved-runs';
export async function GET(){try{return json(await listApprovedRuns(await owner()));}catch(error){return failure(error);}}
export async function POST(request:Request){try{
  sameOrigin(request);const id=await owner(),body=await jsonBody(request);
  const action=z.object({action:z.enum(['preview','approve','retry','cancel'])}).parse(body).action;
  if(action==='preview')return json({run:await previewApprovedRun(id,body)});
  const input=z.object({id:z.string().uuid(),hash:z.string().regex(/^[a-f0-9]{64}$/).optional(),confirm:z.boolean().optional(),noticeConsent:z.boolean().optional()}).parse(body);
  return json({run:action==='cancel'?await cancelApprovedRun(id,input.id):await approveRun(id,input.id,input.hash||'',input.confirm===true,action==='retry',input.noticeConsent===true)});
}catch(error){return failure(error);}}
