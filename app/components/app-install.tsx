'use client';

import {useEffect, type ReactNode} from 'react';
import {Download} from 'lucide-react';
import {useI18n} from './i18n';

export function AppInstallProvider({children}:{children:ReactNode}) {
 useEffect(()=>{
  if ('serviceWorker' in navigator && window.isSecureContext && window.self===window.top) {
   void navigator.serviceWorker.register('/sw.js',{scope:'/',updateViaCache:'none'}).catch(()=>{});
  }
 },[]);
 return children;
}

export function InstallApp({variant}:{variant:'nav'|'card'}) {
 const i18n=useI18n();
 const label=i18n.t('Last ned Hirlo');
 if (variant==='nav') return <a className="nav-item" href="/download"><Download size={17}/><span>{label}</span></a>;
 return <section className="panel install-card">
  <img src="/icons/app-192.png?v=orbit" width="48" height="48" alt=""/>
  <div><h2>{i18n.t('Hirlo-apper')}</h2><p>{i18n.t('Se tilgjengelighet for Mac, Windows og iPhone.')}</p></div>
  <a className="button secondary" href="/download"><Download size={17}/>{label}</a>
 </section>;
}
