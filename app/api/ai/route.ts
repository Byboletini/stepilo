import { owner,sameOrigin,jsonBody,json,failure } from '@/lib/server';
import { generationInput,generate } from '@/lib/generator';
export async function POST(request:Request){try{sameOrigin(request);const id=await owner();const input=generationInput.parse(await jsonBody(request));return json({result:await generate(id,input)});}catch(e){return failure(e);}}
