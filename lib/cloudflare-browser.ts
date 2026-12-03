import {env} from 'cloudflare:workers';
import {socketCDP} from './cdp-socket';
import {database,HttpError} from './server';

const endpoint='https://browser-binding.invalid/v1/devtools/browser';
const capacityKey='browser:cloudflare:retry';
export const browserWaitingMessage='Nettleseren venter på kapasitet. Hirlo prøver igjen automatisk.';
const dailyBrowserLimitMessage='Nettlesertjenestens dagsgrense er nådd. Hirlo prøver igjen etter at kvoten fornyes.';

export class CloudflareBrowserCapacityError extends HttpError {
 constructor(public retryAfter:string,dailyLimit=false){super(429,dailyLimit?dailyBrowserLimitMessage:browserWaitingMessage);}
}

export async function checkCloudflareBrowserCapacity(){
 const row=await database().prepare('SELECT data FROM sync_state WHERE id=?').bind(capacityKey).first<{data:string}>();
 const state=row?JSON.parse(row.data) as {until:number;dailyLimit?:boolean}:null;
 if(state&&state.until>Date.now())throw new CloudflareBrowserCapacityError(new Date(state.until).toISOString(),state.dailyLimit===true);
}

async function deferCloudflareBrowser(response:Response){
 const retry=response.headers.get('Retry-After')||'';
 const now=Date.now();
 const body=await response.text().catch(()=>'');
 const dailyLimit=/\bbrowser time limit exceeded for today\b/i.test(body);
 const requested=/^\d+$/.test(retry)?now+Number(retry)*1000:Date.parse(retry);
 const reset=new Date(now);
 reset.setUTCHours(24,0,0,0);
 const until=Math.max(dailyLimit?reset.getTime():0,
  Number.isFinite(requested)&&requested<=8.64e15?Math.max(requested,now+60000):now+15*60000);
 const row=await database().prepare(`
  INSERT INTO sync_state (id,data) VALUES (?,?)
  ON CONFLICT(id) DO UPDATE SET data=CASE
   WHEN json_extract(sync_state.data,'$.until')>json_extract(excluded.data,'$.until') THEN sync_state.data
   ELSE excluded.data END
  RETURNING data
 `).bind(capacityKey,JSON.stringify({until,dailyLimit})).first<{data:string}>();
 const state=row?JSON.parse(row.data) as {until:number;dailyLimit:boolean}:{until,dailyLimit};
 return new CloudflareBrowserCapacityError(new Date(state.until).toISOString(),state.dailyLimit);
}

function binding(){
 const browser=env.HIRLO_BROWSER;
 if(!browser)throw new HttpError(503,'Cloudflare Browser Run er utilgjengelig.');
 return browser;
}

function sessionUrl(id:string){
 if(!/^[a-zA-Z0-9-]{10,100}$/.test(id))throw new HttpError(502,'Nettlesertjenesten ga en ugyldig økt.');
 return endpoint+'/'+id;
}

export async function acquireCloudflareBrowser(keepAlive=45000){
 await checkCloudflareBrowserCapacity();
 const response=await binding().fetch(endpoint+'?keep_alive='+keepAlive,{method:'POST'});
 if(response.status===429)throw await deferCloudflareBrowser(response);
 if(!response.ok)throw new HttpError(502,'Cloudflare kunne ikke starte en nettleserøkt.');
 const result=await response.json<{sessionId:string}>();
 sessionUrl(result.sessionId);
 return result.sessionId;
}

export async function connectCloudflareBrowser(id:string){
 const response=await binding().fetch(sessionUrl(id),{headers:{Upgrade:'websocket'}});
 if(response.status===404||response.status===410)throw new HttpError(410,'Portaløkten er utløpt. Start en ny.');
 return socketCDP(response);
}

export async function closeCloudflareBrowser(id:string){
 const response=await binding().fetch(sessionUrl(id),{method:'DELETE'});
 if(!response.ok&&response.status!==404)throw new HttpError(502,'Cloudflare kunne ikke bekrefte at nettleserøkten er lukket.');
}
