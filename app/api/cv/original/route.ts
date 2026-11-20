import {owner,sameOrigin,json,failure,HttpError} from '@/lib/server';
import {cvFileType} from '@/lib/cv-import';
import {storeDocument} from '@/lib/documents';

// Only store an explicitly selected private original; this route never invokes AI.
export async function POST(request:Request){try{
 sameOrigin(request);const id=await owner();
 if(Number(request.headers.get('content-length')||0)>8_500_000)throw new HttpError(413,'CV-en kan være maksimalt 8 MB.');
 const form=await request.formData(),file=form.get('file');
 if(!(file instanceof File)||!file.size||file.size>8_000_000)throw new HttpError(400,'Velg et dokument på maksimalt 8 MB.');
 const bytes=new Uint8Array(await file.arrayBuffer()),mime=cvFileType(file.name,bytes);
 const document=await storeDocument(id,{name:file.name.replace(/[^\p{L}\p{N} ._()-]/gu,'-'),mime,bytes,kind:'attachment'});
 return json({document},201);
}catch(e){return failure(e);}}
