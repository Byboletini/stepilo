import {sendingProfile} from './onboarding';
import {personName,personNameInText} from './person-name';
import {translate,type Locale} from './i18n';
import {env} from 'cloudflare:workers';
import {PDFDocument,rgb} from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import fontBase64 from './document-font';
import {database,HttpError} from './server';
import type {Job,Application,SavedDocument} from './model';
import type {CvProfile} from './ai-cv-format';
import {cvHeadingKeys,cvPresentationDirection,type CvPresentation} from './ai-cv-languages';
export type StoredDocument=SavedDocument&{key:string;officeRenderKey?:string};
export function bucket(){if(!env.BUCKET)throw new HttpError(503,'Dokumentlagringen er ikke klar ennå. Prøv igjen om litt.');return env.BUCKET;}
export function publicDocument(doc:StoredDocument):SavedDocument{const {key:_,officeRenderKey:__,...safe}=doc;return safe;}
export async function listDocuments(ownerId:string){const rows=await database().prepare('SELECT data FROM documents WHERE owner_id=? ORDER BY created_at DESC LIMIT 100').bind(ownerId).all<{data:string}>();return rows.results.map(r=>publicDocument(JSON.parse(r.data)));}
export async function listSavedCvs(ownerId:string){
 const rows=await database().prepare(`SELECT data FROM documents
  WHERE owner_id=? AND json_extract(data,'$.kind')='cv' AND json_extract(data,'$.mime')='application/pdf'
   AND json_extract(data,'$.applicationId') IS NULL
  ORDER BY created_at DESC, id DESC`).bind(ownerId).all<{data:string}>();
 return rows.results.map(row=>publicDocument(JSON.parse(row.data)));
}
export async function getDocument(ownerId:string,id:string){const row=await database().prepare('SELECT data FROM documents WHERE id=? AND owner_id=?').bind(id,ownerId).first<{data:string}>();if(!row)throw new HttpError(404,'Dokumentet finnes ikke.');return JSON.parse(row.data) as StoredDocument;}
const preparedIdentity="owner_id=? AND json_extract(data,'$.applicationId')=? AND json_extract(data,'$.kind')=? AND json_extract(data,'$.officeRenderKey')=?";
export async function findPreparedOfficeDocument(ownerId:string,applicationId:string,kind:SavedDocument['kind'],renderKey:string){
 const row=await database().prepare(`SELECT data FROM documents WHERE ${preparedIdentity} LIMIT 1`).bind(ownerId,applicationId,kind,renderKey).first<{data:string}>();
 return row?JSON.parse(row.data) as StoredDocument:null;
}
type DocumentInput={name:string;mime:string;bytes:Uint8Array;kind:SavedDocument['kind'];applicationId?:string;officeRenderKey?:string};
export async function storeDocument(ownerId:string,input:DocumentInput):Promise<SavedDocument>{
 const {applicationId,officeRenderKey}=input;
 const id=crypto.randomUUID(),createdAt=new Date().toISOString(),key=`private/${encodeURIComponent(ownerId)}/${id}`;
 const data:StoredDocument={id,key,name:input.name.slice(0,180),mime:input.mime,size:input.bytes.length,kind:input.kind,createdAt,applicationId,
  ...(officeRenderKey?{officeRenderKey}: {})};
 const db=database(),values=[id,ownerId,JSON.stringify(data),createdAt];
 const insert=applicationId&&officeRenderKey
  ?db.prepare(`INSERT INTO documents (id,owner_id,data,created_at) SELECT ?,?,?,?
    WHERE EXISTS (SELECT 1 FROM applications WHERE id=? AND owner_id=?)
    AND NOT EXISTS (SELECT 1 FROM documents WHERE ${preparedIdentity})`)
   .bind(...values,applicationId,ownerId,ownerId,applicationId,input.kind,officeRenderKey)
  :db.prepare('INSERT INTO documents (id,owner_id,data,created_at) VALUES (?,?,?,?)').bind(...values);
 const storage=bucket();
 await storage.put(key,input.bytes,{httpMetadata:{contentType:input.mime}});
 try{
  const result=await insert.run();
  if(!officeRenderKey||!applicationId||result.meta.changes)return publicDocument(data);
 }catch(error){await storage.delete(key);throw error;}
 // A concurrent preparation won the insert or the draft was deleted.
 // The loser uploaded under a separate key, which can safely be removed.
 await storage.delete(key);
 const existing=await findPreparedOfficeDocument(ownerId,applicationId,input.kind,officeRenderKey);
 if(!existing)throw new HttpError(409,'Utkastet finnes ikke lenger. Åpne søknaden på nytt.');
 return publicDocument(existing);
}

