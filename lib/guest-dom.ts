import {pendingChallenge} from './portal-challenge';
// Only explicit, same-origin navigation. Never clicks submit, login or registration.
export function guestDOM(p:{origin:string;title:string;company:string;checkOnly?:boolean;userCompleted?:boolean;allowCvOnly?:boolean}){
 const fail=(blocked:string)=>({blocked});
 if(location.origin!==p.origin)return fail('Portalen byttet adresse. Kontroller mottakeren i Hirlo.');
 const visible=(e:Element)=>!!e.getClientRects().length;
 const challenge=pendingChallenge();if(challenge)return fail(challenge);
 const forms=Array.from(document.forms).filter(f=>visible(f)&&Array.from(f.querySelectorAll('input[type=file]')).some(visible));
 if(forms.length===1){const f=forms[0];const action=new URL(f.action||location.href);if(action.origin!==p.origin||action.protocol!=='https:')return fail('Søknadsskjemaet sender til en annen adresse. Kontroller mottakeren selv.');
 const text=(document.body.textContent||'').toLowerCase().replace(/\s+/g,' ');if(!text.includes(p.title.toLowerCase().replace(/\s+/g,' '))||!text.includes(p.company.toLowerCase().replace(/\s+/g,' ')))return fail('Stillingen og arbeidsgiveren kunne ikke bekreftes i gjesteskjemaet.');
 const hasCvAndEmail=Array.from(f.querySelectorAll('input[type=file]')).some(e=>visible(e)&&/\bcv\b|resume|curriculum/.test([e.getAttribute('name'),e.id,e.getAttribute('aria-label'),...Array.from((e as HTMLInputElement).labels||[]).map(l=>l.textContent)].join(' ').toLowerCase()))&&Array.from(f.querySelectorAll('input[type=email]')).some(visible);
 if(!(p.allowCvOnly&&hasCvAndEmail)&&!Array.from(f.querySelectorAll('textarea')).some(e=>visible(e)&&/cover|letter|søknad|motivasjon|motivation/.test([e.name,e.id,...Array.from(e.labels||[]).map(l=>l.textContent)].join(' ').toLowerCase())))return fail('Skjemaet mangler et gjenkjent felt for søknadsbrevet. Fullfør selv i portalen.');
 const fields=Array.from(f.querySelectorAll('input,textarea,select')).filter(e=>visible(e)&&!(e as HTMLInputElement).disabled) as (HTMLInputElement|HTMLTextAreaElement|HTMLSelectElement)[];
 for(const e of fields){const type=(e as HTMLInputElement).type;const label=[e.name,e.id,e.getAttribute('aria-label'),...Array.from(e.labels||[]).map(l=>l.textContent)].join(' ').toLowerCase();if(['submit','button','hidden'].includes(type))continue;
 if(p.userCompleted&&type!=='password')continue;
 if(['password','checkbox','radio'].includes(type)||e instanceof HTMLSelectElement)return fail('Skjemaet krever valg, samtykke eller innlogging. Fullfør dette selv.');
 if(!/e.?mail|phone|telefon|mobile|mobil|surname|last.?name|family.?name|etternavn|first.?name|given.?name|fornavn|full.?name|fullname|\bname\b|\bnavn\b|cover|letter|søknad|soknad|motivasjon|motivation|\bcv\b|resume|curriculum/.test(label)&&type!=='email'&&type!=='tel')return fail('Skjemaet har felt Hirlo ikke kan besvare sikkert. Kontroller dem selv.');}

 return {ready:true};}
 if(p.checkOnly)return fail('Søknadsskjemaet kunne ikke gjenkjennes. Fullfør i portalvinduet.');
 const guest=/^(continue|apply|proceed)( as( a)?)? guest$|^(fortsett|søk) som gjest$|^als gast (fortfahren|bewerben)$|^continuer (en tant que|comme) invité$/i;
 const apply=/^(apply( now| for this (job|position))?|søk( på stillingen)?|søk nå|jetzt bewerben|postuler)$/i;
 const choices=Array.from(document.querySelectorAll('a,button')).filter(e=>visible(e)&&!(e as HTMLButtonElement).disabled&&!e.closest('form')&&((e instanceof HTMLAnchorElement)||e.getAttribute('type')==='button'));
 const candidates=choices.filter(e=>guest.test((e.textContent||'').trim()));const next=candidates.length?candidates:choices.filter(e=>apply.test((e.textContent||'').trim()));
 if(next.length!==1)return fail(document.querySelector('input[type=password]')?'Ingen entydig gjestevei ble funnet. Portalen krever innlogging eller din hjelp.':'Ingen entydig støttet vei til gjestesøknaden ble funnet. Fullfør selv i portalvinduet.');
 const e=next[0];if(e instanceof HTMLAnchorElement&&new URL(e.href).origin!==p.origin)return fail('Gjestevalget går til en annen adresse. Kontroller mottakeren selv.');
 (e as HTMLElement).click();return {navigated:true};
}
export const guestScript=(p:Parameters<typeof guestDOM>[0])=>`(()=>{const pendingChallenge=${pendingChallenge.toString()};return (${guestDOM.toString()})(${JSON.stringify(p)});})()`;
