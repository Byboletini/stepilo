import {availableCountries,countryCode,europeanCountries} from './europe';
import {plainText} from './job-match';
import type {Job} from './model';

const string = (value: unknown) => typeof value === 'string' ? value : '';

export function jobicyJob(raw: Record<string,unknown>): Job | null {
 const id=String(raw.id??'');
 const title=string(raw.jobTitle).slice(0,250);
 const company=string(raw.companyName).slice(0,250);
 const geo=string(raw.jobGeo).slice(0,250);
 const published=Date.parse(string(raw.pubDate));
 if (!/^\d{1,20}$/.test(id)||!title||!company||!Number.isFinite(published)) return null;
 const rawUrl=string(raw.url);
 let url: URL;
 try { url=new URL(rawUrl); } catch { return null; }
 if (url.origin!=='https://jobicy.com'||url.username||url.password||!url.pathname.startsWith('/jobs/')) return null;

 const countries=[...new Set(geo.split(/[,;]+/).flatMap(region=>{
  const name=region.trim();
  if (/^(Anywhere|Worldwide)$/i.test(name)) return availableCountries.map(item=>item.code);
  if (/^Europe$/i.test(name)) return europeanCountries.map(item=>item.code);
  const country=countryCode(name);
  return country?[country]:[];
 }))];
 if (!countries.length) return null;
 const description=plainText(string(raw.jobDescription).slice(0,16000)||string(raw.jobExcerpt)).slice(0,6500);
 if (description.length<30) return null;
 const types=Array.isArray(raw.jobType)?raw.jobType.filter(value=>typeof value==='string').join(', '):'';
 const expiry=Date.parse(string(raw.expiryDate));
 return {
  id,sourceId:id,source:'jobicy',title,company,location:geo,url:rawUrl,sourceUrl:rawUrl,remote:true,
  content:[description,types,'Arbeidssted: Hjemmekontor / remote'].filter(Boolean).join('\n\n'),
  workLocations:countries.map(country=>({country})),eligibleCountries:countries,
  createdAt:new Date(published).toISOString(),
  expires:new Date(Math.min(published+7*86400000,Number.isFinite(expiry)?expiry:Infinity)).toISOString(),
 };
}
