'use client';
import {useEffect,useId,useRef,useState} from 'react';
import {Bell,X} from 'lucide-react';
import {useI18n} from './i18n';
import type {JobNotification} from '@/lib/model';
import type {ApplicationPhase} from '@/lib/application-progress';

type Props={ownerKey:string;notifications:JobNotification[];phases:Record<string,ApplicationPhase>;onOpen:(notice:JobNotification)=>Promise<boolean>};
// A new obstacle is a new notification even if the original job match is old.
const obstacleKey=(n:JobNotification)=>JSON.stringify([n.id,n.applicationStatus,n.applicationUpdatedAt||n.applicationReason||n.applicationMessage,n.applicationSessionId]);

export default function ApplicationHelpPopup({ownerKey,notifications,phases,onOpen}:Props){
 const i18n=useI18n();
 const storageKey='hirlo:application-help:'+ownerKey;
 const [acknowledged,setAcknowledged]=useState<Set<string>>(new Set());
 const [loaded,setLoaded]=useState(false);
 const [opening,setOpening]=useState(false);
 const [expanded,setExpanded]=useState(false);
 const launcher=useRef<HTMLButtonElement>(null);
 const corner=useRef<HTMLDivElement>(null);
 const popupId=useId();
 useEffect(()=>{
  try{const saved=JSON.parse(window.sessionStorage.getItem(storageKey)||'[]');setAcknowledged(new Set(Array.isArray(saved)?saved.filter((v:unknown)=>typeof v==='string'):[]));}
  catch{setAcknowledged(new Set());}
  setLoaded(true);
 },[storageKey]);
 const pending=notifications.filter(n=>!n.readAt&&['ready','needs_review','unknown'].includes(n.applicationStatus||'')&&!['confirmed','reported','processing'].includes(phases[n.jobId]||'')&&!acknowledged.has(obstacleKey(n)));
 const notice=pending[0];
 const hasNotice=!!notice;
 useEffect(()=>{
  if(!hasNotice){setExpanded(false);return;}
  if(!expanded)return;
  function closeOutside(event:PointerEvent){
   if(event.target instanceof Node&&!corner.current?.contains(event.target))setExpanded(false);
  }
  document.addEventListener('pointerdown',closeOutside);
  return()=>document.removeEventListener('pointerdown',closeOutside);
 },[expanded,hasNotice]);

 function close(restoreFocus=false){
  setExpanded(false);
  if(restoreFocus)launcher.current?.focus();
 }
 function acknowledge(current:JobNotification){
  const next=new Set(acknowledged);next.add(obstacleKey(current));setAcknowledged(next);
  try{window.sessionStorage.setItem(storageKey,JSON.stringify([...next].slice(-200)));}catch{/* Keep the acknowledgement in memory. */}
 }
 async function open(current:JobNotification){
  if(opening)return;setOpening(true);
  try{if(await onOpen(current)){acknowledge(current);close();}}finally{setOpening(false);}
 }
 if(!loaded||!notice)return null;
 return <div className="application-help-corner" ref={corner} onKeyDown={event=>{
  if(event.key==='Escape'&&expanded){event.stopPropagation();close(true);}
 }}>
  <button ref={launcher} type="button" className="application-help-toggle" aria-expanded={expanded} aria-controls={expanded?popupId:undefined} onClick={()=>setExpanded(value=>!value)}>
   <Bell size={16} aria-hidden="true"/><span>{i18n.t('Varsler')}</span><span className="application-help-badge">{new Intl.NumberFormat(i18n.locale).format(pending.length)}</span>
  </button>
  {expanded&&<section id={popupId} className="application-help-popup" aria-label={i18n.t('Søknaden trenger din hjelp')}>
   <header className="application-help-heading">
    <h2>{i18n.t('Søknaden trenger din hjelp')}</h2>
    <button type="button" className="application-help-close" aria-label={i18n.t('Lukk varsel')} onClick={()=>close(true)}><X size={18} aria-hidden="true"/></button>
   </header>
   <div className="application-help-content">
    <p className="application-help-job">{notice.title}</p>
    <p className="application-help-employer">{notice.body}</p>
    <p className="application-help-reason">{(notice.applicationReason||notice.applicationMessage||'Åpne søknaden for å se hva som mangler.').split('\n').map(line=>i18n.t(line)).join('\n')}</p>
    {notice.applicationStatus==='unknown'&&<p>{i18n.t('Mottak er uavklart. Kontroller bekreftelsen før en eventuell ny innsending.')}</p>}
   </div>
   <div className="button-row wrap application-help-actions">
    <button className="button primary compact" disabled={opening} onClick={()=>void open(notice)}>{i18n.t(opening?'Åpner søknaden …':'Åpne og fullfør')}</button>
    <button className="text-button" disabled={opening} onClick={()=>{acknowledge(notice);close(pending.length>1);}}>{i18n.t('Senere')}</button>
   </div>
  </section>}
 </div>;
}
