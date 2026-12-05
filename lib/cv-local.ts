import {unzipSync} from 'fflate';
import {CV_TEXT_LIMIT,parseCvText,type LocalCvResult} from './cv-text';

type PdfJs=typeof import('pdfjs-dist');
const pdfModule='/cv-reader/pdf.min.mjs?font-compat=1';
const wordNamespaces=new Set(['http://schemas.openxmlformats.org/wordprocessingml/2006/main','http://purl.oclc.org/ooxml/wordprocessingml/main']);
const abortIfNeeded=(signal?:AbortSignal)=>{if(signal?.aborted)throw new DOMException('Import cancelled','AbortError');};

export function docxText(bytes:Uint8Array):string{
 let total=0,parts=0;
 const files=unzipSync(bytes,{filter:file=>{
  if(!/^word\/(document|header\d+|footer\d+)\.xml$/.test(file.name))return false;
  total+=file.originalSize;if(file.originalSize>2_000_000||total>4_000_000||++parts>30)throw Error('Word-filen inneholder for mye tekst. Lagre en kortere kopi og prøv igjen.');return true;
 }});
 if(!files['word/document.xml'])throw Error('Word-filen kunne ikke åpnes. Lagre den som en ny .docx-fil og prøv igjen.');
 const read=(data:Uint8Array)=>{
  const xml=new TextDecoder('utf-8',{fatal:true}).decode(data);
  if(/<!DOCTYPE|<!ENTITY/i.test(xml))throw Error('Word-filen kunne ikke åpnes. Lagre den som en ny .docx-fil og prøv igjen.');
  const doc=new DOMParser().parseFromString(xml,'application/xml');
  if(doc.getElementsByTagName('parsererror').length)throw Error('Word-filen kunne ikke åpnes. Lagre den som en ny .docx-fil og prøv igjen.');
  let output='';const walk=(node:Element)=>{
   const word=wordNamespaces.has(node.namespaceURI||'');
   if(word&&['del','instrText','delText'].includes(node.localName))return;
   if(word&&node.localName==='t')output+=node.textContent||'';
   else if(word&&['br','cr','tab'].includes(node.localName))output+=node.localName==='tab'?'\t':'\n';
   else for(const child of Array.from(node.children))walk(child);
   if(word&&['p','tr'].includes(node.localName))output+='\n';
   if(output.length>CV_TEXT_LIMIT)throw Error('CV-en inneholder for mye tekst. Bruk en kortere versjon på maksimalt 80 000 tegn.');
  };walk(doc.documentElement);return output.trim();
 };
 return [...Object.keys(files).filter(k=>k.includes('/header')).sort(),'word/document.xml',...Object.keys(files).filter(k=>k.includes('/footer')).sort()].map(k=>read(files[k])).filter(Boolean).join('\n\n');
}

export async function openLocalPdf(bytes:Uint8Array,signal?:AbortSignal){
 // Same-origin, version-matched files are prepared by the build; no CDN or AI calls.
 let pdfjs:PdfJs;
 try{pdfjs=await import(/* @vite-ignore */ new URL(pdfModule,window.location.href).href);}
 catch{throw Error('PDF-leseren kunne ikke lastes inn. Oppdater siden og prøv igjen.');}
 abortIfNeeded(signal);pdfjs.GlobalWorkerOptions.workerSrc='/cv-reader/pdf.worker.min.mjs?font-compat=1';
 return pdfjs.getDocument({
  data:bytes,useWorkerFetch:false,useSystemFonts:false,disableFontFace:true,
  cMapUrl:'/cv-reader/cmaps/',cMapPacked:true,standardFontDataUrl:'/cv-reader/standard_fonts/',wasmUrl:'/cv-reader/wasm/',
 });
}

