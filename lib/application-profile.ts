import {savedLanguageAnswer} from './language-skills';
import {z} from 'zod';
import {countryCode,countryLabel,selectedCountryCodes,worldCountries} from './europe';
import {geographyReason} from './geography';
import type {Job,Profile} from './model';
import type {FormAnswers,FormQuestion} from './recruitee';

const country=z.string().refine(v=>v===''||worldCountries.some(c=>c.code===v),'Velg et land fra listen.');
export const applicationProfileSchema=z.object({
 residenceCountry:country.default(''),
 workRights:z.array(z.object({country:country.refine(Boolean),authorized:z.enum(['yes','no','']).default(''),sponsorship:z.enum(['yes','no','']).default('')})).max(252).default([]),
 relocation:z.enum(['yes','no','discuss','']).default(''),
 availability:z.enum(['immediate','date','notice','discuss','']).default(''),
 startDate:z.string().max(10).refine(v=>!v||/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v,'Velg en gyldig dato.').default(''),
 noticePeriod:z.string().trim().max(200).default(''),
 salaryMode:z.enum(['discuss','provide','']).default(''),
 salaryExpectation:z.string().trim().max(300).default(''),
 futureRecruitment:z.enum(['no','ask','']).default(''),
 genderDisclosure:z.enum(['decline','ask','']).default(''),
 reviewedAt:z.string().datetime().optional(),
}).superRefine((v,ctx)=>{if(new Set(v.workRights.map(r=>r.country)).size!==v.workRights.length)ctx.addIssue({code:'custom',path:['workRights'],message:'Hvert land kan bare ha ett sett med svar.'});});
export type ApplicationProfile=z.infer<typeof applicationProfileSchema>;
export const emptyApplicationProfile=()=>applicationProfileSchema.parse({});

// Only explicit, unambiguous country data may determine legal screening answers.
export function applicationCountries(job:Job){
 const codes=[...new Set((job.workLocations||[]).map(l=>countryCode(l.country||'')).filter(Boolean))];
 if(codes.length)return codes;
 if(job.remote)return [];
 const last=job.location.split(/[,;·]/).at(-1)?.trim()||'';
 return countryCode(last)?[countryCode(last)]:[];
}
export function matchingWorkCountries(profile:Profile,job:Job){
 const selected=selectedCountryCodes(profile);
 const countries=applicationCountries(job).filter(code=>selected.includes(code));
 if(countries.length<=1)return countries;
 return countries.filter(code=>{
  const workLocations=job.workLocations?.filter(l=>countryCode(l.country||'')===code)||[];
  const location=workLocations.flatMap(l=>[l.city,l.municipality,l.county,code]).filter(Boolean).join(', ');
  return !!geographyReason(profile,{...job,location,workLocations});
 });
}
export function applicationWorkRights(profile:Profile,countries:string[]){
 return countries.flatMap(code=>profile.applicationProfile?.workRights.filter(r=>r.country===code)||[]);
}
export function applicationReadiness(profile:Profile,job?:Job){
 const p=profile.applicationProfile,missing:string[]=[];
 if(!profile.name.trim())missing.push('Navn');
 if(!profile.email.trim())missing.push('E-post');
 if(!profile.phone.trim())missing.push('Telefon');
 if(!profile.location.trim())missing.push('Bosted');
 if(!profile.experience.some(e=>e.title.trim()&&e.organization.trim())&&!profile.education.some(e=>e.title.trim()&&e.organization.trim()))missing.push('Arbeidserfaring eller utdanning i CV-en');
 if(!p?.residenceCountry)missing.push('Bostedsland');
 if(!p?.relocation)missing.push('Flyttevilje');
 if(!p?.availability||p.availability==='date'&&!p.startDate||p.availability==='notice'&&!p.noticePeriod)missing.push('Når du kan starte');
 if(!p?.salaryMode||p.salaryMode==='provide'&&!p.salaryExpectation)missing.push('Lønnsønske');
 if(!p?.futureRecruitment||!p?.genderDisclosure)missing.push('Personvernvalg');
 const matching=job?matchingWorkCountries(profile,job):[];
 const countries=job?(matching.length?matching:applicationCountries(job)):selectedCountryCodes(profile);
 const unanswered=countries.filter(code=>!p?.workRights.some(r=>r.country===code&&r.authorized&&r.sponsorship));
 if(unanswered.length)missing.push(unanswered.length>3?'Arbeidsrett og sponsing i '+unanswered.length+' land':'Arbeidsrett og sponsing: '+unanswered.map(countryLabel).join(', '));
 if(!p?.reviewedAt)missing.push('Bekreft søknadsprofilen');
 return {ready:missing.length===0,missing,countries,unanswered};
}