let fontBytes:Uint8Array|undefined;
export async function applicationPdf(profile:CvProfile,kind:'cv'|'letter',letter='',summary=profile.summary,job?:Job,language:Locale|CvPresentation='nb'){
 letter=personNameInText(letter,profile.name);
 profile={...profile,name:personName(profile.name)};
 const presentation=typeof language==='string'?undefined:language;
 const locale=typeof language==='string'?language:language.tag;
 const t=(text:string)=>presentation?.headings[cvHeadingKeys[text as keyof typeof cvHeadingKeys]]||translate(typeof language==='string'?language:'nb',text);
 const direction=presentation?cvPresentationDirection(presentation):'ltr';
 const localizedText=presentation?await import('./cv-pdf-text'):undefined;
 const pdf=await PDFDocument.create();pdf.registerFontkit(localizedText?.cvFontkit||fontkit);fontBytes??=Uint8Array.from(atob(fontBase64),c=>c.charCodeAt(0));const font=await pdf.embedFont(fontBytes,{subset:true});pdf.setTitle(kind==='cv'?`CV - ${profile.name}`:`${t('Søknad')} - ${job?.title||profile.name}`);pdf.setAuthor(profile.name);pdf.setProducer('Hirlo');pdf.setLanguage(locale);
 const content=presentation?[profile.name,profile.headline,profile.email,profile.phone,profile.location,summary,profile.skills,profile.languages,
  ...Object.values(presentation.headings),...[...profile.experience,...profile.education].flatMap(entry=>[entry.title,entry.organization,entry.period,entry.description])].join(' '):'';
 const runs=localizedText?await localizedText.cvPdfText(pdf,font,content):(text:string)=>[{font,text}];
 const widthOf=(value:string,size:number,dir=direction)=>runs(value,dir).reduce((total,run)=>total+run.font.widthOfTextAtSize(run.text,size),0);
 const margin=48,width=595.28,height=841.89,lineWidth=width-margin*2;let page=pdf.addPage([width,height]);let y=height-margin;const green=rgb(.16,.29,.22);const ink=rgb(.14,.19,.16);const muted=rgb(.38,.43,.39);
 const ensure=(space:number)=>{if(y-space<56){page=pdf.addPage([width,height]);y=height-margin;}};
 const wrapUncached=(text:string,size:number,dir=direction)=>{const lines:string[]=[];for(const paragraph of text.replace(/\r/g,'').replace(/\t/g,'  ').split('\n')){if(!paragraph){lines.push('');continue;}let line='';for(const word of paragraph.split(/\s+/)){const candidate=line?line+' '+word:word;if(widthOf(candidate,size,dir)<=lineWidth)line=candidate;else{if(line)lines.push(line);if(widthOf(word,size,dir)>lineWidth){let part='';for(const char of word){if(widthOf(part+char,size,dir)>lineWidth){lines.push(part);part='';}part+=char;}line=part;}else line=word;}}if(line)lines.push(line);}return lines;};
 // The CV measures each entry before drawing it. Reuse its exact wraps
 // so the same text is not shaped again for pagination and printing.
 const wrapped=new Map<string,string[]>();
 function wrap(value:string,size:number,dir=direction){
  const key=JSON.stringify([value,size,dir]);
  let lines=wrapped.get(key);
  if(!lines){lines=wrapUncached(value,size,dir);wrapped.set(key,lines);}
  return lines;
 }
 function text(value:string,size=10.5,color=ink,dir=direction){
  for(const line of wrap(value,size,dir)){
   ensure(size*1.6);
   let x=direction==='rtl'?width-margin-widthOf(line,size,dir):margin;
   for(const run of runs(line,dir)){
    if(!run.text)continue;
    page.drawText(run.text,{x,y:y-size,size,font:run.font,color});
    x+=run.font.widthOfTextAtSize(run.text,size);
   }
   y-=size*1.55;
  }
 }
 function heading(value:string,nextEntrySpace=0){value=t(value);ensure(52+nextEntrySpace);y-=17;text(presentation?value:value.toUpperCase(),9,green);page.drawLine({start:{x:margin,y:y-3},end:{x:width-margin,y:y-3},thickness:.5,color:rgb(.82,.86,.82)});y-=12;}
 text(profile.name,25,green);if(profile.headline)text(profile.headline,12,muted);y-=8;text([profile.email,profile.phone,profile.location].filter(Boolean).join('  |  '),9,muted,'ltr');
 if(kind==='cv'){if(summary){heading('Profil');text(summary);}for(const [title,entries] of [['Arbeidserfaring',profile.experience],['Utdanning',profile.education]] as const){if(entries.length){const first=entries[0];const firstSpace=wrap(first.title,12).length*18.6+wrap([first.organization,first.period].filter(Boolean).join('  |  '),9).length*14+Math.min(2,wrap(first.description,10.5).length)*16.3;heading(title,Math.min(100,firstSpace));for(const e of entries){const estimated=wrap(e.title,12).length*18.6+wrap([e.organization,e.period].filter(Boolean).join('  |  '),9).length*14+wrap(e.description,10.5).length*16.3+12;ensure(Math.min(Math.max(65,estimated),height-margin-56));text(e.title,12,green);text([e.organization,e.period].filter(Boolean).join('  |  '),9,muted);if(e.description)text(e.description);y-=10;}}}if(profile.skills){heading('Kompetanse');text(profile.skills);}if(profile.languages){heading('Språk');text(profile.languages);}}
 else{heading(job?`${job.title} - ${job.company}`:'Søknad');text(letter);}
 const pages=pdf.getPages();pages.forEach((p,i)=>p.drawText(`${i+1} / ${pages.length}`,{x:width-margin-35,y:29,font,size:8,color:muted}));return pdf.save();
}
export async function buildApplicationDocuments(ownerId:string,application:Application,job:Job){const cv=await applicationPdf(sendingProfile(application.profile),'cv','',application.cvSummary||application.profile.summary,job,application.language||'nb');const letter=await applicationPdf(application.profile,'letter',application.letter,'',job,application.language||'nb');return Promise.all([storeDocument(ownerId,{name:`CV-${personName(application.profile.name)}.pdf`,mime:'application/pdf',bytes:cv,kind:'cv',applicationId:application.id}),storeDocument(ownerId,{name:`Soknad-${job.company}.pdf`,mime:'application/pdf',bytes:letter,kind:'letter',applicationId:application.id})]);}
