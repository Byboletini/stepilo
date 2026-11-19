import { owner,sameOrigin,json,failure } from '@/lib/server';
import { syncOne } from '@/lib/search';
export async function POST(request:Request){try{sameOrigin(request);return json({search:await syncOne(await owner())});}catch(e){return failure(e);}}
