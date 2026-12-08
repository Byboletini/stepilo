'use client';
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
export default function PortalBrowser({job,profile,onSetup,ready,sessions,onSave,onSession,onDocuments,checkRequest=0,savedDraft=false}:{checkRequest?:number;savedDraft?:boolean;job:Job;profile:Profile;onSetup:()=>void;ready:boolean;sessions:PortalSession[];onSave:()=>Promise<void>;onSession:(s:PortalSession)=>void;onDocuments:(d:SavedDocument[])=>void}){ const i18n=useI18n();
 const [session,setSession]=useState<(PortalSession&PortalLiveLink)|null>(null);const [busy,setBusy]=useState('');const [error,setError]=useState('');const [message,setMessage]=useState('');const [confirmed,setConfirmed]=useState(false);const [fillConsent,setFillConsent]=useState(false);const [account,setAccount]=useState<Plan|null>(null);const [send,setSend]=useState<Plan|null>(null);const [actionConsent,setActionConsent]=useState(false);
 const [pending,setPending]=useState<{fields:string[];message?:string}|null>(null);
 const [employerBrowserBlock,setEmployerBrowserBlock]=useState('');
 const lastCheck=useRef(0);
 const readiness=applicationReadiness(profile,job);
 const applicationUrl=job.applicationUrl||job.url;
 const usable=ready&&supportedPortal(applicationUrl);
 const prior=sessions.find(s=>s.jobId===job.id&&(s.status==='reported'||s.delivery));
 async function api<T>(body:unknown){const r=await fetch('/api/portal',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});return readApiJson<T>(r,i18n.t('Portalhandlingen kunne ikke gjennomføres. Prøv igjen eller åpne arbeidsgiverens skjema.'));}
 function update(next:PortalSession){setSession(old=>old?{...old,...next}:old);onSession(next);}
 async function run(action:string,work:()=>Promise<void>){setBusy(action);setError('');try{await work();}catch(e){const failure=(e as Error).message;setError(failure);if(needsEmployerBrowser(failure))setEmployerBrowserBlock(failure);}finally{setBusy('');}}
 async function start(inspectSaved=false){
  if(!inspectSaved&&!readiness.ready){onSetup();return;}
  await run('start',async()=>{
   const active=sessions.find(s=>s.jobId===job.id&&s.status==='active'&&Date.parse(s.expiresAt)>Date.now());
   if(!active&&(!inspectSaved||!savedDraft))await onSave();
   try{
    const {session:next}=await api<{session:PortalSession&PortalLiveLink}>(active?{action:'resume',id:active.id}:{action:'start',jobId:job.id});
    setSession(next);
    const {liveUrl:_,liveMode:__,...safe}=next;
    onSession(safe);onDocuments(next.documents);
    if(new URL(next.target).hostname==='jobs.smartrecruiters.com')await checkFields(next.id);
   }catch(error){
    if(active&&error instanceof Error&&/utløpt|start en ny/i.test(error.message)){onSession({...active,status:'closed'});setSession(null);setPending(null);}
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
  if(!checkRequest||lastCheck.current===checkRequest||!usable||prior)return;
  lastCheck.current=checkRequest;
  if(busy)return;
  if(!session||Date.parse(session.expiresAt)<=Date.now())void start(true);
  else if(new URL(session.target).hostname==='jobs.smartrecruiters.com')void run('inspect',()=>checkFields(session.id));
 },[checkRequest]);
 async function fill(){if(!session||!fillConsent)return;await run('fill',async()=>{setSend(null);setActionConsent(false);if(new URL(session.target).hostname==='jobs.smartrecruiters.com'){const d=await api<{session?:PortalSession;plan?:Plan}>({action:'continue',id:session.id,hash:await approvalHash(job,profile),confirm:true,previewOnly:true});if(d.session)update(d.session);if(d.plan)setSend(d.plan);setFillConsent(false);await checkFields(session.id);return;}const d=await api<{result:{filled:number;files:number;blocked?:string}}>({action:'fill',id:session.id,consent:true});if(d.result.blocked)throw Error(d.result.blocked);setMessage(`${d.result.filled} tekstfelt og ${d.result.files} CV-felt er fylt inn. Kontroller resten i portalvinduet.`);setFillConsent(false);if(pending)await checkFields(session.id);});}
 async function preview(kind:'account'|'send'){if(!session)return;await run(kind,async()=>{setAccount(null);setSend(null);setActionConsent(false);const d=await api<{plan:Plan}>({action:kind==='account'?'account-preview':'send-preview',id:session.id});if(kind==='account')setAccount(d.plan);else setSend(d.plan);});}
 async function execute(kind:'account'|'send'){const plan=kind==='account'?account:send;if(!session||!plan||!actionConsent)return;await run(kind,async()=>{setActionConsent(false);setAccount(null);setSend(null);const d=await api<{session?:PortalSession;message?:string}>({action:kind==='account'?'account-execute':'send-execute',id:session.id,hash:plan.hash,confirm:true});if(d.session)update(d.session);if(d.message)setMessage(d.message);});}
 async function check(){if(!session)return;await run('delivery',async()=>{const d=await api<{session:PortalSession}>({action:'delivery',id:session.id});update(d.session);if(d.session.delivery?.status!=='submitted')setMessage('Ingen entydig bekreftelse er funnet ennå. Kontroller portalvinduet og e-posten din. Søknaden sendes ikke på nytt.');});}
 async function end(report=false){if(!session)return;await run('end',async()=>{const d=await api<{session:PortalSession}>({action:report?'reported':'close',id:session.id,...(report?{confirm:true}:{})});onSession(d.session);setSession(null);setPending(null);setAccount(null);setSend(null);});}
 const delivery=session?.delivery||prior?.delivery;
 if(employerBrowserBlock&&!delivery&&prior?.status!=='reported')return <section id="application-portal" tabIndex={-1} className="panel portal-browser-panel application-section-target">
  <h2>{i18n.t('Fortsett hos arbeidsgiveren')}</h2>
  <p role="status">{i18n.t(employerBrowserBlock)}</p>
  <div className="button-row wrap">
   <a className="button secondary" href={applicationUrl} target="_blank" rel="noopener noreferrer">{i18n.t('Åpne hos arbeidsgiveren')}<ArrowUpRight size={16}/></a>
   {session&&<button className="text-button" onClick={()=>end()} disabled={!!busy}>{i18n.t('Avslutt økten')}</button>}
  </div>
 </section>;
 return <section id="application-portal" tabIndex={-1} className="panel portal-browser-panel application-section-target"><div className="section-heading"><h2><Monitor size={20}/>{i18n.t("Fullfør i Hirlo")}</h2><span className={'pill '+(usable?'green':'neutral')}>{usable?i18n.t("Portalnettleser"):i18n.t("Arbeidsgiverens skjema")}</span></div><p>{i18n.t("Hirlo kan logge inn eller opprette konto i gjenkjente kontoskjemaer, fylle inn søknadspakken og sende etter din godkjenning. E-postbekreftelse, engangskoder, vilkår og ukjente felt fullfører du i portalvinduet.")}</p>
 {!readiness.ready&&!delivery&&!checkRequest&&<div className="inline-note"><strong>{i18n.t('Dette mangler i søknadsprofilen')}</strong><ul>{readiness.missing.map(field=><li key={field}>{i18n.t(field)}</li>)}</ul></div>}
 {prior?.status==='reported'&&<div className="inline-note"><CheckCircle2 size={17}/>{i18n.t("Du har registrert søknaden som sendt. Dette er din egen bekreftelse.")}</div>}
 {delivery&&<div className={'inline-note '+(delivery.status==='submitted'?'':'search-error')} role="status">{delivery.status==='submitted'?i18n.t("Bekreftelse på mottatt søknad er observert i portalen."):delivery.status==='sending'?i18n.t("Innsendingen er startet. Vent på bekreftelse."):i18n.t("Sendingen er forsøkt, men mottak er ikke bekreftet. Hirlo sender ikke på nytt automatisk.")}{delivery.evidence&&<p>{delivery.evidence}</p>}</div>}
 {!session?<div className="button-row wrap">
  {!delivery&&prior?.status!=='reported'&&usable&&<button className="button primary" onClick={()=>start()} disabled={!!busy}>{busy==='start'?<LoaderCircle size={16} className="spin"/>:<Monitor size={16}/>}{i18n.t(readiness.ready?'Åpne skjemaet i Hirlo':'Gå til søknadsprofilen')}</button>}
  {!delivery&&prior?.status!=='reported'&&/^https?:\/\//i.test(applicationUrl)&&<a className="button secondary" href={applicationUrl} target="_blank" rel="noopener noreferrer">{i18n.t('Åpne hos arbeidsgiveren')}<ArrowUpRight size={16}/></a>}
 </div>:<><div className="portal-session-head"><strong>{new URL(session.target).hostname}</strong><button className="text-button" onClick={()=>end()} disabled={!!busy}><X size={14}/>{i18n.t("Avslutt økten")}</button></div>
 {new URL(session.target).hostname==='jobs.smartrecruiters.com'&&<div className="portal-action-block" role="status">
  <h3>{i18n.t('Dette viser skjemaet nå')}</h3>
  {pending?.fields.length?<><p>{i18n.t('Disse obligatoriske feltene står tomme på dette trinnet. Fyll inn søknadspakken eller besvar dem i portalvinduet.')}</p><ul>{pending.fields.map(field=><li key={field}>{field}</li>)}</ul></>
   :<p>{i18n.t(pending?.message?.includes('sikkerhetskontroll')?'Fullfør sikkerhetskontrollen i portalvinduet og oppdater feltene her etterpå.':pending?.message|| (pending?'Ingen obligatoriske felt står tomme på dette trinnet. Arbeidsgiveren kan vise flere spørsmål på neste trinn.':'Feltene kunne ikke leses ennå. Åpne skjemaet eller prøv å sjekke på nytt.'))}</p>}
  <button className="text-button" disabled={!!busy} onClick={()=>run('inspect',()=>checkFields(session.id))}>{i18n.t('Oppdater feltene fra skjemaet')}</button>
 </div>}
 {busy!=='start'&&<><PortalLiveView {...session}/><button className="text-button" disabled={!!busy} onClick={()=>start(true)}>{i18n.t('Oppdater portalvinduet')}</button><p className="small muted">{i18n.t('Dette er den samme nettleserøkten som Hirlo bruker. Fullfør kontrollen der, og fortsett utfyllingen her.')}</p></>}
 <div className="portal-action-block"><h3>{i18n.t("1. Konto ved behov")}</h3><p className="small muted">{i18n.t("Åpne portalens innlogging eller konto-opprettelse. Kontohjelpen bruker opplysninger lagret under Innstillinger → Kontoer hos jobbportalene.")}</p><button className="button secondary compact" onClick={()=>preview('account')} disabled={!!busy}><KeyRound size={15}/>{i18n.t("Kontroller kontoskjema")}</button></div>
 {account&&<div className="portal-approval" role="region" aria-label={i18n.t("Godkjenn kontohandling")}><h3>{account.kind==='register'?i18n.t("Opprett konto"):account.kind==='login'?i18n.t("Logg inn"):i18n.t("Åpne kontoskjema")}</h3><p><strong>{account.target}</strong>{account.email&&<> · {account.email}</>}</p>{account.terms&&<p className="portal-terms">{account.terms}</p>}{account.links?.map(link=><p key={link.url}><a href={link.url} target="_blank" rel="noopener noreferrer">{link.label}</a></p>)}<label className="check-field"><input type="checkbox" checked={actionConsent} onChange={e=>setActionConsent(e.target.checked)}/><span>{account.kind==='open'?i18n.t("Åpne dette kontoskjemaet."):i18n.t("Jeg godkjenner {0} hos {1} med oppgitt e-post, navn og lagret passord. Jeg har lest og godtar vilkårene som vises for denne handlingen.",account.kind==='register'?'opprettelse av konto':'innlogging',new URL(account.target).hostname)}</span></label><button className="button primary compact" disabled={!actionConsent||!!busy} onClick={()=>execute('account')}>{i18n.t("Godkjenn ")}{account.kind==='register'?'konto-opprettelse':account.kind==='login'?'innlogging':i18n.t("åpning")}</button></div>}
 <div className="portal-action-block"><h3>{i18n.t("2. Fyll inn søknadspakken")}</h3><label className="check-field"><input type="checkbox" checked={fillConsent} onChange={e=>setFillConsent(e.target.checked)}/><span>{i18n.t("Fyll inn navn, e-post, telefon, søknadstekst, CV og gjenkjente svar fra søknadsprofilen hos ")}{new URL(session.target).hostname}.</span></label><button className="button secondary compact" disabled={!fillConsent||!!busy||!!delivery} onClick={fill}>{busy==='fill'?<LoaderCircle size={15} className="spin"/>:<FileText size={15}/>}{i18n.t(new URL(session.target).hostname==='jobs.smartrecruiters.com'?'Fortsett utfyllingen':"Fyll inn fra søknadspakken")}</button></div>
 <div className="portal-action-block"><h3>{i18n.t("3. Kontroller og send")}</h3><p className="small muted">{i18n.t("Kontroller innholdet og eventuelle tilleggsspørsmål i portalen. Hirlo sender bare gjenkjente skjemaer med riktig CV og e-post. Du kan ellers sende selv i portalvinduet.")}</p>{!delivery?<button className="button secondary compact" disabled={!!busy} onClick={()=>preview('send')}><Send size={15}/>{i18n.t("Kontroller før sending")}</button>:<button className="button secondary compact" disabled={!!busy||delivery.status==='submitted'} onClick={check}><RefreshCw size={15}/>{i18n.t("Sjekk mottaksbekreftelse")}</button>}</div>
 {send&&<div className="portal-approval" role="region" aria-label={i18n.t("Godkjenn søknadsinnsending")}><h3>{job.title} · {job.company}</h3><p>{i18n.t("Sendes til ")}<strong>{send.target}</strong></p><dl className="portal-field-review">{send.fields?.map((f,i)=><div key={i}><dt>{f.label||i18n.t("Felt")}</dt><dd>{f.value||i18n.t("Ikke utfylt")}</dd></div>)}</dl><label className="check-field"><input type="checkbox" checked={actionConsent} onChange={e=>setActionConsent(e.target.checked)}/><span>{i18n.t("Jeg har kontrollert feltene, CV-en og søknaden og godkjenner at denne søknaden sendes til ")}{job.company} {i18n.t(" nå.")}</span></label><button className="button primary compact" disabled={!actionConsent||!!busy} onClick={()=>execute('send')}><Send size={15}/>{i18n.t("Send søknad")}</button></div>}
 {message&&<p className="inline-note" role="status">{i18n.t(message)}</p>}{!delivery&&<><label className="check-field"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/><span>{i18n.t("Jeg har sendt selv i portalvinduet og sett arbeidsgiverens bekreftelse.")}</span></label><button className="button secondary compact" disabled={!confirmed||!!busy} onClick={()=>end(true)}><CheckCircle2 size={15}/>{i18n.t("Registrer som sendt av meg")}</button></>}<p className="small muted">{i18n.t("Fullfør eventuelle sikkerhetskontroller i portalvinduet.")}</p></>}
{error&&<div role="alert" className="inline-note search-error">{i18n.t(error)}</div>}{!!busy&&<p role="status" className="small muted"><LoaderCircle size={14} className="spin"/> {i18n.t(" Behandler portalhandlingen …")}</p>}</section>;
}
