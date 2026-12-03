import {z} from 'zod';
import {owner,json,jsonBody,sameOrigin,failure} from '@/lib/server';
import {agentStatus,activateAgent,pauseAgent,runAgentForOwner} from '@/lib/application-agent';
export async function GET(){try{return json(await agentStatus(await owner()));}catch(e){return failure(e);}}
export async function POST(request:Request){try{sameOrigin(request);const id=await owner(),input=z.object({action:z.enum(['activate','pause','run']),confirm:z.boolean().optional(),authorizeAutomatic:z.boolean().optional(),authorizeBrowser:z.boolean().optional()}).parse(await jsonBody(request));if(input.action==='activate')return json(await activateAgent(id,input.confirm===true,input.authorizeAutomatic===true,input.authorizeBrowser===true));if(input.action==='pause')return json(await pauseAgent(id));return json(await runAgentForOwner(id));}catch(e){return failure(e);}}
