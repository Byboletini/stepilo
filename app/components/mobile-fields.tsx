'use client';
import {useState,useRef} from 'react';
import type {MobileField} from '@/lib/mobile-form';
import type {PortalSession} from '@/lib/model';
import {readApiJson} from '@/lib/client-response';
import {useI18n} from './i18n';

type Snapshot={fields:MobileField[];signature:string};
async function pdf(file:File){
 if(file.size>3000000||!file.size)throw Error('Velg en PDF på maks 3 MB.');
 const bytes=new Uint8Array(await file.arrayBuffer());
 let raw='';for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.slice(i,i+8192));
 if(!raw.startsWith('%PDF-'))throw Error('Velg en gyldig PDF.');
 return {name:file.name.replace(/[^-\w. ()\p{L}]/gu,'_'),data:btoa(raw)};
}
export default function MobileFields({session,onEdit}:{session:PortalSession;onEdit?:(active:boolean)=>void}){
 const {t}=useI18n();
 const [snapshot,setSnapshot]=useState<Snapshot>(),[values,setValues]=useState<Record<number,string|File>>({});
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const running=useRef(false);
 const docs=session.documents.filter(d=>d.mime==='application/pdf');
 const set=(index:number,value:string|File)=>setValues(prev=>({...prev,[index]:value}));
 const changes=snapshot?.fields.filter(f=>!!values[f.index])||[];
 async function run(save:boolean){
  if(running.current||save&&!changes.length)return;
  running.current=true;onEdit?.(true);setBusy(true);setNotice('');setError('');
  try{
   const edits=[];
   if(save)for(const {index,type} of changes){
    const value=values[index];
    edits.push(typeof value!=='string'?{index,file:await pdf(value)}:type==='file'?{index,documentId:value}:{index,text:value});
   }
   const data=await readApiJson<Snapshot&{count?:number}>(await fetch('/api/portal/fields',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:session.id,consent:save?true:undefined,signature:save?snapshot?.signature:undefined,edits})}),'Kunne ikke åpne feltene.');
   if(save){
    if(data.count!==edits.length)throw Error('Kontroller feltene i portalen før du fortsetter.');
    setNotice('Feltene er oppdatert i portaløkten. Kontroller vedleggene før du sender.');setSnapshot(undefined);onEdit?.(false);
   }else{
    if(!data.fields?.length)throw Error('Ingen felt funnet.');
    setSnapshot(data);
   }
   setValues({});
  }catch(e){if(!snapshot)onEdit?.(false);setError((e as Error).message);}
  finally{running.current=false;setBusy(false);}
 }
 return <div className="mobile-fields">
  {!snapshot&&<button type="button" className="button primary" disabled={busy} onClick={()=>run(false)}>{t(busy?'Henter felt …':'Skriv og legg ved filer her')}</button>}
  {snapshot&&<fieldset disabled={busy}><legend>{t('Fyll ut i Hirlo')}</legend>
   <p>{t('Tomme felt beholder det som står i portalen. Velg bare det du vil endre.')}</p>
   {[...snapshot.fields].sort((a,b)=>Number(a.filled)-Number(b.filled)||Number(b.required)-Number(a.required)).map(({index,label,type,options,filled,required})=>{
    const value=values[index];
    const props={value:typeof value==='string'?value:'',onChange:(e:React.ChangeEvent<HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement>)=>set(index,e.target.value)};
    return <div key={index}><label className="field"><span>{label}{required&&!label.includes('*')?' *':''}{filled?' · '+t('Allerede fylt ut'):''}</span>
     {type==='file'?<input key={typeof value==='string'&&value?value:'local'} type="file" accept=".pdf,application/pdf" onChange={e=>set(index,e.target.files?.[0]||'')}/>:
      options?<select {...props}><option value="">{t('Velg svar')}</option>{options.map(o=><option key={o}>{o}</option>)}</select>:
      type==='textarea'?<textarea rows={4} maxLength={16000} {...props}/>:<input type={type} maxLength={16000} {...props}/>}
    </label>
    {type==='file'&&<><small>{t('PDF, maks 3 MB totalt')}</small>{docs.length>0&&<select aria-label={label+' – '+t('Søknadsdokumenter')} {...props}>
     <option value="">{t('Eller velg fra søknaden')}</option>{docs.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}
    </select>}</>}
    </div>;
   })}
   <small>{t('Valgte opplysninger og vedlegg deles med {0}. Søknaden sendes ikke.',new URL(session.target).hostname)}</small>
   <button type="button" className="button primary" disabled={!changes.length} onClick={()=>run(true)}>{t(busy?'Overfører …':'Overfør til skjemaet')}</button>
   <button type="button" className="text-button" onClick={()=>{setSnapshot(undefined);onEdit?.(false);setValues({});setError('');}}>{t('Avbryt')}</button>
  </fieldset>}
  {error&&docs.length>0&&<div className="mobile-docs">{docs.map(d=><a href={'/api/documents/'+d.id} key={d.id} target="_blank" rel="noopener noreferrer">{d.name}</a>)}</div>}
  {notice&&<p role="status">{t(notice)}</p>}{error&&<p role="alert">{t(error)}</p>}
 </div>;
}
