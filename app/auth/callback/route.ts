import {finishEmailAuth,AuthFlowExpiredError} from '@/lib/email-auth';
import {HttpError} from '@/lib/server';
export async function GET(request:Request){try{return await finishEmailAuth(request);}catch(error){
 const kind=error instanceof AuthFlowExpiredError?'expired':error instanceof HttpError&&error.status===409?'conflict':error instanceof HttpError&&error.status===403?'link':'failed';
 return new Response(null,{status:303,headers:{Location:'/login?auth_error='+kind,'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'}});
}}
