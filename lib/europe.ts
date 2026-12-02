import world from './world-countries.json';
import coverage from './world-coverage.json';
import catalogue from './europe-countries.json';import type {Profile} from './model';
export const europeanCountries=catalogue.slice().sort((a,b)=>a.name.localeCompare(b.name,'nb'));
const norm=(s:string)=>s.toLocaleLowerCase('nb').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ø/g,'o').replace(/æ/g,'ae').replace(/[^\p{L}\p{N}]/gu,'');
const aliases:Record<string,string>={hongkong:'HK',dnk:'DK',fin:'FI',isl:'IS',deu:'DE',deutschland:'DE',aut:'AT',che:'CH',lie:'LI',nld:'NL',bel:'BE',lux:'LU',fra:'FR',esp:'ES',prt:'PT',ita:'IT',grc:'GR',cyp:'CY',mlt:'MT',irl:'IE',gbr:'GB',pol:'PL',cze:'CZ',svk:'SK',hun:'HU',rou:'RO',bgr:'BG',hrv:'HR',svn:'SI',est:'EE',lva:'LV',ltu:'LT',alb:'AL',bih:'BA',srb:'RS',mne:'ME',mkd:'MK',xkx:'XK',mda:'MD',ukr:'UA',blr:'BY',rus:'RU',tur:'TR',geo:'GE',arm:'AM',aze:'AZ',and:'AD',mco:'MC',smr:'SM',vat:'VA',uk:'GB',greatbritain:'GB',czechrepublic:'CZ',russianfederation:'RU',turkiye:'TR',vaticancity:'VA',vatican:'VA',kosovorepublicof:'XK',republicofmoldova:'MD',macedonia:'MK',northernmacedonia:'MK',nor:'NO',swe:'SE'};
export const worldCountries=world.slice().sort((a,b)=>a.name.localeCompare(b.name,'nb'));
export const availableCountries=worldCountries.filter(c=>coverage.countries.some(v=>v.code===c.code&&v.observedBoards.length>0));
const countryIndex=new Map(worldCountries.flatMap(c=>[c.code,c.name,c.enName,c.alpha3].map(name=>[norm(name),c.code] as const)));
export function countryCode(value:string){const v=norm(value);return countryIndex.get(v)||aliases[v]||'';}
export function selectedCountryCodes(p:Profile){const chosen=p.preferences.geography.countries||[];if(chosen.includes('WORLD'))return availableCountries.map(c=>c.code);if(chosen.includes('EUROPE')||!chosen.length&&['Alle land','Hele Europa'].includes(p.preferences.geography.country))return europeanCountries.map(c=>c.code);return chosen.length?chosen:[countryCode(p.preferences.geography.country)||'NO'];}
export const countryLabel=(code:string)=>worldCountries.find(c=>c.code===code)?.name||code;
export function selectedCountryLabel(p:Profile){const chosen=selectedCountryCodes(p);return p.preferences.geography.countries.includes('WORLD')?'Hele verden':chosen.length===europeanCountries.length?'Hele Europa':chosen.map(countryLabel).join(', ');}
