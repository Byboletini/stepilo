'use client';
import MobileFields from './mobile-fields';
import {useI18n} from '@/app/components/i18n';
import {useEffect,useRef,useState} from 'react';
import {ArrowUpRight,Monitor,LoaderCircle,FileText,CheckCircle2,X,KeyRound,Send,RefreshCw} from 'lucide-react';
import {PortalLiveView,type PortalLiveLink} from './portal-live-view';
import {readApiJson} from '@/lib/client-response';
import {approvalHash} from '@/lib/approval';
import {needsEmployerBrowser} from '@/lib/portal-challenge';
import {supportedPortal} from '@/lib/portal-host';
import {applicationReadiness} from '@/lib/application-profile';
import type {Profile,Job,PortalSession,SavedDocument} from '@/lib/model';
type Plan={hash:string;target:string;kind?:string;email?:string;label:string;terms?:string;links?:{label:string;url:string}[];fields?:{label:string;value:string}[]};
export default function PortalBrowser({job,profile,onSetup,ready,sessions,onSave,onSession,onDocuments,checkRequest=0,savedDraft=false,prepare,revision}:{prepare?:{attempt:number;revision:string}|null;revision?:string;checkRequest?:number;savedDraft?:boolean;job:Job;profile:Profile;onSetup:()=>void;ready:boolean;sessions:PortalSession[];onSave:()=>Promise<void>;onSession:(s:PortalSession)=>void;onDocuments:(d:SavedDocument[])=>void}){ const i18n=useI18n();
 const [session,setSession]=useState<(PortalSession&PortalLiveLink)|null>(null);const [busy,setBusy]=useState('');const [error,setError]=useState('');const [message,setMessage]=useState('');const [confirmed,setConfirmed]=useState(false);const [account,setAccount]=useState<Plan|null>(null);const [send,setSend]=useState<Plan|null>(null);const [actionConsent,setActionConsent]=useState(false);
 const [pending,setPending]=useState<{fields:string[];message?:string}|null>(null);
 const [employerBrowserBlock,setEmployerBrowserBlock]=useState('');
 const lastCheck=useRef(0);
 const lastAttempt=useRef(0);
 const running=useRef(false);
 const [editingFields,setEditingFields]=useState(false);
 const [paused,setPaused]=useState(false);
 const [stale,setStale]=useState<PortalSession|null>(null);
 const mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return ()=>{mounted.current=false;};},[]);
 const readiness=applicationReadiness(profile,job);
 const applicationUrl=job.applicationUrl||job.url;
 const usable=ready&&supportedPortal(applicationUrl);
 const prior=sessions.find(s=>s.jobId===job.id&&(s.status==='reported'||s.delivery));
 async function api<T>(body:unknown){const r=await fetch('/api/portal',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});return readApiJson<T>(r,i18n.t('Portalhandlingen kunne ikke gjennomføres. Prøv igjen eller åpne arbeidsgiverens skjema.'));}
 function update(next:PortalSession){setSession(old=>old?{...old,...next}:old);onSession(next);}
 async function run(action:string,work:()=>Promise<void>){if(running.current)return;running.current=true;setBusy(action);setError('');setMessage('');try{await work();}catch(e){const failure=(e as Error).message;setError(failure);if(needsEmployerBrowser(failure))setEmployerBrowserBlock(failure);}finally{running.current=false;setBusy('');}}
 async function start(inspectSaved=false,automate=false){
  if(!inspectSaved&&!readiness.ready){onSetup();return;}
  await run('start',async()=>{
   const active=sessions.find(s=>s.jobId===job.id&&s.status==='active'&&Date.parse(s.expiresAt)>Date.now());
   if(!active&&!automate&&(!inspectSaved||!savedDraft))await onSave();
   try{
    const {session:next}=await api<{session:PortalSession&PortalLiveLink}>(active?{action:'resume',id:active.id}:{action:'start',jobId:job.id});
    setSession(next);
    const {liveUrl:_,liveMode:__,...safe}=next;
    onSession(safe);onDocuments(next.documents);
    if(automate&&mounted.current&&!next.delivery){
     setBusy('fill');
     await prepareReview(next);
    }else if(new URL(next.target).hostname==='jobs.smartrecruiters.com')await checkFields(next.id);
   }catch(error){
    if(active&&error instanceof Error&&/søknaden er endret|eldre utkast/i.test(error.message))setStale(active);
    if(active&&error instanceof Error&&/utløpt/i.test(error.message)){onSession({...active,status:'closed'});setSession(null);setPending(null);}
    throw error;
   }
  });
 }
 async function checkFields(id:string){
  const d=await api<{fields:string[];message?:string}>({action:'inspect',id});
  setPending(d);
  if(d.message&&needsEmployerBrowser(d.message))setEmployerBrowserBlock(d.message);
 }
 useEffect(()=>{
  if(prepare||!checkRequest||lastCheck.current===checkRequest||!usable||prior)return;
  lastCheck.current=checkRequest;
  if(busy)return;
  if(!session||Date.parse(session.expiresAt)<=Date.now())void start(true);
  else if(new URL(session.target).hostname==='jobs.smartrecruiters.com')void run('inspect',()=>checkFields(session.id));
 },[checkRequest]);
 async function prepareReview(current:PortalSession){
  if(!mounted.current||!revision||current.delivery||prior)return;
  setPaused(false);setSend(null);setAccount(null);setActionConsent(false);
  try{
   const response=await api<{plan?:Plan;session?:PortalSession}>({
    action:'prepare-review',id:current.id,hash:await approvalHash(job,profile),revision,consent:true,
   });
   if(response.session)update(response.session);
   if(response.plan)setSend(response.plan);
   else if(!response.session?.delivery)throw Error('Kontroller skjemaet i portalvinduet.');
  }catch(error){
   setPaused(true);
   throw error;
  }
 }
 useEffect(()=>{
  if(!prepare||lastAttempt.current===prepare.attempt||!usable||prior||revision!==prepare.revision)return;
  lastAttempt.current=prepare.attempt;
  void start(true,true);
 },[prepare?.attempt,revision,usable]);
 // A return from the external live view can resume preparation, never submission.
 useEffect(()=>{
  if(editingFields||!paused||!session||session.liveMode!=='tab'||busy||account||send||!prepare||prior||stale)return;
  const resume=()=>{
   if(document.visibilityState==='visible'&&Date.parse(session.expiresAt)>Date.now())
    void run('fill',()=>prepareReview(session));
  };
  document.addEventListener('visibilitychange',resume);
  return ()=>document.removeEventListener('visibilitychange',resume);
 },[editingFields,paused,session,busy,prepare,prior,account,send,stale]);
 async function fill(){
  if(!session||prior||session.delivery)return;
  await run('fill',()=>prepareReview(session));
 }
 async function restart(){
  const old=stale;
  if(!old||old.delivery||prior)return;
  await run('close',async()=>{
   const {session:closed}=await api<{session:PortalSession}>({action:'close',id:old.id});
   onSession(closed);setSession(null);setStale(null);setSend(null);setAccount(null);setPaused(false);
  });
 }
 async function preview(kind:'account'|'send'){if(!session)return;await run(kind,async()=>{setAccount(null);setSend(null);setActionConsent(false);const d=await api<{plan:Plan}>({action:kind==='account'?'account-preview':'send-preview',id:session.id});if(kind==='account')setAccount(d.plan);else setSend(d.plan);});}
 async function execute(kind:'account'|'send'){const plan=kind==='account'?account:send;if(!session||!plan||(kind==='account'&&!actionConsent)||prior||session.delivery)return;await run(kind,async()=>{setActionConsent(false);setAccount(null);setSend(null);const d=await api<{session?:PortalSession;message?:string}>({action:kind==='account'?'account-execute':'send-execute',id:session.id,hash:plan.hash,confirm:true});if(d.session)update(d.session);if(kind==='account'&&prepare)await prepareReview(session);else if(d.message)setMessage(d.message);});}
 async function check(){if(!session)return;await run('delivery',async()=>{const d=await api<{session:PortalSession}>({action:'delivery',id:session.id});update(d.session);if(d.session.delivery?.status!=='submitted')setMessage('Ingen entydig bekreftelse er funnet ennå. Kontroller portalvinduet og e-posten din. Søknaden sendes ikke på nytt.');});}
 async function end(report=false){if(!session)return;await run('end',async()=>{const d=await api<{session:PortalSession}>({action:report?'reported':'close',id:session.id,...(report?{confirm:true}:{})});onSession(d.session);setSession(null);setPending(null);setAccount(null);setSend(null);setPaused(false);setConfirmed(false);});}
 const delivery=session?.delivery||prior?.delivery;
 if(employerBrowserBlock&&!delivery&&prior?.status!=='reported')return <section id="application-portal" tabIndex={-1} className="panel portal-browser-panel application-section-target">
  <h2>{i18n.t('Fortsett hos arbeidsgiveren')}</h2>
  <p role="status">{i18n.t(employerBrowserBlock)}</p>
  <div className="button-row wrap">
   <a className="button secondary" href={applicationUrl} target="_blank" rel="noopener noreferrer">{i18n.t('Åpne hos arbeidsgiveren')}<ArrowUpRight size={16}/></a>
   {session&&<button className="text-button" onClick={()=>end()} disabled={!!busy||editingFields}>{i18n.t('Avslutt økten')}</button>}
  </div>
 </section>;
 return <section id="application-portal" tabIndex={-1} className="panel portal-browser-panel application-section-target"><div className="section-heading"><h2><Monitor size={20}/>{i18n.t("Fullfør i Hirlo")}</h2><span className={'pill '+(usable?'green':'neutral')}>{usable?i18n.t("Portalnettleser"):i18n.t("Arbeidsgiverens skjema")}</span></div>
 {busy&&<p className="inline-note" role="status"><LoaderCircle className="spin" size={16}/>{i18n.t(busy==='start'?'Åpner skjemaet …':busy==='fill'?'Fyller ut og kontrollerer skjemaet …':busy==='send'?'Innsending pågår':' Behandler portalhandlingen …')}</p>}
 {error&&<div role="alert" className="inline-note search-error">{i18n.t(error)}</div>}
 {stale&&<button className="button secondary" disabled={!!busy} onClick={restart}>{i18n.t('Avslutt økten')}</button>}
 {!readiness.ready&&!delivery&&!checkRequest&&<div className="inline-note"><strong>{i18n.t('Dette mangler i søknadsprofilen')}</strong><ul>{readiness.missing.map(field=><li key={field}>{i18n.t(field)}</li>)}</ul></div>}
 {prior?.status==='reported'&&<div className="inline-note"><CheckCircle2 size={17}/>{i18n.t("Du har registrert søknaden som sendt. Dette er din egen bekreftelse.")}</div>}
 {delivery&&<div className={'inline-note '+(delivery.status==='submitted'?'':'search-error')} role="status">{delivery.status==='submitted'?i18n.t("Bekreftelse på mottatt søknad er observert i portalen."):delivery.status==='sending'?i18n.t("Innsendingen er startet. Vent på bekreftelse."):i18n.t("Sendingen er forsøkt, men mottak er ikke bekreftet. Hirlo sender ikke på nytt automatisk.")}{delivery.evidence&&<p>{delivery.evidence}</p>}</div>}
 {!session?<div className="button-row wrap">
  {!delivery&&prior?.status!=='reported'&&usable&&!busy&&!stale&&<button className="button primary" onClick={()=>start(false,!!prepare)} disabled={!!busy}>{busy==='start'?<LoaderCircle size={16} className="spin"/>:<Monitor size={16}/>}{i18n.t(readiness.ready?prepare?'Prøv igjen':'Åpne skjemaet i Hirlo':'Gå til søknadsprofilen')}</button>}
  {!delivery&&prior?.status!=='reported'&&/^https?:\/\//i.test(applicationUrl)&&<a className="button secondary" href={applicationUrl} target="_blank" rel="noopener noreferrer">{i18n.t('Åpne hos arbeidsgiveren')}<ArrowUpRight size={16}/></a>}
 </div>:<><div className="portal-session-head"><strong>{new URL(session.target).hostname}</strong><button className="text-button" onClick={()=>end()} disabled={!!busy||editingFields}><X size={14}/>{i18n.t("Avslutt økten")}</button></div>
 {!prepare&&new URL(session.target).hostname==='jobs.smartrecruiters.com'&&<div className="portal-action-block" role="status">
  <h3>{i18n.t('Dette viser skjemaet nå')}</h3>
  {pending?.fields.length?<><p>{i18n.t('Disse obligatoriske feltene står tomme på dette trinnet. Fyll inn søknadspakken eller besvar dem i portalvinduet.')}</p><ul>{pending.fields.map(field=><li key={field}>{field}</li>)}</ul></>
   :<p>{i18n.t(pending?.message?.includes('sikkerhetskontroll')?'Fullfør sikkerhetskontrollen i portalvinduet og oppdater feltene her etterpå.':pending?.message|| (pending?'Ingen obligatoriske felt står tomme på dette trinnet. Arbeidsgiveren kan vise flere spørsmål på neste trinn.':'Feltene kunne ikke leses ennå. Åpne skjemaet eller prøv å sjekke på nytt.'))}</p>}
  <button className="text-button" disabled={!!busy} onClick={()=>run('inspect',()=>checkFields(session.id))}>{i18n.t('Oppdater feltene fra skjemaet')}</button>
 </div>}
 {!busy&&!delivery&&!send&&<>
  {!account&&<MobileFields onEdit={setEditingFields} key={session.id} session={session}/>}
  {!editingFields&&<PortalLiveView {...session} employerUrl={applicationUrl}/>}
  {!account&&!editingFields&&<div className="portal-action-block">
   {!prepare&&<p>{i18n.t('Fyller inn CV, søknad og profilsvar hos {0}. Du godkjenner før sending.',new URL(session.target).hostname)}</p>}
   <button className="button primary" disabled={!revision} onClick={fill}><FileText size={16}/>{i18n.t("Fortsett utfyllingen")}</button>
   <details><summary>{i18n.t('Flere valg')}</summary><div className="button-row wrap">
    <button className="text-button" onClick={()=>preview('account')}><KeyRound size={15}/>{i18n.t("Kontroller kontoskjema")}</button>
    <button className="text-button" onClick={()=>preview('send')}>{i18n.t("Kontroller før sending")}</button>
    <button className="text-button" onClick={()=>start(true)}>{i18n.t('Oppdater portalvinduet')}</button>
   </div></details>
  </div>}
 </>}
 {account&&<div className="portal-approval" role="region" aria-label={i18n.t("Godkjenn kontohandling")}><h3>{account.kind==='register'?i18n.t("Opprett konto"):account.kind==='login'?i18n.t("Logg inn"):i18n.t("Åpne kontoskjema")}</h3><p><strong>{account.target}</strong>{account.email&&<> · {account.email}</>}</p>{account.terms&&<p className="portal-terms">{account.terms}</p>}{account.links?.map(link=><p key={link.url}><a href={link.url} target="_blank" rel="noopener noreferrer">{link.label}</a></p>)}<label className="check-field"><input type="checkbox" checked={actionConsent} onChange={e=>setActionConsent(e.target.checked)}/><span>{account.kind==='open'?i18n.t("Åpne dette kontoskjemaet."):i18n.t("Jeg godkjenner {0} hos {1} med oppgitt e-post, navn og lagret passord. Jeg har lest og godtar vilkårene som vises for denne handlingen.",account.kind==='register'?'opprettelse av konto':'innlogging',new URL(account.target).hostname)}</span></label><button className="button primary compact" disabled={!actionConsent||!!busy} onClick={()=>execute('account')}>{i18n.t("Godkjenn ")}{account.kind==='register'?'konto-opprettelse':account.kind==='login'?'innlogging':i18n.t("åpning")}</button></div>}
 {delivery&&delivery.status!=='submitted'&&<button className="button secondary compact" disabled={!!busy} onClick={check}><RefreshCw size={15}/>{i18n.t("Sjekk mottaksbekreftelse")}</button>}
 {send&&!delivery&&<div className="portal-approval" role="region" aria-label={i18n.t("Godkjenn søknadsinnsending")}><h3>{job.title} · {job.company}</h3><p>{i18n.t("Sendes til ")}<strong>{send.target}</strong></p><dl className="portal-field-review">{send.fields?.map((f,i)=><div key={i}><dt>{f.label||i18n.t("Felt")}</dt><dd>{f.value||i18n.t("Ikke utfylt")}</dd></div>)}</dl><button className="button primary" disabled={!!busy} onClick={()=>execute('send')}><Send size={15}/>{i18n.t("Godkjenn og send")}</button>
  <button className="text-button" disabled={!!busy} onClick={()=>setSend(null)}>{i18n.t('Åpne skjemaet i portalvinduet')}</button></div>}
 {message&&<p className="inline-note" role="status">{i18n.t(message)}</p>}{!busy&&!delivery&&!send&&<details><summary>{i18n.t("Har du sendt søknaden utenfor Hirlo?")}</summary><label className="check-field"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/><span>{i18n.t("Jeg har sendt selv i portalvinduet og sett arbeidsgiverens bekreftelse.")}</span></label><button className="button secondary compact" disabled={!confirmed||!!busy} onClick={()=>end(true)}><CheckCircle2 size={15}/>{i18n.t("Registrer som sendt av meg")}</button></details>}</>}
 </section>;
}
