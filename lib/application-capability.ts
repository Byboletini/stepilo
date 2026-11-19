import {applicationTarget} from './portal-target';
import {supportedPortal} from './portal-host';
import type {Job} from './model';
export function applicationCapability(job:Job){
 const url=job.applicationUrl||job.url;
 if(applicationTarget(url))return {mode:'direct' as const,message:'Stepilo kan forsøke direkte innsending etter godkjenning. Ekstra spørsmål og samtykker kan kreve din hjelp.'};
 if(supportedPortal(url))return {mode:'guest' as const,message:'Gjesteinnsending må kontrolleres. Etter godkjenning prøver Stepilo gjenkjente gjestevalg og søknadsskjemaer. Innlogging, samtykker eller ukjente felt kan kreve din hjelp.'};
 return {mode:'manual' as const,message:'Automatisk innsending støttes ikke for denne portaladressen. Du må fullføre søknaden selv; Stepilo kan klargjøre søknad og CV.'};
}
