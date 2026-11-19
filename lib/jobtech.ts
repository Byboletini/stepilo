import {countryCode,countryLabel} from './europe';
import {HttpError} from './server';
import type {Job} from './model';
const record=(v:unknown)=>v&&typeof v==='object'?v as Record<string,unknown>:{};
const text=(v:unknown,n=250)=>typeof v==='string'?v.slice(0,n):'';
function safeUrl(v:unknown){try{const u=new URL(String(v));return u.protocol==='https:'&&!u.username&&!u.password?u.href:'';}catch{return '';}}
function date(v:unknown){const value=Date.parse(String(v));return Number.isFinite(value)?new Date(value).toISOString():undefined;}
export function jobtechJob(raw:Record<string,unknown>):Job|null{
 const id=text(raw.id,100),address=record(raw.workplace_address),employer=record(raw.employer),description=record(raw.description),details=record(raw.application_details);
 // Numeric Jobtech country codes are taxonomy IDs, not ISO codes. The explicit
 // country name is authoritative; unknown countries must never default to Sweden.
 const country=countryCode(text(address.country))||countryCode(text(address.country_code));
 const url=safeUrl(details.url)||safeUrl(raw.webpage_url);
 const content=[text(description.text,19000),text(record(raw.working_hours_type).label),text(record(raw.employment_type).label)].filter(Boolean).join('\n\n');
 if(!id||!url||!country||content.length<30)return null;
 return {id,sourceId:id,source:'jobtech',title:text(raw.headline),company:text(employer.name)||'Ikke oppgitt',location:[address.city,address.municipality,address.region].filter(Boolean).join(', ').slice(0,250)||countryLabel(country),content:content.slice(0,20000),url,sourceUrl:safeUrl(raw.webpage_url),createdAt:date(raw.publication_date)||new Date().toISOString(),expires:date(raw.application_deadline),workLocations:[{country,city:text(address.city),municipality:text(address.municipality),county:text(address.region)}]};
}
export function jobtechPage(raw:Record<string,unknown>,offset:number){
 if(!Array.isArray(raw.hits)||raw.hits.length>100)throw new HttpError(502,'Platsbanken svarte i et ukjent sideformat. Fremdriften er beholdt.');
 const rows=raw.hits as Record<string,unknown>[];
 const value=typeof raw.total==='number'?raw.total:record(raw.total).value;
 const total=typeof value==='number'&&Number.isFinite(value)?value:undefined;
 if(!rows.length&&total!==undefined&&total>offset)throw new HttpError(502,'Platsbanken ga en tom side før siste resultat. Fremdriften er beholdt.');
 const more=total===undefined?rows.length===100:offset+rows.length<total;
 const limitReached=more&&offset>=2000;
 return {jobs:rows.map(jobtechJob).filter((j):j is Job=>!!j).filter(j=>!j.expires||Date.parse(j.expires)>Date.now()),...(more&&!limitReached?{nextOffset:Math.min(2000,offset+rows.length)}:{}),...(limitReached?{limitReached:true,warning:'Platsbanken begrenser søket til de første 2100 annonsene. Avgrens søkeordene for å dekke resten.'}:{})};
}
