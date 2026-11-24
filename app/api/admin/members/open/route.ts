import {openSupportProfile,requireAdmin} from '@/lib/admin';
import {sameOrigin,jsonBody,json,failure} from '@/lib/server';
export async function POST(request:Request){try{await requireAdmin();sameOrigin(request);return json(await openSupportProfile(await jsonBody(request,3000)));}catch(e){return failure(e);}}
