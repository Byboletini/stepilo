import type {Job,Profile} from './model';
import {countryCode,selectedCountryCodes} from './europe';
import {plainText} from './job-match';
import registry from './employer-registry.json';
export type EmployerBoard={provider:'smartrecruiters'|'ashby'|'greenhouse'|'recruitee'|'lever'|'personio'|'teamtailor';board:string;name:string;countries:string[];careerUrl:string;region?:'eu';feedFormat?:'xml';scope?:'international'|'regional';sectors?:string[];verifiedAt?:string;sampleTotal?:number;observedCountries?:string[];};
export const employerBoards:EmployerBoard[]=registry as EmployerBoard[];
const rec=(v:unknown)=>v&&typeof v==='object'?v as Record<string,unknown>:{};
const str=(v:unknown,n=250)=>typeof v==='string'?v.slice(0,n):'';
const https=(v:unknown)=>{try{const u=new URL(String(v));return u.protocol==='https:'&&!u.port&&!u.username&&!u.password?u.href:'';}catch{return '';}};
const timestamp=(v:unknown)=>{const n=Date.parse(String(v));return Number.isFinite(n)?new Date(n).toISOString():undefined;};
export function employerBoardFromUrl(value:string):EmployerBoard|null{
 try{const u=new URL(value);if(!https(u.href))return null;const curated=employerBoards.find(b=>new URL(b.careerUrl).origin===u.origin&&['personio','teamtailor','recruitee'].includes(b.provider));if(curated)return {...curated};let provider:EmployerBoard['provider'],board='';const parts=u.pathname.split('/').filter(Boolean);
 // Employer sites usually embed the system (script/iframe/widget) instead of linking
 // to the hosted board, so embed and API addresses identify the board as well.
 let host=u.hostname;
 if(['jobs.smartrecruiters.com','careers.smartrecruiters.com'].includes(u.hostname)){provider='smartrecruiters';board=parts[0]||'';host='jobs.smartrecruiters.com';}
 else if(u.hostname==='api.smartrecruiters.com'&&parts[0]==='v1'&&parts[1]==='companies'){provider='smartrecruiters';board=parts[2]||'';host='jobs.smartrecruiters.com';}
 else if(['jobs.lever.co','jobs.eu.lever.co'].includes(u.hostname)){provider='lever';board=parts[0]||'';}
 else if(['api.lever.co','api.eu.lever.co'].includes(u.hostname)&&parts[0]==='v0'&&parts[1]==='postings'){provider='lever';board=parts[2]||'';host=u.hostname==='api.eu.lever.co'?'jobs.eu.lever.co':'jobs.lever.co';}
 else if(u.hostname==='jobs.ashbyhq.com'){provider='ashby';board=parts[0]||'';}
 else if(u.hostname==='api.ashbyhq.com'&&parts[0]==='posting-api'&&parts[1]==='job-board'){provider='ashby';board=parts[2]||'';host='jobs.ashbyhq.com';}
 else if(['boards.greenhouse.io','job-boards.greenhouse.io','job-boards.eu.greenhouse.io','boards.eu.greenhouse.io'].includes(u.hostname)){provider='greenhouse';board=parts[0]==='embed'?u.searchParams.get('for')||'':parts[0]||'';host='job-boards.greenhouse.io';}
 else if(u.hostname==='boards-api.greenhouse.io'&&parts[0]==='v1'&&parts[1]==='boards'){provider='greenhouse';board=parts[2]||'';host='job-boards.greenhouse.io';}
 else if(/^[-a-z0-9]+\.recruitee\.com$/i.test(u.hostname)){provider='recruitee';board=u.hostname.split('.')[0];}
 else if(/^[-a-z0-9]+\.jobs\.personio\.(com|de)$/i.test(u.hostname)){return {provider:'personio',board:u.hostname,name:u.hostname.split('.')[0],countries:[],scope:'international',careerUrl:u.origin,feedFormat:'xml'};}
 else if(/^[-a-z0-9]+\.teamtailor\.com$/i.test(u.hostname)&&!['www','app','support','docs','api','accounts','assets'].includes(u.hostname.split('.')[0])){return {provider:'teamtailor',board:u.hostname,name:u.hostname.split('.')[0],countries:[],scope:'international',careerUrl:u.origin,feedFormat:'xml'};}
 else return null;
 if(!/^[a-zA-Z0-9_-]{1,100}$/.test(board))return null;
 return {provider,board,...(host==='jobs.eu.lever.co'?{region:'eu' as const}:{}),name:board,countries:[],scope:'international',careerUrl:'https://'+host+'/'+(provider==='recruitee'?'':board)};
 }catch{return null;}
}
export const employerBoardKey=(board:EmployerBoard)=>board.provider+':'+(board.region==='eu'?'eu:':'')+board.board.toLowerCase();
export function boardFromJob(job:Job):EmployerBoard|null{
 const board=employerBoardFromUrl(job.applicationUrl||job.url);if(!board)return null;
 const countries=[...new Set((job.workLocations||[]).map(l=>countryCode(l.country||'')).filter(Boolean))];if(!countries.length)return null;
 return {...board,scope:undefined,name:job.company,countries};
}
export function selectedBoards(profile:Profile,jobs:Job[],saved:EmployerBoard[]=[]){const countries=selectedCountryCodes(profile);const boards=new Map<string,EmployerBoard>();for(const b of [...employerBoards,...saved,...jobs.map(boardFromJob).filter((b):b is EmployerBoard=>!!b)]){const key=employerBoardKey(b);const old=boards.get(key);const next=old?{...b,...old,countries:[...new Set([...old.countries,...b.countries])]}:b;if(next.scope==='international'||next.countries.some(c=>countries.includes(c)))boards.set(key,next);}const personal=new Set(saved.map(employerBoardKey)),discovered=[...boards.values()];
 const coverage=new Map(countries.map(code=>[code,discovered.filter(board=>board.countries.includes(code)).length]));
 const relevance=(board:EmployerBoard)=>board.countries.reduce((total,code)=>total+1/(coverage.get(code)||Infinity),0);
 return discovered.sort((a,b)=>Number(personal.has(employerBoardKey(b)))-Number(personal.has(employerBoardKey(a)))||(countries.length>=5?relevance(b)-relevance(a):0));}
