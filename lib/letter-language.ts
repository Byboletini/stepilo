import type {Job,Profile} from './model';

export type LetterLanguage='nb'|'en'|'de'|'fr'|'es';
type Detected=LetterLanguage|'other';

// Short function words are enough to tell the advert languages Hirlo writes in apart.
// Swedish and Danish adverts are answered in Norwegian (mutually readable in the Nordics).
const markers:Record<Detected,string[]>={
 nb:['og','ikke','også','til','som','vi','du','deg','hos','stillingen','erfaring','arbeid','søker','och','inte','att','för','tjänsten','erfarenhet','arbete','söker','af','søger','arbejde','jobbet'],
 en:['and','the','with','you','we','our','your','will','experience','role','team','work','are','for'],
 de:['und','der','die','das','mit','für','wir','sie','bei','ihre','erfahrung','kenntnisse','aufgaben','stelle'],
 fr:['et','le','la','les','des','pour','avec','nous','vous','votre','expérience','poste','vos'],
 es:['y','el','los','las','para','con','nosotros','tu','su','experiencia','puesto','del'],
 other:['ja','että','sinä','kokemus','työ','een','het','wij','ervaring','il','di','siamo','esperienza','della'],
};

export function advertLanguage(job:Pick<Job,'title'|'content'>):Detected|null{
 const words=(job.title+' '+job.content).replace(/<[^>]+>/g,' ').toLowerCase().match(/\p{L}+/gu)||[];
 if(words.length<12)return null;
 const counts=new Map<string,number>();for(const word of words)counts.set(word,(counts.get(word)||0)+1);
 let best:Detected|null=null,top=0;
 for(const [language,list] of Object.entries(markers) as [Detected,string[]][]){
  const score=list.reduce((sum,word)=>sum+(counts.get(word)||0),0);
  if(score>top){top=score;best=language;}
 }
 return top>=4?best:null;
}

// Language names as candidates write them, in the languages Hirlo's profile form is used in.
const spoken:Record<Exclude<LetterLanguage,'en'>,RegExp>={
 nb:/(norsk|norwegian|bokmål|nynorsk|norwegisch|svensk|swedish|dansk|danish|skandinavisk)/i,
 de:/(tysk|german|deutsch|allemand|alemán|alem[aá]n)/i,
 fr:/(fransk|french|französisch|français|francés)/i,
 es:/(spansk|spanish|spanisch|espagnol|español)/i,
};
const basic=/(grunnleggende|basic|beginner|nybegynner|grundkenntnisse|débutant|básico|\b[aA][12]\b|litt|some)/i;

function candidateWrites(profile:Profile,language:Exclude<LetterLanguage,'en'>){
 const text=[profile.languages,JSON.stringify(profile.languageSkills||'')].join('\n');
 return text.split(/[\n,;]+/).some(part=>spoken[language].test(part)&&!basic.test(part));
}

// The advert's language when the candidate can write it, otherwise the candidate's
// chosen letter language. English is the neutral fallback for international adverts.
export function letterLanguageFor(profile:Profile,job:Pick<Job,'title'|'content'>):LetterLanguage{
 const chosen=profile.onboarding?.letterLanguage as LetterLanguage|undefined;
 const advert=advertLanguage(job);
 if(advert==='en')return 'en';
 if(advert&&advert!=='other'&&(chosen===advert||candidateWrites(profile,advert)))return advert;
 if(advert&&advert!=='other')return 'en';
 return chosen||'en';
}
