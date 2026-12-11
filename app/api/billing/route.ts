import {billingSummary} from '@/lib/billing';
import {owner,json,failure} from '@/lib/server';
import {appleNativeRequest} from '@/lib/apple-billing';
export async function GET(request:Request){try{
 const billing=await billingSummary(await owner());
 if(appleNativeRequest(request))return json({billing:{...billing,checkoutReady:false,annualCheckoutReady:false,canManage:false}});
 return json({billing});
}catch(error){return failure(error);}}
