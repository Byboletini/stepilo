import {recipientDOM,type PortalRecipient} from './portal-recipient';
type FillPayload={recipient?:PortalRecipient;origin:string;name:string;email:string;phone:string;letter:string;cv:string;cvName:string;mode?:'inspect';answers?:{label:string;value:string|boolean}[]};
function controls(root:Document|ShadowRoot):Element[]{return Array.from(root.querySelectorAll('*')).flatMap(e=>[...(/^(INPUT|TEXTAREA|SELECT)$/.test(e.tagName)?[e]:[]),...(e.shadowRoot?controls(e.shadowRoot):[])]);}
function fieldLabel(e:HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement){
 const root=e.getRootNode(),host=root instanceof ShadowRoot?root.host:null;
 const group=e.closest('fieldset,[role=radiogroup]');
 const labelText=(l:Element)=>{const copy=l.cloneNode(true) as Element;copy.querySelectorAll('input,textarea,select').forEach(e=>e.remove());return copy.textContent;};
 return [e.name,e.id,e.getAttribute('aria-label'),...Array.from(e.labels||[]).map(labelText),group?.querySelector('legend')?.textContent,group?.getAttribute('aria-label'),host?.getAttribute('label'),host?.getAttribute('aria-label')].filter(Boolean).join(' ').toLowerCase().slice(0,2000);
}
function fillDOM(p:FillPayload){
 if(location.origin!==p.origin)return {filled:0,files:0,blocked:'Portalen har flyttet deg til en annen adresse. Gå tilbake til arbeidsgiverens skjema før automatisk utfylling.'};
 if(p.recipient&&!recipientDOM(p.recipient))return {filled:0,files:0,blocked:'Mottakeren eller stillingen er endret. Ingen CV er delt.'};
 const fields=controls(document) as (HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement)[];
 if(fields.some(e=>e instanceof HTMLInputElement&&e.type==='password'&&!!e.getClientRects().length))return {filled:0,files:0,blocked:'Logg inn i portalvinduet først.'};
 if(p.mode==='inspect')return {labels:fields.filter(e=>!e.disabled&&!!e.getClientRects().length).map(fieldLabel).slice(0,100)};
 let filled=0,files=0;const smart=p.recipient?.kind==='smartrecruiters';
 const change=(e:EventTarget)=>{e.dispatchEvent(new Event('input',{bubbles:true,composed:true}));e.dispatchEvent(new Event('change',{bubbles:true,composed:true}));};
 for(const element of fields){
  if(element.disabled||!element.getClientRects().length)continue;
  const type=element instanceof HTMLInputElement?element.type:element instanceof HTMLSelectElement?'select':'textarea';
  if(['password','checkbox','hidden','submit','button'].includes(type))continue;
  const key=fieldLabel(element);
  if(type==='file'){
   let resume=false;if(smart){let node=element as unknown as Element|null;for(let n=0;n<10&&node;n++){if(node.tagName==='OC-RESUME-UPLOAD'){resume=true;break;}node=node.parentElement||((node.getRootNode() as ShadowRoot).host||null);}}if((/\bcv\b|resume|curriculum/.test(key)||resume)&&p.cv){const bytes=Uint8Array.from(atob(p.cv),c=>c.charCodeAt(0)),transfer=new DataTransfer();transfer.items.add(new File([bytes],p.cvName,{type:'application/pdf'}));(element as HTMLInputElement).files=transfer.files;change(element);files++;}continue;
  }
  const saved=p.answers?.find(a=>a.label===key)?.value;
  if(type==='radio'){
   const radio=element as HTMLInputElement,group=fields.filter(e=>e instanceof HTMLInputElement&&e.type==='radio'&&e.name===radio.name&&e.getRootNode()===radio.getRootNode()) as HTMLInputElement[];
   if(!radio.name||group.some(e=>e.checked)||typeof saved!=='boolean')continue;
   const text=Array.from(radio.labels||[]).map(l=>l.textContent?.trim().toLowerCase()).join(' ');
   if((saved?['yes','ja']:['no','nei']).includes(text)){radio.checked=true;change(radio);filled++;}continue;
  }
  if(element.value.trim())continue;
  if(type==='select'){
   if(saved===undefined)continue;
   const norm=(s:string)=>s.toLowerCase().trim();
   const allowed=typeof saved==='boolean'?(saved?['yes','ja']:['no','nei']):saved==='I prefer not to say'?['i prefer not to say','prefer not to say','ønsker ikke å oppgi','ønsker ikke å svare']:[norm(saved)];
   const matches=Array.from((element as HTMLSelectElement).options).filter(o=>o.value&&allowed.includes(norm(o.text)));
   if(matches.length===1){element.value=matches[0].value;change(element);filled++;}continue;
  }
  let value='';
  if(saved!==undefined&&['text','textarea','search'].includes(type))value=typeof saved==='boolean'?(saved?'Yes':'No'):saved;
  else if(/e.?mail/.test(key)||type==='email')value=p.email;
  else if(/phone|telefon|mobile|mobil/.test(key)||type==='tel'){if(!smart&&!/country.?code|landkode/.test(key))value=p.phone;}
  else if(/surname|last.?name|family.?name|etternavn/.test(key))value=p.name.split(' ').slice(1).join(' ');
  else if(/first.?name|given.?name|fornavn/.test(key))value=p.name.split(' ')[0];
  else if(/full.?name|fullname|\bname\b|\bnavn\b/.test(key))value=p.name;
  else if(type==='textarea'&&/cover|letter|søknad|soknad|motivasjon|motivation/.test(key)||smart&&type==='textarea'&&element.id==='hiring-manager-message-input')value=p.letter;
  if(!value)continue;
  const prototype=element instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype,'value')?.set?.call(element,value);change(element);filled++;
 }
 return {filled,files,blocked:null};
}
export function applicationAutofillScript(payload:FillPayload){return `(()=>{const recipientDOM=${recipientDOM.toString()};const controls=${controls.toString()};const fieldLabel=${fieldLabel.toString()};return (${fillDOM.toString()})(${JSON.stringify(payload)});})()`;}
