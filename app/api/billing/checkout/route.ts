import {getStepiloUser} from '@/lib/auth-user';
import {z} from 'zod';
import {owner,sameOrigin,jsonBody,json,failure} from '@/lib/server';
import {createCheckout} from '@/lib/stripe-billing';
export async function POST(request:Request){try{sameOrigin(request);const id=await owner();const user=await getStepiloUser();const {plan}=z.object({plan:z.enum(['basic','plus','unlimited'])}).strict().parse(await jsonBody(request,1000));return json(await createCheckout(id,user!.email,plan));}catch(error){return failure(error);}}
