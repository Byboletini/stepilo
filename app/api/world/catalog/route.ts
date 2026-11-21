import {owner,json,failure,HttpError} from '@/lib/server';
import {billingAdmin} from '@/lib/billing';
import {countryCode} from '@/lib/europe';
import {worldCatalog} from '@/lib/world-catalog';
export async function GET(request:Request){try{const id=await owner(),query=new URL(request.url).searchParams.get('country')||'',country=query?countryCode(query):'';if(query&&!country)throw new HttpError(400,'Velg et gyldig land.');const value=await worldCatalog(country);return json({...value,summary:{...value.summary,canRefresh:billingAdmin(id)}});}catch(error){return failure(error);}}
