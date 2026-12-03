import {env} from 'cloudflare:workers';
import {socketCDP} from './cdp-socket';
import {database,HttpError} from './server';

const endpoint='https://browser-binding.invalid/v1/devtools/browser';
const capacityKey='browser:cloudflare:retry';
export const browserWaitingMessage='Nettleseren venter på kapasitet. Hirlo prøver igjen automatisk.';

export class CloudflareBrowserCapacityError extends HttpError {
 constructor(public retryAfter:string){super(429,browserWaitingMessage);}
}

export async function checkCloudflareBrowserCapacity(){
 const row=await database().prepare("SELECT json_extract(data,'$.until') AS until FROM sync_state WHERE id=?")
  .bind(capacityKey).first<{until:number}>();
 if(row&&row.until>Date.now())throw new CloudflareBrowserCapacityError(new Date(row.until).toISOString());
}

async function deferCloudflareBrowser(response:Response){
 const retry=response.headers.get('Retry-After')||'';
 const now=Date.now();
 const requested=/^\d+$/.test(retry)?now+Number(retry)*1000:Date.parse(retry);
 const until=Number.isFinite(requested)&&requested<=8.64e15
  ?Math.max(requested,now+60000):now+15*60000;
 const row=await database().prepare(`
  INSERT INTO sync_state (id,data) VALUES (?,json_object('until',?))
  ON CONFLICT(id) DO UPDATE SET data=json_object('until',max(json_extract(sync_state.data,'$.until'),?))
  RETURNING json_extract(data,'$.until') AS until
 `).bind(capacityKey,until,until).first<{until:number}>();
 return new CloudflareBrowserCapacityError(new Date(row?.until??until).toISOString());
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
