import {logoutEmailAuth} from '@/lib/email-auth';
import {failure} from '@/lib/server';
import {usesSitesIdentity} from '@/lib/hosting';
export async function POST(request:Request){if(!usesSitesIdentity)return new Response(null,{status:404});try{return await logoutEmailAuth(request,true);}catch(error){return failure(error);}}
