'use client';
import {useI18n} from '@/app/components/i18n';
import {useEffect,useRef,useState} from 'react';import {Send,FileText,CheckCircle2,LoaderCircle,Eye,Info,RefreshCw} from 'lucide-react';
import {readApiJson} from '@/lib/client-response';
import type {OfficeDeliveryStatus} from '@/lib/office-delivery-status';
import {applicationCapability} from '@/lib/application-capability';
import {recruiteeApplicationUrl,recruiteeLocationHandoff,recruiteeLocationRequired} from '@/lib/recruitee-location';
import {applicationReadiness,prefillApplicationAnswers} from '@/lib/application-profile';
import type {Profile,Job,Application,ApplicationSubmission,PortalSession,SavedDocument} from '@/lib/model';import type {ApplicationForm,FormAnswers,FormQuestion} from '@/lib/recruitee';import {DocumentPreview} from './documents-vault';
const statusText:Record<ApplicationSubmission['status'],string>={ready:'Klar til gjennomgang',sending:'Innsending pågår',submitted:'Innsendt – bekreftet',failed:'Avvist av portalen',unknown:'Må avklares'};
function missingAnswer(question:FormQuestion,value:FormAnswers[string]|undefined){
 return question.required&&(value===undefined||typeof value==='string'&&!value.trim()||Array.isArray(value)&&!value.length||question.kind==='legal'&&value!==true);
}
function PortalQuestion({q,value,documents,onChange,highlightMissing=false}:{q:FormQuestion;value:FormAnswers[string]|undefined;documents:SavedDocument[];highlightMissing?:boolean;onChange:(v:FormAnswers[string])=>void}){ const i18n=useI18n(); const title=q.label+(q.required?' *':'');const missing=highlightMissing&&missingAnswer(q,value);const fieldClass='portal-question'+(missing?' portal-question-missing':'');if(q.kind==='multi_choice')return <fieldset className={fieldClass+' portal-choice-field'}><legend>{title}</legend><div className="portal-multichoice">{q.options.map(v=><label key={v}><input type="checkbox" checked={Array.isArray(value)&&value.includes(v)} onChange={e=>onChange(e.target.checked?[...(Array.isArray(value)?value:[]),v]:(Array.isArray(value)?value:[]).filter(x=>x!==v))}/>{v}</label>)}</div></fieldset>;return <div className={fieldClass}><label className="field"><span>{title}</span>{q.kind==='boolean'||q.kind==='legal'?<select value={value===undefined?'':String(value)} onChange={e=>onChange(e.target.value===''?'':e.target.value==='true')}><option value="">{i18n.t("Velg …")}</option><option value="true">{i18n.t("Ja")}</option><option value="false">{i18n.t("Nei")}</option></select>:q.kind==='single_choice'?<select value={String(value||'')} onChange={e=>onChange(e.target.value)}><option value="">{i18n.t("Velg …")}</option>{q.options.map(v=><option key={v}>{v}</option>)}</select>:q.kind==='file'?<select value={String(value||'')} onChange={e=>onChange(e.target.value)}><option value="">{i18n.t("Velg fra Dokumenter …")}</option>{documents.filter(d=>d.kind==='attachment').map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select>:<textarea rows={3} value={String(value||'')} maxLength={4000} onChange={e=>onChange(e.target.value)}/>}</label></div>;}
export default function ApplicationSubmit({job,profile,onSetup,submissions,documents,draftSignature,onSave,onChange,onDocuments,checkRequest=0,highlightMissing=false,draftReady,persistedDraft,onPortalSession,onPhoneChange,guided=false}:{guided?:boolean;persistedDraft?:Application;onPortalSession:(session:PortalSession,message?:string)=>void;onPhoneChange:(phone:string)=>void;checkRequest?:number;highlightMissing?:boolean;draftReady?:boolean;job:Job;profile:Profile;onSetup:()=>void;submissions:ApplicationSubmission[];documents:SavedDocument[];draftSignature:string;onSave:()=>Promise<Application>;onChange:(s:ApplicationSubmission)=>void;onDocuments:(d:SavedDocument[])=>void}){ const i18n=useI18n();
 const [form,setForm]=useState<ApplicationForm|null>(null);const [fields,setFields]=useState<FormAnswers>({});const [packet,setPacket]=useState<ApplicationSubmission|null>(null);const [consent,setConsent]=useState(false);const [busy,setBusy]=useState('');const [error,setError]=useState('');const [preview,setPreview]=useState<SavedDocument|null>(null);const [preparedAt,setPreparedAt]=useState('');const [genericDocs,setGenericDocs]=useState<SavedDocument[]>([]);
 const lastCheck=useRef(0);
 const sendingReviewed=useRef(false);
 const preparedOffice=useRef<{revision:string;request:Promise<SavedDocument[]>}|null>(null);
 const [checkOfficeReceipt,setCheckOfficeReceipt]=useState(false);
 const supportsDirect=applicationCapability(job).mode==='direct';
 const missingQuestions=form?.questions.filter(q=>missingAnswer(q,fields[q.id]))||[];
 const [offices,setOffices]=useState<string[]>([]);
 const [editingPhone,setEditingPhone]=useState(false);
 const office=form?.office;
 const oneClick=draftReady!==undefined||!!office;
 const phoneMissing=!!form?.phoneRequired&&!profile.phone.trim();
 const locationBlocked=form?.blocked===recruiteeLocationRequired;
 const employerFormUrl=recruiteeApplicationUrl(job.applicationUrl||job.url);
 const readiness=applicationReadiness(profile,job);
 const readyToPrepare=!phoneMissing&&(!oneClick||draftReady!==false&&readiness.ready&&!missingQuestions.length&&(!office||offices.length>0));
 const history=submissions.filter(s=>s.jobId===job.id);const delivered=history.find(s=>s.status==='submitted');const uncertain=history.find(s=>['sending','unknown'].includes(s.status));const shown=delivered||uncertain||packet;
 useEffect(()=>{setConsent(false);if(preparedAt&&draftSignature!==preparedAt)setPacket(null);},[draftSignature]);
 async function api<T>(path:string,body:unknown):Promise<T>{const r=await fetch(path,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});return readApiJson<T>(r,i18n.t("Handlingen kunne ikke fullføres."));}
 async function inspect(){setBusy('form');setError('');try{const d=await api<{form:ApplicationForm}>('/api/submissions/form',{jobId:job.id});setForm(d.form);setFields(prefillApplicationAnswers(profile,job,d.form.questions));setOffices([]);setEditingPhone((draftReady!==undefined||!!d.form.office)&&!profile.phone.trim());}catch(e){setError((e as Error).message);}finally{setBusy('');}}
 useEffect(()=>{
  if(!checkRequest||lastCheck.current===checkRequest||!supportsDirect||busy||shown||form)return;
  lastCheck.current=checkRequest;
  void inspect();
 },[checkRequest]);
 function prepareOfficeDocuments(revision:string){
  if(preparedOffice.current?.revision===revision)return preparedOffice.current.request;
  // Each PDF has its own request and CPU budget.
  const request=Promise.all((['cv','letter'] as const).map(kind=>
   api<{document:SavedDocument}>('/api/submissions/office/prepare',{jobId:job.id,applicationRevision:revision,kind})
  )).then(results=>{
   const documents=results.map(result=>result.document);
   onDocuments(documents);
   return documents;
  });
  preparedOffice.current={revision,request};
  void request.catch(()=>{if(preparedOffice.current?.request===request)preparedOffice.current=null;});
  return request;
 }
 const savedOfficeRevision=office&&!form?.blocked&&draftReady!==false?persistedDraft?.updatedAt:undefined;
 useEffect(()=>{
  // Opening a saved draft can prepare documents, while sending requires a separate, explicit action.
  if(savedOfficeRevision&&!sendingReviewed.current&&!shown)void prepareOfficeDocuments(savedOfficeRevision).catch(()=>{});
 },[savedOfficeRevision]);
 async function refreshOfficeReceipt(){
  const result=await api<OfficeDeliveryStatus>('/api/submissions/office/status',{jobId:job.id});
  if(result.status==='not_started'){setCheckOfficeReceipt(false);return;}
  setCheckOfficeReceipt(true);
  if(result.session){onPortalSession(result.session);return;}
  setError(result.status==='reported'?'Sendt – registrert av deg':'Mottak må avklares');
 }
 async function checkReceipt(){
  if(busy)return;
  setBusy('receipt');setError('');
  try{await refreshOfficeReceipt();}catch(error){setError((error as Error).message);}
  finally{setBusy('');}
 }
 async function prepare(){if(!readyToPrepare||busy)return;if(!applicationReadiness(profile,job).ready){onSetup();return;}setBusy('prepare');setError('');setConsent(false);try{await onSave();const d=await api<{submission:ApplicationSubmission}>('/api/submissions/prepare',{jobId:job.id,fields});setPacket(d.submission);setPreparedAt(draftSignature);onChange(d.submission);onDocuments(d.submission.documents);}catch(e){setError((e as Error).message);}finally{setBusy('');}}
 async function send(){if(!packet||packet.status!=='ready'||!consent||busy||draftSignature!==preparedAt)return;setBusy('send');setError('');try{const d=await api<{submission:ApplicationSubmission}>('/api/submissions/send',{id:packet.id,hash:packet.hash,confirm:true});setPacket(d.submission);onChange(d.submission);setConsent(false);}catch(e){setError((e as Error).message);}finally{setBusy('');}}
 async function sendReviewed(){
  if(!oneClick||!form||form.blocked||!readyToPrepare||busy||shown||checkOfficeReceipt||sendingReviewed.current)return;
  sendingReviewed.current=true;
  setBusy(office?'prepare-send':'send');setError('');
  let attemptedOfficeSend=false;
  try{
   const saved=(office||guided)&&persistedDraft?persistedDraft:await onSave();
   if(office){
    await prepareOfficeDocuments(saved.updatedAt);
    setBusy('send');
    attemptedOfficeSend=true;
    const {session,message}=await api<{session:PortalSession;message?:string}>('/api/submissions/office',{
     jobId:job.id,locations:offices,formFingerprint:form.fingerprint,applicationRevision:saved.updatedAt,confirm:true,
    });
    onDocuments(session.documents);onPortalSession(session,message);return;
   }
   const {submission}=await api<{submission:ApplicationSubmission}>('/api/submissions/prepare',{
    jobId:job.id,fields,formFingerprint:form.fingerprint,applicationRevision:saved.updatedAt,
   });
   onDocuments(submission.documents);
   if(submission.status!=='ready'){setPacket(submission);onChange(submission);return;}
   const result=await api<{submission:ApplicationSubmission}>('/api/submissions/send',{id:submission.id,hash:submission.hash,confirm:true});
   setPacket(result.submission);onChange(result.submission);
  }catch(e){
   const message=(e as Error).message;
   setError(message);
   if(attemptedOfficeSend){
    preparedOffice.current=null;
    setCheckOfficeReceipt(true);
    // A failed HTTP response does not determine whether the employer received the application.
    await refreshOfficeReceipt().catch(()=>{setError('Mottak må avklares');});
   }
   if(/er endret|på nytt/i.test(message))setForm(null);
  }finally{setBusy('');sendingReviewed.current=false;}
 }
 async function packageOnly(){
  setBusy('documents');setError('');
  try{
   if(office){
    const saved=persistedDraft||await onSave();
    setGenericDocs(await prepareOfficeDocuments(saved.updatedAt));
   }else{
    await onSave();
    const {documents}=await api<{documents:SavedDocument[]}>('/api/documents/application',{jobId:job.id});
    setGenericDocs(documents);onDocuments(documents);
   }
  }catch(e){setError((e as Error).message);}
  finally{setBusy('');}
 }
 const change=(id:string,value:FormAnswers[string])=>{setFields(prev=>({...prev,[id]:value}));setPacket(null);setConsent(false);};
 return <section id={supportsDirect?"application-direct-form":undefined} tabIndex={supportsDirect?-1:undefined} className="panel application-send-panel application-section-target"><div className="section-heading"><h2><Send size={20}/>{i18n.t(locationBlocked?recruiteeLocationHandoff.title:supportsDirect?'Søk via Hirlo':'Søknadsdokumenter')}</h2><span className={'pill '+(delivered?'green':'neutral')}>{shown?i18n.t(statusText[shown.status]):i18n.t(form?.blocked?'Trenger avklaring':'Søknadspakke')}</span></div>{supportsDirect&&!oneClick&&!form?.blocked&&<p>{i18n.t("CV-en og søknaden din følger med automatisk. Du gjennomgår pakken og godkjenner den før sending.")}</p>}{delivered?<div className="delivery-receipt"><CheckCircle2 size={23}/><div><strong>{i18n.t("Søknaden er registrert hos arbeidsgiveren.")}</strong><p>{delivered.provider==='recruitee'?i18n.t("Recruitee"):delivered.provider} {i18n.t(" · referanse ")}{delivered.receipt?.reference}</p><p>{delivered.receipt&&i18n.date(new Date(delivered.receipt.receivedAt),{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Oslo'})}</p></div></div>:uncertain?<div className="questions"><strong>{statusText[uncertain.status]}</strong><p>{uncertain.error||i18n.t("Vi venter på et entydig svar fra portalen. Denne søknaden blir ikke sendt på nytt automatisk.")}</p></div>:supportsDirect&&<>{!oneClick&&<ol className="send-steps"><li>{i18n.t("Lag og kontroller utkastet")}</li><li>{i18n.t("Besvar portalens spørsmål")}</li><li>{i18n.t("Godkjenn og send")}</li></ol>}{!form&&<button className="button primary" disabled={!!busy} onClick={inspect}>{busy==='form'?<LoaderCircle size={16} className="spin"/>:<Send size={16}/>}{i18n.t("Kontroller søknadsskjema")}</button>}{form&&<><div className="target-summary"><strong>{form.title}</strong><span>{form.company} · {new URL(form.target).hostname}</span></div>{oneClick&&editingPhone&&!form.blocked&&<label className="field portal-question">
     <span>{i18n.t('Telefonnummer')} *</span><input type="tel" value={profile.phone} maxLength={80} disabled={!!busy}
      onChange={event=>onPhoneChange(event.target.value)}/>
    </label>}
    {phoneMissing&&!editingPhone&&!form.blocked&&<div className="inline-note" role="status">
     <p>{i18n.t("Arbeidsgiveren krever telefonnummer i CV-profilen.")}</p>
     <button type="button" className="text-button" onClick={onSetup}>{i18n.t('Oppdater søknadsprofilen')}</button>
    </div>}
    {form.blocked&&<div className="inline-note" role="status">
     <p>{i18n.t(locationBlocked?recruiteeLocationHandoff.description:form.blocked)}</p>
     {employerFormUrl&&<a className="button primary" href={employerFormUrl} target="_blank" rel="noopener noreferrer">{i18n.t(recruiteeLocationHandoff.button)}</a>}
    </div>}{office&&<fieldset className={'portal-question portal-choice-field'+(!offices.length?' portal-question-missing':'')} disabled={!!busy}>
     <legend>{i18n.t('Foretrukket arbeidssted')} *</legend>
     {office.multiple&&<p className="small muted">{i18n.t('Du kan velge flere arbeidssteder.')}</p>}
     <div className="portal-multichoice">{office.options.map(option=><label key={option.value}>
      <input name="recruitee-office" type={office.multiple?'checkbox':'radio'} checked={offices.includes(option.value)}
       onChange={event=>setOffices(previous=>office.multiple
        ?event.target.checked?[...previous,option.value]:previous.filter(value=>value!==option.value)
        :[option.value])}/>
      {option.label}
     </label>)}</div>
    </fieldset>}{!form.blocked&&missingQuestions.length>0&&<h3>{i18n.t('Besvar de obligatoriske spørsmålene nedenfor')} ({missingQuestions.length})</h3>}{!form.blocked&&form.questions.map(q=><PortalQuestion key={q.id} q={q} value={fields[q.id]} documents={documents} highlightMissing={highlightMissing||oneClick} onChange={value=>change(q.id,value)}/>)}
    {!form.blocked&&oneClick&&!readiness.ready&&<div className="inline-note" role="status">
     <p>{readiness.missing.map(item=>i18n.t(item)).join(' · ')}</p>
     <button type="button" className="text-button" onClick={onSetup}>{i18n.t('Oppdater søknadsprofilen')}</button>
    </div>}
    {!form.blocked&&employerFormUrl&&(missingQuestions.length>0||!!error||packet?.status==='failed')&&<a className="button secondary" href={employerFormUrl} target="_blank" rel="noopener noreferrer">{i18n.t('Åpne hos arbeidsgiveren')}</a>}
    {!form.blocked&&(!oneClick
     ?<button className="button secondary" disabled={!!busy||!readyToPrepare} onClick={prepare}>{busy==='prepare'?<LoaderCircle size={16} className="spin"/>:<FileText size={16}/>}{i18n.t("Klargjør søknadspakken")}</button>
     :!checkOfficeReceipt&&packet?.status!=='failed'&&<div className="send-review">
      {readyToPrepare&&!guided&&<p>{i18n.t('Når du trykker «Send søknad», godkjenner du at Hirlo sender søknaden, CV-en og svarene til arbeidsgiveren vist over.')}</p>}
      <button type="button" className="button primary" disabled={!!busy||!readyToPrepare} onClick={sendReviewed}>{busy==='send'||busy==='prepare-send'?<LoaderCircle size={16} className="spin"/>:<Send size={16}/>} {i18n.t(busy==='prepare-send'?'Klargjør søknadspakken':busy==='send'?'Innsending pågår':guided?'Godkjenn og send':'Send søknad')}</button>
     </div>)}</>}{packet&&packet.status==='ready'&&preparedAt===draftSignature&&<div className="send-review"><h3>{i18n.t("Dette sendes")}</h3><p>{packet.jobTitle} · {new URL(packet.target).hostname}</p><div className="packet-documents">{packet.documents.map(d=><button className="button secondary compact" key={d.id} onClick={()=>setPreview(d)}><Eye size={15}/>{d.kind==='cv'?i18n.t("CV som PDF"):i18n.t("Søknad som PDF")}</button>)}</div>{form&&form.questions.length>0&&<dl>{form.questions.map(q=><div key={q.id}><dt>{q.label}</dt><dd>{q.kind==='file'?documents.find(d=>d.id===fields[q.id])?.name||i18n.t("Ikke valgt"):Array.isArray(fields[q.id])?(fields[q.id] as string[]).join(', '):typeof fields[q.id]==='boolean'?fields[q.id]?i18n.t("Ja"):i18n.t("Nei"):fields[q.id]||i18n.t("Ikke besvart")}</dd></div>)}</dl>}<label className="check-field"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/><span>{i18n.t("Jeg har kontrollert søknaden, CV-en og svarene, og godkjenner at disse sendes til arbeidsgiveren vist over.")}</span></label><button className="button primary" disabled={!consent||!!busy} onClick={send}>{busy==='send'?<LoaderCircle size={16} className="spin"/>:<Send size={16}/>}{i18n.t("Send søknad")}</button></div>}{packet&&packet.status==='failed'&&<div className="questions"><strong>{i18n.t("Innsendingen ble avvist.")}</strong><p>{i18n.t(packet.error)}</p><button className="text-button" onClick={()=>{setPacket(null);setForm(null);}}><RefreshCw size={14}/>{i18n.t("Kontroller skjema på nytt")}</button></div>}</>}{error&&<div className="inline-note search-error" role="alert"><Info size={17}/>{i18n.t(error)}</div>}{checkOfficeReceipt&&<button className="button secondary" disabled={!!busy} onClick={checkReceipt}>{i18n.t('Sjekk mottak')}</button>}{!delivered&&<details className="package-only"><summary>{i18n.t("Samle dokumentene i Hirlo")}</summary><p className="small muted">{i18n.t("Du kan lagre og lese PDF-pakken her selv om portalen ennå mangler direkte innsending.")}</p><button className="button secondary compact" onClick={packageOnly} disabled={!!busy}>{busy==='documents'?<LoaderCircle size={15} className="spin"/>:<FileText size={15}/>}{i18n.t("Lag og lagre PDF-pakke")}</button><div className="packet-documents">{genericDocs.map(d=><button className="text-button" key={d.id} onClick={()=>setPreview(d)}><Eye size={14}/>{d.kind==='cv'?'CV':i18n.t("Søknad")}</button>)}</div></details>}{preview&&<DocumentPreview document={preview} onClose={()=>setPreview(null)}/>}</section>;
}
