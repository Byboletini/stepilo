import {memberPage} from '@/lib/admin';
import {json,failure} from '@/lib/server';
export async function GET(request:Request){try{return json(await memberPage(request));}catch(e){return failure(e);}}
