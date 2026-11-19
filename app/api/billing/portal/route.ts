import {owner,sameOrigin,json,failure} from '@/lib/server';
import {createCustomerPortal} from '@/lib/stripe-billing';
export async function POST(request:Request){try{sameOrigin(request);return json(await createCustomerPortal(await owner()));}catch(error){return failure(error);}}
