import {parse} from 'parse5';
import {portalLanguage} from './portal-language';
import {portalUrl,supportsGuestPortal} from './portal-host';
import {careerUrl} from './career-fetch';
import {countryCode} from './europe';
import {plainText} from './job-match';
import {employerBoardFromUrl,employerBoardKey,type EmployerBoard} from './employer-sources';
import {parseEmployerXml} from './employer-xml';
import type {Job} from './model';
type HtmlNode={tagName?:string;nodeName?:string;attrs?:{name:string;value:string}[];value?:string;childNodes?:HtmlNode[]};
const rec=(v:unknown)=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{};
const str=(v:unknown,n=250)=>typeof v==='string'?v.slice(0,n).trim():'';
const array=(v:unknown)=>Array.isArray(v)?v:v?[v]:[];
const date=(v:unknown)=>{const n=Date.parse(String(v));return Number.isFinite(n)?new Date(n).toISOString():undefined;};
const careers=/career|karriere|karriär|karriar|ledige|lediga|stellen|vacanc|vacatures|job.?hos|join.?us|work.?with|working.?at|jobs|emploi|recrut|recruit|trabaj|travaill|oportunidad|人才|招聘|加入|採用|채용/i;
const unsafeLink=/\.(pdf|docx?|png|jpe?g|svg|gif|zip|mp4)(?:$|\?)/i;
const attributes=(node:HtmlNode)=>Object.fromEntries((node.attrs||[]).map(a=>[a.name,a.value]));
const text=(node:HtmlNode):string=>['script','style','template'].includes(node.tagName||'')?'':(node.value||'')+(node.childNodes||[]).map(text).join(' ');
const isJobPosting=(type:unknown)=>type==='JobPosting'||type==='https://schema.org/JobPosting'||type==='http://schema.org/JobPosting';

function microdataProperties(scope:HtmlNode){
 const props:Record<string,unknown[]>=Object.create(null);
 const pending=[...(scope.childNodes||[])].reverse();
 while(pending.length){
  const node=pending.pop()!,attrs=attributes(node);
  if('itemprop' in attrs){
   const value='itemscope' in attrs?microdataProperties(node):attrs.content??attrs.datetime??attrs.href??text(node).trim();
   for(const prop of attrs.itemprop.split(/\s+/))if(prop)(props[prop]??=[]).push(value);
  }else if(!('itemscope' in attrs)){
   pending.push(...(node.childNodes||[]).slice().reverse());
  }
 }
 return props;
}

function microdataAddress(value:unknown){
 const props=rec(value);
 const country=array(props.addressCountry)[0],city=array(props.addressLocality)[0];
 // Some career sites publish "city, country, postcode" in the address field.
 // A two-letter suffix in a street address could be a state or province.
 const parts=str(array(props.streetAddress)[0]).split(',').map(v=>v.trim());
 if(parts.length>=2&&/^\d[\d -]*$/.test(parts.at(-1)!))parts.pop();
 const last=parts.length>=2?parts.at(-1)!:'';
 const addressCountry=(typeof country==='string'?country:array(rec(country).name)[0])??(last.length>2?last:'');
 return {addressCountry,addressLocality:city??(addressCountry&&parts.length===2?parts[0]:undefined),addressRegion:array(props.addressRegion)[0]};
}

function microdataPosting(node:HtmlNode){
 const props=microdataProperties(node),organization=props.hiringOrganization?.[0];
 return {
  '@type':'JobPosting',title:props.title?.[0],description:props.description?.[0],url:props.url?.[0],
  datePosted:props.datePosted?.[0],validThrough:props.validThrough?.[0],employmentType:props.employmentType,
  hiringOrganization:{name:typeof organization==='string'?organization:array(rec(organization).name)[0]},
  jobLocation:props.jobLocation?.flatMap(place=>array(rec(place).address).map(address=>({address:microdataAddress(address)}))),
  jobLocationType:props.jobLocationType,
 };
}

