import {HttpError} from './server';
import {socketCDP} from './cdp-socket';
export async function connectCDP(connectUrl:string){const url=new URL(connectUrl);if(url.protocol!=='wss:'||!(url.hostname==='connect.browserbase.com'||url.hostname.endsWith('.browserbase.com')))throw new HttpError(502,'Nettlesertjenesten returnerte en ukjent tilkobling.');url.protocol='https:';const response=await fetch(url,{headers:{Upgrade:'websocket'},redirect:'manual',signal:AbortSignal.timeout(12000)});return socketCDP(response);}
