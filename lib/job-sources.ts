import {searchRoles} from './roles';
import {geographyLabel} from './geography';
import type {Profile,Job} from './model';
export function canonicalJobUrl(value:string){
 try{const u=new URL(value);const h=u.hostname.toLowerCase();
 if((h==='finn.no'||h==='www.finn.no')&&u.pathname.startsWith('/job/')){const id=u.searchParams.get('finnkode')||u.pathname.match(/\/(\d+)\/?$/)?.[1];if(id)return `https://www.finn.no/job/ad/${id}`;}
 if((h==='linkedin.com'||h.endsWith('.linkedin.com'))&&u.pathname.startsWith('/jobs/view/')){const id=u.pathname.match(/(?:-|\/)(\d+)\/?$/)?.[1];if(id)return `https://www.linkedin.com/jobs/view/${id}/`;}
 u.hash='';for(const key of [...u.searchParams.keys()])if(/^(utm_|trk|trackingId|refId)/i.test(key))u.searchParams.delete(key);return u.href;
 }catch{return value;}
}
export function jobSource(value:string):Job['source']{try{const u=new URL(canonicalJobUrl(value));if(u.hostname==='www.finn.no'&&u.pathname.startsWith('/job/'))return 'finn';if(u.hostname==='www.linkedin.com'&&u.pathname.startsWith('/jobs/view/'))return 'linkedin';}catch{}return 'manual';}
export function externalSearch(p:Profile,source:'finn'|'linkedin',selectedRole?:string){
 const role=selectedRole||searchRoles(p)[0]||'';
 const g=p.preferences.geography;
 const place=g.mode==='radius'?geographyLabel(p).split(' · ')[0]:geographyLabel(p);
 const url=new URL(source==='finn'?'https://www.finn.no/job/search.html':'https://www.linkedin.com/jobs/search/');
 if(source==='finn'){if(role||place)url.searchParams.set('q',[role,place].filter(Boolean).join(' '));}
 else{if(role)url.searchParams.set('keywords',role);if(place)url.searchParams.set('location',place);}
 return url.href;
}
export const sourceLabel=(source:Job['source'])=>({nav:'NAV',finn:'FINN',linkedin:'LinkedIn',manual:'Egen annonse',jobtech:'Platsbanken',arbeitnow:'Arbeitnow',himalayas:'Himalayas',jobicy:'Jobicy',remotli:'Remotli',employer:'Arbeidsgiver',jooble:'Jooble'}[source]);
