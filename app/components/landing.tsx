'use client';

import {FileText, Search, Send} from 'lucide-react';
import {useI18n} from './i18n';
import {Pricing} from './pricing';

const steps = [
 {
  Icon: Search,
  title: 'Finn og lagre stillinger',
  description: 'Søk i tilkoblede jobbportaler og karrieresider. Du kan også legge inn en annonse du har funnet selv.',
 },
 {
  Icon: FileText,
  title: 'Gjør søknaden klar',
  description: 'Importer eller bygg CV-en din. Skriv søknadsbrev med AI basert på profilen og annonsen. AI-CV med språkvalg og PDF er i pilot.',
 },
 {
  Icon: Send,
  title: 'Send og følg opp',
  description: 'Se over CV, brev og svar før du sender. Følg statusen på hver søknad i Hirlo.',
 },
] as const;

const faq = [
 ['Kan jeg sende med ett klikk?', 'Når CV, søknadsbrev og obligatoriske svar er klare, kan du trykke «Send søknad» på støttede skjemaer. Noen arbeidsgivere ber deg logge inn, svare på spørsmål eller fullføre en sikkerhetskontroll først.'],
 ['Hva kan AI hjelpe med?', 'Med en AI-tilkobling kan du lage og forbedre søknadsbrev. Du ser over teksten og velger selv hva du vil bruke.'],
 ['Finner Hirlo alle stillinger?', 'Utvalget dekker deler av jobbmarkedet og bygges ut fortløpende. Kildetilgang, arbeidsgivernes nettsider og dine filtre avgjør hvilke stillinger som blir funnet.'],
 ['Trenger jeg en ChatGPT-konto?', 'Nei. Du kan opprette konto og logge inn med e-post. Eksisterende ChatGPT-brukere kan fortsette med kontoen sin.'],
] as const;

const paidFaq = [
 ['Hva er inkludert i kvoten?', 'Kvoten gjelder søknader med bekreftet mottak hos arbeidsgiveren. Utkast og avviste forsøk bruker ingen plass. Et uklart innsendingsutfall holder av én plass til det er avklart. Begge planene har faste månedlige grenser.'],
 ['Hvordan fungerer årsprisen?', 'Du betaler for ett år samlet og sparer 40 % sammenlignet med 12 månedsbetalinger. Søknadskvoten fornyes hver måned. Ubrukte plasser overføres ikke.'],
] as const;

export default function Landing({signedIn,paymentsEnabled = true}:{signedIn:boolean;paymentsEnabled?:boolean}) {
 const i18n = useI18n();
 const cta = signedIn ? '/' : '/register';
 const ctaLabel = i18n.t(signedIn ? 'Åpne arbeidsområdet' : 'Opprett konto');
 const previewSrc = i18n.locale === 'nb' ? '/images/hirlo-workspace-preview.webp' : '/images/hirlo-workspace-preview-' + i18n.locale + '.webp';

 return <div className="landing-content orbit-landing">
  <section className="orbit-hero" aria-labelledby="orbit-title">
   <div className="orbit-hero-photo" aria-hidden="true"/>
   <h1 id="orbit-title">{i18n.t('Hele jobbsøkingen på ett sted.')}</h1>
   <p className="orbit-lead">{i18n.t('Samle stillingsannonser, CV-er og søknader. Bruk AI til å skrive søknadsbrev til stillingene du vil ha.')}</p>
   <div className="orbit-actions">
    <a className="button primary" href={cta}>{ctaLabel}</a>
    <a className="button secondary" href="#slik-fungerer-det">{i18n.t('Slik fungerer Hirlo')}</a>
   </div>
   <p className="orbit-pilot">{i18n.t('Se over søknaden og send med ett klikk på støttede skjemaer.')}</p>
  </section>

  <section className="landing-product-preview" aria-labelledby="product-preview-title">
   <div className="landing-product-heading">
    <h2 id="product-preview-title">{i18n.t('Neste steg, stillinger og søknadsstatus i én oversikt.')}</h2>
   </div>
   <figure>
    <a href={previewSrc} target="_blank" rel="noopener noreferrer" aria-label={i18n.t('Se større bilde av arbeidsområdet')}>
     <img src={previewSrc} width="1280" height="720" loading="lazy" alt={i18n.t('Eksempel fra arbeidsområdet med en testprofil.')}/>
    </a>
   </figure>
  </section>

  <section className="landing-section" id="slik-fungerer-det">
   <h2>{i18n.t('Fra annonse til sendt søknad')}</h2>
   <div className="landing-steps">
    {steps.map(({Icon,title,description}) => <article key={title}>
     <Icon size={24} aria-hidden="true"/>
     <h3>{i18n.t(title)}</h3>
     <p>{i18n.t(description)}</p>
    </article>)}
   </div>
  </section>

  <section className="landing-section" id="priser">
   {paymentsEnabled&&<>
    <h2>{i18n.t('Planer og priser')}</h2>
    <p>{i18n.t('To pakker med tydelige grenser. Velg månedlig betaling eller spar 40 % med årsabonnement.')}</p>
   </>}
   <Pricing compact signedIn={signedIn} paymentsEnabled={paymentsEnabled}/>
  </section>

  <section className="landing-section landing-faq">
   <div><h2>{i18n.t('Spørsmål og svar')}</h2></div>
   <div>
    {(paymentsEnabled ? [...faq,...paidFaq] : faq).map(([question,answer]) => <details key={question}>
     <summary>{i18n.t(question)}</summary>
     <p>{i18n.t(answer)}</p>
    </details>)}
   </div>
  </section>

  <section className="landing-final">
   <div className="landing-final-photo" aria-hidden="true"/>
   <h2>{i18n.t('Klar til å samle jobbsøkingen?')}</h2>
   <a className="button primary" href={cta}>{ctaLabel}</a>
  </section>
 </div>;
}
