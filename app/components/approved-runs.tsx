'use client';
import {useEffect,useState} from 'react';
import {Clock3,FileText,LoaderCircle,ShieldCheck,RefreshCw} from 'lucide-react';
import {DocumentPreview} from './documents-vault';
import {approvedStatesFromRuns} from '@/lib/application-progress';
import {missingJobLanguages} from '@/lib/language-skills';
import type {Profile,Job,Application,SavedDocument} from '@/lib/model';
import type {ApprovedRun,ApprovedItemState} from '@/lib/approved-run-model';

type Inventory={available:boolean;enabled:boolean;runs:ApprovedRun[]};
const stateLabel={preview:'Klar til gjennomgang',queued:'Venter på bakgrunnskjøring',running:'Behandles i bakgrunnen',completed:'Kjøringen er avsluttet',cancelled:'Avbrutt',expired:'Utløpt'};
const itemLabel={queued:'Venter',processing:'Behandles',submitted:'Mottak bekreftet',blocked:'Trenger gjennomgang',unknown:'Mottak må avklares',skipped:'Hoppet over'};

export default function ApprovedRunsPanel({profile,jobs,applications,unavailableJobIds,onOpen,onDocuments,onStatus,onStatusError}:{profile:Profile;jobs:Job[];applications:Application[];unavailableJobIds:string[];onOpen:(job:Job)=>void;onDocuments:(documents:SavedDocument[])=>void;onStatus?:(value:Record<string,ApprovedItemState>,available?:boolean)=>void;onStatusError?:()=>void}){
 const [inventory,setInventory]=useState<Inventory|null>(null),[selected,setSelected]=useState<string[]>([]),[delay,setDelay]=useState('0'),[ack,setAck]=useState(false),[consent,setConsent]=useState(false),[noticeConsent,setNoticeConsent]=useState(false),[preview,setPreview]=useState<ApprovedRun|null>(null),[document,setDocument]=useState<SavedDocument|null>(null),[busy,setBusy]=useState(''),[error,setError]=useState('');
 const zone=profile.onboarding?.timeZone||'Europe/Oslo';
 const date=(value:string)=>new Intl.DateTimeFormat('nb-NO',{dateStyle:'medium',timeStyle:'short',timeZone:zone}).format(new Date(value));
 async function api<T>(body?:unknown):Promise<T>{const response=await fetch('/api/approved-runs',{credentials:'same-origin',...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});const result=await response.json() as T&{error?:string};if(!response.ok)throw Error(result.error||'Køen kunne ikke oppdateres.');return result;}
 async function refresh(){const result=await api<Inventory>();setInventory(result);return result;}
 useEffect(()=>{let live=true;api<Inventory>().then(value=>{if(live)setInventory(value);}).catch(e=>{if(live){setError(e.message);onStatusError?.();}});return()=>{live=false;};},[onStatusError]);
 useEffect(()=>{if(inventory&&onStatus)onStatus(approvedStatesFromRuns(inventory.runs),inventory.available);},[inventory,onStatus]);
 useEffect(()=>{if(!inventory?.runs.some(r=>['queued','running'].includes(r.state)))return;const timer=setInterval(()=>{if(globalThis.document.visibilityState==='visible')void refresh().catch(()=>{});},15000);return()=>clearInterval(timer);},[inventory]);
 useEffect(()=>{setPreview(null);setConsent(false);setNoticeConsent(false);},[selected,ack,delay,profile]);
 const candidates=jobs.filter(job=>applications.some(a=>a.jobId===job.id)&&!unavailableJobIds.includes(job.id)&&!missingJobLanguages(profile,job.content).length&&(job.match?.score||0)>20&&(job.match?.score||0)>=profile.preferences.minMatchScore&&(!job.expires||Date.parse(job.expires)>Date.now()));
 const active=inventory?.runs.find(r=>['queued','running'].includes(r.state));
 async function prepare(){setBusy('preview');setError('');setConsent(false);try{const result=await api<{run:ApprovedRun}>({action:'preview',jobs:selected.map(jobId=>({jobId,acknowledgeUnknownSponsorship:ack})),runAt:new Date(Date.now()+Number(delay)*60000).toISOString()});setPreview(result.run);onDocuments(result.run.items.flatMap(i=>i.documents));await refresh();}catch(e){setError((e as Error).message);}finally{setBusy('');}}
 async function approve(){if(!preview||!consent)return;setBusy('approve');setError('');try{await api({action:'approve',id:preview.id,hash:preview.hash,confirm:true,noticeConsent});setPreview(null);setConsent(false);setNoticeConsent(false);setSelected([]);await refresh();}catch(e){setError((e as Error).message);}finally{setBusy('');}}
 async function retry(run:ApprovedRun){setBusy('retry');setError('');try{await api({action:'retry',id:run.id,hash:run.hash,confirm:true});await refresh();}catch(e){setError((e as Error).message);}finally{setBusy('');}}
 async function cancel(run:ApprovedRun){setBusy('cancel');setError('');try{await api({action:'cancel',id:run.id});await refresh();}catch(e){setError((e as Error).message);}finally{setBusy('');}}
 if(inventory&&!inventory.available)return null;
 return <section className="panel form-panel approved-runs" aria-labelledby="approved-runs-title">
  <div className="section-heading"><h2 id="approved-runs-title"><Clock3 size={20}/>Søknader i bakgrunnen</h2><button className="text-button" disabled={!!busy} onClick={()=>void refresh().catch(e=>setError(e.message))}><RefreshCw size={15}/>Oppdater</button></div>
  <p>Velg opptil tre søknader. Kontroller CV, brev og mottakere én gang, så kan Hirlo behandle akkurat disse pakkene etter valgt tidspunkt.</p>
  <p className="small muted">Køen kontrolleres hvert femte minutt. Nye vilkår, ukjente svar og sikkerhetskontroller stanser den enkelte søknaden. Et uklart mottak forsøkes ikke igjen automatisk.</p>
  {!active&&<>
   <fieldset className="approved-run-choices"><legend>Søknader over matchgrensen</legend>
    {candidates.length?candidates.map(job=><div className="approved-run-choice" key={job.id}><label className="check-field"><input type="checkbox" checked={selected.includes(job.id)} disabled={!selected.includes(job.id)&&selected.length>=3||!!busy} onChange={e=>setSelected(ids=>e.target.checked?[...ids,job.id]:ids.filter(id=>id!==job.id))}/><span><strong>{job.title}</strong><br/>{job.company} · {job.location} · {job.match?.score}/100</span></label><button className="text-button" onClick={()=>onOpen(job)}>Les utkast</button></div>):<p className="muted">Lagre et søknadsutkast til en aktuell stilling først. Matchscore må være over 20 og minst lik grensen i profilen.</p>}
   </fieldset>
   <label className="field"><span>Når skal køen starte?</span><select value={delay} onChange={e=>setDelay(e.target.value)}><option value="0">Så snart som mulig</option><option value="5">Om fem minutter</option><option value="15">Om femten minutter</option></select></label>
   <label className="check-field"><input type="checkbox" checked={ack} onChange={e=>setAck(e.target.checked)}/><span>For disse valgte stillingene kan søknaden sendes for å avklare sponsing når annonsen ikke oppgir dette. Søknaden må si tydelig at jeg trenger sponsing.</span></label>
   <button className="button secondary" disabled={!selected.length||!!busy} onClick={()=>void prepare()}>{busy==='preview'?<LoaderCircle className="spin" size={16}/>:<FileText size={16}/>}Klargjør valgte pakker</button>
  </>}
  {preview&&<div className="send-review"><h3>Dette skal deles</h3><p>{profile.name} · {profile.email} · {profile.phone} · {profile.location}</p><p>CV-en, søknadsbrevet og bekreftede profilsvar deles bare med mottakerne nedenfor. Start {date(preview.runAt)}. Tillatelsen utløper {date(preview.expiresAt)}.</p>
   {preview.items.map(item=><div className="approved-run-packet" key={item.jobId}><strong>{item.title}</strong><p>{item.company} · {new URL(item.target).hostname}</p>{item.privacyNotice&&<p><a href={item.privacyNotice.url} target="_blank" rel="noopener noreferrer">Personvernmelding for denne søknaden</a></p>}<div className="button-row wrap">{item.documents.map(doc=><button className="button secondary compact" key={doc.id} onClick={()=>setDocument(doc)}>{doc.kind==='cv'?'Les CV':'Les søknad'}</button>)}</div>{item.answers?.length?<dl>{item.answers.map((answer,index)=><div key={index}><dt>{answer.label}</dt><dd>{answer.value}</dd></div>)}</dl>:null}</div>)}
   {preview.items.some(item=>item.privacyNotice)&&<><p className="small muted">Personvernmeldingen brukes fra en gjennomgått dokumentversjon. Den gjennomgangen gjelder til {date(preview.items.find(item=>item.privacyNotice?.expiresAt)?.privacyNotice?.expiresAt||preview.expiresAt)}. En endret lenke eller utløpt gjennomgang stanser sendingen.</p><label className="check-field"><input type="checkbox" checked={noticeConsent} onChange={e=>setNoticeConsent(e.target.checked)}/><span>Jeg har gjennomgått de lenkede personvernmeldingene for disse søknadene. Ekstra samtykke til fremtidig rekruttering gis ikke automatisk, og kjønn holdes privat.</span></label></>}
   <label className="check-field"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/><span>Jeg har kontrollert pakkene og godkjenner at Hirlo sender dem til de navngitte arbeidsgiverne, uten flere godkjenninger for disse søknadene. Nye vilkår eller ubesvarte spørsmål må fortsatt gjennomgås.</span></label>
   <button className="button primary" disabled={!consent||preview.items.some(item=>item.privacyNotice)&&!noticeConsent||!!busy||!inventory?.enabled} onClick={()=>void approve()}><ShieldCheck size={16}/>{busy==='approve'?'Lagrer …':'Godkjenn og start køen'}</button>
   {!inventory?.enabled&&<p className="small muted">Bakgrunnskøen venter på aktivering. Pakkene dine er lagret privat.</p>}
  </div>}
  {(inventory?.runs||[]).filter(r=>r.state!=='preview').slice(0,5).map(run=><div className="approved-run-history" key={run.id}><h3>{stateLabel[run.state]}</h3><p>{date(run.runAt)} · {run.items.filter(i=>i.state==='submitted').length} av {run.items.length} mottak bekreftet</p>{run.items.map(item=><div key={item.jobId}><strong>{item.company}: {item.title}</strong><p>{run.state==='cancelled'&&item.state==='queued'?'Avbrutt før sending':run.state==='expired'&&item.state==='queued'?'Utløpt før sending':itemLabel[item.state]}{item.receipt?.reference?' · referanse '+item.receipt.reference:item.receipt?.evidence?' · '+item.receipt.evidence:''}</p>{item.message&&<p className="small muted">{item.message}</p>}</div>)}{run.state==='completed'&&run.items.some(item=>item.state==='blocked'&&!item.attemptedAt)&&<button className="button secondary" disabled={!!busy||!!active} onClick={()=>void retry(run)}>Prøv blokkerte pakker igjen</button>}{['queued','running'].includes(run.state)&&<button className="button secondary" disabled={!!busy} onClick={()=>void cancel(run)}>Avbryt resterende søknader</button>}</div>)}
  {error&&<p className="inline-note search-error" role="alert">{error}</p>}
  {document&&<DocumentPreview document={document} onClose={()=>setDocument(null)}/>}
 </section>;
}
