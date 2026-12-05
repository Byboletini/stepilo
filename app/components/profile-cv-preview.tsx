'use client';
import {ChevronLeft,ChevronRight,Download} from 'lucide-react';
import {useEffect,useRef,useState,type ReactNode} from 'react';
import type {PDFDocumentLoadingTask,PDFDocumentProxy,RenderTask} from 'pdfjs-dist';
import {useI18n} from './i18n';
import {europeanCvLanguages,isEuropeanCvLanguage} from '@/lib/ai-cv-languages';
import {readApiJson} from '@/lib/client-response';
import {openLocalPdf} from '@/lib/cv-local';
import type {SavedDocument} from '@/lib/model';

const mainCv='main';
const listError='Kunne ikke hente lagrede CV-er.';
const pdfError='Forhåndsvisningen kunne ikke åpnes.';

function SavedCvPdf({url,name}:{url:string;name:string}){
 const {t}=useI18n();
 const canvas=useRef<HTMLCanvasElement>(null);
 const [pdf,setPdf]=useState<PDFDocumentProxy>();
 const [page,setPage]=useState(1);
 const [renderedPage,setRenderedPage]=useState(0);
 const [error,setError]=useState(false);

 useEffect(()=>{
  const controller=new AbortController();
  let task:PDFDocumentLoadingTask|undefined;
  async function load(){
   try{
    const response=await fetch(url,{signal:controller.signal,credentials:'same-origin'});
    if(!response.ok)throw Error(pdfError);
    task=await openLocalPdf(new Uint8Array(await response.arrayBuffer()),controller.signal);
    if(controller.signal.aborted){await task.destroy();return;}
    const document=await task.promise;
    if(!controller.signal.aborted)setPdf(document);
   }catch{if(!controller.signal.aborted)setError(true);}
  }
  void load();
  return ()=>{controller.abort();void task?.destroy().catch(()=>{});};
 },[url]);

 useEffect(()=>{
  const target=canvas.current;
  if(!pdf||!target)return;
  let active=true;
  let render:RenderTask|undefined;
  async function renderPage(document:PDFDocumentProxy,element:HTMLCanvasElement){
   try{
    const pdfPage=await document.getPage(page);
    if(!active)return;
    const original=pdfPage.getViewport({scale:1});
    const viewport=pdfPage.getViewport({scale:1200/Math.max(original.width,original.height)});
    element.width=Math.ceil(viewport.width);
    element.height=Math.ceil(viewport.height);
    render=pdfPage.render({canvas:element,viewport});
    await render.promise;
    if(active)setRenderedPage(page);
   }catch{if(active)setError(true);}
  }
  void renderPage(pdf,target);
  return ()=>{active=false;render?.cancel();};
 },[pdf,page]);

 const description=pdf?t('Side {0} av {1}',page,pdf.numPages):'';
 return <div className="profile-cv-viewer">
  {pdf&&pdf.numPages>1&&<div className="profile-cv-pagination">
   <button type="button" className="button secondary compact" aria-label={t('Forrige side')} disabled={page===1} onClick={()=>setPage(page-1)}><ChevronLeft size={18} aria-hidden="true"/></button>
   <span aria-live="polite">{description}</span>
   <button type="button" className="button secondary compact" aria-label={t('Neste side')} disabled={page===pdf.numPages} onClick={()=>setPage(page+1)}><ChevronRight size={18} aria-hidden="true"/></button>
  </div>}
  {error?<p role="alert" className="inline-note">{t(pdfError)}</p>
   :renderedPage!==page&&<p role="status" className="small muted">{t('Laster forhåndsvisningen …')}</p>}
  <canvas key={page} ref={canvas} className="profile-cv-paper" role="img" aria-label={[name,description].filter(Boolean).join(' · ')} hidden={error||renderedPage!==page}/>
 </div>;
}

export default function ProfileCvPreview({preview,mainLanguage,signedIn,canExport,onEdit,onExport}:{
 preview:ReactNode;mainLanguage:string;signedIn:boolean;canExport:boolean;onEdit:()=>void;onExport:()=>void;
}){
 const {t,locale,date}=useI18n();
 const [documents,setDocuments]=useState<SavedDocument[]>();
 const [selection,setSelection]=useState(mainCv);
 const [error,setError]=useState(false);
 const [attempt,setAttempt]=useState(0);
 useEffect(()=>{
  if(!signedIn)return;
  const controller=new AbortController();
  async function load(){
   try{
    const response=await fetch('/api/cv/saved',{cache:'no-store',credentials:'same-origin',signal:controller.signal});
    const result=await readApiJson<{documents:SavedDocument[]}>(response,listError);
    if(!controller.signal.aborted)setDocuments(result.documents);
   }catch{if(!controller.signal.aborted)setError(true);}
  }
  void load();
  return ()=>controller.abort();
 },[signedIn,attempt]);

 const names=new Intl.DisplayNames([locale],{type:'language',fallback:'none'});
 const selected=documents?.find(doc=>doc.id===selection);
 const url=selected?`/api/documents/${encodeURIComponent(selected.id)}`:'';
 const languageName=(code:string)=>isEuropeanCvLanguage(code)?names.of(code)||europeanCvLanguages[code]:undefined;
 return <>
  <div className="profile-overview-heading profile-cv-controls">
   <label className="field"><span>{t('Velg CV')}</span>
    <select value={selected?.id??mainCv} onChange={event=>setSelection(event.target.value)}>
     <option value={mainCv}>{[t('Hoved-CV'),languageName(mainLanguage)].filter(Boolean).join(' · ')}</option>
     {documents?.map(doc=>{
      const code=doc.name.match(/-([a-z]{2,3}(?:-[A-Z][a-z]{3})?)\.pdf$/)?.[1];
      const label=code&&languageName(code)||doc.name;
      return <option value={doc.id} key={doc.id}>{label} · {date(doc.createdAt,{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Oslo'})}</option>;
     })}
    </select>
   </label>
   <div className="button-row wrap">
    {selected?<>
     <a className="button secondary" href={url} target="_blank" rel="noopener noreferrer">{t('Åpne PDF')}</a>
     <a className="button primary" href={url+'?download=1'} download={selected.name}><Download size={16} aria-hidden="true"/>{t('Last ned PDF')}</a>
    </>:<>
     <button type="button" className="button secondary" onClick={onEdit}>{t('Se og rediger CV')}</button>
     <button type="button" className="button primary" onClick={onExport} disabled={!canExport}><Download size={16} aria-hidden="true"/>{t('Lagre som PDF')}</button>
    </>}
   </div>
  </div>
  {signedIn&&(!documents&&!error)&&<p role="status" className="small muted">{t('Laster lagrede CV-er …')}</p>}
  {error&&<p role="alert" className="inline-note">{t(listError)} <button type="button" className="text-button" onClick={()=>{setError(false);setAttempt(attempt+1);}}>{t('Prøv igjen')}</button></p>}
  {selected?<SavedCvPdf key={selected.id} url={url} name={selected.name}/>:preview}
 </>;
}
