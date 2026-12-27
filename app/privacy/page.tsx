import type {Metadata} from 'next';
import {cookies} from 'next/headers';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {title:'Privacy policy | Hirlo', robots:{index:false, follow:false}};

const email = 'kushtrimboletini@icloud.com';
const registry = 'https://virksomhet.brreg.no/nb/oppslag/enheter/936010946';
const authority = 'https://www.datatilsynet.no/';

const nb = {
  title:'Hirlos personvernerklæring',
  draft:'Utkast. Miku AS må bekrefte leverandøravtalene, eventuelle overføringer utenfor EØS og lagringstiden i sikkerhetskopier før erklæringen publiseres.',
  sections:[
    ['Hvem har ansvaret?', 'Miku AS, organisasjonsnummer 936 010 946, har ansvar for personopplysningene i Hirlo. Kontakt oss på e-post om personvern eller bruk av Hirlo.'],
    ['Konto og jobbsøking', 'Vi behandler e-postadresse, innloggingsopplysninger, innstillinger, profil, CV, lagrede stillinger, søknader og status. Opplysningene brukes til å levere Hirlo, holde oversikt over jobbsøkingen og gjøre arbeidsområdet tilgjengelig på tvers av enheter.'],
    ['Innsending og skrivehjelp', 'Når du ber Hirlo sende en søknad, mottar arbeidsgiveren opplysningene i søknaden og svarene som følger med. En arbeidsgiver kan beholde sine egne kopier. Når AI-skrivehjelp brukes, behandler OpenAI teksten som trengs for oppgaven. Det kan være tekst fra profilen eller CV-en, stillingsannonsen og søknadsutkastet.'],
    ['Leverandører og tilgang', 'Cloudflare leverer drift og lagring. WorkOS håndterer e-postinnlogging. Avhengig av hvordan du bruker Hirlo, kan Cloudflare Browser Rendering eller Browserbase åpne arbeidsgiverens portal på dine vegne, og Stripe kan behandle abonnement og betaling. Autorisert kundestøtte kan få tilgang ved feilsøking. Slik tilgang loggføres.'],
    ['Behandlingsgrunnlag', 'Opplysningene vi trenger for å levere kontoen, jobbsøkingen, skrivetjenesten eller et abonnement, brukes for å oppfylle avtalen om tjenesten. Der vi ber om samtykke til en valgfri funksjon, kan du trekke samtykket tilbake. Vi bruker en berettiget interesse for sikker drift, misbruksforebygging og feilsøking. Opplysninger som må beholdes etter regnskapsregler, lagres for å oppfylle en lovpålagt plikt.'],
    ['Lagring og sletting', 'Profil, dokumenter og søknadsdata ligger i arbeidsområdet så lenge du beholder dem der. Under Innstillinger → Konto og tilkoblinger → Slett kontoen min kan du be om å slette Hirlo-kontoen og arbeidsområdet. Du kan følge slettingen på statussiden. Betalingsopplysninger som må beholdes etter loven, og opplysninger arbeidsgivere allerede har mottatt, håndteres særskilt.'],
    ['Dine rettigheter', 'Kontakt oss hvis du vil ha innsyn, rette opplysninger, be om sletting eller begrensning, protestere mot behandling eller få utlevert opplysninger. Du har også rett til å klage til Datatilsynet.'],
  ],
  authority:'Datatilsynet',
  registry:'Selskapsopplysninger hos Brønnøysundregistrene',
};
const en = {
  title:'Hirlo privacy policy',
  draft:'Draft. Miku AS needs to confirm its provider agreements, any data transfers outside the EEA and backup retention periods before publishing this policy.',
  sections:[
    ['Who is responsible?', 'Miku AS, Norwegian organisation number 936 010 946, is responsible for personal data processed in Hirlo. Email us with questions about privacy or using Hirlo.'],
    ['Your account and job search', 'We process your email address, sign-in information, settings, profile, CV, saved jobs, applications and application statuses. We use this information to provide Hirlo, help you track your job search and make your workspace available across devices.'],
    ['Submitting applications and writing assistance', 'When you ask Hirlo to submit an application, the employer receives the information and answers in your application. The employer may keep its own copies. When you use AI writing assistance, OpenAI processes the text required for the task. This may include text from your profile or CV, the job listing and your application draft.'],
    ['Providers and access', 'Cloudflare provides hosting and storage. WorkOS handles email sign-in. Depending on how you use Hirlo, Cloudflare Browser Rendering or Browserbase may open employer portals on your behalf, and Stripe may process subscriptions and payments. Authorised support staff can access workspace information for troubleshooting. That access is logged.'],
    ['Legal bases', 'We use information necessary to provide accounts, job search, writing assistance or a subscription to fulfil our service agreement. Where we ask you to consent to an optional feature, you can withdraw that consent. We rely on legitimate interests for security, abuse prevention and troubleshooting. Information required for accounting is kept to meet legal obligations.'],
    ['Retention and deletion', 'Your profile, documents and applications stay in your workspace while you choose to keep them there. To delete the Hirlo account and workspace, go to Settings → Account and connections → Delete my account. You can check the status on the confirmation page. Payment records we must retain by law and information already received by employers are handled separately.'],
    ['Your rights', 'Contact us to request access, correct information, ask for deletion or restriction, object to processing, or request a copy of your data. You can also lodge a complaint with the Norwegian Data Protection Authority.'],
  ],
  authority:'Norwegian Data Protection Authority',
  registry:'Company information at the Brønnøysund Register Centre',
};

export default async function PrivacyPage({searchParams}:{searchParams:Promise<{lang?:string}>}) {
  const [query, jar] = await Promise.all([searchParams, cookies()]);
  const locale = query.lang || jar.get('jobelai_language')?.value;
  const policy = locale === 'nb' ? nb : en;
  return <main className="public-page" lang={policy === nb ? 'nb' : 'en'}>
    <article className="panel form-panel" style={{maxWidth:740, margin:'32px auto'}}>
      <nav aria-label="Language"><a href="/privacy?lang=nb" lang="nb">Norsk</a> · <a href="/privacy?lang=en" lang="en">English</a></nav>
      <h1>{policy.title}</h1>
      <p className="inline-note">{policy.draft}</p>
      {policy.sections.map(([heading, text], index) => <section key={heading}>
        <h2>{heading}</h2>
        <p>{text}</p>
        {index === 0 && <p><a href={'mailto:' + email}>{email}</a><br/><a href={registry}>{policy.registry}</a></p>}
        {index === policy.sections.length - 1 && <p><a href={authority}>{policy.authority}</a></p>}
      </section>)}
    </article>
  </main>;
}
