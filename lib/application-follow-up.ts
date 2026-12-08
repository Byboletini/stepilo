import {applicationCapability} from './application-capability';
import {applicationReadiness} from './application-profile';
import type {ApplicationPhase} from './application-progress';
import type {Job,Profile} from './model';
import {sponsorshipBlock} from './onboarding';
import {needsEmployerBrowser,portalVerificationRequired} from './portal-challenge';
import {supportedPortal} from './portal-host';
import {recruiteeLocationRequired} from './recruitee-location';

export const disconnectedGuestMessage='Gjesteinnsending kunne ikke forsøkes fordi portalnettleseren mangler tilkobling.';

type FollowUpAction='portal'|'form'|'location'|'employer'|'receipt'|'profile'|'retry'|'draft'|'jobs';
type FollowUp={title:string;description:string;action:FollowUpAction;fields?:string[]};

export function applicationFollowUp({job,profile,phase,message='',failedSubmission=false,browserConnected,draftQuestions=[]}:{
 job:Job;profile:Profile;phase:ApplicationPhase;message?:string;
 failedSubmission?:boolean;browserConnected:boolean;draftQuestions?:string[];
}):FollowUp|undefined{
 if(phase==='uncertain')return {
  title:'Sjekk om arbeidsgiveren mottok søknaden',
  description:'Hirlo forsøkte å sende, men fikk ingen sikker bekreftelse. Se etter en kvittering i e-posten din eller hos arbeidsgiveren før du eventuelt sender på nytt.',
  action:'receipt',
 };
 const portalUrl=job.applicationUrl||job.url;
 if((phase==='ready'||phase==='attention')&&portalVerificationRequired(message)&&browserConnected&&supportedPortal(portalUrl))return {
  title:'Fullfør sikkerhetskontrollen i Hirlo',
  description:'Åpne portalvinduet, fullfør kontrollen og fortsett utfyllingen i den samme økten.',
  action:'portal',
 };
 if((phase==='ready'||phase==='attention')&&message.includes(recruiteeLocationRequired))return {
  title:'Velg arbeidssted',
  description:'Velg arbeidssted i gjennomgangen før du sender søknaden.',
  action:'location',
 };
 if((phase==='ready'||phase==='attention')&&needsEmployerBrowser(message))return {
  title:'Arbeidsgiverens sikkerhetskontroll stopper Hirlo',
  description:'Portalen har blokkert nettleserøkten. Du kan fullføre søknaden direkte hos arbeidsgiveren.',
  action:'employer',
 };
 if(phase==='ready'){
  // Everything is prepared; the candidate finishes the portal step in person.
  const direct=applicationCapability(job).mode==='direct';
  const portal=browserConnected&&supportedPortal(portalUrl)&&!needsEmployerBrowser(message)&&!/^Søknad og CV er klare\. Åpne stillingen hos arbeidsgiveren/.test(message);
  return {
   title:'Klar – trykk send',
   description:direct||portal
    ?'Søknaden og CV-en er klare. Hirlo fyller ut skjemaet. Fullfør steget som vises, og trykk send.'
    :'Søknaden og CV-en er klare. Åpne stillingen hos arbeidsgiveren og send derfra.',
   action:direct?'form':portal?'portal':'employer',
  };
 }
 if(phase!=='attention')return;
 if((job.expires&&Date.parse(job.expires)<Date.now())||/stillingen er utløpt/i.test(message))return {
  title:'Stillingen er utløpt',
  description:'Søknadsfristen som er registrert for denne stillingen, har gått ut.',
  action:'jobs',
 };
 const url=job.applicationUrl||job.url;
 const canOpenPortal=browserConnected&&supportedPortal(url);
 const mode=applicationCapability(job).mode;
 const inspect:FollowUpAction=mode==='direct'?'form':canOpenPortal?'portal':'employer';
 if(sponsorshipBlock(profile,job))return {
  title:'Arbeidsgiveren tilbyr ikke sponsing',
  description:'Med svarene i søknadsprofilen oppfyller du ikke kravet om å kunne jobbe uten sponsing for denne stillingen.',
  action:'jobs',
 };
 if(/sikkerhetskontroll/i.test(message))return {
  title:'Arbeidsgiveren ber om en sikkerhetskontroll',
  description:'Åpne arbeidsgiverens skjema og fullfør kontrollen hvis den vises. Deretter kan du se hvilke spørsmål som gjenstår.',
  action:'employer',
 };
 if(/siden ble endret under handlingen/i.test(message))return {
  title:'Sjekk hva som skjedde i portalen',
  description:'Portalsiden endret seg mens Hirlo jobbet. Se etter en kvittering hos arbeidsgiveren eller i e-posten din før du prøver å sende igjen.',
  action:'receipt',
 };
 if(/CV-profilen er endret etter utkastet|lagre utkastet med den oppdaterte CV-profilen|søknadsutkastet må klargjøres|utkastet er lagret, men inneholder spørsmål/i.test(message))return {
  title:draftQuestions.length?'Gå gjennom spørsmålene i utkastet':'Søknadsutkastet må gjennomgås',
  description:'Kontroller søknadsteksten og CV-profilen, og lagre utkastet etter at du har gjort eventuelle endringer.',
  action:'draft',
  fields:draftQuestions,
 };
 const missing=applicationReadiness(profile,job).missing;
 if(missing.length&&(!message||message.startsWith('Klargjør søknadsprofilen')||/mangler et svar om arbeidsrett|arbeidsrett eller sponsing er ulike/i.test(message)))return {
  title:'Søknadsprofilen mangler opplysninger',
  description:'Fyll inn punktene nedenfor i søknadsprofilen for å gå videre.',
  action:'profile',
  fields:missing,
 };
 if(message.startsWith(disconnectedGuestMessage))return {
  title:'Hirlo fikk ikke åpnet arbeidsgiverens portal',
  description:canOpenPortal&&mode==='guest'&&missing.length===0
   ?'Forrige forsøk stoppet før innsending. Du kan godkjenne et nytt forsøk med den lagrede søknaden og CV-en.'
   :'Forrige forsøk stoppet før innsending. Du kan åpne arbeidsgiverens skjema og fullføre søknaden der.',
  action:canOpenPortal&&mode==='guest'&&missing.length===0?'retry':'employer',
 };
 if(failedSubmission)return {
  title:'Arbeidsgiverens portal avviste innsendingen',
  description:message||'Kontroller arbeidsgiverens skjema og svarene før du prøver igjen.',
  action:inspect,
 };
 if(/nye svar eller et konkret samtykke/i.test(message))return {
  title:'Arbeidsgiveren trenger svar eller samtykke',
  description:'Åpne skjemaet for å se spørsmålene og samtykkene arbeidsgiveren ber om.',
  action:inspect,
 };
 return {
  title:'Kontroller arbeidsgiverens skjema',
  description:!message||/portalskjemaet kunne ikke fullføres/i.test(message)
   ?'Forrige forsøk ga ingen detaljer om hva som manglet. Åpne skjemaet for å se hvilke felt eller kontroller arbeidsgiveren viser nå.'
   :message,
  action:inspect,
 };
}
