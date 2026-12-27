'use client';
import {useRef,useState} from 'react';
import {useI18n} from './i18n';
import type {Profile,SavedDocument} from '@/lib/model';
import {readApiJson} from '@/lib/client-response';

export default function CvStart({profile,onChange,onDocument,onSave}:{onSave?:()=>Promise<void>;profile:Profile;onChange:(patch:Partial<Profile>)=>void;onDocument:(doc:SavedDocument)=>void}){
 const {t,locale}=useI18n();
 const [step,setStep]=useState(0),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [result,setResult]=useState<{doc:SavedDocument;source:string}>();
 const lock=useRef(false),top=useRef<HTMLDetailsElement>(null);
 const {name,email,location,phone,headline,summary,experience,education,skills,languages}=profile;
 const source=JSON.stringify({profile:{name,email,location,phone,headline,summary,experience,education,skills,languages},language:profile.cvLanguage||locale});
 const current=result?.source===source?result.doc:undefined;
 const titles=['Om deg','Arbeidserfaring','Utdanning og kurs','Kompetanse','Forhåndsvisning'];
 function move(n:number){setStep(n);setError('');top.current?.scrollIntoView?.({block:'start'});}
 function field(key:'name'|'email'|'location'|'phone'|'headline'|'summary'|'skills'|'languages',label:string,max:number,area=false){
  const props={value:profile[key],maxLength:max,onChange:(e:React.ChangeEvent<HTMLInputElement|HTMLTextAreaElement>)=>onChange({[key]:e.target.value})};
  return <label className="field" key={key}>{t(label)}{area?<textarea rows={3} {...props}/>:<input type={key==='email'?'email':key==='phone'?'tel':'text'} {...props}/>}</label>;
 }
 function entries(kind:'experience'|'education'){
  const items=profile[kind],work=kind==='experience';
  return <>{items.map((item,index)=><fieldset key={item.id}><legend>{t(work?'Erfaring':'Utdanning')} {index+1}</legend>
   {([['title',work?'Stilling':'Grad eller kurs',200],['organization',work?'Arbeidsgiver':'Skole',200],['period','Periode',100],['description',work?'Hva gjorde du?':'Hva lærte du?',4000]] as const).map(([key,label,maxLength])=>{
    const props={value:item[key],maxLength,onChange:(e:React.ChangeEvent<HTMLInputElement|HTMLTextAreaElement>)=>onChange({[kind]:items.map(row=>row===item?{...row,[key]:e.target.value}:row)})};
    return <label key={key} className="field">{t(label)}{key==='description'?<textarea rows={3} {...props}/>:<input {...props}/>}</label>;
   })}
   <button type="button" className="text-button" onClick={()=>onChange({[kind]:items.filter(row=>row!==item)})}>{t('Fjern')}</button>
  </fieldset>)}
  <button type="button" className="button secondary" disabled={items.length>=(work?30:20)} onClick={()=>onChange({[kind]:[...items,{id:crypto.randomUUID(),title:'',organization:'',period:'',description:''}]})}>{t(work?'Legg til erfaring':'Legg til utdanning')}</button>
  <small>{t('Du kan gå videre uten å legge til noe.')}</small></>;
 }
 async function create(){
  if(lock.current)return;
  lock.current=true;setBusy(true);setError('');
  try{
   await onSave?.();
   const {document}=await readApiJson<{document:SavedDocument}>(await fetch('/api/cv/create',{method:'POST',headers:{'Content-Type':'application/json'},body:source}),'Kunne ikke lage PDF.');
   setResult({doc:document,source});onDocument(document);
  }catch(e){setError((e as Error).message);}
  finally{lock.current=false;setBusy(false);}
 }
 return <details className="cv-start" ref={top}>
  <summary>{t('Lag CV fra bunnen')}</summary>
  <p>{onSave?t('Du trenger ingen fil. Lagre profilen og CV-en i siste steg.'):t('Du trenger ingen fil. Svarene oppdaterer CV-utkastet ditt. Lagre profilen for å beholde endringene.')}</p>
  <h3>{step+1}/5 · {t(titles[step])}</h3>
  {step===0&&<>{field('name','Fullt navn',160)}{field('headline','Yrke eller fagområde',200)}{field('email','E-post',254)}{field('phone','Telefon',80)}{field('location','Bosted',160)}</>}
  {step===1&&entries('experience')}{step===2&&entries('education')}
  {step===3&&<>{field('skills','Kompetanse og ferdigheter',4000,true)}{field('languages','Språk og nivå',1000,true)}{field('summary','Kort om deg',5000,true)}</>}
  {step===4&&<article><h2>{name}</h2><strong>{headline}</strong><p>{[email,phone,location].filter(Boolean).join(' · ')}</p><p>{summary}</p>
   {[experience,education].map((items,i)=>items.length>0&&<section key={i}><h3>{t(titles[i+1])}</h3>{items.map(e=><p key={e.id}><strong>{[e.title,e.organization,e.period].filter(Boolean).join(' · ')}</strong><br/>{e.description}</p>)}</section>)}
   <p>{skills}</p><p>{languages}</p></article>}
  {error&&<p role="alert">{t(error)}</p>}
  {step<4?<button type="button" className="button primary" onClick={()=>move(step+1)}>{t(step===3?'Forhåndsvis CV':'Neste')}</button>:
   current?<a className="button primary" href={'/api/documents/'+current.id} target="_blank" rel="noopener noreferrer">{t('Åpne CV som PDF')}</a>:
   <button type="button" className="button primary" disabled={busy} onClick={create}>{t(busy?'Lager PDF …':onSave?'Lagre profil og lag PDF':'Lagre som PDF')}</button>}
  {step>0&&<button type="button" className="text-button" disabled={busy} onClick={()=>move(step-1)}>{t('Tilbake')}</button>}
 </details>;
}
