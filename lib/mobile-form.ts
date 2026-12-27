import {portalLanguage} from './portal-language';
import {pendingChallenge} from './portal-challenge';

export type MobileField={index:number;label:string;type:string;required:boolean;filled:boolean;options?:string[]};
export type MobileEdit={index:number;text?:string;file?:{name:string;data:string}};
type Request={target:string;title:string;company:string;postingPath?:string;guarded:boolean;signature?:string;edits:MobileEdit[]};

// Runs inside the employer page. Never return field values, credentials or file contents.
async function mobileForm(p:Request,words:ReturnType<typeof portalLanguage>,challenge:typeof pendingChallenge){
 const fail=(blocked:string)=>({blocked});
 const changed='Skjemaet er endret. Hent feltene på nytt.';
 const target=new URL(p.target);
 const correct=()=>location.protocol==='https:'&&location.origin===target.origin&&
  (p.guarded||((location.href.split('#')[0]===target.href.split('#')[0]||!!p.postingPath&&words.samePosting(location.pathname,p.postingPath)&&location.search===target.search)&&words.matchesJob(p.title,p.company,p.postingPath)));
 if(!correct())return fail('Stillingen kunne ikke bekreftes. Kontroller annonsen før du deler opplysninger.');
 const obstacle=challenge(true);if(obstacle)return fail(obstacle);
 type Control=HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement;
 const collect=(root:Document|ShadowRoot):Control[]=>Array.from(root.querySelectorAll('*')).flatMap(el=>
  el instanceof HTMLInputElement||el instanceof HTMLTextAreaElement||el instanceof HTMLSelectElement?[el]:el.shadowRoot?collect(el.shadowRoot):[]);
 const list=()=>{
  const result:{control:Control;field:MobileField;key:string}[]=[];
  for(const control of collect(document)){
   const type=control instanceof HTMLSelectElement?'select':control.type;
   if(!['text','textarea','email','tel','url','number','file','select'].includes(type)||control.matches(':disabled,[readonly],[aria-hidden=true]')||
     control.closest('[hidden],[inert],[aria-hidden=true]')||!words.fieldVisible(control)||control instanceof HTMLSelectElement&&control.multiple)continue;
   const form=control.form;
   if(form&&(new URL(form.action||location.href).origin!==target.origin||form.querySelector('input[type=password]')||
     p.postingPath&&!words.samePosting(new URL(form.action||location.href).pathname,p.postingPath)))continue;
   const caption=control.labels?.[0]?.cloneNode(true) as Element|undefined;
   caption?.querySelectorAll('select,textarea,input').forEach(node=>node.remove());
   const label=(control.getAttribute('aria-label')||caption?.textContent||control.getAttribute('placeholder')||control.name||control.id).replace(/\s+/g,' ').trim().slice(0,180);
   const key=[control.id,control.name,control.autocomplete,form?.action,control.getAttribute('accept')].join('|');
   if(!label||/password|passord|passcode|captcha|token|one.time|otp\b|verification.code|engangskode|credit.card|cc-|security.code|bankid|fødselsnummer|privat[e ]?key|honeypot/i.test(label+' '+key))continue;
   if(type==='file'&&control.getAttribute('accept')&&!/pdf|\*\/\*/i.test(control.getAttribute('accept')!))continue;
   const options=control instanceof HTMLSelectElement?Array.from(control.options).filter(o=>o.value&&!o.matches(':disabled')).map(o=>o.text.trim()):undefined;
   if(options&&(!options.length||options.length>350||options.some(o=>o.length>200)||new Set(options).size!==options.length))continue;
   result.push({control,key,field:{index:result.length,label,type,required:control.required||control.getAttribute('aria-required')==='true',filled:!!control.value,options}});
   if(result.length>=80)break;
  }
  return result;
 };
 const rows=list();
 if(!rows.length)return fail('Ingen redigerbare felt funnet. Åpne søknadsskjemaet i portalvinduet og prøv igjen.');
 const identity=JSON.stringify([location.href,rows.map(({key,field,control})=>[key,field,control.value])]);
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(identity));
 const signature=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
 if(!p.edits.length)return {signature,fields:rows.map(r=>r.field)};
 if(p.signature!==signature||!correct()||new Set(p.edits.map(e=>e.index)).size!==p.edits.length)return fail(changed);
 const initial=rows.map(r=>r.control.value);
 for(const edit of p.edits){
  const row=rows[edit.index];
  if(!row||!!edit.file!==(row.field.type==='file')||(!edit.file&&(!edit.text||row.field.options&&!row.field.options.includes(edit.text))))return fail(changed);
 }
 let count=0;
 for(const edit of p.edits){
  const row=rows[edit.index],e=row.control,now=list()[edit.index];
  if(!correct()||!e.isConnected||!now||now.control!==e||now.key!==row.key||JSON.stringify(now.field)!==JSON.stringify(row.field)||e.value!==initial[edit.index])return fail('Skjemaet ble endret. Noen felt kan være fylt inn. Kontroller før du fortsetter.');
  if(edit.file&&e instanceof HTMLInputElement){
   const transfer=new DataTransfer();
   transfer.items.add(new File([Uint8Array.from(atob(edit.file.data),c=>c.charCodeAt(0))],edit.file.name,{type:'application/pdf'}));
   e.files=transfer.files;
  }else{
   const value=e instanceof HTMLSelectElement?Array.from(e.options).find(o=>o.text.trim()===edit.text&&o.value&&!o.matches(':disabled'))?.value:edit.text;
   if(!value)return fail(changed);
   const proto=e instanceof HTMLSelectElement?HTMLSelectElement.prototype:e instanceof HTMLInputElement?HTMLInputElement.prototype:HTMLTextAreaElement.prototype;
   Object.getOwnPropertyDescriptor(proto,'value')!.set!.call(e,value);
   if(e.value!==value)return fail('Feltet godtok ikke svaret. Kontroller skjemaet.');
  }
  e.dispatchEvent(new Event('input',{bubbles:true,composed:true}));
  e.dispatchEvent(new Event('change',{bubbles:true,composed:true}));
  if(!e.value||!e.validity.valid)return fail('Kontroller feltet i portalen. Noen svar kan være overført.');
  count++;
 }
 return {count};
}
export const mobileScript=(p:Request)=>'('+mobileForm.toString()+')('+JSON.stringify(p)+',('+portalLanguage.toString()+')(),'+pendingChallenge.toString()+')';
