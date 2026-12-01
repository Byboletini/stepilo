import clarityMessages from './i18n/clarity.json';
import installMessages from './i18n/install.json';
import orbitMessages from './i18n/orbit.json';
import authMessages from './i18n/auth.json';
import en from './i18n/en.json';
import cvImportMessages from './i18n/cv-import.json';
import matchMessages from './i18n/match.json';
import de from './i18n/de.json';
import fr from './i18n/fr.json';
import es from './i18n/es.json';
import sq from './i18n/sq.json';
import supplement from './i18n/supplement.json';
import countries from './i18n/countries.json';
import months from './i18n/months.json';

export const locales = ['nb', 'en', 'de', 'fr', 'es', 'sq'] as const;
export type Locale = typeof locales[number];
export const languageNames: Record<Locale, string> = {nb:'Norsk', en:'English', de:'Deutsch', fr:'Français', es:'Español', sq:'Shqip'};
export const dateLocales: Record<Locale, string> = {nb:'nb-NO', en:'en-GB', de:'de-DE', fr:'fr-FR', es:'es-ES', sq:'sq-AL'};
export function isLocale(value: unknown): value is Locale { return typeof value === 'string' && locales.includes(value as Locale); }
export function normalizeLocale(value: string | null | undefined): Locale | null {
  const code=value?.toLowerCase().split(/[-_]/)[0];
  return code==='no'||code==='nn'?'nb':isLocale(code)?code:null;
}
const baseCatalogues: Record<Exclude<Locale,'nb'>,Record<string,string>> = {en,de,fr,es,sq};
// Normalize catalogue types before merging; language-specific JSON unions otherwise
// multiply across spreads and make the compiler allocate excessive memory.
const messagesFor=(messages:Record<string,Record<string,string>>,locale:string):Record<string,string>=>messages[locale]||{};
const catalogues: Partial<Record<Locale, Record<string,string>>> = Object.fromEntries(
  Object.entries(baseCatalogues).map(([locale,messages])=>[locale,{
    ...messages,
    ...messagesFor(clarityMessages,locale),
    ...messagesFor(installMessages,locale),
    ...messagesFor(orbitMessages,locale),
    ...messagesFor(authMessages,locale),
    ...messagesFor(cvImportMessages,locale),
    ...Object.fromEntries(Object.entries(messagesFor(supplement,locale)).map(([key,value])=>[key.trim(),value])),
  }])
);
const patterns=Object.keys(en).concat(Object.keys(supplement.en)).filter(key=>/\{\d+\}/.test(key)).map(key=>{const indices:number[]=[];const escaped=key.trim().split(/(\{\d+\})/).map(part=>{const match=part.match(/^\{(\d+)\}$/);if(match){indices.push(Number(match[1]));return '(.+?)';}return part.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');}).join('');return {key:key.trim(),indices,pattern:new RegExp('^'+escaped+'$')};});
export function translate(locale: Locale, text: string | null | undefined, ...values: unknown[]): string {
  if(!text)return '';
  // Saved system messages may predate the rename. Keep their translations usable.
  text=text.replace(/\b(?:Jobelai|GetHired|Stepilo)\b/g,'Hirlo').replace(/\b(?:JOBELAI|STEPILO)\b/g,'HIRLO');
  const key=text.trim();
  let result=(locale!=='nb'?(matchMessages[locale] as Record<string,string>)[key]:undefined) ?? catalogues[locale]?.[key] ?? key;
  if(locale!=='nb'&&result===key&&!values.length){for(const {key:template,indices,pattern} of patterns){const match=key.match(pattern);if(match&&catalogues[locale]?.[template]){result=catalogues[locale]![template];indices.forEach((index,position)=>values[index]=match[position+1]);break;}}}
  const translated=result.replace(/\{(\d+)\}/g, (match,index) => Number(index)<values.length ? String(values[Number(index)] ?? '') : match);
  return text.slice(0,text.indexOf(key)) + translated + text.slice(text.indexOf(key)+key.length);
}
export function countryName(locale: Locale, code: string, fallback=code): string {
  const saved=(countries[locale] as Record<string,string>)[code];if(saved)return saved;
  try { return new Intl.DisplayNames([dateLocales[locale]], {type:'region'}).of(code) || fallback; } catch { return fallback; }
}
export function formatDate(locale:Locale,date:Date|string,options:Intl.DateTimeFormatOptions):string {
  const value=typeof date==='string'?new Date(date):date;
  if(Intl.DateTimeFormat.supportedLocalesOf([dateLocales[locale]]).length)return new Intl.DateTimeFormat(dateLocales[locale],options).format(value);
  // Some browsers omit Albanian ICU data. Keep month names localized there too.
  return new Intl.DateTimeFormat('en-GB',options).formatToParts(value).map(part=>part.type==='month'?(months[locale] as Record<string,string>)[part.value]||part.value:part.value).join('');
}
export function outputLanguage(locale: Locale): string {
  return {nb:'Write all output in Norwegian Bokmål.',en:'Write all output in English.',de:'Write all output in German.',fr:'Write all output in French.',es:'Write all output in Spanish.',sq:'Write all output in Albanian.'}[locale];
}
