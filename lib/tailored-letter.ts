import {norm,phrases,plainText} from './job-match';
import {sendingProfile} from './onboarding';
import type {Job,Profile} from './model';

export const letterNeedsReview='Søknadsutkastet må klargjøres. Legg til et konkret eksempel fra din erfaring som passer oppgavene i annonsen.';

export const legacyLetterIntro={
 nb:'Nedenfor er bakgrunnen jeg ønsker å bidra med.',
 en:'My relevant background is outlined below.'
};
const earlierShortClosing={
 nb:'CV-en min følger vedlagt. Jeg tar gjerne en samtale om stillingen og bakgrunnen min.',
 en:'My CV is attached. I would welcome the opportunity to discuss the role and my background with you.'
};
export function hasOutdatedLetterText(letter:string){
 return Object.values(legacyLetterIntro).some(intro=>letter.includes(intro))||
  Object.values(earlierShortClosing).some(closing=>letter.includes(closing));
}

const excludedTopic=/\b(?:trade unions?|labou?r unions?|union (?:rep(?:resentative)?|membership)|fagforen\w*|tillitsvalgt\w*|avyo)\b/i;
const genericWords=new Set(norm('about across also from have into more must only that their them this through with will work working works year years skills experience good excellent strong ability relevant including seeking looking required requirements candidate position role job employer company application employment test ogsaa eller ikke med over skal som til under ved videre arbeid erfaring stilling oppgaver soknad gjerne relevant krav flere').split(' '));
const relatedWords:Record<string,string>={
 analyse:'analysis',analyser:'analysis',analysis:'analysis',
 rapport:'report',rapporter:'report',rapportering:'report',reports:'report',reporting:'report',
 dokumentasjon:'documentation',finans:'finance',financial:'finance',okonomi:'finance'
};
const tokens=(value:string)=>norm(value).split(' ')
 .filter(word=>word.length>=3&&!genericWords.has(word)&&/\p{L}/u.test(word))
 .map(word=>Object.hasOwn(relatedWords,word)?relatedWords[word]:word);
const clean=(value:string)=>plainText(value).replace(/\s+/g,' ').trim();

function facts(value:string){
 return plainText(value).split(/\n+|(?<=[.!?])\s+(?=\p{Lu})/u)
  .map(line=>line.replace(/^\s*[-–•*]+\s*/,'').replace(/\s+/g,' ').trim())
  .filter(line=>line.length>=12&&line.length<=260&&!excludedTopic.test(line));
}

function point(text:string){
 return /[.!?]$/.test(text)?text:text+'.';
}

function lowerStart(text:string){
 return /^[A-ZÆØÅ][a-zæøå]/.test(text)?text[0].toLowerCase()+text.slice(1):text;
}

function experienceSentence(text:string,nb:boolean){
 if(nb){
  if(/^jeg\b/i.test(text))return point(text);
  if(/^(jobbet|arbeidet|vurderte|behandlet|analyserte|kontrollerte|utarbeidet|fulgte|bidro|støttet|forbedret|utviklet|veiledet|bistod|håndterte|ledet|forvaltet|dokumenterte|koordinerte|hadde|har|vurderer|behandler|jobber|arbeider|analyserer|kontrollerer|utarbeider|følger|bidrar|utvikler|veileder|håndterer|dokumenterer)\b/i.test(text))return point('Jeg '+lowerStart(text));
  return point('Arbeidet mitt omfattet '+lowerStart(text));
 }
 if(/^I\b/.test(text))return point(text);
 const verb=text.match(/^(assess|review|prepare|analyse|analyze|support|develop|manage|document|coordinate|improve|process|work|write|maintain|handle|lead)\b/i)?.[0].toLowerCase();
 if(verb)return point('My responsibilities have included '+({write:'writing',lead:'leading',manage:'managing',analyse:'analysing',analyze:'analyzing',prepare:'preparing',coordinate:'coordinating',improve:'improving',handle:'handling'}[verb]||verb+'ing')+text.slice(verb.length));
 if(/^(assessed|reviewed|prepared|analysed|analyzed|supported|developed|managed|documented|coordinated|improved|processed|worked|wrote|maintained|handled|led|was responsible)\b/i.test(text))return point('I '+lowerStart(text));
 return point('My work included '+lowerStart(text));
}

const transferableTopics=[
 {terms:/\b(documentation|records|case files|dokumentasjon|dokumentkontroll|saksdokument\w*)\b/,en:'documentation',nb:'dokumentasjon'},
 {terms:/\b(regulatory requirements|regulations|procedures|regulatory compliance|regelverk|forskrifter|prosedyrer)\b/,en:'working with rules and procedures',nb:'arbeid med regler og prosedyrer'},
 {terms:/\b(analysis|analyse|data analysis|financial analysis|finansiell analyse|dataanalyse)\b/,en:'analysis',nb:'analyse'},
 {terms:/\b(reporting|reports|rapportering|rapporter)\b/,en:'reporting',nb:'rapportering'},
 {terms:/\b(workflow improvements?|process improvements?|arbeidsflyt|prosessforbedring|forbedret arbeidsflyten)\b/,en:'process improvement',nb:'prosessforbedring'}
];
const topics=(value:string)=>transferableTopics.filter(topic=>topic.terms.test(norm(value)));
type ExperienceFact={entry:Profile['experience'][number];text:string;weight:number};

