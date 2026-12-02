import type {Profile} from './model';
import {translate,type Locale} from './i18n';
const englishWords=/\b(?:the|and|with|from|during|into|across|work|working|skills|training|experience|present|currently|supported|processed|reviewed|prepare|assess|responsible|bachelor)\b/gi;
const norwegianWords=/(?<!\p{L})(?:og|med|fra|til|som|ved|arbeid|jobber|ferdigheter|opplæring|erfaring|nå|støttet|behandlet|vurderte|utarbeider|ansvarlig|utdanning)(?!\p{L})/giu;

export function cvLanguage(profile:Profile,fallback:Locale):Locale{
 if(profile.cvLanguage)return profile.cvLanguage;
 const text=[profile.headline,profile.summary,...profile.experience.map(entry=>entry.description),...profile.education.map(entry=>entry.description)].join(' ');
 const en=new Set(text.toLowerCase().match(englishWords)).size;
 const nb=new Set(text.toLowerCase().match(norwegianWords)).size;
 if(en>=4&&en>nb*2)return 'en';
 if(nb>=4&&nb>en*2)return 'nb';
 return fallback;
}
export function localizedProfileText(p:Profile,locale:Locale){const t=(text:string)=>translate(locale,text).toLocaleUpperCase(locale);return [p.name,p.headline,[p.email,p.phone,p.location].filter(Boolean).join(' · '),p.summary&&t('Profil')+'\n'+p.summary,p.experience.length&&t('Arbeidserfaring')+'\n'+p.experience.map(e=>`${e.title} | ${e.organization}\n${e.period}\n${e.description}`).join('\n\n'),p.education.length&&t('Utdanning')+'\n'+p.education.map(e=>`${e.title} | ${e.organization}\n${e.period}\n${e.description}`).join('\n\n'),p.skills&&t('Kompetanse')+'\n'+p.skills,p.languages&&t('Språk')+'\n'+p.languages].filter(Boolean).join('\n\n');}
