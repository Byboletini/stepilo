import {usesSitesIdentity} from '@/lib/hosting';

export async function GET(){return new Response(null,{status:303,headers:{Location:usesSitesIdentity?'/signout-with-chatgpt?return_to=%2Flogin':'/login','Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'}});}
