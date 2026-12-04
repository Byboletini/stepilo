import {z} from 'zod';
import {aiCvPilotAvailable} from '@/lib/ai-cv-pilot';
import {cvLanguageSchema,cvPresentationSchema,cvProfileSchema} from '@/lib/ai-cv-format';
import {aiCvQuota,generateAiCv} from '@/lib/ai-cv';
import {applicationPdf,storeDocument} from '@/lib/documents';
import {profileSchema} from '@/lib/model';
import {failure,HttpError,json,jsonBody,owner,sameOrigin} from '@/lib/server';

const input=z.discriminatedUnion('action',[
 z.object({action:z.literal('generate'),language:cvLanguageSchema,profile:profileSchema}),
 z.object({action:z.literal('pdf'),presentation:cvPresentationSchema,draft:cvProfileSchema}),
]);

async function pilotOwner(){
 const id=await owner();
 if(!aiCvPilotAvailable(id))throw new HttpError(403,'AI-CV er tilgjengelig for testkontoen.');
 return id;
}

export async function GET(){
 try{return json({quota:await aiCvQuota(await pilotOwner())});}
 catch(error){return failure(error);}
}

export async function POST(request:Request){
 try{
  sameOrigin(request);
  const id=await pilotOwner();
  const data=input.parse(await jsonBody(request,300000));
  if(data.action==='generate')return json(await generateAiCv(id,data.profile,data.language));
  if(!data.draft.name.trim())throw new HttpError(400,'Legg inn navnet ditt før du eksporterer CV-en.');
  const bytes=await applicationPdf(data.draft,'cv','',data.draft.summary,undefined,data.presentation);
  const name=data.draft.name.trim().replace(/[^\p{L}\p{N} ._-]/gu,'-').slice(0,130);
  const document=await storeDocument(id,{name:`CV-${name}-${data.presentation.tag}.pdf`,mime:'application/pdf',bytes,kind:'cv'});
  return json({document},201);
 }catch(error){return failure(error);}
}
