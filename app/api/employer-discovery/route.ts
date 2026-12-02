import {requireFeatureAccess} from '@/lib/billing';
import {owner,json,failure,sameOrigin,HttpError} from '@/lib/server';
import {employerDiscoveryEnabled,employerDiscoveryStatus} from '@/lib/employer-discovery';
import {readSearchProfile} from '@/lib/europe-search';
import {syncOne} from '@/lib/search';
export async function GET(){try{const id=await owner();return json({enabled:employerDiscoveryEnabled(),summary:await employerDiscoveryStatus(await readSearchProfile(id))});}catch(error){return failure(error);}}

export async function POST(request:Request){try{sameOrigin(request);const id=await owner();await requireFeatureAccess(id);if(!employerDiscoveryEnabled())throw new HttpError(503,'Arbeidsgiveroppdagelse er under klargjøring.');await syncOne(id,true);return json({enabled:true,summary:await employerDiscoveryStatus(await readSearchProfile(id))});}catch(error){return failure(error);}}
