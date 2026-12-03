'use client';
import {useEffect,useState} from 'react';
import {useI18n} from './i18n';
import type {Job} from '@/lib/model';

type DesktopResult={outcome:'submitted'|'closed'|'refused';evidence?:string;url?:string};
type DesktopBridge={version:number;openPortal:(packet:unknown)=>Promise<DesktopResult>};
const bridge=()=>(typeof window==='undefined'?undefined:(window as unknown as {hirloDesktop?:DesktopBridge}).hirloDesktop);

// In the Hirlo desktop app the employer's form opens in a window on the
// candidate's own computer. Hirlo fills it in; the candidate presses send.
export default function DesktopPortalButton({job,onRecorded}:{job:Job;onRecorded:()=>void}){
 const i18n=useI18n();
 const [available,setAvailable]=useState(false);
 const [state,setState]=useState<'idle'|'opening'|'open'|'sent'|'closed'|'error'>('idle');
 const [error,setError]=useState('');
 useEffect(()=>{setAvailable(!!bridge()?.openPortal);},[]);
 if(!available)return null;
 async function start(){
  const desktop=bridge();if(!desktop)return;
  setState('opening');setError('');
  try{
   const response=await fetch('/api/portal/desktop',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jobId:job.id})});
   const packet=await response.json() as {error?:string};
   if(!response.ok)throw Error(packet.error||'Skjemaet kunne ikke klargjøres.');
   setState('open');
   const result=await desktop.openPortal(packet);
   if(result.outcome==='submitted'&&result.evidence){
    const receiptUrl=result.url?.startsWith('https://')&&result.url.length<=2000?result.url:'';
    const report=await fetch('/api/applications/report',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jobId:job.id,confirm:true,evidence:('Bekreftelsesside i Hirlo-appen: '+result.evidence).slice(0,2000),receiptUrl})});
    if(!report.ok)throw Error(((await report.json()) as {error?:string}).error||'Innsendingen kunne ikke registreres.');
    setState('sent');onRecorded();
   }else setState(result.outcome==='refused'?'error':'closed');
   if(result.outcome==='refused')setError('Hirlo-appen avviste skjemaadressen.');
  }catch(e){setState('error');setError(e instanceof Error?e.message:'Skjemaet kunne ikke åpnes.');}
 }
 return <div className="desktop-portal">
  <button className="button primary" disabled={state==='opening'||state==='open'} onClick={start}>{i18n.t(state==='open'?'Skjemaet er åpent i et eget vindu':'Fyll ut og send i Hirlo-appen')}</button>
  {state==='open'&&<p role="status">{i18n.t('Kontroller skjemaet, ta sikkerhetskontrollen og trykk send hos arbeidsgiveren. Hirlo registrerer innsendingen når bekreftelsen vises.')}</p>}
  {state==='sent'&&<p role="status">{i18n.t('Bekreftelsen ble vist. Søknaden er registrert som sendt av deg.')}</p>}
  {state==='closed'&&<p role="status">{i18n.t('Vinduet ble lukket uten bekreftelse. Har du sendt søknaden, registrer det nedenfor.')}</p>}
  {state==='error'&&<p role="alert">{i18n.t(error)}</p>}
 </div>;
}
