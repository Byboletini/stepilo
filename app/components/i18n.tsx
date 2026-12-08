'use client';
import {createContext,useContext,useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {Globe2} from 'lucide-react';
import {countryName,dateLocales,formatDate,isLocale,languageNames,locales,normalizeLocale,translate,type Locale} from '@/lib/i18n';

const storageKey='jobelai-language';
type I18n={locale:Locale;dateLocale:string;date:(value:Date|string,options:Intl.DateTimeFormatOptions)=>string;setLocale:(locale:Locale)=>void;restoreLocale:(locale:Locale)=>void;t:(text:string|null|undefined,...values:unknown[])=>string;country:(code:string,fallback?:string)=>string;countries:(codes:string[])=>string};
const selection=(locale:Locale,codes:string[])=>codes.length===50?translate(locale,'Hele Europa'):codes.map(code=>countryName(locale,code)).join(', ');
const Context=createContext<I18n>({locale:'nb',dateLocale:dateLocales.nb,date:(value,options)=>formatDate('nb',value,options),setLocale:()=>{},restoreLocale:()=>{},t:(text,...values)=>translate('nb',text,...values),country:(code,fallback)=>countryName('nb',code,fallback),countries:codes=>selection('nb',codes)});
export function I18nProvider({children,initialLocale='nb',hasSavedLocale=false}:{children:ReactNode;initialLocale?:Locale;hasSavedLocale?:boolean}) {
  const [locale,updateLocale]=useState<Locale>(initialLocale);
  const explicit=useRef(hasSavedLocale);
  useEffect(()=>{if(hasSavedLocale)return;try{const saved=window.localStorage.getItem(storageKey);if(isLocale(saved)){updateLocale(saved);return;}}catch{}const detected=normalizeLocale(navigator.languages?.[0]||navigator.language);if(detected)updateLocale(detected);},[hasSavedLocale]);
  useEffect(()=>{document.documentElement.lang=locale;document.title=translate(locale,'Hirlo – Hele jobbsøkingen på ett sted');try{window.localStorage.setItem(storageKey,locale);}catch{}try{document.cookie=`jobelai_language=${locale}; Path=/; Max-Age=31536000; SameSite=Lax${window.location.protocol==='https:'?'; Secure':''}`;}catch{}document.querySelector('link[rel="manifest"]')?.setAttribute('href','/api/manifest?lang='+locale);document.querySelector('meta[name="description"]')?.setAttribute('content',translate(locale,'Samle stillinger, CV-er og søknader. Skriv søknadsbrev med AI og send med ett klikk på støttede skjemaer.'));navigator.serviceWorker?.controller?.postMessage({type:'JOBELAI_LOCALE',locale});},[locale]);
  const value=useMemo<I18n>(()=>({locale,dateLocale:dateLocales[locale],date:(value,options)=>formatDate(locale,value,options),setLocale:value=>{explicit.current=true;updateLocale(value);},restoreLocale:value=>{if(!explicit.current)updateLocale(value);},t:(text,...values)=>translate(locale,text,...values),country:(code,fallback)=>countryName(locale,code,fallback),countries:codes=>selection(locale,codes)}),[locale]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function useI18n(){return useContext(Context);}
export function LanguageSelector({signedIn=false,onChange}:{signedIn?:boolean;onChange?:(locale:Locale)=>void}) {
  const i18n=useI18n();
  function change(value:string){if(!isLocale(value))return;i18n.setLocale(value);onChange?.(value);if(signedIn)void fetch('/api/settings/language',{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({language:value})}).catch(()=>{});}
  return <label className="language-selector"><Globe2 size={16} aria-hidden="true"/><span className="sr-only">{i18n.t('Appspråk')}</span><select aria-label={i18n.t('Velg språk')} value={i18n.locale} onChange={event=>change(event.target.value)}>{locales.map(locale=><option key={locale} value={locale} lang={locale}>{languageNames[locale]}</option>)}</select></label>;
}
