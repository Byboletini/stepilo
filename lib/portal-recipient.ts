import {HttpError} from './server';
import type {Job} from './model';

export type PortalRecipient={kind:'smartrecruiters';board:string;postingId:string;publicationId:string;title:string};
export async function portalRecipient(job:Job):Promise<PortalRecipient|undefined>{
 const url=new URL(job.applicationUrl||job.url);
 if(url.hostname!=='jobs.smartrecruiters.com')return;
 const match=url.pathname.match(/^\/([a-zA-Z0-9_-]{1,100})\/(\d{1,100})(?:-|\/|$)/);
 if(!match)throw new HttpError(422,'Åpne stillingens opprinnelige SmartRecruiters-adresse først.');
 const [,board,postingId]=match;
 let response:Response;try{response=await fetch('https://api.smartrecruiters.com/v1/companies/'+board+'/postings/'+postingId,{headers:{Accept:'application/json'},redirect:'manual',signal:AbortSignal.timeout(18000)});}catch{throw new HttpError(502,'Arbeidsgiveren kunne ikke bekreftes. Ingen CV er delt.');}
 if(!response.ok)throw new HttpError(response.status===404||response.status===410?410:502,'Stillingen kunne ikke bekreftes hos arbeidsgiveren. Ingen CV er delt.');
 let raw:Record<string,unknown>;try{raw=await response.json() as Record<string,unknown>;}catch{throw new HttpError(502,'Arbeidsgiverkilden svarte i et ukjent format.');}
 const company=raw.company as {identifier?:string}|undefined;
 const norm=(v:unknown)=>String(v||'').normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
 if(String(raw.id)!==postingId||norm(company?.identifier)!==norm(board)||norm(raw.name)!==norm(job.title)||raw.active!==true||raw.visibility!=='PUBLIC'||!/^[-a-f0-9]{36}$/i.test(String(raw.uuid||'')))throw new HttpError(409,'Stillingen eller mottakeren er endret. Kontroller annonsen på nytt før du deler CV-en.');
 return {kind:'smartrecruiters',board,postingId,publicationId:String(raw.uuid),title:job.title};
}

// SmartRecruiters hosts different employers on the SAME origin. An origin check
// alone must never authorize CV, contact or account details for another tenant.
export function recipientDOM(p:PortalRecipient){
 if(location.origin!=='https://jobs.smartrecruiters.com')return false;
 const parts=location.pathname.split('/').filter(Boolean),same=(a:string,b:string)=>a?.toLowerCase()===b.toLowerCase();
 if(parts[0]==='oneclick-ui')return parts[1]==='company'&&same(parts[2],p.board)&&parts[3]==='publication'&&same(parts[4],p.publicationId);
 return same(parts[0],p.board)&&parts[1]?.match(/^\d+/)?.[0]===p.postingId;
}
export const recipientGuard=(p:PortalRecipient,expression:string)=>`(()=>{if(!(${recipientDOM.toString()})(${JSON.stringify(p)}))return {blocked:'Mottakeren eller stillingen i portalvinduet er endret. Ingen nye opplysninger er delt.'};return ${expression};})()`;
