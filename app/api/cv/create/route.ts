import {z} from 'zod';
import {owner,json,jsonBody,sameOrigin,failure,HttpError} from '@/lib/server';
import {applicationPdf,storeDocument} from '@/lib/documents';
import {cvProfileSchema} from '@/lib/ai-cv-format';

const input=z.object({profile:cvProfileSchema,language:z.enum(['nb','en','de','fr','es','sq'])});
export async function POST(request:Request){
 try{
  sameOrigin(request);
  const user=await owner();
  const {profile,language}=input.parse(await jsonBody(request,180000));
  if(!profile.name.trim()||![profile.summary,profile.skills,...profile.experience.map(e=>e.title),...profile.education.map(e=>e.title)].some(s=>s.trim()))
   throw new HttpError(400,'Skriv navnet ditt og minst én erfaring, utdanning, ferdighet eller profiltekst.');
  const bytes=await applicationPdf(profile,'cv','',profile.summary,undefined,language);
  const document=await storeDocument(user,{kind:'cv',mime:'application/pdf',name:'CV-'+profile.name.replace(/[^\p{L}\p{N}-]/gu,'-')+'.pdf',bytes});
  return json({document},201);
 }catch(e){return failure(e);}
}
