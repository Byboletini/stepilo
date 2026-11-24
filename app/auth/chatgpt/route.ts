import {logoutEmailAuth} from '@/lib/email-auth';
import {failure} from '@/lib/server';
export async function POST(request:Request){try{return await logoutEmailAuth(request,true);}catch(error){return failure(error);}}
