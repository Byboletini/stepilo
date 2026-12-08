import {recipientDOM,type PortalRecipient} from './portal-recipient';
import {pendingChallenge} from './portal-challenge';
import type {PortalPrivacyNotice} from './portal-privacy';
export type SmartRecruitersPayload={recipient:PortalRecipient;mode:'inspect'|'fill'|'advance'|'review'|'send'|'receipt';expected?:string;name?:string;email?:string;phone?:string;phoneCountry?:string;location?:string;letter?:string;cv?:string;cvName?:string;cvDigest?:string;cvPreviouslyUploaded?:boolean;privacyNotice?:PortalPrivacyNotice;answers?:{key:string;label:string;value:string|boolean}[]};

// Serialized with helpers as parameters so the production minifier cannot
// introduce references to server-only imports inside the employer page.
export async function smartRecruitersDOM(p:SmartRecruitersPayload,checkRecipient:typeof recipientDOM,checkChallenge:typeof pendingChallenge){
 const fail=(blocked:string)=>({blocked});
 if(!checkRecipient(p.recipient))return fail('Mottakeren eller stillingen er endret. Ingen nye opplysninger deles.');
 const all=(root:Document|ShadowRoot|Element):Element[]=>[...(root instanceof Element&&root.shadowRoot?all(root.shadowRoot):[]),...Array.from(root.querySelectorAll('*')).flatMap(e=>[e,...(e.shadowRoot?all(e.shadowRoot):[])])];
 const elements=all(document),visible=(e:Element)=>!!e.getClientRects().length;
 const text=(root:Node):string=>Array.from(root instanceof HTMLSlotElement?root.assignedNodes({flatten:true}):root.childNodes).map(n=>n.nodeType===3?n.textContent||'':n instanceof Element?text(n)+(n.shadowRoot?text(n.shadowRoot):''):'').join(' ');
 const norm=(value:string)=>value.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
 const hosts=(e:Element)=>{const out:Element[]=[];let node:Element|null=e;for(let i=0;i<15&&node;i++){out.push(node);node=node.parentElement||((node.getRootNode() as ShadowRoot).host||null);}return out;};
 const question=(e:Element)=>{
  for(const host of hosts(e)){const inline=host.querySelector('[slot="label-content"]')?.textContent?.trim();if(inline&&['SPL-RADIO-GROUP','SPL-CHECKBOX','SPL-INPUT','SPL-AUTOCOMPLETE'].includes(host.tagName))return norm(inline);const label=host.getAttribute('label')||host.getAttribute('aria-label');if(label)return norm(label.replace(/^(select|wybierz)\s+/i,''));}
  const input=e as HTMLInputElement;return norm(Array.from(input.labels||[]).map(l=>text(l)).join(' ')||e.getAttribute('aria-label')||input.name||input.id);
 };
 const fields=elements.filter(e=>/^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName)&&visible(e)&&!(e as HTMLInputElement).disabled) as ((HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement)&Element)[];
 for(const [provider,response] of [['recaptcha','g-recaptcha-response'],['hcaptcha','h-captcha-response'],['challenges.cloudflare','cf-turnstile-response']]){
  if(elements.some(e=>e.tagName==='IFRAME'&&visible(e)&&(e.getAttribute('src')||'').includes(provider))&&!elements.some(e=>e.getAttribute('name')===response&&!!(e as HTMLInputElement).value?.trim()))return fail('Fullfør sikkerhetskontrollen i portalvinduet, og trykk «Fortsett utfyllingen».');
 }
 if(fields.some(e=>e instanceof HTMLInputElement&&e.type==='password'||e.getAttribute('autocomplete')==='one-time-code'))return fail('Innlogging eller engangskode må fullføres av deg.');
 const challenge=checkChallenge();if(challenge)return fail(challenge);
 const buttons=elements.filter(e=>e.tagName==='BUTTON'&&visible(e)&&!(e as HTMLButtonElement).disabled) as HTMLButtonElement[];
 const buttonText=(e:Element)=>norm(text(e)||e.getAttribute('aria-label')||'');
 const next=buttons.filter(e=>/^(next|continue|dalej|neste|fortsett)$/.test(buttonText(e)));
 const submit=buttons.filter(e=>/^(submit|submit application|send application|apply|apply now|send|wyślij|wyslij|wyślij aplikację|wyslij aplikacje|aplikuj|prześlij|przeslij)$/.test(buttonText(e)));
 const headings=elements.filter(e=>visible(e)&&(/^H[1-3]$/.test(e.tagName)||e.getAttribute('role')==='status'||e.tagName==='SPL-TYPOGRAPHY-TITLE')).map(e=>norm(text(e)));
 const receipt=headings.find(v=>/application (has been |was )?(successfully )?(submitted|received)|thank you for (your application|applying)|dziękujemy za (aplikację|zgłoszenie)|aplikacja.*(wysłana|przesłana)|søknaden.*(sendt|mottatt)/i.test(v));
 const profile=fields.some(e=>e.id==='first-name-input');
 if(receipt&&!profile&&!next.length&&!submit.length&&!fields.some(e=>/e.?mail/.test(question(e))))return {confirmed:true,evidence:receipt.slice(0,500),phase:'receipt'};
 if(p.mode==='receipt')return {confirmed:false};
 const required=(e:Element)=>!!(e as HTMLInputElement).required||e.getAttribute('aria-required')==='true'||hosts(e).slice(0,6).some(h=>h.hasAttribute('required'));
 const key=(e:Element)=>e.id||e.getAttribute('name')||question(e);
 const choiceHost=(e:Element)=>!profile?hosts(e).find(h=>h.tagName==='SPL-AUTOCOMPLETE'):undefined;
 const optionLabel=(e:Element)=>norm(e.getAttribute('label')||e.querySelector('[title]')?.getAttribute('title')||text(e));
 const choiceOptions=(e:Element)=>{const menu=elements.find(m=>m.id==='menu-'+e.id);return menu?all(menu).filter(o=>o.tagName==='SPL-SELECT-OPTION'&&visible(o)):[];};
 const radioGroups=elements.filter(e=>e.tagName==='SPL-RADIO-GROUP'&&visible(e));
 const radioOptions=(group:Element)=>Array.from(group.querySelectorAll('spl-radio')).filter(visible);
 const metadata=[...fields.filter(e=>!['hidden','file','submit','button'].includes((e as HTMLInputElement).type)).map(e=>({key:key(e),label:question(e),kind:choiceHost(e)?'choice':e instanceof HTMLSelectElement?'select':(e as HTMLInputElement).type||'text',required:required(e),value:e.value,checked:e instanceof HTMLInputElement&&e.type==='checkbox'?e.checked:undefined,options:e instanceof HTMLSelectElement?Array.from(e.options).map(o=>({value:o.value,label:o.text})):choiceHost(e)?choiceOptions(e).map(o=>({value:o.getAttribute('value')||'',label:optionLabel(o)})):undefined})),...radioGroups.map(g=>({key:'radio:'+question(g),label:question(g),kind:'radio',required:required(g),value:radioOptions(g).find(o=>o.getAttribute('aria-checked')==='true')?.getAttribute('label')||'',checked:undefined,options:radioOptions(g).map(o=>({value:o.getAttribute('value')||'',label:o.getAttribute('label')||''}))}))];
 const signature=JSON.stringify({company:p.recipient.board,publication:p.recipient.publicationId,phase:profile?'profile':'questions',fields:metadata,buttons:[...next,...submit].map(buttonText)});
 const privacyLinks=elements.filter(e=>e instanceof HTMLAnchorElement&&visible(e)&&/privacy|prywatno|personvern/.test(norm(e.textContent||''))).map(e=>({label:(e.textContent||'').trim(),url:(e as HTMLAnchorElement).href})).slice(0,8);
 if(p.mode==='inspect')return {phase:profile?'profile':'questions',signature,fields:metadata,hasNext:next.length===1,hasSubmit:submit.length===1,privacyLinks};
 const change=(e:EventTarget)=>{e.dispatchEvent(new Event('input',{bubbles:true,composed:true}));e.dispatchEvent(new Event('change',{bubbles:true,composed:true}));};
 const put=(e:HTMLInputElement|HTMLTextAreaElement,value:string)=>{if(e.value===value)return;Object.getOwnPropertyDescriptor(e instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,'value')?.set?.call(e,value);change(e);};
 const allowedValues=(value:string|boolean)=>typeof value==='boolean'?(value?['yes','ja','tak']:['no','nei','nie']):value==='I prefer not to say'?['i prefer not to say','prefer not to say','i do not wish to answer','prefer not to answer','ønsker ikke å oppgi']:[norm(value)];
 const resume=elements.find(e=>e.tagName==='OC-RESUME-UPLOAD');
 const cvInputs=elements.filter(e=>e instanceof HTMLInputElement&&e.type==='file'&&hosts(e).some(h=>h===resume)) as HTMLInputElement[];
 const knownAttachment=()=>!!p.cvPreviouslyUploaded&&!!p.cvName&&!!resume&&text(resume).includes(p.cvName);
 const isReviewedPrivacy=(e:Element)=>!!p.privacyNotice&&question(e)===norm(p.privacyNotice.label)&&privacyLinks.some(l=>l.url===p.privacyNotice!.url);
 if(p.mode==='fill'){
  if(profile){
   const names=p.name?.trim().split(/\s+/)||[];
   for(const [id,value] of [['first-name-input',names[0]],['last-name-input',names.slice(1).join(' ')],['email-input',p.email],['confirm-email-input',p.email],['hiring-manager-message-input',p.letter]] as const){const field=fields.find(e=>e.id===id);if(field&&value)put(field as HTMLInputElement|HTMLTextAreaElement,value);}
   const city=fields.find(e=>/\bcity\b|miejscowo|bostedsby/.test(question(e))) as HTMLInputElement|undefined;
   if(city&&p.location){
    const cityMenu=elements.find(e=>e.id==='menu-'+city.id),manual=cityMenu&&all(cityMenu).find(e=>e instanceof HTMLAnchorElement&&visible(e)&&/enter.{0,30}manually|wpisz.{0,20}ręcznie|wpisz.{0,20}recznie/.test(norm(text(e))));
    if(manual){(manual as HTMLElement).click();return {progress:true,action:'city-manual'};}
    if(city.value.trim()!==p.location.trim()){city.focus();put(city,p.location);return {progress:true,action:'city'};}
   }
   const phoneHost=elements.find(e=>e.tagName==='SPL-PHONE-FIELD');
   if(phoneHost&&p.phone){
    const digits=p.phone.replace(/[ ()-]/g,'');if(!/^\+\d{7,15}$/.test(digits))return fail('Telefonnummeret må ha en bekreftet internasjonal landskode.');
    const options=all(phoneHost).filter(e=>e.tagName==='SPL-SELECT-OPTION').map(e=>({element:e,country:e.getAttribute('value')||'',code:text(e).match(/\+\s*(\d{1,4})/)?.[1]||''})).filter(o=>o.code&&digits.startsWith('+'+o.code));
    const longest=Math.max(...options.map(o=>o.code.length),0),dial=options.filter(o=>o.code.length===longest),matching=dial.length>1&&p.phoneCountry?dial.filter(o=>o.country===p.phoneCountry):dial;
    if(matching.length!==1)return fail('Telefonens landskode kan ikke velges entydig. Kontroller telefonfeltet.');
    const selected=matching[0];let current='';try{current=JSON.parse(phoneHost.getAttribute('value')||'{}').country||'';}catch{}
    if(current!==selected.country){if(visible(selected.element)){(selected.element as HTMLElement).click();return {progress:true,action:'phone-country'};}const button=all(phoneHost).find(e=>e.tagName==='BUTTON'&&e.getAttribute('role')==='combobox'&&visible(e));if(!button)return fail('Landskodevalget kunne ikke åpnes.');(button as HTMLElement).click();return {progress:true,action:'phone-country-open'};}
    const phone=all(phoneHost).find(e=>e instanceof HTMLInputElement&&e.type==='tel'&&visible(e)) as HTMLInputElement|undefined;if(!phone)return fail('Telefonfeltet kunne ikke gjenkjennes.');put(phone,digits.slice(selected.code.length+1));
   }
   if(cvInputs.length!==1)return fail('CV-feltet kunne ikke gjenkjennes entydig.');const cv=cvInputs[0];
   if(resume&&all(resume).some(e=>visible(e)&&/SPINNER|LOADING/.test(e.tagName)))return {progress:true,action:'cv-pending'};
   if(p.cv&&!cv.files?.length&&!knownAttachment()){const bytes=Uint8Array.from(atob(p.cv),c=>c.charCodeAt(0)),sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');if(sha!==p.cvDigest)return fail('CV-innholdet avviker fra den godkjente pakken.');const transfer=new DataTransfer();transfer.items.add(new File([bytes],p.cvName||'CV.pdf',{type:'application/pdf'}));cv.files=transfer.files;change(cv);return {progress:true,action:'cv-upload',cvDigest:sha};}
  }
  let filled=0;
  for(const answer of p.answers||[]){
   const group=radioGroups.find(g=>'radio:'+question(g)===answer.key&&question(g)===answer.label);
   if(group){const options=radioOptions(group).filter(o=>allowedValues(answer.value).includes(norm(o.getAttribute('label')||'')));if(options.length!==1)return fail('Svaralternativene til et spørsmål er endret.');if(options[0].getAttribute('aria-checked')!=='true')(options[0] as HTMLElement).click();filled++;continue;}
   const matching=fields.filter(e=>key(e)===answer.key&&question(e)===answer.label);if(matching.length!==1)return fail('Et spørsmål i skjemaet er endret. Ingen nye svar er fylt inn.');const field=matching[0],type=(field as HTMLInputElement).type;
   if(type==='checkbox')return fail('Et nytt samtykke må gjennomgås i det konkrete skjemaet.');
   if(type==='radio')return fail('Denne svargruppen må gjennomgås.');
   if(choiceHost(field)){
    const choices=choiceOptions(field),allowed=allowedValues(answer.value),found=choices.filter(o=>allowed.includes(optionLabel(o)));
    if(found.length===1){(found[0] as HTMLElement).click();return {progress:true,action:'choice'};}
    if(field.value&&allowed.includes(norm(field.value))&&field.getAttribute('aria-expanded')!=='true'){filled++;continue;}
    if(choices.length){if(answer.value==='No proficiency'&&required(field)&&choices.every(o=>/^[abc][12]$/i.test(optionLabel(o))))return {ineligible:'Hoppet over: skjemaet krever et språk som ikke er oppgitt i profilen.'};return fail('Et påkrevd svaralternativ finnes ikke for de oppgitte profilfaktaene.');}
    field.focus();(field as HTMLElement).click();return {progress:true,action:'open-choice'};
   }
   if(field instanceof HTMLSelectElement){const allowed=allowedValues(answer.value),option=Array.from(field.options).filter(o=>o.value&&allowed.includes(norm(o.text)));if(option.length!==1)return fail('Et svaralternativ er endret.');field.value=option[0].value;change(field);}
   else{if(typeof answer.value==='boolean'&&!['text','textarea'].includes(type))return fail('Spørsmålstypen er endret.');put(field as HTMLInputElement|HTMLTextAreaElement,typeof answer.value==='boolean'?(answer.value?'Yes':'No'):answer.value);}
   filled++;
  }
  if(p.privacyNotice){const checkboxes=fields.filter(e=>(e as HTMLInputElement).type==='checkbox'&&isReviewedPrivacy(e));if(checkboxes.length>1)return fail('Personvernvalget kan ikke gjenkjennes entydig.');if(checkboxes[0]&&!(checkboxes[0] as HTMLInputElement).checked)(checkboxes[0] as HTMLInputElement).click();}
  return {filled,phase:profile?'profile':'questions',signature};
 }
 if(p.mode!=='review'&&p.expected!==signature)return fail('Skjemaet eller svarene er endret etter kontrollen.');
 if(elements.some(e=>visible(e)&&e instanceof HTMLAnchorElement&&/terms (of|and)|terms$|conditions|vilkår|vilkar|warunki|regulamin/.test(norm(text(e)))))return fail('Nye vilkår må gjennomgås i det konkrete skjemaet.');
 if(elements.some(e=>visible(e)&&['P','LABEL','SPL-TYPOGRAPHY-BODY'].includes(e.tagName)&&/by (clicking|submitting).{0,150}(agree|accept)|klikk.{0,80}godtar|akceptuj.{0,80}regulamin/.test(norm(text(e)))))return fail('Sendeknappen innebærer et nytt samtykke eller vilkår som må gjennomgås.');
 if(fields.some(e=>(e as HTMLInputElement).type==='checkbox'&&((e as HTMLInputElement).checked||required(e))&&!isReviewedPrivacy(e)))return fail('Et nytt samtykke eller avkrysningsvalg må gjennomgås.');
 if(fields.some(e=>required(e)&&((e as HTMLInputElement).type==='checkbox'?!(e as HTMLInputElement).checked:(e as HTMLInputElement).type==='radio'?true:(e as HTMLInputElement).type==='file'?!(e as HTMLInputElement).files?.length&&!knownAttachment():!e.value.trim()))||radioGroups.some(g=>required(g)&&!radioOptions(g).some(o=>o.getAttribute('aria-checked')==='true')))return fail('Et påkrevd felt mangler.');
 if(fields.some(e=>!['hidden','file','submit','button'].includes((e as HTMLInputElement).type)&&!e.checkValidity()))return fail('Skjemaet har et ugyldig felt. Kontroller svarene.');
 for(const answer of p.answers||[]){const row=metadata.find(f=>f.key===answer.key&&f.label===answer.label);if(!row||!allowedValues(answer.value).includes(norm(row.value)))return fail('Et svar avviker fra de bekreftede profilfaktaene.');}
 if(profile){
  for(const [id,value] of [['first-name-input',p.name?.trim().split(/\s+/)[0]],['last-name-input',p.name?.trim().split(/\s+/).slice(1).join(' ')],['email-input',p.email],['confirm-email-input',p.email],['hiring-manager-message-input',p.letter]] as const){const field=fields.find(e=>e.id===id);if(value&&(!field||field.value.trim()!==value.trim()))return fail('Personopplysningene eller brevet avviker fra den godkjente pakken.');}
  if(p.phone){const host=elements.find(e=>e.tagName==='SPL-PHONE-FIELD');let country='';try{country=JSON.parse(host?.getAttribute('value')||'{}').country||'';}catch{}const option=host&&all(host).find(e=>e.tagName==='SPL-SELECT-OPTION'&&e.getAttribute('value')===country),code=option&&text(option).match(/\+\s*(\d{1,4})/)?.[1],phone=host&&all(host).find(e=>e instanceof HTMLInputElement&&e.type==='tel'&&visible(e)) as HTMLInputElement|undefined;if(!code||!phone||'+'+code+phone.value.replace(/\D/g,'')!==p.phone.replace(/[ ()-]/g,''))return fail('Telefonnummeret avviker fra den godkjente profilen.');}
  const city=fields.find(e=>/\bcity\b|miejscowo|bostedsby/.test(question(e)));if(city&&p.location&&norm(city.value)!==norm(p.location))return fail('Bostedsbyen avviker fra den bekreftede profilen.');
  const cv=cvInputs[0];if(!cv||!p.cvDigest||(!cv.files?.length&&!knownAttachment()))return fail('Den godkjente CV-en mangler.');
  // FileList may be cleared after a completed upload. The server alone can
  // supply proof of the exact bytes dispatched in this same portal session;
  // a matching current attachment remains required on the employer page.
  if(cv.files?.length){if(cv.files[0].name!==p.cvName)return fail('CV-filen avviker fra den godkjente pakken.');const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await cv.files[0].arrayBuffer())),v=>v.toString(16).padStart(2,'0')).join('');if(digest!==p.cvDigest)return fail('CV-innholdet avviker fra den godkjente pakken.');}
  if(p.mode!=='advance'||next.length!==1)return fail('Neste skjemasteg kunne ikke gjenkjennes entydig.');next[0].click();return {advanced:true,phase:'profile'};
 }
 if(p.mode==='advance'){if(next.length!==1||submit.length)return fail('Neste steg kan ikke skilles sikkert fra innsending.');next[0].click();return {advanced:true,phase:'questions'};}
 if(p.mode==='review'){
  if(next.length||submit.length!==1)return fail('Fullfør skjemastegene i portalvinduet før du kontrollerer innsendingen.');
  return {signature,label:'Send søknad',fields:[{label:'Navn',value:p.name||''},{label:'E-post',value:p.email||''},{label:'CV',value:p.cvName||''},...metadata.map(field=>({label:field.label,value:field.kind==='checkbox'?String(field.checked):field.value}))]};
 }
 if(p.mode==='send'){if(next.length||submit.length!==1)return fail('Den endelige sendeknappen kunne ikke gjenkjennes entydig.');submit[0].click();return {performed:true};}
 return fail('Ukjent portalhandling.');
}
export const smartRecruitersScript=(payload:SmartRecruitersPayload)=>`(${smartRecruitersDOM.toString()})(${JSON.stringify(payload)},(${recipientDOM.toString()}),(${pendingChallenge.toString()}))`;
