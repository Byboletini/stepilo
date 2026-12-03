import {z} from 'zod';
import {owner,json,failure,sameOrigin,jsonBody,database,HttpError} from '@/lib/server';
import {applicationForReview} from '@/lib/application-draft';
import {buildApplicationDocuments} from '@/lib/documents';
import type {Job} from '@/lib/model';

export async function POST(request:Request){try{
 sameOrigin(request);
 const id=await owner();
 const {jobId}=z.object({jobId:z.string().max(120)}).parse(await jsonBody(request));
 const row=await database().prepare('SELECT data FROM jobs WHERE owner_id=? AND id=?').bind(id,jobId).first<{data:string}>();
 if(!row)throw new HttpError(400,'Lagre utkastet først.');
 const job=JSON.parse(row.data) as Job;
 const application=await applicationForReview(id,job);
 if(!application?.letter.trim()||!application.profile.name.trim())throw new HttpError(400,'Fyll inn navn og søknadstekst først.');
 return json({documents:await buildApplicationDocuments(id,application,job)});
}catch(e){return failure(e);}}
