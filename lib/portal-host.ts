export const portalDomains=['webcruiter.com','webcruiter.no','jobbnorge.no','recruitee.com','teamtailor.com','reachmee.com','greenhouse.io','lever.co','myworkdayjobs.com','workable.com','smartrecruiters.com','ashbyhq.com','easycruit.com'];
export function portalUrl(value:string){try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&portalDomains.some(d=>u.hostname===d||u.hostname.endsWith('.'+d))?u:null;}catch{return null;}}
export const supportedPortal=(value:string)=>!!portalUrl(value);
