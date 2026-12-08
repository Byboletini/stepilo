'use client';

import {ArrowDownToLine, ArrowUpRight, Laptop, Monitor, Smartphone} from 'lucide-react';
import {useI18n} from './i18n';
import type {AppReleaseLinks} from '@/lib/app-releases';

const platforms = [
 {id:'mac', name:'Mac', detail:'macOS · DMG', action:'Last ned for Mac', Icon:Laptop},
 {id:'windows', name:'Windows', detail:'Windows · EXE', action:'Last ned for Windows', Icon:Monitor},
 {id:'iphone', name:'iPhone', detail:'iOS · App Store', action:'Åpne i App Store', Icon:Smartphone},
] as const;

export default function InstallPage({signedIn,releases={}}:{signedIn:boolean;releases?:AppReleaseLinks}) {
 const i18n=useI18n();
 const hasNativeRelease=platforms.some(({id})=>!!releases[id]);
 const webLink=<a className={'button native-download-web '+(hasNativeRelease?'secondary':'primary')} href={signedIn?'/':'/login'}>{i18n.t('Bruk i nettleseren')}<ArrowUpRight size={16}/></a>;
 return <div className="download-page native-download-page">
  <section className="native-download-intro" aria-labelledby="download-title">
   <img src="/icons/app-192.png?v=orbit" width="76" height="76" alt=""/>
   <h1 id="download-title">{i18n.t('Last ned Hirlo')}</h1>
   <p>{i18n.t('Bruk samme konto og se stillinger, CV-er og søknader på enhetene dine.')}</p>
  </section>
  {!hasNativeRelease&&webLink}
  <div className="native-download-options">
   {platforms.map(({id,name,detail,action,Icon})=>{
    const href=releases[id];
    return <section key={id} className="native-download-card" aria-labelledby={`download-${id}`}>
     <Icon size={23} aria-hidden/>
     <h2 id={`download-${id}`}>{name}</h2>
     <p>{detail}</p>
     {href
      ? <a className="button primary" href={href} download={id!=='iphone'||undefined}>
       {i18n.t(action)}{id==='iphone'?<ArrowUpRight size={16}/>:<ArrowDownToLine size={16}/>}
      </a>
      : <p className="native-download-status">{i18n.t(id==='iphone'?'Klargjøres for App Store':'Installasjonsfilen klargjøres')}</p>}
    </section>;
   })}
  </div>
  {hasNativeRelease&&webLink}
 </div>;
}
