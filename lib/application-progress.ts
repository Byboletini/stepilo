import type {Application,ApplicationSubmission,PortalSession,JobNotification} from './model';
import type {ApprovedRun,ApprovedItemState} from './approved-run-model';
import {needsEmployerBrowser,portalVerificationRequired} from './portal-challenge';
import {recruiteeLocationRequired} from './recruitee-location';

export type ApplicationPhase='draft'|'approved'|'queued'|'ready'|'processing'|'attention'|'reported'|'uncertain'|'confirmed';
export type ApplicationFilter='all'|'drafts'|'sent'|'ready'|'attention'|'follow-up'|'queued';
const priority:Record<ApplicationPhase,number>={draft:0,approved:1,queued:2,ready:3,attention:4,reported:5,processing:6,uncertain:7,confirmed:8};
const approvedPriority:Record<ApprovedItemState,number>={skipped:0,blocked:1,queued:2,processing:3,unknown:4,submitted:5};
export const applicationPhaseLabels:Record<ApplicationPhase,string>={draft:'Utkast',approved:'Godkjent – ikke sendt',queued:'Planlagt – ikke sendt',ready:'Klar – trykk send',processing:'Innsending pågår',attention:'Trenger avklaring',reported:'Sendt – registrert av deg',uncertain:'Mottak må avklares',confirmed:'Innsendt – bekreftet'};

export function approvedStatesFromRuns(runs:ApprovedRun[]){
 const states:Record<string,ApprovedItemState>=Object.create(null);
 for(const run of runs){if(run.state==='preview')continue;for(const item of run.items){
  if(['cancelled','expired'].includes(run.state)&&!['submitted','unknown'].includes(item.state))continue;
  const old=states[item.jobId];if(!old||approvedPriority[item.state]>approvedPriority[old])states[item.jobId]=item.state;
 }}return states;
}

// Summarize the saved application list, once per job. A reviewed draft or an
// owner's manual report never becomes a provider-confirmed delivery.
export function applicationProgress(applications:Application[],submissions:ApplicationSubmission[],sessions:PortalSession[],approved:Record<string,ApprovedItemState>={},notices:Pick<JobNotification,'jobId'|'applicationStatus'|'applicationMessage'|'applicationReason'>[]=[]){
 const phases:Record<string,ApplicationPhase>=Object.create(null);
 const set=(id:string,phase:ApplicationPhase)=>{if(phases[id]!==undefined&&priority[phase]>priority[phases[id]])phases[id]=phase;};
 for(const a of applications){phases[a.jobId]??='draft';set(a.jobId,a.status==='approved'?'approved':'draft');if(a.externalDelivery)set(a.jobId,'reported');}
 for(const s of submissions)set(s.jobId,s.status==='submitted'?'confirmed':s.status==='unknown'?'uncertain':s.status==='sending'?'processing':s.status==='failed'?'attention':'draft');
 for(const s of sessions){if(s.status==='reported')set(s.jobId,'reported');if(s.delivery)set(s.jobId,s.delivery.status==='submitted'?'confirmed':s.delivery.status==='unknown'?'uncertain':'processing');}
 for(const notice of notices){if(notice.applicationStatus==='needs_review'||notice.applicationStatus==='ready'&&[notice.applicationMessage,notice.applicationReason].some(message=>message?.includes(recruiteeLocationRequired)||portalVerificationRequired(message)||needsEmployerBrowser(message)))set(notice.jobId,'attention');else if(notice.applicationStatus==='queued')set(notice.jobId,'queued');else if(notice.applicationStatus==='ready')set(notice.jobId,'ready');else if(notice.applicationStatus==='unknown')set(notice.jobId,'uncertain');else if(notice.applicationStatus==='submitted')set(notice.jobId,'confirmed');}
 for(const [id,state] of Object.entries(approved))set(id,state==='submitted'?'confirmed':state==='unknown'?'uncertain':state==='processing'?'processing':state==='queued'?'queued':'attention');
 const counts:Record<ApplicationPhase,number>={draft:0,approved:0,queued:0,ready:0,processing:0,attention:0,reported:0,uncertain:0,confirmed:0};
 for(const phase of Object.values(phases))counts[phase]++;
 return {phases,counts,total:Object.keys(phases).length,drafts:counts.draft+counts.approved,sent:counts.confirmed+counts.reported,ready:counts.ready,attention:counts.attention+counts.uncertain,queued:counts.queued+counts.processing};
}
export type ApplicationProgress=ReturnType<typeof applicationProgress>;
export function matchesApplicationFilter(phase:ApplicationPhase,filter:ApplicationFilter){return filter==='all'||filter==='drafts'&&['draft','approved'].includes(phase)||filter==='sent'&&['confirmed','reported'].includes(phase)||filter==='ready'&&phase==='ready'||filter==='attention'&&['attention','uncertain'].includes(phase)||filter==='follow-up'&&['ready','attention','uncertain'].includes(phase)||filter==='queued'&&['queued','processing'].includes(phase);}
export function applicationPhaseTone(phase:ApplicationPhase){return phase==='confirmed'?'confirmed':phase==='reported'?'reported':['attention','uncertain'].includes(phase)?'attention':'neutral';}
