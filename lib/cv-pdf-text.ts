import bidiFactory from 'bidi-js';
import fontkit from '@pdf-lib/fontkit';
import type {PDFDocument,PDFFont} from 'pdf-lib';
import syriacBase64 from './document-font-syriac';
import {HttpError} from './server';

const bidi=bidiFactory();
const syriac=/\p{Script=Syriac}/u;
const rtlLetters=/[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}]/u;
const directionalMarks=/\p{Bidi_Control}/gu;

export const cvFontkit={
 create(bytes:Uint8Array,postscriptName?:string){
  const font=fontkit.create(bytes,postscriptName);
  // Tifinagh uses the nominal glyphs. Skip fontkit's unused complex shaper
  // for this script, which depends on a legacy generator runtime.
  const layout=font.layout.bind(font) as (text:string,features?:Parameters<typeof font.layout>[1],script?:string)=>ReturnType<typeof font.layout>;
  font.layout=(text,features)=>layout(text,features,/\p{Script=Tifinagh}/u.test(text)?'DFLT':undefined);
  return font;
 },
};

type Run={font:PDFFont;text:string};

export async function cvPdfText(pdf:PDFDocument,regular:PDFFont,content:string){
 const syriacFont=syriac.test(content)?await pdf.embedFont(Uint8Array.from(atob(syriacBase64),c=>c.charCodeAt(0)),{subset:true}):undefined;
 const regularCharacters=new Set(regular.getCharacterSet());
 const syriacCharacters=new Set(syriacFont?.getCharacterSet());
 for(const char of content.normalize('NFC')){
  const code=char.codePointAt(0)!;
  if(!/\s|\p{Default_Ignorable_Code_Point}/u.test(char)&&!regularCharacters.has(code)&&!syriacCharacters.has(code)){
   throw new HttpError(422,'PDF-skriften mangler tegn i denne CV-en. Kontroller tegnene og prøv igjen.');
  }
 }

 return function runs(input:string,direction:'ltr'|'rtl'):Run[]{
  const value=input.normalize('NFC').replace(directionalMarks,'');
  if(!rtlLetters.test(value))return [{font:regular,text:value}];

  const levels=bidi.getEmbeddingLevels(value,direction);
  const indices=bidi.getReorderedIndices(value,levels);
  const result:Run[]=[];
  let offset=0;
  while(offset<indices.length){
   const first=indices[offset];
   const rtl=(levels.levels[first]&1)===1;
   const font=syriacFont&&syriac.test(value[first])?syriacFont:regular;
   const step=rtl?-1:1;
   let end=offset+1;
   while(end<indices.length){
    const index=indices[end];
    const nextFont=syriacFont&&syriac.test(value[index])?syriacFont:regular;
    if(nextFont!==font||index!==indices[end-1]+step||(levels.levels[index]&1)!==(rtl?1:0))break;
    end++;
   }
   const last=indices[end-1];
   const logical=value.slice(Math.min(first,last),Math.max(first,last)+1);
   // Fontkit shapes and reorders RTL letters, but does not mirror punctuation.
   const characters=Array.from(logical,char=>rtl?bidi.getMirroredCharacter(char)||char:char);
   const text=(rtl&&!rtlLetters.test(logical)?characters.reverse():characters).join('');
   result.push({font,text});
   offset=end;
  }
  return result;
 };
}
