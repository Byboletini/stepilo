import {machineSchedulerTick} from '@/lib/machine-scheduler';
import {json,failure} from '@/lib/server';
export async function POST(request:Request){try{return json(await machineSchedulerTick(request));}catch(e){return failure(e);}}
