'use client';
import {useI18n} from '@/app/components/i18n';
import {useEffect,useRef,useState} from 'react';
import {Upload,FileText,LoaderCircle,Check,X} from 'lucide-react';
import type {Profile,SavedDocument,Entry} from '@/lib/model';
import {applyImportedCv,importedCvSchema,type ImportedCv} from '@/lib/cv-model';

type Result={profile:ImportedCv;questions:string[];changes:string[];document?:SavedDocument;text?:string};
type Mode='local'|'ai';
const labels:Record<string,string>={name:'Navn',headline:'Yrkesoverskrift',email:'E-post',phone:'Telefon',location:'Bosted',summary:'Profiltekst',skills:'Kompetanse',languages:'Språk',experience:'Arbeidserfaring',education:'Utdanning og kurs'};
const limits:Record<string,number>={name:160,headline:200,email:320,phone:80,location:160,summary:5000,skills:4000,languages:1000};
const selected=(profile:ImportedCv)=>Object.entries(profile).filter(([,v])=>Array.isArray(v)?v.length:!!v).map(([k])=>k);

export default function CvImport({profile,ready,signedIn,onApply,onDocument,onNotice}:{profile:Profile;ready:boolean;signedIn:boolean;onApply:(patch:Partial<Profile>)=>void;onDocument:(doc:SavedDocument)=>void;onNotice:(message:string,error?:boolean)=>void}){
 const i18n=useI18n();
 const [file,setFile]=useState<File|null>(null),[mode,setMode]=useState<Mode>('local');
 const [consent,setConsent]=useState(false),[keep,setKeep]=useState(true),[busy,setBusy]=useState(false);
 const [result,setResult]=useState<Result|null>(null),[error,setError]=useState('');
 const [language,setLanguage]=useState<import('@/lib/i18n').Locale>('nb'),[sections,setSections]=useState<string[]>([]),[replace,setReplace]=useState(false);
 const abort=useRef<AbortController|null>(null);
 useEffect(()=>()=>abort.current?.abort(),[]);

 async function read(e:React.FormEvent){
  e.preventDefault();if(!file||busy||!signedIn||(mode==='ai'&&(!consent||!ready)))return;
  setBusy(true);setError('');setResult(null);const controller=new AbortController();abort.current=controller;
  try{
   let d:Result;
   if(mode==='local'){
    const {readCvLocally}=await import('@/lib/cv-local');d=await readCvLocally(file,controller.signal);
    if(keep){
     try{const body=new FormData();body.set('file',file);const r=await fetch('/api/cv/original',{method:'POST',body,signal:controller.signal});const saved=await r.json() as {document?:SavedDocument};if(!r.ok||!saved.document)throw Error();d.document=saved.document;}
     catch(e){if(controller.signal.aborted)throw e;d.questions.push('Teksten er lest, men originalfilen kunne ikke lagres. Du kan fortsatt bruke opplysningene og laste opp originalen senere.');}
    }
   }else{
    const body=new FormData();body.set('file',file);body.set('consent',String(consent));body.set('keepOriginal',String(keep));body.set('language',language);
    const r=await fetch('/api/cv/import',{method:'POST',body,signal:controller.signal});const response=await r.json() as Result&{error?:string};
    if(!r.ok)throw Error(response.error||i18n.t('CV-en kunne ikke leses.'));d=response;
   }
   if(controller.signal.aborted)return;setResult(d);setSections(selected(d.profile));if(d.document)onDocument(d.document);
  }catch(e){if(!controller.signal.aborted)setError((e as Error).message||'CV-en kunne ikke leses.');}
  finally{if(!controller.signal.aborted)setBusy(false);}
 }
 function edit(key:keyof ImportedCv,value:ImportedCv[keyof ImportedCv]){
  setResult(current=>current?{...current,profile:{...current.profile,[key]:value}}:null);
  if(Array.isArray(value)?value.length:!!value)setSections(current=>current.includes(key)?current:[...current,key]);
 }
 function editEntry(key:'experience'|'education',index:number,field:keyof Entry,value:string){
  if(!result)return;edit(key,result.profile[key].map((entry,n)=>n===index?{...entry,[field]:value}:entry));
 }
 function apply(){
  if(!result)return;if(!importedCvSchema.safeParse(result.profile).success){setError('Kontroller feltene og at e-postadressen er gyldig før du bruker opplysningene.');return;}
  onApply(applyImportedCv(profile,result.profile,sections,replace));setResult(null);setFile(null);setError('');onNotice('CV-forslaget er satt inn. Kontroller og lagre CV-en når du er fornøyd.');
 }
 return <section className="panel cv-import-panel">
  <div className="section-heading"><div><span className="eyebrow">{i18n.t('BEGYNN MED DET DU HAR')}</span><h2><Upload size={20}/>{i18n.t('Har du allerede en CV?')}</h2><p>{i18n.t('Importer CV-en uten AI-kreditter, eller velg AI for skrivehjelp og forbedringer.')}</p></div><span className="pill neutral">PDF · Word · TXT</span></div>
  {!result?<form onSubmit={read}>
   <fieldset className="import-modes" disabled={busy}><legend>{i18n.t('Hvordan vil du importere?')}</legend>
    {(['local','ai'] as const).map(value=><label className={'import-mode '+(mode===value?'selected':'')} key={value}><input type="radio" name="cv-import-mode" value={value} checked={mode===value} onChange={()=>{setMode(value);setError('');if(value==='local')setConsent(false);}}/><span><strong>{i18n.t(value==='local'?'Vanlig import (uten AI)':'AI-import og forbedring')}</strong><small>{i18n.t(value==='local'?'Leser filen i nettleseren. Ingen API-kreditter brukes.':'Bruker din tilkoblede OpenAI-konto og API-kreditt.')}</small></span></label>)}
   </fieldset>
   <div className="import-upload"><FileText size={30}/><label className="field"><span>{i18n.t('Velg din gamle CV')}</span><input aria-label={i18n.t('Last opp gammel CV')} type="file" accept={mode==='local'?'.pdf,.docx,.txt':'.pdf,.docx,.doc,.txt'} disabled={busy} onChange={e=>{const f=e.target.files?.[0]||null;setError('');if(f&&f.size>8_000_000){setError('CV-en kan være maksimalt 8 MB.');setFile(null);}else setFile(f);}}/><small>{i18n.t(mode==='local'?'PDF med markerbar tekst, Word (.docx) eller tekst (.txt). Maks 8 MB. Skannede PDF-er støttes ikke av vanlig import.':'PDF, Word (.docx/.doc) eller tekst. Maks 8 MB. Skannede PDF-er kan også leses.')}</small></label></div>
   {mode==='ai'&&<><label className="field import-language"><span>{i18n.t('Språk for den forbedrede CV-en')}</span><select value={language} disabled={busy} onChange={e=>setLanguage(e.target.value as typeof language)}>{(['nb','en','de','fr','es','sq'] as const).map((value,index)=><option key={value} value={value}>{i18n.t(['Norsk bokmål','Engelsk','Tysk','Fransk','Spansk','Albansk'][index])}</option>)}</select></label><label className="check-field"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)} disabled={busy}/><span>{i18n.t('Les CV-en med AI og foreslå forbedringer. Filen sendes til OpenAI med min tilkoblede AI-konto.')}</span></label></>}
   <label className="check-field"><input type="checkbox" checked={keep} onChange={e=>setKeep(e.target.checked)} disabled={busy}/><span>{i18n.t('Lagre originalen i mine private dokumenter etter vellykket import.')}</span></label>
   {error&&<p className="inline-note search-error" role="alert">{i18n.t(error)}</p>}
   <div className="button-row wrap"><button className="button primary" disabled={!file||!signedIn||busy||(mode==='ai'&&(!consent||!ready))}>{busy?<LoaderCircle className="spin" size={16}/>:<Upload size={16}/>} {i18n.t(busy?(mode==='local'?'Leser CV-en …':'Leser og forbedrer CV-en …'):(mode==='local'?'Importer uten AI':'Les og forbedre CV-en'))}</button><span className="small muted">{i18n.t('Profilen endres først når du velger å bruke forslaget.')}</span></div>
   {mode==='ai'&&!ready&&<p className="small muted">{i18n.t('Koble til AI-skrivehjelp i innstillinger for å lese CV-en.')}</p>}
  </form>:<div className="import-review">
   <div className="section-heading"><div><h3>{i18n.t('Kontroller det vi fant')}</h3><p>{i18n.t('Kontroller og rediger feltene. Velg hvilke opplysninger du vil sette inn i CV-en.')}</p></div><button className="icon-button" aria-label={i18n.t('Lukk importforslaget')} onClick={()=>{setResult(null);setFile(null);setError('');}}><X size={18}/></button></div>
   {result.text&&<details className="import-source"><summary>{i18n.t('Teksten fra filen')}</summary><p className="small muted">{i18n.t('Hele den leste teksten vises her. Du kan kopiere opplysninger som mangler i feltene.')}</p><textarea aria-label={i18n.t('Teksten fra filen')} readOnly rows={10} value={result.text}/></details>}
   {result.questions.length>0&&<div className="questions"><strong>{i18n.t('Dette må du kontrollere')}</strong><ul>{result.questions.map((q,i)=><li key={i}>{i18n.t(q)}</li>)}</ul></div>}
   <div className="import-sections">{Object.entries(result.profile).filter(([,v])=>!Array.isArray(v)||v.length).map(([key,value])=><section key={key}>
    <label className="check-field"><input type="checkbox" checked={sections.includes(key)} onChange={e=>setSections(s=>e.target.checked?[...s,key]:s.filter(v=>v!==key))}/><strong>{i18n.t(labels[key])}</strong></label>
    {Array.isArray(value)?value.map((entry,index)=><div className="import-entry" key={entry.id}>
     {(['title','organization','period'] as const).map((field,n)=><label className="field" key={field}><span>{i18n.t(['Tittel','Arbeidsgiver / lærested','Periode'][n])}</span><input aria-label={i18n.t(labels[key])+' '+(index+1)+' '+i18n.t(['Tittel','Arbeidsgiver / lærested','Periode'][n])} value={entry[field]} maxLength={field==='period'?100:200} onChange={e=>editEntry(key as 'experience'|'education',index,field,e.target.value)}/></label>)}
     <label className="field"><span>{i18n.t('Beskrivelse')}</span><textarea rows={4} maxLength={4000} value={entry.description} onChange={e=>editEntry(key as 'experience'|'education',index,'description',e.target.value)}/></label>
    </div>):['summary','skills','languages'].includes(key)?<textarea aria-label={i18n.t(labels[key])} rows={5} maxLength={limits[key]} value={value} onChange={e=>edit(key as keyof ImportedCv,e.target.value)}/>:<input aria-label={i18n.t(labels[key])} type={key==='email'?'email':'text'} maxLength={limits[key]} value={value} onChange={e=>edit(key as keyof ImportedCv,e.target.value)}/>}
   </section>)}</div>
   {result.changes.length>0&&<div className="inline-note"><div><strong>{i18n.t('Forslag til forbedringer')}</strong><ul>{result.changes.map((s,i)=><li key={i}>{s}</li>)}</ul></div></div>}
   <label className="field"><span>{i18n.t('Erfaring og utdanning som finnes fra før')}</span><select value={replace?'replace':'merge'} onChange={e=>setReplace(e.target.value==='replace')}><option value="merge">{i18n.t('Behold eksisterende og legg til nye oppføringer')}</option><option value="replace">{i18n.t('Erstatt valgte seksjoner med innholdet fra CV-en')}</option></select></label>
   {error&&<p className="inline-note search-error" role="alert">{i18n.t(error)}</p>}
   <div className="button-row wrap"><button type="button" className="button primary" disabled={!sections.length} onClick={apply}><Check size={16}/>{i18n.t('Bruk valgte opplysninger')}</button><button type="button" className="button secondary" onClick={()=>{setResult(null);setFile(null);setError('');}}>{i18n.t('Forkast forslaget')}</button></div>
  </div>}
 </section>;
}
