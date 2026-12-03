'use client';
import {ArrowRight,CheckCircle2,Clock,Compass,FileText,ShieldCheck} from 'lucide-react';
import {useI18n} from './i18n';
import {onboardingMissing} from '@/lib/onboarding';
import type {Profile} from '@/lib/model';
import type {AgentState} from './onboarding';
import type {SearchInfo} from './search-controls';
import type {ApplicationProgress,ApplicationFilter} from '@/lib/application-progress';

type Props={profile:Profile;agent:AgentState|null;search:SearchInfo;progress:ApplicationProgress;jobs:number;loading:boolean;statusReady:boolean;statusError:boolean;onSetup:()=>void;onJobs:()=>void;onApplications:(filter:ApplicationFilter)=>void;onPause:()=>void};
export default function HomeDashboard({profile,agent,search,progress,jobs,loading,statusReady,statusError,onSetup,onJobs,onApplications,onPause}:Props){
 const i18n=useI18n(),first=profile.name.trim().split(' ')[0];
 const needsProfile=onboardingMissing(profile).length>0||!profile.applicationProfile?.reviewedAt||agent?.needsReview;
 const available=agent?.scheduleAvailable===true&&(profile.onboarding?.mode!=='automatic'||agent.sendingAvailable===true);
 let title='Se mulighetene som passer deg',description='Profilen din er klar. Se stillingene dine og velg hvilke du vil gå videre med.',action='Se stillinger',go=onJobs;
 if(needsProfile){title='Ett oppsett. En enklere jobbsøking.';description='Samle CV, jobbønsker og praktiske svar. Vi tar vare på det du allerede har fylt ut.';action=profile.onboarding?'Fortsett profiloppsettet':'Gjør profilen klar';go=onSetup;}
 else if(!agent?.enabled&&available){title='Velg når Hirlo skal jobbe for deg';description='Kontroller tidspunkt og fullmakt i siste steg. Du kan endre oppsettet senere.';action='Se oppsett og kjøretid';go=onSetup;}
 else if(progress.drafts){title='Dine neste søknader ligger klare';description='Se gjennom utkastene og følg neste steg for hver stilling.';action='Se søknadsutkast';go=()=>onApplications('drafts');}
 else if(agent?.enabled){title='Hirlo følger jobbønskene dine';description='Du finner nye muligheter og fremdriften på søknadene her.';action='Se stillinger';}
 if(statusReady&&progress.attention){title='Noen søknader trenger en avklaring';description='Se hva som mangler eller om mottaket må bekreftes før du går videre.';action='Se hva som må avklares';go=()=>onApplications('attention');}
 if(statusReady&&progress.ready){title='Søknader er klare – trykk send';description='Hirlo har laget søknad og CV og fyller ut skjemaet. Du fullfører steget som vises og trykker send.';action='Fullfør og send';go=()=>onApplications('ready');}
 const active=agent?.enabled===true;
 const agentLabel=active?(agent.mode==='automatic'?'Automatisk innsending er aktiv':'Daglig søk og utkast er aktivt'):agent?.needsReview?'Kontroller endringene før du fortsetter':agent?.schedulePaused||agent?.automaticPaused?'Planlegging venter på aktivering':'Søknadsagenten er ikke aktiv';
 const dateTime=(value:string)=>i18n.date(value,{dateStyle:'short',timeStyle:'short'});
 const lastSearch=search.lastSearch,lastRun=agent?.lastRun;
 const sent=lastRun?.items.filter(item=>item.status==='submitted').length??0;
 const needsReview=lastRun?.items.filter(item=>item.status==='needs_info').length??0;
 const waiting=lastRun?.items.filter(item=>item.status==='waiting').length??0;
 const readyCount=lastRun?.items.filter(item=>item.status==='ready').length??0;
 const unresolved=lastRun?.items.filter(item=>['needs_info','unknown','waiting','skipped'].includes(item.status))??[];
 return <>
 <div className="page-heading dashboard-heading"><div><span className="eyebrow">{i18n.t('DIN JOBBSØKING')}</span><h1>{first?i18n.t('Hei, {0}.',first):i18n.t('Din jobbsøking, samlet.')}</h1><p>{i18n.t('Neste steg og faktisk fremdrift, på ett sted.')}</p></div><span className="date-label">{i18n.date(new Date(),{day:'numeric',month:'long',timeZone:'Europe/Oslo'})}</span></div>
 <section className="dashboard-next" aria-labelledby="next-step-title"><div className="dashboard-next-copy"><span className="eyebrow">{i18n.t('DITT NESTE STEG')}</span><h2 id="next-step-title">{i18n.t(loading?'Henter arbeidsområdet ditt …':title)}</h2><p>{i18n.t(description)}</p><button className="button primary" onClick={go} disabled={loading}>{i18n.t(action)}<ArrowRight size={18}/></button></div><img className="dashboard-mark" src="/brand/hirlo-orbit-h.png" alt="" width="150" height="180"/></section>
 <section className="dashboard-progress" aria-label={i18n.t('Oversikt over lagrede søknader')}>
 {[{label:'Lagrede stillinger',value:jobs,Icon:Compass,detail:'Muligheter du kan gå videre med',onClick:onJobs},{label:'Utkast',value:progress.drafts,Icon:FileText,detail:'Ikke sendt til arbeidsgiver',onClick:()=>onApplications('drafts')},{label:'Mottak bekreftet',value:progress.counts.confirmed,Icon:CheckCircle2,detail:'Bekreftet av søknadssystemet',onClick:()=>onApplications('sent')},{label:'Registrert av deg',value:progress.counts.reported,Icon:ShieldCheck,detail:'Egen registrering av innsending',onClick:()=>onApplications('sent')}].map(({label,value,Icon,detail,onClick},index)=><button className="dashboard-metric" key={label} onClick={onClick}><span className="dashboard-metric-label"><Icon size={18}/>{i18n.t(label)}</span><strong>{loading||index>0&&!statusReady?'—':value}</strong><small>{i18n.t(detail)}</small></button>)}
 </section>
 {!statusReady&&<p className="dashboard-status-note" role="status">{i18n.t(statusError?'Søknadsstatus kunne ikke hentes fullstendig. Åpne Søknader for å oppdatere.':'Henter søknadsstatus …')}</p>}
 {statusReady&&progress.queued>0&&<p className="dashboard-status-note"><Clock size={15}/>{i18n.t('{0} søknader er i kø eller under behandling. De er ikke bekreftet sendt.',progress.queued)}</p>}
 <details className="dashboard-agent" open>
  <summary>{i18n.t(profile.preferences.monitoring?'Automatisk stillingssøk er aktivt':'Automatiske søk er pauset.')}</summary>
  <div>
   <p>{lastSearch?.lastRunAt
    ?i18n.t(lastSearch.error?'Siste søkeforsøk: {0}':'Siste stillingssøk: {0}',dateTime(lastSearch.lastRunAt))
    :i18n.t('Ikke kjørt for din profil ennå.')}
    {lastSearch?.lastRunAt&&!lastSearch.error&&i18n.t(' · {0} relevante treff i siste kjøring',lastSearch.matched)}</p>
   {profile.preferences.monitoring&&search.schedule?.nextBatchAt&&<p>{i18n.t('Uferdig søk fortsetter automatisk ved neste oppdatering.')}</p>}
   {profile.preferences.monitoring&&!search.schedule?.nextBatchAt&&search.schedule?.nextRunAt&&<p>{i18n.t('Neste automatiske søk: {0}',dateTime(search.schedule.nextRunAt))}</p>}
   <button className="text-button" onClick={onJobs}>{i18n.t('Se stillinger')}</button>
  </div>
 </details>
 <details className="dashboard-agent" open>
  <summary>{i18n.t(agentLabel)}</summary>
  <div>
   {agent?.needsReview&&<p>{i18n.t('Gjennomgå den oppdaterte søknadsprofilen for å gjenoppta innsending.')}</p>}
   {active&&agent.mode==='automatic'&&<p>{i18n.t(agent.browserAvailable&&agent.browserAuthorized?'Hirlo sender automatisk på støttede Recruitee-skjemaer og gjesteskjemaer.':'Automatisk innsending er tilgjengelig for støttede Recruitee-skjemaer.')}</p>}
   {active&&agent.nextRunAt&&<p>{i18n.t('Neste planlagte søknadskjøring: {0}',dateTime(agent.nextRunAt))}</p>}
   {lastRun&&<p>{i18n.t('Siste søknadskjøring: {0}',dateTime(lastRun.updatedAt))} · {i18n.t('{0} bekreftet sendt',sent)} · {i18n.t('{0} trenger avklaring',needsReview)}{readyCount>0&&<> · {i18n.t('{0} klare – trykk send',readyCount)}</>}{waiting>0&&<> · {i18n.t('{0} i kø',waiting)}</>}</p>}
   {active&&!lastRun&&<p>{i18n.t('Venter på første søknadskjøring.')}</p>}
   {lastRun?.searchMessage&&<p>{i18n.t(lastRun.searchMessage)}</p>}
   {unresolved.length>0&&<details className="small"><summary>{i18n.t('Se hvorfor søknader stoppet')}</summary><ul>{unresolved.map(item=><li key={item.jobId}><strong>{item.title} · {item.company}</strong>{item.portal&&<span> · {item.portal}</span>}<br/>{i18n.t(item.message)}</li>)}</ul></details>}
   <div className="button-row wrap"><button className="text-button" onClick={onSetup}>{i18n.t('Se oppsett og kjøretid')}</button>{active&&<button className="text-button" onClick={onPause}>{i18n.t('Pause agenten')}</button>}</div>
  </div>
 </details>
 </>;
}

export function ApplicationProgressBar({progress,selected,onSelect,statusReady}:{progress:ApplicationProgress;selected:ApplicationFilter;onSelect:(filter:ApplicationFilter)=>void;statusReady:boolean}){
 const i18n=useI18n();const filters:[ApplicationFilter,string,number][]=[['all','Alle',progress.total],['drafts','Utkast',progress.drafts],['sent','Sendt',progress.sent],['ready','Klar – trykk send',progress.ready],['attention','Trenger deg',progress.attention],['queued','I kø',progress.queued]];
 return <section className="application-progress-panel"><p>{i18n.t('Et utkast eller en godkjenning er ikke en innsending. Bekreftet mottak og egen registrering vises hver for seg.')}</p><div className="application-filters" role="group" aria-label={i18n.t('Filtrer søknader')}>{filters.map(([id,label,count])=><button key={id} disabled={!statusReady&&id!=='all'} aria-pressed={selected===id} onClick={()=>onSelect(id)}>{i18n.t(label)} <span>{statusReady?count:'—'}</span></button>)}</div></section>;
}
