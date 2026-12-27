import {HttpError} from './server';
import type {Job} from './model';

const jobsOrigin='https://jobs.smartrecruiters.com';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const numericId=/^\d{1,100}$/;
const normalized=(value:unknown)=>typeof value==='string'?value.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase():'';
const unreadable='SmartRecruiters ga ikke nok opplysninger til å bekrefte annonsen. Prøv igjen senere.';
const differentPosting='Annonselenken peker til en annen stilling hos SmartRecruiters. Kontroller annonsen før du fortsetter.';
const closed='Stillingen tar ikke lenger imot søknader hos SmartRecruiters. Utkastet ligger i Hirlo.';

export type PortalRecipient={kind:'smartrecruiters';board:string;postingId:string;publicationId:string;title:string;alternatePostingId?:string};
type PostingAddress={board:string;postingId:string};
type PostingDetails={id:unknown;uuid?:unknown;company?:{identifier?:unknown};name?:unknown;active?:unknown;visibility?:unknown;postingUrl?:unknown;jobAdId?:unknown};

function postingAddress(value:unknown):PostingAddress|undefined{
 if(typeof value!=='string')return;
 try{
  const url=new URL(value);
  if(url.origin!==jobsOrigin||url.username||url.password)return;
  const match=url.pathname.match(/^\/([a-zA-Z0-9_-]{1,100})\/(\d{1,100})(?=-|\/|$)/);
  if(match)return {board:match[1],postingId:match[2]};
 }catch{}
}

async function readPostingData(url:string):Promise<unknown>{
 let response:Response;
 try{response=await fetch(url,{method:'GET',headers:{Accept:'application/json'},redirect:'manual',signal:AbortSignal.timeout(8000)});}
 catch{throw new HttpError(502,'Hirlo fikk ikke kontakt med SmartRecruiters. Prøv igjen senere.');}
 if(response.status===404||response.status===410)throw new HttpError(410,closed);
 if(!response.ok)throw new HttpError(502,'Hirlo fikk ikke bekreftet annonsen hos SmartRecruiters. Prøv igjen senere.');
 try{return await response.json();}catch{throw new HttpError(502,unreadable);}
}

async function readPosting(board:string,postingId:string,title:string){
 const listUrl='https://api.smartrecruiters.com/v1/companies/'+board+'/postings';
 const value=await readPostingData(listUrl+'/'+postingId);
 if(!value||typeof value!=='object'||Array.isArray(value))throw new HttpError(502,unreadable);
 const posting=value as PostingDetails;
 const id=String(posting.id??''),publicationId=normalized(posting.uuid);
 if(!numericId.test(id)||!uuid.test(publicationId)||!normalized(posting.company?.identifier)||!normalized(posting.name))
  throw new HttpError(502,unreadable);
 if(normalized(posting.company?.identifier)!==normalized(board))
  throw new HttpError(409,'Annonsen tilhører en annen arbeidsgiver hos SmartRecruiters. Kontroller mottakeren før du fortsetter.');
 if(posting.active===false)throw new HttpError(410,closed);
 if(posting.active!==true)throw new HttpError(502,unreadable);
 if(normalized(posting.name)!==normalized(title))
  throw new HttpError(409,'Stillingen har en annen tittel hos SmartRecruiters. Åpne annonsen og kontroller at du har riktig stilling.');
 if(posting.visibility!==undefined&&posting.visibility!=='PUBLIC')
  throw new HttpError(422,'Annonsen er ikke offentlig tilgjengelig hos SmartRecruiters. Utkastet ligger i Hirlo.');
 // PostingDetails can omit visibility. The PUBLIC list provides positive
 // evidence for the same publication, using the employer's exact job ad ID.
 if(posting.visibility===undefined){
  const jobAdId=normalized(posting.jobAdId);
  if(!uuid.test(jobAdId))throw new HttpError(502,unreadable);
  const params=new URLSearchParams({destination:'PUBLIC',jobAdId,limit:'100'});
  const list=await readPostingData(listUrl+'?'+params) as {content?:PostingDetails[]}|null;
  if(!Array.isArray(list?.content))throw new HttpError(502,unreadable);
  if(!list.content.some(item=>item&&String(item.id)===id&&normalized(item.uuid)===publicationId&&
    normalized(item.company?.identifier)===normalized(board)&&normalized(item.name)===normalized(title)&&
    (item.visibility===undefined||item.visibility==='PUBLIC')&&item.active!==false))
   throw new HttpError(422,'SmartRecruiters bekreftet ikke at denne annonsen er offentlig. Utkastet ligger i Hirlo.');
 }
 return {id,publicationId,address:postingAddress(posting.postingUrl)};
}

export async function portalRecipient(job:Job):Promise<PortalRecipient|undefined>{
 const url=job.applicationUrl||job.url;
 if(new URL(url).hostname!=='jobs.smartrecruiters.com')return;
 const target=postingAddress(url);
 if(!target)throw new HttpError(422,'Åpne stillingens opprinnelige SmartRecruiters-adresse først.');
 const {board,postingId}=target;
 const posting=await readPosting(board,postingId,job.title);
 const canonical=posting.address?.board.toLowerCase()===board.toLowerCase()?posting.address.postingId:undefined;
 let alternatePostingId:string|undefined;
 if(posting.id!==postingId){
  if(canonical!==postingId)throw new HttpError(409,differentPosting);
  const alias=await readPosting(board,posting.id,job.title);
  if(alias.id!==posting.id||alias.publicationId!==posting.publicationId)throw new HttpError(409,differentPosting);
  alternatePostingId=alias.id;
 }else if(canonical&&canonical!==postingId){
  // A different public URL can be a legacy alias of the same publication.
  // Only authorize the additional address if it independently proves it.
  const alias=await readPosting(board,canonical,job.title).catch(()=>null);
  if(alias?.id===canonical&&alias.publicationId===posting.publicationId)alternatePostingId=alias.id;
 }
 return {kind:'smartrecruiters',board,postingId,publicationId:posting.publicationId,title:job.title,
  ...(alternatePostingId?{alternatePostingId}:{})};
}

// SmartRecruiters hosts different employers on the SAME origin. An origin check
// alone must never authorize CV, contact or account details for another tenant.
export function recipientDOM(p:PortalRecipient){
 if(location.origin!=='https://jobs.smartrecruiters.com')return false;
 const parts=location.pathname.split('/').filter(Boolean),same=(a:string,b:string)=>!!a&&!!b&&a.toLowerCase()===b.toLowerCase();
 if(parts[0]==='oneclick-ui')return parts[1]==='company'&&same(parts[2],p.board)&&parts[3]==='publication'&&same(parts[4],p.publicationId);
 const id=parts[1]?.match(/^\d+(?=-|$)/)?.[0];
 return same(parts[0],p.board)&&!!id&&(id===p.postingId||id===p.alternatePostingId);
}
export const recipientGuard=(p:PortalRecipient,expression:string)=>`(()=>{if(!(${recipientDOM.toString()})(${JSON.stringify(p)}))return {blocked:'Mottakeren eller stillingen i portalvinduet er endret. Ingen nye opplysninger er delt.'};return ${expression};})()`;
