import {portalLanguage} from './portal-language';
import {pendingChallenge} from './portal-challenge';
import {guestDOM,screeningMatches,type GuestForm} from './guest-dom';
import {fieldLabel} from './application-autofill';
// Serialized into the isolated employer tab. No model instructions from a page are executed.
export function accountDOM(p:{origin:string;mode:'inspect'|'execute';expected?:string;name?:string;email?:string;password?:string;scheduled?:'register'|'login'},challengeOnPage:typeof pendingChallenge){
 const fail=(message:string)=>({blocked:message});if(location.origin!==p.origin)return fail('Portalen har byttet adresse. Kontodata deles ikke med en annen adresse.');
 const visible=(e:Element)=>!!e.getClientRects().length;const label=(e:HTMLInputElement)=>[e.name,e.id,e.autocomplete,e.getAttribute('aria-label'),...Array.from(e.labels||[]).map(l=>l.textContent)].join(' ').toLowerCase();
 if(Array.from(document.querySelectorAll('iframe[src*="recaptcha"],iframe[src*="hcaptcha"],iframe[src*="challenges.cloudflare"],input[autocomplete="one-time-code"]')).some(visible))return fail('Fullfør sikkerhetskontrollen eller engangskoden i portalvinduet først.');
 if(p.scheduled){
  const challenge=challengeOnPage();if(challenge)return fail(challenge);
  if(/\b(verify|confirm) your email( address)?\b|\b(check your inbox|bekreft e-postadressen)\b/i.test(document.body.innerText||document.body.textContent||''))return fail('Portalen krever at du bekrefter e-postadressen din før søknaden kan sendes.');
 }
 const login=/^(sign in|log in|login|logg inn|anmelden|connexion|se connecter)$/i;const register=/^(create( an)? account|sign up|register|registrer( deg)?|opprett( en)? (bruker|konto)|konto erstellen|créer un compte)$/i;
 const forms=Array.from(document.forms).filter(f=>Array.from(f.querySelectorAll('input[type=password]')).some(visible));
 if(forms.length>1)return fail('Flere kontoskjemaer er synlige. Velg ett i portalvinduet.');
 const buttonLabel=(e:Element)=>(e.textContent||(e as HTMLInputElement).value||'').trim();
 const desired=p.scheduled==='register'?register:p.scheduled==='login'?login:undefined;
 const existingForm=forms[0];
 const hasDesiredForm=existingForm&&Array.from(existingForm.querySelectorAll('button,input[type=submit]')).some(e=>visible(e)&&desired?.test(buttonLabel(e)));
 if(!existingForm||desired&&!hasDesiredForm){
  const choices=Array.from(document.querySelectorAll('a,button')).filter(e=>visible(e)&&!(e as HTMLButtonElement).disabled&&(desired?desired.test(buttonLabel(e)):login.test(buttonLabel(e))||register.test(buttonLabel(e)))&&(!e.closest('form')||!e.closest('form')?.querySelector('input[type=file]'))&&(!p.scheduled||e instanceof HTMLAnchorElement||e.getAttribute('type')==='button'));
  if(choices.length!==1)return fail('Portalen har ingen entydig vei til innlogging eller konto-opprettelse.');
  const e=choices[0];const href=e instanceof HTMLAnchorElement?e.href:'';
  if(href&&new URL(href).origin!==p.origin)return fail('Innloggingen bruker en annen adresse. Åpne den selv i portalvinduet.');
  const signature=JSON.stringify({origin:location.origin,path:location.pathname,kind:'open',text:e.textContent,href});
  if(p.mode==='execute'){if(p.expected!==signature)return fail('Siden er endret. Kontroller på nytt.');(e as HTMLElement).click();return {performed:true,kind:'open'};}
  return {kind:'open',signature,label:buttonLabel(e),terms:'',fields:[]};
 }
 if(forms.length!==1)return fail('Flere kontoskjemaer er synlige. Velg ett i portalvinduet.');const form=forms[0];const action=new URL(form.action||location.href,location.href);if(action.origin!==p.origin||action.protocol!=='https:')return fail('Kontoskjemaet sender til en annen adresse. Bruk portalvinduet.');
 const inputs=Array.from(form.querySelectorAll('input')).filter(e=>visible(e)&&!e.disabled&&e.type!=='hidden');const buttons=Array.from(form.querySelectorAll('button,input[type=submit]')).filter(e=>visible(e)&&!(e as HTMLButtonElement).disabled).filter(e=>login.test((e.textContent||(e as HTMLInputElement).value||'').trim())||register.test((e.textContent||(e as HTMLInputElement).value||'').trim()));if(buttons.length!==1)return fail('Kontoknappen gjenkjennes ikke entydig. Bruk portalvinduet.');const button=buttons[0] as HTMLButtonElement;const text=(button.textContent||(button as unknown as HTMLInputElement).value||'').trim();const kind=register.test(text)?'register':'login';
 const body=(form.innerText||form.textContent||'').slice(0,6000);if(/reset password|forgot password|endre passord|tilbakestill|passwort zurücksetzen/i.test(text))return fail('Passordendring må gjøres av deg i portalen.');
 const override=button.getAttribute('formaction');
 if(override&&new URL(override,location.href).origin!==p.origin)return fail('Kontoknappen sender til en annen adresse.');
 if(p.scheduled){
  if((button.getAttribute('formmethod')||form.method).toLowerCase()!=='post')return fail('Kontoskjemaet må fullføres i portalen.');
  if(kind==='register'&&(/\b(by (clicking|registering|creating|signing up)|you (agree|accept|consent)|jeg (godtar|samtykker)|ved å (registrere|opprette))\b/i.test(body)||Array.from(form.querySelectorAll('input[type=checkbox]')).some(e=>visible(e)&&((e as HTMLInputElement).required||(e as HTMLInputElement).checked||e.getAttribute('aria-required')==='true'))))return fail('Portalen krever at du leser og godkjenner vilkår før kontoen kan opprettes.');
 }
 const fields=inputs.map(e=>{const key=label(e);let field='';if(e.type==='password')field='password';else if(e.type==='email'||/e.?mail|username|brukernavn/.test(key))field='email';else if(/first.?name|given.?name|fornavn/.test(key))field='firstName';else if(/last.?name|surname|family.?name|etternavn/.test(key))field='lastName';else if(/full.?name|\bname\b|\bnavn\b/.test(key))field='name';else if(['submit','button','checkbox'].includes(e.type))field=e.type;return {e,field,key};});
 if(!fields.some(f=>f.field==='email')||!fields.some(f=>f.field==='password'))return fail('Skjemaet mangler gjenkjent e-post eller passord.');if(kind==='login'&&fields.filter(f=>f.field==='password').length!==1)return fail('Dette innloggingsskjemaet krever manuell kontroll.');
 if(fields.some(f=>f.e.type==='checkbox'&&f.e.required&&!f.e.checked))return fail('Les og godkjenn portalens påkrevde vilkår i portalvinduet først.');if(fields.some(f=>f.e.required&&!f.field&&!f.e.value.trim()))return fail('Portalen krever flere opplysninger. Fyll dem inn i portalvinduet.');
 const signature=JSON.stringify({origin:location.origin,path:location.pathname,action:action.href,override,method:button.getAttribute('formmethod')||form.method,kind,button:text,body,fields:fields.map(f=>({name:f.e.name,id:f.e.id,type:f.e.type,required:f.e.required,checked:f.e.type==='checkbox'?f.e.checked:undefined,label:f.key,value:['password','email','name','firstName','lastName'].includes(f.field)?undefined:f.e.value}))});
 const terms=body.split(/\n/).filter(line=>/terms|privacy|vilkår|personvern|datenschutz|nutzungs|conditions|confidentialit/i.test(line)).join('\n').slice(0,2500);const links=Array.from(form.querySelectorAll('a[href]')).filter(e=>/terms|privacy|vilkår|personvern|datenschutz|conditions/i.test(e.textContent||'')).map(e=>({label:(e.textContent||'').trim().slice(0,160),url:(e as HTMLAnchorElement).href})).filter(v=>{try{return new URL(v.url).protocol==='https:';}catch{return false;}}).slice(0,8);
 if(p.mode==='inspect')return {kind,signature,label:text,terms,links,fields:fields.filter(f=>['email','password','name','firstName','lastName'].includes(f.field)).map(f=>f.key)};
 if(p.expected!==signature)return fail('Kontoskjemaet er endret. Kontroller før du godkjenner igjen.');if(!p.email||!p.password)return fail('Kontodata mangler.');
 for(const f of fields){let value='';if(f.field==='email')value=p.email;else if(f.field==='password')value=p.password;else if(f.field==='name')value=p.name||'';else if(f.field==='firstName')value=(p.name||'').split(' ')[0];else if(f.field==='lastName')value=(p.name||'').split(' ').slice(1).join(' ');if(!value)continue;Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')?.set?.call(f.e,value);f.e.dispatchEvent(new Event('input',{bubbles:true}));f.e.dispatchEvent(new Event('change',{bubbles:true}));}
 if(!form.checkValidity())return fail('Portalen krever justering av kontofeltene. Kontroller i portalvinduet.');button.click();return {performed:true,kind};
}

export async function submissionDOM(p:{origin:string;mode:'inspect'|'execute'|'receipt';expected?:string;cvName?:string;cvSize?:number;cvDigest?:string;email?:string;letter?:string;name?:string;guest?:GuestForm},words:ReturnType<typeof portalLanguage>,challengeOnPage:typeof pendingChallenge,inspectGuest:typeof guestDOM,readLabel:typeof fieldLabel,hasAnswer:typeof screeningMatches){
 const fail=(message:string)=>({blocked:message});if(location.origin!==p.origin)return fail('Siden har byttet adresse. Kontroller mottakeren i portalvinduet.');
 const visible=(e:Element)=>!!e.getClientRects().length;const label=(e:HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement)=>[e.name,e.id,e.getAttribute('aria-label'),...Array.from(e.labels||[]).map(l=>l.textContent)].join(' ').toLowerCase();
 const receipt=Array.from(document.querySelectorAll('h1,h2,h3,[role=status],.confirmation,.success')).filter(visible).map(e=>(e.textContent||'').trim()).find(t=>words.receipt.test(t));
 if(p.mode==='receipt')return {confirmed:!!receipt&&!Array.from(document.querySelectorAll('input[type=file]')).some(words.fieldVisible),evidence:receipt?.slice(0,500)};
 if(p.guest){const check=inspectGuest(p.guest,words,challengeOnPage,readLabel,hasAnswer);if(!('ready' in check&&check.ready))return fail(check.blocked||'Søknadsskjemaet er endret.');}
 if(Array.from(document.querySelectorAll('input[type=password]')).some(visible))return fail('Fullfør kontoen eller innloggingen først.');const challenge=challengeOnPage();if(challenge)return fail(challenge);
 const forms=Array.from(document.forms).filter(f=>Array.from(f.querySelectorAll('input[type=file]')).some(e=>words.cv.test(label(e as HTMLInputElement))));if(forms.length!==1)return fail('Åpne søknadsskjemaet og fyll inn søknadspakken først. Dette skjemaet kan kreve manuell sending.');const form=forms[0];const action=new URL(form.action||location.href,location.href);if(action.origin!==p.origin||action.protocol!=='https:')return fail('Skjemaet sender til en annen adresse. Kontroller og send selv i portalvinduet.');
 const elements=Array.from(form.querySelectorAll('input,textarea,select')).filter(e=>!(e as HTMLInputElement).disabled&&((e as HTMLInputElement).type==='file'||visible(e))) as (HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement)[];const cv=elements.find(e=>e instanceof HTMLInputElement&&e.type==='file'&&words.cv.test(label(e))) as HTMLInputElement|undefined;if(!cv?.files?.length||cv.files[0].name!==p.cvName)return fail('CV fra denne søknadspakken må være vedlagt før sending.');const email=elements.find(e=>e instanceof HTMLInputElement&&(p.guest?.screening?words.applicantField(e)==='email':e.type==='email'||words.email.test(label(e))));if(!email||email.value.toLowerCase()!==p.email?.toLowerCase())return fail('E-post i skjemaet må stemme med søknadspakken.');const name=elements.find(e=>{if(p.guest?.screening)return words.applicantField(e)==='name';const key=label(e);return words.completeName.test(key)||words.fullName.test(key)&&!words.firstName.test(key)&&!words.lastName.test(key);});if(name&&name.value.trim()!==p.name?.trim())return fail('Kontroller navnet i skjemaet.');const letter=elements.find(e=>e instanceof HTMLTextAreaElement&&(p.guest?.screening?words.applicantField(e)==='letter':words.letter.test(label(e))));if(letter&&letter.value.trim()!==p.letter?.trim())return fail('Søknadsteksten i skjemaet avviker fra den lagrede søknaden.');
 if(!form.checkValidity()){
  const missing=Array.from(new Set(elements.filter(e=>!e.validity.valid).map(e=>{
   const text=e.getAttribute('aria-label')||e.labels?.[0]?.textContent||e.name;
   return text?.trim().replace(/\s+/g,' ').slice(0,100);
  }).filter(Boolean))).slice(0,4);
  return fail(missing.length?'Kontroller disse feltene i portalvinduet: '+missing.join(' · '):'Fyll inn påkrevde felt og les eventuelle samtykker i portalvinduet før sending.');
 }
 const buttons=Array.from(form.querySelectorAll('button,input[type=submit]')).filter(e=>visible(e)&&!(e as HTMLButtonElement).disabled).filter(e=>words.submit.test((e.textContent||(e as HTMLInputElement).value||'').trim()));if(buttons.length!==1)return fail('Send-knappen er ikke gjenkjent entydig. Send selv i portalvinduet.');
 if(cv.files[0].size!==p.cvSize||!p.cvDigest)return fail('CV-vedlegget må samsvare med den lagrede søknadspakken.');const bytes=await cv.files[0].arrayBuffer();const fileDigest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');if(fileDigest!==p.cvDigest)return fail('CV-innholdet er endret. Legg ved CV-en fra søknadspakken igjen.');
 const submitter=buttons[0];
 if(p.guest?.postingPath&&(submitter.getAttribute('formmethod')||form.method).toLowerCase()!=='post')return fail('Denne portalen krever at du sender skjemaet selv.');
 const override=submitter.getAttribute('formaction');
 if(override){
  const target=new URL(override,location.href);
  if(target.origin!==p.origin||p.guest?.postingPath&&!words.samePosting(target.pathname,p.guest.postingPath))return fail('Send-knappen peker til en annen adresse. Fullfør selv i portalen.');
 }
 const fields=elements.filter(e=>!['hidden','submit','button','password'].includes((e as HTMLInputElement).type)).map(e=>({label:label(e).slice(0,200),value:e instanceof HTMLInputElement&&e.type==='file'?Array.from(e.files||[]).map(f=>f.name+' ('+f.size+' bytes)').join(', '):e instanceof HTMLInputElement&&['checkbox','radio'].includes(e.type)?String(e.checked):e.value.slice(0,14000)}));const button=buttons[0] as HTMLElement;const signature=JSON.stringify({origin:location.origin,path:location.pathname,action:action.href,submitAction:override,fields,button:button.textContent,cvDigest:fileDigest});if(p.mode==='inspect')return {signature,fields,label:(button.textContent||'Send søknad').trim()};if(signature!==p.expected)return fail('Skjemaet eller vedleggene er endret. Kontroller og godkjenn igjen.');button.click();return {performed:true};
}
export const accountScript=(payload:Parameters<typeof accountDOM>[0])=>`(${accountDOM.toString()})(${JSON.stringify(payload)},(${pendingChallenge.toString()}))`;
export const submissionScript=(payload:Parameters<typeof submissionDOM>[0])=>`(${submissionDOM.toString()})(${JSON.stringify(payload)},(${portalLanguage.toString()})(),(${pendingChallenge.toString()}),(${guestDOM.toString()}),(${fieldLabel.toString()}),(${screeningMatches.toString()}))`;
