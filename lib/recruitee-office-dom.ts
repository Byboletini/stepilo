import {pendingChallenge} from './portal-challenge';
import {portalLanguage} from './portal-language';
import {recruiteeApplicantFields,type RecruiteeOfficeForm} from './recruitee-location';

export type OfficePacket={
 office:RecruiteeOfficeForm;title:string;selected:string[];
 profile:{name:string;email:string;phone:string};letter:string;
 cv:{name:string;digest:string;bytes?:string};letterFile:{name:string;digest:string;bytes?:string};
};

export async function recruiteeOfficeDOM(
 p:OfficePacket & {mode:'check'|'fill'|'inspect'|'execute'|'receipt';expected?:string},
 challenge:typeof pendingChallenge,receiptPattern:RegExp,recognized:readonly string[],
){
 const text=(value:string)=>value.replace(/\s+/g,' ').trim();
 const expectedUrl=new URL(p.office.url);
 const form=document.querySelector<HTMLFormElement>('form#offer-application-form');
 const fail=(message:string)=>({blocked:message});
 if(location.origin!==expectedUrl.origin)return fail('Arbeidsgiveren eller stillingen er endret. Kontroller mottakeren før du deler CV-en.');
 if(p.mode==='receipt'){
  const posting=expectedUrl.pathname.replace(/\/c\/new\/?$/,'');
  if(location.pathname!==posting&&!location.pathname.startsWith(posting+'/'))return {confirmed:false};
  const receipt=Array.from(document.querySelectorAll('h1,h2,h3,[role=status],[aria-live=assertive] p')).map(node=>text(node.textContent||'')).find(value=>value.length<=300&&(receiptPattern.test(value)||/bedankt voor (je|uw) sollicitatie|sollicitatie is (succesvol )?verzonden/i.test(value)));
  const confirmed=!form&&!!receipt;
  return {confirmed,evidence:confirmed?receipt:undefined,challenge:!confirmed&&!!challenge()};
 }
 const security=challenge();if(security)return {blocked:security,challenge:true};
 if(location.pathname.replace(/\/$/,'')!==expectedUrl.pathname.replace(/\/$/,'')||!form)return {waiting:true};
 if(!Array.from(document.querySelectorAll('h1')).some(node=>text(node.textContent||'')===text(p.title)))return fail('Arbeidsgiveren eller stillingen er endret. Kontroller mottakeren før du deler CV-en.');
 const submitters=form.querySelectorAll<HTMLButtonElement>('button[type=submit][data-testid="submit-application-form-button"]');
 if(submitters.length!==1||new URL(form.action,location.href).origin!==location.origin||submitters[0].hasAttribute('formaction'))return fail('Send-knappen kunne ikke bekreftes. Ingen søknad er sendt.');
 const controls=Array.from(form.querySelectorAll('input,textarea,select')) as (HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement)[];
 const fields=controls.filter(field=>!field.disabled);
 const get=(name:string)=>fields.find(field=>field.name===name);
 const unknown=fields.find(field=>field.required&&!recognized.includes(field.name));
 if(unknown){const label=Array.from(unknown.labels||[]).map(item=>text(item.textContent||'')).join(' ').slice(0,180);return fail(label?'Arbeidsgiveren krever et ekstra felt: '+label:'Arbeidsgiveren krever et ekstra felt som Hirlo ikke kan fylle ut.');}
 const name=get('candidate.name'),email=get('candidate.email'),phone=get('candidate.phone'),letter=get('candidate.coverLetter');
 const cv=get('candidate.cv'),letterFile=get('candidate.coverLetterFile');
 if(!(name instanceof HTMLInputElement&&email instanceof HTMLInputElement&&cv instanceof HTMLInputElement&&cv.type==='file')||
    (phone&&!(phone instanceof HTMLInputElement))||(letter&&!(letter instanceof HTMLTextAreaElement))||
    (letterFile&&!(letterFile instanceof HTMLInputElement&&letterFile.type==='file'))||(!letter&&!letterFile))return fail('Arbeidsgiverens CV- eller søknadsfelt er endret. Ingen søknad er sendt.');
 const choices=fields.filter((field):field is HTMLInputElement=>field instanceof HTMLInputElement&&field.name==='candidate.locations.value');
 const liveOptions=choices.map(choice=>({value:choice.value,label:Array.from(choice.labels||[]).map(label=>text(label.textContent||'')).join(' ')}));
 if(choices.some(choice=>choice.type!==(p.office.multiple?'checkbox':'radio'))||JSON.stringify(liveOptions)!==JSON.stringify(p.office.options))return fail('Arbeidsstedene i skjemaet er endret. Åpne gjennomgangen på nytt og velg igjen.');
 if(!p.selected.length||!p.office.multiple&&p.selected.length!==1||p.selected.some(value=>!choices.some(choice=>choice.value===value)))return fail('Velg et arbeidssted fra arbeidsgiverens skjema.');
 if(p.mode==='check')return {ready:true};

 const update=(field:HTMLInputElement|HTMLTextAreaElement,value:string)=>{
  const prototype=field instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype,'value')!.set!.call(field,value);
  field.dispatchEvent(new Event('input',{bubbles:true}));field.dispatchEvent(new Event('change',{bubbles:true}));
 };
 const upload=(field:HTMLInputElement,file:{name:string;bytes?:string})=>{
  if(!file.bytes)throw Error('Missing document bytes');
  const bytes=Uint8Array.from(atob(file.bytes),char=>char.charCodeAt(0));
  const transfer=new DataTransfer();transfer.items.add(new File([bytes],file.name,{type:'application/pdf'}));
  field.files=transfer.files;field.dispatchEvent(new Event('change',{bubbles:true}));
 };
 if(p.mode==='fill'){
  update(name,p.profile.name);update(email,p.profile.email);if(phone&&p.profile.phone)update(phone,p.profile.phone);
  if(letter)update(letter,p.letter);
  upload(cv,p.cv);if(letterFile)upload(letterFile,p.letterFile);
  for(const choice of choices){if(choice.checked!==p.selected.includes(choice.value)&&(p.office.multiple||p.selected.includes(choice.value)))choice.click();}
  return {filled:true};
 }
 const phoneDigits=(value:string)=>value.replace(/\D/g,'');
 if(name.value.trim()!==p.profile.name.trim()||email.value.trim().toLowerCase()!==p.profile.email.trim().toLowerCase()||
    (phone&&p.profile.phone&&phoneDigits(phone.value)!==phoneDigits(p.profile.phone))||(letter&&letter.value.trim()!==p.letter.trim())||
    choices.some(choice=>choice.checked!==p.selected.includes(choice.value)))return fail('Skjemaet har endret kontaktopplysningene eller arbeidsstedet. Ingen søknad er sendt.');
 if(fields.some(field=>field.name!=='candidate.locations.value'&&!field.validity.valid))return fail('Kontroller opplysningene. Arbeidsgiveren godtar ikke alle feltene i skjemaet.');
 const matchesFile=async(field:HTMLInputElement,expected:{name:string;digest:string})=>{
  const file=field.files?.[0];if(!file||file.name!==expected.name)return false;
  const hash=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
  return Array.from(new Uint8Array(hash),byte=>byte.toString(16).padStart(2,'0')).join('')===expected.digest;
 };
 if(!await matchesFile(cv,p.cv)||letterFile&&!await matchesFile(letterFile,p.letterFile))return fail('Vedleggene samsvarer ikke med søknaden din. Ingen søknad er sendt.');
 if(fields.some(field=>field instanceof HTMLInputElement&&['checkbox','radio'].includes(field.type)&&field.name!=='candidate.locations.value'&&field.checked))return fail('Skjemaet inneholder et ekstra valg som må kontrolleres før sending.');
 const signature=JSON.stringify([expectedUrl.href,p.selected,p.profile,p.cv.digest,p.letterFile.digest,fields.filter(field=>!(field instanceof HTMLInputElement)||!['hidden','file','checkbox','radio'].includes(field.type)).map(field=>[field.name,field.value])]);
 if(p.mode==='inspect')return {signature,label:'Send søknad',fields:p.office.options.filter(option=>p.selected.includes(option.value)).map(option=>({label:p.office.label,value:option.label}))};
 const lastChallenge=challenge();if(lastChallenge)return {blocked:lastChallenge,challenge:true};
 if(signature!==p.expected||submitters[0].disabled)return fail('Skjemaet er endret eller ikke klart til sending. Kontroller igjen.');
 submitters[0].click();return {performed:true};
}

const officeScript=(payload:object)=>
 `(${recruiteeOfficeDOM.toString()})(${JSON.stringify(payload)},(${pendingChallenge.toString()}),(${portalLanguage.toString()})().receipt,${JSON.stringify(recruiteeApplicantFields)})`;

export const recruiteeOfficeScript=(payload:Parameters<typeof recruiteeOfficeDOM>[0])=>officeScript(payload);
export const recruiteeOfficeReceiptScript=(url:string)=>officeScript({office:{url},mode:'receipt'});
