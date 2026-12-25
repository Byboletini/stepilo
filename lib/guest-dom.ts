import {portalLanguage} from './portal-language';
import {pendingChallenge} from './portal-challenge';
import {fieldLabel} from './application-autofill';

export type GuestForm={origin:string;title:string;company:string;postingPath?:string;prepareReview?:boolean;checkOnly?:boolean;userCompleted?:boolean;allowCvOnly?:boolean;screening?:'inspect'|{label:string;value:string|boolean}[]};

export function screeningMatches(e:HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement,value:string|boolean){
 const type=e instanceof HTMLInputElement?e.type:'text';
 const norm=(s:string)=>s.toLowerCase().trim();
 const allowed=typeof value==='boolean'?(value?['yes','ja']:['no','nei']):value==='I prefer not to say'?['i prefer not to say','prefer not to say','ønsker ikke å oppgi','ønsker ikke å svare']:[norm(value)];
 if(type==='radio')return !(e as HTMLInputElement).checked||typeof value==='boolean'&&allowed.includes(Array.from(e.labels||[]).map(l=>norm(l.textContent||'')).join(' '));
 if(e instanceof HTMLSelectElement)return !!e.value&&allowed.includes(norm(e.selectedOptions[0]?.text||''));
 return ['text','search'].includes(type)&&allowed.includes(norm(e.value));
}

