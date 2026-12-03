import {z} from 'zod';
import {owner,sameOrigin,jsonBody,json,failure} from '@/lib/server';
import {desktopPortalPacket} from '@/lib/desktop-portal';
export async function POST(request:Request){try{sameOrigin(request);const input=z.object({jobId:z.string().min(1).max(250)}).parse(await jsonBody(request,2000));return json(await desktopPortalPacket(await owner(),input.jobId));}catch(error){return failure(error);}}
