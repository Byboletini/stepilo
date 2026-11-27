import {HttpError} from './server';
import type {PortalRecipient} from './portal-recipient';
export type PortalPrivacyNotice={url:string;label:string;sha256:string;reviewedAt?:string;expiresAt?:string};
// Reviewed current-recruitment notice. This is not a generic terms acceptor.
// The public PDF was read and its bytes verified during this operator review.
// Its CDN refuses the Worker fetch (403). Do not proxy around that refusal or
// claim a fresh retrieval. Use only this short-lived reviewed revision; a later
// run needs a new review, and the browser must still expose the exact link.
const eurofins:PortalPrivacyNotice={url:'https://cdnmedia.eurofins.com/european-east/media/2852972/privacy_notice_poland.pdf',label:'You declare that you have read and agree to the privacy notice of Eurofins.',sha256:'499ffdda1893e0edf4fc813f8190b49edf9ae7edab9b970d745260c8b749c9cc',reviewedAt:'2026-11-27T12:45:20Z',expiresAt:'2026-11-28T12:45:20Z'};
export async function verifyPortalPrivacy(notice:PortalPrivacyNotice){
 if(notice.url!==eurofins.url||notice.label!==eurofins.label||notice.sha256!==eurofins.sha256||notice.reviewedAt!==eurofins.reviewedAt||notice.expiresAt!==eurofins.expiresAt)throw new HttpError(422,'Personvernmeldingen er ikke gjennomgått for denne portalen.');
 if(Date.now()<Date.parse(eurofins.reviewedAt!)||Date.now()>=Date.parse(eurofins.expiresAt!))throw new HttpError(409,'Gjennomgangen av personvernmeldingen er utløpt. Denne søknaden venter på ny gjennomgang.');
}
export async function portalPrivacyNotice(recipient:PortalRecipient){if(recipient.board.toLowerCase()!=='eurofins')return;await verifyPortalPrivacy(eurofins);return {...eurofins};}
