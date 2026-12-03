import {HttpError} from './server';

export function socketCDP(response:Response){const socket=(response as Response&{webSocket?:WebSocket}).webSocket;if(!socket)throw new HttpError(502,'Kunne ikke koble til portalnettleseren.');socket.accept();let next=0;const pending=new Map<number,{resolve:(v:Record<string,unknown>)=>void;reject:(e:Error)=>void;timer:ReturnType<typeof setTimeout>}>();
 socket.addEventListener('message',event=>{try{const r=JSON.parse(String(event.data));const waiting=pending.get(r.id);if(!waiting)return;clearTimeout(waiting.timer);pending.delete(r.id);if(r.error)waiting.reject(new Error('Portalnettleseren kunne ikke utføre handlingen.'));else waiting.resolve(r.result||{});}catch{}});
 const fail=()=>{for(const waiting of pending.values()){clearTimeout(waiting.timer);waiting.reject(new Error('Nettlesertilkoblingen ble brutt.'));}pending.clear();};socket.addEventListener('close',fail);socket.addEventListener('error',fail);
 const command=(method:string,params:Record<string,unknown>={},sessionId?:string):Promise<Record<string,unknown>>=>new Promise((resolve,reject)=>{const id=++next;const timer=setTimeout(()=>{pending.delete(id);reject(new Error('Portalnettleseren svarte ikke i tide.'));},10000);pending.set(id,{resolve,reject,timer});socket.send(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})}));});
 return {command,close(){fail();socket.close(1000,'Completed');}};
}
