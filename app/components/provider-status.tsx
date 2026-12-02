'use client';
import {useI18n} from './i18n';
import {useEffect,useState} from 'react';
import {employerBoards} from '@/lib/employer-sources';
import {restrictedSources} from '@/lib/source-access';
const sources=[
 ['NAV / Arbeidsplassen','Henting støttes · leverandørtilgang kan kreves','https://navikt.github.io/pam-stilling-feed/'],
 ['JobTech / Platsbanken','Automatisk henting støttes','https://data.arbetsformedlingen.se/dataservice/jobsearch/'],
 ['Arbeitnow · Tyskland','Automatisk henting støttes','https://www.arbeitnow.com/api'],
 ['Remotli · Sveits','Automatisk henting støttes','https://remotli.ch'],
 ['Himalayas','Henting støttes · leverandørtilgang kan kreves','https://himalayas.app/api'],
 ['Jobicy','Automatisk henting støttes','https://jobicy.com/jobs-rss-feed'],
];
export default function ProviderStatus(){const i18n=useI18n();const [countries,setCountries]=useState<string[]|null>(null);const [failed,setFailed]=useState(false);
 useEffect(()=>{const abort=new AbortController();fetch('/api/source-access',{credentials:'same-origin',signal:abort.signal}).then(async r=>{if(!r.ok)throw new Error();const data=await r.json() as {joobleCountries?:unknown};if(!Array.isArray(data.joobleCountries))throw new Error();setCountries(data.joobleCountries.filter((v:unknown)=>typeof v==='string'));}).catch(()=>{if(!abort.signal.aborted)setFailed(true);});return()=>abort.abort();},[]);
 return <section className="panel form-panel" aria-labelledby="source-access-title"><h3 id="source-access-title">{i18n.t('Kilder og tilgang')}</h3><p>{i18n.t('Bedriftenes egne karrieresider: {0} arbeidsgivere i {1} søknadssystemer.',employerBoards.length,new Set(employerBoards.map(b=>b.provider)).size)}</p><p className="small muted">Greenhouse · Lever · Ashby · SmartRecruiters · Recruitee · Personio · Teamtailor</p><div className="coverage-scroll"><table><tbody>{sources.map(([name,status,url])=><tr key={name}><th scope="row"><a href={url} target="_blank" rel="noopener noreferrer">{name}</a></th><td>{i18n.t(status)}</td></tr>)}</tbody></table></div><p className="small muted">{i18n.t('ATS-kilder søkes per arbeidsgiver. De er ikke én felles database med alle stillinger.')}</p><p className="small muted">{i18n.t('Siste søkeresultat viser om kilden svarte. En støttet stillingsliste gir ikke automatisk tilgang til å sende søknader.')}</p><details><summary>{i18n.t('Flere kilder og hva som gjenstår')}</summary><div className="coverage-scroll"><table><tbody>{restrictedSources.map(source=><tr key={source.name}><th scope="row"><a href={source.url} target="_blank" rel="noopener noreferrer">{source.name}</a></th><td>{source.name==='Jooble'&&countries?.length?i18n.t('Konfigurert for {0} land',countries.length):i18n.t(source.status)}</td></tr>)}</tbody></table></div>{failed&&<p className="small muted" role="status">{i18n.t('Tilgangsstatus kunne ikke kontrolleres.')}</p>}<p className="small muted">{i18n.t('Ingen betalt datakilde er aktivert. Jooble krever egen tilgang per land og er begrenset til 100 forespørsler per døgn per nøkkel.')}</p></details></section>;}
