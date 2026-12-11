import {owner,sameOrigin,json,failure,HttpError} from '@/lib/server';
import {createCustomerPortal} from '@/lib/stripe-billing';
import {appleNativeRequest} from '@/lib/apple-billing';
export async function POST(request:Request){try{sameOrigin(request);
 if(appleNativeRequest(request))throw new HttpError(403,'Abonnementet administreres der det ble kjøpt.');
 return json(await createCustomerPortal(await owner()));
}catch(error){return failure(error);}}
