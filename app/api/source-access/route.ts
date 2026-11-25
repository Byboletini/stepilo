import {joobleAccess} from '@/lib/jooble';
import {json} from '@/lib/server';
export function GET(){return json({joobleCountries:joobleAccess().map(a=>a.country)});}
