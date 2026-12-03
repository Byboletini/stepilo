'use client';
import {useEffect,useState} from 'react';
import {BellRing} from 'lucide-react';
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
 useEffect(()=>{
  try{const saved=JSON.parse(window.sessionStorage.getItem(storageKey)||'[]');setAcknowledged(new Set(Array.isArray(saved)?saved.filter((v:unknown)=>typeof v==='string'):[]));}
  catch{setAcknowledged(new Set());}
  setLoaded(true);
 },[storageKey]);
 const pending=notifications.filter(n=>!n.readAt&&['ready','needs_review','unknown'].includes(n.applicationStatus||'')&&!['confirmed','reported','processing'].includes(phases[n.jobId]||'')&&!acknowledged.has(obstacleKey(n)));
 const notice=pending[0];
 function acknowledge(){
  const next=new Set(acknowledged);next.add(obstacleKey(notice));setAcknowledged(next);
  try{window.sessionStorage.setItem(storageKey,JSON.stringify([...next].slice(-200)));}catch{/* The popup still works when browser storage is unavailable. */}
 }
 async function open(){
  if(opening)return;setOpening(true);
  try{if(await onOpen(notice))acknowledge();}finally{setOpening(false);}
 }
 if(!loaded||!notice)return null;
 return <section className="application-help-popup" role="region" aria-label={i18n.t('Søknaden trenger din hjelp')}>
  <div className="application-help-heading" role="status" aria-live="polite" aria-atomic="true">
   <BellRing size={23} aria-hidden="true"/>
   <div><h2>{i18n.t('Søknaden trenger din hjelp')}</h2><p>{notice.title}</p><p className="application-help-employer">{notice.body}</p></div>
  </div>
  <p className="application-help-reason">{(notice.applicationReason||notice.applicationMessage||'Åpne søknaden for å se hva som mangler.').split('\n').map(line=>i18n.t(line)).join('\n')}</p>
  {notice.applicationStatus==='unknown'&&<p>{i18n.t('Mottak er uavklart. Kontroller bekreftelsen før en eventuell ny innsending.')}</p>}
  <div className="button-row wrap">
   <button className="button primary" disabled={opening} onClick={()=>void open()}>{i18n.t(opening?'Åpner søknaden …':'Åpne og fullfør')}</button>
   <button className="button secondary" disabled={opening} onClick={acknowledge}>{i18n.t('Senere')}</button>
  </div>
  <p className="application-help-footer">{i18n.t('Søknaden blir liggende i Varsler. Andre søknader fortsetter som planlagt.')}</p>
  {pending.length>1&&<p className="application-help-count">{i18n.t('{0} andre søknader trenger også hjelp.',pending.length-1)}</p>}
 </section>;
}
