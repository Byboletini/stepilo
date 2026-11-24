import {env} from 'cloudflare:workers';
import {getChatGPTUser,type ChatGPTUser} from '@/app/chatgpt-auth';

export type StepiloUser=ChatGPTUser&{provider:'chatgpt'|'workos'};

// Sites remains authoritative for existing accounts and operator MCP calls.
export async function getStepiloUser():Promise<StepiloUser|null>{
 const existing=await getChatGPTUser();
 if(existing)return {...existing,provider:'chatgpt'};
 if(env.WORKOS_AUTH_ENABLED!=='true')return null;
 const {emailAuthUser}=await import('./email-auth');
 return emailAuthUser();
}
