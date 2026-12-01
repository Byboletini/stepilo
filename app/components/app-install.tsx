'use client';
import {useI18n} from '@/app/components/i18n';
import {createContext,useContext,useEffect,useRef,useState,type ReactNode} from 'react';
import {Check,Download,Monitor,Smartphone,X,LoaderCircle} from 'lucide-react';
import {installGuides,installPlatform,type InstallPlatform} from '@/lib/app-install';
type InstallPrompt=Event&{prompt:()=>Promise<unknown>;userChoice:Promise<{outcome:'accepted'|'dismissed'}>};
type InstallContext={installed:boolean;busy:boolean;canPrompt:boolean;platform:InstallPlatform;embedded:boolean;request:()=>void};
const Context=createContext<InstallContext|null>(null);
export function useAppInstall(){return useContext(Context);}
export function AppInstallProvider({children}:{children:ReactNode}){ const i18n=useI18n();
 const prompt=useRef<InstallPrompt|null>(null);const dialog=useRef<HTMLDialogElement>(null);
 const [canPrompt,setCanPrompt]=useState(false);const [installed,setInstalled]=useState(false);const [busy,setBusy]=useState(false);const [open,setOpen]=useState(false);const [platform,setPlatform]=useState<InstallPlatform>('desktop');const [embedded,setEmbedded]=useState(false);const [message,setMessage]=useState('');
 useEffect(()=>{
  setPlatform(installPlatform(navigator.userAgent,navigator.maxTouchPoints));setEmbedded(window.self!==window.top);
  const media=window.matchMedia?.('(display-mode: standalone)');const check=()=>setInstalled(media?.matches||!!(navigator as Navigator&{standalone?:boolean}).standalone);check();media?.addEventListener?.('change',check);
  const ready=(event:Event)=>{event.preventDefault();prompt.current=event as InstallPrompt;setCanPrompt(true);};
  const done=()=>{setInstalled(true);prompt.current=null;setCanPrompt(false);setMessage('Hirlo er installert. Åpne appen fra det nye ikonet.');};
  window.addEventListener('beforeinstallprompt',ready);window.addEventListener('appinstalled',done);
  // Install support is independent of notification permission. No personal data is cached.
  if('serviceWorker' in navigator&&window.isSecureContext&&window.self===window.top)void navigator.serviceWorker.register('/sw.js',{scope:'/',updateViaCache:'none'}).catch(()=>{});
  return()=>{media?.removeEventListener?.('change',check);window.removeEventListener('beforeinstallprompt',ready);window.removeEventListener('appinstalled',done);};
 },[]);
 useEffect(()=>{if(open)dialog.current?.showModal();},[open]);
 async function install(){
  if(busy)return;const event=prompt.current;if(!event){setOpen(true);return;}
  prompt.current=null;setCanPrompt(false);setBusy(true);
  try{await event.prompt();const result=await event.userChoice;setMessage(result.outcome==='accepted'?"Installeringen er godkjent. Følg nettleserens beskjed og åpne Hirlo fra appikonet.":"Du kan installere senere. Hirlo fungerer fortsatt i nettleseren.");setOpen(true);}catch{setMessage('Nettleseren kunne ikke starte installasjonen. Bruk veiledningen nedenfor.');setOpen(true);}finally{setBusy(false);}
 }
 const guide=installGuides[platform];
 return <Context.Provider value={{installed,busy,canPrompt,platform,embedded,request:()=>{setMessage('');void install();}}}>{children}{open&&<dialog className="install-dialog" ref={dialog} onCancel={e=>{e.preventDefault();setOpen(false);}} aria-labelledby="install-title"><header className="install-heading"><img src="/icons/app-192.png?v=orbit" alt="" width="52" height="52"/><div><span className="eyebrow">{i18n.t("HIRLO, DER DU ER")}</span><h2 id="install-title">{installed?i18n.t("Hirlo er installert"):i18n.t("Nettside og app. Samme Hirlo.")}</h2></div><button className="icon-button" aria-label={i18n.t("Lukk installasjonsveiledning")} onClick={()=>setOpen(false)}><X size={20}/></button></header><p>{i18n.t("Få eget appikon og åpne Hirlo i et eget vindu på PC eller mobil. Du bruker samme konto, CV og søknader på nettsiden og i appen.")}</p>{message&&<p className="inline-note" role="status">{i18n.t(message)}</p>}{embedded&&<p className="inline-note">{i18n.t("Åpne Hirlo i en egen nettleserfane for å installere. ")}<a href="/download" target="_blank" rel="noopener noreferrer">{i18n.t("Åpne Hirlo ↗")}</a></p>}
 {!installed&&<><div className="install-devices" role="group" aria-label={i18n.t("Velg enheten din")}>{Object.entries(installGuides).map(([key,g])=><button key={key} className={platform===key?'active':''} aria-pressed={platform===key} onClick={()=>setPlatform(key as InstallPlatform)}>{key==='ios'||key==='android'?<Smartphone size={15}/>:<Monitor size={15}/>} {i18n.t(g.label)}</button>)}</div><h3>{i18n.t(guide.title)}</h3><ol className="install-steps">{guide.steps.map(step=><li key={i18n.t(step)}>{i18n.t(step)}</li>)}</ol>{canPrompt&&<button className="button primary" disabled={busy} onClick={()=>void install()}>{busy?<LoaderCircle className="spin" size={16}/>:<Download size={16}/>}{i18n.t("Installer på denne enheten")}</button>}<p className="small muted">{i18n.t("Installeres direkte fra nettleseren. Du trenger ikke App Store eller Google Play. Menynavn kan variere. Hvis installasjon ikke er tilgjengelig, kan du fortsatt bruke nettsiden.")}</p></>}
 <div className="install-footer"><p>{i18n.t("Jobbsøk og innsending krever internett. Varsler er valgfritt og aktiveres på hver enhet.")}</p><button className="button secondary" onClick={()=>setOpen(false)}>{installed?i18n.t("Ferdig"):i18n.t("Fortsett på nettsiden")}</button></div></dialog>}</Context.Provider>;
}
export function InstallApp({variant='compact'}:{variant?:'compact'|'nav'|'card'|'primary'}){ const i18n=useI18n();
 const context=useContext(Context);if(!context)return null;const {installed,busy,request}=context;
 const label=installed?i18n.t("Appen er installert"):i18n.t("Installer app");const icon=busy?<LoaderCircle className="spin" size={17}/>:installed?<Check size={17}/>:<Download size={17}/>;
 if(variant==='card')return <section className="panel install-card"><img src="/icons/app-192.png?v=orbit" width="48" height="48" alt=""/><div><h2>{installed?i18n.t("Hirlo er klar som app"):i18n.t("Ta Hirlo med deg.")}</h2><p>{installed?i18n.t("Bruk samme konto, CV og søknader på alle enhetene dine."):i18n.t("Bruk nettsiden, eller installer Hirlo på PC og mobil. Samme konto. Alt samlet.")}</p></div><button className="button secondary" disabled={installed||busy} onClick={request}>{icon}{label}</button></section>;
 return <button className={variant==='nav'?'nav-item':variant==='primary'?'button primary':'button secondary compact install-trigger'} disabled={installed||busy} onClick={request} aria-label={label}>{icon}<span>{i18n.t(label)}</span></button>;
}
