'use client';

import {useEffect,useState,type ReactNode} from 'react';
import {Download,LoaderCircle,Sparkles} from 'lucide-react';
import {useI18n} from './i18n';
import {hasCvFacts,type CvProfile} from '@/lib/ai-cv-format';
import {cvLanguage} from '@/lib/profile-text';
import {customCvLanguagePattern,cvPresentationDirection,europeanCvLanguages,isEuropeanCvLanguage,type CvPresentation,type EuropeanCvLanguage} from '@/lib/ai-cv-languages';
import {readApiJson} from '@/lib/client-response';
import type {Profile,SavedDocument} from '@/lib/model';

type Quota={used:number;limit:number};
type Draft={profile:CvProfile;presentation:CvPresentation;preservedEntries:number};

export default function AiCvBuilder({profile,available,onDocument,renderPreview}:{
 profile:Profile;available:boolean;onDocument:(document:SavedDocument)=>void;renderPreview:(profile:Profile,presentation:CvPresentation)=>ReactNode;
}){
 const i18n=useI18n();
 const [language,setLanguage]=useState<EuropeanCvLanguage|'other'>(()=>cvLanguage(profile,i18n.locale));
 const [languageName,setLanguageName]=useState('');
 const [quota,setQuota]=useState<Quota>();
 const [draft,setDraft]=useState<Draft>();
 const [pdf,setPdf]=useState<SavedDocument>();
 const [busy,setBusy]=useState<'generate'|'pdf'|''>('');
 const [error,setError]=useState('');
 const [quotaError,setQuotaError]=useState(false);

 async function getQuota(signal?:AbortSignal){
  try{
   const result=await readApiJson<{quota:Quota}>(await fetch('/api/cv/ai',{cache:'no-store',signal}),'CV-kvoten kunne ikke lastes.');
   if(!signal?.aborted){setQuota(result.quota);setQuotaError(false);}
  }catch{if(!signal?.aborted)setQuotaError(true);}
 }
 useEffect(()=>{const controller=new AbortController();void getQuota(controller.signal);return()=>controller.abort();},[]);

 async function api<T>(body:unknown){
  const response=await fetch('/api/cv/ai',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  return readApiJson<T>(response,'Handlingen kunne ikke fullføres.');
 }

 const remaining=quota?Math.max(0,quota.limit-quota.used):0;
 const hasFacts=!!profile.name.trim()&&hasCvFacts(profile);
 const validLanguage=language!=='other'||customCvLanguagePattern.test(languageName.trim());
 const names=new Intl.DisplayNames([i18n.locale],{type:'language',fallback:'none'});
 const choices=Object.entries(europeanCvLanguages).map(([code,name])=>({code,name:names.of(code)||name})).sort((a,b)=>a.name.localeCompare(b.name,i18n.locale));
 async function generate(){
  if(!available||!hasFacts||!validLanguage||!remaining||busy)return;
  setBusy('generate');setError('');
  try{
   const requested=language==='other'?{name:languageName.trim()}:language;
   const result=await api<{draft:CvProfile;presentation:CvPresentation;preservedEntries:number;quota:Quota}>({action:'generate',language:requested,profile});
   setQuota(result.quota);
   setDraft({profile:result.draft,presentation:result.presentation,preservedEntries:result.preservedEntries});
  }catch(error){setError((error as Error).message);await getQuota();}
  finally{setBusy('');}
 }

 function edit(patch:Partial<CvProfile>){
  setDraft(previous=>previous&&{...previous,profile:{...previous.profile,...patch}});
  setPdf(undefined);
 }
 function editEntry(kind:'experience'|'education',index:number,patch:{title?:string;description?:string}){
  if(draft)edit({[kind]:draft.profile[kind].map((item,i)=>i===index?{...item,...patch}:item)});
 }

 async function savePdf(){
  if(!draft||busy||pdf)return;
  setBusy('pdf');setError('');
  try{
   const result=await api<{document:SavedDocument}>({action:'pdf',presentation:draft.presentation,draft:draft.profile});
   onDocument(result.document);
   setPdf(result.document);
  }catch(error){setError((error as Error).message);}
  finally{setBusy('');}
 }

 return <section className="panel form-panel ai-cv-builder" aria-labelledby="ai-cv-title">
  <h2 id="ai-cv-title"><Sparkles size={20} aria-hidden="true"/> {i18n.t('Lag CV med AI')}</h2>
  {quota&&<p className="small muted" role="status">{i18n.t('{0} av {1} AI-CV-er igjen denne måneden',remaining,quota.limit)}</p>}
  {quotaError&&<p role="alert">{i18n.t('CV-kvoten kunne ikke lastes.')} <button className="text-button" onClick={()=>void getQuota()}>{i18n.t('Prøv igjen')}</button></p>}
  {!draft?<>
   <p>{i18n.t('Lag et CV-utkast fra profilen din, og se over teksten før du lagrer PDF-en.')}</p>
   <div className="button-row wrap ai-cv-controls">
    <label className="field"><span>{i18n.t('Språk for AI-CV')}</span><select value={language} disabled={!!busy} onChange={e=>{const value=e.target.value;if(value==='other'||isEuropeanCvLanguage(value))setLanguage(value);}}>
     {choices.map(({code,name})=><option key={code} value={code}>{name}</option>)}
     <option value="other">{i18n.t('Annet språk')}</option>
    </select></label>
    {language==='other'&&<label className="field"><span>{i18n.t('Språknavn')}</span><input value={languageName} disabled={!!busy} maxLength={70} onChange={e=>setLanguageName(e.target.value)}/></label>}
    <button className="button primary" disabled={!available||!hasFacts||!validLanguage||!remaining||!!busy} onClick={()=>void generate()}>
     {busy==='generate'?<LoaderCircle size={16} className="spin"/>:<Sparkles size={16}/>}{i18n.t(busy==='generate'?'Lager CV …':'Lag AI-utkast')}
    </button>
   </div>
   {!available&&<p className="small muted">{i18n.t('Hirlos felles AI-tilkobling er ikke klar.')}</p>}
   {available&&!hasFacts&&<p className="small muted">{i18n.t('Fyll inn navn og erfaring, utdanning eller ferdigheter før du lager CV-en.')}</p>}
  </>:<>
   {draft.preservedEntries>0&&<p className="inline-note" role="status">{i18n.t('Noen CV-oppføringer er beholdt som i profilen din. Se over teksten før du lagrer PDF-en.')}</p>}
   <div className="ai-cv-draft">
    <div>
     <h3>{i18n.t('Se over AI-utkastet')}</h3>
     <fieldset disabled={!!busy}>
      <label className="field"><span>{i18n.t('Yrke eller fagområde')}</span><input dir={cvPresentationDirection(draft.presentation)} value={draft.profile.headline} maxLength={200} onChange={e=>edit({headline:e.target.value})}/></label>
      {([['summary','Profiltekst',5000],['skills','Kompetanse og ferdigheter',4000],['languages','Språk og nivå',1000]] as const).map(([field,label,maxLength])=><label className="field" key={field}>
       <span>{i18n.t(label)}</span><textarea dir="auto" rows={3} value={draft.profile[field]} maxLength={maxLength} onChange={e=>edit({[field]:e.target.value})}/>
      </label>)}
      {(['experience','education'] as const).map(kind=>!!draft.profile[kind].length&&<details key={kind}>
       <summary>{i18n.t(kind==='experience'?'Arbeidserfaring':'Utdanning')}</summary>
       {draft.profile[kind].map((entry,index)=><div className="ai-cv-entry" key={index}>
        <p className="small muted">{[entry.organization,entry.period].filter(Boolean).join(' · ')}</p>
        <label className="field"><span>{i18n.t(kind==='experience'?'Stilling eller rolle':'Grad eller kurs')}</span><input dir="auto" value={entry.title} maxLength={200} onChange={e=>editEntry(kind,index,{title:e.target.value})}/></label>
        <label className="field"><span>{i18n.t('Beskrivelse')}</span><textarea dir="auto" rows={3} value={entry.description} maxLength={4000} onChange={e=>editEntry(kind,index,{description:e.target.value})}/></label>
       </div>)}
      </details>)}
     </fieldset>
    </div>
    {renderPreview({...profile,...draft.profile},draft.presentation)}
   </div>
   <div className="button-row wrap">
    {pdf?<a className="button primary" href={'/api/documents/'+encodeURIComponent(pdf.id)+'?download'} download={pdf.name}><Download size={16}/>{i18n.t('Last ned PDF')}</a>
     :<button className="button primary" disabled={!!busy} onClick={()=>void savePdf()}>{busy==='pdf'?<LoaderCircle size={16} className="spin"/>:<Download size={16}/>} {i18n.t('Lagre som PDF')}</button>}
    <button className="text-button" disabled={!!busy} onClick={()=>{setDraft(undefined);setPdf(undefined);setError('');}}>{i18n.t('Lukk utkastet')}</button>
   </div>
   {pdf&&<p className="small muted" role="status">{i18n.t('PDF-en er lagret under Dokumenter.')}</p>}
  </>}
  {error&&<p className="inline-note search-error" role="alert">{i18n.t(error)}</p>}
 </section>;
}
