import {getStepiloUser} from '@/lib/auth-user';
import {z} from 'zod';
import {owner,sameOrigin,jsonBody,json,failure,HttpError} from '@/lib/server';
import {appleNativeRequest,currentAppleAccess} from '@/lib/apple-billing';
import {createCheckout} from '@/lib/stripe-billing';
import {planIds,billingIntervals} from '@/lib/plans';
export async function POST(request:Request){try{sameOrigin(request);const id=await owner();
 if(appleNativeRequest(request))throw new HttpError(403,'Bruk Abonnementer i Hirlo-appen.');
 if(await currentAppleAccess(id))throw new HttpError(409,'Administrer Apple-abonnementet ditt i App Store.');
 const user=await getStepiloUser();const {plan,interval}=z.object({plan:z.enum(planIds),interval:z.enum(billingIntervals).default('month')}).strict().parse(await jsonBody(request,1000));return json(await createCheckout(id,user!.email,plan,interval));}catch(error){return failure(error);}}
