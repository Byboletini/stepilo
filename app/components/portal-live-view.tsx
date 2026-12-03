'use client';
import {useI18n} from './i18n';
import {ArrowUpRight} from 'lucide-react';

export type PortalLiveLink={liveUrl?:string;liveMode?:'tab'|'embedded'};

export function PortalLiveView({liveUrl,liveMode}:PortalLiveLink){
 const i18n=useI18n();
 if(!liveUrl)return null;
 const label=i18n.t('Åpne skjemaet i portalvinduet');
 if(liveMode==='tab')return <a className="button secondary" href={liveUrl} target="_blank" rel="noopener noreferrer">{label}<ArrowUpRight size={16}/></a>;
 return <iframe className="portal-live-view" src={liveUrl} title={label} sandbox="allow-same-origin allow-scripts" allow="clipboard-read; clipboard-write" referrerPolicy="no-referrer"/>;
}
