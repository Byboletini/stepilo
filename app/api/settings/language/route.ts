import {isLocale} from '@/lib/i18n';
import {database,failure,HttpError,json,jsonBody,owner,sameOrigin} from '@/lib/server';
export async function PUT(request:Request){try{sameOrigin(request);const id=await owner();const body=await jsonBody(request,200);if(!isLocale(body.language))throw new HttpError(400,'Ugyldig forespørsel.');await database().prepare("UPDATE profiles SET data=json_set(data,'$.preferences.uiLanguage',?),updated_at=? WHERE owner_id=?").bind(body.language,new Date().toISOString(),id).run();return json({saved:true,language:body.language});}catch(error){return failure(error);}}
