import {HttpError} from './server';
import type {PortalRecipient} from './portal-recipient';
export type PortalPrivacyNotice={url:string;label:string;sha256:string};
// Reviewed current-recruitment notice. This is not a generic terms acceptor.
const eurofins:PortalPrivacyNotice={url:'https://cdnmedia.eurofins.com/european-east/media/2852972/privacy_notice_poland.pdf',label:'You declare that you have read and agree to the privacy notice of Eurofins.',sha256:'499ffdda1893e0edf4fc813f8190b49edf9ae7edab9b970d745260c8b749c9cc'};
export async function verifyPortalPrivacy(notice:PortalPrivacyNotice){
 if(notice.url!==eurofins.url||notice.label!==eurofins.label||notice.sha256!==eurofins.sha256)throw new HttpError(422,'Personvernmeldingen er ikke gjennomgått for denne portalen.');
 let response:Response;try{response=await fetch(notice.url,{redirect:'manual',signal:AbortSignal.timeout(18000)});}catch{throw new HttpError(502,'Personvernmeldingen kunne ikke kontrolleres.');}
 if(!response.ok)throw new HttpError(422,'Personvernmeldingen kunne ikke bekreftes (HTTP '+response.status+').');
 const bytes=await response.arrayBuffer();if(bytes.byteLength>1500000)throw new HttpError(422,'Personvernmeldingen har endret format.');
 if(new TextDecoder().decode(bytes.slice(0,5))!=='%PDF-')throw new HttpError(422,'Personvernmeldingen ble ikke levert som PDF (HTTP '+response.status+').');
 const sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
 if(sha!==notice.sha256)throw new HttpError(409,'Personvernmeldingen er endret. Denne søknaden venter på ny gjennomgang.');
}
export async function portalPrivacyNotice(recipient:PortalRecipient){if(recipient.board.toLowerCase()!=='eurofins')return;await verifyPortalPrivacy(eurofins);return {...eurofins};}
