'use client';
import {useI18n} from './i18n';
import {ArrowUpRight} from 'lucide-react';

export type PortalLiveLink={liveUrl?:string;liveMode?:'tab'|'embedded'};

export function PortalLiveView({liveUrl,liveMode,employerUrl}:PortalLiveLink&{employerUrl?:string}){
 const i18n=useI18n();
 let link:URL|undefined;
 try{if(employerUrl)link=new URL(employerUrl);}catch{ /* Keep the existing session available. */ }
 const local=link?.protocol==='https:'&&!link.username&&!link.password&&<div className="portal-local">
  <a className="button secondary compact" href={link.href} target="_blank" rel="noopener noreferrer">{i18n.t('Åpne hos arbeidsgiveren')}<ArrowUpRight size={16}/></a>
  <small>{i18n.t('Bruk mobilens tastatur hos {0}. Dette åpner et eget skjema uten utfyllingen fra portalvinduet.',link.hostname)}</small>
 </div>;
 if(!liveUrl)return local||null;
 const label=i18n.t('Åpne skjemaet i portalvinduet');
 if(liveMode==='tab')return <><a className="button secondary" href={liveUrl} target="_blank" rel="noopener noreferrer">{label}<ArrowUpRight size={16}/></a>{local}</>;
 return <>{local}<iframe className="portal-live-view" src={liveUrl} title={label} sandbox="allow-same-origin allow-scripts" allow="clipboard-read; clipboard-write" referrerPolicy="no-referrer"/></>;
}
