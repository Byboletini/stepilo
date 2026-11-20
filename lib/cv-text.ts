import {importedCvSchema,type ImportedCv} from './cv-model';
import type {Entry} from './model';
import months from './i18n/months.json';

export const CV_TEXT_LIMIT=80_000;
export type LocalCvResult={profile:ImportedCv;questions:string[];changes:string[];text:string};
type Section='summary'|'experience'|'education'|'skills'|'languages'|'other';
const headings:Record<Section,RegExp>={
 summary:/^(profil(?:tekst)?|sammendrag|om meg|nøkkelkvalifikasjoner|profile|personal profile|professional (?:profile|summary)|summary|about me|objective|kurzprofil|über mich|profil professionnel|résumé professionnel|à propos|perfil(?: profesional)?|resumen|rreth meje|përmbledhje)$/iu,
 experience:/^(arbeidserfaring|arbeids(?:historikk|forhold)|yrkeserfaring|erfaring|work (?:experience|history)|professional experience|employment(?: history)?|experience|berufserfahrung|beruflicher werdegang|expérience(?:s)?(?: professionnelle(?:s)?)?|experiencia(?: laboral| profesional)?|përvoj[ëa](?: e punës| profesionale)?)$/iu,
 education:/^(utdanning(?: og kurs)?|utdannelse|education(?: and (?:training|qualifications))?|academic (?:background|qualifications)|ausbildung|bildung|studium|formation(?:s)?(?: et diplômes)?|(?:educación|formación)(?: académica)?|arsim(?:i)?|edukimi)$/iu,
 skills:/^(kompetanse|ferdigheter|tekniske ferdigheter|skills|key skills|technical skills|(?:core )?competenc(?:ies|es)|kenntnisse|fähigkeiten|kompetenzen|compétences(?: techniques)?|habilidades|competencias|aftësi(?:të)?(?: teknike)?)$/iu,
 languages:/^(språk|languages?|sprachen|langues?|idiomas|gjuhë(?:t)?)$/iu,
 other:/^(referanser|references|interests|hobbies|interesser|certifications?|certificates?|sertifiseringer|kurs|courses|awards|publications|projects|prosjekter|contact(?: details| information)?|kontakt(?:informasjon)?|personal (?:details|information)|personalien|coordonnées|datos personales)$/iu,
};
const heading=(line:string):Section|undefined=>{const s=line.replace(/[:：]\s*$/u,'').trim();return (Object.keys(headings) as Section[]).find(k=>headings[k].test(s));};
const year='(?:19|20)\\d{2}';
const monthNames=[...new Set(Object.values(months).flatMap(values=>Object.values(values)).flatMap(name=>[name,name.slice(0,3)]).concat('sept'))].sort((a,b)=>b.length-a.length).join('|');
const date='(?:(?:\\d{1,2}[./]){1,2}|(?:'+monthNames+')\\.?\\s+)?'+year;
const periodPattern=new RegExp(date+'\\s*(?:[-–—−]|\\bto\\b|\\btil\\b|\\bbis\\b|\\bau\\b|\\ba\\b)\\s*(?:'+date+'|present|current|now|nå|dags dato|pågående|heute|aktuell|aujourd’hui|aujourd\'hui|présent|actualidad|actual|sot|vazhdim)','iu');
const singleDate=new RegExp('^'+date+'$','iu');
const period=(line:string)=>{const clean=line.replace(/^[\s[\]()]+|[\s[\]()]+$/gu,'');return line.match(periodPattern)?.[0]||(singleDate.test(clean)?clean:'');};
const bullet=(line:string)=>/^\s*[•●▪◦*\-–]\s/u.test(line);

function entries(lines:string[],maximum:number,questions:Set<string>):Entry[]{
 const blocks:string[][]=[];let current:string[]=[];
 const flush=()=>{if(current.some(s=>s.trim()))blocks.push(current);current=[];};
 for(const line of lines){
  if(!line.trim()){flush();continue;}
  // Repeated date-first entries also work when the PDF has no blank lines.
  if(period(line)&&current.some(s=>period(s))){
   if(period(line)===line.trim()&&!period(current[0]||'')){
    // A date below a new title/employer belongs to those lines.
    let start=current.length;while(start>0&&current.length-start<2&&!bullet(current[start-1])&&!period(current[start-1])&&current[start-1].length<160)start--;
    const next=current.splice(start);flush();current=next;
   }else flush();
  }
  current.push(line);
 }
 flush();
 // A blank paragraph between a date/title and its description is common in Word.
 const joined:string[][]=[];
 for(const block of blocks){const previous=joined.at(-1);if(previous&&(!block.some(s=>period(s)))&&(bullet(block[0])||previous.every(s=>!!period(s))))previous.push(...block);else joined.push(block);}
 if(joined.length>maximum)questions.add('Noen felt er for lange eller det er for mange oppføringer. Hele teksten er tilgjengelig under «Teksten fra filen».');
 return joined.slice(0,maximum).map(block=>{
  const date=block.map(period).find(Boolean)||'';
  const content=block.map(line=>line.replace(period(line),'').replace(/^[\s|,;:()–—\[\]-]+|[\s|,;:()–—\[\]-]+$/gu,'')).filter(Boolean);
  const first=content.shift()||'';let title=first,organization='';
  const split=first.split(/\s+[|@]\s+|\t+/u);
  if(split.length===2){[title,organization]=split;}
  else if(content[0]&&!bullet(content[0])&&content[0].length<=120&&!/[.!?]$/u.test(content[0]))organization=content.shift()!;
  const description=content.join('\n');
  if(title.length>200||organization.length>200||description.length>4000)questions.add('Noen felt er for lange eller det er for mange oppføringer. Hele teksten er tilgjengelig under «Teksten fra filen».');
  return {id:crypto.randomUUID(),title:title.slice(0,200),organization:organization.slice(0,200),period:date.slice(0,100),description:description.slice(0,4000)};
 }).filter(e=>e.title||e.organization||e.description);
}

