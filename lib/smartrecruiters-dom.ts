import {recipientDOM,type PortalRecipient} from './portal-recipient';
import {pendingChallenge} from './portal-challenge';

export type SmartRecruitersPayload={
  recipient:PortalRecipient;mode:'inspect'|'fill'|'advance'|'send'|'receipt';expected?:string;
  name?:string;email?:string;phone?:string;letter?:string;cv?:string;cvName?:string;cvDigest?:string;
  answers?:{key:string;label:string;value:string|boolean}[];
};

/** The serialized actor handles only the exact verified company/publication.
 * It never navigates to another tenant, creates an account, checks legal terms,
 * solves a challenge or chooses an answer that was not supplied explicitly. */
export async function smartRecruitersDOM(p:SmartRecruitersPayload,checkRecipient:typeof recipientDOM,checkChallenge:typeof pendingChallenge){
  const fail=(blocked:string)=>({blocked});
  if(!checkRecipient(p.recipient))return fail('Mottakeren eller stillingen er endret. Ingen nye opplysninger deles.');
  const all=(root:Document|ShadowRoot|Element):Element[]=>[...(root instanceof Element&&root.shadowRoot?all(root.shadowRoot):[]),...Array.from(root.querySelectorAll('*')).flatMap(e=>[e,...(e.shadowRoot?all(e.shadowRoot):[])])];
  const elements=all(document),visible=(e:Element)=>!!e.getClientRects().length;
  const text=(root:Node):string=>Array.from(root instanceof HTMLSlotElement?root.assignedNodes({flatten:true}):root.childNodes).map(node=>node.nodeType===3?node.textContent||'':node instanceof Element?text(node)+(node.shadowRoot?text(node.shadowRoot):''):'').join(' ');
  const norm=(value:string)=>value.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
  const hosts=(e:Element)=>{const result:Element[]=[];let node:Element|null=e;for(let n=0;n<15&&node;n++){result.push(node);node=node.parentElement||((node.getRootNode() as ShadowRoot).host||null);}return result;};
  const label=(e:Element)=>{
    const input=e as HTMLInputElement;const own=[input.id,input.name,e.getAttribute('aria-label'),...Array.from(input.labels||[]).map(l=>l.textContent)];
    const parents=hosts(e).filter(node=>node!==e&&(node.hasAttribute('label')||node.hasAttribute('aria-label')||node.tagName==='FIELDSET'||node.getAttribute('role')==='radiogroup'));
    return norm([...own,...parents.slice(0,3).flatMap(node=>[node.getAttribute('label'),node.getAttribute('aria-label'),node.querySelector('legend')?.textContent])].filter(Boolean).join(' ')).slice(0,2000);
  };
  const fields=elements.filter(e=>/^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName)&&visible(e)&&!(e as HTMLInputElement).disabled) as ((HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement)&Element)[];
  if(elements.some(e=>e.tagName==='IFRAME'&&visible(e)&&/recaptcha|hcaptcha|challenges.cloudflare/.test(e.getAttribute('src')||'')))return fail('Skjemaet krever en sikkerhetskontroll som må fullføres av deg.');
  if(fields.some(e=>e instanceof HTMLInputElement&&['password'].includes(e.type)||e.getAttribute('autocomplete')==='one-time-code'))return fail('Innlogging eller engangskode må fullføres av deg.');
  const challenge=checkChallenge();if(challenge)return fail(challenge);
  const buttons=elements.filter(e=>e.tagName==='BUTTON'&&visible(e)&&!(e as HTMLButtonElement).disabled) as HTMLButtonElement[];
  const buttonText=(e:Element)=>norm(text(e)||e.getAttribute('aria-label')||'');
  const next=buttons.filter(e=>/^(next|continue|dalej|neste|fortsett)$/.test(buttonText(e)));
  const submit=buttons.filter(e=>/^(submit application|send application|apply|apply now|send|wyślij|wyslij|wyślij aplikację|wyslij aplikacje|aplikuj)$/.test(buttonText(e)));
  const heading=elements.filter(e=>visible(e)&&(/^H[1-3]$/.test(e.tagName)||e.getAttribute('role')==='status'||e.tagName==='SPL-TYPOGRAPHY-TITLE')).map(e=>norm(text(e)));
  const receipt=heading.find(value=>/application (has been |was )?(successfully )?(submitted|received)|thank you for (your application|applying)|dziękujemy za (aplikację|zgłoszenie)|aplikacja.*(wysłana|przesłana)|søknaden.*(sendt|mottatt)/i.test(value));
  const contact=fields.filter(e=>['first-name-input','last-name-input','email-input','confirm-email-input'].includes(e.id)||/e.?mail/.test(label(e)));
  if(receipt&&next.length===0&&submit.length===0&&contact.length===0)return {confirmed:true,evidence:receipt.slice(0,500),phase:'receipt'};
  if(p.mode==='receipt')return {confirmed:false};
  const profile=fields.some(e=>e.id==='first-name-input');
  const resume=elements.find(e=>e.tagName==='OC-RESUME-UPLOAD');
  const cvInputs=elements.filter(e=>e instanceof HTMLInputElement&&e.type==='file'&&hosts(e).some(node=>node===resume)) as HTMLInputElement[];
  const required=(e:Element)=>!!(e as HTMLInputElement).required||hosts(e).slice(0,4).some(node=>node.hasAttribute('required'));
  const key=(e:Element)=>e.id||e.getAttribute('name')||label(e);
  const metadata=fields.filter(e=>!['hidden','file','submit','button'].includes((e as HTMLInputElement).type)).map(e=>({key:key(e),label:label(e),kind:e instanceof HTMLSelectElement?'select':(e as HTMLInputElement).type||'text',required:required(e),value:e.value,checked:e instanceof HTMLInputElement&&['checkbox','radio'].includes(e.type)?e.checked:undefined,options:e instanceof HTMLSelectElement?Array.from(e.options).map(o=>({value:o.value,label:o.text})):undefined}));
  const signature=JSON.stringify({company:p.recipient.board,publication:p.recipient.publicationId,phase:profile?'profile':'questions',fields:metadata,buttons:[...next,...submit].map(buttonText)});
  if(p.mode==='inspect')return {phase:profile?'profile':'questions',signature,fields:metadata,hasNext:next.length===1,hasSubmit:submit.length===1,privacyLinks:elements.filter(e=>e instanceof HTMLAnchorElement&&visible(e)&&/privacy|prywatno|personvern/.test(norm(e.textContent||''))).map(e=>({label:(e.textContent||'').trim(),url:(e as HTMLAnchorElement).href})).slice(0,5)};
  const change=(e:EventTarget)=>{e.dispatchEvent(new Event('input',{bubbles:true,composed:true}));e.dispatchEvent(new Event('change',{bubbles:true,composed:true}));};
  const put=(e:HTMLInputElement|HTMLTextAreaElement,value:string)=>{if(e.value===value)return;Object.getOwnPropertyDescriptor(e instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype,'value')?.set?.call(e,value);change(e);};
  if(p.mode==='fill'){
    if(profile){
      const names=p.name?.trim().split(/\s+/)||[];
      for(const [id,value] of [['first-name-input',names[0]],['last-name-input',names.slice(1).join(' ')],['email-input',p.email],['confirm-email-input',p.email],['hiring-manager-message-input',p.letter]] as const){const field=fields.find(e=>e.id===id);if(field&&value)put(field as HTMLInputElement|HTMLTextAreaElement,value);}
      const phoneHost=elements.find(e=>e.tagName==='SPL-PHONE-FIELD');
      if(phoneHost&&p.phone){
        const digits=p.phone.replace(/[ ()-]/g,'');if(!/^\+\d{7,15}$/.test(digits))return fail('Telefonnummeret må ha en bekreftet internasjonal landskode.');
        const options=all(phoneHost).filter(e=>e.tagName==='SPL-SELECT-OPTION').map(e=>({element:e,country:e.getAttribute('value')||'',code:text(e).match(/\+\s*(\d{1,4})/)?.[1]||''})).filter(o=>o.code&&digits.startsWith('+'+o.code));
        const longest=Math.max(...options.map(o=>o.code.length),0),matching=options.filter(o=>o.code.length===longest);
        if(matching.length!==1)return fail('Telefonens landskode kan ikke velges entydig. Kontroller telefonfeltet.');
        const selected=matching[0];let current='';try{current=JSON.parse(phoneHost.getAttribute('value')||'{}').country||'';}catch{}
        if(current!==selected.country){
          if(visible(selected.element)){(selected.element as HTMLElement).click();return {progress:true,phase:'profile',action:'phone-country'};}
          const countryButton=all(phoneHost).find(e=>e.tagName==='BUTTON'&&e.getAttribute('role')==='combobox'&&visible(e));
          if(!countryButton)return fail('Landskodevalget kunne ikke åpnes.');(countryButton as HTMLElement).click();return {progress:true,phase:'profile',action:'phone-country-open'};
        }
        const phone=all(phoneHost).find(e=>e instanceof HTMLInputElement&&e.type==='tel'&&visible(e)) as HTMLInputElement|undefined;
        if(!phone)return fail('Telefonfeltet kunne ikke gjenkjennes.');put(phone,digits.slice(selected.code.length+1));
      }
      if(cvInputs.length!==1)return fail('CV-feltet kunne ikke gjenkjennes entydig.');
      const cv=cvInputs[0];
      if(p.cv&&!cv.files?.length){const bytes=Uint8Array.from(atob(p.cv),c=>c.charCodeAt(0));const transfer=new DataTransfer();transfer.items.add(new File([bytes],p.cvName||'CV.pdf',{type:'application/pdf'}));cv.files=transfer.files;change(cv);return {progress:true,phase:'profile',action:'cv-upload'};}
    }
    let filled=0;const used=new Set<string>();
    for(const answer of p.answers||[]){
      const matching=fields.filter(e=>key(e)===answer.key&&label(e)===answer.label);
      if(matching.length!==1)return fail('Et spørsmål i skjemaet er endret. Ingen nye svar er fylt inn.');const field=matching[0],type=(field as HTMLInputElement).type;
      if(type==='checkbox')return fail('Samtykker må kontrolleres i den konkrete søknaden.');
      if(type==='radio')return fail('Svargruppen må gjennomgås før innsending.');
      if(field instanceof HTMLSelectElement){const allowed=typeof answer.value==='boolean'?(answer.value?['yes','ja','tak']:['no','nei','nie']):[norm(String(answer.value))];const option=Array.from(field.options).filter(o=>o.value&&allowed.includes(norm(o.text)));if(option.length!==1)return fail('Et svaralternativ er endret.');field.value=option[0].value;change(field);}
      else{if(typeof answer.value==='boolean'&&!['text','textarea'].includes(type))return fail('Spørsmålstypen er endret.');put(field as HTMLInputElement|HTMLTextAreaElement,typeof answer.value==='boolean'?(answer.value?'Yes':'No'):String(answer.value));}
      used.add(answer.key);filled++;
    }
    return {filled,phase:profile?'profile':'questions',signature};
  }
  if(p.expected!==signature)return fail('Skjemaet eller svarene er endret etter kontrollen.');
  if(elements.some(e=>visible(e)&&e instanceof HTMLAnchorElement&&/terms (of|and)|terms$|conditions|vilkår|vilkar|warunki|regulamin/.test(norm(text(e)))))return fail('Nye vilkår må gjennomgås i det konkrete skjemaet.');
  if(elements.some(e=>visible(e)&&['P','LABEL','SPL-TYPOGRAPHY-BODY'].includes(e.tagName)&&/by (clicking|submitting).{0,150}(agree|accept)|klikk.{0,80}godtar|akceptuj.{0,80}regulamin/.test(norm(text(e)))))return fail('Sendeknappen innebærer et nytt samtykke eller vilkår som må gjennomgås.');
  if(fields.some(e=>(e as HTMLInputElement).type==='checkbox'&&((e as HTMLInputElement).checked||required(e))))return fail('Et samtykke eller avkrysningsvalg må gjennomgås i det konkrete skjemaet.');
  if(fields.some(e=>required(e)&&((e as HTMLInputElement).type==='radio'?true:(e as HTMLInputElement).type==='file'?!(e as HTMLInputElement).files?.length:!e.value.trim())))return fail('Et påkrevd felt mangler: '+metadata.filter(f=>f.required&&!f.value.trim()).map(f=>f.label).join(' · ').slice(0,400));
  if(fields.some(e=>!['hidden','file','submit','button'].includes((e as HTMLInputElement).type)&&!e.checkValidity()))return fail('Skjemaet har et ugyldig felt. Kontroller svarene.');
  if(profile){
    for(const [id,value] of [['first-name-input',p.name?.trim().split(/\s+/)[0]],['last-name-input',p.name?.trim().split(/\s+/).slice(1).join(' ')],['email-input',p.email],['confirm-email-input',p.email],['hiring-manager-message-input',p.letter]] as const){const field=fields.find(e=>e.id===id);if(value&&(!field||field.value.trim()!==value.trim()))return fail('Personopplysningene eller brevet avviker fra den godkjente pakken.');}
    if(p.phone){const host=elements.find(e=>e.tagName==='SPL-PHONE-FIELD');let country='';try{country=JSON.parse(host?.getAttribute('value')||'{}').country||'';}catch{}const option=host&&all(host).find(e=>e.tagName==='SPL-SELECT-OPTION'&&e.getAttribute('value')===country),code=option&&text(option).match(/\+\s*(\d{1,4})/)?.[1],phone=host&&all(host).find(e=>e instanceof HTMLInputElement&&e.type==='tel'&&visible(e)) as HTMLInputElement|undefined;if(!code||!phone||'+'+code+phone.value.replace(/\D/g,'')!==p.phone.replace(/[ ()-]/g,''))return fail('Telefonnummeret avviker fra den godkjente profilen.');}
    const cv=cvInputs[0];if(!cv?.files?.length||cv.files[0].name!==p.cvName||!p.cvDigest)return fail('Den godkjente CV-en mangler.');
    const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await cv.files[0].arrayBuffer())),v=>v.toString(16).padStart(2,'0')).join('');if(digest!==p.cvDigest)return fail('CV-innholdet avviker fra den godkjente pakken.');
    if(p.mode!=='advance'||next.length!==1)return fail('Neste skjemasteg kunne ikke gjenkjennes entydig.');next[0].click();return {advanced:true,phase:'profile'};
  }
  if(p.mode==='advance'){
    if(next.length!==1||submit.length)return fail('Neste steg kan ikke skilles sikkert fra innsending.');next[0].click();return {advanced:true,phase:'questions'};
  }
  if(p.mode==='send'){
    if(next.length||submit.length!==1)return fail('Den endelige sendeknappen kunne ikke gjenkjennes entydig.');submit[0].click();return {performed:true};
  }
  return fail('Ukjent portalhandling.');
}

// Pass helpers as arguments: minifiers rename imports in the actor body, so
// injecting fixed variable names into an evaluated string is not reliable.
export const smartRecruitersScript=(payload:SmartRecruitersPayload)=>`(${smartRecruitersDOM.toString()})(${JSON.stringify(payload)},(${recipientDOM.toString()}),(${pendingChallenge.toString()}))`;
