import {billingSummary} from '@/lib/billing';
import {owner,json,failure} from '@/lib/server';
export async function GET(){try{return json({billing:await billingSummary(await owner())});}catch(error){return failure(error);}}
