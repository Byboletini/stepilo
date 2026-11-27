import {z} from 'zod';
import type {Profile} from './model';

export const languageLevelSchema=z.enum(['A1','A2','B1','B2','C1','C2','basic','intermediate','advanced','fluent','native','specified']);
export type LanguageLevel=z.infer<typeof languageLevelSchema>;
export const languageSkillsSchema=z.object({sourceText:z.string().max(1000),items:z.array(z.object({code:z.string().regex(/^[a-z]{2,3}$/),level:languageLevelSchema})).max(40)});
export type LanguageSkill={code:string;level:LanguageLevel};
const codes='aa ab ae af ak am an ar as av ay az ba be bg bh bi bm bn bo br bs ca ce ch co cr cs cu cv cy da de dv dz ee el en eo es et eu fa ff fi fj fo fr fy ga gd gl gn gu gv ha he hi ho hr ht hu hy hz ia id ie ig ii ik io is it iu ja jv ka kg ki kj kk kl km kn ko kr ks ku kv kw ky la lb lg li ln lo lt lu lv mg mh mi mk ml mn mr ms mt my na nb nd ne ng nl nn no nr nv ny oc oj om or os pa pi pl ps pt qu rm rn ro ru rw sa sc sd se sg si sk sl sm sn so sq sr ss st su sv sw ta te tg th ti tk tl tn to tr ts tt tw ty ug uk ur uz ve vi vo wa wo xh yi yo za zh zu'.split(' ');
const en=new Intl.DisplayNames(['en'],{type:'language'}),nb=new Intl.DisplayNames(['nb'],{type:'language'});
export const languageOptions=codes.map(code=>({code,name:nb.of(code)||en.of(code)||code,english:en.of(code)||code})).sort((a,b)=>a.name.localeCompare(b.name,'nb'));
export const languageName=(code:string)=>languageOptions.find(l=>l.code===code)?.name||code;
const norm=(value:string)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').replace(/\s+/g,' ').trim();
const contains=(value:string,term:string)=>(' '+norm(value)+' ').includes(' '+norm(term)+' ');
const extra:Record<string,string[]>={no:['Norwegian','Norsk','norweskiego'],nb:['Bokmål'],nn:['Nynorsk'],en:['English','Engelsk','angielskiego'],sv:['Swedish','Svensk','Svenska','szwedzkiego'],sq:['Albanian','Albansk','Shqip'],de:['German','Tysk','Deutsch','niemieckiego'],fr:['French','Fransk','Français','francuskiego'],pl:['Polish','Polsk','Polski','polskiego','Polnisch'],zh:['Chinese','Kinesisk','Mandarin'],ar:['Arabic','Arabisk'],es:['Spanish','Spansk','Español'],pt:['Portuguese','Portugisisk'],fi:['Finnish','Finsk'],da:['Danish','Dansk']};
const aliases=(code:string)=>[...new Set([languageOptions.find(v=>v.code===code)?.name,languageOptions.find(v=>v.code===code)?.english,...extra[code]||[]].filter((v):v is string=>!!v))];
function level(value:string):LanguageLevel{
 const normalized=norm(value),cefr=normalized.match(/\b([abc][12])\b/i)?.[1];if(cefr)return cefr.toUpperCase() as LanguageLevel;
 if(/native|morsmal|mother tongue|modersmal/.test(normalized))return 'native';
 if(/fluent|flytende|fluency|bieg/.test(normalized))return 'fluent';
 if(/advanced|avansert/.test(normalized))return 'advanced';
 if(/intermediate|mellomniva/.test(normalized))return 'intermediate';
 if(/basic|beginner|grunnleggende|nybegynner/.test(normalized))return 'basic';
 return 'specified';
}
export function profileLanguageSkills(profile:Pick<Profile,'languages'|'languageSkills'>):LanguageSkill[]{
 if(profile.languageSkills?.sourceText===profile.languages)return profile.languageSkills.items;
 const fragments=profile.languages.split(/[,;\n]+/).filter(Boolean),shared=/all\s+(fluent|native)|alle\s+(flytende|morsmal)/i.test(norm(profile.languages));
 const found=languageOptions.flatMap(option=>{const entries=fragments.filter(fragment=>aliases(option.code).some(a=>contains(fragment,a))&&!/\b(no|not|none|ingen|ikke|brak|kein)\b/i.test(norm(fragment)));if(!entries.length)return [];return [{code:option.code,level:level(shared?profile.languages:entries.join(' '))}];});
 return found.filter(item=>item.code!=='no'||!found.some(l=>['nb','nn'].includes(l.code)));
}
// Omitted languages are not spoken. This rule applies equally to imported CVs
// and explicit onboarding selections; no nationality or country is inferred.
export function languageKnowledge(profile:Pick<Profile,'languages'|'languageSkills'>,code:string):LanguageLevel|'none'{const items=profileLanguageSkills(profile);return (items.find(l=>l.code===code)|| (code==='no'?items.find(l=>['nb','nn'].includes(l.code)):undefined))?.level||'none';}
export function languageQuestion(label:string):string|undefined{
 if(!/language|sprach|sprak|språk|język|jezyk|langue|idioma|speak|snakk|sprechen|parlez/i.test(label))return;
 const found=languageOptions.filter(option=>aliases(option.code).some(a=>contains(label,a)));
 const distinct=found.filter(item=>item.code!=='no'||!found.some(l=>['nb','nn'].includes(l.code)));return distinct.length===1?distinct[0].code:undefined;
}
export function savedLanguageAnswer(profile:Pick<Profile,'languages'|'languageSkills'>,label:string):string|boolean|undefined{
 const code=languageQuestion(label);if(!code)return;
 const known=languageKnowledge(profile,code),binary=/\b(do you|can you|are you|har du|kan du|snakker du)\b/i.test(label);
 if(known==='none')return binary?false:'No proficiency';
 if(binary){const wanted=label.match(/\b([ABC][12])\b/i)?.[1]?.toUpperCase(),order=['A1','A2','B1','B2','C1','C2'];if(wanted)return order.includes(known)?order.indexOf(known)>=order.indexOf(wanted):undefined;return true;}
 return known==='specified'?undefined:known==='native'?'Native':known==='fluent'?'Fluent':known==='basic'?'Basic':known==='advanced'?'Advanced':known==='intermediate'?'Intermediate':known;
}
export const languageLevelLabels:Record<LanguageLevel,string>={A1:'A1 – nybegynner',A2:'A2 – grunnleggende',B1:'B1 – selvstendig',B2:'B2 – godt selvstendig',C1:'C1 – avansert',C2:'C2 – svært avansert',basic:'Grunnleggende',intermediate:'Middels',advanced:'Avansert',fluent:'Flytende',native:'Morsmål',specified:'Velg nivå'};
export function languageText(items:LanguageSkill[]){return items.map(item=>(languageOptions.find(l=>l.code===item.code)?.english||item.code)+' — '+(({fluent:'fluent',native:'native',basic:'basic',intermediate:'intermediate',advanced:'advanced',specified:'level not specified'} as Record<string,string>)[item.level]||item.level)).join('\n');}

