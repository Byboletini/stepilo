'use client';
import Workspace from './workspace';
import {AppInstallProvider} from './components/app-install';
import {I18nProvider} from './components/i18n';
import type {Locale} from '@/lib/i18n';
export default function ClientApp({user,admin=false,signInUrl,locale,hasSavedLocale,reviewJobId}:{user:{name:string;email:string}|null;admin?:boolean;signInUrl:string;locale:Locale;hasSavedLocale:boolean;reviewJobId?:string}){
 return <I18nProvider initialLocale={locale} hasSavedLocale={hasSavedLocale}><AppInstallProvider><Workspace user={user} admin={admin} signInUrl={signInUrl} reviewJobId={reviewJobId}/></AppInstallProvider></I18nProvider>;
}