function transferableParagraphs(experience:ExperienceFact[],summary:string|undefined,language:'nb'|'en',company:string){
 const candidates=experience.map(fact=>({...fact,topics:topics(fact.text)}))
  .filter(fact=>fact.topics.length>0)
  .sort((a,b)=>b.weight-a.weight||b.topics.length-a.topics.length);
 const best=candidates[0];
 const second=best&&candidates.slice(1).find(fact=>fact.entry.id===best.entry.id&&norm(fact.text)!==norm(best.text)&&fact.topics.some(topic=>!best.topics.includes(topic)));
 const evidence=best?[best.text,...(second?[second.text]:[])]:summary&&topics(summary).length?[summary]:[];
 if(!evidence.length)return [];
 const nb=language==='nb';
 const organization=best&&clean(best.entry.organization);
 const sentences=evidence.map(value=>experienceSentence(value,nb));
 if(organization)sentences[0]=nb?`Jeg har erfaring fra ${organization}. ${sentences[0]}`:`At ${organization}, ${sentences[0].startsWith('I ')?sentences[0]:lowerStart(sentences[0])}`;
 const namedTopics=[...new Set(evidence.flatMap(topics))].slice(0,2).map(topic=>topic[language]);
 const strengths=new Intl.ListFormat(language).format(namedTopics);
 const closing=nb?`Jeg tar gjerne en samtale om hvordan erfaringen min med ${strengths} kan komme til nytte hos ${company}. CV-en følger vedlagt.`:`I would welcome the opportunity to discuss how my experience with ${strengths} could support the team at ${company}. My CV is attached for your review.`;
 return [sentences.join(' '),closing];
}

const letterFrame=(profile:Profile,job:Job,language:'nb'|'en')=>{
 const nb=language==='nb',role=clean(job.title),company=clean(job.company);
 return {
  greeting:nb?'Til rekrutteringsteamet,':'Dear Hiring Team,',
  opening:nb?`Jeg søker stillingen som ${role} hos ${company}.`:`I am applying for the ${role} position at ${company}.`,
  signoff:(nb?'Med vennlig hilsen':'Kind regards,')+'\n'+profile.name.trim()
 };
};

export function earlierShortLetter(profile:Profile,job:Job,language:'nb'|'en'){
 const {greeting,opening,signoff}=letterFrame(profile,job,language);
 return [greeting,opening,earlierShortClosing[language],signoff].join('\n\n');
}

export function tailoredLetter(profile:Profile,job:Job){
 const selected=sendingProfile(profile);
 const language=profile.onboarding?.letterLanguage||(/\b(og|med)\b.*\b(og|med)\b/i.test(selected.summary+' '+clean(job.content))?'nb':'en');
 const nb=language==='nb';
 const role=clean(job.title),company=clean(job.company);
 const adText=clean(job.content)+' '+role;
 const ad=new Set(tokens(adText));
 const weight=(value:string)=>new Set(tokens(value).filter(word=>ad.has(word))).size;
 const experience=selected.experience.filter(entry=>!excludedTopic.test(entry.title+' '+entry.organization));
 const summary=facts(selected.summary).sort((a,b)=>weight(b)-weight(a))[0];
 const summaryWeight=summary?weight(summary):0;
 const experienceFacts=experience.flatMap(entry=>facts(entry.description).map(text=>({entry,text,weight:weight(text)})));
 const examples=experienceFacts.filter(example=>example.weight>=2||(example.weight===1&&(summaryWeight>0||weight(example.entry.title)>0)))
  .sort((a,b)=>b.weight-a.weight);
 const adPhrase=' '+norm(adText)+' ';
 const skills=[...new Set(phrases(selected.skills.split(/\n(?=[^\n]*(?:trade union|fagforen|tillitsvalgt|avyo))/i)[0]))]
  .filter(skill=>skill.length<=45&&tokens(skill).length&&!excludedTopic.test(skill)&&adPhrase.includes(' '+norm(skill)+' '))
  .slice(0,3);
 const strongest=examples[0];
 const relevantEvidence=!!strongest||summaryWeight>=2||skills.length>=2;
 const {greeting,opening,signoff}=letterFrame(selected,job,language);
 const details=strongest?[
  nb?`Som ${clean(strongest.entry.title)} hos ${clean(strongest.entry.organization)} har jeg jobbet med oppgaver jeg kan bygge videre på i denne stillingen.`:`This role would let me draw on my experience at ${clean(strongest.entry.organization)}.`,
  experienceSentence(strongest.text,nb),
  ...examples.slice(1).filter(example=>example.entry.id===strongest.entry.id&&norm(example.text)!==norm(strongest.text)).slice(0,1).map(example=>experienceSentence(example.text,nb))
 ].join(' '):summary&&summaryWeight>=2?experienceSentence(summary,nb):'';
 const additionalSkills=relevantEvidence?skills.filter(skill=>!norm(details).includes(norm(skill))):[];
 const skillList=new Intl.ListFormat(language).format(additionalSkills);
 const skillSentence=additionalSkills.length?(nb?`Jeg kan bidra med kompetanse i ${skillList}.`:`I can bring experience with ${skillList} to the role.`):'';
 const transferable=relevantEvidence?[]:transferableParagraphs(experienceFacts,summary,language,company);
 const closing=nb?'Jeg utdyper gjerne erfaringen min i en samtale.':'I would welcome the opportunity to discuss my experience with you.';
 const paragraphs=relevantEvidence?[[opening,details].filter(Boolean).join(' '),[skillSentence,closing].filter(Boolean).join(' ')]:
  [opening,...(transferable.length?transferable:[nb?'Jeg legger ved CV-en min og utdyper gjerne bakgrunnen min i en samtale.':'I have included my CV for your review and would be happy to discuss my background with you.'])];
 const letter=[greeting,...paragraphs,signoff].join('\n\n');
 return {language,letter,cvSummary:selected.summary,questions:[],fit:[]};
}
