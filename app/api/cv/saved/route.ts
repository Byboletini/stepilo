import {listSavedCvs} from '@/lib/documents';
import {failure,json,owner} from '@/lib/server';

export async function GET(){
 try{return json({documents:await listSavedCvs(await owner())});}
 catch(error){return failure(error);}
}
