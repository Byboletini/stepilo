'use client';
import {useEffect,useState} from 'react';
import {ShieldCheck} from 'lucide-react';
import {useI18n} from './i18n';
export default function AuthenticationSettings(){const i18n=useI18n();const [state,setState]=useState<{ready:boolean;linked:boolean;provider:string;email:string}|null>(null),[error,setError]=useState(false);
 useEffect(()=>{let active=true;void fetch('/api/auth/status',{credentials:'same-origin'}).then(async r=>{if(!r.ok)throw Error();const data=await r.json() as {ready:boolean;linked:boolean;provider:string;email:string};if(typeof data.ready!=='boolean'||typeof data.linked!=='boolean'||typeof data.email!=='string'||!['chatgpt','workos'].includes(data.provider))throw Error();return data;}).then(data=>{if(active)setState(data);}).catch(()=>{if(active)setError(true);});return()=>{active=false;};},[]);
 return <section className="panel form-panel"><div className="section-heading"><h2>{i18n.t('Innlogging til Hirlo')}</h2><ShieldCheck size={20}/></div>{error?<p role="alert">{i18n.t('Innloggingsstatus kunne ikke hentes. Prøv igjen senere.')}</p>:!state?<p>{i18n.t('Henter innloggingsstatus …')}</p>:<><p>{state.provider==='workos'?i18n.t('Du er logget inn med e-post. Du trenger ikke ChatGPT-konto.'):i18n.t('Du bruker den eksisterende ChatGPT-innloggingen.')}</p><p className="small muted">{state.email}</p>{state.linked?<p className="inline-note">{i18n.t('E-postinnlogging er koblet til dette arbeidsområdet.')}</p>:state.ready?<><p>{i18n.t('Bekreft den samme e-postadressen for å bruke dette arbeidsområdet uten ChatGPT. CV, søknader og innstillinger beholdes.')}</p><form action="/auth/link" method="post" target="_top"><button className="button secondary" type="submit">{i18n.t('Koble til e-postinnlogging')}</button></form></>:<p className="inline-note">{i18n.t('E-postinnlogging klargjøres. Eksisterende innlogging fungerer fortsatt.')}</p>}<p className="small muted">{i18n.t('Kontaktadressen i CV-en endrer ikke hvilken konto du logger inn med.')}</p>{state.provider==='workos'&&state.ready&&<details>
  <summary>{i18n.t('Slett kontoen min')}</summary>
  <p>{i18n.t('Kontoen, CV-ene, søknadene og innstillingene dine slettes permanent. Hirlo stopper planlagte kjøringer og avslutter abonnement kjøpt på Hirlos nettside.')}</p>
  <p>{i18n.t('Hvis du abonnerer via Apple, må du si opp abonnementet i App Store for å stoppe videre betaling.')}</p>
  <p>{i18n.t('Søknader arbeidsgivere allerede har mottatt, må du eventuelt trekke hos arbeidsgiveren.')}</p>
  <form action="/auth/delete-account" method="post" target="_top">
   <label className="check-field"><input name="confirm" value="yes" type="checkbox" required/><span>{i18n.t('Jeg bekrefter permanent sletting av Hirlo-kontoen min.')}</span></label>
   <button className="button danger" type="submit">{i18n.t('Bekreft med ny innlogging')}</button>
  </form>
 </details>}</>}</section>;
}
