import {norm,phrases,plainText} from './job-match';
import {personName} from './person-name';
import {unionRole} from './onboarding';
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

const excludedTopic=(value:string)=>unionRole.test(value)||/\b(?:labou?r unions?|union rep)\b/i.test(value);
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
  .filter(line=>line.length>=12&&line.length<=260&&!excludedTopic(line));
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
 /\b(documentation|records|case files|dokumentasjon|dokumentkontroll|saksdokument\w*)\b/,
 /\b(regulatory requirements|regulations|procedures|regulatory compliance|regelverk|forskrifter|prosedyrer)\b/,
 /\b(analysis|analyse|data analysis|financial analysis|finansiell analyse|dataanalyse)\b/,
 /\b(reporting|reports|rapportering|rapporter)\b/,
 /\b(workflow improvements?|process improvements?|arbeidsflyt|prosessforbedring|forbedret arbeidsflyten)\b/
];
const topics=(value:string)=>{
 const normalized=norm(value);
 return transferableTopics.filter(topic=>topic.test(normalized));
};
type ExperienceFact={entry:Profile['experience'][number];text:string;weight:number};

function transferableParagraph(experience:ExperienceFact[],summary:string|undefined,nb:boolean){
 const candidates=experience.map(fact=>({...fact,topics:topics(fact.text)}))
  .filter(fact=>fact.topics.length>0)
  .sort((a,b)=>b.weight-a.weight||b.topics.length-a.topics.length);
 const best=candidates[0];
 const second=best&&candidates.slice(1).find(fact=>fact.entry.id===best.entry.id&&norm(fact.text)!==norm(best.text)&&fact.topics.some(topic=>!best.topics.includes(topic)));
 const evidence=best?[best.text,...(second?[second.text]:[])]:summary&&topics(summary).length?[summary]:[];
 if(!evidence.length)return '';
 const organization=best&&clean(best.entry.organization);
 const sentences=evidence.map(value=>experienceSentence(value,nb));
 if(organization)sentences[0]=nb?`Jeg har erfaring fra ${organization}. ${sentences[0]}`:`At ${organization}, ${sentences[0].startsWith('I ')?sentences[0]:lowerStart(sentences[0])}`;
 return sentences.join(' ');
}

const letterFrame=(profile:Profile,job:Job,language:'nb'|'en')=>{
 const nb=language==='nb',role=clean(job.title),company=clean(job.company);
 return {
  greeting:nb?'Til rekrutteringsteamet,':'Dear Hiring Team,',
  opening:nb?`Jeg søker stillingen som ${role} hos ${company}.`:`I am applying for the ${role} position at ${company}.`,
  signoff:(nb?'Med vennlig hilsen':'Kind regards,')+'\n'+personName(profile.name)
 };
};

export function earlierShortLetter(profile:Profile,job:Job,language:'nb'|'en'){
 const {greeting,opening,signoff}=letterFrame(profile,job,language);
 return [greeting,opening,earlierShortClosing[language],signoff].join('\n\n');
}

// Receives the profile already filtered for sharing with this employer.
export function coverLetterEvidence(selected:Profile,job:Job,language:'nb'|'en'){
 const nb=language==='nb';
 const adText=clean(job.content)+' '+clean(job.title);
 const ad=new Set(tokens(adText));
 const weight=(value:string)=>new Set(tokens(value).filter(word=>ad.has(word))).size;
 const experience=selected.experience.filter(entry=>!excludedTopic(entry.title+' '+entry.organization));
 const summary=facts(selected.summary).sort((a,b)=>weight(b)-weight(a))[0];
 const summaryWeight=summary?weight(summary):0;
 const experienceFacts=experience.flatMap(entry=>facts(entry.description).map(text=>({entry,text,weight:weight(text)})));
 const examples=experienceFacts.filter(example=>example.weight>=2||(example.weight===1&&(summaryWeight>0||weight(example.entry.title)>0)))
  .sort((a,b)=>b.weight-a.weight);
 const adPhrase=' '+norm(adText)+' ';
 const skills=[...new Set(phrases(selected.skills))]
  .filter(skill=>skill.length<=45&&tokens(skill).length&&!excludedTopic(skill)&&adPhrase.includes(' '+norm(skill)+' '))
  .slice(0,3);
 const strongest=examples[0];
 const relevantEvidence=!!strongest||summaryWeight>=2||skills.length>=2;
 const organization=strongest&&clean(strongest.entry.organization);
 const background=organization
  ?nb?`Jeg har erfaring fra ${organization}.`:`This role would let me draw on my experience at ${organization}.`
  :'';
 const details=strongest?[
  background,experienceSentence(strongest.text,nb),
  ...examples.slice(1).filter(example=>example.entry.id===strongest.entry.id&&norm(example.text)!==norm(strongest.text)).slice(0,1).map(example=>experienceSentence(example.text,nb))
 ].filter(Boolean).join(' '):summary&&summaryWeight>=2?experienceSentence(summary,nb):'';
 const additionalSkills=relevantEvidence?skills.filter(skill=>!norm(details).includes(norm(skill))):[];
 const skillList=new Intl.ListFormat(language).format(additionalSkills);
 const skillSentence=additionalSkills.length?(nb?`Jeg kan bidra med kompetanse i ${skillList}.`:`I can bring experience with ${skillList} to the role.`):'';
 return relevantEvidence?[details,skillSentence].filter(Boolean):[transferableParagraph(experienceFacts,summary,nb)].filter(Boolean);
}


