import {env} from 'cloudflare:workers';

export function aiCvPilotAvailable(ownerId:string){
 const pilotOwner=env.AI_CV_PILOT_OWNER_ID?.trim();
 return !!pilotOwner&&ownerId===pilotOwner;
}
