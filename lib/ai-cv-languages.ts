// Include EU official languages and languages used across Europe. The free-text
// choice covers varieties and languages that do not have a listed entry.
export const europeanCvLanguages={
 nb:'Norwegian Bokmål',nn:'Norwegian Nynorsk',en:'English',da:'Danish',sv:'Swedish',fi:'Finnish',
 is:'Icelandic',fo:'Faroese',nl:'Dutch',de:'German',fr:'French',it:'Italian',es:'Spanish',
 pt:'Portuguese',el:'Greek',ga:'Irish',mt:'Maltese',pl:'Polish',cs:'Czech',sk:'Slovak',
 sl:'Slovenian',hr:'Croatian',hu:'Hungarian',ro:'Romanian',bg:'Bulgarian',et:'Estonian',
 lv:'Latvian',lt:'Lithuanian',be:'Belarusian',uk:'Ukrainian',ru:'Russian',sq:'Albanian',
 bs:'Bosnian',mk:'Macedonian','sr-Latn':'Serbian (Latin)','sr-Cyrl':'Serbian (Cyrillic)',
 'cnr-Latn':'Montenegrin (Latin)','cnr-Cyrl':'Montenegrin (Cyrillic)',tr:'Turkish',
 hy:'Armenian',ka:'Georgian',az:'Azerbaijani','kk-Cyrl':'Kazakh (Cyrillic)',
 rm:'Romansh',lb:'Luxembourgish',gsw:'Swiss German',li:'Limburgish',fy:'West Frisian',
 frr:'North Frisian',stq:'Saterland Frisian',nds:'Low German',sli:'Silesian German',
 hsb:'Upper Sorbian',dsb:'Lower Sorbian',szl:'Silesian',csb:'Kashubian',ltg:'Latgalian',
 ca:'Catalan',gl:'Galician',eu:'Basque',oc:'Occitan',ast:'Asturian',an:'Aragonese',
 br:'Breton',co:'Corsican',sc:'Sardinian',fur:'Friulian',lld:'Ladin',vec:'Venetian',
 nap:'Neapolitan',scn:'Sicilian',lij:'Ligurian',pms:'Piedmontese',wa:'Walloon',frp:'Arpitan',
 cy:'Welsh',gd:'Scottish Gaelic',sco:'Scots',gv:'Manx',kw:'Cornish',
 se:'Northern Sámi',smj:'Lule Sámi',sma:'Southern Sámi',smn:'Inari Sámi',sms:'Skolt Sámi',
 sje:'Pite Sámi',sju:'Ume Sámi',sjd:'Kildin Sámi',fkv:'Kven',fit:'Meänkieli',
 krl:'Karelian',vep:'Veps',vro:'Võro',liv:'Livonian',rue:'Rusyn',gag:'Gagauz',
 rup:'Aromanian',rom:'Romani',yi:'Yiddish',lad:'Ladino',he:'Hebrew',ar:'Arabic',
 'aii-Syrc':'Assyrian Neo-Aramaic (Syriac)','zgh-Tfng':'Standard Moroccan Amazigh (Tifinagh)',
 'crh-Latn':'Crimean Tatar (Latin)',tt:'Tatar',ba:'Bashkir',cv:'Chuvash',ce:'Chechen',
 av:'Avar',inh:'Ingush',os:'Ossetian',ab:'Abkhazian',ady:'Adyghe',kbd:'Kabardian',
 lez:'Lezgian',krc:'Karachay-Balkar',kv:'Komi',udm:'Udmurt',mhr:'Meadow Mari',
 myv:'Erzya',mdf:'Moksha',xal:'Kalmyk',la:'Latin',
} as const;

export type EuropeanCvLanguage=keyof typeof europeanCvLanguages;
export type CvLanguageRequest=EuropeanCvLanguage|{name:string};

export function isEuropeanCvLanguage(value:string):value is EuropeanCvLanguage{
 return Object.hasOwn(europeanCvLanguages,value);
}

export const customCvLanguagePattern=/^[\p{L}\p{M}][\p{L}\p{M}\p{N} .()’'-]{1,69}$/u;

export const cvHeadingKeys={
 'Profil':'profile','Arbeidserfaring':'experience','Utdanning':'education','Kompetanse':'skills','Språk':'languages',
} as const;
export type CvHeadings=Record<(typeof cvHeadingKeys)[keyof typeof cvHeadingKeys],string>;
export type CvPresentation={tag:string;headings:CvHeadings};

export function cvPresentationDirection({tag,headings}:CvPresentation):'rtl'|'ltr'{
 try{
  const script=new Intl.Locale(tag).maximize().script;
  if(tag!=='und'&&script&&['Arab','Hebr','Syrc','Adlm','Thaa','Nkoo'].includes(script))return 'rtl';
 }catch{/* The text determines direction when locale data is unavailable. */}
 return /^[^\p{L}]*[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}]/u.test(headings.profile)?'rtl':'ltr';
}