const transferExamples=[
 {experience:/\b(documentation|records|dokumentasjon|dokumentkontroll)\b/,advert:/\b(validat\w*|valider\w*)\b/,
  nb:'Jeg vil bruke den samme nøyaktigheten i dokumentasjon og kontroll i valideringsoppgavene dere beskriver.',
  en:'I would bring the same care with documentation and verification to the validation work described in the advert.'},
 {experience:/\b(analysis|analyse|analys\w*|reporting|rapportering|rapporter)\b/,advert:/\b(reporting|reports|rapportering|rapporter)\b/,
  nb:'I rapporteringsarbeidet hos dere vil jeg bruke erfaringen min til å gjøre tall og vurderinger enklere å følge opp.',
  en:'I would use that experience to make figures and assessments clear and easy to follow up in the reporting work you describe.'},
 {experience:/\b(regulatory requirements|regulations|procedures|regelverk|prosedyrer)\b/,advert:/\b(compliance|regulatory|regelverk|etterlevelse)\b/,
  nb:'Jeg vil bruke erfaringen med å vurdere saker opp mot regler i arbeidet med etterlevelse dere beskriver.',
  en:'I would bring my experience of assessing cases against defined rules to the compliance work you describe.'},
];

export function coverLetterBackground(profile:Profile,job:Job,language:'nb'|'en',primary:string[]){
 const nb=language==='nb',paragraphs:string[]=[];
 const used=norm(primary.join(' '));
 const advert=norm(plainText(job.content));
 const transfer=transferExamples.find(example=>example.experience.test(used)&&example.advert.test(advert));
 if(transfer)paragraphs.push(transfer[language]);

 const summary=facts(profile.summary).filter(fact=>!used.includes(norm(fact))).slice(0,2);
 if(summary.length)paragraphs.push(summary.map(fact=>point(fact)).join(' '));
 for(const entry of profile.experience.filter(e=>!excludedTopic(e.title+' '+e.organization)).slice(0,3)){
  const title=clean(entry.title),organization=clean(entry.organization),period=clean(entry.period);
  const work=facts(entry.description).filter(fact=>!used.includes(norm(fact))).slice(0,2);
  const unseenRole=title&&!used.includes(norm(title))||organization&&!used.includes(norm(organization));
  if(!work.length&&!unseenRole)continue;
  const workplace=organization?(nb?'hos ':'at ')+organization:'';
  const position=title
   ?[nb?'Jeg har jobbet som':'I have worked in the role of',title,workplace].filter(Boolean).join(' ')
   :workplace&&(nb?'Jeg har jobbet ':'I have worked ')+workplace;
  const intro=position?point(position+(period?' ('+period+')':'')):'';
  if(intro||work.length)paragraphs.push([intro,...work.map(fact=>experienceSentence(fact,nb))].filter(Boolean).join(' '));
 }

 const list=new Intl.ListFormat(language);
 const skills=phrases(profile.skills).map(clean).filter(item=>item&&item.length<=100&&!excludedTopic(item)&&!used.includes(norm(item)));
 const education=profile.education
  .filter(entry=>!excludedTopic([entry.title,entry.organization,entry.description].join(' ')))
  .filter(entry=>entry.title.trim()||entry.organization.trim())
  .slice(0,2)
  .map(entry=>{
   const course=[clean(entry.title),clean(entry.organization)].filter(Boolean).join(nb?' ved ':' at ');
   const example=facts(entry.description).find(fact=>!used.includes(norm(fact)));
   const intro=point((nb?'Utdanningen min omfatter ':'My education includes ')+course);
   return example?intro+' '+point(example):intro;
  });
 const languages=phrases(profile.languages).map(clean).filter(item=>item&&item.length<=75);
 const supporting=[
  skills.length?point((nb?'Jeg har også kompetanse innen ':'I also bring skills in ')+list.format([...new Set(skills)].slice(0,7))):'',
  ...education,
  languages.length?point((nb?'Jeg har språkkunnskaper i ':'My language skills include ')+list.format([...new Set(languages)].slice(0,5))):'',
 ].filter(Boolean).join(' ');
 if(supporting)paragraphs.push(supporting);
 return paragraphs;
}
