import {z} from 'zod';
import {profileLanguageSkills,missingJobLanguages} from './language-skills';
import {applicationReadiness,applicationCountries,matchingWorkCountries,applicationWorkRights} from './application-profile';
import {selectedCountryCodes,worldCountries,countryLabel} from './europe';
import {hasSearchPreferences} from './roles';
import type {Profile,Job} from './model';

export const onboardingSchema=z.object({version:z.literal(1).default(1),step:z.number().int().min(0).max(6).default(0),completedAt:z.string().datetime().optional(),time:z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).default('09:00'),timeZone:z.string().max(100).refine(v=>{try{new Intl.DateTimeFormat('en',{timeZone:v});return true;}catch{return false;}},'Velg en gyldig tidssone.').default('Europe/Oslo'),mode:z.enum(['drafts','automatic']).default('drafts'),dailyLimit:z.number().int().min(1).max(10).default(3),letterLanguage:z.enum(['nb','en']).default('en'),excludedExperienceIds:z.array(z.string().max(100)).max(30).default([]),excludedEducationIds:z.array(z.string().max(100)).max(20).default([]),applicationSkills:z.string().max(4000).optional(),portalStepReviewed:z.boolean().default(false)});
export type Onboarding=z.infer<typeof onboardingSchema>;
export const onboardingSteps=['Jobbønsker','Om deg','CV og kompetanse','Arbeidsrett','Praktiske svar','Portaltilgang','Kjøretid og start'];
// Trade union roles are special-category data: never shared with employers unless the candidate writes them in.
export const unionRole=/fagforening|fagforbund|trade union|avyo|tillitsvalgt|union representative|gewerkschaft|betriebsrat|fackförbund|facklig|syndicat|sindicato/i;
const skillHeading=(line:string)=>{const t=line.trim();return t.length>2&&t.length<=60&&/\p{Lu}/u.test(t)&&t===t.toUpperCase()||/^[^,.;]{2,60}:$/.test(t);};
// An imported CV often keeps whole sections in the skills field. Drop a union section
// (its heading and every line until the next heading) and any single union line.
export function shareableSkills(skills:string){
 let section=false;
 return skills.split('\n').filter(line=>{if(skillHeading(line))section=unionRole.test(line);return !section&&!unionRole.test(line);}).join('\n').trim();
}
export function defaultOnboarding(profile?:Profile):Onboarding{return onboardingSchema.parse({excludedExperienceIds:profile?.experience.filter(e=>unionRole.test([e.title,e.organization,e.description].join(' '))).map(e=>e.id)||[]});}
export function sendingProfile(p:Profile):Profile{const o=p.onboarding;return {...p,skills:o?.applicationSkills??shareableSkills(p.skills),experience:p.experience.filter(e=>!o?.excludedExperienceIds.includes(e.id)),education:p.education.filter(e=>!o?.excludedEducationIds.includes(e.id))};}
export function onboardingMissing(p:Profile){const missing=applicationReadiness(p).missing.filter(m=>m!=='Bekreft søknadsprofilen');if(p.preferences.autoDraft)missing.push('Slå av automatiske AI-utkast for denne kjøringen');if(!hasSearchPreferences(p))missing.push('Fagområde eller yrkestittel');if(!p.languages.trim())missing.push('Språk');else if((!p.onboarding?.completedAt||p.languageSkills?.sourceText===p.languages)&&profileLanguageSkills(p).some(l=>l.level==='specified'))missing.push('Nivå for hvert oppgitt språk');if(!p.skills.trim())missing.push('Kompetanse');if(!sendingProfile(p).experience.some(e=>e.title&&e.organization)&&!sendingProfile(p).education.some(e=>e.title&&e.organization))missing.push('Minst én erfaring eller utdanning i søknads-CV-en');if(!p.onboarding?.portalStepReviewed)missing.push('Gjennomgå portaltilgang');if(!onboardingSchema.safeParse(p.onboarding||{}).success)missing.push('Gyldig klokkeslett og tidssone');return [...new Set(missing)];}
export function newProfile(p:Profile){return !p.onboarding?.completedAt&&!p.experience.length&&!p.education.length&&!p.skills&&!p.summary&&!hasSearchPreferences(p);}
const scheduleFormatters=new Map<string,Intl.DateTimeFormat>();
export function scheduleClock(timeZone:string,date=new Date()){
 let formatter=scheduleFormatters.get(timeZone);
 if(!formatter){
  formatter=new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  if(scheduleFormatters.size>=64){
   const first=scheduleFormatters.keys().next().value;
   if(first!==undefined)scheduleFormatters.delete(first);
  }
  scheduleFormatters.set(timeZone,formatter);
 }
 const parts=Object.fromEntries(formatter.formatToParts(date).map(part=>[part.type,part.value]));
 return {day:`${parts.year}-${parts.month}-${parts.day}`,time:`${parts.hour}:${parts.minute}`};
}
export function sponsorshipStatus(job:Job){
 const text=job.content.toLowerCase();
 if(/\bno (visa |work permit |immigration )?sponsorship\b|\b(not|cannot|can’t|can't|unable to)\s+(currently\s+)?(be able to\s+)?(provide|offer|support|sponsor)\b[^.!?\n]{0,35}(visa|immigration|sponsor)|\b(visa |work permit |immigration )?sponsorship (is |will |can )?(not|unavailable)\b|\bmust\b[^.!?\n]{0,65}(without (?:the )?(?:(?:current or future )?need for )?(?:visa |work permit |immigration )?sponsorship|already (have|hold) (a )?(valid )?(work permit|right to work))/.test(text))return 'unavailable';
 if(/(visa|work permit|immigration).{0,25}(sponsorship (is )?(available|provided|offered)|support (is )?(available|provided|offered))|(provide|offer|support).{0,20}(visa sponsorship|work permit assistance)|\bcan sponsor\b/.test(text))return 'offered';
 return 'unknown';
}
export function sponsorshipBlock(profile:Profile,job:Job){
 if(sponsorshipStatus(job)!=='unavailable')return null;
 const countries=matchingWorkCountries(profile,job);
 const rights=applicationWorkRights(profile,countries);
 return rights.length>0&&rights.length===countries.length&&rights.every(r=>r.authorized==='no'||r.sponsorship==='yes')
  ?'Hoppet over: arbeidsgiveren tilbyr ikke nødvendig sponsing.':null;
}
export function automaticJobBlock(profile:Profile,job:Job){
 const languageGaps=missingJobLanguages(profile,job.content);
 if(languageGaps.length)return 'Hoppet over: krav om '+languageGaps.join(', ')+', som ikke er oppgitt i profilen.';
 const countries=matchingWorkCountries(profile,job);
 if(!countries.length)return applicationCountries(job).length?'Stillingen ligger utenfor områdene du har valgt.':'Annonsen angir ikke et arbeidsland som kan knyttes til de lagrede svarene dine.';
 const rights=applicationWorkRights(profile,countries);
 if(rights.length!==countries.length||rights.some(r=>!r.authorized||!r.sponsorship))return 'Det mangler et svar om arbeidsrett eller sponsing for stillingens arbeidsland.';
 if(rights.every(r=>r.authorized==='no'&&r.sponsorship==='no'))return 'Hoppet over: profilen oppgir verken arbeidsrett eller behov for sponsing i arbeidslandet.';
 const sponsorship=sponsorshipBlock(profile,job);if(sponsorship)return sponsorship;
 if(rights.some(r=>r.authorized!==rights[0].authorized||r.sponsorship!==rights[0].sponsorship))return 'Annonsen oppgir flere aktuelle arbeidsland, og de lagrede svarene om arbeidsrett eller sponsing er ulike.';
 return null;
}
export function portalGuides(profile:Profile){return selectedCountryCodes(profile).map(code=>{const country=worldCountries.find(c=>c.code===code);const source:Record<string,string>={NO:'NAV / Arbeidsplassen',SE:'Platsbanken / JobTech',DE:'Arbeitnow',CH:'Remotli'};return {code,country:countryLabel(code),source:source[code]||'Arbeidsgivernes offentlige karrieresider',accountRequired:false,localName:country?.localName||'',localUrl:country?.localUrl||''};});}
export type SetupHelp={text:string;step?:number};
export function setupHelp(question:string,profile:Profile):SetupHelp{const q=question.toLowerCase();if(/spons|arbeidsrett|arbeidstillat|visum/.test(q))return {step:3,text:'Oppgi arbeidsrett og behov for sponsing for hvert land. Hirlo utleder ikke tillatelse fra bosted eller språk. Hvis du trenger sponsing, sjekkes det også mot den enkelte annonsen.'};if(/konto|portal|innlogg|tilgang|sider/.test(q))return {step:5,text:'Du trenger vanligvis ingen ekstra konto for å hente offentlige annonser. Under Portaltilgang ser du kilder for valgte land og kontoer som arbeidsgivere kan kreve. Lagrede kontodata er ikke en bekreftelse på innlogging; e-postkontroller og vilkår kan fortsatt kreve hjelp.'};if(/tid|klokk|automat|start|pause|når|søker du|soker du/.test(q))return {step:6,text:`Du velger klokkeslett, tidssone og antall søknader i siste steg. Nå er valget ${profile.onboarding?.time||'09:00'} i ${profile.onboarding?.timeZone||'Europe/Oslo'}. Tjenesten kontrollerer én gang i timen og starter ved en kontroll etter valgt tid. Automatikk krever komplett profil og egen aktivering, og kan pauses senere.`};if(/cv|utdann|erfaring|kompetanse/.test(q))return {step:2,text:'Last opp en CV med den gratis lokale leseren, eller legg inn erfaring og utdanning selv. Kontroller innholdet og velg hvilke oppføringer som skal følge søknads-CV-en.'};if(/lønn|lonn|oppstart|flytt|personvern/.test(q))return {step:4,text:'Velg oppstart, flytting, lønnsønske og personvernvalg før søknadene begynner. Du kan velge at lønn eller oppstart avtales. Ukjente svar og nye vilkår blir ikke fylt ut med gjetninger.'};if(/land|verden|sted|jobb/.test(q))return {step:0,text:'Velg land og fagområder i Jobbønsker. Tilgjengelige automatiske kilder vises under Portaltilgang. Fjernarbeid betyr ikke automatisk at du kan jobbe fra hvilket som helst land.'};if(/mangler|klar|ferdig/.test(q)){const missing=onboardingMissing(profile);return {text:missing.length?'Dette gjenstår: '+missing.slice(0,5).join(', ')+'.':'Profilspørsmålene er utfylt. Gå til Kjøretid og start for å kontrollere og aktivere valgene.',step:missing.length?undefined:6};}return {text:'Jeg kan hjelpe med land, CV, arbeidsrett, sponsing, portalkontoer og kjøretid. Velg et tema nedenfor. Arbeidsgivers nye spørsmål og juridiske avklaringer må vurderes konkret.'};}
