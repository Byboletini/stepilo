import {memoizedNormalizer} from './match-normalize';
import type {Job, Profile} from './model';
import {contains, matchReasons, norm, phrases, plainText} from './job-match';
import {roleQueries,searchRoles,searchRoleQueries} from './roles';
import {advertLanguage} from './letter-language';

export type MatchPart = {key:'role'|'skills'|'experience'|'education'|'languages'|'preferences'; points:number; max:number; evidence:string[]; missing:string[]; unknown:boolean};
export type MatchScore = {version:1; score:number; eligible:boolean; selected:boolean; threshold:number; confidence:'low'|'medium'|'high'; parts:MatchPart[]; blockers:string[]};
type Listing = Pick<Job,'title'|'location'|'content'|'workLocations'|'remote'>;
export const matchThreshold = (p:Profile) => p.preferences.minMatchScore ?? 60;

// Whole phrases and explicit aliases, not substrings (R != recruiter, Java != JavaScript).
const evidenceNorm=memoizedNormalizer((s:string)=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ø/g,'o').replace(/æ/g,'ae').replace(/\.(?=\s|$)/g,' ').replace(/[^\p{L}\p{N}+#.]+/gu,' ').replace(/\s+/g,' ').trim() );
export function hasEvidence(text:string, term:string){

 return (' '+evidenceNorm(text)+' ').includes(' '+evidenceNorm(term)+' ');
}
const skillGroups=[['Excel'],['Power BI','PowerBI'],['SQL'],['Python'],['Java'],['JavaScript'],['TypeScript'],['C++'],['C#'],['.NET'],['SAP'],['regnskap','accounting','buchhaltung','comptabilite','contabilidad'],['budsjettering','budgeting','budgetierung'],['prosjektledelse','project management','projektmanagement','gestion de projet'],['kundeservice','customer service','kundenservice'],['sykepleie','nursing','krankenpflege'],['pasientbehandling','patient care'],['sveising','welding','schweissen'],['elektro','electrical'],['logistikk','logistics','logistik'],['renhold','cleaning','reinigung'],['salg','sales','vertrieb'],['rekruttering','recruitment','recruiting'],['matlaging','cooking','cuisine'],['trucksertifikat','forklift licence','forklift license']];
const languageGroups=[['Engelsk','english','engelsk','englisch','anglais','ingles'],['Tysk','german','tysk','deutsch','allemand','aleman'],['Fransk','french','fransk','franzosisch','francais','frances'],['Norsk','norwegian','norsk','norwegisch','norvegien','noruego'],['Svensk','swedish','svensk','schwedisch','suedois','sueco'],['Spansk','spanish','spansk','spanisch','espagnol','espanol'],['Albansk','albanian','albansk','albanisch','albanais','shqip'],['Italiensk','italian','italiensk','italienisch','italien','italiano'],['Nederlandsk','dutch','nederlandsk','nederlands'],['Polsk','polish','polsk','polnisch','polonais','polaco'],['Dansk','danish','dansk','danisch','danois','danes'],['Finsk','finnish','finsk','finnisch','finnois','finlandes']];
const degrees=[['Doktorgrad','phd','doctorate','doktorgrad','doctorat'],['Master','master','msc','maitrise'],['Bachelor','bachelor','bsc','bachelorgrad'],['Fagbrev','fagbrev','apprenticeship','berufsausbildung','vocational qualification']];
const any=(text:string,terms:string[])=>terms.some(t=>hasEvidence(text,t));
const tokens=(text:string)=>[...new Set(norm(text).split(' ').filter(w=>w.length>=4&&!stop.has(w)))];
const stop=new Set('with your this that will from have work working role team company about requirements required skills experience education years year norsk english engelsk stilling arbeid arbeidsoppgaver qualifications qualifications responsibilities looking relevant'.split(' '));
const overlap=(evidence:string,terms:string[])=>terms.filter(t=>hasEvidence(evidence,t)).slice(0,8);
function part(key:MatchPart['key'],max:number,evidence:string[],missing:string[],unknown=false,ratio?:number):MatchPart{
 return {key,max,points:Math.round(max*(ratio??(evidence.length/(evidence.length+missing.length||1)))),evidence,missing,unknown};
}
// Dates provide a conservative lower bound; overlapping jobs never count twice.
export function documentedYears(p:Profile, now=new Date()){
 const periods=p.experience.flatMap(e=>{const m=e.period.match(/\b((?:19|20)\d{2})\s*[-–—]\s*((?:19|20)\d{2}|present|current|now|dags dato|na\b|nå\b|heute|aujourd'hui|actualidad)/i);if(!m)return [];const start=Number(m[1]),end=/^\d/.test(m[2])?Number(m[2]):now.getUTCFullYear();return end>=start&&end<=now.getUTCFullYear()&&start>=1950?[[start,end]]:[];}).sort((a,b)=>a[0]-b[0]);
 let total=0,end=0;for(const [a,b] of periods){total+=Math.max(0,b-Math.max(a,end));end=Math.max(end,b);}return total;
}
export function scoreJob(p:Profile,job:Listing,reasons=matchReasons(p,job)):MatchScore{
 const text=plainText(job.content).slice(0,20000), title=job.title;
 const eligible=reasons.length>0;
 const roles=[...new Set([...searchRoleQueries(p,'en'),...searchRoleQueries(p,'sv')])];
 const titleRole=roles.find(r=>contains(title,r)), bodyRole=roles.find(r=>contains(text,r));
 const role=part('role',30,[titleRole||bodyRole||''].filter(Boolean),[],false,titleRole?1:bodyRole?0.4:0);
 // Desired roles, contact details and employer names are deliberately not CV evidence.
 const professional=[p.skills,p.summary,p.headline,...p.experience.map(e=>e.title+' '+e.description)].join('\n');
 const groups=skillGroups.filter(g=>any(text,g));
 for(const custom of phrases(p.skills).slice(0,80))if(custom.length>2&&hasEvidence(text,custom)&&!groups.some(g=>any(custom,g)))groups.push([custom]);
 const skillHits=groups.filter(g=>any(professional,g)).map(g=>g[0]), skillGaps=groups.filter(g=>!any(professional,g)).map(g=>g[0]);
 const skills=part('skills',25,skillHits,skillGaps,!groups.length||!professional.trim());
 const experience=p.experience.map(e=>e.title+' '+e.description).join('\n');
 const relevantTerms=tokens(title).filter(t=>!['senior','junior','manager','specialist'].includes(t));
 const relevantRoleGroups=searchRoles(p).map(r=>[...roleQueries(r,'en'),...roleQueries(r,'sv')]).filter(g=>g.some(r=>contains(title,r)));
 const experienceHits=[...new Set([...overlap(experience,relevantTerms),...relevantRoleGroups.flatMap(g=>g.filter(r=>contains(experience,r)).slice(0,1))])];
 const experienceRequirements=text.split(/[.!?;\n]+/).filter(s=>!/preferred|nice to have|desirable|ønskelig|fordel|idealerweise|souhaite/i.test(s)).join('\n');
 const requiredYears=[...norm(experienceRequirements).matchAll(/\b(\d{1,2})\s*(?:til\s*\d{1,2}|to\s*\d{1,2})?\s*(?:ars|years?|jahre|ans|anos)\s+(?:of\s+)?(?:relevant\s+)?(?:erfaring|experience|berufserfahrung|erfahrung|experiencia)/g)].map(m=>Number(m[1])).filter(n=>n>0&&n<=40);
 const years=requiredYears.length?Math.max(...requiredYears):0;
 const actualYears=documentedYears({...p,experience:p.experience.filter(e=>overlap(e.title+' '+e.description,relevantTerms).length>0||relevantRoleGroups.some(g=>g.some(r=>contains(e.title+' '+e.description,r))))});
 const exp=part('experience',20,experienceHits,years&&actualYears<years?[`${years} years`]:[],!experience.trim()||!!years&&!actualYears,experienceHits.length?years?Math.min(1,actualYears/years):1:0);
 // Years in unrelated work cannot satisfy relevant-experience requirements.
 const eduText=p.education.map(e=>e.title+' '+e.description).join('\n');
 const degreeSentences=text.split(/[.!?;\n]+/).filter(s=>degrees.some(g=>any(s,g.slice(1))));
 const strictDegreeSentences=degreeSentences.filter(s=>/required|must|minimum|kreves|krav|erforderlich|voraussetz|obligatoire|requis/i.test(s)&&!/preferred|nice to have|desirable|ønskelig|fordel|or equivalent experience|eller tilsvarende erfaring/i.test(s));
 const mentionedDegrees=degrees.filter(g=>any(text,g.slice(1)));
 const degreeChoice=degreeSentences.some(s=>/\b(or|eller|oder|ou)\b/i.test(s)&&mentionedDegrees.filter(g=>any(s,g.slice(1))).length>1);
 const requiredDegree=degreeChoice?mentionedDegrees[mentionedDegrees.length-1]:mentionedDegrees[0];
 const degreeMandatory=!!requiredDegree&&strictDegreeSentences.some(s=>any(s,requiredDegree.slice(1)));
 const degreeIndex=requiredDegree?degrees.indexOf(requiredDegree):-1;
 const hasDegree=degreeIndex>=0&&(degreeIndex===3?[degrees[3]]:degrees.slice(0,degreeIndex+1)).some(g=>any(eduText,g.slice(1)));
 const eduHits=requiredDegree&&hasDegree?[requiredDegree[0]]:overlap(eduText,tokens(text).filter(t=>!['bachelor','master','degree','university'].includes(t)));
 const education=part('education',10,eduHits,requiredDegree&&!hasDegree?[requiredDegree[0]]:[],!eduText.trim()||!requiredDegree&&!eduHits.length,requiredDegree?Number(hasDegree):eduHits.length?1:0);
 const languageSentences=text.split(/[.!?;\n]+/).filter(s=>/required|must|fluent|fluency|proficien|essential|kreves|krav|behersk|flytende|flytande|flydende|kræves|påkrævet|vereist|vloeiend|noodzakelijk|erforderlich|voraussetz|obligatoire|exige|requis|indispensable/i.test(s)&&!/not required|not essential|ikke (?:et )?krav|nicht erforderlich|pas requis/i.test(s));
 // Do not mistake “English or German” for two mandatory languages.
 const languageRequirements=languageSentences.flatMap(sentence=>{const found=languageGroups.filter(g=>any(sentence,g.slice(1)));return found.length?[/\b(or|eller|oder|ou|o)\b/i.test(sentence)?found.flatMap(g=>g.slice(1)):found.flatMap(g=>[g[0]])]:[];});
 const requiredLanguages=[...new Set(languageRequirements.flat())].filter(label=>languageGroups.some(g=>g[0]===label));
 const alternatives=languageSentences.filter(s=>/\b(or|eller|oder|ou|o)\b/i.test(s)).map(s=>languageGroups.filter(g=>any(s,g.slice(1))));
 const knowsLanguage=(label:string)=>{const aliases=languageGroups.find(g=>g[0]===label)!.slice(1);const entries=phrases(p.languages).filter(s=>any(s,aliases));const fluent=languageSentences.some(s=>any(s,aliases)&&/fluent|fluency|flytende|flytande|flydende|vloeiend|flie[sß]end|courant|bilingue|native/i.test(s));return entries.some(s=>!/\b(A1|A2|beginner|basic|grunnleggende|nybegynner|anfanger|debutant)\b/i.test(s)&&(!fluent||!/\bB1\b/i.test(s))&&!/\b(no|not|ikke|kein)\b/i.test(s));};
 const languageHits=requiredLanguages.filter(knowsLanguage);
 const languageGaps=requiredLanguages.filter(l=>!languageHits.includes(l));
 for(const alternative of alternatives){if(!alternative.length)continue;const hit=alternative.find(g=>knowsLanguage(g[0]));if(hit)languageHits.push(hit[0]);else languageGaps.push(alternative.map(g=>g[0]).join(' / '));}
 // An advert written in a language other than English expects the work to be done in it.
 const advert=advertLanguage(job),scandinavian=['Norsk','Svensk','Dansk'];
 const advertLabel=advert&&advert!=='en'?{nb:'Norsk',sv:'Svensk',da:'Dansk',de:'Tysk',fr:'Fransk',es:'Spansk',nl:'Nederlandsk',it:'Italiensk',fi:'Finsk'}[advert]:null;
 if(advertLabel&&p.languages.trim()&&![...languageHits,...languageGaps].includes(advertLabel)&&!(scandinavian.includes(advertLabel)?scandinavian.some(knowsLanguage):knowsLanguage(advertLabel)))languageGaps.push(advertLabel);
 const languages=part('languages',10,languageHits,languageGaps,!p.languages.trim()||!requiredLanguages.length&&!alternatives.length&&!languageGaps.length);
 const preferences=part('preferences',5,eligible?reasons.slice(1,2):[],[],false,eligible?1:0);
 const parts=[role,skills,exp,education,languages,preferences];
 const known=parts.filter(x=>!x.unknown).reduce((n,x)=>n+x.max,0);
 // Unknown requirements are shown, never awarded as a confirmed match.
 let score=known?100*parts.filter(x=>!x.unknown).reduce((n,x)=>n+x.points,0)/known:0;
 if(known<85)score=Math.min(score,89);
 if(known<70)score=Math.min(score,79);
 if(known<55)score=Math.min(score,59);
 if(languageGaps.length||degreeMandatory&&!hasDegree||years&&actualYears<years)score=Math.min(score,59);
 if(!p.skills.trim()&&!p.experience.some(e=>e.title||e.description)&&!p.education.some(e=>e.title||e.description))score=Math.min(score,59);
 // A word in the title alone (such as "Consultant") is not a match: a skill, experience or education must back it.
 if(!skillHits.length&&!experienceHits.length&&!eduHits.length)score=Math.min(score,39);
 if(!eligible)score=0;
 score=Math.max(0,Math.min(100,Math.round(score)));
 const threshold=matchThreshold(p);
 return {version:1,score,eligible,selected:eligible&&score>=threshold,threshold,confidence:known>=85?'high':known>=60?'medium':'low',parts,blockers:eligible?[]:['filters']};
}
export function scoredJob(p:Profile,job:Job):Job{const reasons=matchReasons(p,job);return {...job,reasons,match:scoreJob(p,job,reasons)};}
export function compareMatches(a:Job,b:Job){return (b.match?.score??-1)-(a.match?.score??-1)||b.createdAt.localeCompare(a.createdAt);}
