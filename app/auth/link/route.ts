import {beginEmailAuth} from '@/lib/email-auth';
import {failure} from '@/lib/server';
export async function POST(request:Request){try{return await beginEmailAuth(request,true);}catch(error){return failure(error);}}
