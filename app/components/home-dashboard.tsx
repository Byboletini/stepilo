'use client';
import {ArrowRight,CheckCircle2,Clock} from 'lucide-react';
import {useI18n} from './i18n';
import {onboardingMissing} from '@/lib/onboarding';
import type {Profile} from '@/lib/model';
import type {AgentState} from './onboarding';
import type {SearchInfo} from './search-controls';
import type {ApplicationProgress,ApplicationFilter} from '@/lib/application-progress';

type Props={profile:Profile;agent:AgentState|null;search:SearchInfo;progress:ApplicationProgress;loading:boolean;statusReady:boolean;statusError:boolean;onSetup:()=>void;onJobs:()=>void;onApplications:(filter:ApplicationFilter)=>void;onPause:()=>void};
export default function HomeDashboard({profile,agent,search,progress,loading,statusReady,statusError,onSetup,onJobs,onApplications,onPause}:Props){
 const i18n=useI18n();
 const active=agent?.enabled===true;
 const needsProfile=onboardingMissing(profile).length>0||!profile.applicationProfile?.reviewedAt||agent?.needsReview;
 const available=agent?.scheduleAvailable===true&&(profile.onboarding?.mode!=='automatic'||agent.sendingAvailable===true);
 const needsAction=progress.ready+progress.attention;
 let title='Alt klart akkurat nå',description='',action='Se stillinger',go=onJobs;
 if(needsProfile){title='Gjør profilen klar';description=i18n.t('Fullfør søknadsprofilen for å komme i gang.');action=profile.onboarding?'Fortsett profiloppsettet':'Gjør profilen klar';go=onSetup;}
 else if(!active&&available){title='Velg når Hirlo skal jobbe for deg';action='Se oppsett og kjøretid';go=onSetup;}
 else if(statusReady&&progress.drafts){title='Du har søknader i utkast';action='Se søknadsutkast';go=()=>onApplications('drafts');}
 if(statusReady&&needsAction){
  title='Søknader som trenger deg';
  description=[progress.ready?i18n.t('{0} klare til å sende',progress.ready):'',progress.attention?i18n.t('{0} trenger avklaring',progress.attention):''].filter(Boolean).join(' · ');
  action='Se søknader';go=()=>onApplications('follow-up');
 }

 const searchNext=profile.preferences.monitoring&&(search.schedule?.nextBatchAt||search.schedule?.nextRunAt);
 const applicationNext=active&&agent?.nextRunAt;
 const next=[{label:'Stillingssøk',at:searchNext},{label:'Søknadskjøring',at:applicationNext}]
  .filter((item):item is {label:string;at:string}=>typeof item.at==='string'&&Number.isFinite(Date.parse(item.at)))
  .sort((a,b)=>Date.parse(a.at)-Date.parse(b.at))[0];
 const dateTime=(at:string)=>i18n.date(at,{dateStyle:'short',timeStyle:'short',timeZone:profile.onboarding?.timeZone||'Europe/Oslo'});
 const lastSearch=search.lastSearch,lastRun=agent?.lastRun;
 const unresolved=lastRun?.items.filter(item=>['needs_info','unknown','waiting','skipped'].includes(item.status))??[];
 const agentLabel=active?(agent.mode==='automatic'?'Automatisk innsending er aktiv':'Daglig søk og utkast er aktivt'):agent?.needsReview?'Kontroller endringene før du fortsetter':agent?.schedulePaused||agent?.automaticPaused?'Planlegging venter på aktivering':'Søknadsagenten er ikke aktiv';
 return <>
  <div className="page-heading workspace-heading"><h1>{i18n.t('Oversikt')}</h1></div>
  <section className="panel dashboard-next" aria-labelledby="next-step-title">
   <div>
    <h2 id="next-step-title">{i18n.t(loading?'Henter arbeidsområdet ditt …':!statusReady&&!needsProfile?'Søknadsstatus':title)}</h2>
    {!loading&&description&&(statusReady||needsProfile)&&<p>{description}</p>}
    {!loading&&!statusReady&&<p role="status">{i18n.t(statusError?'Søknadsstatus kunne ikke hentes fullstendig. Åpne Søknader for å oppdatere.':'Henter søknadsstatus …')}</p>}
   </div>
   {!loading&&<button className="button primary" onClick={!statusReady&&!needsProfile?()=>onApplications('all'):go}>
    {i18n.t(!statusReady&&!needsProfile?'Se søknader':action)}<ArrowRight size={17}/>
   </button>}
  </section>
  <section className="dashboard-summary" aria-label={i18n.t('Søknadsstatus og kjøretid')}>
   <div className="panel dashboard-stat"><CheckCircle2 size={18} aria-hidden="true"/><div><h2>{i18n.t('Mottak bekreftet')}</h2><p>{!loading&&statusReady?progress.counts.confirmed:'—'}</p></div></div>
   <div className="panel dashboard-stat"><Clock size={18} aria-hidden="true"/><div><h2>{i18n.t('Neste kjøring')}</h2><p>{loading?'—':next?<><time dateTime={next.at}>{dateTime(next.at)}</time><span>{i18n.t(next.label)}</span></>:i18n.t('Ikke planlagt')}</p></div></div>
  </section>
  <details className="workspace-details dashboard-run-details">
   <summary>{i18n.t('Kjøringer og detaljer')}</summary>
   <div className="dashboard-run-content">
    <section>
     <h2>{i18n.t('Stillingssøk')}</h2>
     <p>{i18n.t(profile.preferences.monitoring?'Automatisk stillingssøk er aktivt':'Automatiske søk er pauset.')}</p>
     {searchNext&&Number.isFinite(Date.parse(searchNext))&&<p>{i18n.t('Neste automatiske søk: {0}',dateTime(searchNext))}</p>}
     {lastSearch?.lastRunAt&&<p>{i18n.t(lastSearch.error?'Siste søkeforsøk: {0}':'Siste stillingssøk: {0}',dateTime(lastSearch.lastRunAt))}
      {!lastSearch.error&&i18n.t(' · {0} relevante treff i siste kjøring',lastSearch.matched)}</p>}
     {profile.preferences.monitoring&&search.schedule?.nextBatchAt&&<p>{i18n.t('Uferdig søk fortsetter automatisk ved neste oppdatering.')}</p>}
     <button className="text-button" onClick={onJobs}>{i18n.t('Se stillinger')}</button>
    </section>
    <section>
     <h2>{i18n.t('Søknadskjøring')}</h2>
     <p>{i18n.t(agentLabel)}</p>
     {applicationNext&&Number.isFinite(Date.parse(applicationNext))&&<p>{i18n.t('Neste planlagte søknadskjøring: {0}',dateTime(applicationNext))}</p>}
     {lastRun&&<p>{i18n.t('Siste søknadskjøring: {0}',dateTime(lastRun.updatedAt))}
      {' · '}{i18n.t('{0} bekreftet sendt',lastRun.items.filter(item=>item.status==='submitted').length)}</p>}
     {active&&!lastRun&&<p>{i18n.t('Venter på første søknadskjøring.')}</p>}
     {lastRun?.searchMessage&&<p>{i18n.t(lastRun.searchMessage)}</p>}
     {statusReady&&progress.queued>0&&<p>{i18n.t('{0} søknader er i kø eller under behandling. De er ikke bekreftet sendt.',progress.queued)}</p>}
     {unresolved.length>0&&<details><summary>{i18n.t('Se hvorfor søknader stoppet')}</summary><ul>{unresolved.map(item=><li key={item.jobId}><strong>{item.title} · {item.company}</strong>{item.portal&&<> · {item.portal}</>}<br/>{i18n.t(item.message)}</li>)}</ul></details>}
     <div className="button-row wrap"><button className="text-button" onClick={onSetup}>{i18n.t('Se oppsett og kjøretid')}</button>{active&&<button className="text-button" onClick={onPause}>{i18n.t('Pause agenten')}</button>}</div>
    </section>
   </div>
  </details>
 </>;
}

export function ApplicationProgressBar({progress,selected,onSelect,statusReady}:{progress:ApplicationProgress;selected:ApplicationFilter;onSelect:(filter:ApplicationFilter)=>void;statusReady:boolean}){
 const i18n=useI18n();
 const filters:[ApplicationFilter,string,number][]=[
  ['all','Alle',progress.total],['follow-up','Trenger deg',progress.ready+progress.attention],['drafts','Utkast',progress.drafts],['sent','Sendt',progress.sent],
 ];
 if(selected==='queued')filters.push(['queued','I kø',progress.queued]);
 return <div className="application-filters" role="group" aria-label={i18n.t('Filtrer søknader')}>{filters.map(([id,label,count])=><button key={id} disabled={!statusReady&&id!=='all'} aria-pressed={selected===id} onClick={()=>onSelect(id)}>{i18n.t(label)} <span>{statusReady?count:'—'}</span></button>)}</div>;
}
