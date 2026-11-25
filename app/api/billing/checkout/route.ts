import {getStepiloUser} from '@/lib/auth-user';
import {z} from 'zod';
import {owner,sameOrigin,jsonBody,json,failure} from '@/lib/server';
import {createCheckout} from '@/lib/stripe-billing';
import {planIds,billingIntervals} from '@/lib/plans';
export async function POST(request:Request){try{sameOrigin(request);const id=await owner();const user=await getStepiloUser();const {plan,interval}=z.object({plan:z.enum(planIds),interval:z.enum(billingIntervals).default('month')}).strict().parse(await jsonBody(request,1000));return json(await createCheckout(id,user!.email,plan,interval));}catch(error){return failure(error);}}