export function structuredCareerJob(value:unknown,pageUrl:string,fallbackName:string):Job|null{
 const v=rec(value);if(!array(v['@type']).some(isJobPosting))return null;
 const url=careerUrl(str(v.url,2000)||pageUrl,pageUrl);if(!url||new URL(url).origin!==new URL(pageUrl).origin)return null;
 const title=str(v.title),content=plainText(str(v.description,24000))+'\n\n'+array(v.employmentType).map(String).join(', '),expires=date(v.validThrough);if(!title||content.trim().length<30||expires&&Date.parse(expires)<Date.now()||/\b(open|unsolicited|spontaneous) applications?\b|initiativbewerbung/i.test(title))return null;
 const locations=array(v.jobLocation).flatMap(l=>{const a=rec(rec(l).address),raw=a.addressCountry,country=countryCode(typeof raw==='string'?raw:str(rec(raw).name)||str(rec(raw).identifier));return country?[{country,city:str(a.addressLocality),county:str(a.addressRegion)}]:[];});
 const remote=array(v.jobLocationType).some(t=>String(t).toUpperCase()==='TELECOMMUTE');const eligible=remote?array(v.applicantLocationRequirements).map(l=>countryCode(typeof l==='string'?l:str(rec(l).name)||str(rec(l).identifier))).filter(Boolean):[];
 if(remote&&!eligible.length&&!locations.length||!remote&&!locations.length)return null;
 const workLocations=locations.length?locations:eligible.map(country=>({country}));const company=str(rec(v.hiringOrganization).name)||fallbackName;
 return {id:url,source:'employer',sourceId:'career:'+url,sourceCheckedAt:new Date().toISOString(),title,company,url,sourceUrl:pageUrl,applicationUrl:url,content:content.slice(0,20000),createdAt:date(v.datePosted)||new Date().toISOString(),expires,remote,...(remote&&eligible.length?{eligibleCountries:eligible}:{}),workLocations,location:workLocations.map(l=>['city'in l?l.city:'',l.country].filter(Boolean).join(', ')).join('; ').slice(0,250)};
}
export function parseCareerHtml(html:string,pageUrl:string,employerName:string){
 if(html.length>1_500_000)throw new Error('Page limit');const document=parse(html) as unknown as HtmlNode,stack=[document];let nodes=0;const anchors:{url:string;text:string;rel:string}[]=[],rawJobs:unknown[]=[],postingScopes:HtmlNode[]=[],boards:EmployerBoard[]=[];let teamtailor=false;const applyTargets=new Set<string>();const applyWord=portalLanguage().apply;
 while(stack.length){const node=stack.pop()!;if(++nodes>40000)throw new Error('Page structure limit');stack.push(...(node.childNodes||[]));const attrs=attributes(node);
  if(node.tagName==='script'&&attrs.type?.split(';')[0].trim().toLowerCase()==='application/ld+json'){try{const json=JSON.parse((node.childNodes||[]).map(n=>n.value||'').join(''));const pending=[json];let visited=0;while(pending.length){const v=pending.pop();if(++visited>5000)throw new Error('JSON structure limit');if(Array.isArray(v)){pending.push(...v);continue;}if(!v||typeof v!=='object')continue;if(array(v['@type']).some(isJobPosting))rawJobs.push(v);for(const key of ['@graph','mainEntity','itemListElement','item'])if(v[key])pending.push(v[key]);}}catch{}}
  if('itemscope' in attrs&&attrs.itemtype?.split(/\s+/).some(isJobPosting)&&postingScopes.length<100)postingScopes.push(node);
  if(['a','iframe','link'].includes(node.tagName||'')){const raw=attrs.href||attrs.src;
   if(node.tagName==='a'&&attrs.href&&applyWord.test(text(node).trim().replace(/\s+/g,' '))){
    try{
     const target=portalUrl(new URL(attrs.href,pageUrl).href);
     if(target&&supportsGuestPortal(target.href)&&![...target.searchParams.keys()].some(key=>/token|session|password|secret|email/i.test(key)))applyTargets.add(target.href);
    }catch{}
   }
   const url=raw?careerUrl(raw,pageUrl):null;if(!url)continue;const label=text(node).trim().slice(0,180)+' '+(attrs.title||'');if(/(^|\.)teamtailor\.com$/.test(new URL(url).hostname))teamtailor=true;if(['www.teamtailor.com','teamtailor.com'].includes(new URL(url).hostname))continue;const board=employerBoardFromUrl(url);if(board)boards.push({...board,name:employerName});
   if(node.tagName==='a'&&!unsafeLink.test(url)&&!/(^|\.)(linkedin\.com|facebook\.com|instagram\.com|twitter\.com|x\.com|youtube\.com|tiktok\.com|whatsapp\.com)$/.test(new URL(url).hostname))anchors.push({url,text:label,rel:attrs.rel||''});
  }
  // Embedded job boards (Greenhouse, Lever, Ashby, SmartRecruiters widgets) load from a script.
  if(node.tagName==='script'&&attrs.src){try{const board=employerBoardFromUrl(new URL(attrs.src,pageUrl).href);if(board)boards.push({...board,name:employerName});}catch{}}
  if(node.tagName==='meta'&&attrs.name==='generator'&&/teamtailor/i.test(attrs.content||''))teamtailor=true;
 }
 const priority=(a:{url:string;text:string})=>(employerBoardFromUrl(a.url)?100:0)+(/^(jobs|careers|karriar|karriere)\./i.test(new URL(a.url).hostname)?70:0)+(/recruitment portal|all job|open positions|ledig[a-e] (jobb|tjänst)|offene stellen|stellenangebote|vacancies/i.test(a.text)?60:0)+(/\/(jobs|stellenangebote|vacancies)\/?$/.test(new URL(a.url).pathname)?40:0)-(/student|graduate|benefit|contact|kontak|culture|kultur|stories|berattelser|förmåner|formaner|engagement/i.test(a.url+' '+a.text)?50:0);
 const careerLinks=anchors.filter(a=>careers.test(a.text+' '+new URL(a.url).pathname)).sort((a,b)=>priority(b)-priority(a)).map(a=>a.url);
 const jobDetails=/\/(jobs?|stellenangebote?|vacancies|vacatures|positions?|offres|o|ledig[a-e])\/[^/?]+/i;
 const sameOriginLinks=anchors.filter(a=>new URL(a.url).origin===new URL(pageUrl).origin&&a.url!==pageUrl);
 const detailLinks=sameOriginLinks.filter(a=>jobDetails.test(new URL(a.url).pathname)).map(a=>a.url);
 const paginationLinks=sameOriginLinks.filter(a=>/\bnext\b|nächste|weiter|nästa|suivant|neste/i.test(a.text+' '+a.rel)).map(a=>a.url);
 const jobLinks=[...detailLinks,...paginationLinks];
 const rss=teamtailor?new URL('/jobs.rss?per_page=50&offset=0',pageUrl).href:undefined;
 const jobs:Job[]=[];
 const seen=new Set<string>();
 for(const value of [...rawJobs,...postingScopes.map(microdataPosting)]){
  const job=structuredCareerJob(value,pageUrl,employerName);
  if(job&&!seen.has(job.url)){jobs.push(job);seen.add(job.url);}
 }
 if(jobs.length===1&&jobs[0].url===pageUrl&&applyTargets.size===1)jobs[0].applicationUrl=[...applyTargets][0];
 return {jobs,careerLinks:[...new Set(careerLinks)].slice(0,15),jobLinks:[...new Set(jobLinks)].slice(0,100),boards:[...new Map(boards.map(b=>[employerBoardKey(b),b])).values()].slice(0,8),rss};
}
export function parseCareerRss(xml:string,pageUrl:string,name:string){
 const board:EmployerBoard={provider:'teamtailor',board:new URL(pageUrl).hostname,name,countries:[],careerUrl:new URL(pageUrl).origin};const rows=parseEmployerXml(board,xml);
 const jobs=rows.map(r=>structuredCareerJob({'@type':'JobPosting',title:r.title,url:r.url,description:r.description,datePosted:r.created_at,jobLocation:array(r.locations).map(l=>({'@type':'Place',address:{addressCountry:rec(l).country,addressLocality:rec(l).city}})),...(r.remote?{jobLocationType:'TELECOMMUTE'}:{})},pageUrl,name)).filter((j):j is Job=>!!j);
 const offset=Number(new URL(pageUrl).searchParams.get('offset')||0),next=new URL(pageUrl);next.searchParams.set('offset',String(offset+50));return {jobs,next:rows.length===50?next.href:undefined};
}
