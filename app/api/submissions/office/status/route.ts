import {z} from 'zod';
import {officeDeliveryStatus} from '@/lib/office-delivery-status';
import {failure,json,jsonBody,owner,sameOrigin} from '@/lib/server';

const input=z.object({jobId:z.string().min(1).max(120)});

export async function POST(request:Request){
 try{
  sameOrigin(request);
  const ownerId=await owner();
  const {jobId}=input.parse(await jsonBody(request));
  return json(await officeDeliveryStatus(ownerId,jobId));
 }catch(error){return failure(error);}
}
