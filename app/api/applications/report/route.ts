import {owner,sameOrigin,jsonBody,json,failure} from '@/lib/server';
import {reportExternalDelivery} from '@/lib/application-reports';
export async function POST(request:Request){try{sameOrigin(request);return json({application:await reportExternalDelivery(await owner(),await jsonBody(request,6000))});}catch(error){return failure(error);}}
