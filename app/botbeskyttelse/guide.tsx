'use client';

import {useRef, useState} from 'react';
import {Clock, ImageIcon, LockKeyhole, MousePointerClick, ShieldCheck, X} from 'lucide-react';

const categories = ['Verifisering', 'Tilgang', 'Ventetid'] as const;
type Category = typeof categories[number];

const guides = [
  {
    category: 'Verifisering', icon: MousePointerClick, title: 'Avkryssingsboks',
    signal: 'Portalen ber deg bekrefte at du er et menneske.',
    action: 'Åpne originalannonsen og fullfør avkryssingen i nettleseren din.',
    continue: 'Gå videre i portalen når skjemaet blir tilgjengelig. Kontroller feltene før du sender.',
  },
  {
    category: 'Verifisering', icon: ImageIcon, title: 'Bilde- eller lydoppgave',
    signal: 'Portalen viser en oppgave der du skal velge bilder eller lytte til lyd.',
    action: 'Fullfør oppgaven på arbeidsgiverens side. Bruk lyd- eller tilgjengelighetsvalget hvis portalen tilbyr det.',
    continue: 'Hvis oppgaven hindrer deg i å søke, bruk kontaktinformasjonen i annonsen for å be om en tilgjengelig søknadsvei.',
  },
  {
    category: 'Verifisering', icon: ShieldCheck, title: 'Kontroll av nettleseren',
    signal: 'En mellomside sier at nettleseren eller forbindelsen kontrolleres.',
    action: 'La kontrollen fullføres på arbeidsgiverens side. Følg eventuelle instrukser som vises der.',
    continue: 'Hvis kontrollen gjentas, kan du åpne annonsen på nytt fra arbeidsgiverens karriereside eller kontakte dem.',
  },
  {
    category: 'Tilgang', icon: LockKeyhole, title: 'Innlogging eller engangskode',
    signal: 'Portalen ber om en konto, innlogging eller bekreftelse på e-post.',
    action: 'Logg inn hos arbeidsgiveren og tast eventuelle engangskoder inn på portalens egen side.',
    continue: 'Åpne søknaden igjen etter innlogging og kontroller at riktig annonse og utkast er valgt.',
  },
  {
    category: 'Ventetid', icon: Clock, title: 'Midlertidig pause',
    signal: 'Portalen melder at for mange forespørsler er sendt eller ber deg vente.',
    action: 'Vent så lenge portalen oppgir. Sjekk søknadsfristen hvis den nærmer seg.',
    continue: 'Kontroller portalens søknadsoversikt før du prøver igjen, slik at du unngår å sende samme søknad to ganger.',
  },
] satisfies {category: Category; icon: typeof Clock; title: string; signal: string; action: string; continue: string}[];

export default function BotProtectionGuide() {
  const [filter, setFilter] = useState<Category | 'Alle'>('Alle');
  const [selected, setSelected] = useState<typeof guides[number] | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const filters = ['Alle', ...categories] as const;
  const visible = guides.filter(guide => filter === 'Alle' || guide.category === filter);

  return <section className="bpg" aria-labelledby="bpg-heading" lang="nb">
    <header className="bpg-intro">
      <h1 id="bpg-heading">Feltguide for botbeskyttelse</h1>
      <p>Slik kjenner du igjen kontrollene som kan dukke opp på en jobbportal, og fortsetter søknaden hos arbeidsgiveren.</p>
    </header>
    <div className="bpg-filters" role="group" aria-label="Filtrer kontroller">
      {filters.map(category => <button key={category} type="button" aria-pressed={filter === category}
        onClick={() => setFilter(category)}>
        {category} <span>{category === 'Alle' ? guides.length : guides.filter(guide => guide.category === category).length}</span>
      </button>)}
    </div>
    <p className="sr-only" role="status">{visible.length} kontroller vises</p>
    <div className="bpg-grid">
      {visible.map(guide => <article className="bpg-card" key={guide.title}>
        <guide.icon size={22} aria-hidden="true"/>
        <h2>{guide.title}</h2>
        <p>{guide.signal}</p>
        <button className="bpg-open" type="button" aria-haspopup="dialog" aria-label={`Les om ${guide.title}`} onClick={() => {
          setSelected(guide);
          dialog.current?.showModal();
        }}>Se hva du kan gjøre</button>
      </article>)}
    </div>
    <dialog className="bpg-drawer" ref={dialog} aria-labelledby="bpg-drawer-title" onClose={() => setSelected(null)}>
      <button type="button" className="bpg-close" aria-label="Lukk detaljer" autoFocus onClick={() => dialog.current?.close()}>
        <X size={24} aria-hidden="true"/>
      </button>
      {selected && <>
        <h2 id="bpg-drawer-title">{selected.title}</h2>
        <table>
          <caption className="sr-only">Kontroll og neste steg</caption>
          <tbody>
            <tr><th scope="row">Dette ser du</th><td>{selected.signal}</td></tr>
            <tr><th scope="row">Dette gjør du</th><td>{selected.action}</td></tr>
            <tr><th scope="row">Slik fortsetter du</th><td>{selected.continue}</td></tr>
          </tbody>
        </table>
      </>}
    </dialog>
  </section>;
}
