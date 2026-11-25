import {requireAdmin} from '@/lib/admin';
import {applicationRuntimeStatus} from '@/lib/application-agent';
import {json,failure} from '@/lib/server';
export async function GET(){try{await requireAdmin();return json(await applicationRuntimeStatus());}catch(e){return failure(e);}}