export type SavedAnswer=string|boolean;
// Deliberately narrow rules: no inferred nationality, legal consent, qualifications,
// disabilities, criminal records or permission to share protected CV information.
export function savedApplicationAnswer(profile:Profile,job:Job,label:string):SavedAnswer|undefined{
 const p=profile.applicationProfile;if(!p?.reviewedAt)return;
 const q=label.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
 const language=savedLanguageAnswer(profile,label);if(language!==undefined)return language;
 // Withhold extra processing permissions and protected demographic data when
 // no affirmative choice exists. These defaults never grant a new consent.
 if(/consent|agree|processing|use.{0,30}data|samtykke|przetwarzanie/.test(q)&&/future (recruit|vacanc|opportunit)|including future|fremtidig.{0,25}(rekrutter|stilling)|senere rekrutter/.test(q))return false;
 if(/which gender|your gender|gender do you|gender identity|\bkjonn\b/.test(q))return 'I prefer not to say';
 if(/citizenship|nationality|passport|criminal|disabilit|medical|health|ethnic|religio|statsborger|nasjonalitet/.test(q))return;
 const combinedWorkRight=/^do you have the legal right to work in [a-z -]+,? or (would you require|do you require|do you need) (visa )?sponsorship( for this role)?[? .]*$/.test(q);
 if(!combinedWorkRight&&/\bor\b|\beller\b|\bnot\b|\bikke\b/.test(q)&&!/\b(now|currently) or in the future\b/.test(q))return;
 const matching=matchingWorkCountries(profile,job);
 const countries=matching.length?matching:applicationCountries(job);
 const mentioned=worldCountries.filter(c=>[c.name,c.enName].some(n=>new RegExp('\\b'+n.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\b','i').test(q)));
 if(mentioned.length>1||mentioned.some(c=>!countries.includes(c.code)))return;
 const context=mentioned.length?[mentioned[0].code]:countries;
 const code=context.length===1?context[0]:'';
 const rights=applicationWorkRights(profile,context);
 const common=(field:'authorized'|'sponsorship')=>rights.length===context.length&&rights[0]?.[field]&&rights.every(r=>r[field]===rights[0][field])?rights[0][field]:undefined;
 const authorized=common('authorized'),sponsorship=common('sponsorship');
 if(combinedWorkRight){
  if(!mentioned.length||!code||!authorized||!sponsorship)return;
  const countryName=code==='NL'?'the Netherlands':mentioned[0].enName;
  if(authorized==='yes'&&sponsorship==='no')return 'I have the legal right to work in '+countryName+' and do not require visa sponsorship.';
  if(authorized==='no'&&sponsorship==='yes')return 'I would require visa sponsorship to work in '+countryName+'.';
  return;
 }
 const permit=/right to work|legally auth|authori[sz]ed to work|work permit|arbeidstillatelse|rett til a arbeide/.test(q);
 const residence=/\bliv(e|ing)\b|\bresid(e|ing|ent)\b|\bbased\b|\bbor\b|bosatt/.test(q);
 if((permit||residence)&&/without|uten|permanent|at least|minimum|expir|\buntil\b|\d/.test(q))return;
 if(permit&&residence&&/\band\b|\bog\b/.test(q)&&code){
  if(p.residenceCountry&&p.residenceCountry!==code||authorized==='no')return false;
  if(p.residenceCountry===code&&authorized==='yes')return true;
  return;
 }
 if(/\band\b|\bog\b/.test(q))return;
 if(permit&&!residence&&authorized)return authorized==='yes';
 if(residence&&!permit&&code&&p.residenceCountry)return p.residenceCountry===code;
 if(!permit&&/(require|need).{0,45}sponsor|sponsor.{0,30}(require|need)|trenger.{0,30}spons/.test(q)&&sponsorship)return sponsorship==='yes';
 if(/willing to relocate|open to relocat|villig til a flytte/.test(q)&&['yes','no'].includes(p.relocation))return p.relocation==='yes';
 if(/^(are you (available|able) to start immediately|kan du (begynne|starte) (med en gang|umiddelbart))[? .]*$/.test(q)){
  if(p.availability==='immediate')return true;
  if(p.availability==='notice'&&/\b[1-9]\d*\b/.test(p.noticePeriod))return false;
  return;
 }
 if(/(earliest|available|availability|when|how soon|tidligst|nar).{0,35}(start|oppstart)|start date/.test(q)){
  if(p.availability==='date')return p.startDate;
  if(p.availability==='immediate')return 'Immediately';
  if(p.availability==='discuss')return 'To be agreed';
  if(p.availability==='notice'&&p.noticePeriod)return 'After a notice period of '+p.noticePeriod;
 }
 if(/notice period|period of notice|oppsigelsestid/.test(q)&&p.availability==='notice')return p.noticePeriod;
 if(/salary expectation|expected (?:(?:gross|net|annual|monthly|yearly|hourly) +)*salary|salary requirement|lønnsønske|lonnsforvent|forventet lonn/.test(q)){
  // Reuse an amount only with the same explicit period, currency and gross/net
  // meaning. No currency conversion or implied amount is ever introduced.
  const period=(value:string)=>/\b(month|monthly)\b|per maned|i maneden/.test(value)?'month':/\b(year|yearly|annual|annually)\b|per ar/.test(value)?'year':/\b(hour|hourly)\b|per time/.test(value)?'hour':'';
  const expected=p.salaryExpectation.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  const wantedPeriod=period(q),givenPeriod=period(expected),wantedCurrency=q.match(/\b(eur|usd|nok|pln|gbp)\b/)?.[1],givenCurrency=expected.match(/\b(eur|usd|nok|pln|gbp)\b/)?.[1];
  if(wantedPeriod||wantedCurrency||/\b(gross|net)\b/.test(q)){
   if(p.salaryMode!=='provide'||wantedPeriod&&wantedPeriod!==givenPeriod||wantedCurrency&&wantedCurrency!==givenCurrency||/\bgross\b/.test(q)&&!/\bgross\b/.test(expected)||/\bnet\b/.test(q)&&!/\bnet\b/.test(expected))return;
  }
  return p.salaryMode==='provide'?p.salaryExpectation:p.salaryMode==='discuss'?'To be discussed':undefined;
 }
 if(/future (recruit|vacanc|opportunit)|fremtidig.{0,25}(rekrutter|stilling)|senere rekrutter/.test(q)&&p.futureRecruitment==='no')return false;
 if(/\bgender\b|\bkjonn\b/.test(q)&&p.genderDisclosure==='decline')return 'I prefer not to say';
}

export function answerForOptions(answer:SavedAnswer,options:string[]){
 const norm=(s:string)=>s.toLowerCase().trim().replace(/[.!]$/,'');
 const values=typeof answer==='boolean'?(answer?['yes','ja']:['no','nei']):answer==='I prefer not to say'?['i prefer not to say','prefer not to say','ønsker ikke å oppgi','ønsker ikke å svare']:[norm(answer)];
 const matched=options.filter(o=>values.includes(norm(o)));
 return matched.length===1?matched[0]:undefined;
}

export function prefillApplicationAnswers(profile:Profile,job:Job,questions:FormQuestion[]):FormAnswers{
 const result:FormAnswers={};
 for(const q of questions){
  if(['legal','file','multi_choice'].includes(q.kind))continue;
  const answer=savedApplicationAnswer(profile,job,q.label);if(answer===undefined)continue;
  if(q.kind==='boolean'&&typeof answer==='boolean')result[q.id]=answer;
  if(q.kind==='single_choice'){const option=answerForOptions(answer,q.options);if(option!==undefined)result[q.id]=option;}
  if(q.kind==='text'&&!['number','salary'].includes(q.inputType||'')&&(!q.inputType||q.inputType==='date'&&typeof answer==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(answer)))result[q.id]=typeof answer==='boolean'?(answer?'Yes':'No'):answer;
 }
 return result;
}
