import {env} from 'cloudflare:workers';
import {socketCDP} from './cdp-socket';
import {HttpError} from './server';

const endpoint='https://browser-binding.invalid/v1/devtools/browser';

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
 const response=await binding().fetch(endpoint+'?keep_alive='+keepAlive,{method:'POST'});
 if(response.status===429)throw new HttpError(429,'Cloudflare har nådd nettleserkvoten. Hirlo fortsetter med andre stillinger.');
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