export const employerUsesXml=(board:EmployerBoard)=>board.provider==='personio'||board.provider==='teamtailor'||board.provider==='recruitee'&&board.feedFormat==='xml';
export function employerOrigin(board:EmployerBoard){
 const native=board.provider==='personio'?/^[-a-z0-9]+\.jobs\.personio\.(com|de)$/:board.provider==='teamtailor'?/^[-a-z0-9]+\.teamtailor\.com$/:null;
 if(native?.test(board.board))return 'https://'+board.board;
 if(board.provider==='recruitee'&&/^[a-zA-Z0-9_-]{1,100}$/.test(board.board))return 'https://'+board.board+'.recruitee.com';
 const curated=employerBoards.find(b=>b.provider===board.provider&&b.board===board.board);if(curated&&['teamtailor','recruitee'].includes(board.provider))return new URL(curated.careerUrl).origin;
 throw new Error('Unverified employer origin');
}
export function employerFeed(board:EmployerBoard){switch(board.provider){case 'smartrecruiters':return {url:new URL('https://api.smartrecruiters.com/v1/companies/'+board.board+'/postings?limit=100'),field:'content'};case 'ashby':return {url:new URL('https://api.ashbyhq.com/posting-api/job-board/'+board.board),field:'jobs'};case 'greenhouse':return {url:new URL('https://boards-api.greenhouse.io/v1/boards/'+board.board+'/jobs'),field:'jobs'};case 'lever':return {url:new URL('https://'+(board.region==='eu'?'api.eu.lever.co':'api.lever.co')+'/v0/postings/'+board.board+'?mode=json&limit=50'),field:'postings'};case 'personio':return {url:new URL(employerOrigin(board)+'/xml?language=en'),field:'positions'};case 'teamtailor':return {url:new URL(employerOrigin(board)+'/jobs.rss?per_page=50'),field:'items'};case 'recruitee':return {url:new URL(employerOrigin(board)+(employerUsesXml(board)?'/api/feeds/offers.xml':'/api/offers/')),field:'offers'};}}
export function employerCountryLocations(raw:Record<string,unknown>){
 const values=[str(rec(raw.location).name),...(Array.isArray(raw.offices)?raw.offices.flatMap(v=>[str(rec(v).location),str(rec(v).name)]):[])];
 return values.flatMap(value=>value.split(/[,;\n]/).map(v=>v.trim().replace(/ locations$/i,'')).filter(v=>v.length>3||['UK','USA','UAE'].includes(v)).map(countryCode).filter(Boolean).map(country=>({country})));
}
export function employerJob(board:EmployerBoard,raw:Record<string,unknown>):Job|null{
 if(raw.openApplication===true)return null;
 let id='',title='',url='',apply='',content='',created='',location='',remote=false;let workLocations:NonNullable<Job['workLocations']>=[];
 if(board.provider==='smartrecruiters'){
  if(raw.visibility&&raw.visibility!=='PUBLIC')return null;id=str(String(raw.id||''),100);if(!/^\d+$/.test(id))return null;const l=rec(raw.location);const code=countryCode(str(l.country));if(!code)return null;
  title=str(raw.name);url=https(raw.postingUrl)||'https://jobs.smartrecruiters.com/'+board.board+'/'+id;apply=https(raw.applyUrl)||url;location=[l.city,code].filter(Boolean).join(', ');workLocations=[{country:code,city:str(l.city),county:str(l.region)}];remote=l.remote===true;
  const sections=rec(rec(raw.jobAd).sections);content=Object.values(sections).map(v=>plainText(str(rec(v).text,20000))).filter(Boolean).join('\n\n');content+='\n\n'+str(rec(raw.typeOfEmployment).label)+(Array.isArray(raw.customField)?raw.customField.filter(v=>/schedule|working|employment|arbeitszeit|pensum/i.test(str(rec(v).fieldLabel))).map(v=>str(rec(v).valueLabel)).join(' '):'')+(l.hybrid?'\nHybrid':'')+(remote?'\nRemote':'');created=timestamp(raw.releasedDate)||'';
 }else if(board.provider==='ashby'){
  if(raw.isListed!==true)return null;url=https(raw.jobUrl);apply=https(raw.applyUrl)||url;id=url;title=str(raw.title);content=plainText(str(raw.descriptionPlain,19000)||str(raw.descriptionHtml,24000));created=timestamp(raw.publishedAt)||'';remote=raw.workplaceType==='Remote'||!raw.workplaceType&&raw.isRemote===true;const primary=rec(rec(raw.address).postalAddress);const addresses=[primary,...(Array.isArray(raw.secondaryLocations)?raw.secondaryLocations.map(v=>rec(rec(v).address)):[])];workLocations=addresses.flatMap(a=>{const c=countryCode(str(a.addressCountry));return c?[{country:c,city:str(a.addressLocality),county:str(a.addressRegion)}]:[];});location=str(raw.location);content+='\n\n'+({FullTime:'Full-time',PartTime:'Part-time'}[str(raw.employmentType)]||str(raw.employmentType))+'\n'+(remote?'Remote':str(raw.workplaceType));
 }else if(board.provider==='greenhouse'){
  if(raw.internal_job_id===null)return null;id=str(String(raw.id||''),100);title=str(raw.title);url=https(raw.absolute_url);apply=url;content=plainText(plainText(str(raw.content,24000)));location=str(rec(raw.location).name);workLocations=employerCountryLocations(raw);created=timestamp(raw.first_published)||timestamp(raw.updated_at)||'';
 }else if(board.provider==='lever'){
  id=str(raw.id,100);title=str(raw.text);url=https(raw.hostedUrl);apply=https(raw.applyUrl)||url;
  const c=countryCode(str(raw.country)),cat=rec(raw.categories);if(c)workLocations=[{country:c,city:str(cat.location)}];
  location=str(cat.location);remote=raw.workplaceType==='remote';
  content=[plainText(str(raw.descriptionPlain,18000)||str(raw.description,22000)),...(Array.isArray(raw.lists)?raw.lists.map(v=>plainText(str(rec(v).content,5000))):[]),str(raw.additionalPlain,3000),str(cat.commitment),raw.workplaceType==='hybrid'?'Hybrid':remote?'Remote':''].filter(Boolean).join('\n\n');
  created=typeof raw.createdAt==='number'?new Date(raw.createdAt).toISOString():'';
 }else if(board.provider==='personio'){
  id=str(String(raw.id||''),100);title=str(raw.title);if(!/^\d+$/.test(id))return null;url=employerOrigin(board)+'/job/'+id+'?language=en';apply=url;content=plainText(str(raw.description,24000))+'\n\n'+str(raw.employment_type);created=timestamp(raw.created_at)||'';
  const offices=Array.isArray(raw.offices)?raw.offices.filter((v):v is string=>typeof v==='string'):[];location=offices.join('; ');workLocations=offices.flatMap(office=>{const code=countryCode(office)||countryCode(office.split(/\s*-\s+/)[0]);return code?[{country:code,city:office.split(/\s*-\s+/).slice(1).join(' - ')}]:[];});
 }else{
  if(raw.status&&raw.status!=='published')return null;id=str(String(raw.id||''),1000);title=str(raw.title);url=https(raw.careers_url)||https(raw.url);if(employerUsesXml(board)&&(!url||new URL(url).origin!==employerOrigin(board)))return null;apply=url;content=plainText(str(raw.description,24000));const c=countryCode(str(raw.country));workLocations=c?[{country:c,city:str(raw.city)}]:[];
  if(Array.isArray(raw.locations))workLocations.push(...raw.locations.flatMap(v=>{const l=rec(v),code=countryCode(str(l.country));return code?[{country:code,city:str(l.city)}]:[];}));location=workLocations.map(l=>[l.city,l.country].filter(Boolean).join(', ')).join('; ');created=timestamp(raw.published_at)||timestamp(raw.created_at)||'';remote=raw.remote===true;content+='\n\n'+str(raw.employment_type);
 }
 workLocations=[...new Map(workLocations.map(l=>[JSON.stringify(l),l])).values()];const expires=timestamp(raw.application_deadline)||timestamp(raw.expiresAt)||timestamp(raw.close_at);if(!id||!title||!url||!workLocations.length||content.trim().length<30||expires&&Date.parse(expires)<Date.now())return null;
 return {id,source:'employer',sourceId:board.provider+':'+board.board+':'+id,title,company:str(rec(raw.company).name)||board.name,url,applicationUrl:apply,sourceUrl:url,content:content.slice(0,20000),location,remote,workLocations,createdAt:created||new Date().toISOString(),expires};
}
