import {z} from 'zod';
import {owner,sameOrigin,jsonBody,json,failure} from '@/lib/server';
import {revealPortalAccount} from '@/lib/portal-accounts';
export async function POST(request:Request){try{sameOrigin(request);const id=await owner();const value=z.object({id:z.string().uuid(),confirm:z.literal(true)}).parse(await jsonBody(request));return json(await revealPortalAccount(id,value.id));}catch(e){return failure(e);}}