// Only explicit, same-origin navigation. Account actions are handled separately.
export function guestDOM(p:GuestForm,words:ReturnType<typeof portalLanguage>,challengeOnPage:typeof pendingChallenge,readLabel:typeof fieldLabel,hasAnswer:typeof screeningMatches){
 const fail=(blocked:string)=>({blocked});
 if(location.origin!==p.origin)return fail('Portalen byttet adresse. Kontroller mottakeren i Hirlo.');
 const visible=(e:Element)=>!!e.getClientRects().length;
 const challenge=challengeOnPage();if(challenge)return fail(challenge);
 const status=Array.from(document.querySelectorAll('h1,h2,[role=status]')).filter(visible).map(e=>e.textContent||'').join(' ');
 if(/\b(verify|confirm) your email( address)?\b|\b(check your inbox|bekreft e-postadressen)\b/i.test(status))return fail('Portalen krever at du bekrefter e-postadressen din før søknaden kan sendes.');
 if(p.postingPath&&!words.samePosting(location.pathname,p.postingPath))return fail('Portalen viser en annen annonse eller arbeidsgiver.');
 const matchesJob=words.matchesJob(p.title,p.company,p.postingPath);
 const forms=Array.from(document.forms).filter(f=>visible(f)&&Array.from(f.querySelectorAll('input[type=file]')).some(words.fieldVisible));
 if(forms.length===1){const f=forms[0];const action=new URL(f.action||location.href);if(action.origin!==p.origin||action.protocol!=='https:'||p.postingPath&&!words.samePosting(action.pathname,p.postingPath))return fail('Søknadsskjemaet sender til en annen adresse. Kontroller mottakeren selv.');
 if(!matchesJob)return fail('Stillingen og arbeidsgiveren kunne ikke bekreftes i søknadsskjemaet.');
 const hasCvAndEmail=Array.from(f.querySelectorAll('input[type=file]')).some(e=>words.fieldVisible(e)&&words.cv.test([e.getAttribute('name'),e.id,e.getAttribute('aria-label'),...Array.from((e as HTMLInputElement).labels||[]).map(l=>l.textContent)].join(' ').toLowerCase()))&&Array.from(f.querySelectorAll('input[type=email]')).some(visible);
 if(!(p.allowCvOnly&&hasCvAndEmail)&&!Array.from(f.querySelectorAll('textarea')).some(e=>visible(e)&&words.letter.test([e.name,e.id,...Array.from(e.labels||[]).map(l=>l.textContent)].join(' ').toLowerCase())))return fail('Skjemaet mangler et gjenkjent felt for søknadsbrevet. Fullfør selv i portalen.');
 const fields=Array.from(f.querySelectorAll('input,textarea,select')).filter(e=>words.fieldVisible(e)&&!(e as HTMLInputElement).disabled) as (HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement)[];
 const screening:string[]=[];
 for(const e of fields){const type=(e as HTMLInputElement).type;const label=readLabel(e);if(['submit','button','hidden'].includes(type))continue;
 if(p.userCompleted&&type!=='password')continue;
 if(type==='checkbox'&&!e.required&&e.getAttribute('aria-required')!=='true'&&!(e as HTMLInputElement).checked)continue;
 if(['password','checkbox'].includes(type))return fail('Skjemaet krever samtykke eller innlogging. Fullfør dette selv.');
 const basic=p.screening?words.applicantField(e):type!=='radio'&&!(e instanceof HTMLSelectElement)&&([words.email,words.phone,words.firstName,words.lastName,words.fullName,words.letter,words.cv].some(pattern=>pattern.test(label))||type==='email'||type==='tel');
 if(basic)continue;
 if(p.screening){
  const required=(f:typeof e)=>f.required||f.getAttribute('aria-required')==='true';
  const group=type==='radio'&&e.name?fields.filter(f=>f instanceof HTMLInputElement&&f.type==='radio'&&f.name===e.name):[e];
  const entered=type==='radio'?(e as HTMLInputElement).checked:type==='file'?!!(e as HTMLInputElement).files?.length:!!e.value.trim();
  if(!group.some(required)&&!entered)continue;
 }
 if(!p.screening||!label||(!['text','search','radio','textarea'].includes(type)&&!(e instanceof HTMLSelectElement)))return fail('Skjemaet har felt Hirlo ikke kan besvare sikkert. Kontroller dem selv.');
 screening.push(label);
 if(p.screening==='inspect')continue;
 const expected=p.screening.find(a=>a.label===label)?.value;
 if(expected===undefined||!hasAnswer(e,expected)||type==='radio'&&(!e.name||!fields.some(other=>other.type==='radio'&&other.name===e.name&&(other as HTMLInputElement).checked)))
  return fail('Et svar i søknadsskjemaet kunne ikke bekreftes mot søknadsprofilen.');
 }

 return {ready:true,screening};}

 // A review may follow a posting link, never a submit button or an ambiguous form.
 if(p.prepareReview&&Array.from(document.querySelectorAll('input[type=password]')).some(visible))
  return {accountRequired:true,jobVerified:matchesJob,blocked:'Logg inn i portalvinduet for å fortsette.'};
 if(p.checkOnly)return fail('Søknadsskjemaet kunne ikke gjenkjennes. Fullfør i portalvinduet.');
 const {guest,apply}=words;
 const choices=Array.from(document.querySelectorAll('a,button')).filter(e=>visible(e)&&!(e as HTMLButtonElement).disabled&&!e.closest('form')&&((e instanceof HTMLAnchorElement)||e.getAttribute('type')==='button'));
 const candidates=choices.filter(e=>guest.test((e.textContent||'').trim()));const next=candidates.length?candidates:choices.filter(e=>apply.test((e.textContent||'').trim()));
 if(next.length!==1){
  const account=Array.from(document.querySelectorAll('input[type=password]')).some(visible)||choices.some(e=>/^(create( an)? account|register|sign up|log in|sign in|opprett( en)? konto|logg inn)$/i.test((e.textContent||'').trim()));
  if(!next.length&&account)return {accountRequired:true,jobVerified:matchesJob,blocked:'Portalen krever en kandidatkonto for denne søknaden.'};
  return fail('Ingen entydig støttet vei til gjestesøknaden ble funnet. Fullfør selv i portalvinduet.');
 }
 const e=next[0];
 if(p.prepareReview){
  if(!matchesJob||!(e instanceof HTMLAnchorElement)||!e.hasAttribute('href')||e.hasAttribute('download')||
    Array.from(document.querySelectorAll('input[type=email],input[type=file],textarea')).some(visible))
   return fail('Åpne søknadsskjemaet i portalvinduet. Hirlo fortsetter når skjemaet er klart.');
  const url=new URL(e.href);
  if(url.protocol!=='https:'||url.origin!==p.origin||url.username||url.password||url.href===location.href||
    p.postingPath&&!words.samePosting(url.pathname,p.postingPath))return fail('Kontroller lenken til søknadsskjemaet i portalvinduet.');
  location.assign(url.href);
  return {navigated:true,jobVerified:true};
 }
 if(e instanceof HTMLAnchorElement){
  const to=new URL(e.href);
  if(to.origin!==p.origin||p.postingPath&&!words.samePosting(to.pathname,p.postingPath))return fail('Gjestevalget går til en annen adresse. Kontroller mottakeren selv.');
 }
 (e as HTMLElement).click();return {navigated:true,jobVerified:matchesJob};
}
export const guestScript=(p:GuestForm)=>`(${guestDOM.toString()})(${JSON.stringify(p)},(${portalLanguage.toString()})(),(${pendingChallenge.toString()}),(${fieldLabel.toString()}),(${screeningMatches.toString()}))`;
