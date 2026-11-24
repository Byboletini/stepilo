import {supportAudit} from '@/lib/admin';
import {json,failure} from '@/lib/server';
export async function GET(){try{return json({events:await supportAudit()});}catch(e){return failure(e);}}
