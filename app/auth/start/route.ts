import {beginEmailAuth} from '@/lib/email-auth';
import {failure} from '@/lib/server';
export async function GET(request:Request){try{return await beginEmailAuth(request);}catch(error){return failure(error);}}
