import { env } from 'cloudflare:workers';
import { getChatGPTUser } from '@/app/chatgpt-auth';
export class HttpError extends Error { constructor(public status:number,message:string){super(message);} }
export async function owner(){const user=await getChatGPTUser();if(!user)throw new HttpError(401,'Logg inn for å lagre og bruke arbeidsområdet.');return user.userId;}
export function database(){if(!env.DB)throw new HttpError(503,'Lagringen er ikke tilgjengelig akkurat nå. Prøv igjen.');return env.DB;}
export function sameOrigin(request:Request){const origin=request.headers.get('origin');if(!origin||origin!==new URL(request.url).origin)throw new HttpError(403,'Forespørselen må komme fra denne appen.');}
export async function jsonBody(request:Request,maxSize=80000){if(Number(request.headers.get('content-length')||0)>maxSize)throw new HttpError(413,'Innholdet er for stort.');const text=await request.text();if(text.length>maxSize)throw new HttpError(413,'Innholdet er for stort.');try{return JSON.parse(text);}catch{throw new HttpError(400,'Ugyldig forespørsel.');}}
export function json(value:unknown,status=200){return Response.json(value,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});}
export function failure(error:unknown){if(error instanceof HttpError)return json({error:error.message},error.status);if(error&&typeof error==='object'&&'issues'in error)return json({error:'Kontroller feltene. En verdi er ugyldig eller for lang.'},400);return json({error:'Noe gikk galt. Prøv igjen.'},500);}
