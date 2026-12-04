import {database,HttpError} from './server';
import {AgentLetterBudgetExceeded,writeCvDraft} from './generator';
import {cvProfileSchema,hasCvFacts} from './ai-cv-format';
import {scheduleClock,sendingProfile} from './onboarding';
import type {Profile} from './model';
import type {CvLanguageRequest} from './ai-cv-languages';

const monthlyLimit=2;
const quotaKey=(ownerId:string)=>`ai-cv:${ownerId}:${scheduleClock('Europe/Oslo').day.slice(0,7)}`;

export async function aiCvQuota(ownerId:string){
 const quota=await database().prepare('SELECT count FROM ai_usage WHERE id=?').bind(quotaKey(ownerId)).first<{count:number}>();
 return {used:quota?.count||0,limit:monthlyLimit};
}

export async function generateAiCv(ownerId:string,profile:Profile,language:CvLanguageRequest){
 const source=cvProfileSchema.parse(sendingProfile(profile));
 if(!source.name.trim()||!hasCvFacts(source))throw new HttpError(400,'Fyll inn navn og erfaring, utdanning eller ferdigheter før du lager CV-en.');
 const db=database(),key=quotaKey(ownerId);
 const slot=await db.prepare(`
  INSERT INTO ai_usage (id,count) VALUES (?,1)
  ON CONFLICT(id) DO UPDATE SET count=count+1
  WHERE count<? RETURNING count
 `).bind(key,monthlyLimit).first<{count:number}>();
 if(!slot)throw new HttpError(429,'Du har brukt begge AI-CV-ene for denne måneden.');
 let result;
 try{result=await writeCvDraft(source,language);}
 catch(error){
  await db.prepare('UPDATE ai_usage SET count=count-1 WHERE id=? AND count>0').bind(key).run();
  if(error instanceof AgentLetterBudgetExceeded)throw new HttpError(429,'Dagens testbudsjett for AI er brukt opp. Prøv igjen i morgen.');
  throw error;
 }
 return {...result,quota:{used:slot.count,limit:monthlyLimit}};
}