export function missingJobLanguages(profile:Pick<Profile,'languages'|'languageSkills'>,content:string):string[]{
 const gaps=new Set<string>();
 for(const sentence of content.replace(/<[^>]*>/g,' ').split(/[.!?;\n]+/)){
  if(!/required|must|fluent|fluency|proficien|essential|kreves|krav|behersk|flytende|erforderlich|voraussetz|obligatoire|requis|indispensable|wymagan/i.test(sentence)||/not required|not essential|not needed|preferred|nice to have|optional|ikke (?:et )?krav|nicht erforderlich|pas requis|ønskelig|fordel/i.test(sentence))continue;
  const mentioned=languageOptions.filter(option=>aliases(option.code).some(a=>contains(sentence,a))&&!aliases(option.code).some(a=>['company','office','bank','market','headquarters','accounting','tax','law','selskap','virksomhet','marked','kontor'].some(context=>(' '+norm(sentence)+' ').includes(' '+norm(a)+' '+context+' ')))).map(l=>l.code);
  const distinct=mentioned.filter(code=>code!=='no'||!mentioned.some(c=>['nb','nn'].includes(c)));
  const missing=distinct.filter(code=>languageKnowledge(profile,code)==='none');
  if(/\b(or|eller|oder|ou|lub)\b/i.test(sentence)){if(missing.length===distinct.length)missing.forEach(code=>gaps.add(code));}
  else missing.forEach(code=>gaps.add(code));
 }
 return [...gaps].map(languageName);
}
