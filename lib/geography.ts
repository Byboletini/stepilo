import {availableCountries as europeanCountries,countryCode,selectedCountryCodes,selectedCountryLabel} from './europe';
import municipalities from './norway-geography.json';
import type {Profile,Job} from './model';
export {municipalities};
export const counties=Array.from(new Map(municipalities.map(m=>[m.countyId,{id:m.countyId,name:m.county}])).values()).sort((a,b)=>a.name.localeCompare(b.name,'nb'));
export const countryOptions=[...europeanCountries.map(c=>c.name),'Hele verden','Hele Europa','Alle land'];
const norm=(s:string)=>s.toLocaleLowerCase('nb').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ø/g,'o').replace(/æ/g,'ae').trim();
const countryNames:Record<string,string>={no:'norge',nor:'norge',norway:'norge',norge:'norge',se:'sverige',swe:'sverige',sweden:'sverige',sverige:'sverige',dk:'danmark',denmark:'danmark',danmark:'danmark',fi:'finland',finland:'finland',is:'island',iceland:'island',island:'island',de:'tyskland',germany:'tyskland',tyskland:'tyskland',ch:'sveits',switzerland:'sveits',sveits:'sveits',gb:'storbritannia',uk:'storbritannia',unitedkingdom:'storbritannia',storbritannia:'storbritannia'};
function country(s:string){const code=countryCode(s);return code?code.toLowerCase():countryNames[norm(s).replace(/\s/g,'')]||norm(s);}
export function distanceKm(a:{lat:number;lon:number},b:{lat:number;lon:number}){const rad=(n:number)=>n*Math.PI/180;const x=Math.sin(rad(b.lat-a.lat)/2)**2+Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(rad(b.lon-a.lon)/2)**2;return 6371*2*Math.asin(Math.sqrt(Math.min(1,x)));}
const municipalitiesByLocation=municipalities.map(place=>({place,name:norm(place.name),county:norm(place.county)}));
function locations(job:Pick<Job,'location'|'workLocations'>){
 const fallback=job.location.split(/[,;\n]/).map(norm).filter(Boolean);const explicit=job.workLocations||[];
 const resolve=(names:string[],county?:string)=>{
  const countyName=county&&norm(county);
  const matches=municipalitiesByLocation.filter(m=>(names.includes(m.name)||names.includes(m.place.id))&&(!county||(m.county===countyName||m.place.countyId===county)));
  return matches.filter(m=>matches.filter(v=>v.name===m.name).length===1).map(m=>m.place);
 };
 const structured=explicit.flatMap(v=>(v.country&&country(v.country)!=='no')?[]:resolve([norm(v.municipality||''),norm(v.city||'')],v.county));
 const fallbackCounty=counties.find(c=>fallback.includes(norm(c.name))||fallback.includes(c.id));
 const inferred=explicit.length?structured:resolve(fallback,fallbackCounty?.id);
 return {fallback,inferred,explicit};
}
export function geographyReason(p:Profile,job:Pick<Job,'location'|'workLocations'|'remote'>):string|null{
 const g=p.preferences.geography;const l=locations(job);
 const chosen=selectedCountryCodes(p);const countryMatches=(name:string)=>chosen.includes(countryCode(name));
 const explicitCountries=l.explicit.map(v=>v.country).filter((v):v is string=>!!v);
 if(g.country!=='Alle land'||g.countries.length){
  const recognized=l.fallback.some(countryMatches)||l.inferred.length>0&&chosen.includes('NO')||counties.some(c=>l.fallback.includes(norm(c.name)))&&chosen.includes('NO');
  if(explicitCountries.length?!explicitCountries.some(countryMatches):!recognized)return null;
 }
 if(g.mode==='areas'){
  if(!g.counties.length&&!g.municipalities.length)return null;
  const matching=l.explicit.filter(v=>g.country==='Alle land'||!v.country||countryMatches(v.country));
  const found=l.inferred.find(m=>g.municipalities.includes(m.id));
  if(found)return `Kommune: ${found.name}`;
  const selectedCounty=counties.find(c=>g.counties.includes(c.id)&&(l.fallback.includes(norm(c.name))||l.inferred.some(m=>m.countyId===c.id)||matching.some(v=>norm(v.county||'')===norm(c.name)||v.county===c.id||municipalities.some(m=>m.countyId===c.id&&norm(v.municipality||'')===norm(m.name)))));
  return selectedCounty?`Fylke: ${selectedCounty.name}`:null;
 }
 if(g.mode==='radius'){
  const center=municipalities.find(m=>m.id===g.center);if(!center)return null;
  // Use the same municipality reference points for origin and destination. This is an approximate area filter, not a commuting estimate.
  const candidates=l.inferred;
  if(!candidates.length)return null;const km=Math.min(...candidates.map(m=>distanceKm(center,m)));return km<=g.radiusKm?`Omtrent ${Math.round(km)} km fra ${center.name} (kommunepunkt)`:null;
 }
 if(job.remote)return `Fjernarbeid tilgjengelig fra ${selectedCountryLabel(p)}`;
 const terms=p.preferences.locations.split(/[,;\n]/).map(s=>s.trim()).filter(Boolean);
 if(terms.length){
  const exact=terms.find(t=>l.fallback.some(v=>v===norm(t))||l.explicit.some(v=>[v.city,v.municipality,v.county].some(x=>norm(x||'')===norm(t))));
  // Free-text location lists can also be entered as "Oslo Stockholm Zurich".
  // Match full place names on word boundaries, never substrings (Oslofjord).
  const words=(s:string)=>norm(s).replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const input=' '+words(p.preferences.locations)+' ';
  const candidates=[...l.fallback,...l.explicit.flatMap(v=>[v.city,v.municipality,v.county].filter((x):x is string=>!!x))];
  const found=exact||candidates.find(v=>{const place=words(v);return place.length>=3&&!countryCode(v)&&input.includes(' '+place+' ');});
  return found?`Sted: ${found}`:null;
 }
 return `Geografi: ${selectedCountryLabel(p)}`;
}
export function geographyLabel(p:Profile){const g=p.preferences.geography;if(g.mode==='radius'){const center=municipalities.find(m=>m.id===g.center);return center?`${center.name} · ca. ${g.radiusKm} km`:'Velg sentrum for området';}if(g.mode==='areas')return [...counties.filter(c=>g.counties.includes(c.id)).map(c=>c.name),...municipalities.filter(m=>g.municipalities.includes(m.id)).map(m=>m.name)].join(', ')||'Velg fylker eller kommuner';return p.preferences.locations||selectedCountryLabel(p);}
