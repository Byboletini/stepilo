'use client';
import {useState} from 'react';
import {ArrowDown,ArrowRight,Monitor,Smartphone,CheckCircle2} from 'lucide-react';
import {useI18n} from './i18n';
import {InstallApp,useAppInstall} from './app-install';
import {installGuides,type InstallPlatform} from '@/lib/app-install';

export default function InstallPage({signedIn}:{signedIn:boolean}){
 const i18n=useI18n(),install=useAppInstall();
 const [selected,setSelected]=useState<InstallPlatform|null>(null);
 const platform=selected??install?.platform??'desktop';
 const guide=installGuides[platform];
 const preview=i18n.locale==='nb'?'/images/hirlo-workspace-preview.webp':`/images/hirlo-workspace-preview-${i18n.locale}.webp`;
 return <div className="download-page">
  <section className="download-hero" aria-labelledby="download-title">
   <div className="download-intro">
    <span className="eyebrow">{i18n.t('HIRLO-APPEN')}</span>
    <h1 id="download-title">{i18n.t('Jobbsøkingen din. Ett trykk unna.')}</h1>
    <p>{i18n.t('Installer Hirlo på PC, Mac eller mobil. Eget appikon, eget vindu og den samme kontoen du bruker på nettsiden.')}</p>
    <div className="download-actions">
     {install?.installed?<span className="download-installed" role="status"><CheckCircle2 size={20}/>{i18n.t('Appen er installert')}</span>:install?.canPrompt&&!install.embedded?<InstallApp variant="primary"/>:<a className="button primary" href="#install-guide">{i18n.t('Vis installasjonstrinnene')}<ArrowDown size={17}/></a>}
     <a className="button secondary" href={signedIn?'/':'/login'}>{i18n.t(install?.installed?'Åpne Hirlo':'Bruk i nettleseren')}<ArrowRight size={17}/></a>
    </div>
    <p className="download-caption">{i18n.t(install?.installed?'Åpne Hirlo fra appikonet på enheten din.':'Installeres fra nettleseren. Du trenger ikke en appbutikk.')}</p>
   </div>
   <figure className="download-preview">
    <div className="download-app-identity"><img src="/icons/app-192.png?v=orbit" width="64" height="64" alt=""/><div><strong>Hirlo</strong><span>{i18n.t('Din jobbsøking, samlet.')}</span></div><Monitor size={23}/><Smartphone size={21}/></div>
    <img className="download-product-image" src={preview} alt={i18n.t('Eksempel fra arbeidsområdet med en testprofil.')} width="1280" height="720"/>
    <figcaption>{i18n.t('Samme konto. Samme CV. Samme søknader.')}</figcaption>
   </figure>
  </section>
  <section className="download-guide" id="install-guide" aria-labelledby="install-guide-title">
   <div className="download-guide-intro"><span className="eyebrow">{i18n.t('KOM I GANG PÅ ENHETEN DIN')}</span><h2 id="install-guide-title">{i18n.t('Velg enhet. Følg trinnene.')}</h2><p>{i18n.t('Vi har valgt veiledningen for denne enheten. Du kan også se hvordan du installerer på andre enheter.')}</p></div>
   <div className="download-guide-card">
    {install?.embedded&&<p className="inline-note">{i18n.t('Åpne Hirlo i en egen nettleserfane for å installere. ')}<a href="/download" target="_blank" rel="noopener noreferrer">{i18n.t('Åpne Hirlo ↗')}</a></p>}
    <div className="install-devices" role="group" aria-label={i18n.t('Velg enheten din')}>{Object.entries(installGuides).map(([key,g])=><button key={key} type="button" className={platform===key?'active':''} aria-pressed={platform===key} onClick={()=>setSelected(key as InstallPlatform)}>{key==='ios'||key==='android'?<Smartphone size={17}/>:<Monitor size={17}/>} {i18n.t(g.label)}</button>)}</div>
    <h3>{i18n.t(guide.title)}</h3>
    <ol className="install-steps">{guide.steps.map(step=><li key={step}>{i18n.t(step)}</li>)}</ol>
    <p className="download-guide-note">{i18n.t('Menynavn kan variere med nettleseren. Du kan bli bedt om å logge inn igjen i appen. Bruk den samme Hirlo-kontoen.')}</p>
   </div>
  </section>
  <p className="download-connection-note">{i18n.t('Jobbsøk og innsending krever internett. Varsler er valgfritt og aktiveres på hver enhet.')}</p>
 </div>;
}
