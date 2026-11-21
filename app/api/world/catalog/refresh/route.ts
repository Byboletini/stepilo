import {sameOrigin,jsonBody,json,failure,HttpError} from '@/lib/server';
import {requireMaintenanceOperator} from '@/lib/maintenance-auth';
import {bootstrapWorldCatalog,refreshWorldCatalog} from '@/lib/world-catalog';
export async function POST(request:Request){try{sameOrigin(request);await requireMaintenanceOperator();const body=await jsonBody(request,300) as {mode?:string};if(Object.keys(body).some(k=>k!=='mode')||body.mode&&!['bootstrap','refresh'].includes(body.mode))throw new HttpError(400,'Ugyldig oppdatering.');return json(body.mode==='bootstrap'?{summary:await bootstrapWorldCatalog()}:await refreshWorldCatalog());}catch(error){return failure(error);}}
