'use client';
import MobileFields from './mobile-fields';
import {useI18n} from '@/app/components/i18n';
import {useEffect,useRef,useState} from 'react';
import {Check,LoaderCircle,Send,X} from 'lucide-react';
import {readApiJson} from '@/lib/client-response';
import {PortalLiveView,type PortalLiveLink} from './portal-live-view';
import {needsEmployerBrowser,portalVerificationRequired} from '@/lib/portal-challenge';
import {approvalHash} from '@/lib/approval';
import {portalReason} from '@/lib/portal-outcomes';
import type {Job,Profile,PortalSession} from '@/lib/model';
type Plan={hash:string;target:string;fields?:{label:string;value:string}[]};
type Reply={session?:PortalSession&PortalLiveLink;plan?:Plan;error?:string;message?:string};
export default function ApplicationContinuation({job,profile,sessionId,message,uncertain,inline=false,onClose,onRefresh,onRestart,onReview}:{onReview?:()=>void;inline?:boolean;job:Job;profile:Profile;sessionId:string;message:string;uncertain?:boolean;onClose:()=>void;onRefresh:()=>Promise<void>;onRestart:()=>void}){ const i18n=useI18n();
 const [editingFields,setEditingFields]=useState(false);
 const dialog=useRef<HTMLDialogElement>(null);const [session,setSession]=useState<Reply['session']>();const [plan,setPlan]=useState<Plan>();const [busy,setBusy]=useState('open');const [error,setError]=useState('');const [expired,setExpired]=useState(false);const [employerBrowserMessage,setEmployerBrowserMessage]=useState('');
 useEffect(()=>{if(!inline)dialog.current?.showModal();},[inline]);
 async function api(body:unknown){const r=await fetch('/api/portal',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});if(!r.ok){if(r.status===410){setExpired(true);if(uncertain)throw Error('Portaløkten er utløpt, og mottak er fortsatt uavklart. Kontroller bekreftelsen hos arbeidsgiveren før du gjør noe mer.');}}return readApiJson<Reply>(r,i18n.t("Kunne ikke fortsette. Prøv igjen om litt."));}
 useEffect(()=>{
  let active=true;
  async function resume(){
   try{
    const {session:next}=await api({action:'resume',id:sessionId});
    if(!active)return;
    if(next&&!next.delivery&&!uncertain&&new URL(next.target).hostname==='jobs.smartrecruiters.com'){
     const result=await api({action:'inspect',id:sessionId}).catch(()=>null);
     if(!active)return;
     if(result?.message&&needsEmployerBrowser(result.message))setEmployerBrowserMessage(result.message);
    }
    setSession(next);
   }catch(e){if(active)setError((e as Error).message);}
   finally{if(active)setBusy('');}
  }
  void resume();
  return()=>{active=false;};
 },[sessionId]);
 const smartRecruiters=!!session&&new URL(session.target).hostname==='jobs.smartrecruiters.com';
 const status=session?.delivery?.status||(uncertain?'unknown':undefined);
 const useEmployerBrowser=!status&&(employerBrowserMessage||[error,message].find(needsEmployerBrowser));
 const employerUrl=job.applicationUrl||job.url;
 async function run(action:'continue'|'send-execute'|'delivery'){
  if(busy)return;setBusy(action);setError('');
  try{const d=await api({action,id:sessionId,...(action==='continue'?{hash:await approvalHash(job,profile),confirm:true,...(inline?{previewOnly:true}:{})}:action==='send-execute'?{hash:plan?.hash,confirm:true}:{})});if(d.session){const next=d.session;setSession(old=>({...old,...next}));}setPlan(d.plan);await onRefresh();}catch(e){setPlan(undefined);setError((e as Error).message);await onRefresh();}finally{setBusy('');}
 }
 const content=<><header className="continuation-heading"><div><span className="eyebrow">{i18n.t("SØKNADEN DIN")}</span><h2 id="continuation-title">{status==='submitted'?i18n.t("Søknaden er mottatt"):plan?i18n.t("Se over og send"):i18n.t("Søknaden trenger oppfølging")}</h2><p>{job.title} · {job.company}</p></div><button className="icon-button" aria-label={i18n.t("Lukk")} onClick={onClose}><X size={20}/></button></header>
 {busy==='open'?<p role="status"><LoaderCircle className="spin" size={18}/> {i18n.t(" Åpner den lagrede søknaden …")}</p>:status==='submitted'?<div className="inline-note" role="status"><Check size={20}/> {i18n.t(" Søknad og CV er mottatt. Du er ferdig.")}</div>:<>
 {status?<p className="inline-note" role="status">{i18n.t("Mottak er ikke bekreftet ennå. Hirlo sender ikke på nytt. Kontroller bekreftelsen i vinduet.")}</p>:<p className="continuation-instruction">{useEmployerBrowser?i18n.t(useEmployerBrowser):plan?i18n.t("Svarene dine er lagt til. Kontroller opplysningene nedenfor og godkjenn innsendingen."):<span className="review-window-reason">{(portalVerificationRequired(message)?'Åpne portalvinduet og fullfør sikkerhetskontrollen. Gå deretter tilbake hit og fortsett utfyllingen.':message).split('\n').map(line=>inline?i18n.t(line).replace(i18n.t('Ferdig – fortsett og send'),i18n.t('Kontroller før sending')):i18n.t(line)).join('\n')}</span>}</p>}
 {error&&<p role="alert" className="inline-note search-error">{i18n.t(error)}</p>}
 {!status&&!plan&&['verification','one_time_code','login'].some(reason=>[message,error].some(text=>portalReason(text)===reason))&&
   <p><a href="/botbeskyttelse" target="_blank" rel="noopener noreferrer">{i18n.t('Hjelp med verifisering')}</a></p>}

 {!status&&!busy&&!plan&&!expired&&!useEmployerBrowser&&session&&<MobileFields onEdit={setEditingFields} key={session.id} session={session}/>}
 {!editingFields&&!useEmployerBrowser&&(plan?<><p>{i18n.t("Sendes til ")}<strong>{new URL(plan.target).hostname}</strong></p><dl className="portal-field-review">{plan.fields?.map((field,i)=><div key={i}><dt>{field.label||i18n.t("Felt")}</dt><dd>{field.value||i18n.t("Ikke utfylt")}</dd></div>)}</dl></>:session&&<PortalLiveView {...session} employerUrl={status?undefined:employerUrl}/>)}
 {!expired&&!useEmployerBrowser&&session&&<p className="small muted">{new URL(session.target).hostname} {i18n.t(" · Økten varer til ")}{i18n.date(new Date(session.expiresAt),{hour:'2-digit',minute:'2-digit'})}{i18n.t(". Du løser sikkerhetskontroller selv.")}</p>}
 </>}
 {!editingFields&&!busy&&!expired&&!useEmployerBrowser&&session&&!plan&&status!=='submitted'&&<button className="text-button" onClick={()=>{void (async()=>{setBusy('open');setError('');try{const result=await api({action:'resume',id:sessionId});if(result.session)setSession(result.session);}catch(e){setError((e as Error).message);}finally{setBusy('');}})();}}>{i18n.t('Oppdater portalvinduet')}</button>}
 {!editingFields&&!busy&&!expired&&!status&&session&&<button className="text-button" onClick={()=>{void (async()=>{setBusy('close');setError('');try{await api({action:'close',id:sessionId});setExpired(true);setPlan(undefined);await onRefresh();}catch(e){setError((e as Error).message);}finally{setBusy('');}})();}}>{i18n.t('Avslutt portaløkten – behold utkastet')}</button>}
 {!editingFields&&<footer className="continuation-actions">{status==='submitted'?<button className="button primary" onClick={onClose}>{i18n.t("Ferdig")}</button>:useEmployerBrowser?(/^https?:\/\//i.test(employerUrl)&&<a className="button primary" href={employerUrl} target="_blank" rel="noopener noreferrer">{i18n.t("Åpne hos arbeidsgiveren")}</a>):expired?(!uncertain&&<button className="button primary" onClick={onRestart}>{i18n.t("Start søknadsøkten på nytt")}</button>):status?<button className="button primary" disabled={!!busy} onClick={()=>run('delivery')}>{i18n.t("Sjekk mottak")}</button>:plan?<><button className="button primary" disabled={!!busy} onClick={()=>run('send-execute')}>{busy?<LoaderCircle className="spin" size={16}/>:<Send size={16}/>}{i18n.t("Send søknad")}</button><button className="text-button" disabled={!!busy} onClick={()=>setPlan(undefined)}>{i18n.t("Tilbake til skjemaet")}</button></>:session?<button className="button primary" disabled={!!busy} onClick={()=>run('continue')}>{busy?<LoaderCircle className="spin" size={16}/>:<Send size={16}/>} {busy?i18n.t("Kontrollerer søknaden …"):i18n.t(smartRecruiters?'Fortsett utfyllingen':inline?"Kontroller før sending":"Ferdig – fortsett og send")}</button>:null}{status!=='submitted'&&<button className="text-button" onClick={onClose}>{i18n.t("Fortsett senere")}</button>}</footer>}
 </>;
 return inline
  ?<section className="panel form-panel continuation-inline" aria-labelledby="continuation-title">{content}</section>
  :<dialog ref={dialog} className="continuation-dialog" onCancel={e=>{e.preventDefault();onClose();}} aria-labelledby="continuation-title">{content}</dialog>;
}
