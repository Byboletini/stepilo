export type InstallPlatform='ios'|'android'|'mac'|'desktop';
export function installPlatform(userAgent:string,touchPoints=0):InstallPlatform{
 if(/iPhone|iPad|iPod/i.test(userAgent)||/Macintosh/i.test(userAgent)&&touchPoints>1)return 'ios';
 if(/Android/i.test(userAgent))return 'android';
 if(/Macintosh|Mac OS X/i.test(userAgent))return 'mac';
 return 'desktop';
}
export const installGuides:Record<InstallPlatform,{label:string;title:string;steps:string[]}>={
 ios:{label:'iPhone / iPad',title:'Legg Stepilo på Hjem-skjermen',steps:['Åpne Stepilo i Safari.','Trykk på Del, og velg «Legg til på Hjem-skjerm». Valget kan ligge under «Mer» eller «Rediger handlinger».','Behold «Åpne som webapp» aktivert hvis valget vises, og trykk «Legg til».','Åpne Stepilo fra det nye ikonet. Aktiver varsler under Innstillinger hvis du ønsker det.']},
 android:{label:'Android',title:'Installer Stepilo på mobilen',steps:['Åpne Stepilo i Chrome.','Åpne nettlesermenyen (⋮) og velg «Installer app» eller «Legg til på startskjermen».','Bekreft installasjonen, og åpne Stepilo fra appikonet.']},
 mac:{label:'Mac',title:'Legg Stepilo i Dock',steps:['Åpne Stepilo i Safari.','Velg Arkiv → Legg til i Dock, eller bruk Del-knappen. Dette støttes fra macOS Sonoma.','Bekreft navnet Stepilo og trykk «Legg til». Du kan også installere fra Chrome eller Edge.']},
 desktop:{label:'PC',title:'Installer Stepilo på datamaskinen',steps:['Åpne Stepilo i Chrome eller Microsoft Edge.','Trykk på installasjonsikonet i adressefeltet. Du kan også åpne nettlesermenyen og se etter «Installer Stepilo» eller «Installer denne siden som en app».','Bekreft installasjonen. Stepilo åpnes i et eget vindu og finnes blant appene dine.']},
};