export async function pdfText(bytes:Uint8Array,signal?:AbortSignal):Promise<{text:string;emptyPages:number}>{
 const task=await openLocalPdf(bytes,signal);
 const cancel=()=>{void task.destroy();};signal?.addEventListener('abort',cancel,{once:true});
 let timedOut=false;const timer=setTimeout(()=>{timedOut=true;cancel();},30_000);
 try{
  const pdf=await task.promise;if(pdf.numPages>40)throw Error('CV-en har for mange sider. Bruk en versjon på maksimalt 40 sider.');
  let text='',emptyPages=0;
  for(let n=1;n<=pdf.numPages;n++){
   abortIfNeeded(signal);const page=await pdf.getPage(n),content=await page.getTextContent();let pageText='',lastY:number|undefined,lastHeight=10;
   for(const item of content.items){if(!('str' in item))continue;const y=item.transform[5];
    if(lastY!==undefined&&Math.abs(y-lastY)>Math.max(lastHeight*.45,2)){if(!pageText.endsWith('\n'))pageText+='\n';if(Math.abs(y-lastY)>lastHeight*1.9&&!pageText.endsWith('\n\n'))pageText+='\n';}
    else if(pageText&&!/\s$/.test(pageText)&&item.str&&!/^\s/.test(item.str))pageText+=' ';
    pageText+=item.str;if(item.hasEOL)pageText+='\n';lastY=y;lastHeight=Math.max(item.height||10,8);
    if(pageText.length+text.length>CV_TEXT_LIMIT)throw Error('CV-en inneholder for mye tekst. Bruk en kortere versjon på maksimalt 80 000 tegn.');
   }
   if(!pageText.trim())emptyPages++;text+=pageText.trim()+'\n\n';page.cleanup();
  }
  return {text:text.trim(),emptyPages};
 }catch(e){
  abortIfNeeded(signal);if(timedOut)throw Error('Det tok for lang tid å lese filen. Prøv en mindre PDF eller en Word-fil (.docx).');
  if((e as Error).name==='PasswordException')throw Error('PDF-en er passordbeskyttet. Lagre en kopi uten passord og prøv igjen.');
  if(['InvalidPDFException','MissingPDFException','UnknownErrorException','TypeError'].includes((e as Error).name))throw Error('PDF-en kunne ikke åpnes. Lagre den som en ny PDF og prøv igjen.');throw e;
 }finally{clearTimeout(timer);signal?.removeEventListener('abort',cancel);await task.destroy();}
}

export async function readCvLocally(file:File,signal?:AbortSignal):Promise<LocalCvResult>{
 if(!file.size||file.size>8_000_000)throw Error('CV-en kan være maksimalt 8 MB.');
 abortIfNeeded(signal);const bytes=new Uint8Array(await file.arrayBuffer());abortIfNeeded(signal);
 const ext=file.name.toLowerCase().split('.').pop();let text='',emptyPages=0;
 if(ext==='pdf'&&new TextDecoder().decode(bytes.slice(0,5))==='%PDF-')({text,emptyPages}=await pdfText(bytes,signal));
 else if(ext==='docx'&&bytes[0]===80&&bytes[1]===75&&bytes[2]===3&&bytes[3]===4){
  try{text=docxText(bytes);}catch(e){if(/^(?:Word-filen|CV-en)/.test((e as Error).message))throw e;throw Error('Word-filen kunne ikke åpnes. Lagre den som en ny .docx-fil og prøv igjen.');}
 }
 else if(ext==='txt'){
  try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{throw Error('Tekstfilen må være lagret som UTF-8. Lagre en ny kopi og prøv igjen.');}
  if(text.includes('\u0000'))throw Error('Velg en gyldig PDF, Word-fil (.docx) eller tekstfil (.txt).');
 }else if(ext==='doc')throw Error('Vanlig import støtter Word-filer i .docx-format. Åpne .doc-filen i Word og lagre den som .docx eller PDF.');
 else throw Error('Velg en gyldig PDF, Word-fil (.docx) eller tekstfil (.txt).');
 abortIfNeeded(signal);const result=parseCvText(text);
 if(emptyPages)result.questions.push('Én eller flere PDF-sider mangler lesbar tekst. Skannede sider må leses med AI eller fylles inn manuelt.');
 return result;
}
