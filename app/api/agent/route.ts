import {z} from 'zod';
import {owner,json,jsonBody,sameOrigin,failure,HttpError} from '@/lib/server';
import {getStepiloUser} from '@/lib/auth-user';
import {agentStatus,activateAgent,pauseAgent,runAgentForOwner} from '@/lib/application-agent';
export async function GET(){try{return json(await agentStatus(await owner()));}catch(e){return failure(e);}}
export async function POST(request:Request){
 try{
  sameOrigin(request);
  const input=z.object({
   action:z.enum(['activate','pause','run']),
   confirm:z.boolean().optional(),
   authorizeAutomatic:z.boolean().optional(),
   authorizeBrowser:z.boolean().optional(),
   authorizePortalAccounts:z.boolean().optional(),
  }).parse(await jsonBody(request));
  if(input.action==='activate'&&input.authorizePortalAccounts){
   const user=await getStepiloUser();
   if(!user)throw new HttpError(401,'Logg inn for å aktivere kontooppretting.');
   const email=z.string().email().max(254).safeParse(user.email);
   if(!email.success)throw new HttpError(422,'Innloggingskontoen mangler en gyldig e-postadresse.');
   return json(await activateAgent(user.userId,input.confirm===true,input.authorizeAutomatic===true,input.authorizeBrowser===true,email.data));
  }
  const id=await owner();
  if(input.action==='activate')return json(await activateAgent(id,input.confirm===true,input.authorizeAutomatic===true,input.authorizeBrowser===true));
  if(input.action==='pause')return json(await pauseAgent(id));
  return json(await runAgentForOwner(id));
 }catch(e){return failure(e);}
}