export function parseCvText(source:string):LocalCvResult{
 if(source.length>CV_TEXT_LIMIT)throw Error('CV-en inneholder for mye tekst. Bruk en kortere versjon på maksimalt 80 000 tegn.');
 const text=source.normalize('NFC').replace(/\r\n?/g,'\n').replace(/\u0000/g,'').replace(/[\t ]+$/gm,'').replace(/\n{4,}/g,'\n\n\n').trim();
 if((text.match(/[\p{L}\p{N}]/gu)||[]).length<20)throw Error('Vi fant ikke nok lesbar tekst. Bruk en PDF med markerbar tekst, en Word-fil (.docx), eller fyll ut CV-byggeren manuelt.');
 const sections:Record<Section,string[]>={summary:[],experience:[],education:[],skills:[],languages:[],other:[]};const intro:string[]=[];let active:Section|undefined;let seenMain=false;
 for(const raw of text.split('\n')){const line=raw.trim();const next=heading(line);if(next){active=next;if(next!=='other')seenMain=true;continue;}if(active)sections[active].push(line);if(!seenMain)intro.push(line);}
 const questions=new Set<string>(['Kontroller navn, stillingstitler, arbeidsgivere og datoer før du bruker opplysningene.']);
 const limited=(value:string,max:number)=>{if(value.length>max)questions.add('Noen felt er for lange eller det er for mange oppføringer. Hele teksten er tilgjengelig under «Teksten fra filen».');return value.slice(0,max);};
 const profile:ImportedCv={name:'',headline:'',email:'',phone:'',location:'',summary:'',skills:'',languages:'',experience:[],education:[]};
 const email=text.match(/[\p{L}\p{N}._%+\-]+@[\p{L}\p{N}.\-]+\.[a-z]{2,}/iu)?.[0]||'';
 if(importedCvSchema.shape.email.safeParse(email).success)profile.email=email;
 const contact=intro.concat(sections.other);
 const phoneLine=contact.find(s=>/^(?:telefon|phone|mobile|mobil|tel(?:ephone)?|téléphone|teléfono)\s*[:：]/iu.test(s));
 const phone=(phoneLine?.replace(/^[^:：]+[:：]\s*/u,'')||contact.find(s=>/^\+?[\d ()\-./]{8,30}$/.test(s)&&!period(s))||'').trim();
 if((phone.match(/\d/g)||[]).length>=7&&(phone.match(/\d/g)||[]).length<=15)profile.phone=limited(phone,80);
 profile.location=limited(contact.find(s=>/^(?:bosted|adresse|address|location|wohnort|lieu|dirección|vendbanimi)\s*[:：]/iu.test(s))?.replace(/^[^:：]+[:：]\s*/u,'')||'',160);
 const candidates=intro.filter(s=>s&&!/[@\d:：/|]/u.test(s)&&!heading(s)&&!/^(?:curriculum vitae|cv|résumé|resume|contact|kontakt)$/iu.test(s));
 const name=candidates[0]||'';
 if(name.length<=100&&name.split(/\s+/).length>=2&&name.split(/\s+/).length<=6&&!/[.!?;]/u.test(name)){profile.name=name;const headline=candidates[1];if(headline&&headline.length<=200)profile.headline=headline;}
 profile.summary=limited(sections.summary.join('\n').trim(),5000);
 profile.skills=limited(sections.skills.join('\n').trim(),4000);
 profile.languages=limited(sections.languages.join('\n').trim(),1000);
 profile.experience=entries(sections.experience,30,questions);profile.education=entries(sections.education,20,questions);
 if(!profile.experience.length&&!profile.education.length)questions.add('Vi fant ikke tydelige seksjoner for arbeidserfaring eller utdanning. Bruk teksten fra filen til å fylle ut de manglende feltene.');
 return {profile:importedCvSchema.parse(profile),questions:[...questions],changes:[],text};
}
