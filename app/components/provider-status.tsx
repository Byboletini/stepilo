'use client';
import {useI18n} from './i18n';
const sources=[
 ['NAV / Arbeidsplassen','Tilkoblet','https://navikt.github.io/pam-stilling-feed/'],
 ['JobTech / Platsbanken','Tilkoblet','https://data.arbetsformedlingen.se/dataservice/jobsearch/'],
 ['Greenhouse / Lever / Ashby','Tilkoblet per verifisert arbeidsgiver','https://docs.greenhouse.io/job-board'],
 ['EURES','Krever godkjent EURES-partnerstatus','https://europa.eu/eures/portal/jv-se/home'],
 ['Bundesagentur für Arbeit','Offisiell tilgang for samlet henting må avklares','https://www.arbeitsagentur.de/jobsuche/'],
 ['Careerjet','Krever publisher-nøkkel og avklaring for bakgrunnssøk','https://www.careerjet.com/partners/api'],
];
export default function ProviderStatus(){const i18n=useI18n();return <section className="panel form-panel"><h3>{i18n.t('Kilder og tilgang')}</h3><div className="coverage-scroll"><table><tbody>{sources.map(([name,status,url])=><tr key={name}><th scope="row"><a href={url} target="_blank" rel="noopener noreferrer">{name}</a></th><td>{i18n.t(status)}</td></tr>)}</tbody></table></div><p className="small muted">{i18n.t('ATS-kilder søkes per arbeidsgiver. De er ikke én felles database med alle stillinger.')}</p></section>;}
